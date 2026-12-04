import fs from 'node:fs';

const server = fs.readFileSync('server.ts', 'utf8');
const sql = fs.readFileSync('STEP8_PAYMENT_PROCESSING.sql', 'utf8');
const checks = [
  ['verification requires captured payment status', /String\(payment\.status\)\.toLowerCase\(\) !== "captured"/.test(server)],
  ['verification requires paid Razorpay order', /String\(order\.status\)\.toLowerCase\(\) !== "paid"/.test(server)],
  ['verification checks full paid amount and zero due', /Number\(order\.amount_paid\) !== expectedAmount/.test(server) && /Number\(order\.amount_due\) !== 0/.test(server)],
  ['payment currency is checked against payment and order', /payment\.currency[\s\S]{0,100}orderCurrency/.test(server)],
  ['verification uses atomic database RPC', /process_verified_tripbalancing_payment/.test(server)],
  ['database RPC errors do not grant access', /if \(processingError\)[\s\S]{0,300}return res\.status\(503\)/.test(server)],
  ['missing service-role database client fails closed', /if \(!supabaseAdmin\)[\s\S]{0,220}return res\.status\(503\)/.test(server)],
  ['legacy authorized status is not accepted', !/\["captured",\s*"authorized"\]/.test(server)],
  ['payment insert is protected by unique payment ID', /on conflict \(razorpay_payment_id\) do nothing/i.test(sql)],
  ['entitlement is updated only after successful payment insert', /insert into public\.payments[\s\S]*?update public\.user_profiles/.test(sql)],
  ['subscription and profile writes share one SQL transaction', /update public\.user_profiles[\s\S]*?insert into public\.subscriptions/.test(sql)],
  ['missing profile raises and rolls back', /if v_profile_rows <> 1 then\s+raise exception/.test(sql)],
  ['RPC is not executable by browser roles', /revoke all on function[\s\S]*?from public, anon, authenticated/i.test(sql) && /to service_role/i.test(sql)],
];
let failed = 0;
for (const [name, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} - ${name}`);
  if (!passed) failed++;
}
if (failed) {
  console.error(`\\n${failed} payment safety checks failed.`);
  process.exit(1);
}
console.log(`\\nAll ${checks.length} payment safety checks passed.`);
