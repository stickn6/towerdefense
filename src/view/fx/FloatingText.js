import * as THREE from 'three';

/**
 * Pooled DOM floating text (gold gains, crits, status words) projected from world positions.
 *   text.spawn(x, y, z, '+12', { color: '#ffd54f', size: 16, life: 1.1, rise: 0.8, cls: 'gold' })
 */
export class FloatingText {
  constructor(layer, camera) {
    this.layer = layer;
    this.camera = camera;
    this.items = [];
    this.pool = [];
    this.max = 60;
    this._v = new THREE.Vector3();
  }

  spawn(x, y, z, text, o = {}) {
    if (this.items.length >= this.max) this._remove(0);
    const el = this.pool.pop() || document.createElement('div');
    el.className = 'float-text ' + (o.cls || '');
    el.textContent = text;
    el.style.color = o.color || '#ffffff';
    el.style.fontSize = (o.size || 15) + 'px';
    el.style.opacity = '1';
    this.layer.appendChild(el);
    this.items.push({ el, x, y, z, age: 0, life: o.life ?? 1.0, rise: o.rise ?? 0.7, dx: (Math.random() - 0.5) * 0.25 });
  }

  _remove(i) {
    const it = this.items[i];
    it.el.remove();
    this.pool.push(it.el);
    this.items.splice(i, 1);
  }

  update(dt, width, height) {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.life) {
        this._remove(i);
        i--;
        continue;
      }
      const t = it.age / it.life;
      this._v.set(it.x + it.dx * t, it.y + it.rise * t, it.z).project(this.camera);
      if (this._v.z > 1) {
        it.el.style.opacity = '0';
        continue;
      }
      const sx = (this._v.x * 0.5 + 0.5) * width;
      const sy = (-this._v.y * 0.5 + 0.5) * height;
      const pop = t < 0.15 ? 0.6 + (t / 0.15) * 0.6 : 1.2 - Math.min(0.2, (t - 0.15) * 0.5);
      it.el.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${pop.toFixed(2)})`;
      it.el.style.opacity = String(t > 0.7 ? (1 - t) / 0.3 : 1);
    }
  }

  clear() {
    while (this.items.length) this._remove(0);
  }
}
