import { createACart, deleteACart } from "@epcc-sdk/sdks-shopper";
import type { Client } from "@hey-api/client-fetch";

export const CART_STORAGE_KEY = "_store_ep_cart";

/**
 * After an order is placed: create a fresh cart, make it the active one, then
 * delete the entire old cart. Create happens first so the shopper is never
 * left without a cart if a step fails.
 *
 * The client must come from createEpClient(): it attaches the
 * EP-Account-Management-Authentication-Token header per request when an
 * account is selected, so the new cart is associated with that account (and
 * is a guest cart otherwise).
 *
 * Returns the new cart id, or null when creation failed (the old cart is then
 * left untouched).
 */
export async function replaceCartAfterOrder(
  client: Client,
  oldCartId: string,
): Promise<{ id: string; cart: unknown } | null> {
  const res = await createACart({
    client,
    body: { data: { name: "Cart" } } as any,
  }).catch(() => null);
  const cart = res?.data?.data;
  const newId = cart?.id;
  if (!newId) return null;

  try {
    localStorage.setItem(CART_STORAGE_KEY, newId);
  } catch {
    // Storage unavailable — the in-memory cart id still switches.
  }

  // Best-effort: the order already exists, a stale cart is harmless.
  await deleteACart({ client, path: { cartID: oldCartId } }).catch(() => null);
  return { id: newId, cart };
}
