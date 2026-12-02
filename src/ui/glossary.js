/**
 * UI-side presentation data: icons and human-readable descriptions for enemies, abilities,
 * statuses, damage types, upgrade categories and difficulties. Pure data (no DOM).
 * Unknown ids always fall back gracefully (other passes add content in parallel).
 */
import { ENEMIES } from '../data/enemies.js';

/** emoji icon per enemy id (fallback: by traits) */
export const ENEMY_ICONS = {
  scuttler: '🪲',
  runner: '🦎',
  brute: '🦍',
  swarmling: '🦟',
  wisp: '👻',
  shieldbearer: '🛡️',
  shaman: '🌿',
  ghoul: '🧟',
  splitter: '🫧',
  splitling: '💧',
  phantom: '🌑',
  ironclad: '🦏',
  spellward: '🔰',
  burrower: '🐛',
  harpy: '🦅',
  lantern: '🏮',
  shellback: '🐢',
  broodmother: '🕷️',
  troll: '👹',
  charger: '🐗',
  frostborn: '🥶',
  gargoyle: '🗿',
  carrier: '🎈',
  purifier: '🧘',
  juggernaut: '🪨',
  wraith: '💀',
  saboteur: '⚙️',
  golem: '💠',
  shardling: '🔹',
  mirrorknight: '🪞',
  wyvern: '🐉',
  clockwork: '🕰️',
  voidling: '🟣',
  siphoner: '🧲',
  voidmoth: '🦋',
  bombardier: '💥',
  hydra_head: '🐍',
  boss_thornback: '🦖',
  boss_sandwyrm: '🪱',
  boss_rime: '🧊',
  boss_prism: '🔮',
  boss_herald: '😈',
  boss_hydra: '🐲',
  boss_stormwing: '🌩️',
};

export function enemyIcon(id) {
  if (ENEMY_ICONS[id]) return ENEMY_ICONS[id];
  const d = ENEMIES[id];
  if (!d) return '❔';
  if (d.icon) return d.icon;
  if (d.boss) return '👑';
  if (d.flying) return '🪽';
  if (d.stealth) return '🌫️';
  return '👾';
}

