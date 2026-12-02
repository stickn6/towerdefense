import { EventBus } from '../core/EventBus.js';
import { RNG, hashString } from '../core/rng.js';
import { clamp, uid } from '../core/util.js';
import { FLY_HEIGHT } from './constants.js';
import { buildGrid } from './Grid.js';
import { Path } from './Path.js';
import { Enemy } from './Enemy.js';
import { Tower, modFor, resetBuffs } from './Tower.js';
import { Projectile } from './Projectile.js';
import { Hero } from './Hero.js';
import { SpellBook } from './SpellBook.js';
import { WaveManager } from './waves.js';
import { computeMaxLives, defaultMods } from './mods.js';
import { EnemyAbilities, HeroDefs, ProjectileTypes, StatusTypes, WorldEvents, warnOnce } from './registry.js';
import { getBehavior } from './towerHelpers.js';
import { TOWERS } from '../data/towers.js';
import { ENEMIES } from '../data/enemies.js';
import './statuses.js';

/**
 * The simulation. Pure logic: no DOM, no three.js. Renderers/UI observe it via `game.bus` events
 * and by reading its public state (enemies, towers, projectiles, zones, hero, gold, lives, waves...).
 *
 * new Game({ level, mods?, heroId?, spells?: string[], seed?, mode?: 'campaign'|'endless'|'daily'|'challenge' })
 */
export class Game {
  constructor(opts) {
    const { level } = opts;
    this.opts = opts;
    this.level = level;
    this.mode = opts.mode || (level.endless ? 'endless' : 'campaign');
    this.bus = new EventBus();
    this.seed = opts.seed ?? hashString(level.id);
    this.rng = new RNG(this.seed);
    this.mods = opts.mods || defaultMods();
    this.time = 0;
    this.tick = 0;

    this.grid = buildGrid(level, new RNG(hashString(level.id + ':grid')));
    this.paths = level.paths.map((wp) => new Path(wp));
    this.flyPaths = (level.flyPaths || level.paths).map((wp, i) =>
      level.flyPaths ? new Path(wp, { round: 1.2, samples: 10 }) : new Path([wp[0], wp[wp.length - 1]], { round: 0 }),
    );

    this.enemies = [];
    this._statusScratch = []; // reused by _updateEnemies
    this.towers = [];
    this.projectiles = [];
    this.zones = [];
    this.hero = null;

    this.maxLives = computeMaxLives(level, this.mods);
    this.lives = this.maxLives;
    this.gold = Math.round((level.startGold ?? 250) * this.mods.startGoldMul + this.mods.startGold);
    /** world-effect multiplier applied to all tower & hero ranges (sandstorm, darkness ...) */
    this.rangeMul = 1;
    /** timed global tower buffs: [{ damage, range, rate, crit, until, filter?(tower) }] (see addGlobalBuff) */
    this.globalBuffs = [];
    this.state = 'ready'; // ready -> playing -> won | lost
    this.result = null;

    this.availableTowers = (level.towers || Object.keys(TOWERS)).filter(
      (id) => TOWERS[id] && !this.mods.bannedTowers.includes(id),
    );

    this.stats = {
      kills: 0,
      leaked: 0,
      bossKills: 0,
      goldEarned: 0,
      goldSpent: 0,
      towersBuilt: 0,
      towersSold: 0,
      upgrades: 0,
      spellsCast: 0,
      damageDealt: 0,
      earlyCalls: 0,
      maxCombo: 0,
      killsByType: {},
      killsByTower: {},
    };

    this.waves = new WaveManager(this, level);
    this.spellbook = new SpellBook(this, opts.spells || []);

    if (opts.heroId && HeroDefs[opts.heroId]) {
      const [hx, hz] = level.heroStart || this._defaultHeroStart();
      this.hero = new Hero(this, HeroDefs[opts.heroId], hx + 0.5, hz + 0.5);
    }

    this.worldEvents = (level.events || []).map((ev) => {
      const e = typeof ev === 'string' ? { id: ev } : { ...ev };
      if (!WorldEvents[e.id]) warnOnce('we:' + e.id, `[Game] unknown world event "${e.id}"`);
      return e;
    });
    for (const ev of this.worldEvents) WorldEvents[ev.id]?.init?.(this, ev);
  }

