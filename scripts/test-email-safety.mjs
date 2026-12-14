import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
for (const key of ["BREVO_API_KEY", "BREVO_SMTP_USER", "BREVO_SMTP_PASS"]) delete process.env[key];
process.env.NODE_ENV = "production";
const {
  sendBrevoEmail,
  generateWelcomeEmail,
  generateBuddyInviteEmail,
  generateReviewNotificationEmail,
  generatePaymentSuccessEmail,
  generatePaymentFailedEmail,
  generateRefundRequestReceivedEmail,
  generateRefundApprovedEmail,
  generateRefundRejectedEmail,
  generateSupportTicketEmail,
} = await import("../src/services/emailService.ts");

const hostile = '<img src=x onerror="alert(1)">';
const assertEscaped = (label, result) => {
  assert.doesNotMatch(result.html, /<img\s+src=x/i, label + " must not contain executable user HTML");
  assert.match(result.html, /&lt;img/i, label + " must HTML-escape untrusted values");
};

assertEscaped("welcome name", generateWelcomeEmail(hostile, "javascript:alert(1)"));
const welcome = generateWelcomeEmail("Traveler", "javascript:alert(1)");
assert.doesNotMatch(welcome.html, /href=["']javascript:/i, "welcome links must reject javascript URLs");
assert.match(welcome.html, /href="https:\/\/tripbalancing\.in"/i, "welcome links must use the safe fallback URL");

const buddy = generateBuddyInviteEmail({
  senderEmail: hostile,
  destination: hostile,
  accessType: "write",
  joinUrl: "javascript:alert(1)",
});
assertEscaped("buddy invitation", buddy);
assert.doesNotMatch(buddy.html, /href=["']javascript:/i, "buddy links must reject javascript URLs");
assert.match(buddy.html, /href="https:\/\/tripbalancing\.in"/i, "buddy links must use the safe fallback URL");
assert.doesNotMatch(buddy.subject, /[\r\n]/, "buddy subject must not contain header newlines");

assertEscaped("review notification", generateReviewNotificationEmail({
  reviewerEmail: hostile, destination: hostile, rating: 5, reviewText: hostile, tripId: hostile,
}));
assertEscaped("payment success template", generatePaymentSuccessEmail({
  userName: hostile, planPurchased: "yearly", amountPaid: 499, razorpayPaymentId: hostile, purchaseDate: hostile,
}));
assertEscaped("payment failed template", generatePaymentFailedEmail({
  userName: hostile, attemptedPlan: hostile, orderId: hostile,
}));
assertEscaped("refund received template", generateRefundRequestReceivedEmail({
  userName: hostile, razorpayPaymentId: hostile, plan: hostile, requestDate: hostile,
}));
assertEscaped("refund approved template", generateRefundApprovedEmail({
  userName: hostile, razorpayPaymentId: hostile, amountRefunded: 499, approvedDate: hostile,
}));
assertEscaped("refund rejected template", generateRefundRejectedEmail({
  userName: hostile, razorpayPaymentId: hostile, reason: hostile,
}));
const support = generateSupportTicketEmail({
  userName: hostile, userEmail: "traveler@example.com", ticketRef: hostile,
  subjectText: hostile, messageText: hostile + "\nsecond line",
});
assertEscaped("support ticket", support);
assert.match(support.html, /&lt;img[^]*<br \/>/i, "support message line breaks must be preserved after escaping");
assert.doesNotMatch(support.subject, /[\r\n]/, "support subject must not contain header newlines");

const source = await readFile(new URL("../src/services/emailService.ts", import.meta.url), "utf8");
assert.match(source, /if \(process\.env\.NODE_ENV === "production"\)\s*\{\s*throw new Error\("Email delivery is unavailable/i,
  "production must reject missing Brevo credentials instead of returning simulated success");
assert.match(source, /simulated:\s*true/, "development simulation must remain explicitly labelled");
await assert.rejects(
  sendBrevoEmail({ to: "test@example.com", subject: "Test", html: "<p>Test</p>" }),
  /Email delivery is unavailable/,
  "production must reject email dispatch when no provider credentials are configured"
);

console.log("Email template safety checks passed (all templates, unsafe URL rejection, subject normalization, and production delivery guard).");
