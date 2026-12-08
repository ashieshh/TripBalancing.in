import assert from "node:assert/strict";
import {
  FxRateUnavailableError,
  calculateRecommendedSafeBudget,
  getLiveCrossRate,
  setLiveUsdRates,
} from "../src/utils/budgetCalculator.ts";
import {
  LEGACY_TRIP_ID_FIELD,
  attachLegacyTripId,
  ensureLegacyTripIds,
  getUnmigratedLegacyTrips,
} from "../src/utils/legacyTripMigration.ts";

// The same 10% safety margin must be applied across currencies without coarse 100-unit rounding.
assert.equal(calculateRecommendedSafeBudget(625376), 687914);
assert.equal(calculateRecommendedSafeBudget(6738), 7412);
assert.ok(Math.abs(calculateRecommendedSafeBudget(625376) / 625376 - calculateRecommendedSafeBudget(6738) / 6738) < 0.0002);
assert.equal(calculateRecommendedSafeBudget(0), 0);

// Unknown currencies must never fall back to a fabricated 1:1 conversion.
assert.throws(
  () => getLiveCrossRate("INR", "IDR"),
  (error) => error instanceof FxRateUnavailableError && error.code === "FX_RATE_UNAVAILABLE",
  "IDR must remain unavailable until a verified live rate is loaded"
);
assert.throws(
  () => getLiveCrossRate("INR", "ZZZ"),
  FxRateUnavailableError,
  "unknown currencies must fail closed"
);

// Once a valid provider rate arrives, cross-currency conversion uses that rate.
setLiveUsdRates({ USD: 1, INR: 90, IDR: 16000 });
assert.ok(Math.abs(getLiveCrossRate("INR", "IDR") - (16000 / 90)) < 1e-10);
assert.equal(getLiveCrossRate("USD", "INR"), 90);

// Two distinct trips with the same destination and start date must both survive.
const sameDateTrips = [
  { id: "local-trip-a", destination: "Bali", startDate: "2027-01-10", itinerary: { days: [] } },
  { id: "local-trip-b", destination: "Bali", startDate: "2027-01-10", itinerary: { days: [] } },
];
const existingRows = [
  { id: "db-row-1", itinerary: attachLegacyTripId({ days: [] }, "local-trip-a") },
];
assert.deepEqual(
  getUnmigratedLegacyTrips(sameDateTrips, existingRows).map((trip) => trip.id),
  ["local-trip-b"],
  "only the exact previously imported trip should be skipped"
);
assert.deepEqual(
  getUnmigratedLegacyTrips(sameDateTrips, [
    ...existingRows,
    { id: "db-row-2", itinerary: attachLegacyTripId({ days: [] }, "local-trip-b") },
  ]),
  [],
  "a retry should skip both exact source IDs after successful imports"
);

// Missing and duplicate IDs are repaired once, then can be persisted before retry.
let generated = 0;
const normalized = ensureLegacyTripIds(
  [{ id: "duplicate" }, { id: "duplicate" }, {}],
  () => `generated-${++generated}`
);
assert.equal(normalized.changed, true);
assert.deepEqual(
  normalized.trips.map((trip) => trip.id),
  ["duplicate", "generated-1", "generated-2"]
);
assert.equal(new Set(normalized.trips.map((trip) => trip.id)).size, 3);

// The source ID is carried in the imported JSON row for retry-safe reconciliation.
const marked = attachLegacyTripId({ destination: "Bali" }, "local-trip-b");
assert.equal(marked[LEGACY_TRIP_ID_FIELD], "local-trip-b");
assert.deepEqual(
  getUnmigratedLegacyTrips(sameDateTrips, [{ itinerary: marked }]).map((trip) => trip.id),
  ["local-trip-a"]
);

console.log("Phase 1 currency and legacy-trip migration regression tests passed.");
