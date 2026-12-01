import { TOWERS } from '../data/towers.js';

/**
 * Simple auto-player used for the menu backdrop and for headless balance testing
 * (tools/simulate.mjs). Builds towers on the tiles that cover the most path, upgrades,
 * picks branches, calls waves early when comfortable and casts spells at clusters.
 *
 *   const bot = new AutoPlayer(game, { skill: 0..1, mix: ['ballista', 'cannon', ...] });
 *   each sim step: bot.update(dt)
 */
export class AutoPlayer {
  constructor(game, opts = {}) {
    this.game = game;
    this.skill = opts.skill ?? 0.8;
    this.thinkEvery = opts.thinkEvery ?? 0.75;
    this.timer = 0;
    this.callEarly = opts.callEarly ?? true;
    const avail = game.availableTowers.filter((t) => TOWERS[t].behavior !== 'economy' && TOWERS[t].behavior !== 'support');
    this.mix = (opts.mix || ['ballista', 'cannon', 'frost', 'tesla', 'mortar', 'prism', 'flame', 'venom', 'missile', 'railgun', 'vortex']).filter((t) =>
      avail.includes(t),
    );
    if (!this.mix.length) this.mix = avail.slice();
    this.mixIndex = 0;
    this.samples = [];
    for (const p of game.paths) for (let d = 0; d < p.length; d += 0.5) this.samples.push(p.pointAt(d));
    for (const p of game.flyPaths) for (let d = 0; d < p.length; d += 1) this.samples.push({ ...p.pointAt(d), air: true });
    this.coverCache = new Map();
  }

  coverage(tx, tz, range, air) {
    const key = `${tx},${tz},${range.toFixed(1)},${air ? 1 : 0}`;
    let c = this.coverCache.get(key);
    if (c != null) return c;
    c = 0;
    const x = tx + 0.5;
    const z = tz + 0.5;
    const r2 = range * range;
    for (const s of this.samples) {
      if (s.air && !air) continue;
      if ((s.x - x) ** 2 + (s.z - z) ** 2 <= r2) c += s.air ? 0.5 : 1;
    }
    this.coverCache.set(key, c);
    return c;
  }

  bestSpot(type) {
    const g = this.game;
    const def = TOWERS[type];
    const st = def.tiers[0].stats;
    const range = st.range || 2;
    let best = null;
    let bestS = 0;
    for (let z = 0; z < g.grid.h; z++)
      for (let x = 0; x < g.grid.w; x++) {
        if (!g.grid.isBuildable(x, z)) continue;
        let s = this.coverage(x, z, range, def.targets?.air);
        if (st.minRange) s -= this.coverage(x, z, st.minRange, false);
        if (g.grid.get(x, z) === 5) s *= 1.2;
        s *= 0.9 + g.rng.next() * 0.2 * (1 - this.skill);
        if (s > bestS) {
          bestS = s;
          best = [x, z];
        }
      }
    return best;
  }

  update(dt) {
    const g = this.game;
    if (g.state === 'won' || g.state === 'lost') return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = this.thinkEvery;
    if (g.state === 'ready') g.callNextWave();

    // spells: cast at the densest cluster
    for (let i = 0; i < g.spellbook.slots.length; i++) {
      if (!g.spellbook.ready(i)) continue;
      const target = this.cluster(2);
      if (target && target.count >= 4) g.castSpell(i, target.x, target.z);
    }
    if (g.hero && g.hero.abilityReady) {
      const target = this.cluster(g.hero.def.ability?.radius || 1.5);
      if (target && target.count >= 3) g.heroAbility(target.x, target.z);
    }

    // detection: invisible enemies on the field and no beacon yet -> build an Arcane Beacon first
    if (this.wantsDetection()) {
      const spot = this.bestSpot('beacon');
      if (spot) {
        if (g.gold >= g.towerCost('beacon')) g.build('beacon', spot[0], spot[1]);
        return; // save up for it
      }
    }

    // build / upgrade
    const type = this.mix[this.mixIndex % this.mix.length];
    const cost = g.towerCost(type);
    const upg = this.cheapestUpgrade();
    const wantBuild = g.towers.length < 4 || !upg || cost <= upg.cost * 1.3;
    if (wantBuild && g.gold >= cost) {
      const spot = this.bestSpot(type);
      if (spot && g.build(type, spot[0], spot[1])) this.mixIndex++;
      else this.mixIndex++;
    } else if (upg && g.gold >= upg.cost) {
      g.upgrade(upg.tower, upg.branch);
    }

    if (this.callEarly && g.waves.countdown != null && g.waves.countdown > 3) {
      const threat = g.enemies.length;
      if (threat < 4 + g.towers.length * 0.5 && g.towers.length >= 3) g.callNextWave();
    }
  }

  /** stealthy enemies present, beacons available and fewer beacons than lanes (max 2)? */
  wantsDetection() {
    const g = this.game;
    if (!g.availableTowers.includes('beacon')) return false;
    let beacons = 0;
    for (const t of g.towers) if (t.type === 'beacon') beacons++;
    if (beacons >= Math.min(2, g.paths.length)) return false;
    for (const e of g.enemies) if (e.alive && e.stealth) return true;
    return false;
  }

  cheapestUpgrade() {
    let best = null;
    for (const t of this.game.towers) {
      if (!t.canUpgrade()) continue;
      const branch = t.needsBranch ? (this.game.rng.next() < 0.5 ? 'a' : 'b') : null;
      const cost = t.upgradeCost(branch);
      if (cost != null && (!best || cost < best.cost)) best = { tower: t, cost, branch };
    }
    return best;
  }

  cluster(radius) {
    let best = null;
    for (const e of this.game.enemies) {
      if (!e.alive) continue;
      let n = 0;
      for (const o of this.game.enemies) if (o.alive && (o.x - e.x) ** 2 + (o.z - e.z) ** 2 < radius * radius) n += o.boss ? 5 : 1;
      if (!best || n > best.count) best = { x: e.x, z: e.z, count: n };
    }
    return best;
  }
}
