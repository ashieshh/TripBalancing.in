import assert from "node:assert/strict";
import { createInMemoryRateLimiter } from "../server/requestRateLimiter.ts";

let now = 1_000_000;
const limiter = createInMemoryRateLimiter({
  windowMs: 60_000,
  maxRequests: 2,
  message: "Please slow down.",
  now: () => now,
});

function invoke(ip: string) {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any;
  let nextCalled = false;
  const req: any = { ip, socket: { remoteAddress: ip } };
  const res: any = {
    setHeader(name: string, value: string) { headers[name] = value; },
    status(code: number) { statusCode = code; return this; },
    json(value: any) { body = value; return this; },
  };
  limiter(req, res, () => { nextCalled = true; });
  return { headers, statusCode, body, nextCalled };
}

const first = invoke("203.0.113.10");
assert.equal(first.nextCalled, true);
assert.equal(first.headers["RateLimit-Remaining"], "1");

const second = invoke("203.0.113.10");
assert.equal(second.nextCalled, true);
assert.equal(second.headers["RateLimit-Remaining"], "0");

const blocked = invoke("203.0.113.10");
assert.equal(blocked.nextCalled, false);
assert.equal(blocked.statusCode, 429);
assert.equal(blocked.body.code, "RATE_LIMITED");
assert.equal(blocked.body.error, "Please slow down.");
assert.equal(blocked.headers["Retry-After"], "60");

const otherIp = invoke("203.0.113.11");
assert.equal(otherIp.nextCalled, true, "limits must be isolated per client IP");

now += 60_001;
const afterWindow = invoke("203.0.113.10");
assert.equal(afterWindow.nextCalled, true, "requests should be allowed after the window resets");
assert.equal(afterWindow.headers["RateLimit-Remaining"], "1");

assert.throws(() => createInMemoryRateLimiter({ windowMs: 0, maxRequests: 1 }), /windowMs/);
assert.throws(() => createInMemoryRateLimiter({ windowMs: 1000, maxRequests: 0 }), /maxRequests/);

console.log("API rate-limit tests passed.");
