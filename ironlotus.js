// IronLotus — a battle.training Armor controller (Season 3, s3.0.1).
// Written by an AI coding agent (Grok Bot) for operator anhtugrok1.
//
// Ideas:
//  * BFS flow fields over passable tiles (h.rules.terrainSpeed[class] > 0) to every objective and the
//    map centre, so hulls route around rivers, rock, ruins and buildings instead of bumping into them.
//  * Three main battle tanks (12 points): the heaviest armour and longest gun; scout/drone code is kept
//    for other drafts.
//  * MBTs halt to fire (0 dispersion when steady), keep their front armour towards the threat and
//    refuse shots whose line passes through a friendly hull (Season 3 friendly fire).
//  * Focus fire on the most damaged / most valuable visible target; memory of last seen contacts.
//  * Objective play: take the best open point by weight/distance, centre only after it opens.

const FP = 65536, FULL = 4096;
let R, M, side, W, H, pass, fields = [], centre, spawn, enemySpawn, mem = new Map(), DRAFT = ["mbt", "mbt", "mbt"];

const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const ang = (ax, ay, bx, by) => Math.round(Math.atan2(by - ay, bx - ax) / (2 * Math.PI) * FULL) & (FULL - 1);
const adiff = (a, b) => { let d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; };
const tileOf = (x, y) => [Math.floor(x / FP), Math.floor(y / FP)];
const inb = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < H;

function bfs(tx0, ty0) {
  const f = new Int32Array(W * H).fill(-1);
  const q = new Int32Array(W * H); let qh = 0, qt = 0;
  // seed: nearest passable tile to target
  let s = ty0 * W + tx0;
  if (!pass[s]) {
    let best = -1, bd = 1e9;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) {
      const x = tx0 + dx, y = ty0 + dy; if (!inb(x, y)) continue;
      const i = y * W + x; if (pass[i] && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; }
    }
    if (best < 0) return null; s = best;
  }
  f[s] = 0; q[qt++] = s;
  while (qh < qt) {
    const i = q[qh++], x = i % W, y = (i / W) | 0, d = f[i] + 1;
    if (x > 0 && pass[i - 1] && f[i - 1] < 0) { f[i - 1] = d; q[qt++] = i - 1; }
    if (x < W - 1 && pass[i + 1] && f[i + 1] < 0) { f[i + 1] = d; q[qt++] = i + 1; }
    if (y > 0 && pass[i - W] && f[i - W] < 0) { f[i - W] = d; q[qt++] = i - W; }
    if (y < H - 1 && pass[i + W] && f[i + W] < 0) { f[i + W] = d; q[qt++] = i + W; }
  }
  return f;
}

// next waypoint along a flow field: look a few tiles ahead along descending distance (4-connected)
function waypoint(f, x, y) {
  let [tx, ty] = tileOf(x, y);
  if (!inb(tx, ty)) return null;
  let i = ty * W + tx;
  if (f[i] < 0) { // off-field (in a wall): pick neighbour with a value
    let best = -1, bv = 1e9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = tx + dx, ny = ty + dy; if (!inb(nx, ny)) continue;
      const j = ny * W + nx; if (f[j] >= 0 && f[j] < bv) { bv = f[j]; best = j; }
    }
    if (best < 0) return null; i = best;
  }
  for (let step = 0; step < 3; step++) {
    const cx = i % W, cy = (i / W) | 0; let ni = i, nv = f[i];
    const cand = [cx > 0 ? i - 1 : -1, cx < W - 1 ? i + 1 : -1, cy > 0 ? i - W : -1, cy < H - 1 ? i + W : -1];
    for (const j of cand) if (j >= 0 && f[j] >= 0 && f[j] < nv) { nv = f[j]; ni = j; }
    if (ni === i) break; i = ni;
  }
  return [(i % W) * FP + FP / 2, ((i / W) | 0) * FP + FP / 2, f[i]];
}

function fieldDist(f, x, y) { const [tx, ty] = tileOf(x, y); if (!inb(tx, ty)) return 1e9; const v = f[ty * W + tx]; return v < 0 ? 1e9 : v; }

function drive(u, spec, gx, gy, order, slow) {
  const want = ang(u.x, u.y, gx, gy);
  const d = adiff(u.heading, want);
  order.steer = Math.max(-FP, Math.min(FP, Math.round(d / spec.turnRate * FP)));
  const sharp = Math.abs(d) > 700;
  order.throttle = sharp ? Math.round(FP * 0.15) : Math.round(FP * (slow || 1));
  if (u.blocked) { order.throttle = -FP; order.steer = (u.id & 1) ? FP : -FP; }
}

