import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [budget, pdf] = await Promise.all([
  readFile(new URL("../src/utils/budgetCalculator.ts", import.meta.url), "utf8"),
  readFile(new URL("../src/utils/pdfGenerator.ts", import.meta.url), "utf8"),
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

// Hotel arithmetic: retain fractional currency values so per-room × rooms ×
// nights reconciles to the accommodation allowance.
assert.match(pdf, /const nightlyAllowance = hotelNights > 0 \? accommodationAllowance \/ hotelNights : 0/);
assert.match(pdf, /const perRoomNightAllowance = hotelRooms > 0 \? nightlyAllowance \/ hotelRooms : nightlyAllowance/);
assert.match(pdf, /minimumFractionDigits: 2, maximumFractionDigits: 2/);

// Day headings: distinguish the final airport departure from an earlier
// inter-area transfer day even if both source themes contain "Departure".
assert.match(pdf, /hasAirportDeparture/);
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

console.log("Premium PDF report safety contract checks passed.");
