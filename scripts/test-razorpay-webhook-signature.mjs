import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verifyRazorpayWebhookSignature } from "../server/razorpayWebhookSignature.mjs";

const secret = "test-only-webhook-secret";
const rawBody = Buffer.from('{"event":"payment.captured","payload":{"id":"pay_test_123"}}', "utf8");
const signature = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

assert.equal(verifyRazorpayWebhookSignature(rawBody, signature, secret), true, "valid exact-body HMAC accepted");
assert.equal(verifyRazorpayWebhookSignature(rawBody, "0".repeat(64), secret), false, "invalid signature rejected");
const alteredBody = Buffer.from(rawBody);
alteredBody[alteredBody.length - 2] ^= 1;
assert.equal(verifyRazorpayWebhookSignature(alteredBody, signature, secret), false, "one-byte body alteration rejected");
assert.equal(verifyRazorpayWebhookSignature(rawBody, signature, "different-secret"), false, "wrong secret rejected");
assert.equal(verifyRazorpayWebhookSignature(rawBody, "not-a-hex-signature", secret), false, "malformed signature rejected");
assert.equal(verifyRazorpayWebhookSignature(rawBody, "a".repeat(63), secret), false, "wrong-length signature rejected");
assert.equal(verifyRazorpayWebhookSignature(rawBody, signature, ""), false, "missing secret rejected");
assert.equal(verifyRazorpayWebhookSignature(undefined, signature, secret), false, "missing raw body rejected");
assert.equal(verifyRazorpayWebhookSignature(Buffer.alloc(0), signature, secret), false, "empty raw body rejected");
console.log("All 9 Razorpay webhook HMAC signature tests passed.");