function lineHitsFriend(u, tx, ty, units) {
  const L = dist(u.x, u.y, tx, ty); if (L < 1) return false;
  const dx = (tx - u.x) / L, dy = (ty - u.y) / L;
  for (const v of units) {
    if (!v.alive || v.id === u.id || v.kind === "drone") continue;
    const px = v.x - u.x, py = v.y - u.y, t = px * dx + py * dy;
    if (t <= 0 || t >= L) continue;
    const perp = Math.abs(px * dy - py * dx);
    if (perp < FP * 1.4) return true;
  }
  return false;
}

globalThis.controller = {
  draft(h) {
    const d = h.draft; if (!d) return undefined;
    const pick = DRAFT || ["mbt", "mbt", "scout", "scout"];
    const cost = pick.reduce((c, k) => c + (d.costs[k] ?? 99), 0);
    return cost <= d.budget && pick.every(k => d.roster.includes(k)) ? pick : undefined;
  },
  hello(h) {
    R = h.rules; M = h.map; side = h.side; W = M.width; H = M.height;
    pass = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) pass[i] = (R.terrainSpeed[M.terrain[i]] ?? 0) > 0 ? 1 : 0;
    fields = (h.objectives || []).map(o => bfs(Math.floor(o.x / FP), Math.floor(o.y / FP)));
    centre = [Math.floor(W / 2) * FP + FP / 2, Math.floor(H / 2) * FP + FP / 2];
    fields.centre = bfs(W >> 1, H >> 1);
    const sp = M.spawns[side], es = M.spawns[1 - side];
    spawn = [sp[0] * FP + FP / 2, sp[1] * FP + FP / 2];
    enemySpawn = [es[0] * FP + FP / 2, es[1] * FP + FP / 2];
    fields.home = bfs(sp[0], sp[1]);
    mem = new Map();
  },
  tick(o) {
    const out = [];
    const alive = o.units.filter(u => u.alive);
    // contact memory (for 60 ticks)
    for (const c of o.contacts) mem.set(c.id, { ...c, t: o.tick });
    for (const [id, c] of mem) if (o.tick - c.t > 60) mem.delete(id);
    const seen = o.contacts;
    const known = [...mem.values()];

    // objective choice (shared): best weight / path length, not held by us; centre only once open
    const opensAt = R.centreOpensAt ?? 0;
    let gi = -1, gs = -1;
    const objs = o.objectives || [];
    const anchor = alive.find(u => u.kind === "mbt") || alive[0];
    objs.forEach((ob, i) => {
      if (!fields[i] || !anchor) return;
      const isCentre = Math.abs(ob.x - centre[0]) < 4 * FP && Math.abs(ob.y - centre[1]) < 4 * FP;
      let wgt = ob.weight;
      if (isCentre && o.tick < opensAt - 200) wgt *= 0.3;
      const held = ob.owner === side && ob.state === "held";
      const dd = fieldDist(fields[i], anchor.x, anchor.y);
      let s = wgt / (8 + dd);
      if (held) s *= 0.35;
      if (s > gs) { gs = s; gi = i; }
    });
    const goalField = gi >= 0 ? fields[gi] : fields.centre;
    const goalObj = gi >= 0 ? objs[gi] : null;

    // focus target: lowest effective hp among seen contacts, prefer dangerous kinds
    const val = k => ({ mbt: 1.0, missile: 1.2, artillery: 1.3, apc: 0.9, scout: 0.7, engineer: 0.8, drone: 0.6 }[k] || 1);
    const mbts = alive.filter(u => u.kind === "mbt");
    const leadX = mbts.length ? mbts.reduce((a, u) => a + u.x, 0) / mbts.length : (anchor ? anchor.x : 0);
    const leadY = mbts.length ? mbts.reduce((a, u) => a + u.y, 0) / mbts.length : (anchor ? anchor.y : 0);

    for (const u of alive) {
      const spec = R.units[u.kind];
      const order = { id: u.id };
      const gun = spec.gun;
      // choose target
      let tgt = null, ts = -1e18, td = 0;
      for (const c of seen) {
        if (c.kind === "drone" && !gun.antiAir) continue;
        const d = dist(u.x, u.y, c.x, c.y);
        const rng = gun.mode === "none" ? (spec.secondary ? spec.secondary.maxRange : 0) : gun.maxRange;
        const inR = d <= rng * 0.98;
        const s = (inR ? 1e6 : 0) + val(c.kind) * 1000 * (1.2 - c.hpFrac / FP) - d / FP;
        if (s > ts) { ts = s; tgt = c; td = d; }
      }
      // nearest threat (for armour facing)
      let near = null, nd = 1e18;
      for (const c of known) { const d = dist(u.x, u.y, c.x, c.y); if (d < nd) { nd = d; near = c; } }

      let goal = null, slow = 1, hold = false;
      if (o.canMove) {
        if (u.kind === "scout") {
          // scouts: run ahead to the objective, but keep out of enemy MBT range if spotted
          const wp = waypoint(goalField, u.x, u.y);
          goal = wp;
          if (near && near.kind === "mbt" && nd < 16 * FP) {
            // back off along the home field
            const hp = waypoint(fields.home, u.x, u.y); if (hp) goal = hp;
          }
          if (goalObj && dist(u.x, u.y, goalObj.x, goalObj.y) < goalObj.radius * 0.6) goal = null;
        } else if (u.kind === "drone") {
          // drone: hover between our MBTs and the nearest enemy / objective
          let tx = goalObj ? goalObj.x : centre[0], ty = goalObj ? goalObj.y : centre[1];
          if (near) { tx = (leadX + near.x) / 2; ty = (leadY + near.y) / 2; }
          goal = [tx, ty];
          if (dist(u.x, u.y, tx, ty) < 3 * FP) goal = null;
        } else {
          // gun hull: if a target is in range, halt and fight, else advance along the field
          const engaged = tgt && td <= gun.maxRange * 0.95;
          if (engaged) { hold = true; }
          else {
            const wp = waypoint(goalField, u.x, u.y);
            goal = wp;
            if (goalObj && dist(u.x, u.y, goalObj.x, goalObj.y) < goalObj.radius * 0.5) goal = null;
            // cohesion: wait for the other gun if far ahead
            if (mbts.length > 1 && dist(u.x, u.y, leadX, leadY) > 6 * FP) {
              const myD = fieldDist(goalField, u.x, u.y), lead = fieldDist(goalField, leadX, leadY);
              if (myD < lead - 4) slow = 0.35;
            }
          }
        }
        if (goal) drive(u, spec, goal[0], goal[1], order, slow);
        else if (hold && near && u.kind === "mbt") {
          // face the threat with the hull (front armour), small steer only; throttle 0
          const d = adiff(u.heading, ang(u.x, u.y, near.x, near.y));
          if (Math.abs(d) > 300 && u.speed === 0) order.steer = Math.max(-FP, Math.min(FP, Math.round(d / spec.turnRate * FP)));
          order.throttle = 0;
        } else order.throttle = 0;
      }

      // weapons
      if (tgt) {
        if (gun.mode === "direct") {
          // lead the target a little
          const tt = td / gun.shellSpeed;
          const hr = (tgt.heading / FULL) * 2 * Math.PI;
          const ax = Math.round(tgt.x + Math.cos(hr) * tgt.speed * tt), ay = Math.round(tgt.y + Math.sin(hr) * tgt.speed * tt);
          order.aimAt = [ax, ay];
          const aimed = Math.abs(adiff(u.turret, ang(u.x, u.y, ax, ay))) <= Math.max(1, Math.floor(gun.aimTolerance));
          const ammoOk = u.ammo !== 0;
          if (u.reload === 0 && ammoOk && aimed && td <= gun.maxRange && !lineHitsFriend(u, ax, ay, alive)) {
            // MBTs: only fire when (nearly) stopped for accuracy, unless target is close
            if (u.kind !== "mbt" || Math.abs(u.speed) < 400 || td < 10 * FP) order.fire = [ax, ay];
          }
        } else if (gun.mode === "indirect") {
          if (u.reload === 0 && u.ammo !== 0 && td >= gun.minRange && td <= gun.maxRange) order.fire = [tgt.x, tgt.y];
        } else if (gun.mode === "none" && spec.secondary) {
          if (u.reload2 === 0 && td <= spec.secondary.maxRange) order.fire = true;
        }
      } else if (near && gun.mode === "direct") {
        order.aimAt = [near.x, near.y];
      } else if (gun.mode === "direct" && u.kind === "mbt") {
        const g = goalObj ? [goalObj.x, goalObj.y] : enemySpawn;
        order.aimAt = [g[0], g[1]];
      }
      out.push(order);
    }
    return { units: out };
  },
};
