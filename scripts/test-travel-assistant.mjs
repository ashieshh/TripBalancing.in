import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/components/ItineraryView.tsx", import.meta.url), "utf8");

const checks = [
  ["chat route remains authenticated", /app\.post\("\/api\/itinerary-chat", verifyUserAuth/.test(server)],
  ["itinerary context is bounded and structured", /function buildTravelAssistantContext/.test(server) && /slice\(0, 21\)/.test(server)],
  ["user message length is validated", /message\.length > 2000/.test(server)],
  ["history is bounded to the latest ten messages", /history\.slice\(-10\)/.test(server)],
  ["live research is selectively detected", /function needsLiveTravelResearch/.test(server)],
  ["Google Search is only enabled for live questions", /liveResearch \? \{ tools: \[\{ googleSearch: \{\} \}\] \} : \{\}/.test(server)],
  ["grounded sources are extracted", /function getGroundedTravelSources/.test(server) && /groundingChunks/.test(server)],
  ["answers disclose missing live verification", /couldn't retrieve verifiable live sources/.test(server)],
  ["fallback avoids fabricated destination facts", /don't want to guess about travel details/.test(server)],
  ["existing chat UI continues calling the same endpoint", /fetch\("\/api\/itinerary-chat"/.test(ui)),
  ["existing itinerary chat remains in place", /AI Travel Assistant/.test(ui))
];

for (const [label, passed] of checks) {
  assert.equal(passed, true, label);
  console.log("PASS " + label);
}
console.log("\n" + checks.length + " travel assistant checks passed.");
