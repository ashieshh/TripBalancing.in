import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(
  new URL("../STEP14_BUDDY_INVITATION_RLS_RECURSION_FIX.sql", import.meta.url),
  "utf8",
);

assert.match(sql, /create schema if not exists private/i);
assert.match(sql, /create or replace function private\.is_trip_owner\(p_trip_id text\)/i);
assert.match(sql, /returns boolean[\s\S]*?language sql[\s\S]*?stable[\s\S]*?security definer/i);
assert.match(sql, /set search_path\s*=\s*''/i);
assert.match(sql, /\(select auth\.uid\(\)\) is not null/i);
assert.match(sql, /t\.id\s*=\s*p_trip_id/i);
assert.match(sql, /t\.user_id\s*=\s*\(select auth\.uid\(\)\)/i);
assert.match(sql, /revoke all on function private\.is_trip_owner\(text\) from public, anon, authenticated/i);
assert.match(sql, /grant execute on function private\.is_trip_owner\(text\) to authenticated/i);
assert.match(sql, /create policy "Trip owners can create pending buddy invitations"[\s\S]*?for insert[\s\S]*?to authenticated/i);
assert.match(sql, /private\.is_trip_owner\(trip_id\)/i);
assert.match(sql, /sender_email[\s\S]*?auth\.jwt\(\)[\s\S]*?status\s*=\s*'pending'[\s\S]*?access_type in \('read', 'write'\)/i);
assert.match(sql, /production schema verified: public\.trips\.id and buddy_invitations\.trip_id are text/i);
assert.match(sql, /do not apply to production until separately approved/i);
assert.match(sql, /begin;[\s\S]*commit;/i);

console.log("Buddy invitation RLS recursion migration safety tests passed.");
