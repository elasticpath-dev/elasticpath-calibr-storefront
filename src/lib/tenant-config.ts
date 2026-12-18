import { cookies, headers } from "next/headers";
import { unstable_cache } from "next/cache";
import { cache } from "react";

/** Cookie holding a per-shopper EP-Context-Tag override, captured from a
 * `?tag=` URL parameter by the proxy (see src/proxy.ts). When present it wins
 * over the configured NEXT_PUBLIC_EP_CONTEXT_TAG / requestHeaders.epContextTag,
 * so a link like `/en/products/x?tag=uk` serves that tag's context everywhere
 * (server + client EP calls, navigation, Plasmic trait). */
export const CONTEXT_TAG_COOKIE = "ep_context_tag";

// Default Plasmic Studio host used when no NEXT_PUBLIC_EP_CMS_HOST (or remote
// cms.host) is configured. Exported so the loaders reference the same value.
export const DEFAULT_PLASMIC_HOST =
  "https://codegen.euwest.storefront.elasticpath.com";

/**
 * A cart line-item field selector, parsed from NEXT_PUBLIC_CART_GROUP_BY /
 * NEXT_PUBLIC_CART_EDITABLE_INPUTS:
 * - "po_number" / "fulfilment.delivery_date" → a custom_inputs value (dot path)
 * - `product_fields[key="purchase_order"]`   → an entry (matched by `key`) of
 *   an array in custom_inputs. The array name is generic — any array works,
 *   e.g. `attributes[key="delivery_date"]` — not just product_fields.
 */
export type CartGroupField =
  | { type: "custom_input"; path: string[]; raw: string }
  | { type: "array_lookup"; arrayName: string; key: string; raw: string };

// <arrayName>[key="<value>"] — arrayName may be a dot path to the array.
const ARRAY_LOOKUP_SELECTOR =
  /^([A-Za-z_][\w.]*)\s*\[\s*key\s*=\s*["']?([^"'\]]+)["']?\s*\]$/;

/** Parses "po_number,fulfilment.delivery_date,product_fields[key=\"po\"]" into
 * an ordered list of cart-field selectors. Blank/invalid entries are dropped. */
export function parseCartGroupBy(raw: string | undefined): CartGroupField[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry): CartGroupField | null => {
      const lookup = entry.match(ARRAY_LOOKUP_SELECTOR);
      if (lookup) {
        const arrayName = lookup[1].trim();
        const key = lookup[2].trim();
        return arrayName && key
          ? { type: "array_lookup", arrayName, key, raw: entry }
          : null;
      }
      const path = entry.split(".").map((p) => p.trim()).filter(Boolean);
      return path.length > 0 ? { type: "custom_input", path, raw: entry } : null;
    })
    .filter((f): f is CartGroupField => f !== null);
}

export type ThemeConfig = {
  brandPrimary: string;
  brandSecondary: string;
  brandAccent: string;
  brandMuted: string;
  ink900: string;
  ink800: string;
  ink700: string;
  ink600: string;
  ink400: string;
  ink300: string;
  ink200: string;
  ink100: string;
  ink50: string;
  success600: string;
  success500: string;
  success400: string;
  error700: string;
  error600: string;
  warning600: string;
  /** Text/foreground color on filled brand buttons (primary & secondary).
   * Default white. From NEXT_PUBLIC_BUTTON_TEXT_COLOR. */
  buttonText: string;
};

