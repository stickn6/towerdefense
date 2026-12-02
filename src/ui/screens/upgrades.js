import { h, mount } from '../dom.js';
import { UPGRADES } from '../../meta/upgrades.js';
import { shell } from './shell.js';
import { categoryInfo } from '../glossary.js';
import { confirmModal } from '../components/modal.js';
import { tipCard } from '../components/tooltip.js';

/** Star upgrades grouped by category: ranks, costs, prerequisites, buy, refund. */
export function upgradesScreen(ui) {
  const p = ui.app.profile;
  const wallet = h('div.wallet');
  const resetBtn = h(
    'button.btn.small.ghost',
    {
      type: 'button',
      tip: 'Refund every star spent on upgrades',
      onclick: () =>
        confirmModal(ui, {
          title: 'Refund all upgrades?',
          text: 'All upgrade ranks are removed and every star is returned, so you can spend them differently.',
          yes: 'Refund',
          icon: '↺',
          onYes: () => {
            p.resetUpgrades();
            ui.toast('All stars refunded', 'success');
            render();
          },
        }),
    },
    '↺ Refund all',
  );
  const { el, body } = shell(ui, { title: 'Upgrades', subtitle: 'Spend the stars you earn on permanent upgrades', icon: '⭐', cls: 'upgrades', extra: resetBtn });
  const cols = h('div.upg-cols');
  body.append(wallet, cols);

  const cats = [];
  for (const u of UPGRADES) if (!cats.includes(u.category)) cats.push(u.category);
  // a long category (the 16 tower specializations) spans the whole width below the others, with its cards
  // in an inner grid, so the short categories (Hero, Spells) never end up below its tall column
  const WIDE = 10;
  const size = (cat) => UPGRADES.filter((u) => u.category === cat).length;
  cats.sort((a, b) => (size(a) > WIDE) - (size(b) > WIDE));

  const render = () => {
    const avail = p.availableStars();
    const total = p.totalStars();
    const spent = p.spentStars();
    mount(
      wallet,
      h('div.wallet-big', null, h('span.wallet-star', null, '★'), h('span.wallet-n', null, String(avail)), h('span.wallet-l', null, 'available')),
      h('div.wallet-sub', null, `${total} earned · ${spent} invested`),
    );
    resetBtn.disabled = spent === 0;
    mount(
      cols,
      cats.map((cat) => {
        const ci = categoryInfo(cat);
        const items = UPGRADES.filter((u) => u.category === cat);
        const invested = items.reduce((n, u) => n + p.upgradeRank(u.id), 0);
        const maxed = items.reduce((n, u) => n + u.maxRank, 0);
        return h(
          'section.upg-col.panel' + (items.length > WIDE ? '.wide' : ''),
          { style: { '--c': ci.color } },
          h('header.upg-col-head', null, h('span.upg-col-icon', null, ci.icon), h('span.upg-col-name', null, ci.name), h('span.upg-col-n', null, `${invested}/${maxed}`)),
          h('div.upg-list', null, items.map((u) => upgradeCard(u))),
        );
      }),
    );
  };

  const upgradeCard = (u) => {
    const rank = p.upgradeRank(u.id);
    const desc = textOf(u.desc, rank, u);
    const max = rank >= u.maxRank;
    const cost = max ? null : u.cost[rank] ?? u.cost[u.cost.length - 1];
    const reqOk = !u.requires || u.requires.every((r) => p.upgradeRank(r) > 0);
    const can = p.canBuyUpgrade(u.id);
    const reqNames = (u.requires || []).map((r) => UPGRADES.find((x) => x.id === r)?.name || r);
    const pips = h('div.upg-pips', null, Array.from({ length: u.maxRank }, (_, i) => h('span.upg-pip' + (i < rank ? '.on' : ''))));
    const card = h(
      'div.upg-card' + (max ? '.maxed' : '') + (reqOk ? '' : '.locked') + (rank > 0 ? '.owned' : ''),
      {
        tip: () =>
          tipCard({
            title: u.name,
            icon: u.icon,
            sub: `Rank ${rank}/${u.maxRank}`,
            lines: [desc, u.cost.length ? `Costs: ${u.cost.slice(0, u.maxRank).map((c) => c + '★').join(' → ')}` : null].filter(Boolean),
            foot: reqOk ? null : `Requires: ${reqNames.join(', ')}`,
          }),
      },
      h('div.upg-icon', null, u.icon || '⭐'),
      h('div.upg-text', null, h('div.upg-name', null, u.name), h('div.upg-desc', null, desc), pips, !reqOk ? h('div.upg-req', null, `🔒 Requires ${reqNames.join(', ')}`) : null),
      h(
        'button.btn.small.upg-buy' + (can ? '.primary' : ''),
        {
          type: 'button',
          disabled: !can,
          onclick: () => {
            if (p.buyUpgrade(u.id)) {
              ui.sfx('upgrade');
              card.classList.add('flash');
              setTimeout(render, 160);
            } else ui.toast(max ? 'Already at max rank' : !reqOk ? 'Requires another upgrade first' : 'Not enough stars', 'error');
          },
        },
        max ? 'MAX' : h('span', null, `${cost} `, h('span.star-i', null, '★')),
      ),
    );
    return card;
  };

  render();
  return { el };
}

/** desc may be a string or a function (rank, def) -> string */
function textOf(v, rank, def) {
  if (typeof v === 'function') {
    try {
      return String(v(rank, def) ?? '');
    } catch {
      return '';
    }
  }
  return v || '';
}
