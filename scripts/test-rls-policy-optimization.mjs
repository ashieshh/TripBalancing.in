import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(
  new URL("../STEP12_RLS_POLICY_OPTIMIZATION.sql", import.meta.url),
  "utf8",
);

assert.match(sql, /from\s+pg_policies[\s\S]*where\s+schemaname\s*=\s*'public'/i);
assert.match(sql, /alter\s+policy/i);
assert.match(sql, /replace\(using_expression,\s*'auth\.uid\(\)'/i);
assert.match(sql, /replace\(check_expression,\s*'auth\.jwt\(\)'/i);
assert.match(sql, /__TB_UID_CACHED__/);
assert.match(sql, /__TB_JWT_CACHED__/);

assert.match(sql, /create\s+policy\s+"Trips owners and accepted buddies can view trips"[\s\S]*?for\s+select\s+to\s+authenticated/i);
assert.match(sql, /create\s+policy\s+"Trip owners and accepted write buddies can update trips"[\s\S]*?for\s+update\s+to\s+authenticated/i);
assert.match(sql, /bi\.status\s*=\s*'accepted'/i);
assert.match(sql, /bi\.access_type\s*=\s*'write'/i);
assert.match(sql, /create\s+policy\s+"Trip owners can insert own trips"[\s\S]*?with\s+check\s*\(\(select auth\.uid\(\)\)\s*=\s*user_id\)/i);
assert.match(sql, /create\s+policy\s+"Trip owners can delete own trips"[\s\S]*?using\s*\(\(select auth\.uid\(\)\)\s*=\s*user_id\)/i);

for (const policy of [
  "user_profiles_select",
  "user_profiles_insert",
  "user_profiles_update",
  "user_profiles_delete",
]) {
  assert.match(sql, new RegExp(`create\\s+policy\\s+${policy}`, "i"));
}
assert.match(sql, /drop\s+policy\s+if\s+exists\s+"Users can update own packing preferences"\s+on\s+public\.user_profiles/i);
assert.match(sql, /with\s+check\s*\(\(select auth\.uid\(\)\)\s*=\s*id\)/i);
assert.match(sql, /do\s+not\s+apply\s+to\s+production\s+until\s+separately\s+approved/i);
assert.match(sql, /begin;[\s\S]*commit;/i);

console.log("RLS policy optimization migration safety tests passed.");
