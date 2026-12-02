import { noiseBuffer } from './dsp.js';

/**
 * Binds one running Game to the AudioEngine: game events -> SFX, boss tracking -> music intensity,
 * polled cues (railgun charge, wave countdown ticks, continuous flame/beam loops) and a per-world
 * ambience bed (wind + occasional birds / gusts / creaks / chimes / rumbles).
 * Created on app 'levelStarted', disposed on 'levelExited' / next level.
 */

const FIRE = {
  ballista: 'ballista',
  cannon: 'cannon',
  frost: 'frost',
  tesla: 'tesla',
  flame: 'flame',
  mortar: 'mortar',
  prism: 'prism',
  venom: 'venom',
  missile: 'missile',
  railgun: 'railgun',
  vortex: 'vortex',
};
const FIRE_BY_BEHAVIOR = { ballista: 'ballista', artillery: 'cannon', frost: 'frost', chain: 'tesla', flame: 'flame', beam: 'prism', venom: 'venom', rocket: 'missile', rail: 'railgun', vortex: 'vortex' };
const FIRE_BY_DAMAGE = { physical: 'ballista', fire: 'flame', ice: 'frost', lightning: 'tesla', poison: 'venom', arcane: 'prism', true: 'railgun' };
const HIT = { physical: 'hitThunk', ice: 'hitIce', poison: 'hitPoison', fire: 'hitFire', arcane: 'hitArcane', lightning: 'hitShock', true: 'hitArcane' };
const HERO = { lightning: 'heroZap', fire: 'heroFire', arcane: 'heroArcane', ice: 'heroIce' };

/** world index -> ambience: wind filter centre, level, random event sound and interval */
const AMBIENCE = [
  { f: 500, level: 0.05, event: 'ambBird', every: [3, 9] },
  { f: 380, level: 0.07, event: 'ambGust', every: [6, 14] },
  { f: 700, level: 0.07, event: 'ambCreak', every: [7, 16] },
  { f: 900, level: 0.04, event: 'ambChime', every: [4, 10] },
  { f: 220, level: 0.06, event: 'ambRumble', every: [8, 16] },
];

const FX_SOUNDS = {
  explosion: (d) => (d.radius >= 1.6 ? 'boomLarge' : d.radius >= 0.9 ? 'boom' : 'boomSmall'),
  nova: 'nova',
  lightning: 'thunder',
  meteor: 'meteorFall',
  quake: 'quake',
  goldBurst: (d) => (d.small ? 'coinSmall' : 'goldBurst'),
  plague: 'plague',
  infernoBlast: 'fireBurst',
  freezeTowers: (d) => (d.warn ? 'warning' : 'freezeBlast'),
  emp: (d) => (d.quiet ? 'towerDisabled' : 'emp'),
  bomb: 'bombDrop',
  telegraph: 'warning',
  stormMark: 'warning',
  bossPhase: 'bossRoar',
  hydraHead: 'hydraRoar',
  summon: 'summon',
  heal: 'heal',
  shieldUp: 'shieldUp',
  shell: 'shieldUp',
  burrow: 'burrow',
  warcry: 'warcry',
  revive: 'revive',
  split: 'split',
  dash: 'dash',
  enrage: 'enrage',
  reflect: 'reflect',
  blink: 'blink',
  phase: 'phase',
  drop: 'drop',
  cleanse: 'cleanse',
  adapt: 'adapt',
  portal: 'portal',
  // delayed spell / hero impacts (the cast itself plays on spellCast / heroAbility)
  meteorImpact: 'boomLarge',
  blackHoleCollapse: 'spellVoid',
  sentinelLand: 'boom',
  stormBolt: 'thunder',
  voidBurst: 'boomSmall',
  implode: 'voidPop',
  mineDrop: 'place',
};

/** world event start cue by event id (warnings always play 'warning') */
function worldEventSound(id) {
  if (/void|rift|dark/i.test(id)) return 'spellVoid';
  if (/sand|gale|dust|blizzard|wind/i.test(id)) return 'ambGust';
  if (/avalanche/i.test(id)) return 'quake';
  return 'notify';
}

const HANDLED_GOLD = new Set(['bounty', 'spend', 'sell', 'wave', 'early', 'stolen', 'prospector', 'mine', 'interest']);

