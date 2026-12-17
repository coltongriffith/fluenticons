// The stricter sponsor visibility count (app/utils/viewable.js), with fake time.
// Run: yarn test (node --test 'test/**/*.test.mjs')
import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { createViewableTracker, canWatch, halfVisible } from "../app/utils/viewable.js";

const A = { slug: "acme", adId: "acme-1" };
const B = { slug: "globex", adId: "globex-1" };

let sent, docVisible, pending, tracker, forgotten;
const card = () => ({ isConnected: true });
const entry = (target, ratio, size = 100) => ({
  target,
  isIntersecting: ratio > 0,
  intersectionRatio: ratio,
  boundingClientRect: { width: size, height: size },
});
const tick = (ms) => mock.timers.tick(ms);

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  sent = [];
  docVisible = true;
  pending = [];
  forgotten = [];
  tracker = createViewableTracker({
    send: (ad) => sent.push(ad.slug),
    isDocumentVisible: () => docVisible,
    takeRecords: () => pending.splice(0),
    forget: (el) => forgotten.push(el),
  });
});
afterEach(() => mock.timers.reset());

for (const ratio of [0.01, 0.25, 0.49]) {
  test(`${ratio * 100}% visible for 3 s, including the first callback: 0`, () => {
    const el = card();
    tracker.watch(el, A);
    tracker.update([entry(el, ratio)]);
    tick(3000);
    assert.deepEqual(sent, []);
  });
}

test("exactly 50% for 999 ms: 0", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 0.5)]);
  tick(999);
  assert.deepEqual(sent, []);
});

test("exactly 50% through 1,000 ms: 1", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 0.5)]);
  tick(1000);
  assert.deepEqual(sent, ["acme"]);
  assert.deepEqual(forgotten, [el], "no longer observed once counted");
});

test("80% for 800 ms, 40% for 50 ms, 80% for 300 ms: 0, then 1 once the new interval reaches 1,000 ms", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 0.8)]);
  tick(800);
  tracker.update([entry(el, 0.4)]); // still "intersecting", but under half
  tick(50);
  tracker.update([entry(el, 0.8)]);
  tick(300);
  assert.deepEqual(sent, []);
  tick(699);
  assert.deepEqual(sent, []);
  tick(1);
  assert.deepEqual(sent, ["acme"]);
});

test("visible 900 ms, tab hidden 2 s, visible 200 ms: 0", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1)]);
  tick(900);
  docVisible = false;
  tracker.visibility();
  tick(2000);
  docVisible = true;
  tracker.visibility();
  tick(200);
  assert.deepEqual(sent, []);
  tick(800);
  assert.deepEqual(sent, ["acme"], "a full new second after the tab returns counts");
});

test("card removed at 900 ms, 200 ms later: 0", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1)]);
  tick(900);
  el.isConnected = false;
  tick(200);
  assert.deepEqual(sent, []);
  assert.deepEqual(forgotten, [el], "no longer observed");
});

test("sponsor replaced on the same card at 900 ms, 200 ms later: 0; the new sponsor needs its own second", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1)]);
  tick(900);
  assert.equal(tracker.watch(el, B), true);
  tick(200);
  assert.deepEqual(sent, []);
  tracker.update([entry(el, 1)]); // the fresh observation after re-observing
  tick(999);
  assert.deepEqual(sent, []);
  tick(1);
  assert.deepEqual(sent, ["globex"], "never credited with acme's time");
});

test("eligible 5 s, scrolled away and back: 1", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1)]);
  tick(5000);
  tracker.update([entry(el, 0)]);
  tick(100);
  assert.equal(tracker.watch(el, A), false, "a counted sponsor isn't watched again");
  tracker.update([entry(el, 1)]);
  tick(5000);
  assert.deepEqual(sent, ["acme"]);
});

test("repeated callbacks and re-renders don't double count", () => {
  const el = card();
  assert.equal(tracker.watch(el, A), true);
  assert.equal(tracker.watch(el, A), false, "same card, same sponsor: no re-observe");
  tracker.update([entry(el, 0.9)]);
  tick(400);
  tracker.update([entry(el, 0.7)]); // still eligible: the second keeps running
  tick(600);
  tracker.update([entry(el, 0.9)]);
  tick(3000);
  assert.deepEqual(sent, ["acme"]);
});

test("two sponsors in one placement: 1 each", () => {
  const a = card();
  const b = card();
  tracker.watch(a, A);
  tracker.watch(b, B);
  tracker.update([entry(a, 1), entry(b, 0.6)]);
  tick(1000);
  assert.deepEqual(sent.sort(), ["acme", "globex"]);
});

test("an observation delivered late is applied before counting", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1)]);
  tick(990);
  pending.push(entry(el, 0.3)); // scrolled under half; callback not delivered yet
  tick(10);
  assert.deepEqual(sent, []);
});

test("an element the tracker doesn't know is ignored", () => {
  tracker.update([entry(card(), 1)]);
  tick(2000);
  assert.deepEqual(sent, []);
});

test("a card with no size doesn't count", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1, 0)]);
  tick(2000);
  assert.deepEqual(sent, []);
  assert.equal(halfVisible(entry(el, 1, 0)), false);
});

test("destroy cancels running timers", () => {
  const el = card();
  tracker.watch(el, A);
  tracker.update([entry(el, 1)]);
  tick(500);
  tracker.destroy();
  tick(2000);
  assert.deepEqual(sent, []);
});

test("canWatch: only real, running, non-preview sponsors with a known country when needed", () => {
  const base = { enabled: true, real: true, previewing: false, sponsor: A, geoReady: false };
  assert.equal(canWatch(base), true);
  assert.equal(canWatch({ ...base, enabled: false }), false, "flag off");
  assert.equal(canWatch({ ...base, real: false }), false, "example or house card");
  assert.equal(canWatch({ ...base, previewing: true }), false, "sponsor preview");
  assert.equal(canWatch({ ...base, sponsor: { name: "Example" } }), false, "no slug");
  const hidden = { ...A, hiddenIn: ["PL"] };
  assert.equal(canWatch({ ...base, sponsor: hidden }), false, "country still pending");
  assert.equal(canWatch({ ...base, sponsor: hidden, geoReady: true }), true);
});
