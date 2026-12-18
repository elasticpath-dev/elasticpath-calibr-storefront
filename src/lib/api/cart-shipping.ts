import type { Client } from "@hey-api/client-fetch";
import type { ShippingMethod } from "@/components/checkout/shipping/types";

/**
 * Shipping methods + prices for a cart, from the platform:
 *   POST /v2/carts/:cartId/calculate/shipping   (shopper bearer + account token)
 *
 * Expected response (JSON:API-style `data`):
 *   { "data": [
 *       { "id": "standard",               // unique key, stored on the order
 *         "name": "Standard Shipping",    // shown to the shopper
 *         "cost": 1500,                   // minor units (cents)
 *         "currency": "GTQ",
 *         "message": "Free over Q500",    // optional subtitle
 *         "delivery_estimate": { "start": 2, "end": 4, "unit": "days" }, // optional
 *         "sort_order": 1 }               // optional
 *   ] }
 * A map keyed by method id, the long field names of the built-in list
 * (shipping_method / shipping_cost / shipping_message) and an `attributes`
 * wrapper per entry are accepted too.
 *
 * Returns {} on any failure (no hardcoded fallback: it would show wrong prices).
 */
export async function fetchCartShippingMethods(
  client: Client,
  cartId: string,
  signal?: AbortSignal,
): Promise<Record<string, ShippingMethod>> {
  const res = await client.post({
    url: `/v2/carts/${encodeURIComponent(cartId)}/calculate/shipping`,
    headers: { "Content-Type": "application/json" },
    body: {},
    signal,
    security: [{ scheme: "bearer", type: "http" }],
  });
  if ((res as { error?: unknown }).error) {
    throw (res as { error: unknown }).error;
  }
  return normalizeShippingMethods((res as { data?: unknown }).data);
}

export function normalizeShippingMethods(
  raw: unknown,
): Record<string, ShippingMethod> {
  const data = (raw as { data?: unknown })?.data;
  if (!data || typeof data !== "object") return {};
  const entries: [string, Record<string, unknown>][] = Array.isArray(data)
    ? data.map((m, i) => [String(m?.id ?? m?.key ?? i), m])
    : Object.entries(data as Record<string, Record<string, unknown>>);
  const out: Record<string, ShippingMethod> = {};
  entries.forEach(([key, entry], i) => {
    const m = ((entry as { attributes?: Record<string, unknown> })
      .attributes ?? entry) as Record<string, unknown>;
    const name = (m.name ?? m.shipping_method) as string | undefined;
    const cost = Number(m.cost ?? m.shipping_cost);
    if (!key || !name || !Number.isFinite(cost)) return;
    const est = (m.delivery_estimate ?? {}) as Record<string, unknown>;
    out[key] = {
      shipping_method: name,
      shipping_cost: cost,
      currency: String(m.currency ?? "USD"),
      shipping_message: String(m.message ?? m.shipping_message ?? ""),
      delivery_estimate: {
        start: String(est.start ?? ""),
        end: String(est.end ?? ""),
        unit: String(est.unit ?? "days"),
      },
      sort_order: Number(m.sort_order ?? i + 1),
    };
  });
  return out;
}
