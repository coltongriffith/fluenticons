import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { gaSnippet } from "../scripts/ga-snippet.mjs";

function boot() {
  const appended = [];
  const timers = [];
  const ctx = {
    document: { createElement: () => ({}), head: { appendChild: (s) => appended.push(s.src) } },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(gaSnippet("G-TEST"), ctx);
  const names = () => Array.from(ctx.dataLayer, (a) => Array.from(a).slice(0, 2).map((x) => (typeof x === "object" ? "date" : x)).join(":"));
  return { ctx, appended, timers, names };
}

test("events fired before GA4 starts are queued right after config, in order", () => {
  const { ctx, appended, names } = boot();
  ctx.gtag("event", "ai_referral", { ai_source: "chatgpt" });
  ctx.gtag("event", "sponsor_impression", { sponsor: "a" });
  assert.deepEqual(names(), ["js:date"]);
  assert.equal(appended.length, 0);
  ctx.__startIconGA();
  assert.deepEqual(names(), ["js:date", "config:G-TEST", "event:ai_referral", "event:sponsor_impression"]);
  assert.equal(Object.prototype.toString.call(ctx.dataLayer[2]), "[object Arguments]");
  assert.deepEqual(appended, ["https://www.googletagmanager.com/gtag/js?id=G-TEST"]);
  assert.equal(ctx.__startIconGA, undefined);
});

test("after start, events go straight to the data layer", () => {
  const { ctx, names } = boot();
  ctx.__startIconGA();
  ctx.gtag("event", "copy_icon", {});
  assert.deepEqual(names(), ["js:date", "config:G-TEST", "event:copy_icon"]);
});

test("the 4.5 s fallback starts GA4 once and flushes held events", () => {
  const { ctx, appended, timers, names } = boot();
  ctx.gtag("event", "sponsor_impression", {});
  assert.equal(timers[0].ms, 4500);
  timers[0].fn();
  assert.deepEqual(names(), ["js:date", "config:G-TEST", "event:sponsor_impression"]);
  assert.equal(ctx.__startIconGA, undefined); // onNuxtReady arriving later is a no-op (optional call)
  assert.equal(appended.length, 1);
});
