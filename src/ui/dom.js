/**
 * Tiny DOM helpers.
 *   h('div.card.big#id', { onclick, style: {...}, dataset: {...}, title }, child, 'text', [more])
 *   svg('path', { d: '...', class: 'x' })
 */
export function h(tag, props = null, ...children) {
  const m = tag.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) {
    for (const part of m[2].match(/[.#][\w-]+/g) || []) {
      if (part[0] === '.') el.classList.add(part.slice(1));
      else el.id = part.slice(1);
    }
  }
  if (props) applyProps(el, props);
  append(el, children);
  return el;
}

function applyProps(el, props) {
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv);
        else el.style[sk] = sv;
      }
    } else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'class' || k === 'className') {
      for (const c of String(v).split(/\s+/)) if (c) el.classList.add(c);
    } else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'tip') el._tip = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = null, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** set textContent only when changed (cheap per-frame HUD updates) */
export function setText(el, text) {
  text = String(text);
  if (el.textContent !== text) el.textContent = text;
}

export function toggleClass(el, cls, on) {
  if (el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on);
}

/** set a CSS custom property only when the (rounded) value changed */
export function setVar(el, name, value) {
  const k = '_v' + name;
  if (el[k] === value) return;
  el[k] = value;
  el.style.setProperty(name, value);
}

/** set a style property only when changed */
export function setStyle(el, prop, value) {
  if (el.style[prop] !== value) el.style[prop] = value;
}

/** replace the children of `el` */
export function mount(el, ...children) {
  clear(el);
  append(el, children);
  return el;
}

/** text with digit runs wrapped in <span class="num"> (display fonts render '1' like 'I') */
export function numText(text) {
  const parts = String(text).split(/(\d[\d,.]*)/);
  return parts.filter((x) => x !== '').map((x) => (/^\d/.test(x) ? h('span.num', null, x) : x));
}

/** element is (still) in the document */
export const alive = (el) => !!el && el.isConnected;

/** touch-first device (phones, tablets): use tap / drag wording and leave out keyboard hints */
export function isTouch() {
  try {
    return !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
  } catch {
    return false;
  }
}
