import assert from "node:assert/strict";
import { setLiveUsdRates } from "../src/utils/budgetCalculator.ts";
import { classifyAgodaHotelsByRoomBudget } from "../src/utils/hotelRecommendationTiers.ts";

setLiveUsdRates({ USD: 1, INR: 92.8, IDR: 16000, EUR: 0.92, GBP: 0.78, AED: 3.67, JPY: 161.2 });
const hotels = [
  { name: "Budget Fit", dailyRate: 30, rateCurrency: "USD", reviewScore: 8.2 },
  { name: "Mid Price", dailyRate: 70, rateCurrency: "USD", reviewScore: 9.1 },
  { name: "Over Budget", dailyRate: 99, rateCurrency: "USD", reviewScore: 4.0 },
  { name: "Another Budget Fit", dailyRate: 25, rateCurrency: "USD", reviewScore: 7.5 },
];
const usd = classifyAgodaHotelsByRoomBudget(hotels, 38.81, "USD");
assert.deepEqual(usd.budget.map((hotel) => hotel.name), ["Another Budget Fit", "Budget Fit"]);
assert.deepEqual(usd.midRange.map((hotel) => hotel.name), ["Mid Price"]);
assert.deepEqual(usd.luxury.map((hotel) => hotel.name), ["Over Budget"]);

const inrEquivalent = classifyAgodaHotelsByRoomBudget(
  [{ name: "Satran Villa", dailyRate: 9202, rateCurrency: "INR", reviewScore: 4.0 }],
  3600,
  "INR"
);
assert.equal(inrEquivalent.budget.length, 0, "a ₹9,202 room must not be listed as fitting a ₹3,600 room/night allowance");
assert.equal(inrEquivalent.luxury[0]?.name, "Satran Villa", "the unaffordable property remains visible as a higher-priced alternative");
assert.deepEqual(classifyAgodaHotelsByRoomBudget(hotels, 0, "USD"), { budget: [], midRange: [], luxury: [] });
console.log("Hotel affordability tier regression tests passed.");
