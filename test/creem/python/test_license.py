"""Tests for templates/creem/license.py."""

import base64
import hmac
import importlib.util
import json
import sys
import threading
import unittest
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[3] / "templates" / "creem" / "license.py"
sys.dont_write_bytecode = True


def load_module():
    spec = importlib.util.spec_from_file_location("devkit_creem_license", SOURCE)
    module = importlib.util.module_from_spec(spec)
    sys.modules["devkit_creem_license"] = module
    spec.loader.exec_module(module)
    return module


lc = load_module()


def b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def make_token(claims: dict, secret: bytes = b"test-signing-key", alg: str = "EdDSA") -> str:
    hdr = b64u(json.dumps({"alg": alg, "typ": "JWT"}).encode("utf-8"))
    pld = b64u(json.dumps(claims).encode("utf-8"))
    signing_input = f"{hdr}.{pld}".encode("ascii")
    sig = hmac.new(secret, signing_input, sha256).digest()
    return f"{hdr}.{pld}.{b64u(sig)}"


class ProxyHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length))
        self.server.requests.append({"path": self.path, "body": body, "ua": self.headers.get("User-Agent")})
        if body.get("key") == "LIMIT-REACHED":
            self.send_response(403)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"code": "activation_limit", "error": "Max 3 devices"}).encode("utf-8"))
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"ok": True, "token": make_token({"sub": "lic_1", "iat": 1000})}).encode("utf-8"))

    def log_message(self, *args):
        pass


class LicenseClientTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), ProxyHandler)
        cls.server.requests = []
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        host, port = cls.server.server_address
        cls.base_url = f"http://{host}:{port}/nothing-personal/api/licenses"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_activate_validate_deactivate_and_error(self):
        client = lc.LicenseProxyClient(self.base_url)
        act = client.activate("KEY-123", "My Mac")
        self.assertTrue(act["ok"])
        val = client.validate(act["token"])
        self.assertTrue(val["ok"])
        deact = client.deactivate(act["token"])
        self.assertTrue(deact["ok"])

        with self.assertRaises(lc.LicenseProxyError) as ctx:
            client.activate("LIMIT-REACHED", "Fourth Mac")
        self.assertEqual(ctx.exception.status, 403)
        self.assertEqual(ctx.exception.code, "activation_limit")
        self.assertEqual(ctx.exception.message, "Max 3 devices")

        paths = [r["path"] for r in self.server.requests[-4:]]
        self.assertEqual(
            paths,
            [
                "/nothing-personal/api/licenses/activate",
                "/nothing-personal/api/licenses/validate",
                "/nothing-personal/api/licenses/deactivate",
                "/nothing-personal/api/licenses/activate",
            ],
        )

    def test_evaluate_license_grace_and_signature(self):
        secret = b"ed25519-test-stub"
        token = make_token({"sub": "lic_1", "iat": 10_000, "exp": 10_000 + 90 * 86400}, secret=secret)
        verifier = lambda s, sig: hmac.compare_digest(sig, hmac.new(secret, s, sha256).digest())

        self.assertEqual(
            lc.evaluate_license_grace(token, now_epoch=10_000 + 86400, verify_signature=verifier).status,
            "valid",
        )
        self.assertEqual(
            lc.evaluate_license_grace(token, now_epoch=10_000 + 8 * 86400, verify_signature=verifier).status,
            "needs_refresh",
        )
        self.assertEqual(
            lc.evaluate_license_grace(token, now_epoch=10_000 + 61 * 86400, verify_signature=verifier).status,
            "expired",
        )
        bad_verifier = lambda _s, _sig: False
        self.assertEqual(
            lc.evaluate_license_grace(token, now_epoch=10_100, verify_signature=bad_verifier).status,
            "invalid",
        )
        self.assertEqual(
            lc.evaluate_license_grace("not-a-jwt", now_epoch=10_100).status,
            "invalid",
        )
