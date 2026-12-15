// WARNING: managed by devkit v1: edit in https://github.com/neoromantic/devkit/blob/main/templates/creem/creem.ts, spec https://github.com/neoromantic/devkit/blob/main/docs/standards/paid-readiness.md
import { createHmac, timingSafeEqual } from "node:crypto";

export const CREEM_LIVE_BASE_URL = "https://api.creem.io";
export const CREEM_TEST_BASE_URL = "https://test-api.creem.io";
export const CREEM_PORTAL_LOGIN_URL = "https://creem.io/portal/login";
export const CREEM_DEFAULT_USER_AGENT = "devkit-creem/1.0";

export type CreemEnvironmentMode = "test" | "prod" | "sandbox";
export type CreemBillingType = "recurring" | "onetime";
export type CreemBillingPeriod =
  "every-month" | "every-three-months" | "every-six-months" | "every-year" | "custom" | "once";
export type CreemTaxMode = "inclusive" | "exclusive";
export type CreemTaxCategory = "saas" | "digital-goods-service" | "ebooks";
export type CreemUpgradeBehavior =
  "proration-charge-immediately" | "proration-charge" | "proration-none";

export interface CreemSandboxResponse {
  apiKey: string;
  storeId: string;
  claimToken: string;
  claimUrl: string;
  expiresAt: string;
}

export interface CreemLicenseKeyExpiry {
  interval: "day" | "month" | "year";
  interval_count: number;
}

export interface CreemLicenseKeyFeatureRequest {
  id?: string;
  external_id?: string | null;
  type: "licenseKey";
  description: string;
  license_key: {
    activation_limit: number | null;
    expiry: CreemLicenseKeyExpiry | null;
  };
}

export interface CreemProductFeature {
  id: string;
  type: string;
  description: string;
  external_id?: string | null;
  license_key?: {
    activation_limit: number | null;
    expiry: CreemLicenseKeyExpiry | null;
  } | null;
}

export interface CreemProductRequest {
  name: string;
  description: string;
  price: number;
  currency: string;
  billing_type: CreemBillingType;
  billing_period?: CreemBillingPeriod;
  recurring_interval?: "day" | "week" | "month" | "year";
  recurring_interval_count?: number;
  tax_mode?: CreemTaxMode;
  business_net_pricing?: boolean;
  tax_category?: CreemTaxCategory;
  pay_what_you_want?: boolean;
  suggested_price?: number;
  trial_period_days?: number;
  trial_price?: number;
  default_success_url?: string;
  image_url?: string;
  image_urls?: string[];
  external_id: string;
  metadata?: Record<string, string | number | boolean>;
  abandoned_cart_recovery_enabled?: boolean;
  cancel_reason_email_enabled?: boolean;
  features?: CreemLicenseKeyFeatureRequest[];
  status?: "active" | "archived";
}

export interface CreemProduct {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  billing_type: CreemBillingType;
  billing_period: string;
  recurring_interval?: string | null;
  recurring_interval_count?: number | null;
  trial_period_days?: number | null;
  trial_price?: number | null;
  status: "active" | "archived";
  tax_mode: CreemTaxMode;
  tax_category: string;
  product_url?: string;
  default_success_url?: string | null;
  external_id: string | null;
  metadata: Record<string, unknown>;
  features?: CreemProductFeature[];
  created_at: string;
  updated_at: string;
  write_result?: {
    result: "created" | "updated" | "unchanged";
    dry_run: boolean;
    changes: Array<{ path: string; from: unknown; to: unknown }>;
    warnings: Array<{ code: string; path: string; key?: string }>;
  };
}

export interface CreemPagination {
  total_records: number;
  total_pages: number;
  current_page: number;
  next_page: number | null;
  prev_page: number | null;
}

export interface CreemListResponse<T> {
  items: T[];
  pagination: CreemPagination;
}

