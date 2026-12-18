import type { Client } from "@hey-api/client-fetch";

/**
 * Tells the platform which payment method the shopper chose for this cart so
 * the cart can be validated/re-priced against it (e.g. payment-method-specific
 * promotions). Callers refresh the cart afterwards.
 *
 * PUT /v2/carts/:cartId/payment-method/:paymentId with a JSON:API body
 * ({ data: { type, id } }) — the endpoint rejects a missing `data` field with
 * 422. Throws on a non-2xx response so the caller can surface it.
 */
export async function setCartPaymentMethod(
  client: Client,
  cartId: string,
  paymentId: string,
): Promise<void> {
  const res = await client.put({
    url: `/v2/carts/${encodeURIComponent(cartId)}/payment-method/${encodeURIComponent(paymentId)}`,
    headers: { "Content-Type": "application/json" },
    body: { data: { type: "payment_method", id: paymentId } },
    security: [{ scheme: "bearer", type: "http" }],
  });
  if ((res as { error?: unknown }).error) {
    throw (res as { error: unknown }).error;
  }
}