export type TenantConfig = {
  epcc: { endpointUrl: string; clientId: string };
  /** Never exposed to Client Components — see ClientTenantConfig. */
  security: { gatekeeperPassword: string };
  auth: {
    passwordProfileId: string;
    oidcProfileIds: string[];
    /** When true, every page requires a signed-in shopper — enforced in proxy.ts. Never exposed to Client Components. */
    requireLogin: boolean;
  };
  currency: { default: string; available: string[] };
  inventory: {
    multiLocation: boolean;
    /** Location slugs to hide from the location selector when multi-location
     * inventory is on. Parsed from NEXT_PUBLIC_EP_INVENTORIES_EXCLUDED_LOCATIONS
     * (comma-separated slugs). */
    excludedLocations: string[];
    /** Location slug selected by default (when the shopper hasn't chosen one).
     * From NEXT_PUBLIC_EP_INVENTORIES_DEFAULT_LOCATION. Falls back to the first
     * available location when empty or not found. */
    defaultLocation: string;
    /** Home delivery vs store collection fulfilment. Only effective when
     * `multiLocation` is also on. When enabled the PDP offers "Home delivery"
     * (stock from the single `homeDeliveryLocation`) or "Store collection"
     * (stock from the chosen store in `storeCollectionLocations`), and
     * add-to-cart is made against that location. */
    fulfilment: {
      enabled: boolean;
      /** Single location slug backing home delivery. */
      homeDeliveryLocation: string;
      /** Location slugs of the stores available for collection. */
      storeCollectionLocations: string[];
      /** When true, the PDP lists only collection stores that have stock for
       * the product, and disables "Store collection" when none do. */
      storeCollectionInStockOnly: boolean;
    };
  };
  /** Extra headers attached to every EPCC API request, when non-empty. */
  requestHeaders: {
    epContextTag?: string;
    environmentId?: string;
    storeId?: string;
  };
  cms: { projectId: string; apiToken: string; preview: boolean; host: string };
  site: { name: string; title: string; description: string };
  theme: ThemeConfig;
  features: {
    searchEnabled: boolean;
    /** Sidebar facets as "attribute|Label|type,…" where type is checkbox
     * (default), radio or slider. A slider facet (e.g. price.float_price)
     * renders a min/max range built from the facet's numeric stats. */
    filterItems: string;
    extensionsExcluded: string[];
    /** Hide catalog hierarchy roots from the top navigation and promote
     * their direct children to top-level nav items instead — see
     * navigation.ts, which derives this from the same /catalog/nodes call
     * (no extra API request). */
    hideNavHierarchy: boolean;
    /** Build the top navigation from a catalog search (query "*", category
     * facets) instead of the hierarchies/nodes APIs. Only takes effect when
     * searchEnabled is also true. From NEXT_PUBLIC_NAV_FROM_SEARCH. */
    navFromSearch: boolean;
    /** Treat the catalog search index as the master source of product data:
     * Plasmic product carousels load their products from search instead of
     * the Product API. Only takes effect when searchEnabled is also true.
     * From NEXT_PUBLIC_SEARCH_MASTER_DATA. */
    searchMasterData: boolean;
    /** Show pricebook "alternative_prices" (from product meta) on the PDP. */
    showAlternativePrices: boolean;
    /** Enable the Bulk / Quick Order page and its header entry point. */
    bulkOrderEnabled: boolean;
    /** Show a "booking reference" input on the cart (like the promo code
     * input). Applying it POSTs to the /v2/booking endpoint via /api/booking.
     * Disabled by default. From NEXT_PUBLIC_BOOKING_REF_ENABLED. */
    bookingRefEnabled: boolean;
    /** Validate the cart against the chosen payment method at checkout: when
     * on, selecting a payment method calls
     * PUT /v2/carts/:cartId/payment-method/:paymentId and then refreshes the
     * cart (so payment-dependent promotions/pricing recalculate). Disabled by
     * default. From NEXT_PUBLIC_VALIDATE_CART_ON_PAYMENT_METHOD. */
    validateCartOnPaymentMethod: boolean;
    /** Load checkout shipping methods + prices from the platform endpoint
     * POST /v2/carts/:cartId/calculate/shipping instead of the built-in
     * hardcoded list. From NEXT_PUBLIC_DYNAMIC_SHIPPING_CALCULATION. */
    dynamicShippingCalculation: boolean;
    /** Enable Point Management (manager-only account area + header balance, all
     * backed by the point-managements Custom API). No calls/UI when off.
     * Disabled by default. From NEXT_PUBLIC_POINT_MANAGEMENT_ENABLED. */
    pointManagementEnabled: boolean;
    /** When a product has no price in the selected currency: default is a
     * disabled Add to Cart; when true, hide the Add to Cart button entirely
     * (PDP, search, carousels). From NEXT_PUBLIC_HIDE_ADD_TO_CART_WHEN_NO_PRICE. */
    hideAddToCartWhenNoPrice: boolean;
    /** When a product has no price and the shopper is signed out, show a
     * "Login to see price" button (opens the login overlay) instead of a
     * disabled/hidden Add to Cart. From NEXT_PUBLIC_LOGIN_TO_SEE_PRICE. */
    loginToSeePrice: boolean;
    /** Hide the "create account" link on the login overlay — shoppers can log
     * in but not self-register. From NEXT_PUBLIC_DISABLE_REGISTRATION. */
    disableRegistration: boolean;
    /** Preview store: shows a "Preview Mode" announcement bar above the header
     * on every page, with a Preview Cart control that sets the cart's
     * `snapshot_date` so prices/promotions resolve as of a future moment. Off
     * by default. From NEXT_PUBLIC_PREVIEW_MODE. */
    previewMode: boolean;
    /** Non-transactional "marketing" storefront: until a shopper signs in, no
     * calls are made to the Elastic Path endpoint (no access token, catalog,
     * cart or navigation) — only Plasmic content renders. Signing in lifts the
     * hold and the storefront behaves normally. */
    marketingMode: boolean;
    /** Show a per-product purchase history on the PDP for signed-in shoppers:
     * a "View purchase history" trigger opens a drawer where they pick a
     * window (7 days – 1 year) and see units/orders bucketed by day/week/month. */
    purchaseHistoryEnabled: boolean;
    /** Which alternative pricebooks to surface and their display labels, in
     * order. Parsed from NEXT_PUBLIC_ALTERNATIVE_PRICE_BOOKS in the form
     * "pricebookId1|Retail Price,pricebookId2|Members Price". When empty and
     * showAlternativePrices is on, every alternative price is shown using its
     * own meta `name` as the label. */
    alternativePriceBooks: Array<{ pricebookId: string; label: string }>;
    /** Cache the (expensive, ~30-call) top-navigation build in the Data Cache,
     * cleared only via /api/navigation/clear-cache. Default true. Set to false
     * to rebuild the nav on every request — useful while editing the catalog
     * hierarchy. From NEXT_PUBLIC_NAVIGATION_CACHE ("false" disables). */
    navigationCache: boolean;
  };
  payments: {
    stripePublishableKey: string;
    stripeAccountId?: string;
    paypalEnabled: boolean;
    /** Show the Card (Stripe) method. Default true. Card also requires a
     * publishable key — no key means no Card regardless of this flag. */
    cardEnabled: boolean;
    /** Show the Cash on Delivery (manual gateway) method. Default true. */
    codEnabled: boolean;
    /** Show the Purchase Order method. Default true. Still hidden for B2C on an
     * Elastic Path–hosted store (PO is a B2B concept). */
    poEnabled: boolean;
  };
  ui: {
    defaultCartMode: "drawer" | "full";
    defaultShoppingMode: "b2c" | "b2b";
    /** True when the resolved endpoint is Elastic Path–hosted (SaaS) — shopping mode is fixed to B2C. */
    shoppingModeLocked: boolean;
    cartViewMode: "list" | "grid";
    /** Category & search results: when true, replace pagination with infinite
     * scroll (lazy-load the next page as the shopper nears the bottom, until
     * there are no more results). From NEXT_PUBLIC_LAZY_LOAD_RESULTS. */
    lazyLoadResults: boolean;
    /** Use 100% of the viewport width for the whole shell (header, footer,
     * content, cart, checkout) instead of the default centered max-width —
     * wired through the --shell-max-width CSS vars (see globals.css /
     * app/layout.tsx) plus wider product-grid column counts. */
    fullWidth: boolean;
    /** Where the desktop top navigation renders: "inline" (centered between
     * logo and action icons, the default), "below" (its own full-width row
     * under the logo row, left-aligned) or "below-center" (same row,
     * centered). */
    headerNavPosition: "inline" | "below" | "below-center";
    /** Desktop nav dropdown style: "mega" (multi-column mega menu, the
     * default) or "cascade" (drill-down panel — click a child to open its
     * children in a new column beside it). */
    navStyle: "mega" | "cascade";
    /** Cart line-item fields to group the full cart view by (list and grid).
     * When set, items are grouped by the unique combination of these fields'
     * values. Parsed from NEXT_PUBLIC_CART_GROUP_BY. Empty = no grouping. */
    cartGroupBy: CartGroupField[];
    /** Cart line-item custom inputs the shopper can edit inline on the full
     * cart view — each renders an input box (empty when unset). Same selector
     * syntax as cartGroupBy. Parsed from NEXT_PUBLIC_CART_EDITABLE_INPUTS. */
    cartEditableInputs: CartGroupField[];
    /** Show each bundle component option's product image (thumbnail) in the
     * bundle configurator. From NEXT_PUBLIC_SHOW_BUNDLE_OPTION_IMAGES. */
    showBundleOptionImages: boolean;
  };
  analytics: { posthogKey: string; posthogHost: string };
  /** Agentic chat widget. When enabled, the root layout injects the widget
   * script on every page. Configured via NEXT_PUBLIC_AGENTIC_*. */
  agentic: {
    enabled: boolean;
    /** Widget script src. */
    src: string;
    /** data-store-id attribute (falls back to NEXT_PUBLIC_STORE_ID). */
    storeId: string;
    /** data-agent attribute — the agent slug. */
    agent: string;
    /** data-api-base-url attribute — the agent API base URL. */
    apiBaseUrl: string;
  };
  /** Product questions widget. When enabled, the PDP renders the widget's
   * mount point (`<div data-yd-questions data-product="<sku>">`) and loads
   * its script — PDP only, not the root layout. Configured via
   * NEXT_PUBLIC_PRODUCT_QUESTIONS_*. */
  productQuestions: {
    enabled: boolean;
    /** Widget script src. */
    src: string;
    /** data-store-id attribute (falls back to NEXT_PUBLIC_STORE_ID). */
    storeId: string;
    /** data-domain attribute — the questions API origin. */
    domain: string;
    /** data-workflow-slug attribute. */
    workflowSlug: string;
    /** data-endpoint attribute — path under `domain`. */
    endpoint: string;
    /** data-environment-id attribute (falls back to NEXT_PUBLIC_ENVIRONMENT_ID). */
    environmentId: string;
  };
};

