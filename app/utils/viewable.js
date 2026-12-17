// sponsor_viewable_impression (flag viewableImpressions): the stricter,
// separate count next to sponsor_impression. A card counts once it has been at
// least half on screen for one continuous second while the tab is visible.
// This is an internal visibility measure, not certified ad viewability.
//
// IntersectionObserver calls back when a threshold is crossed, but its
// `isIntersecting` is true for any overlap: the first callback can report a
// card 1% on screen, and a card scrolling from 60% to 40% visible still
// "intersects". So the ratio itself must be checked.
// Kept free of Vue and the DOM so the timing rules can be tested directly
// (test/viewable.test.mjs); SponsorCard.vue wires it to the page.

export const VIEWABLE_MS = 1000;
export const VIEWABLE_RATIO = 0.5;

/** Whether an IntersectionObserver entry shows at least half of a card with a real size. */
export function halfVisible(entry) {
  const box = entry.boundingClientRect;
  return Boolean(entry.isIntersecting && entry.intersectionRatio >= VIEWABLE_RATIO && box && box.width > 0 && box.height > 0);
}

/**
 * Whether a card may be watched at all. Only a real, running sponsor's card is
 * (not the sponsor page's example, the "Your product here" card or a preview),
 * and a sponsor hidden in some countries only once the visitor's country is known.
 */
export function canWatch({ enabled, real, previewing, sponsor, geoReady }) {
  if (!enabled || !real || previewing || !sponsor?.slug) return false;
  return !(sponsor.hiddenIn?.length && !geoReady);
}

/**
 * One tracker per placement (one SponsorCard). `send(sponsor)` is called at most
 * once per sponsor slug for the tracker's life (a page view, or one opening of
 * the editor). `takeRecords` returns observations not yet delivered, so a
 * second that ends is checked against the latest state. `forget(el)` is
 * called once a card no longer needs observing (counted, or off the page).
 */
export function createViewableTracker({ send, isDocumentVisible, takeRecords = () => [], forget = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, ms = VIEWABLE_MS }) {
  const cards = new Map(); // element -> sponsor it currently shows
  const eligible = new Set(); // elements at least half on screen now
  const timers = new Map(); // element -> { id, ad }
  const counted = new Set(); // sponsor slugs already sent

  function stop(el) {
    const timer = timers.get(el);
    if (timer) clearTimer(timer.id);
    timers.delete(el);
  }

  function start(el) {
    const ad = cards.get(el);
    if (!ad || timers.has(el) || counted.has(ad.slug) || !isDocumentVisible()) return;
    timers.set(el, { ad, id: setTimer(() => finish(el, ad), ms) });
  }

  function update(entries) {
    for (const entry of entries) {
      const el = entry.target;
      if (!cards.has(el)) continue;
      if (halfVisible(entry)) {
        eligible.add(el);
        start(el);
      } else {
        eligible.delete(el);
        stop(el);
      }
    }
  }

  function finish(el, ad) {
    if (timers.get(el)?.ad !== ad) return;
    timers.delete(el);
    update(takeRecords());
    if (cards.get(el) !== ad) return;
    if (!el.isConnected) {
      release(el);
      forget(el);
      return;
    }
    // Still showing the same sponsor, half visible, in a visible tab, not counted yet.
    if (!eligible.has(el) || !isDocumentVisible() || counted.has(ad.slug)) return;
    counted.add(ad.slug);
    release(el);
    forget(el);
    send(ad);
  }

  function release(el) {
    stop(el);
    eligible.delete(el);
    cards.delete(el);
  }

  return {
    /** Starts watching `el` for `ad`. True when the caller should (re)observe it. */
    watch(el, ad) {
      if (!el || !ad?.slug || counted.has(ad.slug)) return false;
      const current = cards.get(el);
      if (current && current.slug === ad.slug && current.adId === ad.adId) return false;
      // A card element now showing another sponsor starts from zero.
      release(el);
      cards.set(el, ad);
      return true;
    },
    update,
    /** The tab was hidden or shown. */
    visibility() {
      for (const el of eligible) isDocumentVisible() ? start(el) : stop(el);
    },
    release,
    destroy() {
      for (const el of [...cards.keys()]) release(el);
    },
    counted: (slug) => counted.has(slug),
  };
}
