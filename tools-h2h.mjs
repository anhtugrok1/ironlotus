import { readFileSync } from "node:fs";
import { runMatch, RULES_S3_CURRENT } from "./arena-sim.mjs";
const [fa, fb, n = "10"] = process.argv.slice(2);
const load = f => { const src = readFileSync(f, "utf8"); return () => { delete globalThis.controller; new Function(src)(); const c = globalThis.controller; const w = { hello: h => c.hello && c.hello(h), tick: o => { try { const r = c.tick(o); return { tick: o.tick, units: (r && r.units) || [] }; } catch (e) { return { tick: o.tick, units: [] }; } } }; if (c.draft) w.draft = h => c.draft(h); return w; }; };
const A = load(fa), B = load(fb);
let w = 0, l = 0, d = 0;
for (let s = 1; s <= +n; s++) {
  const seed = (s * 2654435761 + 12345) >>> 0;
  for (const side of [0, 1]) {
    const a = A(), b = B();
    const r = runMatch(seed, side === 0 ? a : b, side === 0 ? b : a, { rules: RULES_S3_CURRENT });
    if (r.final.winner === side) w++; else if (r.final.winner === 1 - side) l++; else d++;
  }
}
console.log(`${fa} vs ${fb}: W-L-D ${w}-${l}-${d}`);