/**
 * The subset of TenantConfig safe to ship to Client Components (no
 * server-only fields). `cms.apiToken` is included deliberately — it's a
 * Plasmic Loader API token, which is already NEXT_PUBLIC_-prefixed and
 * shipped to the browser in single-tenant mode today; the client-side
 * Plasmic loader (see plasmic-loader.ts) genuinely needs it to hydrate
 * interactive CMS content for the resolved tenant.
 */
export type ClientTenantConfig = {
  epccEndpointUrl: string;
  epccClientId: string;
  passwordProfileId: string;
  oidcProfileIds: string[];
  multiLocation: boolean;
  /** Location slugs to hide from the location selector — see
   * TenantConfig.inventory.excludedLocations. */
  excludedLocations: string[];
  /** Default location slug — see TenantConfig.inventory.defaultLocation. */
  defaultLocation: string;
  /** Home delivery / store collection — see TenantConfig.inventory.fulfilment.
   * Already gated on multiLocation (enabled is false when multiLocation is off). */
  fulfilment: TenantConfig["inventory"]["fulfilment"];
  storeName: string;
  brandInk900: string;
  /** Non-transactional marketing mode — see TenantConfig.features.marketingMode.
   * On the client, "hold EP APIs until signed in" = marketingMode && !isAuthenticated. */
  marketingMode: boolean;
  /** Show the booking-reference input on the cart — see features.bookingRefEnabled. */
  bookingRefEnabled: boolean;
  /** See features.validateCartOnPaymentMethod. */
  validateCartOnPaymentMethod: boolean;
  /** See features.dynamicShippingCalculation. */
  dynamicShippingCalculation: boolean;
  /** Enable Point Management — see features.pointManagementEnabled. */
  pointManagementEnabled: boolean;
  /** Hide (vs disable) Add to Cart when there's no price — see features.hideAddToCartWhenNoPrice. */
  hideAddToCartWhenNoPrice: boolean;
  /** Show "Login to see price" (signed out, no price) — see features.loginToSeePrice. */
  loginToSeePrice: boolean;
  /** Hide the create-account link on the login overlay — see features.disableRegistration. */
  disableRegistration: boolean;
  /** Preview store (announcement bar + Preview Cart control) — see features.previewMode. */
  previewMode: boolean;
  cms: { projectId: string; apiToken: string; preview: boolean; host: string };
  currency: { default: string; available: string[] };
  epContextTag?: string;
  environmentId?: string;
  storeId?: string;
  stripePublishableKey: string;
  stripeAccountId?: string;
  paypalEnabled: boolean;
  /** Show the Card (Stripe) method — also needs a publishable key. */
  cardEnabled: boolean;
  /** Show the Cash on Delivery (manual gateway) method. */
  codEnabled: boolean;
  /** Show the Purchase Order method (still B2B-gated on EP-hosted stores). */
  poEnabled: boolean;
  defaultCartMode: "drawer" | "full";
  defaultShoppingMode: "b2c" | "b2b";
  shoppingModeLocked: boolean;
  cartViewMode: "list" | "grid";
  /** Category & search results use infinite scroll instead of pagination. */
  lazyLoadResults: boolean;
  fullWidth: boolean;
  /** Needed client-side by StorefrontNavigation (Plasmic-driven nav):
   * componentProps on PlasmicComponent only reach the Studio root, not
   * nested code components, so the nav style can't be threaded as a prop. */
  navStyle: "mega" | "cascade";
  /** Cart line-item fields the full cart view groups by (list + grid). */
  cartGroupBy: CartGroupField[];
  /** Cart line-item custom inputs the shopper can edit inline on the cart. */
  cartEditableInputs: CartGroupField[];
  /** Show each bundle option's product image in the bundle configurator. */
  showBundleOptionImages: boolean;
  /** PostHog config — the client initializes analytics from this at runtime
   * (see AnalyticsInit), so the key can come from the tenant-config endpoint
   * rather than a build-time NEXT_PUBLIC_ var. */
  analytics: { posthogKey: string; posthogHost: string };
};

