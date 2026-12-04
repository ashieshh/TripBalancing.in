import fs from "node:fs";

const lib = fs.readFileSync("src/lib/supabase.ts", "utf8");
const app = fs.readFileSync("src/App.tsx", "utf8");

const checks = [
  ["profile query errors are thrown, not returned as missing profiles", /Supabase fetch user_profile failed:[\\s\\S]*?throw new Error/.test(lib)],
  ["unexpected profile lookup exceptions propagate", /Failed to fetch user_profile from Supabase:[\\s\\S]*?throw err instanceof Error/.test(lib)],
  ["sync profile lookup failures propagate to the caller", /syncLocalStorageToSupabase error:[\\s\\S]*?throw err instanceof Error/.test(lib)],
  ["a missing profile blocks dashboard loading", /if \\(!profile\\) \\{[\\s\\S]*?Your account profile is not available yet[\\s\\S]*?\\}\\s*setPlan/.test(app)],
  ["failed profile verification resets displayed entitlements to free", /Failed to load user data from Supabase:[\\s\\S]*?setPlan\\("free"\\);[\\s\\S]*?setFreeTripsUsed\\(0\\);[\\s\\S]*?setPaidTripsBalance\\(0\\);/.test(app)],
  ["payment success does not grant a browser-side fallback entitlement", /if \\(!profile\\) \\{[\\s\\S]*?Payment was received[\\s\\S]*?\\}\\s*setPlan\\(profile.plan \\|\\| "free"\\)/.test(app)],
];

const failed = checks.filter(([, passed]) => !passed);
for (const [name, passed] of checks) console.log(`${passed ? "PASS" : "FAIL"} ${name}`);
if (failed.length) process.exit(1);
