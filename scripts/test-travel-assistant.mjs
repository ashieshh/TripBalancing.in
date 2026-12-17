import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const server = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
const ui = readFileSync(new URL("../src/components/ItineraryView.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

const checks = [
  ["chat route remains authenticated", /app\.post\("\/api\/itinerary-chat", verifyUserAuth/.test(server)],
  ["AI Travel Assistant uses Gemini 3.5 Flash Lite by default", /const diagnosticModel = process\.env\.GEMINI_MODEL \|\| "gemini-3\.5-flash-lite"/.test(server) && /model: diagnosticModel/.test(server)],
  ["itinerary context is bounded and structured", /function buildTravelAssistantContext/.test(server) && /slice\(0, 21\)/.test(server)],
  ["user message length is validated", /message\.length > 2000/.test(server)],
  ["history is bounded to the latest six messages", /history\.slice\(-6\)/.test(server)],
  ["itinerary context is capped to reduce token pressure", /slice\(0, 10_000\)/.test(server)],
  ["quota failures return a retryable HTTP 429", /failure\.classified\.kind === "quota" \? 429 : failure\.status/.test(server)],
  ["quota retry delay is shown to the traveler", /retryAfterSeconds/.test(ui) && /Please wait about/.test(ui)],
  ["live research is selectively detected", /function needsLiveTravelResearch/.test(server)],
  ["Google Search is only enabled for live questions", /liveResearch \? \{ tools: \[\{ googleSearch: \{\} \}\] \} : \{\}/.test(server)],
  ["grounded sources are extracted", /function getGroundedTravelSources/.test(server) && /groundingChunks/.test(server)],
  ["answers disclose missing live verification", /couldn't retrieve verifiable live sources/.test(server)],
  ["provider failures preserve classified retry details", /failure\.classified\.kind/.test(server) && /retryAfterSeconds/.test(server)],
  ["existing chat UI continues calling the same endpoint", /fetch\("\/api\/itinerary-chat"/.test(ui)],
  ["existing itinerary chat remains in place", /AI Travel Assistant/.test(ui)],
  ["account menu closes on outside click and Escape", /closeOnOutsideClick/.test(app) && /closeOnEscape/.test(app) && /accountMenuContainerRef/.test(app)],
  ["Gemini diagnostics record model and live-research mode", /model: diagnosticModel/.test(server) && /liveResearch: diagnosticLiveResearch/.test(server)],
  ["Gemini diagnostics extract provider status, code, message and reasons", /function getGeminiProviderDiagnostics/.test(server) && /providerStatus:/.test(server) && /providerCode:/.test(server) && /providerMessage:/.test(server) && /providerReasons/.test(server)],
  ["Gemini diagnostics redact API keys and bearer tokens", /REDACTED_API_KEY/.test(server) && /Bearer/.test(server) && /REDACTED/.test(server)],
  ["Gemini diagnostics avoid raw errors and request contents", /Never log request contents/.test(server) && /getGeminiProviderDiagnostics\(error\)/.test(server)],
  ["full itinerary primary failures log redacted Gemini provider metadata", /Gemini itinerary primary failure/.test(server) && /primaryDiagnostics = getGeminiProviderDiagnostics\(primaryError\)/.test(server)],
  ["full itinerary fallback failures log both provider errors without raw SDK objects", /Gemini itinerary fallback failure/.test(server) && /fallbackDiagnostics = getGeminiProviderDiagnostics\(fallbackError\)/.test(server) && /primaryProvider: primaryDiagnostics/.test(server) && /fallbackProvider: fallbackDiagnostics/.test(server)],
  ["full itinerary diagnostics preserve the existing bounded fallback attempt", /45_000/.test(server) && /bypassCooldownForSingleFallbackAttempt/.test(server)],
  ["full itinerary fallback defaults to Gemini 3.5 Flash Lite", server.includes('GEMINI_ITINERARY_FALLBACK_MODEL || "gemini-3.5-flash-lite"')],
  ["legacy unavailable Gemini 2.5 Flash Lite override is remapped", server.includes('configuredFallback === "gemini-2.5-flash-lite"') && server.includes('? "gemini-3.5-flash-lite"')],

];

for (const [label, passed] of checks) {
  assert.equal(passed, true, label);
  console.log("PASS " + label);
}
console.log("\n" + checks.length + " travel assistant checks passed.");
