import * as THREE from 'three';
import { showMessage } from './hud.js';

export const KEYS = [
  { id: 'amber', name: 'Âmbar', color: '#ffbc48', mark: '◆' },
  { id: 'azure', name: 'Azul', color: '#61c9ff', mark: '△' },
  { id: 'jade', name: 'Jade', color: '#68e99c', mark: '✦' },
  { id: 'violet', name: 'Violeta', color: '#dc91ff', mark: '✚' }
];
export const TOTAL_KEYS = KEYS.length;

const KEY_RADIUS = 0.28;
const PICKUP_DISTANCE = 1.9;   // distância horizontal p/ coletar
const PICKUP_HEIGHT = 3.0;     // diferença vertical máxima
const PICKUP_ANIM_TIME = 0.3;

// Textura radial usada no halo de brilho das chaves
let glowTexture = null;

function getGlowTexture() {
  if (glowTexture) return glowTexture;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;

  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.25, 'rgba(255, 255, 255, 0.6)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  glowTexture = new THREE.CanvasTexture(canvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}


// ================================================================
// MODELO DA CHAVE (esfera emissiva + halo)
// Também usado pelo portal ao posicionar a chave no pedestal.
// ================================================================

export function createKeyOrb(key) {
  const orb = new THREE.Group();
  orb.name = 'Chave';

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(KEY_RADIUS, 32, 24),
    new THREE.MeshPhongMaterial({
      color: key.color,
      emissive: key.color,
      emissiveIntensity: 1.1,
      specular: 'rgb(255, 255, 255)',
      shininess: 90
    })
  );
  sphere.castShadow = false;
  orb.add(sphere);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: getGlowTexture(),
    color: key.color,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true
  }));
  halo.scale.setScalar(KEY_RADIUS * 6);
  orb.add(halo);

  orb.traverse(obj => {
    obj.userData.noProjectileHit = true;
    obj.userData.noCollision = true;
  });

  return orb;
}


// ================================================================
// SISTEMA DE CHAVES
// ================================================================

export class KeySystem {
  constructor(scene, audio) {
    this.scene = scene;
    this.audio = audio;

    this.groundKeys = [];   // chaves soltas no cenário
    this.collecting = [];   // chaves em animação de coleta

    this.carried = new Set();
    this.placed = new Set();
    this.cheatActive = false;

    this.time = 0;

    this._buildHud();
    this._updateHud();
  }

  // ------------------------------------------------------------
  // CHAVES NO CENÁRIO
  // ------------------------------------------------------------
  dropKey(position, key) {
    if (this.placed.has(key.id)) return;
    const orb = createKeyOrb(key);
    orb.position.copy(position);
    this.scene.add(orb);

    this.groundKeys.push({ key, orb, baseY: position.y, phase: Math.random() * Math.PI * 2 });
  }

  hasKey(id) {
    return !this.placed.has(id) && (this.cheatActive || this.carried.has(id));
  }

  takeKey(id) {
    if (!this.hasKey(id)) return false;
    this.carried.delete(id);
    this.placed.add(id);
    const ground = this.groundKeys.findIndex(entry => entry.key.id === id);
    if (ground !== -1) this.groundKeys.splice(ground, 1)[0].orb.removeFromParent();
    this._updateHud();
    return true;
  }

  toggleAllKeys() {
    this.cheatActive = !this.cheatActive;
    showMessage(this.cheatActive ? 'Todas as chaves atribuídas (K)' : 'Inventário restaurado (K)');
    this._updateHud();
  }

  // ------------------------------------------------------------
  // ATUALIZAÇÃO
  // ------------------------------------------------------------
  update(delta, playerPosition) {
    this.time += delta;

    for (let i = this.groundKeys.length - 1; i >= 0; i--) {
      const key = this.groundKeys[i];

      // Flutuação suave
      key.orb.position.y = key.baseY + Math.sin(this.time * 2.2 + key.phase) * 0.15;

      const dx = playerPosition.x - key.orb.position.x;
      const dz = playerPosition.z - key.orb.position.z;
      const dy = Math.abs(playerPosition.y - key.orb.position.y);

      if (Math.hypot(dx, dz) <= PICKUP_DISTANCE && dy <= PICKUP_HEIGHT) {
        this.groundKeys.splice(i, 1);
        this.collecting.push({ orb: key.orb, t: 0, start: key.orb.position.clone() });

        this.carried.add(key.key.id);
        this._updateHud();
        this.audio.play('collect');
        showMessage(`Chave coletada: ${key.key.name}`);
      }
    }

    // Animação de coleta: a chave voa até o jogador e encolhe
    for (let i = this.collecting.length - 1; i >= 0; i--) {
      const c = this.collecting[i];
      c.t += delta / PICKUP_ANIM_TIME;

      const k = Math.min(c.t, 1);
      const target = playerPosition.clone();
      target.y -= 0.6;

      c.orb.position.lerpVectors(c.start, target, k);
      c.orb.scale.setScalar(1 - k * 0.9);

      if (c.t >= 1) {
        this.scene.remove(c.orb);
        this.collecting.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------
  // HUD
  // ------------------------------------------------------------
  _buildHud() {
    this.hud = document.createElement('div');

    Object.assign(this.hud.style, {
      position: 'fixed',
      top: '20px',
      left: '20px',
      padding: '10px 14px',
      background: 'rgba(15, 15, 18, 0.82)',
      color: '#fff',
      fontFamily: 'Arial, sans-serif',
      fontSize: '13px',
      borderRadius: '8px',
      border: '1px solid rgba(255,255,255,0.15)',
      zIndex: '1000',
      userSelect: 'none',
      pointerEvents: 'none'
    });

    this.hud.innerHTML = `
      <div style="font-weight:bold;letter-spacing:1px;margin-bottom:8px">CHAVES</div>
      <div class="key-icons" style="display:flex;gap:8px"></div>
      <div class="key-status" style="margin-top:8px;font-size:12px;opacity:0.8"></div>
    `;

    this.icons = [];
    const iconRow = this.hud.querySelector('.key-icons');

    for (let i = 0; i < TOTAL_KEYS; i++) {
      const icon = document.createElement('div');
      Object.assign(icon.style, {
        width: '18px',
        height: '18px',
        borderRadius: '50%',
        transition: 'all 0.2s'
      });
      iconRow.appendChild(icon);
      this.icons.push(icon);
    }

    this.statusLine = this.hud.querySelector('.key-status');
    document.body.appendChild(this.hud);
  }

  _updateHud() {
    this.icons.forEach((icon, i) => {
      const { id, name, color, mark } = KEYS[i];
      const placed = this.placed.has(id);
      const carried = this.hasKey(id);
      icon.title = `${name} · ${placed ? 'no pedestal' : carried ? 'no inventário' : 'a encontrar'}`;
      icon.setAttribute('aria-label', icon.title);
      icon.textContent = placed ? '✓' : mark;
      Object.assign(icon.style, {
        display: 'grid', placeItems: 'center', color: carried ? '#141414' : color,
        background: carried ? color : 'transparent',
        border: `1px ${carried || placed ? 'solid' : 'dashed'} ${color}`,
        opacity: carried || placed ? '1' : '0.65'
      });
    });
    this.statusLine.textContent =
      `Pedestais: ${this.placed.size}/${TOTAL_KEYS}` + (this.cheatActive ? '  ·  modo K' : '');
  }
}
