import { h } from '../dom.js';
import { ENEMIES } from '../../data/enemies.js';
import { TOWERS, TOWER_ORDER } from '../../data/towers.js';
import { normalizeWave } from '../../sim/waves.js';
import { enemyIcon } from '../glossary.js';
import { tipCard } from '../components/tooltip.js';
import { num } from '../format.js';

/** enemy ids appearing in a level's waves (in order of first appearance) */
export function levelEnemies(level) {
  const seen = new Set();
  if (level.endless || !level.waves?.length) {
    for (const id of [...(level.enemyPool || []), ...(level.bossPool || [])]) if (ENEMIES[id]) seen.add(id);
    return [...seen];
  }
  for (const w of level.waves) {
    let wave;
    try {
      wave = normalizeWave(w);
    } catch {
      continue;
    }
    for (const g of wave.groups) if (ENEMIES[g.enemy]) seen.add(g.enemy);
  }
  return [...seen];
}

export function enemyTip(def, profile) {
  const known = !profile || profile.hasSeen('enemies', def.id);
  if (!known) return tipCard({ title: 'Unknown enemy', icon: '❔', lines: ['Encounter it in battle to learn more.'] });
  const traits = [];
  if (def.boss) traits.push('Boss');
  if (def.flying) traits.push('Flying');
  if (def.stealth) traits.push('Stealth');
  if (def.armor >= 0.3) traits.push('Armored');
  if (def.shield) traits.push('Shielded');
  return tipCard({
    title: def.name,
    icon: enemyIcon(def.id),
    color: def.color,
    sub: traits.join(' · ') || null,
    lines: [
      h('div.tl', null, 'Health', h('b', null, num(def.hp))),
      h('div.tl', null, 'Speed', h('b', null, num(def.speed, 2))),
      def.armor ? h('div.tl', null, 'Armor', h('b', null, `${Math.round(def.armor * 100)}%`)) : null,
      h('div.tl', null, 'Bounty', h('b', null, `${def.bounty} 💰`)),
      def.desc ? h('div.tip-desc', null, def.desc) : null,
    ].filter(Boolean),
    foot: def.counter ? `💡 ${def.counter}` : null,
  });
}

/** icon row of the enemies in a level, flagging the ones the player has never met */
export function enemyStrip(ui, level, { label = 'Enemies' } = {}) {
  const p = ui.app.profile;
  const ids = levelEnemies(level);
  if (!ids.length) return null;
  return h(
    'div.enemy-strip-wrap',
    null,
    h('div.sect-label', null, label, ids.some((id) => !p.hasSeen('enemies', id)) ? h('span.pill.new', null, 'New') : null),
    h(
      'div.enemy-strip',
      null,
      ids.map((id) => {
        const d = ENEMIES[id];
        const seen = p.hasSeen('enemies', id);
        return h(
          'span.enemy-chip' + (seen ? '' : '.unseen') + (d.boss ? '.boss' : ''),
          { style: { '--c': d.color || '#999' }, tip: () => (seen ? enemyTip(d, p) : tipCard({ title: 'New enemy!', icon: '❔', lines: ['You will meet this enemy for the first time here.'] })) },
          h('span.enemy-chip-icon', null, seen ? enemyIcon(id) : '?'),
          seen ? null : h('span.enemy-chip-new', null, '!'),
        );
      }),
    ),
  );
}

/** available tower icons (banned ones crossed out) */
export function towerStrip(level, mods) {
  const avail = level.towers || TOWER_ORDER;
  const banned = mods?.bannedTowers || [];
  return h(
    'div.tower-strip',
    null,
    TOWER_ORDER.filter((id) => avail.includes(id) && TOWERS[id]).map((id) => {
      const d = TOWERS[id];
      const ban = banned.includes(id);
      return h('span.tower-chip' + (ban ? '.banned' : ''), { style: { '--c': d.color }, tip: tipCard({ title: d.name, icon: d.icon, sub: ban ? 'Banned in this mode' : d.role, lines: [d.desc] }) }, d.icon);
    }),
  );
}

/** waves / gold / lives fact boxes for a level with its final mods */
export function levelFacts(level, mods) {
  const gold = Math.round((level.startGold ?? 250) * (mods?.startGoldMul ?? 1) + (mods?.startGold ?? 0));
  const lives = Math.max(1, Math.min(mods?.livesCap ?? Infinity, Math.round((level.lives ?? 20) * (mods?.livesMul ?? 1) + (mods?.lives ?? 0))));
  const waves = level.endless ? '∞' : String(level.waves?.length ?? 0);
  const fact = (icon, label, value, tip) => h('div.fact', { tip }, h('span.fact-icon', null, icon), h('span.fact-v', null, value), h('span.fact-l', null, label));
  return h(
    'div.facts',
    null,
    fact('🌊', 'Waves', waves),
    fact('💰', 'Gold', String(gold), 'Starting gold (after difficulty & upgrades)'),
    fact('💎', 'Lives', String(lives), 'Core integrity — each leaked enemy costs lives'),
    level.size ? fact('🗺️', 'Map', `${level.size[0]}×${level.size[1]}`) : null,
    level.paths?.length > 1 ? fact('🔀', 'Lanes', String(level.paths.length)) : null,
  );
}

/**
 * Small 2D overview of a level: terrain, roads, power nodes, spawn portals and the Core.
 * Drawn once into a canvas (cached per level id + world).
 */
