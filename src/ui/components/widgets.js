import { h, setVar } from '../dom.js';

/** ★★☆ star row; opts: { heroic: bool (extra purple star), size: 'sm'|'md'|'lg', showHeroicSlot } */
export function stars(n, max = 3, opts = {}) {
  const el = h('span.stars' + (opts.size ? '.' + opts.size : ''));
  for (let i = 0; i < max; i++) el.appendChild(h('span.star' + (i < n ? '.on' : ''), null, '★'));
  if (opts.heroic || opts.showHeroicSlot) el.appendChild(h('span.star.heroic' + (opts.heroic ? '.on' : ''), { tip: 'Heroic challenge star' }, '★'));
  return el;
}

/** horizontal progress bar: returns element with .set(frac) */
export function bar(frac = 0, cls = '') {
  const fill = h('div.bar-fill');
  const el = h('div.bar' + (cls ? '.' + cls.split(' ').join('.') : ''), null, fill);
  el.set = (f) => setVar(el, '--p', Math.max(0, Math.min(1, f)).toFixed(3));
  el.set(frac);
  return el;
}

/** circular icon badge colored by `color` */
export function badge(icon, color = '#5ef2ff', cls = '') {
  return h('span.badge' + (cls ? '.' + cls : ''), { style: { '--c': color } }, icon);
}

/** segmented control */
export function segmented(options, value, onChange, cls = '') {
  const el = h('div.seg' + (cls ? '.' + cls : ''), { role: 'radiogroup' });
  const btns = options.map((o) => {
    const b = h(
      'button.seg-btn',
      {
        type: 'button',
        tip: o.tip,
        disabled: o.disabled,
        onclick: () => {
          if (o.disabled) return;
          for (const x of btns) x.classList.toggle('on', x === b);
          onChange(o.value);
        },
      },
      o.icon ? h('span.seg-icon', null, o.icon) : null,
      o.label,
    );
    if (o.value === value) b.classList.add('on');
    return b;
  });
  el.append(...btns);
  el.setValue = (v) => btns.forEach((b, i) => b.classList.toggle('on', options[i].value === v));
  return el;
}

/** on/off switch */
export function toggle(checked, onChange, label = null) {
  const input = h('input', { type: 'checkbox', checked: !!checked, onchange: (e) => onChange(e.target.checked) });
  return h('label.toggle', null, input, h('span.toggle-track', null, h('span.toggle-knob')), label ? h('span.toggle-label', null, label) : null);
}

/** range slider 0..1 with live label */
export function slider(value, onInput, { min = 0, max = 1, step = 0.01, format = (v) => `${Math.round(v * 100)}%` } = {}) {
  const out = h('span.slider-val', null, format(value));
  const input = h('input.slider', {
    type: 'range',
    min,
    max,
    step,
    value: String(value),
    oninput: (e) => {
      const v = parseFloat(e.target.value);
      out.textContent = format(v);
      paint(v);
      onInput(v);
    },
  });
  const paint = (v) => input.style.setProperty('--p', ((v - min) / (max - min)).toFixed(3));
  paint(value);
  return h('div.slider-wrap', null, input, out);
}

/** small keyboard hint */
export function kbd(key) {
  return key ? h('kbd', null, key) : null;
}

/** pill tag */
export function pill(text, cls = '', tip = null) {
  return h('span.pill' + (cls ? '.' + cls.split(' ').join('.') : ''), tip ? { tip } : null, text);
}

/** radial cooldown overlay for round buttons: returns element with .set(frac remaining) */
export function radial() {
  const el = h('span.radial');
  el.set = (f) => setVar(el, '--p', f <= 0 ? '0' : Math.min(1, f).toFixed(3));
  el.set(0);
  return el;
}