export interface CreemProductGroupRequest {
  name: string;
  description?: string;
  external_id: string;
  products: Array<{ external_id: string } | { id: string }>;
  upgrades_enabled?: boolean;
  upgrade_behavior?: CreemUpgradeBehavior;
  upsells_enabled?: boolean;
  is_active?: boolean;
}

export interface CreemProductGroup {
  id: string;
  name: string;
  description?: string | null;
  external_id?: string | null;
  upgrades_enabled?: boolean;
  upgrade_behavior?: CreemUpgradeBehavior;
  is_active?: boolean;
  products?: Array<{ id: string; external_id?: string | null }>;
  write_result?: {
    result: "created" | "updated" | "unchanged";
    dry_run: boolean;
  };
}

export interface CreemCheckoutRequest {
  request_id?: string;
  product_id: string;
  units?: number;
  custom_price?: number;
  trial_period_days?: number;
  discount_code?: string;
  affiliate_code?: string;
  customer?: {
    id?: string;
    email?: string;
    name?: string;
  };
  custom_fields?: Array<Record<string, unknown>>;
  success_url?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface CreemCustomer {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  email: string;
  name?: string | null;
  country: string;
  external_id?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CreemOrder {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  customer?: string | CreemCustomer;
  product: string | CreemProduct;
  transaction?: string;
  discount?: string;
  amount: number;
  sub_total?: number;
  tax_amount?: number;
  discount_amount?: number;
  amount_due?: number;
  amount_paid?: number;
  currency: string;
  status: string;
  type: CreemBillingType;
  affiliate?: string;
  created_at: string;
  updated_at: string;
}

export interface CreemSubscription {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  product: string | CreemProduct;
  customer: string | CreemCustomer;
  collection_method: string;
  status:
    "active" | "canceled" | "unpaid" | "paused" | "trialing" | "scheduled_cancel" | "past_due";
  last_transaction_id?: string | null;
  last_transaction_date?: string | null;
  next_transaction_date?: string | null;
  current_period_start_date?: string | null;
  current_period_end_date?: string | null;
  canceled_at?: string | null;
  created_at: string;
  updated_at: string;
  metadata?: Record<string, unknown>;
}

export interface CreemTransaction {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  amount: number;
  amount_paid?: number;
  discount_amount?: number;
  currency: string;
  type: "payment" | "invoice";
  tax_country?: string | null;
  tax_amount?: number;
  status: string;
  refunded_amount?: number | null;
  order?: string;
  subscription?: string;
  customer?: string;
  description?: string;
  period_start?: number;
  period_end?: number;
  created_at: number;
}

export interface CreemLicenseInstance {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  name: string;
  status: "active" | "deactivated";
  created_at: string;
}

export interface CreemLicense {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  product_id: string;
  status: "inactive" | "active" | "expired" | "disabled";
  key: string;
  activation: number;
  activation_limit?: number | null;
  expires_at?: string | null;
  created_at: string;
  instance?: CreemLicenseInstance | null;
}

export interface CreemCheckout {
  id: string;
  mode: CreemEnvironmentMode;
  object: string;
  status: string;
  request_id?: string | null;
  product: string | CreemProduct;
  units?: number;
  order?: CreemOrder | null;
  subscription?: string | CreemSubscription | null;
  customer?: string | CreemCustomer | null;
  checkout_url?: string | null;
  success_url?: string | null;
  license_keys?: CreemLicense[];
  metadata?: Record<string, unknown>;
}

export interface CreemDiscountRequest {
  name: string;
  code: string;
  type: "percentage" | "fixed";
  amount?: number;
  currency?: string;
  percentage?: number;
  expiry_date?: string;
  max_redemptions?: number;
  duration?: "forever" | "once" | "repeating";
  duration_in_months?: number;
  applies_to_products?: string[];
  applies_to_product_external_ids?: string[];
  external_id?: string;
}

export interface CreemStatsSummary {
  store_id: string;
  totals: {
    totalProducts: number;
    totalSubscriptions: number;
    totalCustomers: number;
    totalPayments: number;
    activeSubscriptions: number;
    totalRevenue: number;
    totalNetRevenue: number;
    netMonthlyRecurringRevenue: number;
    monthlyRecurringRevenue: number;
  };
  periods?: Array<{
    timestamp: number;
    grossRevenue: number;
    netRevenue: number;
  }>;
}

export interface CreemWebhookEvent {
  id: string;
  eventType: string;
  created_at: number;
  object: Record<string, unknown>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class CreemApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly traceId: string | null;
  readonly details: unknown;
  readonly retryAfterMs: number | null;

  constructor(options: {
    message: string;
    status: number;
    code?: string;
    traceId?: string | null;
    details?: unknown;
    retryAfterMs?: number | null;
  }) {
    super(options.message);
    this.name = "CreemApiError";
    this.status = options.status;
    this.code = options.code ?? `http_${options.status}`;
    this.traceId = options.traceId ?? null;
    this.details = options.details;
    this.retryAfterMs = options.retryAfterMs ?? null;
  }
}

export function resolveCreemBaseUrl(apiKey: string, baseUrl?: string) {
  if (baseUrl) return baseUrl.replace(/\/+$/, "");
  return apiKey.startsWith("creem_test_") ? CREEM_TEST_BASE_URL : CREEM_LIVE_BASE_URL;
}

export function signCreemWebhook(rawBody: string | Uint8Array, webhookSecret: string) {
  return createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
}

export function verifyCreemSignature(
  rawBody: string | Uint8Array,
  signatureHeader: string | null | undefined,
  webhookSecret: string,
) {
  if (!signatureHeader || !webhookSecret) return false;
  const candidate = signatureHeader.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(candidate)) return false;
  const expected = signCreemWebhook(rawBody, webhookSecret);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function buildQuery(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

function parseRetryAfterMs(header: string | null) {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) return Math.max(0, dateMs - Date.now());
  return null;
}

async function parseErrorResponse(res: Response) {
  const raw = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    const json = JSON.parse(raw);
    if (json && typeof json === "object") parsed = json as Record<string, unknown>;
  } catch {}
  const msgValue = parsed?.message;
  const message = Array.isArray(msgValue)
    ? msgValue.join("; ")
    : typeof msgValue === "string"
      ? msgValue
      : raw || `Creem API error ${res.status}`;
  const code = typeof parsed?.code === "string" ? parsed.code : `http_${res.status}`;
  const traceId = typeof parsed?.trace_id === "string" ? parsed.trace_id : null;
  return new CreemApiError({
    message,
    status: res.status,
    code,
    traceId,
    details: parsed?.details ?? parsed,
    retryAfterMs: parseRetryAfterMs(res.headers.get("retry-after")),
  });
}

export async function createCreemSandbox(options?: {
  baseUrl?: string;
  fetch?: FetchLike;
  userAgent?: string;
}) {
  const fetcher = options?.fetch ?? fetch;
  const baseUrl = (options?.baseUrl ?? CREEM_TEST_BASE_URL).replace(/\/+$/, "");
  const res = await fetcher(`${baseUrl}/v1/sandboxes`, {
    method: "POST",
    headers: {
      "User-Agent": options?.userAgent ?? CREEM_DEFAULT_USER_AGENT,
      Accept: "application/json",
    },
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return (await res.json()) as CreemSandboxResponse;
}

export function createCreemClient(options: {
  apiKey: string;
  baseUrl?: string;
  fetch?: FetchLike;
  userAgent?: string;
}) {
  const baseUrl = resolveCreemBaseUrl(options.apiKey, options.baseUrl);
  const fetcher = options.fetch ?? fetch;
  const userAgent = options.userAgent ?? CREEM_DEFAULT_USER_AGENT;

  async function request<T>(
    method: string,
    path: string,
    opts?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      headers?: Record<string, string | undefined>;
    },
  ) {
    const qs = opts?.query ? buildQuery(opts.query) : "";
    const headers: Record<string, string> = {
      "x-api-key": options.apiKey,
      "User-Agent": userAgent,
      Accept: "application/json",
    };
    if (opts?.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts?.headers) {
      for (const [k, v] of Object.entries(opts.headers)) {
        if (v !== undefined) headers[k] = v;
      }
    }
    const res = await fetcher(`${baseUrl}${path}${qs}`, {
      method,
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as T;
  }

  return {
    baseUrl,
    upsertProduct: (body: CreemProductRequest, opts?: { dryRun?: boolean; createOnly?: boolean }) =>
      request<CreemProduct>("POST", "/v1/products", {
        query: opts?.dryRun ? { dry_run: true } : undefined,
        headers: opts?.createOnly ? { "If-None-Match": "*" } : undefined,
        body,
      }),
    getProduct: (id: string) =>
      request<CreemProduct>("GET", `/v1/products/${encodeURIComponent(id)}`),
    updateProduct: (
      id: string,
      body: Partial<CreemProductRequest>,
      opts?: { dryRun?: boolean; ifMatch?: string },
    ) =>
      request<CreemProduct>("PATCH", `/v1/products/${encodeURIComponent(id)}`, {
        query: opts?.dryRun ? { dry_run: true } : undefined,
        headers: opts?.ifMatch ? { "If-Match": opts.ifMatch } : undefined,
        body,
      }),
    searchProducts: (query?: {
      page_number?: number;
      page_size?: number;
      status?: "active" | "archived";
      external_id?: string;
    }) => request<CreemListResponse<CreemProduct>>("GET", "/v1/products/search", { query }),
    upsertProductGroup: (
      body: CreemProductGroupRequest,
      opts?: { dryRun?: boolean; createOnly?: boolean },
    ) =>
      request<CreemProductGroup>("POST", "/v1/product-groups", {
        query: opts?.dryRun ? { dry_run: true } : undefined,
        headers: opts?.createOnly ? { "If-None-Match": "*" } : undefined,
        body,
      }),
    listProductGroups: (query?: {
      limit?: number;
      starting_after?: string;
      ending_before?: string;
      external_id?: string;
    }) =>
      request<{ items?: CreemProductGroup[]; data?: CreemProductGroup[] }>(
        "GET",
        "/v1/product-groups",
        { query },
      ),
    createCheckout: (body: CreemCheckoutRequest) =>
      request<CreemCheckout>("POST", "/v1/checkouts", { body }),
    getCheckout: (checkoutId: string) =>
      request<CreemCheckout>("GET", "/v1/checkouts", { query: { checkout_id: checkoutId } }),
    createCustomerPortalLink: (customerId: string) =>
      request<{ customer_portal_link: string }>("POST", "/v1/customers/billing", {
        body: { customer_id: customerId },
      }),
    getCustomer: (query: { customer_id?: string; email?: string }) =>
      request<CreemCustomer>("GET", "/v1/customers", { query }),
    listCustomers: (query?: { page_number?: number; page_size?: number }) =>
      request<CreemListResponse<CreemCustomer>>("GET", "/v1/customers/list", { query }),
    listCustomerSubscriptions: (
      customerId: string,
      query?: { page_number?: number; page_size?: number },
    ) =>
      request<CreemListResponse<CreemSubscription>>(
        "GET",
        `/v1/customers/${encodeURIComponent(customerId)}/subscriptions`,
        { query },
      ),
    listCustomerOrders: (
      customerId: string,
      query?: { page_number?: number; page_size?: number },
    ) =>
      request<CreemListResponse<CreemOrder>>(
        "GET",
        `/v1/customers/${encodeURIComponent(customerId)}/orders`,
        { query },
      ),
    listCustomerLicenses: (
      customerId: string,
      query?: { page_number?: number; page_size?: number },
    ) =>
      request<CreemListResponse<CreemLicense>>(
        "GET",
        `/v1/customers/${encodeURIComponent(customerId)}/licenses`,
        { query },
      ),
    getSubscription: (subscriptionId: string) =>
      request<CreemSubscription>("GET", "/v1/subscriptions", {
        query: { subscription_id: subscriptionId },
      }),
    searchSubscriptions: (query?: {
      page_number?: number;
      page_size?: number;
      product_id?: string;
      price_id?: string;
      status?: string;
      customer_id?: string;
    }) =>
      request<CreemListResponse<CreemSubscription>>("GET", "/v1/subscriptions/search", { query }),
    upgradeSubscription: (
      id: string,
      body: { product_id: string; update_behavior?: CreemUpgradeBehavior },
    ) =>
      request<CreemSubscription>("POST", `/v1/subscriptions/${encodeURIComponent(id)}/upgrade`, {
        body,
      }),
    cancelSubscription: (
      id: string,
      body?: { mode?: "immediate" | "scheduled"; onExecute?: "cancel" | "pause" },
    ) =>
      request<CreemSubscription>("POST", `/v1/subscriptions/${encodeURIComponent(id)}/cancel`, {
        body: body ?? {},
      }),
    searchTransactions: (query?: {
      customer_id?: string;
      order_id?: string;
      product_id?: string;
      page_number?: number;
      page_size?: number;
      status?: string;
      created_after?: string;
      created_before?: string;
    }) => request<CreemListResponse<CreemTransaction>>("GET", "/v1/transactions/search", { query }),
    upsertDiscount: (
      body: CreemDiscountRequest,
      opts?: { dryRun?: boolean; createOnly?: boolean; idempotencyKey?: string },
    ) =>
      request<Record<string, unknown>>("POST", "/v1/discounts", {
        query: opts?.dryRun ? { dry_run: true } : undefined,
        headers: {
          ...(opts?.createOnly ? { "If-None-Match": "*" } : {}),
          ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
        },
        body,
      }),
    searchDiscounts: (query?: {
      page_number?: number;
      page_size?: number;
      product_id?: string;
      status?: string;
      type?: string;
    }) =>
      request<CreemListResponse<Record<string, unknown>>>("GET", "/v1/discounts/search", { query }),
    activateLicense: (body: { key: string; instance_name: string }) =>
      request<CreemLicense>("POST", "/v1/licenses/activate", { body }),
    validateLicense: (body: { key: string; instance_id: string }) =>
      request<CreemLicense>("POST", "/v1/licenses/validate", { body }),
    deactivateLicense: (body: { key: string; instance_id: string }) =>
      request<CreemLicense>("POST", "/v1/licenses/deactivate", { body }),
    listAffiliates: (query?: { page_number?: number; page_size?: number }) =>
      request<CreemListResponse<Record<string, unknown>>>("GET", "/v1/affiliates", { query }),
    createAffiliateInvite: (body: { email: string; name: string; program_id?: string }) =>
      request<Record<string, unknown>>("POST", "/v1/affiliates/invites", { body }),
    listAffiliateCommissions: (
      id: string,
      query?: { status?: string; page_number?: number; page_size?: number },
    ) =>
      request<CreemListResponse<Record<string, unknown>>>(
        "GET",
        `/v1/affiliates/${encodeURIComponent(id)}/commissions`,
        { query },
      ),
    createSplit: (body: {
      description?: string;
      type: "store" | "product";
      type_reference: string;
      recipients: Array<{
        recipient_type: "store" | "email";
        recipient_reference: string;
        amount: number;
      }>;
    }) => request<Record<string, unknown>>("POST", "/v1/splits", { body }),
    listSplits: (query?: { page_number?: number; page_size?: number }) =>
      request<CreemListResponse<Record<string, unknown>>>("GET", "/v1/splits", { query }),
    listWebhooks: (query?: { page_number?: number; page_size?: number }) =>
      request<CreemListResponse<Record<string, unknown>>>("GET", "/v1/webhooks", { query }),
    createWebhook: (body: {
      url: string;
      delivery_mode?: "http";
      name?: string;
      events: string[];
    }) => request<Record<string, unknown>>("POST", "/v1/webhooks", { body }),
    getStatsSummary: (query?: {
      currency?: string;
      startDate?: number;
      endDate?: number;
      interval?: string;
    }) => request<CreemStatsSummary>("GET", "/v1/stats/summary", { query }),
  };
}

export type CreemClient = ReturnType<typeof createCreemClient>;

export async function syncCreemCatalog(
  client: Pick<CreemClient, "upsertProduct" | "upsertProductGroup">,
  spec: {
    products: CreemProductRequest[];
    productGroups?: CreemProductGroupRequest[];
  },
  options?: { dryRun?: boolean },
) {
  const products: Array<{
    externalId: string;
    id: string;
    result: string;
    warnings: Array<{ code: string; path: string; key?: string }>;
  }> = [];

  for (const product of spec.products) {
    const res = await client.upsertProduct(product, { dryRun: options?.dryRun });
    products.push({
      externalId: product.external_id,
      id: res.id,
      result: res.write_result?.result ?? "updated",
      warnings: res.write_result?.warnings ?? [],
    });
  }

  const productGroups: Array<{ externalId: string; id: string; result: string }> = [];
  for (const group of spec.productGroups ?? []) {
    const res = await client.upsertProductGroup(group, { dryRun: options?.dryRun });
    productGroups.push({
      externalId: group.external_id,
      id: res.id,
      result: res.write_result?.result ?? "updated",
    });
  }

  return { products, productGroups };
}

export async function verifyCreemCatalog(
  client: Pick<CreemClient, "searchProducts">,
  expectedProducts: CreemProductRequest[],
) {
  const byExternalId = new Map<string, CreemProduct>();
  let page = 1;
  while (true) {
    const res = await client.searchProducts({ page_number: page, page_size: 100 });
    for (const item of res.items) {
      if (item.external_id) byExternalId.set(item.external_id, item);
    }
    if (!res.pagination.next_page || page >= res.pagination.total_pages) break;
    page = res.pagination.next_page;
  }

  const missing: string[] = [];
  const archived: string[] = [];
  const mismatches: Array<{
    externalId: string;
    field: string;
    expected: unknown;
    actual: unknown;
  }> = [];
  const matched: Array<{ externalId: string; id: string }> = [];

  for (const expected of expectedProducts) {
    const actual = byExternalId.get(expected.external_id);
    if (!actual) {
      missing.push(expected.external_id);
      continue;
    }
    if (actual.status !== (expected.status ?? "active")) archived.push(expected.external_id);
    const checks: Array<[string, unknown, unknown]> = [
      ["name", expected.name, actual.name],
      ["price", expected.price, actual.price],
      ["currency", expected.currency, actual.currency],
      ["billing_type", expected.billing_type, actual.billing_type],
      [
        "billing_period",
        expected.billing_period ?? (expected.billing_type === "onetime" ? "once" : undefined),
        actual.billing_period,
      ],
    ];
    if (expected.trial_period_days !== undefined) {
      checks.push([
        "trial_period_days",
        expected.trial_period_days,
        actual.trial_period_days ?? null,
      ]);
    }
    if (expected.tax_mode !== undefined) {
      checks.push(["tax_mode", expected.tax_mode, actual.tax_mode]);
    }
    const wantLicense = expected.features?.find((f) => f.type === "licenseKey")?.license_key;
    if (wantLicense !== undefined) {
      const actualLicense = actual.features?.find((f) => f.type === "licenseKey")?.license_key;
      checks.push([
        "license_key.activation_limit",
        wantLicense.activation_limit,
        actualLicense?.activation_limit ?? null,
      ]);
    }
    let clean = actual.status === (expected.status ?? "active");
    for (const [field, exp, act] of checks) {
      if (exp !== act) {
        mismatches.push({ externalId: expected.external_id, field, expected: exp, actual: act });
        clean = false;
      }
    }
    if (clean) matched.push({ externalId: expected.external_id, id: actual.id });
  }

  return {
    ok: missing.length === 0 && archived.length === 0 && mismatches.length === 0,
    missing,
    archived,
    mismatches,
    matched,
  };
}