/** ability id -> { name, icon, text(params) } (codex + intro cards) */
export const ABILITY_INFO = {
  shieldRegen: { name: 'Recharging Shield', icon: '🛡️', text: (p) => `Its shield recharges after ${p.delay ?? 4}s without taking damage.` },
  healAura: { name: 'Mending Aura', icon: '💚', text: (p) => `Heals nearby allies for ${pct(p.amount ?? 0.1)} of their health every ${p.interval ?? 3}s.` },
  revive: { name: 'Undying', icon: '⚰️', text: (p) => `Rises again once with ${pct(p.hp ?? 0.5)} health shortly after dying.` },
  split: { name: 'Mitosis', icon: '🫧', text: (p) => `Splits into ${p.count ?? 2} ${enemyName(p.into)}s when killed.` },
  burrow: { name: 'Burrow', icon: '🕳️', text: (p) => `Periodically burrows underground for ${p.duration ?? 2}s, immune to everything and moving faster.` },
  cloakAura: { name: 'Shroud Lantern', icon: '🏮', text: (p) => `Cloaks nearby allies within ${p.radius ?? 1.8} tiles — they need to be revealed.` },
  shell: { name: 'Shell Up', icon: '🐢', text: (p) => `After a burst of damage it withdraws into its shell, reducing damage by ${pct(p.reduction ?? 0.8)} for ${p.duration ?? 2.5}s.` },
  summon: { name: 'Summoner', icon: '🥚', text: (p) => `Spawns ${p.count ?? 1} ${enemyName(p.enemy)}${(p.count ?? 1) > 1 ? 's' : ''} every ${p.interval ?? 6}s.` },
  regen: { name: 'Regeneration', icon: '➕', text: (p) => `Regenerates ${pctFine(p.rate ?? 0.03)} health per second. Burning stops it.` },
  dash: { name: 'Charge', icon: '💨', text: (p) => `Every ${p.interval ?? 4}s it charges forward at ${Math.round((p.power ?? 1.8) * 100)}% speed.` },
  dropPods: { name: 'Drop Pods', icon: '📦', text: (p) => `Drops ${enemyName(p.enemy)}s along the way and spills ${p.death ?? 3} more when destroyed.` },
  cleanse: { name: 'Purify', icon: '✨', text: (p) => `Cleanses slows, burns and poisons from allies within ${p.radius ?? 2} tiles every ${p.interval ?? 4}s.` },
  phase: { name: 'Phase Shift', icon: '🌫️', text: (p) => `Becomes intangible for ${p.duration ?? 1.8}s every ${p.interval ?? 5}s.` },
  empOnDeath: { name: 'EMP Core', icon: '⚡', text: (p) => `Explodes in an EMP when killed, disabling towers within ${p.radius ?? 1.8} tiles for ${p.duration ?? 3}s.` },
  adapt: { name: 'Adaptive Crystal', icon: '💠', text: () => 'Grows resistant to the damage type it takes most. Mix your damage types.' },
  reflect: { name: 'Mirror Guard', icon: '🪞', text: (p) => `Reflects the first hit every ${p.cooldown ?? 4}s, stunning the tower for ${p.stun ?? 1.5}s.` },
  frenzy: { name: 'Overclock', icon: '⏩', text: () => 'Moves faster the more damaged it is.' },
  blink: { name: 'Blink', icon: '✴️', text: (p) => `Teleports ${p.distance ?? 2} tiles ahead every ${p.interval ?? 6}s.` },
  stealGold: { name: 'Pickpocket', icon: '🪙', text: (p) => `Steals ${p.amount ?? 10} gold if it reaches the Core.` },
  bombTowers: { name: 'Bombing Run', icon: '💣', text: (p) => `Drops bombs on towers, disabling them for ${p.duration ?? 2}s.` },
  warcry: { name: 'Warcry', icon: '📯', text: (p) => `Roars every ${p.interval ?? 10}s, hastening nearby allies.` },
  phases: { name: 'Boss Phases', icon: '🎭', text: (p) => `Changes tactics at ${(p.list || []).map((x) => pct(x.at)).join(' and ') || 'low'} health.` },
  freezeTowers: { name: 'Frost Breath', icon: '❄️', text: (p) => `Encases towers within ${p.radius ?? 1.6} tiles in ice for ${p.duration ?? 3}s every ${p.interval ?? 9}s.` },
  crystalShield: { name: 'Crystal Ward', icon: '🔷', text: (p) => `Raises a crystal shield worth ${pct(p.amount ?? 0.15)} of its health every ${p.interval ?? 12}s.` },
  enrage: { name: 'Enrage', icon: '😡', text: (p) => `Below ${pct(p.threshold ?? 0.4)} health it becomes enraged and much faster.` },
  hydraHeads: { name: 'Many Heads', icon: '🐍', text: () => 'Severs heads that crawl on by themselves as it takes damage.' },
  stormStrike: { name: 'Storm Sigils', icon: '🌩️', text: (p) => `Marks ${p.count ?? 2} towers, then strikes them with lightning, disabling them for ${p.duration ?? 3}s.` },
};

export function abilityInfo(a) {
  const id = typeof a === 'string' ? a : a.id;
  const params = typeof a === 'string' ? {} : a;
  const info = ABILITY_INFO[id];
  if (!info) return { id, name: titleCase(id), icon: '✦', text: '' };
  let text = '';
  try {
    text = info.text(params);
  } catch {
    text = '';
  }
  return { id, name: info.name, icon: info.icon, text };
}

/** status effects glossary */
export const STATUS_INFO = {
  slow: { name: 'Slow', icon: '🐌', color: '#8fe3ff', desc: 'Reduces movement speed. Several slows do not stack — the strongest applies.' },
  stun: { name: 'Stun', icon: '💫', color: '#ffe95c', desc: 'The enemy cannot move. Bosses resist crowd control.' },
  freeze: { name: 'Freeze', icon: '🧊', color: '#b8f3ff', desc: 'Frozen solid: cannot move and takes +25% physical damage.' },
  burn: { name: 'Burn', icon: '🔥', color: '#ff7a2e', desc: 'Fire damage over time. Burning enemies cannot regenerate.' },
  poison: { name: 'Poison', icon: '☠️', color: '#8cff5a', desc: 'Stacking poison damage over time.' },
  shred: { name: 'Armor Shred', icon: '🪓', color: '#ffb74d', desc: 'Reduces armor, so physical hits deal more damage.' },
  vulnerable: { name: 'Vulnerable', icon: '🎯', color: '#ff8a80', desc: 'Takes increased damage from every source.' },
  reveal: { name: 'Revealed', icon: '👁️', color: '#e1bee7', desc: 'Stealthed enemies become visible and targetable.' },
  haste: { name: 'Haste', icon: '⏩', color: '#ff5252', desc: 'Enemy buff: moves faster for a while.' },
  regen: { name: 'Regenerating', icon: '➕', color: '#69f0ae', desc: 'Enemy buff: heals over time.' },
  inferno: { name: 'Inferno', icon: '🌋', color: '#ff3d00', desc: 'Intense burning that explodes when the enemy dies.' },
  plague: { name: 'Plague', icon: '🦠', color: '#b2ff59', desc: 'A contagious poison that spreads to nearby enemies on death.' },
};

