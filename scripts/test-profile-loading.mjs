import fs from "node:fs";
const lib = fs.readFileSync("src/lib/supabase.ts", "utf8");
const app = fs.readFileSync("src/App.tsx", "utf8");
const checks = [
  ["profile query errors are thrown", lib.includes('Supabase fetch user_profile failed:') && lib.includes('throw new Error("Your account details could not be verified. Please retry.");')],
  ["profile lookup exceptions propagate", lib.includes('Failed to fetch user_profile from Supabase:') && lib.includes('throw err instanceof Error ? err : new Error("Your account details could not be verified. Please retry.");')],
  ["sync profile failures propagate", lib.includes('syncLocalStorageToSupabase error:') && lib.includes('throw err instanceof Error ? err : new Error("Your account details could not be verified. Please retry.");')],
  ["missing profile blocks dashboard initialization", app.includes('Your account profile is not available yet. Please retry in a moment.')],
  ["profile failure resets plan and balances", app.includes('setPlan("free");') && app.includes("setFreeTripsUsed(0);") && app.includes("setPaidTripsBalance(0);")],
  ["payment success requires verified profile", app.includes('Payment was received, but your account entitlement is not yet available.') && !app.includes("setPlan(chosenPlan);")],
];
const failed = checks.filter(([, ok]) => !ok);
for (const [name, ok] of checks) console.log((ok ? "PASS " : "FAIL ") + name);
if (failed.length) process.exit(1);
