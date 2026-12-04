export const LEGACY_TRIP_ID_FIELD = "__tripbalancingLegacyTripId";

export interface LegacyTripIdentity {
  id?: string;
  itinerary?: unknown;
}

export interface ExistingTripIdentity {
  itinerary?: unknown;
}

/**
 * Older local records may predate the required id field. Assign and persist an ID
 * before the first write so retries use the same identity. Also repair duplicate
 * local IDs rather than allowing one trip to mask another.
 */
export function ensureLegacyTripIds<T extends LegacyTripIdentity>(
  trips: T[],
  createId: () => string
): { trips: Array<T & { id: string }>; changed: boolean } {
  let changed = false;
  const seen = new Set<string>();
  const normalized = trips.map((trip) => {
    const currentId = typeof trip.id === "string" ? trip.id.trim() : "";
    if (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      return trip as T & { id: string };
    }

    let id = "";
    do {
      id = createId().trim();
      if (!id) throw new Error("Legacy trip ID generator returned an empty ID.");
    } while (seen.has(id));

    seen.add(id);
    changed = true;
    return { ...trip, id } as T & { id: string };
  });
  return { trips: normalized, changed };
}

/** Only a persisted source ID can prove that a particular local trip was imported. */
export function getUnmigratedLegacyTrips<T extends LegacyTripIdentity>(
  localTrips: Array<T & { id: string }>,
  existingRows: ExistingTripIdentity[]
): Array<T & { id: string }> {
  const migratedIds = new Set<string>();
  for (const row of existingRows) {
    const itinerary = row?.itinerary;
    if (!itinerary || typeof itinerary !== "object" || Array.isArray(itinerary)) continue;
    const id = (itinerary as Record<string, unknown>)[LEGACY_TRIP_ID_FIELD];
    if (typeof id === "string" && id.trim()) migratedIds.add(id);
  }
  return localTrips.filter((trip) => !migratedIds.has(trip.id));
}

export function attachLegacyTripId(itinerary: unknown, id: string): Record<string, unknown> {
  const safeItinerary = itinerary && typeof itinerary === "object" && !Array.isArray(itinerary)
    ? itinerary as Record<string, unknown>
    : {};
  return { ...safeItinerary, [LEGACY_TRIP_ID_FIELD]: id };
}
