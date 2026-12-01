import { DEFAULT_WAVE_DELAY, EARLY_CALL_GOLD_PER_SEC } from './constants.js';
import { generateWave } from './waveGen.js';

/**
 * Wave definitions (level.waves[i]) may be written as:
 *   - an array of groups:          ['12 scuttler /0.8', '4 brute /2 +6 @1']
 *   - an object:                   { g: [...groups], bonus: 40, name: 'Boss', message: '...', hpMul: 1.2 }
 * A group is either an object { enemy, count, interval, delay, lane, hpMul } or a DSL string:
 *   "<count> <enemyId> [/interval] [+delay] [@lane | @*] [*hpMul]"
 *     /0.8   seconds between spawns (default 1.0)
 *     +6     seconds after wave start before the first spawn (default 0)
 *     @1     lane (index into level.paths); '@*' alternates lanes for each spawn (default 0)
 *     *1.3   hp multiplier for this group
 */
export function parseGroup(g) {
  if (typeof g !== 'string') {
    return {
      enemy: g.enemy,
      count: g.count ?? 1,
      interval: g.interval ?? 1,
      delay: g.delay ?? 0,
      lane: g.lane ?? 0,
      hpMul: g.hpMul ?? 1,
    };
  }
  const tok = g.trim().split(/\s+/);
  const out = { enemy: null, count: 1, interval: 1, delay: 0, lane: 0, hpMul: 1 };
  let i = 0;
  if (/^\d+$/.test(tok[0])) out.count = parseInt(tok[i++], 10);
  out.enemy = tok[i++];
  for (; i < tok.length; i++) {
    const t = tok[i];
    const c = t[0];
    const v = t.slice(1);
    if (c === '/') out.interval = parseFloat(v);
    else if (c === '+') out.delay = parseFloat(v);
    else if (c === '@') out.lane = v === '*' ? '*' : parseInt(v, 10);
    else if (c === '*') out.hpMul = parseFloat(v);
    else if (c === 'x' && /^\d/.test(v)) out.count = parseInt(v, 10);
  }
  return out;
}

export function normalizeWave(w) {
  if (Array.isArray(w)) return { groups: w.map(parseGroup), bonus: 0, hpMul: 1 };
  return {
    groups: (w.g || w.groups || []).map(parseGroup),
    bonus: w.bonus ?? 0,
    name: w.name,
    message: w.message,
    hpMul: w.hpMul ?? 1,
    boss: w.boss ?? (w.g || w.groups || []).some((g) => /boss/.test(typeof g === 'string' ? g : g.enemy)),
  };
}

/** aggregate a wave into [{enemy, count}] for previews */
export function summarizeWave(wave) {
  const map = new Map();
  for (const g of wave.groups) map.set(g.enemy, (map.get(g.enemy) || 0) + g.count);
  return [...map.entries()].map(([enemy, count]) => ({ enemy, count }));
}

export class WaveManager {
  constructor(game, level) {
    this.game = game;
    this.level = level;
    this.endless = !!level.endless;
    this.defs = (level.waves || []).map(normalizeWave);
    this.cache = [];
    this.total = this.endless ? Infinity : this.defs.length;
    this.index = -1;
    this.spawners = [];
    this.countdown = null;
    this.waveDelay = level.waveDelay ?? DEFAULT_WAVE_DELAY;
    /** remaining enemies (spawned or pending) per wave index */
    this.remaining = new Map();
  }

  get(i) {
    if (!this.endless) return this.defs[i];
    if (!this.cache[i]) this.cache[i] = normalizeWave(generateWave(i, this.level, this.game));
    return this.cache[i];
  }

  /** 1-based number of the most recently started wave (0 before the first) */
  get number() {
    return this.index + 1;
  }

  get hasNext() {
    return this.index + 1 < this.total;
  }

  get next() {
    return this.hasNext ? this.get(this.index + 1) : null;
  }

  isSpawning(i = this.index) {
    return this.spawners.some((s) => s.wave === i);
  }

  /** true when every wave has been started and fully spawned */
  get allSpawned() {
    return !this.hasNext && this.spawners.length === 0;
  }

  earlyBonus() {
    if (this.countdown == null || this.countdown <= 0) return 0;
    return Math.round(this.countdown * EARLY_CALL_GOLD_PER_SEC * (this.game.mods.earlyCall ?? 1));
  }

  startNext(early = false) {
    if (!this.hasNext) return false;
    const g = this.game;
    const bonus = early ? this.earlyBonus() : 0;
    this.index++;
    this.countdown = null;
    const i = this.index;
    const wave = this.get(i);
    let pending = 0;
    for (const group of wave.groups) {
      this.spawners.push({ wave: i, group, t: 0, spawned: 0, laneCursor: 0, hpMul: wave.hpMul });
      pending += group.count;
    }
    this.remaining.set(i, pending);
    if (bonus > 0) g.addGold(bonus, 'early');
    g.onWaveStart(i, wave, { early, bonus });
    return true;
  }

  update(dt) {
    const g = this.game;
    for (let s = 0; s < this.spawners.length; s++) {
      const sp = this.spawners[s];
      sp.t += dt;
      const { group } = sp;
      while (sp.spawned < group.count && sp.t >= group.delay + sp.spawned * group.interval) {
        let lane = group.lane;
        if (lane === '*') lane = sp.laneCursor++ % g.paths.length;
        lane = Math.min(lane, g.paths.length - 1);
        g.spawnEnemy(group.enemy, { lane, wave: sp.wave, hpMul: group.hpMul * sp.hpMul, fromWave: true });
        sp.spawned++;
      }
      if (sp.spawned >= group.count) {
        this.spawners.splice(s, 1);
        s--;
      }
    }

    if (this.index >= 0 && this.hasNext && this.countdown == null && !this.isSpawning(this.index)) {
      this.countdown = this.waveDelay;
    }
    if (this.countdown != null) {
      this.countdown -= dt;
      if (this.countdown <= 0) this.startNext(false);
    }
  }

  /** bookkeeping: an enemy belonging to wave i appeared (summons/splits) */
  addToWave(i) {
    if (i < 0) return;
    this.remaining.set(i, (this.remaining.get(i) || 0) + 1);
  }

  /** bookkeeping: an enemy belonging to wave i is gone (killed or leaked) */
  removeFromWave(i) {
    if (i < 0 || !this.remaining.has(i)) return;
    const left = this.remaining.get(i) - 1;
    this.remaining.set(i, left);
    if (left <= 0) {
      this.remaining.delete(i);
      this.game.onWaveCleared(i, this.get(i));
    }
  }
}