export function toClientTenantConfig(config: TenantConfig): ClientTenantConfig {
  return {
    epccEndpointUrl: config.epcc.endpointUrl,
    epccClientId: config.epcc.clientId,
    passwordProfileId: config.auth.passwordProfileId,
    oidcProfileIds: config.auth.oidcProfileIds,
    multiLocation: config.inventory.multiLocation,
    excludedLocations: config.inventory.excludedLocations,
    defaultLocation: config.inventory.defaultLocation,
    // `fulfilment` may be missing on a tenant config cached (unstable_cache,
    // 24h) by an older deploy, so never assume its fields exist.
    fulfilment: {
      enabled:
        config.inventory.multiLocation &&
        !!config.inventory.fulfilment?.enabled,
      homeDeliveryLocation:
        config.inventory.fulfilment?.homeDeliveryLocation ?? "",
      storeCollectionLocations:
        config.inventory.fulfilment?.storeCollectionLocations ?? [],
      storeCollectionInStockOnly:
        config.inventory.fulfilment?.storeCollectionInStockOnly ?? false,
    },
    marketingMode: config.features.marketingMode,
    bookingRefEnabled: config.features.bookingRefEnabled,
    // `?? false`: tolerate a config cached (24h) by an older deploy.
    validateCartOnPaymentMethod:
      config.features.validateCartOnPaymentMethod ?? false,
    dynamicShippingCalculation: config.features.dynamicShippingCalculation ?? false,
    pointManagementEnabled: config.features.pointManagementEnabled,
    hideAddToCartWhenNoPrice: config.features.hideAddToCartWhenNoPrice,
    loginToSeePrice: config.features.loginToSeePrice,
    disableRegistration: config.features.disableRegistration,
    previewMode: config.features.previewMode,
    storeName: config.site.name,
    brandInk900: config.theme.ink900,
    currency: config.currency,
    cms: config.cms,
    epContextTag: config.requestHeaders.epContextTag,
    environmentId: config.requestHeaders.environmentId,
    storeId: config.requestHeaders.storeId,
    stripePublishableKey: config.payments.stripePublishableKey,
    stripeAccountId: config.payments.stripeAccountId,
    paypalEnabled: config.payments.paypalEnabled,
    cardEnabled: config.payments.cardEnabled,
    codEnabled: config.payments.codEnabled,
    poEnabled: config.payments.poEnabled,
    defaultCartMode: config.ui.defaultCartMode,
    defaultShoppingMode: config.ui.defaultShoppingMode,
    shoppingModeLocked: config.ui.shoppingModeLocked,
    cartViewMode: config.ui.cartViewMode,
    lazyLoadResults: config.ui.lazyLoadResults,
    fullWidth: config.ui.fullWidth,
    navStyle: config.ui.navStyle,
    cartGroupBy: config.ui.cartGroupBy,
    cartEditableInputs: config.ui.cartEditableInputs,
    showBundleOptionImages: config.ui.showBundleOptionImages,
    analytics: config.analytics,
  };
}

async function getRequestHostname(): Promise<string> {
  try {
    const h = await headers();
    const raw = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    return raw.split(":")[0].toLowerCase().trim();
  } catch {
    return ""; // outside request context (e.g. build time)
  }
}

function normalizeHex(v: string | undefined, fallback: string): string {
  if (!v) return fallback;
  return v.startsWith("#") ? v : `#${v}`;
}

/** Constrains an env/API-supplied value to an allowed set, else the fallback. */
function oneOf<T extends string>(
  v: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(v as T) ? (v as T) : fallback;
}

/** Normalizes an "excluded" list (extensions, etc.) from the tenant config,
 * which may arrive as a string[] or a comma-separated string, into a trimmed,
 * lowercased list. Returns null when there's nothing usable so the caller can
 * fall back to the env default. Lowercasing matches parseExtensions()'s
 * case-insensitive compare. */
function normalizeStringList(raw: unknown): string[] | null {
  const parts = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : null;
  if (!parts) return null;
  const out = parts
    .map((s) => String(s).trim().toLowerCase())
    .filter(Boolean);
  return out.length ? out : null;
}

/** Parses "pricebookId1|Retail Price,pricebookId2|Members Price" into an
 * ordered list. Entries missing an id or label are dropped. */
function parseAlternativePriceBooks(
  raw: string | undefined,
): Array<{ pricebookId: string; label: string }> {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const sep = entry.indexOf("|");
      if (sep === -1) return null;
      const pricebookId = entry.slice(0, sep).trim();
      const label = entry.slice(sep + 1).trim();
      if (!pricebookId || !label) return null;
      return { pricebookId, label };
    })
    .filter((pb): pb is { pricebookId: string; label: string } => pb !== null);
}

/** Normalizes the tenant endpoint's alternative-price-book shape
 * ([{ id, label }]) onto the internal { pricebookId, label } shape. Tolerates
 * either key name; entries missing an id or label are dropped. Falls back to
 * the env-derived list when the response has none. */
function normalizeAlternativePriceBooks(
  v: unknown,
  fallback: Array<{ pricebookId: string; label: string }>,
): Array<{ pricebookId: string; label: string }> {
  if (!Array.isArray(v)) return fallback;
  const out = v
    .map((entry) => {
      const e = entry as Record<string, unknown> | null;
      const pricebookId = e?.id ?? e?.pricebookId;
      const label = e?.label;
      if (typeof pricebookId !== "string" || typeof label !== "string") return null;
      const id = pricebookId.trim();
      const l = label.trim();
      if (!id || !l) return null;
      return { pricebookId: id, label: l };
    })
    .filter((pb): pb is { pricebookId: string; label: string } => pb !== null);
  return out.length > 0 ? out : fallback;
}

