import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync("server.ts", "utf8");
const weather = readFileSync("src/components/DestinationWeather.tsx", "utf8");
const itineraryView = readFileSync("src/components/ItineraryView.tsx", "utf8");
const pdf = readFileSync("src/utils/pdfGenerator.ts", "utf8");

assert.match(server, /DAY-LEVEL GEOGRAPHY:/);
assert.match(server, /DAY-TO-DAY VARIETY:/);
assert.match(server, /HOTEL PRICE TRANSPARENCY:/);
assert.match(server, /FLIGHT \/ TRAIN ASSUMPTIONS:/);
assert.match(server, /DATE-SPECIFIC EVENTS & HOLIDAY VALIDATION:/);
assert.match(server, /DATE-AWARE ARRIVAL & DEPARTURE:/);
assert.match(server, /VENUE PLACEHOLDER BAN:/);
assert.match(server, /NEW YEAR \/ PEAK-DATE PLAN:/);
assert.match(server, /DEPARTURE-DAY HARD STOP:/);
assert.match(server, /BUDGET HONESTY:/);

assert.match(weather, /rolling forecast from today, not a prediction for your selected trip dates/i);
assert.match(itineraryView, /Indicative Travel Time \(not a ticket schedule\)/);
assert.match(pdf, /Nightly rates are per room, not per traveler/i);
assert.match(pdf, /INDICATIVE TRANSIT TIME/);
assert.match(pdf, /entire party of/);
assert.match(pdf, /Average per-traveler share/);
assert.match(pdf, /Visa and travel insurance are combined/);\nassert.match(pdf, /Full stay/);\nassert.match(pdf, /within.*trip allowance|above.*trip allowance/);

console.log("Premium Guide itinerary, hotel, transit and weather accuracy checks passed.");
