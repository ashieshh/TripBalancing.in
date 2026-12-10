/**
 * A generated itinerary is saved only after it has a persisted trip ID.
 * Similar destination/date values do not establish identity because travelers
 * and other planning inputs can legitimately differ between separate trips.
 */
export function isTripSavedById(
  activeTripId: string | null | undefined,
  trips: readonly { id: string }[]
): boolean {
  return Boolean(activeTripId && trips.some((trip) => trip.id === activeTripId));
}
