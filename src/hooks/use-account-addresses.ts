"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  getV2AccountAddresses,
  postV2AccountAddress,
  putV2AccountAddress,
  deleteV2AccountAddress,
  type AccountAddressResponse,
} from "@epcc-sdk/sdks-shopper";
import { useAuth } from "@/context/AuthContext";
import { createEpClient } from "@/lib/api/ep-client";

export type NewAddressFields = {
  first_name: string;
  last_name: string;
  line_1: string;
  line_2?: string;
  city: string;
  county: string;
  postcode: string;
  country: string;
  company_name?: string;
};

// ── Shared store ────────────────────────────────────────────────────────────
// Every component that calls useAccountAddresses() (checkout shipping tab,
// billing section, account Addresses tab, quotes…) must see the SAME list, so
// an address created in one place appears everywhere immediately. The list
// therefore lives at module level and hooks subscribe to it.
type AddressStore = {
  accountId: string | null;
  addresses: AccountAddressResponse[];
  isLoading: boolean;
  loadedAt: number;
};

const EMPTY: AddressStore = {
  accountId: null,
  addresses: [],
  isLoading: false,
  loadedAt: 0,
};
let store: AddressStore = EMPTY;
const listeners = new Set<() => void>();
const STALE_MS = 30_000;

function setStore(patch: Partial<AddressStore>) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const getSnapshot = () => store;
const getServerSnapshot = () => EMPTY;

function resetStore() {
  if (store !== EMPTY) {
    store = EMPTY;
    listeners.forEach((l) => l());
  }
}

let inflightFor: string | null = null;

async function ensureLoaded(accountId: string) {
  if (store.accountId === accountId) {
    if (inflightFor === accountId) return;
    if (store.loadedAt && Date.now() - store.loadedAt < STALE_MS) return;
  } else {
    // New account (or first load): drop the previous account's addresses.
    setStore({ accountId, addresses: [], loadedAt: 0 });
  }
  inflightFor = accountId;
  setStore({ isLoading: true });
  try {
    const result = await getV2AccountAddresses({
      client: createEpClient(),
      path: { accountID: accountId },
    });
    if (store.accountId === accountId) {
      setStore({ addresses: result.data?.data ?? [], loadedAt: Date.now() });
    }
  } catch {
    // silently ignore — no addresses shown if fetch fails
  } finally {
    if (inflightFor === accountId) inflightFor = null;
    if (store.accountId === accountId) setStore({ isLoading: false });
  }
}

export function useAccountAddresses() {
  const { selectedAccount, isAuthenticated } = useAuth();
  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const accountId = selectedAccount?.account_id ?? null;

  useEffect(() => {
    if (!isAuthenticated || !accountId) {
      resetStore();
      return;
    }
    void ensureLoaded(accountId);
  }, [isAuthenticated, accountId]);

  const addresses =
    isAuthenticated && accountId && snap.accountId === accountId
      ? snap.addresses
      : [];
  const isLoading = !!accountId && snap.accountId === accountId && snap.isLoading;

  async function addAddress(fields: NewAddressFields): Promise<AccountAddressResponse | null> {
    if (!selectedAccount) return null;
    const client = createEpClient();
    const result = await postV2AccountAddress({
      client,
      path: { accountID: selectedAccount.account_id },
      body: { data: { type: "address", ...fields } },
    });
    const created = result.data?.data ?? null;
    if (created && store.accountId === selectedAccount.account_id) {
      setStore({ addresses: [...store.addresses, created] });
    }
    return created;
  }

  async function editAddress(
    id: string,
    fields: NewAddressFields,
  ): Promise<AccountAddressResponse | null> {
    if (!selectedAccount) return null;
    const client = createEpClient();
    const result = await putV2AccountAddress({
      client,
      path: { accountID: selectedAccount.account_id, addressID: id },
      body: { data: { type: "address", ...fields } },
    });
    const updated = result.data?.data ?? null;
    if (updated && store.accountId === selectedAccount.account_id) {
      setStore({
        addresses: store.addresses.map((a) => (a.id === id ? updated : a)),
      });
    }
    return updated;
  }

  async function deleteAddress(id: string): Promise<boolean> {
    if (!selectedAccount) return false;
    const client = createEpClient();
    await deleteV2AccountAddress({
      client,
      path: { accountID: selectedAccount.account_id, addressID: id },
    });
    if (store.accountId === selectedAccount.account_id) {
      setStore({ addresses: store.addresses.filter((a) => a.id !== id) });
    }
    return true;
  }

  return { addresses, isLoading, addAddress, editAddress, deleteAddress };
}