export function spellSoundFor(id, def) {
  const s = `${id} ${def?.name || ''}`.toLowerCase();
  if (/meteor|fire|flame|inferno|burn|blaze|napalm|ember|sun/.test(s)) return 'spellFire';
  if (/frost|ice|freez|blizzard|cold|glacier|chill|snow/.test(s)) return 'spellIce';
  if (/storm|lightning|thunder|shock|bolt|tempest|spark/.test(s)) return 'spellStorm';
  if (/gold|midas|coin|treasure|bounty|wealth|tithe/.test(s)) return 'spellGold';
  if (/heal|holy|bless|light|sanct|divine|aegis|shield|restor|mend|ward|life/.test(s)) return 'spellHoly';
  if (/void|black|gravity|rift|shadow|curse|doom|singular|banish/.test(s)) return 'spellVoid';
  if (/quake|earth|stone|rock|tremor|boulder|wall/.test(s)) return 'spellEarth';
  if (/root|vine|thorn|nature|grow|entangle|bloom|swarm|wild/.test(s)) return 'spellNature';
  if (/arcane|mana|time|haste|surge|rune|prism|empower|overcharge|rally|war/.test(s)) return 'spellArcane';
  const hue = hueOf(def?.color);
  if (hue == null) return 'spell';
  if (hue < 35 || hue >= 340) return 'spellFire';
  if (hue < 60) return 'spellGold';
  if (hue < 75) return 'spellStorm';
  if (hue < 160) return 'spellNature';
  if (hue < 220) return 'spellIce';
  if (hue < 290) return 'spellArcane';
  return 'spellVoid';
}

function hueOf(hex) {
  if (typeof hex !== 'string' || hex[0] !== '#' || hex.length < 7) return null;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx - mn < 0.12) return null; // greyish
  let h;
  if (mx === r) h = ((g - b) / (mx - mn)) % 6;
  else if (mx === g) h = (b - r) / (mx - mn) + 2;
  else h = (r - g) / (mx - mn) + 4;
  return (h * 60 + 360) % 360;
}

export class GameAudio {
  constructor(engine, game) {
    this.engine = engine;
    this.game = game;
    this.offs = [];
    this.bosses = new Set();
    this.known = new Set(Object.keys(engine.app.profile?.data?.seen?.enemies || {}));
    this.lastTickSec = 0;
    this.railPrev = new WeakMap();
    this.lowWarned = false;
    this.ambT = 2 + Math.random() * 3;
    this.weather = 0;
    this.loops = null;
    this.over = false;
    const world = game.level?.world ?? 0;
    this.amb = AMBIENCE[world] || AMBIENCE[0];
    this._hook();
  }

