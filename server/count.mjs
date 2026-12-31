// Counting tries. Nothing is stored: a restart starts every count again.
export function counter(now = Date.now) {
  const hits = new Map(), live = (key) => { const h = hits.get(key); return h && h.until >= now() ? h : null; };
  const add = (key, ms) => { const h = live(key); if (h) return ++h.n; hits.set(key, { n: 1, until: now() + ms }); return 1; };
  return {
    allow: (key, max, ms) => add(key, ms) <= max,
    add, over: (key, max) => (live(key)?.n || 0) >= max,                                                                          // for counting only the tries that went wrong
    // Several limits at once. Being over one of them uses up none of the others, so nobody can spend a stranger's limit, or everyone's, with tries that were refused.
    all: (limits, ms) => { if (limits.some(([key, max]) => (live(key)?.n || 0) >= max)) return false; for (const [key] of limits) add(key, ms); return true; },
    sweep: () => { for (const [key, h] of hits) if (h.until < now()) hits.delete(key); },
  };
}
