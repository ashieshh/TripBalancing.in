import fs from 'node:fs';

const server = fs.readFileSync('server.ts', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const db = fs.readFileSync('src/lib/supabase.ts', 'utf8');
const sql = fs.readFileSync('STEP5_SECURITY_RLS_20260824.sql', 'utf8');
const buddy = fs.readFileSync('src/components/BuddyInviteModal.tsx', 'utf8');
const admin = fs.readFileSync('src/components/AdminDashboard.tsx', 'utf8');

const tests = [
  ['itinerary endpoint authenticated', /app\.post\("\/api\/generate-itinerary", verifyUserAuth/.test(server)],
  ['recommend endpoint authenticated', /app\.post\("\/api\/recommend-destinations", verifyUserAuth/.test(server)],
  ['travel tips endpoint authenticated', /app\.post\("\/api\/travel-tips", verifyUserAuth/.test(server)],
  ['chat endpoint authenticated', /app\.post\("\/api\/itinerary-chat", verifyUserAuth/.test(server)],
  ['server loads authoritative entitlements', /loadAuthoritativeEntitlement\(authUser\.id/.test(server)],
  ['server consumes entitlements', /consumeTripEntitlement\(authUser\.id/.test(server)],
  ['frontend sends bearer for generation', /Authorization.*Bearer.*accessToken/s.test(app)],
  ['frontend no longer writes quota counters', !/upsertUserProfile\([\s\S]{0,200}(free_trips_used|paid_trips_balance)/.test(app)],
  ['real Supabase profile updates are preference-only', /server-owned[\s\S]*global_packing_checked/.test(db) && !/payload\.plan\s*=/.test(db)],
  ['no hard-coded owner admin email', !/@gmail\.com/.test(server.match(/async function verifyAdminAuth[\s\S]*?\/\/ Enable Gzip/)?.[0] || '')],
  ['transactional email requires auth', /app\.post\("\/api\/email\/send-transactional", verifyUserAuth/.test(server)],
  ['buddy email sends bearer', /send-transactional[\s\S]{0,500}Authorization.*Bearer/s.test(buddy)],
  ['admin email sends bearer', /send-transactional[\s\S]{0,500}Authorization.*Bearer/s.test(admin)],
  ['support endpoint requires auth', /app\.post\("\/api\/support-tickets", verifyUserAuth/.test(server)],
  ['refund endpoint requires auth', /app\.post\("\/api\/refund-requests", verifyUserAuth/.test(server)],
  ['RLS restricts profile entitlement writes', /grant update \(global_packing_checked, updated_at\) on public\.user_profiles to authenticated/i.test(sql)],
  ['RLS buddy write status only', /grant update \(status\) on public\.buddy_invitations to authenticated/i.test(sql)],
  ['RLS shared trip read policy exists', /Accepted buddies can view shared trips/.test(sql)],
  ['payment ID uniqueness exists', /payments_razorpay_payment_id_uidx/.test(sql)],
  ['trip reads fail closed on Supabase errors', /Supabase load trips error:[\s\S]*?throw new Error\("Your trips could not be loaded/.test(db)],
  ['trip creation never falls back to local storage', !/Supabase insert trip error, saving locally/.test(db)],
  ['trip update confirms an affected row', /\.update\(payload\)[\s\S]*?\.select\('id'\)[\s\S]*?if \(!data\?\.length\)/.test(db)],
  ['trip delete confirms an affected row', /\.delete\(\)[\s\S]*?\.select\('id'\)[\s\S]*?if \(!data\?\.length\)/.test(db)],
  ['invitation failures never fall back to mock storage', !/using mock/.test(db) && (db.match(/return localMock\.getInvitationsForUser\(email\);/g) || []).length === 1 && (db.match(/return localMock\.getInvitationsForTrip\(tripId\);/g) || []).length === 1 && (db.match(/await localMock\.updateInvitationStatus\(invitationId, status\);/g) || []).length === 1],
  ['invitation status update confirms recipient permission', /Invitation not found or you are not its recipient/.test(db)],
  ['shared trip query failures are surfaced', /Supabase shared trips query failed:[\s\S]*?Shared trips could not be loaded/.test(db)],
  ['trip and invitation action errors are shown to users', /dataActionError[\s\S]{0,500}Action could not be completed/.test(app)],
  ['password reset mock cannot report production success', /async resetPasswordForEmail[\s\S]{0,300}assertMockMode\(\)/.test(db)],
  ['password update mock cannot report production success', /async updateUserPassword[\s\S]{0,300}assertMockMode\(\)/.test(db)],
  ['legacy trip migration retries after database failure', /localStorage\.setItem\(migrationFlag, "true"\)[\s\S]{0,240}migration incomplete; it will be retried/.test(db)],
  ['signup requires an authenticated session before app login', /data && "session" in data && data\.user && data\.session/.test(fs.readFileSync('src/components/AuthModal.tsx', 'utf8'))],
];

let failed = 0;
for (const [name, ok] of tests) {
  console.log(`${ok ? 'PASS' : 'FAIL'} - ${name}`);
  if (!ok) failed++;
}
if (failed) {
  console.error(`\n${failed} Step 5 static security checks failed.`);
  process.exit(1);
}
console.log(`\nAll ${tests.length} Step 5 static security checks passed.`);