  // ------------------------------------------------------------------ event hooks
  _hook() {
    const g = this.game;
    const E = this.engine;
    const on = (type, fn) => this.offs.push(g.on(type, fn));
    const at = (o, extra) => ({ x: o.x, y: o.y ?? 0.4, z: o.z, ...extra });

    on('towerFired', ({ tower }) => {
      const name = FIRE[tower.type] || FIRE_BY_BEHAVIOR[tower.def?.behavior] || FIRE_BY_DAMAGE[tower.def?.damageType];
      if (name) E.play(name, { x: tower.x, y: 0.8, z: tower.z, level: tower.level, branch: tower.branch });
    });
    on('projectileHit', ({ projectile: p, x, y, z }) => {
      const h = p.hit;
      if (!h) return;
      const splash = h.splash || 0;
      const type = h.type || 'physical';
      let name;
      if (splash >= 1.6) name = type === 'fire' ? 'fireBurst' : type === 'ice' ? 'iceShatter' : 'boomLarge';
      else if (splash >= 0.9) name = type === 'ice' ? 'iceShatter' : type === 'poison' ? 'acidSplash' : type === 'fire' ? 'fireBurst' : 'boom';
      else if (splash > 0) name = type === 'physical' ? 'boomSmall' : type === 'poison' ? 'acidSplash' : HIT[type] || 'hitThunk';
      else name = HIT[type] || 'hitThunk';
      E.play(name, { x, y, z });
    });
    on('enemyKilled', ({ enemy: e }) => {
      if (e.boss) {
        this.bosses.delete(e);
        E.play('bossDeath', at(e));
        this._updateIntensity();
        return;
      }
      const size = e.size || 1;
      const world = e.def?.world ?? 0;
      let name;
      if (world === 3 && !e.flying) name = 'shatter';
      else if (world === 4) name = 'voidPop';
      else if (e.flying) name = 'flyerDown';
      else name = size < 0.6 ? 'popTiny' : size < 0.9 ? 'pop' : size < 1.25 ? 'crunch' : 'crunchBig';
      E.play(name, at(e, { size }));
    });
    on('enemyLeaked', ({ enemy: e }) => {
      if (e.boss) {
        this.bosses.delete(e);
        this._updateIntensity();
      }
      E.play('leak', { x: e.x, y: 0.5, z: e.z });
      if (!this.lowWarned && g.lives > 0 && g.lives <= g.maxLives * 0.25) {
        this.lowWarned = true;
        E.play('lowLives', { delay: 0.45 });
      }
    });
    on('enemySpawn', ({ enemy: e }) => {
      if (this.known.has(e.type)) return;
      this.known.add(e.type);
      if (!e.boss && !e.def?.summonOnly) E.play('newEnemy', { delay: 0.1 });
    });
    on('bossSpawn', ({ enemy: e }) => {
      this.bosses.add(e);
      E.play('bossRoar', at(e));
      this._updateIntensity();
    });
    on('waveStart', ({ early }) => {
      E.play(early ? 'waveEarly' : 'waveStart');
      this._updateIntensity();
    });
    on('waveCleared', () => {
      // the last wave's clear is covered by the victory fanfare; intensity drops once the field is empty (tick)
      if (g.waves.hasNext && g.state === 'playing') E.play('waveCleared');
    });
    on('goldChanged', ({ delta, reason }) => {
      if (reason === 'wave') E.play('gold', { delay: 0.35 });
      else if (reason === 'stolen') E.play('stolen');
      else if (!HANDLED_GOLD.has(reason) && delta >= 10) E.play('coin');
    });
    on('statusApplied', ({ enemy: e, id }) => {
      if (id === 'freeze') E.play('freeze', at(e));
    });
    on('shieldBroken', ({ enemy: e }) => E.play('shieldBreak', at(e)));
    on('towerBuilt', ({ tower }) => E.play('build', { x: tower.x, y: 0.3, z: tower.z }));
    on('towerUpgraded', ({ tower }) => E.play(tower.branch ? 'branch' : 'upgrade', { x: tower.x, y: 0.5, z: tower.z, level: tower.level }));
    on('towerSold', ({ tower }) => E.play('sell', { x: tower.x, y: 0.3, z: tower.z }));
    on('towerDisabled', ({ tower }) => E.play('towerDisabled', { x: tower.x, y: 0.5, z: tower.z }));
    on('globalBuff', () => E.play('buff'));
    on('spellCast', ({ id, def, x, z }) => E.play(spellSoundFor(id, def), { x, y: 0.2, z }));
    on('heroAttack', ({ hero }) => {
      if (!hero) return;
      E.play(HERO[hero.def?.damageType] || 'heroAttack', { x: hero.x, y: 0.6, z: hero.z });
    });
    on('heroAbility', ({ hero, x, z }) => E.play('heroAbility', { x: x ?? hero?.x, y: 0.3, z: z ?? hero?.z }));
    on('heroLevelUp', ({ hero }) => E.play('levelUp', hero ? { x: hero.x, y: 0.6, z: hero.z } : undefined));
    on('actionFailed', () => E.play('error'));
    on('worldEvent', ({ id, phase }) => {
      if (this.over) return;
      if (phase === 'warn') E.play('warning');
      else if (phase === 'start') {
        const s = worldEventSound(String(id || ''));
        E.play(s, s === 'ambGust' ? { volume: 2 } : undefined);
      }
    });
    on('victory', () => {
      this.over = true;
      this.bosses.clear();
      E.play('victory', { delay: 0.25 });
      E.setIntensity(0);
    });
    on('defeat', () => {
      this.over = true;
      this.bosses.clear();
      E.play('defeat', { delay: 0.2 });
      E.setIntensity(0);
    });
    on('fx', (d) => {
      if (d.kind === 'weather') {
        this.weather = d.active === false ? 0 : Math.max(0.2, Math.min(1.5, d.intensity ?? 1));
        return;
      }
      let s = FX_SOUNDS[d.kind];
      if (!s) return;
      if (typeof s === 'function') s = s(d);
      if (!s) return;
      const opts = d.x != null ? { x: d.x, y: d.y ?? 0.3, z: d.z } : d.to ? { x: d.to.x, y: d.to.y ?? 0.4, z: d.to.z } : {};
      // meteor / bomb carry their fall time in `delay`: the sound starts now and lasts that long
      if (d.kind === 'meteor' || d.kind === 'bomb') opts.dur = d.delay;
      // a dropped mine lands `delay` (game) seconds after it is thrown
      else if (d.kind === 'mineDrop' && d.delay > 0) opts.delay = d.delay / Math.max(1, E.app.speed || 1);
      opts.size = d.size;
      opts.big = d.big;
      opts.small = d.small;
      opts.on = d.on;
      opts.stage = d.stage;
      opts.boss = d.boss;
      if (d.kind === 'bossPhase') opts.short = true;
      E.play(s, opts);
    });
  }

