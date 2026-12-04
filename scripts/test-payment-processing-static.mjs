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
checks.push(
  ['webhook preserves exact raw request bytes before JSON parsing', /rawBody = Buffer.from\(buffer\)/.test(server)],
  ['webhook uses dedicated-secret production HMAC helper', /RAZORPAY_WEBHOOK_SECRET/.test(server) && /verifyRazorpayWebhookSignature\(rawBody, signature, webhookSecret\)/.test(server)],
  ['production HMAC helper uses SHA-256 and timing-safe comparison', /createHmac\("sha256", secret\)/.test(fs.readFileSync('server/razorpayWebhookSignature.mjs', 'utf8')) && /timingSafeEqual\(expected, supplied\)/.test(fs.readFileSync('server/razorpayWebhookSignature.mjs', 'utf8'))],
  ['production HMAC helper rejects malformed raw body, secret and signature', /!Buffer\.isBuffer\(rawBody\)/.test(fs.readFileSync('server/razorpayWebhookSignature.mjs', 'utf8')) && /secret\.length === 0/.test(fs.readFileSync('server/razorpayWebhookSignature.mjs', 'utf8')) && /\^\[a-f0-9\]\{64\}\$/.test(fs.readFileSync('server/razorpayWebhookSignature.mjs', 'utf8'))],
  ['webhook fails closed for missing secret and missing event ID', /if \(!webhookSecret\)[\s\S]{0,180}return res\.status\(503\)/.test(server) && /!eventId \|\| eventId\.length > 255/.test(server)],
  ['only captured payment events are eligible', /eventType !== "payment.captured"/.test(server)],
  ['webhook fetches Razorpay order and payment and checks paid capture', /razorpay\.orders\.fetch\(orderId\)/.test(server) && /razorpay\.payments\.fetch\(paymentId\)/.test(server) && /payment\.status\)\.toLowerCase\(\) !== "captured"/.test(server)],
  ['webhook route calls atomic reconciliation RPC', /process_tripbalancing_razorpay_webhook/.test(server)],
  ['webhook event IDs are unique', /event_id text primary key/i.test(fs.readFileSync('STEP9_RAZORPAY_WEBHOOK.sql', 'utf8'))],
  ['webhook SQL invokes existing atomic payment RPC', /v_payment_result := public\.process_verified_tripbalancing_payment/.test(fs.readFileSync('STEP9_RAZORPAY_WEBHOOK.sql', 'utf8'))],
  ['webhook RPC is restricted to service_role', /revoke all on function[\s\S]*?from public, anon, authenticated/i.test(fs.readFileSync('STEP9_RAZORPAY_WEBHOOK.sql', 'utf8')) && /to service_role/i.test(fs.readFileSync('STEP9_RAZORPAY_WEBHOOK.sql', 'utf8'))]
);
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
