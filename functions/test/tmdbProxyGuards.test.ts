import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RateLimiter,
  RateLimitError,
  isAllowedCaller,
} from "../src/hooks/tmdbProxy";

const ORIGINS = ["https://watchloom-app.web.app", "http://localhost:5173"];

test("caller filter: same-origin, allowlisted origin or referer pass", () => {
  assert.equal(
    isAllowedCaller({ "sec-fetch-site": "same-origin" }, ORIGINS),
    true,
  );
  assert.equal(
    isAllowedCaller({ origin: "https://watchloom-app.web.app" }, ORIGINS),
    true,
  );
  assert.equal(
    isAllowedCaller({ referer: "http://localhost:5173/search?q=x" }, ORIGINS),
    true,
  );
});

test("caller filter: other sites and header-less scripts are rejected", () => {
  assert.equal(
    isAllowedCaller({ origin: "https://evil.example" }, ORIGINS),
    false,
  );
  assert.equal(
    isAllowedCaller(
      { "sec-fetch-site": "cross-site", origin: "https://evil.example" },
      ORIGINS,
    ),
    false,
  );
  assert.equal(isAllowedCaller({}, ORIGINS), false);
  assert.equal(isAllowedCaller({ referer: "not a url" }, ORIGINS), false);
});

/** Lets every queued promise step run */
const settle = () => new Promise((r) => setImmediate(r));

test("rate limiter lets `limit` through immediately, queues the rest", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const limiter = new RateLimiter(3, 100, 1000);
  let passed = 0;
  for (let i = 0; i < 6; i++) void limiter.acquire().then(() => passed++);
  await settle();
  assert.equal(passed, 3, "first 3 immediate");
  t.mock.timers.tick(99);
  await settle();
  assert.equal(passed, 3, "4th waits for the window");
  t.mock.timers.tick(1);
  await settle();
  assert.equal(passed, 6, "nothing dropped — queued");
});

test("rate limiter rejects when the wait would exceed maxWaitMs", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const limiter = new RateLimiter(1, 1000, 100);
  await limiter.acquire();
  await assert.rejects(
    limiter.acquire(),
    (e) => e instanceof RateLimitError && e.retryAfterSec === 1,
  );
  // chain still usable afterwards
  t.mock.timers.tick(1000);
  await limiter.acquire();
});
