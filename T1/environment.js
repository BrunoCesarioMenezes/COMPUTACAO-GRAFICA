import * as THREE from 'three';
import { Water } from '../build/jsm/objects/Water.js';
import Fire from '../libs/util/shaders/fire.js';
import { applySurfaceUVs } from './materials.js';
import { loadScenery, addSceneryInstances } from './scenery.js';

const noise = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
               mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
`;

function createSky(night) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { time: { value: 0 } },
    defines: night ? { NIGHT: 1 } : {},
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 direction;
      ${noise}
      void main() {
        vec3 d = normalize(direction);
        float altitude = max(d.y, 0.0);
        vec2 clouds = d.xz / (altitude + .23) * 3.0 + vec2(time * .025, time * .018);
        float density = noise(clouds) * .57 + noise(clouds * 2.0) * .28 + noise(clouds * 4.0) * .15;
        float cloud = smoothstep(.48, .73, density) * smoothstep(.0, .13, altitude);
        #ifdef NIGHT
          vec3 color = mix(vec3(.045,.075,.14), vec3(.007,.015,.04), sqrt(altitude));
          vec3 moon = normalize(vec3(-.57,.53,.63));
          float m = length(d - moon);
          color += vec3(.30,.42,.63) * exp(-19.0*m);
          color += vec3(.72,.81,.88) * (1.0-smoothstep(.041,.045,m));
          vec2 stars = vec2(atan(d.z,d.x), asin(d.y)) * 93.0;
          float seed = hash(floor(stars));
          float star = smoothstep(.986,.999,seed) * (1.0-smoothstep(.035,.2,length(fract(stars)-.5)));
          color += star * (.55 + .45*sin(time*2.0+seed*90.0)) * smoothstep(.03,.18,altitude);
          color = mix(color, vec3(.045,.064,.105), cloud*.8);
        #else
          vec3 color = mix(vec3(.59,.71,.77), vec3(.10,.33,.60), sqrt(altitude));
          float sun = length(d - normalize(vec3(-.57,.53,.63)));
          color += vec3(.62,.40,.19)*exp(-9.0*sun);
          color += vec3(1.0,.8,.42)*(1.0-smoothstep(.038,.045,sun));
          color = mix(color, vec3(.85,.90,.92), cloud*.91);
        #endif
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(780, 40, 24), material);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  sky.userData.noProjectileHit = true;
  return sky;
}

function tile(parent, name, width, depth, x, z, height, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, .36, depth), material);
  mesh.name = name;
  mesh.position.set(x, height - .18, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const MOAT_WIDTH = 250;

function createLandscape(parent, materials) {
  const cell = MOAT_WIDTH;
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      if (x || z) tile(parent, 'Campo externo', cell, cell, x * cell, z * cell, .20, materials.grass);
    }
  }
  tile(parent, 'Estrada até a ilha', 5.3, 125, 0, -168, .245, materials.sand);
  tile(parent, 'Estrada oeste', 125, 5.3, -62, -230, .245, materials.sand);
  tile(parent, 'Estrada leste', 125, 5.3, 62, -230, .245, materials.sand);
  tile(parent, 'Estrada oeste da margem', 5.3, 355, -125, -52.5, .245, materials.sand);
  tile(parent, 'Estrada leste da margem', 5.3, 355, 125, -52.5, .245, materials.sand);
  tile(parent, 'Estrada norte', 250, 5.3, 0, 125, .245, materials.sand);

  applySurfaceUVs(parent);
}

function addTrees(parent, models) {
  const tree = new THREE.Object3D();
  const trunk = new THREE.CylinderGeometry(.23, .35, 3.1, 6);
  const invisible = new THREE.MeshBasicMaterial({ visible: false });
  const batches = new Map();
  let seed = 91827;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const halfMoat = MOAT_WIDTH / 2;
  const sites = [];
  const banks = [
    { name: 'oeste', position: (along, edge) => [-edge, along] },
    { name: 'leste', position: (along, edge) => [edge, along] },
    { name: 'norte', position: (along, edge) => [along, edge] },
    { name: 'sul', position: (along, edge) => [along, -edge] }
  ];
  // Duas faixas escalonadas concentram as copas atrás dos caminhos da margem.
  for (const bank of banks) {
    for (const { offset, gap, start } of [
      { offset: 9, gap: 7.9, start: -119 },
      { offset: 20, gap: 11.6, start: -114 },
      { offset: 37, gap: 29, start: -108 }
    ]) {
      for (let along = start; along < 121; along += gap) {
        const jittered = along + (random() - .5) * gap * .65;
        if (bank.name === 'sul' && Math.abs(jittered) < 7.5) continue;
        const edge = halfMoat + offset + (random() - .5) * 6;
        const [x, z] = bank.position(jittered, edge);
        sites.push({ x, z, sector: `${bank.name} ${Math.floor((along + halfMoat) / 63)}` });
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const x = side * (9 + (i % 2) * 12 + random() * 4);
      const z = -155 - i * 5.7 - random() * 3;
      sites.push({ x, z, sector: 'acesso' });
    }
  }

  for (const [i, { x, z, sector }] of sites.entries()) {
    const type = i % 9 === 0 ? 'maple' : 'pine';
    const height = (type === 'maple' ? 8 : 6.4) * (.8 + random() * .55);
    const { bounds } = models[type];
    const scale = height / (bounds.max.y - bounds.min.y);
    const center = bounds.getCenter(new THREE.Vector3());
    tree.position.set(x, .20, z);
    tree.scale.setScalar(scale);
    tree.rotation.y = random() * Math.PI * 2;
    tree.updateMatrix();
    const transform = tree.matrix.clone().multiply(
      new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z)
    );
    const key = `${type} ${sector}`;
    if (!batches.has(key)) batches.set(key, { type, sector, transforms: [] });
    batches.get(key).transforms.push(transform);

    const collider = new THREE.Mesh(trunk, invisible);
    collider.name = 'Colisor do tronco';
    collider.userData.noProjectileHit = true;
    collider.position.set(x, 1.75, z);
    parent.add(collider);
  }

  for (const { type, sector, transforms } of batches.values()) {
    addSceneryInstances(parent, models[type], transforms, type === 'maple' ? 'Bordos' : 'Pinheiros', sector === 'acesso');
  }
}

export function createEnvironment(scene, castle, portal, manager) {
  const landscape = new THREE.Group();
  landscape.name = 'Entorno';
  castle.root.add(landscape);
  createLandscape(landscape, castle.materials);

  const loader = new THREE.TextureLoader(manager);
  const normals = loader.load('../assets/textures/NormalMapping/waternormals.jpg', map => {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
  });
  const water = new Water(new THREE.PlaneGeometry(MOAT_WIDTH, MOAT_WIDTH), {
    textureWidth: 512, textureHeight: 512, waterNormals: normals,
    sunDirection: new THREE.Vector3(-.57, .53, .63).normalize(), distortionScale: 2.1,
    fog: true
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1;
  water.userData.noCollision = water.userData.noProjectileHit = true;
  scene.add(water);

  const skies = [createSky(false), createSky(true)];
  scene.add(...skies);

  const fireMap = loader.load('../assets/textures/fire.png');
  const torches = [];
  const ready = loadScenery(manager).then(models => {
    addTrees(landscape, models);

    const anchors = [...castle.torchAnchors];
    for (const { group } of portal.pedestals) {
      // Face octogonal lateral, livre das duas placas de cor.
      const yaw = 3 * Math.PI / 8;
      const normal = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const position = group.localToWorld(normal.clone().multiplyScalar(.292).setY(.84));
      anchors.push({ position, yaw: yaw + group.rotation.y, scale: .52 });
    }

    const mount = new THREE.Object3D();
    const matrix = [];
    const torchBack = models.torch.bounds.min.z;
    const torchTop = models.torch.bounds.max.y;

    for (const { position, yaw, scale = .82 } of anchors) {
      mount.rotation.y = yaw;
      mount.scale.setScalar(scale);
      // Encosta o ponto traseiro do modelo na alvenaria.
      mount.position.copy(position).addScaledVector(
        new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), .008 - torchBack * scale
      );
      mount.updateMatrix();
      matrix.push(mount.matrix.clone());

      const flame = new Fire(fireMap);
      flame.position.set(0, torchTop + .16, .27).applyMatrix4(mount.matrix);
      flame.scale.set(.48, .62, .48).multiplyScalar(scale);
      flame.setFileScale(new THREE.Vector3(1, 1.55, 1));
      flame.userData.noProjectileHit = true;
      const light = new THREE.PointLight(0xffa355, 0, 7.5, 2);
      light.position.copy(flame.position);
      light.position.y += .12;
      scene.add(flame, light);
      torches.push({ flame, light, phase: torches.length * 2.39, scale });
    }
    addSceneryInstances(scene, models.torch, matrix, 'Tochas de parede');
  });

  let fireTime = 0;
  const fireClock = { update() {}, getElapsed: () => fireTime };
  return {
    ready,
    setNight(night) {
      skies[0].visible = !night;
      skies[1].visible = night;
      water.material.uniforms.waterColor.value.set(night ? 0x182c30 : 0x4c6750);
      water.material.uniforms.sunColor.value.set(night ? 0x99abd0 : 0xffedd0);
    },
    update(delta, time, camera, night) {
      for (const sky of skies) {
        sky.position.copy(camera.position);
        sky.material.uniforms.time.value = time;
      }
      water.material.uniforms.time.value += delta * .58;
      for (const { flame, light, phase, scale } of torches) {
        light.intensity = scale * ((night ? 23 : 10) + 2 * Math.sin(time * 9 + phase) + Math.sin(time * 17 + phase));
        fireTime = time + phase;
        flame.update(fireClock);
      }
    }
  };
}
