import * as THREE from 'three';
import { glow, mat } from '../materials.js';
import { kaelModel } from './heroes/kael.js';
import { brannModel } from './heroes/brann.js';
import { lyraModel } from './heroes/lyra.js';
import { seraphineModel } from './heroes/seraphine.js';
import { ysoldeModel } from './heroes/ysolde.js';
import { vexModel } from './heroes/vex.js';
import './heroes/projectiles.js';

/**
 * HERO MODELS. HeroModels[def.model] = (def) => THREE.Object3D
 * Faces local +X, feet at y = 0, ~0.9 tiles tall.
 * userData.update(dt, hero, time) animates idle bob / walk cycle (hero.moving) / attack swing /
 * ability cast (detected from hero.abilityCooldown jumping up) / level-up glow (hero.level rising);
 * userData.onAttack(hero) is called by EntityViews on 'heroAttack'. Level parts (pauldrons, halos,
 * companions) appear at levels 5 and 10. update() tolerates a partial hero object (menus can pass
 * { level, moving: false }) for previews.
 * Builders live in ./heroes/*.js (kit.js + humanoid.js); hero projectile models in ./heroes/projectiles.js.
 */
export const HeroModels = Object.create(null);
Object.assign(HeroModels, {
  kael: kaelModel,
  brann: brannModel,
  lyra: lyraModel,
  seraphine: seraphineModel,
  ysolde: ysoldeModel,
  vex: vexModel,
});

export function genericHero(def) {
  const g = new THREE.Group();
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 8), mat(def.color || '#3f51b5'));
  robe.position.y = 0.3;
  robe.castShadow = true;
  g.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mat('#f1c27d'));
  head.position.y = 0.68;
  g.add(head);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 8), mat('#283593'));
  hat.position.y = 0.88;
  g.add(hat);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8, 5), mat('#6d4c41'));
  staff.position.set(0.1, 0.45, 0.18);
  g.add(staff);
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 1), glow(def.color || '#ffe95c', 3));
  orb.position.set(0.1, 0.88, 0.18);
  g.add(orb);
  g.userData.update = (dt, hero, t) => {
    orb.position.y = 0.88 + Math.sin(t * 4) * 0.03;
    g.position.y = hero?.moving ? Math.abs(Math.sin(t * 12)) * 0.05 : 0;
  };
  return g;
}

export function buildHeroModel(def) {
  const fn = HeroModels[def.model] || HeroModels[def.id] || genericHero;
  return fn(def);
}