  _updateIntensity() {
    const g = this.game;
    if (this.over) return this.engine.setIntensity(0);
    let level = 0;
    for (const b of this.bosses) if (!b.alive) this.bosses.delete(b);
    if (this.bosses.size) level = 2;
    else if (g.state === 'playing' && (g.waves.isSpawning?.() || this._aliveCount() > 0)) level = 1;
    this.engine.setIntensity(level);
  }

  _aliveCount() {
    let n = 0;
    const list = this.game.enemies;
    for (let i = 0; i < list.length; i++) if (list[i].alive) n++;
    return n;
  }

  // ------------------------------------------------------------------ polled cues (called ~20x/s, real time)
  tick(dt, paused) {
    const g = this.game;
    const E = this.engine;
    this._intT = (this._intT ?? 0) - dt;
    if (this._intT <= 0) {
      this._intT = 0.5;
      this._updateIntensity();
    }
    const speed = Math.max(1, E.app.speed || 1);
    let flameN = 0;
    let flameX = 0;
    let beamN = 0;
    let beamX = 0;
    if (!paused && g.state === 'playing') {
      // countdown ticks for the last 3 seconds before a wave
      const cd = g.waves.countdown;
      if (cd != null && cd > 0 && cd <= 3.05) {
        const sec = Math.ceil(cd);
        if (sec !== this.lastTickSec) {
          this.lastTickSec = sec;
          E.play(sec <= 1 ? 'tickFinal' : 'tick');
        }
      } else this.lastTickSec = 0;

      for (const t of g.towers) {
        const b = t.def?.behavior;
        const st = t.state;
        if (b === 'rail') {
          const prev = this.railPrev.get(t) || false;
          if (st.charging && !prev) {
            const s = t.stats;
            const dur = ((1 - (st.charge || 0)) * (s.charge ?? 0.45)) / speed;
            E.play('railCharge', { x: t.x, y: 0.8, z: t.z, dur });
          }
          this.railPrev.set(t, !!st.charging);
        } else if (b === 'flame') {
          if (st.flameTime != null && g.time - st.flameTime < 0.2) {
            flameN++;
            flameX += t.x;
          }
        } else if (b === 'beam') {
          if (st.wasActive) {
            beamN++;
            beamX += t.x;
          }
        }
      }
    }
    this._updateLoops(flameN, flameX, beamN, beamX, paused);

    // ambience events
    this.ambT -= dt;
    if (this.ambT <= 0) {
      const [a, b] = this.amb.every;
      this.ambT = a + Math.random() * (b - a);
      if (!paused) E.play(this.amb.event, { pan: Math.random() * 1.4 - 0.7 });
    }
  }

  _updateLoops(flameN, flameX, beamN, beamX, paused) {
    const E = this.engine;
    const ctx = E.ctx;
    if (!ctx) return;
    if (!this.loops) this.loops = this._makeLoops(ctx);
    if (!this.loops) return;
    const L = this.loops;
    const t = ctx.currentTime;
    const pan = (sumX, n) => {
      if (!n) return 0;
      const sp = E.spatial(sumX / n, 0.6, this.game.grid ? this.game.grid.h / 2 : 5);
      return sp.pan;
    };
    const flame = paused ? 0 : Math.min(1, flameN ? 0.55 + flameN * 0.15 : 0);
    const beam = paused ? 0 : Math.min(1, beamN ? 0.5 + beamN * 0.15 : 0);
    L.flame.gain.setTargetAtTime(flame * 0.22, t, flame ? 0.08 : 0.25);
    L.beam.gain.setTargetAtTime(beam * 0.1, t, beam ? 0.1 : 0.3);
    if (L.flamePan && flameN) L.flamePan.pan.setTargetAtTime(pan(flameX, flameN), t, 0.2);
    if (L.beamPan && beamN) L.beamPan.pan.setTargetAtTime(pan(beamX, beamN), t, 0.2);
    const amb = this.amb.level * (paused ? 0.5 : 1) * (1 + this.weather * 2.2);
    L.wind.gain.setTargetAtTime(amb, t, 0.8);
    L.windFilter.frequency.setTargetAtTime(this.amb.f * (1 + this.weather * 0.8), t, 1);
  }

