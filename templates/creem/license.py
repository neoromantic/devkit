# managed by devkit v1 — change it in neoromantic/devkit templates/creem/, not here.
# Spec: https://github.com/neoromantic/devkit/blob/main/docs/standards/paid-readiness.md
"""Desktop license proxy client and offline grace evaluator (stdlib only)."""

from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Callable


class LicenseProxyError(RuntimeError):
    """Error raised when the server license proxy rejects or fails a request."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


@dataclass(frozen=True)
class LicenseEvaluation:
    """Result of checking a cached signed license JWT against offline grace rules."""

    status: str
    claims: dict[str, Any] | None
    reason: str | None = None


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def parse_unverified_jwt(token: str) -> tuple[dict[str, Any], dict[str, Any], bytes, bytes]:
    """Decode JWT header, claims, raw signing input and signature bytes without verifying."""
    parts = token.strip().split(".")
    if len(parts) != 3 or not all(parts):
        raise ValueError("malformed JWT")
    header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
    claims = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    if not isinstance(header, dict) or not isinstance(claims, dict):
        raise ValueError("malformed JWT object")
    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    signature = _b64url_decode(parts[2])
    return header, claims, signing_input, signature


def parse_unverified_jwt_claims(token: str) -> dict[str, Any]:
    """Return decoded JWT payload claims without verifying the signature."""
    _, claims, _, _ = parse_unverified_jwt(token)
    return claims


def evaluate_license_grace(
    token: str,
    *,
    now_epoch: float | None = None,
    offline_grace_seconds: float = 60 * 86400,
    refresh_after_seconds: float = 7 * 86400,
    verify_signature: Callable[[bytes, bytes], bool] | None = None,
) -> LicenseEvaluation:
    """Verify token structure/signature (if callback given) and evaluate offline grace."""
    now = time.time() if now_epoch is None else now_epoch
    try:
        header, claims, signing_input, signature = parse_unverified_jwt(token)
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        return LicenseEvaluation(status="invalid", claims=None, reason=str(exc))

    if header.get("alg") not in (None, "EdDSA"):
        return LicenseEvaluation(status="invalid", claims=None, reason="unsupported algorithm")

    if verify_signature is not None and not verify_signature(signing_input, signature):
        return LicenseEvaluation(status="invalid", claims=None, reason="invalid signature")

    exp = claims.get("exp")
    if isinstance(exp, (int, float)) and now > float(exp):
        return LicenseEvaluation(status="expired", claims=claims, reason="token expired")

    iat = claims.get("iat")
    if not isinstance(iat, (int, float)):
        return LicenseEvaluation(status="invalid", claims=None, reason="missing iat")

    age = now - float(iat)
    if age < 0:
        return LicenseEvaluation(status="invalid", claims=claims, reason="clock skew before iat")
    if age > offline_grace_seconds:
        return LicenseEvaluation(status="expired", claims=claims, reason="offline grace elapsed")
    if age >= refresh_after_seconds:
        return LicenseEvaluation(status="needs_refresh", claims=claims, reason="refresh due")
    return LicenseEvaluation(status="valid", claims=claims)


class LicenseProxyClient:
    """Thin HTTP client for owned desktop license proxy endpoints."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout: float = 10.0,
        user_agent: str = "devkit-creem-license/1.0",
        opener: Callable[..., Any] | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.user_agent = user_agent
        self._opener = opener or urllib.request.urlopen

    def _post(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": self.user_agent,
            },
        )
        try:
            with self._opener(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as err:
            raw_err = err.read().decode("utf-8", errors="replace")
            code = f"http_{err.code}"
            message = raw_err or f"HTTP {err.code}"
            try:
                parsed = json.loads(raw_err)
                if isinstance(parsed, dict):
                    code = str(parsed.get("code") or code)
                    message = str(parsed.get("error") or parsed.get("message") or message)
            except json.JSONDecodeError:
                pass
            raise LicenseProxyError(err.code, code, message) from err

    def activate(self, key: str, instance_name: str) -> dict[str, Any]:
        return self._post("/activate", {"key": key, "instanceName": instance_name})

    def validate(self, token: str) -> dict[str, Any]:
        return self._post("/validate", {"token": token})

    def deactivate(self, token: str) -> dict[str, Any]:
        return self._post("/deactivate", {"token": token})