/** damage type flavour (colors/icons come from DAMAGE_TYPE_INFO) */
export const DAMAGE_DESC = {
  physical: 'Bolts, shells and shrapnel. Reduced by armor — use armor shred or pierce against heavy units.',
  fire: 'Burns enemies and stops regeneration. Bark and flesh burn easily; frost creatures even more so.',
  ice: 'Chills and slows. Frost creatures shrug it off.',
  lightning: 'Arcs between enemies. Metal armor conducts it.',
  poison: 'Stacks damage over time and ignores armor. Slimes and undead resist it.',
  arcane: 'Pure magic that bypasses armor. Some warded enemies resist it.',
  true: 'Unstoppable damage. Ignores armor and every resistance.',
};

export const UPGRADE_CATEGORIES = {
  economy: { name: 'Economy', icon: '💰', color: '#ffcf5a' },
  towers: { name: 'Towers', icon: '🏰', color: '#5ef2ff' },
  defense: { name: 'Defense', icon: '🛡️', color: '#8fffb0' },
  core: { name: 'Core', icon: '💎', color: '#8fe3ff' },
  hero: { name: 'Hero', icon: '⚔️', color: '#ff9a7a' },
  heroes: { name: 'Heroes', icon: '⚔️', color: '#ff9a7a' },
  spells: { name: 'Spells', icon: '✨', color: '#c77dff' },
  magic: { name: 'Magic', icon: '✨', color: '#c77dff' },
  utility: { name: 'Utility', icon: '🧭', color: '#b0bec5' },
};

export function categoryInfo(id) {
  return UPGRADE_CATEGORIES[id] || { name: titleCase(id || 'misc'), icon: '⭐', color: '#ffcf5a' };
}

export const DIFFICULTY_INFO = {
  casual: { name: 'Casual', icon: '🌱', desc: 'Weaker enemies, more gold and lives. Relax and enjoy the view.' },
  normal: { name: 'Normal', icon: '⚔️', desc: 'The intended challenge.' },
  veteran: { name: 'Veteran', icon: '💀', desc: 'Tougher, faster enemies and half the lives. For seasoned wardens.' },
};

export const TARGET_ICONS = { first: '⏩', last: '⏪', strong: '💪', weak: '🎯', close: '📍' };

/** loading-screen style tips (defeat screen, title) */
export const GENERAL_TIPS = [
  'Towers on glowing power nodes deal +15% damage and gain +10% range.',
  'Call waves early with N for bonus gold — the sooner, the bigger the bonus.',
  'Flying enemies ignore the road. Ballistae, Frost Spires, Tesla Coils and Rocket Batteries can hit them.',
  'Upgrading is usually more gold-efficient than building another tier-1 tower.',
  'Beacons reveal stealthed enemies and empower every tower in range.',
  'Selling refunds 70% of everything spent on a tower.',
  'Mix damage types: armored enemies shrug off physical hits, but not fire or arcane.',
  'Your hero gains experience from nearby kills — keep them close to the action.',
  'Spells recharge between waves. Save Frost Nova for the boss!',
  'Change a tower\'s targeting with T — "Strongest" is great against bosses.',
  'Gold Mines pay out at the start of each wave: build them early.',
  'Slow enemies near splash towers to multiply their damage.',
];

export function enemyName(id) {
  return ENEMIES[id]?.name || titleCase(id || 'enemy');
}

export function titleCase(s) {
  return String(s)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function pct(v) {
  return `${Math.round((v ?? 0) * 100)}%`;
}

/** percentage that keeps one decimal below 1% (0.004 -> '0.4%', 0.03 -> '3%') */
export function pctFine(v) {
  const r = (v ?? 0) * 100;
  return `${r > 0 && r < 1 ? r.toFixed(1) : Math.round(r)}%`;
}
