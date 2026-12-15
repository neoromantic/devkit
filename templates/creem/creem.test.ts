import { describe, expect, test } from "bun:test";
import {
  CREEM_LIVE_BASE_URL,
  CREEM_PORTAL_LOGIN_URL,
  CREEM_TEST_BASE_URL,
  CreemApiError,
  createCreemClient,
  createCreemSandbox,
  type CreemProduct,
  type CreemProductRequest,
  type FetchLike,
  resolveCreemBaseUrl,
  signCreemWebhook,
  syncCreemCatalog,
  verifyCreemCatalog,
  verifyCreemSignature,
} from "./creem";

const TEST_API_KEY = ["creem", "test", "0".repeat(20)].join("_");
const LIVE_API_KEY = ["creem", "1".repeat(20)].join("_");
const CLAIM_TOKEN = ["creem", "claim", "2".repeat(20)].join("_");

interface RecordedRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

function makeFakeFetch(
  handler: (req: RecordedRequest) => {
    status?: number;
    headers?: Record<string, string>;
    body: unknown;
  },
) {
  const recorded: RecordedRequest[] = [];
  const fn: FetchLike = async (url, init) => {
    const rawHeaders: Record<string, string> = {};
    if (init?.headers && typeof init.headers === "object" && !Array.isArray(init.headers)) {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        rawHeaders[k.toLowerCase()] = v;
      }
    }
    const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const req: RecordedRequest = {
      url,
      method: init?.method ?? "GET",
      headers: rawHeaders,
      body: rawBody,
    };
    recorded.push(req);
    const res = handler(req);
    return new Response(JSON.stringify(res.body), {
      status: res.status ?? 200,
      headers: { "Content-Type": "application/json", ...res.headers },
    });
  };
  return { fetcher: fn, recorded };
}

describe("resolveCreemBaseUrl", () => {
  test("routes test keys to test-api and live keys to api", () => {
    expect(resolveCreemBaseUrl(TEST_API_KEY)).toBe(CREEM_TEST_BASE_URL);
    expect(resolveCreemBaseUrl(LIVE_API_KEY)).toBe(CREEM_LIVE_BASE_URL);
    expect(resolveCreemBaseUrl(LIVE_API_KEY, "https://sandbox.example/")).toBe(
      "https://sandbox.example",
    );
    expect(CREEM_PORTAL_LOGIN_URL).toBe("https://creem.io/portal/login");
  });
});

describe("createCreemSandbox", () => {
  test("posts without api key and sends explicit User-Agent", async () => {
    const { fetcher, recorded } = makeFakeFetch(() => ({
      body: {
        apiKey: TEST_API_KEY,
        storeId: "sto_123",
        claimToken: CLAIM_TOKEN,
        claimUrl: `https://creem.io/claim/${CLAIM_TOKEN}`,
        expiresAt: "2026-12-22T00:00:00Z",
      },
    }));

    const sandbox = await createCreemSandbox({ fetch: fetcher, userAgent: "custom-agent/2.0" });
    expect(sandbox.storeId).toBe("sto_123");
    expect(recorded[0]?.url).toBe(`${CREEM_TEST_BASE_URL}/v1/sandboxes`);
    expect(recorded[0]?.headers["x-api-key"]).toBeUndefined();
    expect(recorded[0]?.headers["user-agent"]).toBe("custom-agent/2.0");
  });
});

describe("verifyCreemSignature", () => {
  const secret = "whsec_test_secret_123";
  const payload = JSON.stringify({ id: "evt_1", eventType: "checkout.completed", created_at: 1 });

  test("accepts valid signature and rejects tampering or malformed hex", () => {
    const sig = signCreemWebhook(payload, secret);
    expect(verifyCreemSignature(payload, sig, secret)).toBe(true);
    expect(verifyCreemSignature(payload, sig.toUpperCase(), secret)).toBe(true);
    expect(verifyCreemSignature(`${payload} `, sig, secret)).toBe(false);
    expect(verifyCreemSignature(payload, "not-hex", secret)).toBe(false);
    expect(verifyCreemSignature(payload, sig.slice(0, -2), secret)).toBe(false);
    expect(verifyCreemSignature(payload, undefined, secret)).toBe(false);
  });
});