  _makeLoops(ctx) {
    const E = this.engine;
    if (!E.ambBus) return null;
    const nodes = [];
    const srcs = [];
    const mk = (n) => (nodes.push(n), n);
    const panner = (dest) => {
      if (!ctx.createStereoPanner) return null;
      const p = mk(ctx.createStereoPanner());
      p.connect(dest);
      return p;
    };
    const noiseSrc = (color) => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuffer(ctx, color);
      s.loop = true;
      srcs.push(s);
      nodes.push(s);
      return s;
    };
    const lfo = (rate, depth, param, type = 'sine') => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = rate;
      const g = mk(ctx.createGain());
      g.gain.value = depth;
      o.connect(g);
      g.connect(param);
      srcs.push(o);
      nodes.push(o);
    };

    // flame roar
    const flame = mk(ctx.createGain());
    flame.gain.value = 0;
    const flamePan = panner(E.sfxBus);
    flame.connect(flamePan || E.sfxBus);
    const fb = mk(ctx.createBiquadFilter());
    fb.type = 'bandpass';
    fb.frequency.value = 650;
    fb.Q.value = 0.6;
    noiseSrc('brown').connect(fb);
    const flick = mk(ctx.createGain());
    flick.gain.value = 0.8;
    lfo(7.3, 0.25, flick.gain);
    fb.connect(flick);
    flick.connect(flame);
    const fh = mk(ctx.createBiquadFilter());
    fh.type = 'highpass';
    fh.frequency.value = 3000;
    const fhg = mk(ctx.createGain());
    fhg.gain.value = 0.12;
    noiseSrc('pink').connect(fh);
    fh.connect(fhg);
    fhg.connect(flame);

    // prism beam hum
    const beam = mk(ctx.createGain());
    beam.gain.value = 0;
    const beamPan = panner(E.sfxBus);
    beam.connect(beamPan || E.sfxBus);
    const bl = mk(ctx.createBiquadFilter());
    bl.type = 'lowpass';
    bl.frequency.value = 1400;
    bl.Q.value = 3;
    lfo(0.7, 500, bl.frequency);
    const trem = mk(ctx.createGain());
    trem.gain.value = 0.75;
    lfo(9, 0.25, trem.gain);
    for (const [type, f, gv] of [['sawtooth', 110, 0.35], ['sine', 220.6, 0.5], ['sine', 330.4, 0.25]]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const g = mk(ctx.createGain());
      g.gain.value = gv;
      o.connect(g);
      g.connect(bl);
      srcs.push(o);
      nodes.push(o);
    }
    bl.connect(trem);
    trem.connect(beam);

    // ambient wind bed
    const wind = mk(ctx.createGain());
    wind.gain.value = 0;
    wind.connect(E.ambBus);
    const wf = mk(ctx.createBiquadFilter());
    wf.type = 'bandpass';
    wf.frequency.value = this.amb.f;
    wf.Q.value = 0.9;
    lfo(0.07, this.amb.f * 0.45, wf.frequency);
    const ws = noiseSrc('pink');
    ws.connect(wf);
    const wsw = mk(ctx.createGain());
    wsw.gain.value = 0.85;
    lfo(0.11, 0.3, wsw.gain);
    wf.connect(wsw);
    wsw.connect(wind);

    const t = ctx.currentTime + 0.02;
    for (const s of srcs) s.start(t, s.buffer ? Math.random() * 1.5 : undefined);
    return { flame, beam, wind, windFilter: wf, flamePan, beamPan, nodes, srcs };
  }

  dispose() {
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.bosses.clear();
    const L = this.loops;
    this.loops = null;
    if (L && this.engine.ctx) {
      const ctx = this.engine.ctx;
      const t = ctx.currentTime;
      for (const g of [L.flame, L.beam, L.wind]) {
        g.gain.cancelScheduledValues(t);
        g.gain.setTargetAtTime(0, t, 0.15);
      }
      // let the fade finish, then tear down
      setTimeout(() => {
        for (const s of L.srcs) {
          try {
            s.stop();
          } catch {
            /* ignore */
          }
        }
        for (const n of L.nodes) {
          try {
            n.disconnect();
          } catch {
            /* ignore */
          }
        }
      }, 900);
    }
  }
}