  // ------------------------------------------------------------------ events
  on(type, fn) {
    return this.bus.on(type, fn);
  }

  emit(type, payload) {
    this.bus.emit(type, payload);
  }

  /** emit a purely visual effect event (see ARCHITECTURE.md "FX events") */
  fx(kind, data) {
    data.kind = kind;
    this.bus.emit('fx', data);
  }

  // ------------------------------------------------------------------ main loop
  update(dt) {
    if (this.state === 'won' || this.state === 'lost') return;
    this.time += dt;
    this.tick++;

    if (this.state === 'playing') this.waves.update(dt);
    for (const ev of this.worldEvents) WorldEvents[ev.id]?.update?.(this, dt, ev);

    this._updateEnemies(dt);
    this._updateTowers(dt);
    if (this.hero) this.hero.update(dt);
    this._updateProjectiles(dt);
    this._updateZones(dt);
    if (this.state === 'playing') this.spellbook.update(dt); // spells wait for the battle, like waves & events
    this._cleanup();

    if (this.state === 'playing') {
      if (this.lives <= 0) this._finish(false);
      else if (this.waves.allSpawned && this.enemies.length === 0 && !this.waves.endless) this._finish(true);
    }
  }

  _updateEnemies(dt) {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      e.age += dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      e.speedMul = 1;
      e.dmgTakenMul = 1;
      e.armorMod = 0;
      e.stunned = false;
      e.brittle = false;

      const sl = e.statusList;
      const n = sl.length;
      if (n) {
        // iterate a snapshot, like for-in over the bag did (statuses added this tick wait for the next one,
        // removed ones are skipped), in one reused scratch array that never shrinks: no per-tick allocation
        const snap = this._statusScratch;
        for (let k = 0; k < n; k++) snap[k] = sl[k];
        for (let k = 0; k < n; k++) {
          const st = snap[k];
          snap[k] = null;
          if (!e.alive || e.statuses[st.id] !== st) continue;
          const T = StatusTypes[st.id];
          T?.update?.(e, st, dt, this);
          if (!e.alive) continue;
          st.time -= dt;
          if (st.time <= 0) {
            T?.end?.(e, st, this);
            this._dropStatus(e, st);
          }
        }
      }
      if (!e.alive) continue;

      for (const ab of e.abilities) {
        const A = EnemyAbilities[ab.id];
        if (!A) continue;
        if (!ab._init) {
          ab._init = true;
          A.init?.(e, ab, this);
        }
        A.update?.(e, dt, this, ab);
        if (!e.alive) break;
      }
      if (!e.alive) continue;

      const sp = e.speed;
      if (sp > 0) e.dist += sp * dt;
      if (e.dist >= e.path.length) {
        this._leak(e);
        continue;
      }
      e.updatePosition();
    }
  }

  _updateTowers(dt) {
    const towers = this.towers;
    for (const t of towers) resetBuffs(t.buffs);
    if (this.globalBuffs.length) {
      this.globalBuffs = this.globalBuffs.filter((b) => b.until > this.time);
      for (const b of this.globalBuffs)
        for (const t of towers) {
          if (b.filter && !b.filter(t)) continue;
          if (b.damage) t.buffs.damage *= b.damage;
          if (b.range) t.buffs.range *= b.range;
          if (b.rate) t.buffs.rate *= b.rate;
          if (b.crit) t.buffs.crit += b.crit;
        }
    }
    for (const t of towers) {
      const B = getBehavior(t.def.behavior);
      if (B.support && B.applyBuffs && !t.disabled) B.applyBuffs(t, this);
    }
    for (const t of towers) {
      t.recompute();
      if (t.disabled) continue;
      const B = getBehavior(t.def.behavior);
      B.update?.(t, dt, this);
    }
  }

  _updateProjectiles(dt) {
    for (const p of this.projectiles) {
      if (!p.alive) continue;
      const P = ProjectileTypes[p.type] || ProjectileTypes.bullet;
      p.age += dt;
      if (p.age > p.ttl) {
        p.alive = false;
        continue;
      }
      P.update(p, dt, this);
    }
  }

  _updateZones(dt) {
    for (const z of this.zones) {
      if (!z.alive) continue;
      z.age += dt;
      z.tickTimer += dt;
      if (z.update) z.update(z, dt, this);
      while (z.alive && z.tickTimer >= z.interval) {
        z.tickTimer -= z.interval;
        const inside = this.enemiesInRadius(z.x, z.z, z.radius, { air: z.air, ground: z.ground, includeHidden: true });
        z.onTick?.(z, inside, this);
        if (z.onEnemy) for (const e of inside) z.onEnemy(e, z, this);
      }
      if (z.age >= z.duration) {
        z.alive = false;
        z.onEnd?.(z, this);
      }
    }
  }

  _cleanup() {
    if (this.tick % 2 !== 0) return;
    compact(this.enemies);
    compact(this.projectiles);
    compact(this.zones);
  }

  // ------------------------------------------------------------------ waves
  /** start the first wave or call the next wave early */
  callNextWave() {
    if (this.state === 'won' || this.state === 'lost') return false;
    if (this.state === 'ready') {
      this.state = 'playing';
      this.emit('gameStart', { game: this });
      return this.waves.startNext(false);
    }
    if (!this.waves.hasNext) return false;
    const early = this.waves.countdown != null || this.waves.isSpawning();
    if (early) this.stats.earlyCalls++;
    return this.waves.startNext(early);
  }

  onWaveStart(i, wave, info) {
    for (const t of this.towers) getBehavior(t.def.behavior).onWaveStart?.(t, this, i);
    for (const ev of this.worldEvents) WorldEvents[ev.id]?.onWaveStart?.(this, i, ev);
    this.emit('waveStart', { index: i, wave, ...info });
  }

  onWaveCleared(i, wave) {
    let bonus = Math.round((wave?.bonus || 0) * (this.mods.waveBonus ?? 1));
    if (this.mods.interest > 0) bonus += Math.floor(this.gold * this.mods.interest);
    if (bonus > 0) this.addGold(bonus, 'wave');
    for (const t of this.towers) getBehavior(t.def.behavior).onWaveEnd?.(t, this, i);
    if (this.hero) this.hero.gainXp(8 + i);
    this.emit('waveCleared', { index: i, wave, bonus });
  }

  // ------------------------------------------------------------------ enemies
  /**
   * Spawn an enemy. opts: { lane, wave, hpMul, dist, offset, parent, flying?: force path type }
   * Summons that should count toward a wave's completion pass `wave` (fromWave omitted).
   */
  spawnEnemy(defId, opts = {}) {
    const def = ENEMIES[defId];
    if (!def) {
      warnOnce('enemy:' + defId, `[Game] unknown enemy "${defId}"`);
      if (opts.fromWave) this.waves.removeFromWave(opts.wave);
      return null;
    }
    const lane = clamp(opts.lane ?? 0, 0, this.paths.length - 1);
    const path = def.flying ? this.flyPaths[lane] : this.paths[lane];
    let dist = opts.dist ?? 0;
    if (opts.parent && opts.parent.path !== path) dist = path.closestDist(opts.parent.x, opts.parent.z);
    const e = new Enemy(this, def, path, { ...opts, lane, dist });
    if (!opts.fromWave && opts.wave != null) this.waves.addToWave(opts.wave);
    this.enemies.push(e);
    if (e.boss) this.emit('bossSpawn', { enemy: e });
    this.emit('enemySpawn', { enemy: e });
    return e;
  }

  _leak(e) {
    e.alive = false;
    e.leaked = true;
    for (const ab of e.abilities) EnemyAbilities[ab.id]?.onLeak?.(e, this, ab);
    this.lives = Math.max(0, this.lives - e.lifeCost);
    this.stats.leaked++;
    this.waves.removeFromWave(e.wave);
    this.emit('enemyLeaked', { enemy: e });
    this.emit('livesChanged', { lives: this.lives, delta: -e.lifeCost });
  }

  /**
   * Apply damage after armor/resistances/abilities. Returns damage actually dealt.
   * flags: { crit, dot, armorPierce, noAbilities, showNumber }
   */
  damageEnemy(e, amount, type, source, flags = {}) {
    if (!e.alive || e.untargetable || !(amount > 0)) return 0;
    let mul = e.dmgTakenMul;
    if (type === 'physical') {
      // armor pierce ignores existing armor but never pushes it below 0 (shred can)
      let armor = e.armor + e.armorMod;
      if (flags.armorPierce && armor > 0) armor = Math.max(0, armor - flags.armorPierce);
      armor = clamp(armor, -0.5, 0.9);
      mul *= 1 - armor;
      if (e.brittle) mul *= 1.25;
    } else if (type !== 'true') {
      mul *= 1 - clamp(e.resist[type] ?? 0, -1, 0.95);
    }
    let dmg = amount * mul;
    if (!flags.noAbilities) {
      for (const ab of e.abilities) {
        const A = EnemyAbilities[ab.id];
        if (A?.onDamage) {
          dmg = A.onDamage(e, dmg, type, source, this, ab, flags);
          if (!(dmg > 0)) return 0;
        }
      }
    }
    if (e.shield > 0) {
      const absorbed = Math.min(e.shield, dmg);
      e.shield -= absorbed;
      dmg -= absorbed;
      if (e.shield <= 0) this.emit('shieldBroken', { enemy: e });
      if (dmg <= 0) {
        e.hitFlash = 0.08;
        return absorbed;
      }
    }
    const dealt = Math.min(dmg, e.hp);
    e.hp -= dmg;
    e.lastHitTime = this.time;
    if (!flags.dot) e.hitFlash = 0.1;
    if (source) source.damageDealt = (source.damageDealt || 0) + dealt;
    this.stats.damageDealt += dealt;
    if (flags.crit || flags.showNumber) this.emit('enemyDamaged', { enemy: e, amount: dmg, type, crit: !!flags.crit, source });
    if (e.hp <= 0) this.killEnemy(e, source);
    return dealt;
  }

  healEnemy(e, amount) {
    if (!e.alive || amount <= 0) return 0;
    const before = e.hp;
    e.hp = Math.min(e.maxHp, e.hp + amount);
    return e.hp - before;
  }

  killEnemy(e, source = null) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    if (e.statusList.length) for (const st of e.statusList.slice()) if (e.statuses[st.id] === st) StatusTypes[st.id]?.onDeath?.(e, st, this);
    for (const ab of e.abilities) EnemyAbilities[ab.id]?.onDeath?.(e, this, ab, source);
    const gold = e.bounty;
    if (gold > 0) this.addGold(gold, 'bounty', e);
    this.stats.kills++;
    if (e.boss) this.stats.bossKills++;
    this.stats.killsByType[e.type] = (this.stats.killsByType[e.type] || 0) + 1;
    if (source) {
      source.kills = (source.kills || 0) + 1;
      if (source.kind === 'tower') this.stats.killsByTower[source.type] = (this.stats.killsByTower[source.type] || 0) + 1;
    }
    if (this.hero) {
      const xp = e.def.xp ?? Math.max(1, Math.round(e.maxHp / 12));
      if (source === this.hero) this.hero.gainXp(xp);
      else if ((this.hero.x - e.x) ** 2 + (this.hero.z - e.z) ** 2 < 9) this.hero.gainXp(xp * 0.5);
      else this.hero.gainXp(xp * 0.15);
    }
    this.waves.removeFromWave(e.wave);
    this.emit('enemyKilled', { enemy: e, source, gold });
  }

  /** apply a status effect (see statuses.js) unless the enemy is immune */
  applyStatus(e, id, params = {}, source = null) {
    if (!e.alive || e.untargetable) return false;
    const T = StatusTypes[id];
    if (!T) {
      warnOnce('status:' + id, `[Game] unknown status "${id}"`);
      return false;
    }
    if (e.def.immune && e.def.immune.includes(id)) return false;
    if (id === 'freeze' && e.def.immune && e.def.immune.includes('stun')) return false;
    let st = e.statuses[id];
    const isNew = !st;
    if (!st) {
      st = e.statuses[id] = { id, time: 0 };
      e.statusList.push(st);
    }
    T.stack(e, st, params, source, this);
    if (st.time <= 0) {
      this._dropStatus(e, st);
      return false;
    }
    if (isNew) this.emit('statusApplied', { enemy: e, id, status: st });
    return true;
  }

  /** remove a status effect now (runs its `end` hook). Returns false if the enemy did not have it. */
  removeStatus(e, id) {
    const st = e.statuses[id];
    if (!st) return false;
    StatusTypes[id]?.end?.(e, st, this);
    this._dropStatus(e, st);
    return true;
  }

  /** take a status object out of the enemy's bag and ordered list (no hooks) */
  _dropStatus(e, st) {
    if (e.statuses[st.id] === st) delete e.statuses[st.id];
    const list = e.statusList;
    const i = list.indexOf(st);
    if (i < 0) return;
    for (let j = i; j < list.length - 1; j++) list[j] = list[j + 1];
    list.length--;
  }

  /**
   * Apply a HitSpec at a point. hit = {
   *   damage, type, splash?, splashFalloff?, crit?, critMul?, armorPierce?,
   *   statuses?: [{ id, chance?, ...params }], bonus?: { flying?, boss?, armored?, ground? },
   *   execute?: hpFrac threshold for instant kill (non-boss), air?, ground?, source?,
   *   onHit?(enemy, dealt, game)
   * }
   * Splash hits everything in radius (including unrevealed stealth units); single-target hits `target`.
   */
  dealHit(hit, x, z, target = null) {
    let total = 0;
    if (hit.splash > 0) {
      const list = this.enemiesInRadius(x, z, hit.splash, { air: hit.air !== false, ground: hit.ground !== false, includeHidden: true });
      const r = hit.splash;
      for (const e of list) {
        const d = Math.hypot(e.x - x, e.z - z);
        const fall = e === target ? 1 : 1 - (1 - (hit.splashFalloff ?? 0.5)) * Math.min(1, d / r);
        total += this.hitEnemy(e, hit, fall);
      }
      if (target && target.alive && !list.includes(target)) total += this.hitEnemy(target, hit, 1);
    } else if (target && target.alive) {
      total += this.hitEnemy(target, hit, 1);
    }
    return total;
  }

  /** apply a HitSpec to a single enemy with a damage multiplier */
  hitEnemy(e, hit, mul = 1) {
    if (!e.alive || e.untargetable) return 0;
    let dmg = (hit.damage || 0) * mul;
    const flags = { armorPierce: hit.armorPierce || 0 };
    if (hit.crit && this.rng.next() < hit.crit) {
      dmg *= hit.critMul || 2;
      flags.crit = true;
    }
    const b = hit.bonus;
    if (b) {
      if (b.flying && e.flying) dmg *= b.flying;
      if (b.ground && !e.flying) dmg *= b.ground;
      if (b.boss && e.boss) dmg *= b.boss;
      if (b.armored && e.armor >= 0.3) dmg *= b.armored;
      if (b.shielded && e.shield > 0) dmg *= b.shielded;
    }
    if (hit.execute && !e.boss && e.hp / e.maxHp <= hit.execute) {
      dmg = e.hp + e.shield + 1;
      flags.armorPierce = 1;
      flags.showNumber = true;
    }
    const dealt = dmg > 0 ? this.damageEnemy(e, dmg, hit.type || 'physical', hit.source, flags) : 0;
    if (e.alive && hit.statuses) {
      for (const s of hit.statuses) {
        if (s.chance != null && this.rng.next() >= s.chance) continue;
        this.applyStatus(e, s.id, s, hit.source);
      }
    }
    if (hit.onHit) hit.onHit(e, dealt, this);
    return dealt;
  }

  /** where will this enemy be in `t` seconds at its current speed? */
  predictEnemyPos(e, t, out = { x: 0, z: 0 }) {
    const d = Math.min(e.path.length, e.dist + e.speed * t);
    e.path.pointAt(d, out);
    const dir = e.path.dirAt(d, _dir);
    out.x -= dir.z * e.offset;
    out.z += dir.x * e.offset;
    return out;
  }

  // ------------------------------------------------------------------ queries
  /**
   * opts: { air=true, ground=true, includeHidden=false, minRange=0, exclude=null (enemy|Set) }
   */
  enemiesInRadius(x, z, r, opts = {}) {
    const out = [];
    const r2 = r * r;
    const min2 = (opts.minRange || 0) ** 2;
    const air = opts.air !== false;
    const ground = opts.ground !== false;
    const t = this.time;
    for (const e of this.enemies) {
      if (!e.alive || e.untargetable) continue;
      if (e.flying ? !air : !ground) continue;
      if (!opts.includeHidden && e.stealth && t >= e.revealedUntil) continue;
      const d2 = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d2 > r2 || d2 < min2) continue;
      if (opts.exclude && (opts.exclude === e || (opts.exclude instanceof Set && opts.exclude.has(e)))) continue;
      out.push(e);
    }
    return out;
  }

  /** best target in range by mode ('first'|'last'|'strong'|'weak'|'close') */
  findTarget(x, z, range, opts = {}) {
    const list = this.enemiesInRadius(x, z, range, opts);
    if (!list.length) return null;
    const score = scorer(opts.mode || 'first', x, z);
    let best = null;
    let bestS = -Infinity;
    for (const e of list) {
      const s = score(e);
      if (s > bestS) {
        bestS = s;
        best = e;
      }
    }
    return best;
  }

  /** up to opts.count targets sorted by mode */
  findTargets(x, z, range, opts = {}) {
    const list = this.enemiesInRadius(x, z, range, opts);
    const score = scorer(opts.mode || 'first', x, z);
    list.sort((a, b) => score(b) - score(a));
    return opts.count ? list.slice(0, opts.count) : list;
  }

  // ------------------------------------------------------------------ towers
  towerAt(tx, tz) {
    return this.grid.getOccupant(tx, tz);
  }

  towerCost(type) {
    const def = TOWERS[type];
    if (!def) return Infinity;
    return Math.round(def.tiers[0].cost * modFor(this.mods.towerCost, type));
  }

  /** { ok: boolean, reason?: string } */
  canBuild(type, tx, tz) {
    if (this.state === 'won' || this.state === 'lost') return { ok: false, reason: 'Game over' };
    if (!this.availableTowers.includes(type)) return { ok: false, reason: 'Tower not available' };
    if (!this.grid.isBuildable(tx, tz)) return { ok: false, reason: 'Cannot build here' };
    if (this.towers.length >= this.mods.maxTowers) return { ok: false, reason: 'Tower limit reached' };
    const def = TOWERS[type];
    if (def.limit && this.towers.filter((t) => t.type === type).length >= def.limit)
      return { ok: false, reason: `Limit: ${def.limit} ${def.name}` };
    if (this.gold < this.towerCost(type)) return { ok: false, reason: 'Not enough gold' };
    return { ok: true };
  }

  build(type, tx, tz) {
    const chk = this.canBuild(type, tx, tz);
    if (!chk.ok) {
      this.emit('actionFailed', { action: 'build', reason: chk.reason });
      return null;
    }
    const cost = this.towerCost(type);
    this.spendGold(cost);
    const t = new Tower(this, TOWERS[type], tx, tz, cost);
    this.grid.setOccupant(tx, tz, t);
    this.towers.push(t);
    this.stats.towersBuilt++;
    getBehavior(t.def.behavior).init?.(t, this);
    this.emit('towerBuilt', { tower: t, cost });
    return t;
  }

  upgrade(tower, branch = null) {
    if (!tower.canUpgrade() || this.state === 'won' || this.state === 'lost') return false;
    if (tower.needsBranch && !branch) return false;
    const cost = tower.upgradeCost(branch);
    if (cost == null) return false;
    if (this.gold < cost) {
      this.emit('actionFailed', { action: 'upgrade', reason: 'Not enough gold' });
      return false;
    }
    this.spendGold(cost);
    tower.totalSpent += cost;
    if (tower.needsBranch) tower.branch = branch;
    else tower.tier++;
    tower.recompute();
    this.stats.upgrades++;
    const B = getBehavior(tower.def.behavior);
    B.onUpgrade?.(tower, this);
    B.init?.(tower, this);
    this.emit('towerUpgraded', { tower, cost });
    return true;
  }

  sell(tower) {
    if (this.mods.noSell) {
      this.emit('actionFailed', { action: 'sell', reason: 'Selling disabled' });
      return 0;
    }
    const idx = this.towers.indexOf(tower);
    if (idx < 0) return 0;
    const refund = tower.sellValue();
    getBehavior(tower.def.behavior).onSell?.(tower, this);
    this.towers.splice(idx, 1);
    this.grid.setOccupant(tower.tx, tower.tz, null);
    this.addGold(refund, 'sell');
    this.stats.towersSold++;
    this.emit('towerSold', { tower, refund });
    return refund;
  }

  setTargeting(tower, mode) {
    tower.targeting = mode;
    tower.target = null;
    this.emit('towerTargeting', { tower, mode });
  }

  /**
   * Timed buff for all towers (spells, world events). spec: { damage?, range?, rate? (multipliers), crit? (additive),
   * filter?(tower), id? } — a buff with the same id replaces the previous one. Returns the buff object.
   */
  addGlobalBuff(spec, duration) {
    if (spec.id) this.globalBuffs = this.globalBuffs.filter((b) => b.id !== spec.id);
    const b = { ...spec, until: this.time + duration };
    this.globalBuffs.push(b);
    this.emit('globalBuff', { buff: b, duration });
    return b;
  }

  /** disable a tower for `seconds` (boss abilities, EMP...) */
  disableTower(tower, seconds) {
    tower.disabledUntil = Math.max(tower.disabledUntil, this.time + seconds);
    this.emit('towerDisabled', { tower, seconds });
  }

  // ------------------------------------------------------------------ economy
  addGold(n, reason = 'misc', from = null) {
    n = Math.round(n);
    if (n <= 0) return;
    this.gold += n;
    this.stats.goldEarned += n;
    this.emit('goldChanged', { gold: this.gold, delta: n, reason, from });
  }

  spendGold(n) {
    this.gold -= n;
    this.stats.goldSpent += n;
    this.emit('goldChanged', { gold: this.gold, delta: -n, reason: 'spend' });
  }

  addLives(n) {
    this.lives = Math.min(this.maxLives + 10, this.lives + n);
    this.emit('livesChanged', { lives: this.lives, delta: n });
  }

  // ------------------------------------------------------------------ projectiles & zones
  spawnProjectile(spec) {
    const p = new Projectile(this, spec);
    const P = ProjectileTypes[p.type];
    if (!P) warnOnce('proj:' + p.type, `[Game] unknown projectile type "${p.type}"`);
    P?.init?.(p, this);
    this.projectiles.push(p);
    return p;
  }

  /**
   * Timed area effect. spec = {
   *   x, z, radius, duration, interval=0.5, air=false, ground=true, source,
   *   visual: { kind: 'fire'|'ice'|'poison'|'arcane'|'holy'|'void'|..., color },
   *   onTick?(zone, enemiesInside, game), onEnemy?(enemy, zone, game), update?(zone, dt, game), onEnd?(zone, game)
   * }
   */
  addZone(spec) {
    const z = {
      id: uid(),
      kind: 'zone',
      interval: 0.5,
      air: false,
      ground: true,
      ...spec,
      age: 0,
      tickTimer: spec.immediate ? spec.interval ?? 0.5 : 0,
      alive: true,
    };
    this.zones.push(z);
    this.emit('zoneSpawn', { zone: z });
    return z;
  }

  // ------------------------------------------------------------------ player actions
  castSpell(slot, x, z) {
    return this.spellbook.cast(slot, x, z);
  }

  /** order the hero to walk to (x, z); the event carries the actual destination (snapped onto the island) */
  moveHero(x, z) {
    if (!this.hero) return;
    this.hero.moveTo(x, z);
    this.emit('heroMove', { hero: this.hero, x: this.hero.moveX, z: this.hero.moveZ });
  }

  heroAbility(x, z) {
    return this.hero ? this.hero.castAbility(x, z) : false;
  }

  // ------------------------------------------------------------------ end
  starsFor(lives = this.lives) {
    const f = lives / this.maxLives;
    return f >= 0.9 ? 3 : f >= 0.5 ? 2 : 1;
  }

  _finish(won) {
    this.state = won ? 'won' : 'lost';
    this.result = {
      won,
      stars: won ? this.starsFor() : 0,
      lives: this.lives,
      maxLives: this.maxLives,
      wave: this.waves.number,
      totalWaves: this.waves.total,
      time: this.time,
      stats: this.stats,
      mode: this.mode,
      levelId: this.level.id,
    };
    this.emit(won ? 'victory' : 'defeat', this.result);
    this.emit('gameOver', this.result);
  }

  /** debug / tests: immediately end */
  forceFinish(won) {
    this._finish(won);
  }

  _defaultHeroStart() {
    // a free tile near the middle of the first path
    const p = this.paths[0];
    const mid = p.pointAt(p.length * 0.45);
    let best = [Math.floor(mid.x), Math.floor(mid.z)];
    let bestD = Infinity;
    for (let z = 0; z < this.grid.h; z++)
      for (let x = 0; x < this.grid.w; x++) {
        if (!this.grid.isBuildable(x, z) && this.grid.get(x, z) !== 2) continue;
        const d = (x + 0.5 - mid.x) ** 2 + (z + 0.5 - mid.z) ** 2;
        if (d < bestD && d > 1.5) {
          bestD = d;
          best = [x, z];
        }
      }
    return best;
  }

  /** pick any enemy position: helper for spells that target "random enemies" */
  randomEnemy(filter = null) {
    const list = this.enemies.filter((e) => e.alive && !e.untargetable && (!filter || filter(e)));
    return list.length ? list[Math.floor(this.rng.next() * list.length)] : null;
  }
}

const _dir = { x: 0, z: 0 };

function scorer(mode, x, z) {
  switch (mode) {
    case 'last':
      return (e) => e.remaining;
    case 'strong':
      return (e) => e.hp + e.shield + (e.boss ? 1e6 : 0);
    case 'weak':
      return (e) => -(e.hp + e.shield);
    case 'close':
      return (e) => -((e.x - x) ** 2 + (e.z - z) ** 2);
    case 'first':
    default:
      return (e) => -e.remaining;
  }
}

function compact(arr) {
  let j = 0;
  for (let i = 0; i < arr.length; i++) if (arr[i].alive) arr[j++] = arr[i];
  arr.length = j;
}

export { FLY_HEIGHT };
