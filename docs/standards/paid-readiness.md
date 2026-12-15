# Paid product readiness

Applies to the paid parts of public and private products. Use the project's existing billing
and delivery tools; record which checks apply to its platforms and sales channels.

## Commercial facts

- Compare the product catalogue, deployed pricing page and provider's active offer: amount,
  currency, recurring interval or one-time purchase, tax treatment, trial and checkout URL.
- Check free limits, eligibility, device limits and cancellation/refund promises against the
  product's actual access rules. A catalogue edit does not change a payment provider.
- Default to read-only provider queries. Do not create a purchase, customer or checkout session,
  change a price, or log in to an owner-only service just to produce a readiness report.
- Name unavailable checks explicitly. An API that exposes a price but not trial or tax details
  cannot prove those details; missing credentials or observations are not a passing result.

## Delivery and access

- Use [delivery evidence](release.md): a verified production deployment for a web product,
  or the published build and channel for a desktop product. Check each supported platform.
- Verify the relevant install, sign-in, upgrade and cancellation paths. Exercise entitlement
  grants, renewals, expiry and refunds through the project's existing test environment or
  fixtures; distinguish this from a verified production payment and access grant.
- Preserve owner-only release steps. Prepare notes and images with the change, then publish
  website claims and announcements after the referenced build or deployment is available.
- Follow [product content](product-content.md) for documentation and reproducible demonstrations.

## Evidence and reporting

Record the product, delivered revision, platform/channel, observation time, sources, checked
fields, mismatches and unavailable checks. Keep the result with the existing release evidence;
do not create a second product catalogue or a new release engine.

When reporting commercial results, use product-scoped aggregates from existing provider data.
Define the time window and object dates: a checkout, trial start, successful payment and refund
are different events. Do not count unrelated account products or expose customer records.
Missing access is unknown, not zero; website clicks do not prove purchases or campaign attribution.

Provide these verified facts to the maintainer's separate publishing process. Promotional
campaigns belong there. Product-owned account, consent, service-migration and billing notices
keep their own delivery rules and are not social promotion.

## Creem Merchant of Record

When using [Creem](https://creem.io) as Merchant of Record, keep catalog definitions, webhooks,
and desktop licensing reproducible and bounded across environments:

- **Unified store and sandbox lifecycle**: A maintainer can share one Creem Store across products,
  distinguishing each product by its stable `external_id` and webhook product matching. In a fresh
  environment, bootstrap an instant Sandbox store (`POST https://test-api.creem.io/v1/sandboxes`
  with an explicit `User-Agent`, no signup required) and save credentials only under `~/.creem/`
  (`0600`). Sandbox stores expire and send no buyer emails until claimed at `claimUrl` within 7 days.
- **Secret discipline**: Store `CREEM_API_KEY`, `CREEM_WEBHOOK_SECRET`, and `creem_claim_*` tokens
  outside the repo (for example in a password manager referenced by `op://`). Root and template
  `.gitleaks.toml` configs block `creem_*` and `creem_claim_*` patterns on every commit.
- **Catalog-as-code**: Define every paid product and subscription group with a stable `external_id`
  in the project catalogue and sync through idempotent upserts (`POST /v1/products`,
  `POST /v1/product-groups`, `POST /v1/discounts`) supporting `?dry_run=true` previews. Do not
  change `tax_category` after creation without checking provider warnings, and treat restricted
  service categories (such as paid consulting) as pending until cleared by Creem review.
- **Webholds, upgrades, and portal**: Verify webhook payloads on the raw request body using the
  `creem-signature` HMAC-SHA256 hex digest before granting access. Filter unified-store webhook
  events by `product.external_id` so each app handles only its own offers. Route plan/discount-tier
  switches through product-group upgrades (`proration-none`), lifetime switches with prior recurring
  cancellation, and self-service billing links via `POST /v1/customers/billing` or
  `https://creem.io/portal/login`.
- **Desktop license boundary**: Never embed a store `x-api-key` in distributed desktop binaries.
  Proxy `/v1/licenses/{activate,validate,deactivate}` through an owned HTTPS endpoint that checks
  product identity and returns signed, short-lived offline tokens (such as Ed25519 JWTs) for local
  grace windows (`templates/creem/license.py`).
- **Growth, attribution, and monitoring**: Use Creem `l.creem.io` short links in promotion copy to
  attribute clicks to checkout revenue, manage referral affiliates (`/v1/affiliates`) and revenue
  splits (`/v1/splits`), track metered usage or credit balances where applicable, and run read-only
  cohort checks (`/v1/stats/summary`, `/v1/transactions/search`), heartbeat checks, or Hosted MCP
  (`https://api.creem.io/mcp`) queries without creating synthetic test charges in live mode.
