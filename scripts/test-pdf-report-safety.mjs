import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [budget, pdf, server, foodVenue, itineraryView] = await Promise.all([
  readFile(new URL("../src/utils/budgetCalculator.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/pdfGenerator.ts", import.meta.url), "utf8"),
  readFile(new URL("../server.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/foodVenue.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/components/ItineraryView.tsx", import.meta.url), "utf8"),
]);

// Currency safety: IDR must be identified as a source currency and must not
// silently fall through to a 1:1 conversion when the FX table lacks a rate.
assert.match(budget, /IDR:\s*"Rp\s*"/);
assert.match(budget, /v\.includes\("IDR"\).*return "IDR"/);
assert.match(budget, /!LIVE_USD_RATES\[sourceCurrency\].*return 0/s);

// Transfer safety: raw transfer amounts must be converted or replaced with a
// confirmation label before they can be mistaken for trip-currency amounts.
assert.match(budget, /if \(isTransfer\)[\s\S]*?sourceMoneyToTrip\(raw\)[\s\S]*?"Price to confirm"/);

// Attraction safety: missing ticket prices must remain unpriced, not fabricated.
assert.match(budget, /'Price to confirm'/);
assert.match(budget, /verify official ticket/);

// Report integrity: actual party composition and explicit room count must be used.
assert.match(pdf, /Number\(itinerary\.roomCount\)/);
assert.match(pdf, /Travelers.*adults.*children/);
assert.match(pdf, /hotelOccupancyNote/);

// Generic restaurant descriptions must not be displayed as verified eatery names.
assert.match(foodVenue, /well-reviewed\|established\|traditional/);
assert.match(pdf, /isGenericFoodVenue\(food\.mustTryAt\)/);
assert.match(itineraryView, /isGenericFoodVenue\(food\.mustTryAt\)/);

// Hotel tiers in the server must be based on the per-room allowance, not percentiles.
assert.match(server, /classifyAgodaHotelsByRoomBudget/);
assert.match(server, /perRoomNightAllowance/);

// Hotel arithmetic: retain fractional currency values so per-room × rooms ×
// nights reconciles to the accommodation allowance.
assert.match(pdf, /const nightlyAllowance = hotelNights > 0 \? accommodationAllowance \/ hotelNights : 0/);
assert.match(pdf, /const perRoomNightAllowance = hotelRooms > 0 \? nightlyAllowance \/ hotelRooms : nightlyAllowance/);
assert.match(pdf, /minimumFractionDigits: 2, maximumFractionDigits: 2/);

// Day headings: arrival copy may mention a booked flight/train, but must
// not be classified as an airport departure unless it describes leaving.
assert.match(pdf, /hasAirportDeparture = \/departure transfer\|airport departure\|transfer to/);
assert.doesNotMatch(pdf, /hasAirportDeparture = \/airport\|flight\|departure transfer/);

// The day overview must not repeat the same place as both its theme and stop.
assert.match(pdf, /normalizedOverviewLabel/);
assert.match(pdf, /distinctOverviewStops/);

// Daily detail wording must not mislabel all itemized card prices as attraction fees.
assert.match(pdf, /itemized card prices/);

// Agoda's budgeted hotel should be selected using guest score where available,
// rather than blindly taking the first hotel returned.
assert.match(budget, /\.sort\(\(a:any,b:any\) => \{[\s\S]*reviewScore[\s\S]*return score\(b\) - score\(a\)/);
assert.match(pdf, /cardComfortLabel/);
assert.match(pdf, /isSelectedHotel/);

// A transfer without a verified fare is covered by the local transport allocation;
// never invent a tiny INR amount such as ₹24 from an unconverted style constant.
assert.match(server, /a\.cost=finalIsTransfer\?'Included in local transport allowance'/);
assert.doesNotMatch(server, /a\.cost=finalIsTransfer\?estimate\(transferEstimate\)/);
assert.match(pdf, /"Departure & Airport Transfer"/);
assert.match(pdf, /"Transfer & Final Stay"/);

// Companion QR must be generated locally and the PDF must show a fallback
// message when a saved public-share URL or QR image is unavailable.
assert.match(pdf, /QRCode\.toDataURL\(safeCompanionUrl/);
assert.match(pdf, /QR unavailable/);
assert.match(pdf, /drawCompanionQrFallback/);
assert.match(pdf, /roundedRect\(qrx \+ 4, qry \+ 15/);
assert.match(pdf, /\^https:/);
assert.match(pdf, /Create a secure public link from Share Trip after saving/);
  
// PDF image cards must embed loaded photos instead of always drawing the
// decorative placeholder. Hotel photos prefer the trusted Agoda CDN.
assert.match(pdf, /const safePhotoUrl =/);
assert.match(pdf, /host\.endsWith\("\.agoda\.net"\)/);
assert.match(pdf, /loadCuratedPhoto/);
assert.match(pdf, /hotel\?\.imageURL/);
assert.match(pdf, /drawPhotoOrPlaceholder\(doc, getAttractionImg\(place\.name\)/);
assert.match(pdf, /drawPhotoOrPlaceholder\(doc, getFoodImg\(food\.name\)/);
assert.match(pdf, /drawPhotoOrPlaceholder\(doc, getHotelImg\(hotel\.name\)/);
assert.doesNotMatch(pdf, /const getAttractionImg = \(name: string\) => null/);

console.log("Premium PDF report safety contract checks passed.");
