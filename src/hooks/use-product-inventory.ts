"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getStock } from "@epcc-sdk/sdks-shopper";
import { useEpClient } from "@/components/ClientProvider";
import { useTenantConfig } from "@/context/TenantConfigContext";
import { fetchLocations } from "@/lib/api/locations";
import { readLocationCookie } from "@/lib/inventory-location";

export type LocationInventory = {
  slug: string;
  name: string;
  available: number;
  total: number;
};

export type FulfilmentMode = "delivery" | "collection";

export type ProductInventory = {
  /** Home delivery / store collection mode. Null unless the tenant enabled
   * fulfilment. In "delivery" mode the active location is the single home
   * delivery location; in "collection" mode it is the chosen store. */
  fulfilment: {
    mode: FulfilmentMode;
    setMode: (mode: FulfilmentMode) => void;
    /** Home delivery location with this product's stock (null if unknown). */
    home: LocationInventory | null;
    /** Collection stores with this product's stock (in-stock only when the
     * tenant's storeCollectionInStockOnly is on). */
    stores: LocationInventory[];
    /** Store collection can't be chosen (in-stock-only is on and no store has stock). */
    collectionDisabled: boolean;
  } | null;
  /** Multi-location inventory is enabled AND this product has per-location stock. */
  enabled: boolean;
  isLoading: boolean;
  /** All (non-excluded) locations with this product's stock. Empty when the
   * product isn't set up for multi-location inventory (falls back to normal
   * add-to-cart, no gating). */
  locations: LocationInventory[];
  selectedSlug: string | null;
  selected: LocationInventory | null;
  available: number | null;
  outOfStock: boolean;
  /** Change the active location for THIS PDP only — updates stock/gating and
   * the location sent on add-to-cart, without touching the universal cookie
   * (header pill, settings, other pages are unaffected). */
  select: (slug: string) => void;
};

/**
 * Fetches a product's inventory across every location in a single getStock call
 * (its `attributes.locations` map holds them all) and joins it with the
 * memoized location list for display names. Resolves the initial location from
 * the universal cookie → tenant default → first, and lets the shopper switch
 * locations for this PDP only (no extra API calls, no cookie change).
 */
export function useProductInventory(
  productId?: string | null,
): ProductInventory {
  const { multiLocation, excludedLocations, defaultLocation, fulfilment } =
    useTenantConfig();
  const fulfilmentOn = multiLocation && fulfilment.enabled;
  const homeSlug = fulfilment.homeDeliveryLocation;
  const storesKey = fulfilment.storeCollectionLocations.join(",");
  const [modeState, setModeState] = useState<FulfilmentMode>("delivery");
  const inStockOnly = fulfilment.storeCollectionInStockOnly;
  const client = useEpClient();
  const excludedKey = excludedLocations.join(",");
  const active = multiLocation && !!client && !!productId;

  const [locations, setLocations] = useState<LocationInventory[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(active);

  useEffect(() => {
    if (!active) {
      setLocations([]);
      setSelectedSlug(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    Promise.all([
      fetchLocations(client),
      getStock({ client, path: { product_uuid: productId! } }).catch(
        () => null,
      ),
    ])
      .then(([locs, stockRes]) => {
        if (cancelled) return;
        const attrs = (
          stockRes as { data?: { data?: { attributes?: unknown } } } | null
        )?.data?.data?.attributes as
          | { locations?: Record<string, { available?: unknown; total?: unknown }> }
          | undefined;
        const stockLocations = attrs?.locations;

        // Product isn't set up for multi-location inventory → fall back to the
        // normal (ungated) add-to-cart flow.
        if (!stockLocations || Object.keys(stockLocations).length === 0) {
          setLocations([]);
          setSelectedSlug(null);
          return;
        }

        const excluded = new Set(excludedKey ? excludedKey.split(",") : []);
        const combined: LocationInventory[] = locs
          .filter((l) => !excluded.has(l.attributes.slug))
          .map((l) => {
            const s = stockLocations[l.attributes.slug];
            return {
              slug: l.attributes.slug,
              name: l.attributes.name,
              available: s ? Number(s.available ?? 0) : 0,
              total: s ? Number(s.total ?? 0) : 0,
            };
          });
        setLocations(combined);

        if (fulfilmentOn) {
          // Fulfilment mode owns the selection: home delivery by default, the
          // first in-stock store once the shopper switches to collection.
          setSelectedSlug(homeSlug || null);
          return;
        }

        const cookie = readLocationCookie();
        const init =
          (cookie && combined.find((c) => c.slug === cookie)) ||
          (defaultLocation &&
            combined.find((c) => c.slug === defaultLocation)) ||
          combined[0];
        if (init) setSelectedSlug(init.slug);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, client, productId, excludedKey, defaultLocation, fulfilmentOn, homeSlug]);

  const home = useMemo(
    () => (fulfilmentOn ? (locations.find((l) => l.slug === homeSlug) ?? null) : null),
    [fulfilmentOn, locations, homeSlug],
  );
  const stores = useMemo(() => {
    if (!fulfilmentOn) return [];
    const wanted = storesKey ? storesKey.split(",") : [];
    // Keep the configured order.
    return wanted
      .map((slug) => locations.find((l) => l.slug === slug))
      .filter((l): l is LocationInventory => !!l)
      .filter((l) => !inStockOnly || l.available > 0);
  }, [fulfilmentOn, locations, storesKey, inStockOnly]);
  const collectionDisabled = inStockOnly && stores.length === 0;
  // Can't sit on a disabled collection mode (e.g. after switching variants).
  const mode: FulfilmentMode = collectionDisabled ? "delivery" : modeState;
  const setMode = useCallback(
    (m: FulfilmentMode) => {
      if (m === "collection" && collectionDisabled) return;
      setModeState(m);
    },
    [collectionDisabled],
  );

  // In fulfilment mode the shopper-chosen store is tracked separately so
  // toggling delivery ⇄ collection doesn't lose it.
  const [storeSlug, setStoreSlug] = useState<string | null>(null);
  const effectiveStore =
    stores.find((s) => s.slug === storeSlug) ??
    stores.find((s) => s.available > 0) ??
    stores[0] ??
    null;

  const effectiveSlug = fulfilmentOn
    ? mode === "delivery"
      ? (home?.slug ?? null)
      : (effectiveStore?.slug ?? null)
    : selectedSlug;

  const selected = useMemo(
    () => locations.find((l) => l.slug === effectiveSlug) ?? null,
    [locations, effectiveSlug],
  );

  // Page-local only — deliberately does not write the cookie.
  const select = useCallback(
    (slug: string) => {
      if (fulfilmentOn) setStoreSlug(slug);
      else setSelectedSlug(slug);
    },
    [fulfilmentOn],
  );

  return {
    fulfilment: fulfilmentOn && locations.length > 0
      ? { mode, setMode, home, stores, collectionDisabled }
      : null,
    enabled: active && locations.length > 0,
    isLoading,
    locations: fulfilmentOn ? (mode === "delivery" ? (home ? [home] : []) : stores) : locations,
    selectedSlug: effectiveSlug,
    selected,
    available: selected ? selected.available : null,
    outOfStock:
      active &&
      !isLoading &&
      locations.length > 0 &&
      (!selected || selected.available <= 0),
    select,
  };
}
