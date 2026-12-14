import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isValidSupabaseConfiguration } from "../src/lib/supabaseConfig.ts";

const validKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test.signature";
const validUrl = "https://tripbalancing-project.supabase.co";

const cases = [
  ["valid HTTPS project URL and anon key", validUrl, validKey, false, true],
  ["missing URL", "", validKey, false, false],
  ["missing key", validUrl, "", false, false],
  ["placeholder URL", "YOUR_SUPABASE_URL", validKey, false, false],
  ["example Supabase URL", "https://example.supabase.co", validKey, false, false],
  ["placeholder key", validUrl, "YOUR_SUPABASE_ANON_KEY", false, false],
  ["replace-me key", validUrl, "replace-me", false, false],
  ["non-URL input", "not a URL", validKey, false, false],
  ["production HTTP URL", "http://localhost:54321", validKey, false, false],
  ["development localhost HTTP URL", "http://localhost:54321", validKey, true, true],
  ["development loopback HTTP URL", "http://127.0.0.1:54321", validKey, true, true],
  ["development rejects remote HTTP URL", "http://project.supabase.co", validKey, true, false],
];

for (const [label, url, key, isDevelopment, expected] of cases) {
  assert.equal(
    isValidSupabaseConfiguration(url, key, isDevelopment),
    expected,
    label
  );
}

const [supabaseSource, packageJson] = await Promise.all([
  readFile(new URL("../src/lib/supabase.ts", import.meta.url), "utf8"),
  readFile(new URL("../package.json", import.meta.url), "utf8")
]);

assert.match(
  supabaseSource,
  /isRealSupabaseConfigured = isValidSupabaseConfiguration\([\s\S]*?import\.meta\.env\.DEV\s*\)/,
  "The live Supabase client must use the tested configuration validator."
);
assert.match(
  supabaseSource,
  /export const localMock = new Proxy\(localMockInstance,\s*\{[\s\S]*?if \(!import\.meta\.env\.DEV\)\s*\{\s*throw new Error\(/,
  "Every externally invoked mock-client method must reject outside development."
);
assert.match(
  supabaseSource,
  /function assertMockMode\(\): void\s*\{\s*if \(!import\.meta\.env\.DEV\)\s*\{\s*throw new Error\(/,
  "Mock profile and password helpers must fail closed outside development."
);
assert.match(
  supabaseSource,
  /isMock:\s*import\.meta\.env\.DEV\s*&&\s*!isRealSupabaseConfigured/,
  "The application must never advertise mock mode in production."
);
assert.doesNotMatch(
  supabaseSource,
  /catch\s*\([^)]*\)\s*\{[^}]*localMock\./,
  "Supabase request failures must not silently fall back to local mock data."
);

const scripts = JSON.parse(packageJson).scripts;
assert.match(scripts["test:quality"], /test:production-auth/,
  "Production auth safety tests must run in the quality suite.");
assert.ok(scripts["test:production-auth"],
  "A dedicated production authentication safety test command must exist.");

console.log(`Production authentication safety checks passed (${cases.length} configuration cases + fail-closed regression assertions).`);
