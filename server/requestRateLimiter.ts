import type { Request, Response, NextFunction, RequestHandler } from "express";

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  message?: string;
  now?: () => number;
}

interface Bucket {
  windowStartedAt: number;
  count: number;
}

/**
 * Small dependency-free, per-process fixed-window limiter for expensive public
 * API endpoints. Use req.ip only after the application has configured its
 * trusted reverse-proxy hop.
 */
export function createInMemoryRateLimiter(options: RateLimitOptions): RequestHandler {
  const { windowMs, maxRequests } = options;
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new Error("windowMs must be positive");
  if (!Number.isInteger(maxRequests) || maxRequests <= 0) throw new Error("maxRequests must be a positive integer");

  const buckets = new Map<string, Bucket>();
  const now = options.now || Date.now;
  let requestsSinceCleanup = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    const timestamp = now();
    const identity = String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 128);
    const key = identity;
    let bucket = buckets.get(key);

    if (!bucket || timestamp - bucket.windowStartedAt >= windowMs || timestamp < bucket.windowStartedAt) {
      bucket = { windowStartedAt: timestamp, count: 0 };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.windowStartedAt + windowMs - timestamp) / 1000));

    res.setHeader("RateLimit-Limit", String(maxRequests));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    requestsSinceCleanup += 1;
    if (requestsSinceCleanup >= 256 || buckets.size > 10000) {
      requestsSinceCleanup = 0;
      for (const [bucketKey, value] of buckets) {
        if (timestamp - value.windowStartedAt >= windowMs * 2 || timestamp < value.windowStartedAt) {
          buckets.delete(bucketKey);
        }
      }
    }

    if (bucket.count > maxRequests) {
      res.setHeader("Retry-After", String(resetSeconds));
      res.status(429).json({
        error: options.message || "Too many requests. Please wait before trying again.",
        code: "RATE_LIMITED",
        retryAfterSeconds: resetSeconds,
      });
      return;
    }

    next();
  };
}
