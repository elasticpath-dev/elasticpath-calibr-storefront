import { listLocations, type Location } from "@epcc-sdk/sdks-shopper";
import type { Client } from "@hey-api/client-fetch";

/**
 * Memoized fetch of all inventory locations. The header indicator and the
 * settings selector both need locations, and the header re-mounts on every
 * page navigation, so the in-flight/resolved promise is cached at module scope
 * to avoid refetching. Locations are store-global (not account-scoped); a full
 * reload (login/logout) resets this module state. On error the cache is cleared
 * so the next call retries.
 */
let cache: Promise<Location[]> | null = null;

export function fetchLocations(client: Client): Promise<Location[]> {
  if (!cache) {
    cache = fetchAllLocations(client).catch(() => {
      cache = null;
      return [];
    });
  }
  return cache;
}

const PAGE_SIZE = 100; // API maximum
const MAX_PAGES = 100; // safety stop (10,000 = the API's offset ceiling)

/** The locations endpoint is paginated (default page length is small, e.g. 25),
 * so walk every page — otherwise most stores silently never appear. */
async function fetchAllLocations(client: Client): Promise<Location[]> {
  const all: Location[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await listLocations({
      client,
      query: { "page[limit]": PAGE_SIZE, "page[offset]": page * PAGE_SIZE },
    });
    if (res?.error) throw res.error;
    const batch = (res?.data?.data ?? []) as Location[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return all;
}
