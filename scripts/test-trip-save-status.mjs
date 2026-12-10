import assert from "node:assert/strict";
import { isTripSavedById } from "../src/utils/tripSaveStatus.ts";

const savedTrip = {
  id: "trip-1",
  destination: "Bali",
  startDate: "2027-01-10",
  endDate: "2027-01-17",
  travelers: 2,
};
const sameTripDifferentTravelers = {
  id: "trip-2",
  destination: "Bali",
  startDate: "2027-01-10",
  endDate: "2027-01-17",
  travelers: 4,
};

// A freshly generated plan has no persisted ID and must remain unsaved even
// when its destination and dates match another saved plan.
assert.equal(isTripSavedById(null, [savedTrip]), false);
assert.equal(isTripSavedById(undefined, [savedTrip]), false);

// Saving the second traveler configuration creates a separate saved record.
assert.equal(isTripSavedById("trip-2", [savedTrip, sameTripDifferentTravelers]), true);
assert.equal(isTripSavedById("trip-1", [savedTrip, sameTripDifferentTravelers]), true);

// Unknown IDs and an empty saved-trip list never show a false saved state.
assert.equal(isTripSavedById("trip-missing", [savedTrip]), false);
assert.equal(isTripSavedById("trip-2", []), false);

console.log("Trip save-status regression tests passed.");
