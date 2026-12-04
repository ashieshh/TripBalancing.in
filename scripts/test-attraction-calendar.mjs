import assert from "node:assert/strict";
import { findKnownAttractionClosureConflicts } from "../src/utils/attractionCalendar.ts";

const itinerary = {
  destination: "Rome, Lazio, Italy",
  startDate: "2027-01-01",
  days: [
    { dayNumber: 1, activities: [
      { title: "Visit Vatican Museums and Sistine Chapel" },
      { title: "Colosseum and Roman Forum" },
      { title: "Galleria Borghese" },
    ] },
    { dayNumber: 2, activities: [{ title: "Vatican Museums" }] },
    { dayNumber: 4, activities: [{ title: "Galleria Borghese" }] },
  ],
};
const conflicts = findKnownAttractionClosureConflicts(itinerary);
assert.equal(conflicts.length, 3);
assert.ok(conflicts.some(x => x.attraction.includes("Vatican") && x.date === "2027-01-01"));
assert.ok(conflicts.some(x => x.attraction.includes("Colosseum") && x.date === "2027-01-01"));
assert.ok(conflicts.some(x => x.attraction.includes("Galleria") && x.date === "2027-01-01"));
assert.equal(findKnownAttractionClosureConflicts({ ...itinerary, destination: "Paris, France" }).length, 0);
assert.equal(findKnownAttractionClosureConflicts({ destination: "Rome", days: [{ date: "2027-02-30", activities: [{ title: "Colosseum" }] }] }).length, 0);
console.log("Attraction calendar regression tests passed.");
