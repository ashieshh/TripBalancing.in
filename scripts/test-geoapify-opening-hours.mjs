import assert from "node:assert/strict";
import {
  clearGeoapifyHoursCacheForTests,
  enrichItineraryWithGeoapifyHours,
  isLikelyNamedAttraction,
} from "../src/services/geoapifyOpeningHoursService.ts";
import { parseOsmOpeningHoursClosedWeekdays, findKnownAttractionClosureConflicts } from "../src/utils/attractionCalendar.ts";

assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("Mo-Sa 09:00-18:00; Su off"), [0]);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("Mo-Fr 09:00-17:00; Sa-Su off"), [0, 6]);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("Mo off; Tu-Su 10:00-18:00"), [1]);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su 11:00-15:00"), []);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("Mo-Su off; Mo 09:00-17:00"), [0, 2, 3, 4, 5, 6]);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("Mo off; Mo 09:00-17:00"), []);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("24/7"), []);
assert.deepEqual(parseOsmOpeningHoursClosedWeekdays("PH off; Mo-Su 09:00-17:00"), []);

const dateConflict = findKnownAttractionClosureConflicts({
  destination: "Paris, France",
  startDate: "2027-01-03",
  days: [{ dayNumber: 1, activities: [{
    title: "Louvre Museum",
    venueAvailability: { provider: "geoapify", openingHours: "Mo-Sa 09:00-18:00; Su off" },
  }] }],
});
assert.equal(dateConflict.length, 1);
assert.equal(dateConflict[0].date, "2027-01-03");
assert.match(dateConflict[0].reason, /weekday as closed/);
const fixedDateConflict = findKnownAttractionClosureConflicts({
  destination: "Paris, France",
  startDate: "2027-01-01",
  days: [{ dayNumber: 1, activities: [{
    title: "Louvre Museum",
    venueAvailability: { provider: "geoapify", openingHours: "Jan 01 off; Mo-Su 09:00-17:00" },
  }] }],
});
assert.equal(fixedDateConflict.length, 1);
assert.match(fixedDateConflict[0].reason, /date as closed/);
const dateOverrideConflict = findKnownAttractionClosureConflicts({
  destination: "Paris, France",
  startDate: "2027-01-01",
  days: [{ dayNumber: 1, activities: [{
    title: "Louvre Museum",
    venueAvailability: { provider: "geoapify", openingHours: "Jan 01 off; Jan 01 09:00-17:00" },
  }] }],
});
assert.equal(dateOverrideConflict.length, 0, "a later explicit date rule must override an earlier closure rule");

assert.equal(isLikelyNamedAttraction({ title: "Visit Colosseum" }), true);
assert.equal(isLikelyNamedAttraction({ title: "Regional Lunch at a local restaurant" }), false);
assert.equal(isLikelyNamedAttraction({ title: "Relaxed Evening Walk" }), false);

const originalFetch = globalThis.fetch;
const previousKey = process.env.GEOAPIFY_API_KEY;
let noKeyRequests = 0;
delete process.env.GEOAPIFY_API_KEY;
globalThis.fetch = async () => {
  noKeyRequests++;
  throw new Error("Geoapify must not be called without a server-side key");
};
await enrichItineraryWithGeoapifyHours({
  destination: "Rome, Italy",
  days: [{ activities: [{ title: "Visit Colosseum" }] }],
});
assert.equal(noKeyRequests, 0, "missing API key must disable all provider requests");
globalThis.fetch = originalFetch;
process.env.GEOAPIFY_API_KEY = "test-key";
try {
  clearGeoapifyHoursCacheForTests();
  const requested = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    requested.push(url.hostname + url.pathname);
    if (url.pathname === "/v1/geocode/search") {
      return new Response(JSON.stringify({
        results: [{ name: "Colosseum", city: "Rome", country: "Italy", place_id: "geo-place-1" }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname === "/v2/place-details") {
      return new Response(JSON.stringify({
        features: [{ properties: { feature_type: "details", opening_hours: "Mo-Sa 08:30-19:15; Su off" } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Unexpected Geoapify URL: " + url);
  };
  const itinerary = {
    destination: "Rome, Italy",
    days: [{ activities: [{ title: "Visit Colosseum" }] }],
  };
  await enrichItineraryWithGeoapifyHours(itinerary);
  assert.equal(itinerary.days[0].activities[0].venueAvailability.provider, "geoapify");
  assert.equal(itinerary.days[0].activities[0].venueAvailability.status, "hours_available");
  assert.equal(itinerary.days[0].activities[0].venueAvailability.placeId, "geo-place-1");
  assert.equal(requested.length, 2);
  await enrichItineraryWithGeoapifyHours(itinerary);
  assert.equal(requested.length, 2, "repeat itinerary lookup should use the in-memory cache");
} finally {
  globalThis.fetch = originalFetch;
  if (previousKey === undefined) delete process.env.GEOAPIFY_API_KEY;
  else process.env.GEOAPIFY_API_KEY = previousKey;
  clearGeoapifyHoursCacheForTests();
}

console.log("Geoapify opening-hours integration tests passed.");