// The external tenant config API has been observed sending oidcProfileIds
// as a single raw string (not wrapped in an array) rather than the
// documented string[] shape — normalize both so a lone/comma-separated
// string doesn't get passed downstream as a "string[]" that's actually a
// string (fetchOidcProfiles() calls .map() on it and would throw).
function normalizeOidcProfileIds(v: unknown, fallback: string[]): string[] {
  if (Array.isArray(v)) {
    const ids = v.filter((id): id is string => typeof id === "string" && !!id);
    return ids.length ? ids : fallback;
  }
  if (typeof v === "string" && v.trim()) {
    return v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return fallback;
}

/**
 * Reads every current NEXT_PUBLIC_* var directly — this is today's
 * single-tenant behavior, centralized into one place instead of scattered
 * module-load consts. Used both as the entire config when MULTI_TENANT_MODE
 * is off, and as the multi-tenant fallback when the external config API is
 * unreachable or the domain is unregistered.
 */
export function buildTenantConfigFromEnv(): TenantConfig {
  const e = process.env;
  const defaultCurrency = (
    e.NEXT_PUBLIC_DEFAULT_CURRENCY?.trim() || "USD"
  ).toUpperCase();
  const availableCurrencies = (e.NEXT_PUBLIC_CURRENCIES ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  if (!availableCurrencies.includes(defaultCurrency))
    availableCurrencies.unshift(defaultCurrency);

  const storeName = e.NEXT_PUBLIC_STORE_NAME?.trim() || "Calibr";

  const endpointUrl = e.NEXT_PUBLIC_EPCC_ENDPOINT_URL ?? "";
  const shoppingModeLocked = endpointUrl.includes("elasticpath.com");

  return {
    epcc: { endpointUrl, clientId: e.NEXT_PUBLIC_EPCC_CLIENT_ID ?? "" },
    security: { gatekeeperPassword: e.GATEKEEPER_PASSWORD?.trim() ?? "" },
    auth: {
      passwordProfileId: e.NEXT_PUBLIC_PASSWORD_PROFILE_ID ?? "",
      oidcProfileIds: (e.NEXT_PUBLIC_OIDC_PROFILE_IDS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      requireLogin: e.REQUIRE_LOGIN === "true",
    },
    currency: { default: defaultCurrency, available: availableCurrencies },
    inventory: {
      multiLocation: e.NEXT_PUBLIC_EP_INVENTORIES_MULTI_LOCATION === "true",
      excludedLocations: (e.NEXT_PUBLIC_EP_INVENTORIES_EXCLUDED_LOCATIONS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      defaultLocation:
        e.NEXT_PUBLIC_EP_INVENTORIES_DEFAULT_LOCATION?.trim() ?? "",
      fulfilment: {
        enabled: e.NEXT_PUBLIC_EP_FULFILMENT_ENABLED === "true",
        homeDeliveryLocation:
          e.NEXT_PUBLIC_EP_HOME_DELIVERY_LOCATION?.trim() ?? "",
        storeCollectionLocations: (
          e.NEXT_PUBLIC_EP_STORE_COLLECTION_LOCATIONS ?? ""
        )
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        storeCollectionInStockOnly:
          e.NEXT_PUBLIC_EP_STORE_COLLECTION_IN_STOCK_ONLY === "true",
      },
    },
    requestHeaders: {
      epContextTag: e.NEXT_PUBLIC_EP_CONTEXT_TAG?.trim() ?? "",
      environmentId: e.NEXT_PUBLIC_ENVIRONMENT_ID?.trim() ?? "",
      storeId: e.NEXT_PUBLIC_STORE_ID?.trim() ?? "",
    },
    cms: {
      projectId: e.NEXT_PUBLIC_EP_CMS_PROJECT_ID ?? "",
      apiToken: e.NEXT_PUBLIC_EP_CMS_API_TOKEN ?? "",
      preview: e.NEXT_PUBLIC_EP_CMS_PREVIEW === "true",
      host: e.NEXT_PUBLIC_EP_CMS_HOST?.trim() || DEFAULT_PLASMIC_HOST,
    },
    site: {
      name: storeName,
      title: e.NEXT_PUBLIC_STORE_TITLE?.trim() || `${storeName} by Elasticpath`,
      description: e.NEXT_PUBLIC_STORE_DESCRIPTION ?? "",
    },
    theme: {
      brandPrimary: normalizeHex(e.NEXT_PUBLIC_BRAND_PRIMARY, "#000000"),
      brandSecondary: normalizeHex(e.NEXT_PUBLIC_BRAND_SECONDARY, "#144e31"),
      brandAccent: normalizeHex(e.NEXT_PUBLIC_BRAND_ACCENT, "#56dc9b"),
      brandMuted: normalizeHex(e.NEXT_PUBLIC_BRAND_MUTED, "#666666"),
      ink900: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_900, "#0e1521"),
      ink800: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_800, "#232c3a"),
      ink700: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_700, "#3d4654"),
      ink600: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_600, "#5c6675"),
      ink400: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_400, "#8c95a3"),
      ink300: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_300, "#c2c8d0"),
      ink200: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_200, "#dde1e6"),
      ink100: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_100, "#eef0f2"),
      ink50: normalizeHex(e.NEXT_PUBLIC_COLOR_INK_50, "#f7f8f9"),
      success600: normalizeHex(e.NEXT_PUBLIC_COLOR_SUCCESS_600, "#18804c"),
      success500: normalizeHex(e.NEXT_PUBLIC_COLOR_SUCCESS_500, "#21a765"),
      success400: normalizeHex(e.NEXT_PUBLIC_COLOR_SUCCESS_400, "#2bcc7e"),
      error700: normalizeHex(e.NEXT_PUBLIC_COLOR_ERROR_700, "#a8341f"),
      error600: normalizeHex(e.NEXT_PUBLIC_COLOR_ERROR_600, "#c2402b"),
      warning600: normalizeHex(e.NEXT_PUBLIC_COLOR_WARNING_600, "#b26a00"),
      buttonText: normalizeHex(e.NEXT_PUBLIC_BUTTON_TEXT_COLOR, "#ffffff"),
    },
    features: {
      searchEnabled: e.NEXT_PUBLIC_SEARCH_ENABLED === "true",
      filterItems: e.NEXT_PUBLIC_FILTER_ITEMS ?? "",
      extensionsExcluded: (e.NEXT_PUBLIC_EXTENSIONS_EXCLUDED ?? "")
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
      hideNavHierarchy: e.NEXT_PUBLIC_HIDE_NAV_HIERARCHY === "true",
      navFromSearch: e.NEXT_PUBLIC_NAV_FROM_SEARCH === "true",
      searchMasterData: e.NEXT_PUBLIC_SEARCH_MASTER_DATA === "true",
      marketingMode: e.NEXT_PUBLIC_MARKETING_MODE === "true",
      showAlternativePrices:
        e.NEXT_PUBLIC_SHOW_ALTERNATIVE_PRICES === "true",
      bulkOrderEnabled: e.NEXT_PUBLIC_BULK_ORDER_ENABLED === "true",
      bookingRefEnabled: e.NEXT_PUBLIC_BOOKING_REF_ENABLED === "true",
      validateCartOnPaymentMethod:
        e.NEXT_PUBLIC_VALIDATE_CART_ON_PAYMENT_METHOD === "true",
      dynamicShippingCalculation: e.NEXT_PUBLIC_DYNAMIC_SHIPPING_CALCULATION === "true",
      pointManagementEnabled:
        e.NEXT_PUBLIC_POINT_MANAGEMENT_ENABLED === "true",
      hideAddToCartWhenNoPrice:
        e.NEXT_PUBLIC_HIDE_ADD_TO_CART_WHEN_NO_PRICE === "true",
      loginToSeePrice: e.NEXT_PUBLIC_LOGIN_TO_SEE_PRICE === "true",
      disableRegistration: e.NEXT_PUBLIC_DISABLE_REGISTRATION === "true",
      previewMode: e.NEXT_PUBLIC_PREVIEW_MODE === "true",
      purchaseHistoryEnabled:
        e.NEXT_PUBLIC_PURCHASE_HISTORY_ENABLED === "true",
      alternativePriceBooks: parseAlternativePriceBooks(
        e.NEXT_PUBLIC_ALTERNATIVE_PRICE_BOOKS,
      ),
      // Cached by default — only "false" opts out.
      navigationCache: e.NEXT_PUBLIC_NAVIGATION_CACHE !== "false",
    },
    payments: {
      stripePublishableKey: e.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "",
      stripeAccountId: e.NEXT_PUBLIC_STRIPE_ACCOUNT_ID || undefined,
      paypalEnabled: e.NEXT_PUBLIC_PAYPAL_ENABLED === "true",
      // Card / Cash on Delivery / Purchase Order are enabled by default —
      // only "false" opts out.
      cardEnabled: e.NEXT_PUBLIC_PAYMENT_CARD_ENABLED !== "false",
      codEnabled: e.NEXT_PUBLIC_PAYMENT_COD_ENABLED !== "false",
      poEnabled: e.NEXT_PUBLIC_PAYMENT_PO_ENABLED !== "false",
    },
    ui: {
      defaultCartMode:
        (e.NEXT_PUBLIC_DEFAULT_CART_MODE as "drawer" | "full" | undefined) ??
        "drawer",
      defaultShoppingMode: shoppingModeLocked
        ? "b2c"
        : ((e.NEXT_PUBLIC_DEFAULT_SHOPPING_MODE as "b2c" | "b2b" | undefined) ??
          "b2c"),
      shoppingModeLocked,
      cartViewMode:
        (e.NEXT_PUBLIC_CART_VIEW_MODE as "list" | "grid" | undefined) ?? "list",
      lazyLoadResults: e.NEXT_PUBLIC_LAZY_LOAD_RESULTS === "true",
      fullWidth: e.NEXT_PUBLIC_FULL_WIDTH === "true",
      headerNavPosition: oneOf(
        e.NEXT_PUBLIC_HEADER_NAV_POSITION,
        ["inline", "below", "below-center"],
        "inline",
      ),
      navStyle: oneOf(e.NEXT_PUBLIC_NAV_STYLE, ["mega", "cascade"], "mega"),
      cartGroupBy: parseCartGroupBy(e.NEXT_PUBLIC_CART_GROUP_BY),
      cartEditableInputs: parseCartGroupBy(e.NEXT_PUBLIC_CART_EDITABLE_INPUTS),
      showBundleOptionImages:
        e.NEXT_PUBLIC_SHOW_BUNDLE_OPTION_IMAGES === "true",
    },
    analytics: {
      posthogKey: e.NEXT_PUBLIC_POSTHOG_KEY ?? "",
      posthogHost: e.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com",
    },
    agentic: {
      enabled: e.NEXT_PUBLIC_AGENTIC_ENABLED === "true",
      src:
        e.NEXT_PUBLIC_AGENTIC_SRC?.trim() ||
        "https://chat.elasticpath.solutions/agent-widget.js",
      // Falls back to the store's configured id when a dedicated one isn't set.
      storeId:
        e.NEXT_PUBLIC_AGENTIC_STORE_ID?.trim() ||
        e.NEXT_PUBLIC_STORE_ID?.trim() ||
        "",
      agent: e.NEXT_PUBLIC_AGENTIC_AGENT?.trim() ?? "",
      apiBaseUrl:
        e.NEXT_PUBLIC_AGENTIC_API_BASE_URL?.trim() ||
        "https://api.elasticpath.solutions",
    },
    productQuestions: {
      enabled: e.NEXT_PUBLIC_PRODUCT_QUESTIONS_ENABLED === "true",
      src:
        e.NEXT_PUBLIC_PRODUCT_QUESTIONS_SRC?.trim() ||
        "https://app.younifyd.com/product-questions.js",
      // Both ids fall back to the store's configured values when a dedicated
      // one isn't set.
      storeId:
        e.NEXT_PUBLIC_PRODUCT_QUESTIONS_STORE_ID?.trim() ||
        e.NEXT_PUBLIC_STORE_ID?.trim() ||
        "",
      domain:
        e.NEXT_PUBLIC_PRODUCT_QUESTIONS_DOMAIN?.trim() ||
        "https://eu.younifyd.com",
      workflowSlug:
        e.NEXT_PUBLIC_PRODUCT_QUESTIONS_WORKFLOW_SLUG?.trim() || "elasticpath",
      endpoint: e.NEXT_PUBLIC_PRODUCT_QUESTIONS_ENDPOINT?.trim() || "/questions",
      environmentId:
        e.NEXT_PUBLIC_PRODUCT_QUESTIONS_ENVIRONMENT_ID?.trim() ||
        e.NEXT_PUBLIC_ENVIRONMENT_ID?.trim() ||
        "",
    },
  };
}