describe("CreemApiError", () => {
  test("parses structured Creem error payloads and Retry-After headers", async () => {
    const { fetcher } = makeFakeFetch(() => ({
      status: 429,
      headers: { "Retry-After": "12" },
      body: {
        status: 429,
        code: "rate_limited",
        message: ["Too many requests"],
        trace_id: "tr_abc",
        details: { limit: 10 },
      },
    }));
    const client = createCreemClient({ apiKey: TEST_API_KEY, fetch: fetcher });

    let caught: unknown;
    try {
      await client.getStatsSummary({ currency: "USD" });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(CreemApiError);
    const err = caught as CreemApiError;
    expect(err.status).toBe(429);
    expect(err.code).toBe("rate_limited");
    expect(err.message).toBe("Too many requests");
    expect(err.traceId).toBe("tr_abc");
    expect(err.retryAfterMs).toBe(12_000);
  });
});

describe("createCreemClient endpoints", () => {
  test("encodes endpoints, headers, query params and bodies faithfully", async () => {
    const { fetcher, recorded } = makeFakeFetch((req) => {
      if (req.url.includes("/v1/customers/billing")) {
        return { body: { customer_portal_link: "https://creem.io/portal/tok_1" } };
      }
      if (req.url.includes("/v1/stats/summary")) {
        return {
          body: {
            store_id: "sto_1",
            totals: {
              totalProducts: 2,
              totalSubscriptions: 3,
              totalCustomers: 4,
              totalPayments: 5,
              activeSubscriptions: 2,
              totalRevenue: 1000,
              totalNetRevenue: 900,
              netMonthlyRecurringRevenue: 300,
              monthlyRecurringRevenue: 350,
            },
          },
        };
      }
      return {
        body: {
          id: "ok_1",
          items: [],
          pagination: {
            total_records: 0,
            total_pages: 1,
            current_page: 1,
            next_page: null,
            prev_page: null,
          },
        },
      };
    });

    const client = createCreemClient({ apiKey: TEST_API_KEY, fetch: fetcher });
    await client.createCheckout({
      product_id: "prod_1",
      success_url: "https://example.com/done",
      metadata: { userId: "usr_1" },
    });
    await client.createCustomerPortalLink("cust_1");
    await client.upgradeSubscription("sub_1", {
      product_id: "prod_2",
      update_behavior: "proration-none",
    });
    await client.cancelSubscription("sub_1", { mode: "immediate" });
    await client.activateLicense({ key: "KEY-1", instance_name: "Mac" });
    await client.validateLicense({ key: "KEY-1", instance_id: "inst_1" });
    await client.deactivateLicense({ key: "KEY-1", instance_id: "inst_1" });
    const stats = await client.getStatsSummary({
      currency: "USD",
      startDate: 1700000000000,
      endDate: 1700604800000,
      interval: "day",
    });
    await client.listAffiliates({ page_number: 1, page_size: 20 });
    await client.createAffiliateInvite({ email: "partner@example.com", name: "Partner" });
    await client.listAffiliateCommissions("aff_1", { status: "pending" });
    await client.createSplit({
      type: "store",
      type_reference: "sto_1",
      recipients: [{ recipient_type: "email", recipient_reference: "a@example.com", amount: 15 }],
    });
    await client.listSplits();
    await client.upsertDiscount({
      name: "Launch",
      code: "LAUNCH20",
      type: "percentage",
      percentage: 20,
      duration: "once",
      applies_to_product_external_ids: ["np_desktop_annual"],
    });
    await client.searchDiscounts({ status: "active" });
    await client.searchTransactions({ product_id: "prod_1" });
    await client.searchSubscriptions({ customer_id: "cust_1" });
    await client.getSubscription("sub_1");
    await client.getCheckout("ch_1");
    await client.getCustomer({ email: "user@example.com" });
    await client.listCustomers({ page_number: 1 });
    await client.listCustomerSubscriptions("cust_1");
    await client.listCustomerOrders("cust_1");
    await client.listCustomerLicenses("cust_1");
    await client.listProductGroups({ external_id: "grp_1" });
    await client.getProduct("prod_1");
    await client.updateProduct("prod_1", { price: 500 }, { dryRun: true, ifMatch: "etag1" });
    await client.listWebhooks();
    await client.createWebhook({ url: "https://example.com/wh", events: ["checkout.completed"] });

    expect(stats.totals.activeSubscriptions).toBe(2);
    expect(recorded[0]?.headers["x-api-key"]).toBe(TEST_API_KEY);
    expect(recorded[2]?.url).toContain("/v1/subscriptions/sub_1/upgrade");
    expect(recorded[2]?.body).toEqual({ product_id: "prod_2", update_behavior: "proration-none" });
    expect(recorded[7]?.url).toContain("startDate=1700000000000");
    expect(recorded[26]?.headers["if-match"]).toBe("etag1");
    expect(recorded[26]?.url).toContain("dry_run=true");
  });
});

describe("syncCreemCatalog and verifyCreemCatalog", () => {
  const products: CreemProductRequest[] = [
    {
      name: "App Annual",
      description: "Annual plan",
      price: 4900,
      currency: "USD",
      billing_type: "recurring",
      billing_period: "every-year",
      tax_mode: "inclusive",
      tax_category: "saas",
      external_id: "app_annual",
      features: [
        {
          type: "licenseKey",
          description: "Desktop license key",
          license_key: {
            activation_limit: 3,
            expiry: { interval: "year", interval_count: 1 },
          },
        },
      ],
    },
    {
      name: "App Lifetime",
      description: "Onetime plan",
      price: 7900,
      currency: "USD",
      billing_type: "onetime",
      tax_mode: "inclusive",
      tax_category: "saas",
      external_id: "app_lifetime",
    },
  ];

  test("upserts idempotently and verifies read-only without mutating", async () => {
    const stored: CreemProduct = {
      id: "prod_abc",
      mode: "sandbox",
      object: "product",
      name: "App Annual",
      description: "Annual plan",
      price: 4900,
      currency: "USD",
      billing_type: "recurring",
      billing_period: "every-year",
      status: "active",
      tax_mode: "inclusive",
      tax_category: "saas",
      external_id: "app_annual",
      metadata: {},
      features: [
        {
          id: "feat_1",
          type: "licenseKey",
          description: "Desktop license key",
          license_key: {
            activation_limit: 3,
            expiry: { interval: "year", interval_count: 1 },
          },
        },
      ],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      write_result: { result: "created", dry_run: true, changes: [], warnings: [] },
    };

    const { fetcher, recorded } = makeFakeFetch((req) => {
      if (req.method === "GET" && req.url.includes("/v1/products/search")) {
        return {
          body: {
            items: [
              stored,
              {
                ...stored,
                id: "prod_life",
                name: "App Lifetime",
                description: "Onetime plan",
                price: 7900,
                billing_type: "onetime",
                billing_period: "once",
                external_id: "app_lifetime",
                features: [],
              },
            ],
            pagination: {
              total_records: 2,
              total_pages: 1,
              current_page: 1,
              next_page: null,
              prev_page: null,
            },
          },
        };
      }
      return { body: stored };
    });

    const client = createCreemClient({ apiKey: TEST_API_KEY, fetch: fetcher });
    const synced = await syncCreemCatalog(
      client,
      {
        products,
        productGroups: [
          {
            name: "Plans",
            external_id: "app_group",
            products: [{ external_id: "app_annual" }],
            upgrades_enabled: true,
            upgrade_behavior: "proration-none",
          },
        ],
      },
      { dryRun: true },
    );
    expect(synced.products[0]?.result).toBe("created");
    expect(recorded[0]?.url).toContain("/v1/products?dry_run=true");
    expect(recorded[1]?.url).toContain("/v1/products?dry_run=true");
    expect(recorded[2]?.url).toContain("/v1/product-groups?dry_run=true");

    const okReport = await verifyCreemCatalog(client, products);
    expect(okReport.ok).toBe(true);
    expect(okReport.matched).toEqual([
      { externalId: "app_annual", id: "prod_abc" },
      { externalId: "app_lifetime", id: "prod_life" },
    ]);

    stored.price = 2900;
    const mismatchReport = await verifyCreemCatalog(client, products);
    expect(mismatchReport.ok).toBe(false);
    expect(mismatchReport.mismatches).toEqual([
      { externalId: "app_annual", field: "price", expected: 4900, actual: 2900 },
    ]);
  });
});
