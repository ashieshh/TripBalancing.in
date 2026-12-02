import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [supabase, serviceWorker, itinerary] = await Promise.all([
  readFile(new URL("../src/lib/supabase.ts", import.meta.url), "utf8"),
  readFile(new URL("../public/sw.js", import.meta.url), "utf8"),
  readFile(new URL("../src/components/ItineraryView.tsx", import.meta.url), "utf8")
]);

assert.match(supabase, /if \(!isRealSupabaseConfigured && import\.meta\.env\.PROD\)/,
  "Production must fail closed when Supabase authentication is not configured.");
assert.match(supabase, /if \(import\.meta\.env\.PROD\) return;/,
  "Mock client must not initialize browser storage in production.");
assert.match(supabase, /if \(import\.meta\.env\.PROD\)\s*\{\s*throw new Error\("Local mock storage is disabled in production\."\)/,
  "All mock-client access must be blocked in production.");
assert.match(supabase, /isMock: !isRealSupabaseConfigured && import\.meta\.env\.DEV/,
  "Mock mode must be explicitly development-only.");

const apiHandler = serviceWorker.match(/\/\/ 2\. API requests[\s\S]*?\/\/ 3\. Static assets/);
assert.ok(apiHandler, "Service worker API handler must exist.");
assert.doesNotMatch(apiHandler[0], /caches\.(open|match)|cache\.put/,
  "API responses must never be written to or read from Cache Storage.");
assert.match(serviceWorker, /tripbalancing-v3/,
  "Cache version must change to invalidate the previous API cache.");
assert.doesNotMatch(itinerary, /return "yadavvashish@gmail\.com"/,
  "Itinerary must not display a hardcoded personal email as a fallback.");
console.log("Production safety static checks passed.");
