import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DAILY_RETENTION_INTERVAL_MS,
  isInProcessRetentionEnabled,
  startRetentionScheduler,
} from "./retention/scheduler.js";

const silentLogger = { log() {}, error() {} };

function fakeTimers() {
  const timers = { timeout: null, interval: null, cleared: [] };
  return {
    timers,
    setTimer(fn, ms) { timers.timeout = { fn, ms }; return "timeout"; },
    setRepeat(fn, ms) { timers.interval = { fn, ms }; return "interval"; },
    clearTimer(id) { timers.cleared.push(id); },
    clearRepeat(id) { timers.cleared.push(id); },
  };
}

test("la purge intégrée est active par défaut en production seulement", () => {
  assert.equal(isInProcessRetentionEnabled({ NODE_ENV: "production" }), true);
  assert.equal(isInProcessRetentionEnabled({ NODE_ENV: "development" }), false);
  assert.equal(isInProcessRetentionEnabled({}), false);
  assert.equal(isInProcessRetentionEnabled({ NODE_ENV: "production", RETENTION_IN_PROCESS: "false" }), false);
  assert.equal(isInProcessRetentionEnabled({ NODE_ENV: "test", RETENTION_IN_PROCESS: "true" }), true);
});

test("la purge est planifiée au démarrage puis chaque jour", async () => {
  const { timers, ...clock } = fakeTimers();
  const calls = [];
  const fixedNow = new Date("2026-12-09T03:17:00Z");
  const scheduler = startRetentionScheduler({
    pool: "pool",
    purge: async (executor, options) => {
      calls.push({ executor, now: options.now });
      return { overduePrivacyRequests: 0 };
    },
    logger: silentLogger,
    now: () => fixedNow,
    ...clock,
  });

  assert.equal(timers.interval.ms, DAILY_RETENTION_INTERVAL_MS);
  assert.ok(timers.timeout.ms > 0);
  await timers.timeout.fn();
  await timers.interval.fn();
  assert.deepEqual(calls, [
    { executor: "pool", now: fixedNow },
    { executor: "pool", now: fixedNow },
  ]);

  scheduler.stop();
  assert.deepEqual(timers.cleared, ["timeout", "interval"]);
});

test("une exécution en cours n’est jamais doublée et une erreur n’arrête pas le service", async () => {
  const clock = fakeTimers();
  let release;
  let calls = 0;
  const scheduler = startRetentionScheduler({
    pool: {},
    purge: () => {
      calls += 1;
      return new Promise((resolve, reject) => { release = () => reject(new Error("boom")); });
    },
    logger: silentLogger,
    setTimer: clock.setTimer,
    setRepeat: clock.setRepeat,
    clearTimer: clock.clearTimer,
    clearRepeat: clock.clearRepeat,
  });
  const first = scheduler.runOnce();
  const second = scheduler.runOnce();
  assert.equal(first, second);
  release();
  assert.equal(await first, null);
  assert.equal(calls, 1);
  scheduler.stop();
});

test("le serveur démarre la purge de conservation quotidienne", () => {
  const source = readFileSync(new URL("./index.js", import.meta.url), "utf8");
  assert.match(source, /startRetentionScheduler\(\{ pool/);
  assert.match(source, /retentionScheduler\?\.stop\(\)/);
});
