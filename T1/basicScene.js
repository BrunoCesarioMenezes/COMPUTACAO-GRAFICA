import * as THREE from 'three';
import {
  setupCamera, updateCamera, setCombatHandlers, getIsOrbitMode,
  setControlsEnabled, lockPlayer, getPlayerPosition
} from './camera.js';
import { initRenderer } from '../libs/util/util.js';
import { createCastle } from './castle.js';
import { createMaterials } from './materials.js';
import { createEnvironment } from './environment.js';
import { updateDoors, toggleDoorByObject } from './doors.js';
import { WeaponSystem } from './weapon.js';
import { LightingSystem } from './lighting.js';
import { KEYS, KeySystem } from './keys.js';
import { Portal } from './portal.js';
import { EnemyManager } from './enemies.js';
import { EnemyProjectiles } from './enemyProjectiles.js';
import { PlayerHealth } from './player.js';
import { AudioSystem } from './audio.js';
import { showMessage } from './hud.js';

const loadingManager = new THREE.LoadingManager();
const screen = document.querySelector('#game-screen');
const title = document.querySelector('#screen-title');
const status = document.querySelector('#screen-status');
const progress = document.querySelector('#load-progress');
const action = document.querySelector('#screen-action');
const health = document.querySelector('#health');
const controls = document.querySelector('#controls');
let state = 'loading';
let assetError = null;

loadingManager.onProgress = (url, loaded, total) => {
  progress.max = total;
  progress.value = loaded;
  if (state === 'loading') status.textContent = `Carregando recursos · ${loaded}/${total}`;
};
loadingManager.onError = url => {
  assetError ??= new Error(`Falha ao carregar ${url}`);
};

function showError(error) {
  state = 'error';
  screen.dataset.phase = state;
  console.error(error);
  title.textContent = 'Falha no carregamento';
  status.textContent = 'Recarregue a página para tentar de novo.';
  action.textContent = 'Tentar novamente';
  action.disabled = false;
  progress.hidden = true;
}

function init() {
  const scene = new THREE.Scene();
  const renderer = initRenderer('rgb(150, 182, 204)');
  const materials = createMaterials(loadingManager);
  const castle = createCastle(scene, materials);
  const camera = setupCamera(renderer);
  scene.add(camera);
  const audio = new AudioSystem();
  const weapon = new WeaponSystem(camera, scene, materials);
  weapon.setVisible(false);
  const keys = new KeySystem(scene, audio);
  const portal = new Portal(scene, keys, { parent: castle.root, materials, audio });
  const enemies = new EnemyManager(scene, { loadingManager, keys: KEYS, audio });
  const lighting = new LightingSystem(scene, renderer, { startAtNight: true });
  const environment = createEnvironment(scene, castle, portal, loadingManager);
  const player = new PlayerHealth(audio, () => finish(false));
  const shots = new EnemyProjectiles(scene, castle.root, () => player.takeHit(weapon.isShieldActive));

  setCombatHandlers(() => {
    if (weapon.shoot()) audio.play('shoot');
  }, active => weapon.setShieldActive(active));

  enemies.onEnemyKilled = (enemy, position) => keys.dropKey(position, enemy.key);

  weapon.onHit = hit => enemies.handleHit(hit);

  lighting.onChange(night => {
    enemies.setNight(night);
    environment.setNight(night);
    if (!night) shots.clear();
  });

  function finish(victory) {
    if (state !== 'playing') return;
    state = victory ? 'victory' : 'defeat';
    screen.dataset.phase = state;
    if (victory) portal.close();
    weapon.setVisible(false);
    shots.clear();
    setControlsEnabled(false);
    title.textContent = victory ? 'Você escapou de Bodiam' : 'Você caiu em combate';
    status.textContent = victory ? 'O portal se fechou atrás de você.' : 'Reinicie para tentar atravessar o castelo.';
    action.textContent = 'Reiniciar';
    screen.hidden = false;
    action.focus();
  }

  action.addEventListener('click', () => {
    if (state === 'ready') {
      state = 'playing';
      audio.start();
      screen.hidden = true;
      health.hidden = false;
      controls.hidden = false;
      keys.hud.hidden = false;
      lighting.clockLabel.hidden = false;
      setControlsEnabled(true);
      lockPlayer();
    }
  });

  keys.hud.hidden = true;
  lighting.clockLabel.hidden = true;
  renderer.domElement.addEventListener('contextmenu', event => event.preventDefault());

  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const doorPanels = castle.doors.map(door => door.panel);

  renderer.domElement.addEventListener('pointerdown', event => {
    if (state !== 'playing' || !getIsOrbitMode() || event.button !== 0) return;

    const rect = renderer.domElement.getBoundingClientRect();

    mouse.set((event.clientX - rect.left) / rect.width * 2 - 1,
      -(event.clientY - rect.top) / rect.height * 2 + 1);

    raycaster.setFromCamera(mouse, camera);

    const [hit] = raycaster.intersectObjects(doorPanels, true);

    if (hit) toggleDoorByObject(castle.doors, hit.object);
  });

  window.addEventListener('keydown', event => {
    if (state !== 'playing') return;
    if (event.code === 'F1') {
      event.preventDefault();
      if (!event.repeat) controls.open = !controls.open;
      return;
    }
    if (event.repeat) return;
    switch (event.code) {
      case 'KeyH': lighting.toggle(); break;
      case 'KeyK': keys.toggleAllKeys(); break;
      case 'KeyG': player.toggleInvincibility(); break;
      case 'KeyQ':
        showMessage(audio.toggleMusic() ? 'Música ligada' : 'Música desligada');
        break;
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();
  let time = 0;

  function render() {
    requestAnimationFrame(render);
    const delta = Math.min(clock.getDelta(), .05);
    time += delta;

    if (state === 'playing') {
      const orbit = getIsOrbitMode();
      updateCamera(delta, castle.root);
      updateDoors(castle.doors, camera, orbit, delta, () => audio.play('door'));
      scene.updateMatrixWorld();
      const position = getPlayerPosition();
      weapon.setVisible(!orbit);
      weapon.update(delta);
      enemies.update(delta, camera, position, shots);
      shots.update(delta, position);
      if (state === 'playing') {
        if (position.y < -3) finish(false);
        if (!orbit && state === 'playing') {
          keys.update(delta, position);
          portal.update(delta, position);
          if (portal.containsPlayer(position)) finish(true);
        }
      }
    } else if (state === 'victory') {
      portal.update(delta, getPlayerPosition());
    }

    environment.update(delta, time, camera, lighting.isNight);
    renderer.render(scene, camera);
  }

  return { render, ready: Promise.allSettled([enemies.ready, environment.ready]) };
}

let game;
action.addEventListener('click', () => {
  if (state === 'victory' || state === 'defeat' || state === 'error') window.location.reload();
});

try {
  // Mantém a operação aberta durante as etapas encadeadas MTL → texturas/OBJ → inimigos.
  const initialization = 'Preparação do castelo';
  loadingManager.onLoad = () => {
    if (assetError) {
      showError(assetError);
      return;
    }
    state = 'ready';
    screen.dataset.phase = state;
    progress.hidden = true;
    status.textContent = 'Derrote os guardiões, reúna as quatro chaves e atravesse o portal.';
    action.disabled = false;
    action.focus();
  };
  loadingManager.itemStart(initialization);
  game = init();
  game.ready.then(results => {
    assetError ??= results.find(result => result.status === 'rejected')?.reason;
    loadingManager.itemEnd(initialization);
  });
  game.render();
} catch (error) {
  showError(error);
}
