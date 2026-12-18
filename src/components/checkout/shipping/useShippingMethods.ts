"use client";

import { useState, useEffect, useRef } from "react";
import type { ShippingMethod } from "./types";
import { useEpClientOptional } from "@/components/ClientProvider";
import { useTenantConfig } from "@/context/TenantConfigContext";
import { fetchCartShippingMethods } from "@/lib/api/cart-shipping";

export function useShippingMethods(cartId: string | null) {
  const [methods, setMethods] = useState<Record<string, ShippingMethod>>({});
  const abort = useRef<AbortController | null>(null);
  const epClient = useEpClientOptional();
  const { dynamicShippingCalculation } = useTenantConfig();

  useEffect(() => {
    if (!cartId) { setMethods({}); return; }
    if (dynamicShippingCalculation && !epClient) return; // wait for the client
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;

    const load = dynamicShippingCalculation && epClient
      ? fetchCartShippingMethods(epClient, cartId, ctrl.signal)
      : fetch("/api/shipping/details", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cartId }),
          signal: ctrl.signal,
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => (json?.data ?? null) as Record<string, ShippingMethod> | null);

    load
      .then((m) => { if (!ctrl.signal.aborted) setMethods(m ?? {}); })
      .catch((e) => {
        if (e?.name === "AbortError" || ctrl.signal.aborted) return;
        console.error("[shipping methods]", e);
        setMethods({});
      });
    return () => ctrl.abort();
  }, [cartId, dynamicShippingCalculation, epClient]);

  return methods;
}
