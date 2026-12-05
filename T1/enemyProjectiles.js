import * as THREE from 'three';
import { PLAYER_EYE_HEIGHT, PLAYER_RADIUS } from './collision.js';

const TYPES = {
  dragon: { color: 0x4cbaff, speed: 15, geometry: new THREE.SphereGeometry(.20, 12, 8) },
  guardian: { color: 0xb1ff57, speed: 12, geometry: new THREE.ConeGeometry(.14, .55, 5).rotateX(Math.PI / 2) }
};

export class EnemyProjectiles {
  constructor(scene, castleRoot, onImpact) {
    this.scene = scene;
    this.onImpact = onImpact;
    this.projectiles = [];
    this.obstacles = [];
    castleRoot.traverse(object => {
      if (object.isMesh && object.material.visible && !object.userData.noProjectileHit) {
        this.obstacles.push(object);
      }
    });
    this.ray = new THREE.Raycaster();
    this.playerBox = new THREE.Box3();
    this.direction = new THREE.Vector3();
    this.impact = new THREE.Vector3();
    this.materials = Object.fromEntries(Object.entries(TYPES).map(([type, config]) => [type,
      new THREE.MeshPhongMaterial({ color: config.color, emissive: config.color, emissiveIntensity: 2 })
    ]));
    this.glows = Object.fromEntries(Object.entries(TYPES).map(([type, config]) => [type,
      new THREE.MeshBasicMaterial({
        color: config.color, transparent: true, opacity: .21, depthWrite: false, blending: THREE.AdditiveBlending
      })
    ]));
  }

  hasLineOfSight(origin, target) {
    this.direction.subVectors(target, origin);
    const length = this.direction.length();
    this.ray.set(origin, this.direction.normalize());
    this.ray.far = length;
    return this.ray.intersectObjects(this.obstacles, false).length === 0;
  }

  fire(type, origin, target) {
    const spec = TYPES[type];
    const mesh = new THREE.Mesh(spec.geometry, this.materials[type]);
    const glow = new THREE.Mesh(spec.geometry, this.glows[type]);
    glow.scale.setScalar(1.8);
    mesh.add(glow);
    mesh.position.copy(origin);
    mesh.lookAt(target);
    const direction = new THREE.Vector3().subVectors(target, origin).normalize();
    mesh.traverse(object => { object.userData.noProjectileHit = true; });
    this.scene.add(mesh);
    this.projectiles.push({ mesh, direction, speed: spec.speed, ttl: 3.5 });
  }

  update(delta, eye) {
    const radius = PLAYER_RADIUS + .16;
    this.playerBox.min.set(eye.x - radius, eye.y - PLAYER_EYE_HEIGHT, eye.z - radius);
    this.playerBox.max.set(eye.x + radius, eye.y + .14, eye.z + radius);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      const { mesh, direction, speed } = projectile;
      const distance = speed * delta;
      this.ray.set(mesh.position, direction);
      this.ray.far = distance;
      const wall = this.ray.intersectObjects(this.obstacles, false)[0];
      const hit = this.playerBox.containsPoint(mesh.position)
        ? mesh.position
        : this.ray.ray.intersectBox(this.playerBox, this.impact);
      if (hit && mesh.position.distanceTo(hit) <= (wall?.distance ?? distance)) {
        this.remove(i);
        if (this.onImpact()) return;
      } else if (wall || (projectile.ttl -= delta) <= 0) {
        this.remove(i);
      } else {
        mesh.position.addScaledVector(direction, distance);
      }
    }
  }

  remove(index) {
    this.projectiles[index].mesh.removeFromParent();
    this.projectiles.splice(index, 1);
  }

  clear() {
    for (const { mesh } of this.projectiles) mesh.removeFromParent();
    this.projectiles.length = 0;
  }
}