// The external config API's actual JSON shape is unknown ahead of time —
// this function is the single seam that maps it onto TenantConfig, with
// buildTenantConfigFromEnv()'s defaults filling in anything missing/invalid.
function normalizeTenantConfig(raw: Record<string, unknown>): TenantConfig {
  const defaults = buildTenantConfigFromEnv();
  const r = raw as Partial<{
    epcc: Partial<TenantConfig["epcc"]>;
    security: Partial<TenantConfig["security"]>;
    auth: Partial<TenantConfig["auth"]>;
    currency: Partial<TenantConfig["currency"]>;
    inventory: Partial<TenantConfig["inventory"]>;
    requestHeaders: Partial<TenantConfig["requestHeaders"]>;
    cms: Partial<TenantConfig["cms"]>;
    site: Partial<TenantConfig["site"]>;
    theme: Partial<ThemeConfig>;
    features: Partial<TenantConfig["features"]>;
    payments: Partial<TenantConfig["payments"]>;
    ui: Partial<TenantConfig["ui"]>;
    analytics: Partial<TenantConfig["analytics"]>;
    agentic: Partial<TenantConfig["agentic"]>;
    productQuestions: Partial<TenantConfig["productQuestions"]>;
  }>;

  const theme = { ...defaults.theme } as ThemeConfig;
  for (const key of Object.keys(theme) as Array<keyof ThemeConfig>) {
    const val = r.theme?.[key];
    if (typeof val === "string" && val)
      theme[key] = normalizeHex(val, defaults.theme[key]);
  }

  const endpointUrl = r.epcc?.endpointUrl || defaults.epcc.endpointUrl;
  const shoppingModeLocked = endpointUrl.includes("elasticpath.com");

  return {
    epcc: {
      endpointUrl,
      clientId: r.epcc?.clientId || defaults.epcc.clientId,
    },
    security: {
      gatekeeperPassword:
        r.security?.gatekeeperPassword ?? defaults.security.gatekeeperPassword,
    },
    auth: {
      passwordProfileId:
        r.auth?.passwordProfileId || defaults.auth.passwordProfileId,
      oidcProfileIds: normalizeOidcProfileIds(
        r.auth?.oidcProfileIds,
        defaults.auth.oidcProfileIds,
      ),
      requireLogin: r.auth?.requireLogin ?? defaults.auth.requireLogin,
    },
    currency: {
      default: r.currency?.default || defaults.currency.default,
      available: r.currency?.available?.length
        ? r.currency.available
        : defaults.currency.available,
    },
    inventory: {
      multiLocation:
        r.inventory?.multiLocation ?? defaults.inventory.multiLocation,
      excludedLocations: r.inventory?.excludedLocations?.length
        ? r.inventory.excludedLocations
        : defaults.inventory.excludedLocations,
      defaultLocation:
        r.inventory?.defaultLocation ?? defaults.inventory.defaultLocation,
      fulfilment: {
        enabled:
          r.inventory?.fulfilment?.enabled ??
          defaults.inventory.fulfilment.enabled,
        homeDeliveryLocation:
          r.inventory?.fulfilment?.homeDeliveryLocation ??
          defaults.inventory.fulfilment.homeDeliveryLocation,
        storeCollectionLocations: r.inventory?.fulfilment
          ?.storeCollectionLocations?.length
          ? r.inventory.fulfilment.storeCollectionLocations
          : defaults.inventory.fulfilment.storeCollectionLocations,
        storeCollectionInStockOnly:
          r.inventory?.fulfilment?.storeCollectionInStockOnly ??
          defaults.inventory.fulfilment.storeCollectionInStockOnly,
      },
    },
    requestHeaders: {
      epContextTag:
        r.requestHeaders?.epContextTag ?? defaults.requestHeaders.epContextTag,
      environmentId:
        r.requestHeaders?.environmentId ?? defaults.requestHeaders.environmentId,
      storeId: r.requestHeaders?.storeId ?? defaults.requestHeaders.storeId,
    },
    cms: {
      projectId: r.cms?.projectId ?? defaults.cms.projectId,
      apiToken: r.cms?.apiToken ?? defaults.cms.apiToken,
      preview: r.cms?.preview ?? defaults.cms.preview,
      host: r.cms?.host?.trim() || defaults.cms.host,
    },
    site: {
      name: r.site?.name || defaults.site.name,
      title: r.site?.title || defaults.site.title,
      description: r.site?.description ?? defaults.site.description,
    },
    theme,
    features: {
      searchEnabled:
        r.features?.searchEnabled ?? defaults.features.searchEnabled,
      filterItems: r.features?.filterItems ?? defaults.features.filterItems,
      // Accept a string[] or a comma-separated string, and lowercase to match
      // parseExtensions()'s case-insensitive compare — same result the env path
      // produces for "DealerSpecification".
      extensionsExcluded:
        normalizeStringList(r.features?.extensionsExcluded) ??
        defaults.features.extensionsExcluded,
      hideNavHierarchy:
        r.features?.hideNavHierarchy ?? defaults.features.hideNavHierarchy,
      navFromSearch:
        r.features?.navFromSearch ?? defaults.features.navFromSearch,
      searchMasterData:
        r.features?.searchMasterData ?? defaults.features.searchMasterData,
      marketingMode: r.features?.marketingMode ?? defaults.features.marketingMode,
      showAlternativePrices:
        r.features?.showAlternativePrices ??
        defaults.features.showAlternativePrices,
      bulkOrderEnabled:
        r.features?.bulkOrderEnabled ?? defaults.features.bulkOrderEnabled,
      bookingRefEnabled:
        r.features?.bookingRefEnabled ?? defaults.features.bookingRefEnabled,
      validateCartOnPaymentMethod:
        r.features?.validateCartOnPaymentMethod ??
        defaults.features.validateCartOnPaymentMethod,
      dynamicShippingCalculation:
        r.features?.dynamicShippingCalculation ??
        defaults.features.dynamicShippingCalculation,
      pointManagementEnabled:
        r.features?.pointManagementEnabled ??
        defaults.features.pointManagementEnabled,
      hideAddToCartWhenNoPrice:
        r.features?.hideAddToCartWhenNoPrice ??
        defaults.features.hideAddToCartWhenNoPrice,
      loginToSeePrice:
        r.features?.loginToSeePrice ?? defaults.features.loginToSeePrice,
      disableRegistration:
        r.features?.disableRegistration ??
        defaults.features.disableRegistration,
      previewMode: r.features?.previewMode ?? defaults.features.previewMode,
      purchaseHistoryEnabled:
        r.features?.purchaseHistoryEnabled ??
        defaults.features.purchaseHistoryEnabled,
      alternativePriceBooks: normalizeAlternativePriceBooks(
        r.features?.alternativePriceBooks,
        defaults.features.alternativePriceBooks,
      ),
      navigationCache:
        r.features?.navigationCache ?? defaults.features.navigationCache,
    },
    payments: {
      stripePublishableKey:
        r.payments?.stripePublishableKey ??
        defaults.payments.stripePublishableKey,
      stripeAccountId:
        r.payments?.stripeAccountId ?? defaults.payments.stripeAccountId,
      paypalEnabled:
        r.payments?.paypalEnabled ?? defaults.payments.paypalEnabled,
      cardEnabled:
        r.payments?.cardEnabled ?? defaults.payments.cardEnabled,
      codEnabled: r.payments?.codEnabled ?? defaults.payments.codEnabled,
      poEnabled: r.payments?.poEnabled ?? defaults.payments.poEnabled,
    },
    ui: {
      defaultCartMode: r.ui?.defaultCartMode ?? defaults.ui.defaultCartMode,
      defaultShoppingMode: shoppingModeLocked
        ? "b2c"
        : r.ui?.defaultShoppingMode ?? defaults.ui.defaultShoppingMode,
      shoppingModeLocked,
      cartViewMode: r.ui?.cartViewMode ?? defaults.ui.cartViewMode,
      lazyLoadResults: r.ui?.lazyLoadResults ?? defaults.ui.lazyLoadResults,
      fullWidth: r.ui?.fullWidth ?? defaults.ui.fullWidth,
      headerNavPosition: oneOf(
        r.ui?.headerNavPosition,
        ["inline", "below", "below-center"],
        defaults.ui.headerNavPosition,
      ),
      navStyle: oneOf(r.ui?.navStyle, ["mega", "cascade"], defaults.ui.navStyle),
      // The endpoint may send either the raw "a,b,c" string or an already
      // structured array — accept both, else fall back to the env default.
      cartGroupBy:
        typeof r.ui?.cartGroupBy === "string"
          ? parseCartGroupBy(r.ui.cartGroupBy)
          : Array.isArray(r.ui?.cartGroupBy)
            ? (r.ui.cartGroupBy as CartGroupField[])
            : defaults.ui.cartGroupBy,
      cartEditableInputs:
        typeof r.ui?.cartEditableInputs === "string"
          ? parseCartGroupBy(r.ui.cartEditableInputs)
          : Array.isArray(r.ui?.cartEditableInputs)
            ? (r.ui.cartEditableInputs as CartGroupField[])
            : defaults.ui.cartEditableInputs,
      showBundleOptionImages:
        r.ui?.showBundleOptionImages ?? defaults.ui.showBundleOptionImages,
    },
    analytics: {
      posthogKey: r.analytics?.posthogKey ?? defaults.analytics.posthogKey,
      posthogHost: r.analytics?.posthogHost ?? defaults.analytics.posthogHost,
    },
    agentic: {
      enabled: r.agentic?.enabled ?? defaults.agentic.enabled,
      src: r.agentic?.src || defaults.agentic.src,
      storeId: r.agentic?.storeId || defaults.agentic.storeId,
      agent: r.agentic?.agent ?? defaults.agentic.agent,
      apiBaseUrl: r.agentic?.apiBaseUrl || defaults.agentic.apiBaseUrl,
    },
    productQuestions: {
      enabled:
        r.productQuestions?.enabled ?? defaults.productQuestions.enabled,
      src: r.productQuestions?.src || defaults.productQuestions.src,
      storeId:
        r.productQuestions?.storeId || defaults.productQuestions.storeId,
      domain: r.productQuestions?.domain || defaults.productQuestions.domain,
      workflowSlug:
        r.productQuestions?.workflowSlug ||
        defaults.productQuestions.workflowSlug,
      endpoint:
        r.productQuestions?.endpoint || defaults.productQuestions.endpoint,
      environmentId:
        r.productQuestions?.environmentId ||
        defaults.productQuestions.environmentId,
    },
  };
}

