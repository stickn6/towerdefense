import { TOWERS } from '../data/towers.js';

/**
 * Simple auto-player used for the menu backdrop and for headless balance testing
 * (tools/simulate.mjs). Builds towers on the tiles that cover the most path, upgrades,
 * picks branches, calls waves early when comfortable, casts spells at clusters (utility spells
 * when they help), parks the hero where it covers the most road and respects tower limits.
 * It never sells and never re-targets towers, so it is a decent but not optimal player.
 *
 *   const bot = new AutoPlayer(game, { skill: 0..1, mix: ['ballista', 'cannon', ...] });
 *   each sim step: bot.update(dt)
 */
export class AutoPlayer {
  constructor(game, opts = {}) {
    this.game = game;
    this.skill = opts.skill ?? 0.8;
    // lower skill = slower reactions and sloppier tower placement
    this.thinkEvery = opts.thinkEvery ?? 0.75 * (1 + (1 - this.skill) * 1.5);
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
        s *= 1 - g.rng.next() * 0.6 * (1 - this.skill);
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

    this.castSpells();
    if (g.hero) this.manageHero();

    // detection: invisible enemies on the field and no beacon yet -> build an Arcane Beacon first
    // (wantsDetection() is false when a beacon cannot be built for any reason but gold)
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
    const atCap = g.towers.length >= g.mods.maxTowers;
    const wantBuild = !atCap && (g.towers.length < 4 || !upg || cost <= upg.cost * 1.3);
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

  /**
   * Spells, cast the way a decent player would: damage / control spells at the densest pack,
   * global spells (Time Warp, Overcharge) when the field is crowded or a boss is out, Gold Rush
   * whenever it is up during a fight, Healing Light only once some lives are lost.
   */
  castSpells() {
    const g = this.game;
    let target;
    for (let i = 0; i < g.spellbook.slots.length; i++) {
      if (!g.spellbook.ready(i)) continue;
      const def = g.spellbook.slots[i].def;
      if (def.id === 'healingLight') {
        if (g.maxLives - g.lives >= 3 || (g.lives < g.maxLives && this.nearCore(3) >= 3)) g.castSpell(i, 0, 0);
        continue;
      }
      if (def.id === 'goldRush') {
        if (g.enemies.length >= 4) g.castSpell(i, 0, 0);
        continue;
      }
      target = target || this.cluster(2);
      if (!target) continue;
      if (def.targeting === 'none') {
        if (target.count >= 10 || (target.boss && target.count >= 5)) g.castSpell(i, target.x, target.z);
      } else if (target.count >= 4) {
        if (g.castSpell(i, target.x, target.z)) target = null;
      }
    }
  }

  /**
   * Hero: stationed at the spot where its attack covers the most road (where several roads meet
   * or a road doubles back), sent back there when idle, ability fired at the densest pack.
   */
  manageHero() {
    const g = this.game;
    const h = g.hero;
    if (!this.heroHome) this.heroHome = this.heroSpot() || { x: h.x, z: h.z };
    const home = this.heroHome;
    if (!h.moving && !h.target && (h.x - home.x) ** 2 + (h.z - home.z) ** 2 > 0.5) g.moveHero(home.x, home.z);
    if (!h.abilityReady) return;
    const ab = h.def.ability;
    if (ab?.targeting === 'self') {
      const n = this.countNear(h.x, h.z, ab.radius || 1.5);
      if (n >= 3) g.heroAbility(h.x, h.z);
      return;
    }
    const target = this.cluster(ab?.radius || 1.5);
    if (target && target.count >= 3) g.heroAbility(target.x, target.z);
  }

  heroSpot() {
    const g = this.game;
    const h = g.hero;
    const range = Math.max(0.9, (h.stats.range || 2) * 0.9);
    const air = h.def.air !== false;
    let best = null;
    let bestS = 0;
    for (let z = 0; z < g.grid.h; z++)
      for (let x = 0; x < g.grid.w; x++) {
        const t = g.grid.get(x, z);
        if (t !== 1 && t !== 2 && t !== 5) continue; // grass, road or node
        const s = this.coverage(x, z, range, air) * (t === 2 ? 0.98 : 1);
        if (s > bestS) {
          bestS = s;
          best = { x: x + 0.5, z: z + 0.5 };
        }
      }
    return best;
  }

  countNear(x, z, r) {
    let n = 0;
    for (const e of this.game.enemies) if (e.alive && (e.x - x) ** 2 + (e.z - z) ** 2 < r * r) n += e.boss ? 5 : 1;
    return n;
  }

  /** enemies within r of any road end (the Core) */
  nearCore(r) {
    let n = 0;
    for (const p of this.game.paths) n += this.countNear(p.end.x, p.end.z, r);
    return n;
  }

  /**
   * stealthy enemies present, a beacon can be built (available, under the tower cap and the
   * beacon's own limit) and fewer beacons than lanes (max 2)? Gold is the only thing it may wait for.
   */
  wantsDetection() {
    const g = this.game;
    if (!g.availableTowers.includes('beacon')) return false;
    if (g.towers.length >= g.mods.maxTowers) return false;
    let beacons = 0;
    for (const t of g.towers) if (t.type === 'beacon') beacons++;
    const limit = TOWERS.beacon?.limit;
    if (limit && beacons >= limit) return false;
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
      if (!best || n > best.count) best = { x: e.x, z: e.z, count: n, boss: !!e.boss };
    }
    return best;
  }
}