const miniCache = new Map();
export function miniMap(level, world) {
  const key = level.id + ':' + (world?.id || '') + ':' + (level.size || []).join('x');
  let url = miniCache.get(key);
  if (!url) {
    try {
      url = drawMiniMap(level, world);
    } catch (err) {
      console.warn('[UI] minimap failed', err);
      url = '';
    }
    if (miniCache.size > 60) miniCache.clear();
    miniCache.set(key, url);
  }
  return h('div.minimap', null, url ? h('img', { src: url, alt: 'Map overview', draggable: false }) : null);
}

function drawMiniMap(level, world) {
  const th = world?.theme || {};
  const [W, H] = level.size || [18, 11];
  const cell = Math.max(6, Math.floor(Math.min(300 / W, 190 / H)));
  const pad = cell;
  const cw = W * cell + pad * 2;
  const ch = H * cell + pad * 2;
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const g = c.getContext('2d');
  const rows = level.terrain;
  const tileAt = (x, z) => (rows && rows[z] ? rows[z][x] ?? '.' : '.');
  // island body
  g.fillStyle = th.cliffDark || '#3a2a1a';
  roundRect(g, pad - 2, pad + 3, W * cell + 4, H * cell + 2, cell * 0.6);
  g.fill();
  for (let z = 0; z < H; z++)
    for (let x = 0; x < W; x++) {
      const t = tileAt(x, z);
      if (t === ' ') continue;
      g.fillStyle = (x + z) % 2 ? th.grass || '#6a5' : th.grass2 || '#594';
      if (t === '~') g.fillStyle = th.water || '#3fa7e0';
      if (t === '^') g.fillStyle = th.rock || '#999';
      g.fillRect(pad + x * cell, pad + z * cell, cell + 0.5, cell + 0.5);
      if (t === 'T') {
        g.fillStyle = th.foliage || '#3f8f3a';
        g.beginPath();
        g.arc(pad + x * cell + cell / 2, pad + z * cell + cell / 2, cell * 0.36, 0, Math.PI * 2);
        g.fill();
      }
    }
  // roads
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  for (const path of level.paths || []) {
    g.strokeStyle = th.path2 || '#a88';
    g.lineWidth = cell * 0.98;
    strokePath(g, path, cell, pad);
    g.strokeStyle = th.path || '#dcb';
    g.lineWidth = cell * 0.72;
    strokePath(g, path, cell, pad);
  }
  // flow (dashed center line)
  g.setLineDash([cell * 0.35, cell * 0.55]);
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = Math.max(1, cell * 0.1);
  for (const path of level.paths || []) strokePath(g, path, cell, pad);
  g.setLineDash([]);
  // power nodes
  const nodes = [...(Array.isArray(level.nodes) ? level.nodes : [])];
  if (rows) rows.forEach((r, z) => [...r].forEach((t, x) => t === '*' && nodes.push([x, z])));
  for (const n of nodes) {
    if (!Array.isArray(n)) continue;
    const cx = pad + n[0] * cell + cell / 2;
    const cz = pad + n[1] * cell + cell / 2;
    const grd = g.createRadialGradient(cx, cz, 0, cx, cz, cell * 0.7);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.35, '#c9a0ff');
    grd.addColorStop(1, 'rgba(167,123,255,0)');
    g.fillStyle = grd;
    g.fillRect(cx - cell, cz - cell, cell * 2, cell * 2);
  }
  // spawns & core
  for (const path of level.paths || []) {
    const [sx, sz] = path[0];
    const [ex, ez] = path[path.length - 1];
    dot(g, pad + clampTo(sx, W) * cell + cell / 2, pad + clampTo(sz, H) * cell + cell / 2, cell * 0.42, '#ff4d6a');
    gem(g, pad + clampTo(ex, W) * cell + cell / 2, pad + clampTo(ez, H) * cell + cell / 2, cell * 0.62);
  }
  return c.toDataURL();
}

function clampTo(v, n) {
  return Math.max(0, Math.min(n - 1, v));
}

function strokePath(g, path, cell, pad) {
  g.beginPath();
  path.forEach(([x, z], i) => {
    const px = pad + x * cell + cell / 2;
    const pz = pad + z * cell + cell / 2;
    if (i === 0) g.moveTo(px, pz);
    else g.lineTo(px, pz);
  });
  g.stroke();
}

function dot(g, x, y, r, color) {
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = r * 2;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = '#ffffff';
  g.lineWidth = Math.max(1, r * 0.3);
  g.stroke();
}

function gem(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.shadowColor = '#5ef2ff';
  g.shadowBlur = r * 2.2;
  g.beginPath();
  g.moveTo(0, -r);
  g.lineTo(r * 0.75, 0);
  g.lineTo(0, r);
  g.lineTo(-r * 0.75, 0);
  g.closePath();
  const grd = g.createLinearGradient(-r, -r, r, r);
  grd.addColorStop(0, '#e8fdff');
  grd.addColorStop(0.5, '#5ef2ff');
  grd.addColorStop(1, '#2a7dff');
  g.fillStyle = grd;
  g.fill();
  g.shadowBlur = 0;
  g.strokeStyle = '#ffffff';
  g.lineWidth = Math.max(1, r * 0.18);
  g.stroke();
  g.restore();
}

function roundRect(g, x, y, w, hh, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + hh, r);
  g.arcTo(x + w, y + hh, x, y + hh, r);
  g.arcTo(x, y + hh, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