/**
 * Splits a hostname into its subdomain and root domain, e.g.
 * "acron.mystorefront.com" -> { subdomain: "acron", domain: "mystorefront.com" }.
 * A bare two-label (or shorter) host has no subdomain, e.g.
 * "mystorefront.com" -> { subdomain: "", domain: "mystorefront.com" }.
 * This is a simple first-label split, not a public-suffix-list lookup — it
 * won't correctly separate multi-part TLDs (e.g. "co.uk"), which is fine for
 * tenant domains but worth knowing if custom domains ever need that.
 */
function splitHostname(hostname: string): { domain: string; subdomain: string } {
  const labels = hostname.split(".");
  if (labels.length <= 2) return { domain: hostname, subdomain: "" };
  return { subdomain: labels[0], domain: labels.slice(1).join(".") };
}

async function fetchTenantConfigFromApi(
  hostname: string,
): Promise<Record<string, unknown> | null> {
  const base = process.env.TENANT_CONFIG_API_URL;
  if (!base) return null;
  try {
    const { domain, subdomain } = splitHostname(hostname);
    const url = new URL(`${base}/tenants/${encodeURIComponent(hostname)}/config`);
    url.searchParams.set("domain", domain);
    url.searchParams.set("subdomain", subdomain);
    const res = await fetch(url, {
      headers: process.env.TENANT_CONFIG_API_KEY
        ? { Authorization: `Bearer ${process.env.TENANT_CONFIG_API_KEY}` }
        : undefined,
      next: {
        // 24h TTL — tenant config rarely changes, and an update can be pushed
        // immediately via /api/tenant-config/revalidate (busts the tag below).
        revalidate: 60 * 60 * 24,
        tags: [`tenant-config:${hostname}`],
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null; // never let a config-API outage take the storefront down
  }
}

async function resolveTenantConfigForHostname(
  hostname: string,
): Promise<TenantConfig> {
  if (process.env.MULTI_TENANT_MODE !== "true") {
    return buildTenantConfigFromEnv();
  }
  if (!hostname) return buildTenantConfigFromEnv();

  // A single, shared Data-Cache entry per hostname (24h TTL), keyed by
  // hostname and bustable on demand via revalidateTag(`tenant-config:${hostname}`)
  // from /api/tenant-config/revalidate. Both the render path (getTenantConfig)
  // and the proxy (getTenantConfigForHostname) read this one entry, so a
  // hostname triggers a single upstream call per 24h across every server
  // instance — instead of once per instance/request.
  try {
    return await unstable_cache(
      async () => {
        const raw = await fetchTenantConfigFromApi(hostname);
        // Throw (don't return env defaults) so a transient API outage isn't
        // cached for 24h — unstable_cache only stores successful results.
        if (!raw) throw new Error("tenant-config-unavailable");
        return normalizeTenantConfig(raw);
      },
      ["tenant-config", hostname],
      { revalidate: 60 * 60 * 24, tags: [`tenant-config:${hostname}`] },
    )();
  } catch {
    // The API was unavailable, or this execution context can't use
    // unstable_cache — fetch directly so config stays correct, and fall back to
    // env defaults only if that also fails. Never cached here.
    const raw = await fetchTenantConfigFromApi(hostname);
    return raw ? normalizeTenantConfig(raw) : buildTenantConfigFromEnv();
  }
}

/**
 * Resolves the current request's tenant config. Deduped per-request via
 * React's cache() — safe to call from many files in the same render.
 * Server Components / Route Handlers / Server Actions only — relies on
 * next/headers, which isn't available in Middleware (see
 * getTenantConfigForHostname below for that case).
 *
 * MULTI_TENANT_MODE=true switches from env-var config to a per-hostname
 * fetch against TENANT_CONFIG_API_URL; unset/false keeps today's
 * single-tenant, env-var-only behavior with no network call at all.
 */
export const getTenantConfig = cache(async (): Promise<TenantConfig> => {
  const hostname = await getRequestHostname();
  const config = await resolveTenantConfigForHostname(hostname);

  // Per-request EP-Context-Tag override from the `?tag=` URL param (captured
  // into the ep_context_tag cookie by the proxy). Overriding here — the single
  // source both the server client and the client config (toClientTenantConfig)
  // derive from — makes it apply everywhere the context tag is used.
  let cookieTag = "";
  try {
    cookieTag = (await cookies()).get(CONTEXT_TAG_COOKIE)?.value?.trim() ?? "";
  } catch {
    // Outside request context (e.g. build time) — no cookie available.
  }
  if (cookieTag && cookieTag !== config.requestHeaders.epContextTag) {
    return {
      ...config,
      requestHeaders: { ...config.requestHeaders, epContextTag: cookieTag },
    };
  }
  return config;
});

/**
 * Same resolution logic as getTenantConfig(), but takes the hostname
 * directly instead of reading it via next/headers — for Middleware
 * (src/proxy.ts), which has its own NextRequest.headers and can't use the
 * next/headers APIs. Not cache()-wrapped: middleware calls this once per
 * request, so there's nothing to dedupe.
 */
export async function getTenantConfigForHostname(
  hostname: string,
): Promise<TenantConfig> {
  return resolveTenantConfigForHostname(hostname);
}
