import * as THREE from 'three';
import { Water } from '../build/jsm/objects/Water.js';
import Fire from '../libs/util/shaders/fire.js';
import { applySurfaceUVs } from './materials.js';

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

function createLandscape(parent, materials) {
  const cell = 250;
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

  const bark = materials.woodDark;
  const oak = new THREE.MeshPhongMaterial({ color: 0x4c673a, flatShading: true });
  const pine = new THREE.MeshPhongMaterial({ color: 0x254a39, flatShading: true });
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.22, .42, 4.2, 6), bark, 120);
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.7, 1), oak, 60);
  const needles = new THREE.InstancedMesh(new THREE.ConeGeometry(2.25, 5.9, 7), pine, 120);
  for (const batch of [trunks, crowns, needles]) {
    batch.userData.noCollision = batch.userData.noProjectileHit = true;
    batch.castShadow = batch.receiveShadow = true;
    parent.add(batch);
  }
  const tree = new THREE.Object3D();
  const trunkCollider = new THREE.CylinderGeometry(.21, .37, 3.7, 6);
  const invisible = new THREE.MeshBasicMaterial({ visible: false });
  let seed = 91827;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function instance(batch, index, x, y, z, scale, angle) {
    tree.position.set(x, y, z);
    tree.scale.setScalar(scale);
    tree.rotation.y = angle;
    tree.updateMatrix();
    batch.setMatrixAt(index, tree.matrix);
  }
  for (let i = 0; i < 120; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = -220 + random() * 380;
    let x = side * (133 + random() * 61);
    if (i < 30) x = side * (7 + random() * 18);
    const treeZ = i < 30 ? -130 - random() * 88 : z;
    const scale = .72 + random() * .7;
    const angle = random() * Math.PI * 2;
    instance(trunks, i, x, .20 + 2.1 * scale, treeZ, scale, angle);
    const collider = new THREE.Mesh(trunkCollider, invisible);
    collider.position.set(x, .20 + 1.85 * scale, treeZ);
    collider.scale.setScalar(scale);
    parent.add(collider);
    if (i % 4 < 2) {
      instance(crowns, Math.floor(i / 4) * 2 + i % 2, x, 4.9 * scale, treeZ, scale, angle);
    } else {
      const slot = (Math.floor(i / 4) * 2 + i % 2) * 2;
      instance(needles, slot, x, 4.85 * scale, treeZ, scale, angle);
      instance(needles, slot + 1, x, 6.6 * scale, treeZ, scale * .72, angle);
    }
  }
  applySurfaceUVs(parent);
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
  const water = new Water(new THREE.PlaneGeometry(250, 250), {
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
  const positions = [
    [-4, 2.0, -48], [4, 2.0, -48],
    ...castle.torchAnchors,
    ...portal.pedestals.map(({ group }) => [group.position.x, 2.0, portal.root.position.z + group.position.z + .48])
  ];
  const handle = new THREE.CylinderGeometry(.056,.10,.78,8);
  const cup = new THREE.CylinderGeometry(.15,.075,.15,9);
  const torches = positions.map(([x,y,z], index) => {
    const group = new THREE.Group();
    group.position.set(x,y,z);
    scene.add(group);
    const stick = new THREE.Mesh(handle, castle.materials.woodDark);
    stick.position.y = -.35;
    const rim = new THREE.Mesh(cup, castle.materials.iron);
    rim.position.y = .022;
    const flame = new Fire(fireMap);
    flame.scale.set(.46,.78,.46);
    flame.position.y = .385;
    flame.setFileScale(new THREE.Vector3(1,1.7,1));
    const light = new THREE.PointLight(0xffa355, 16, 8, 2);
    light.position.y = .53;
    group.add(stick, rim, flame, light);
    group.traverse(object => { object.userData.noProjectileHit = true; });
    return { flame, light, phase: index * 2.39 };
  });

  let fireTime = 0;
  const fireClock = { update() {}, getElapsed: () => fireTime };
  return {
    setNight(night) {
      skies[0].visible = !night;
      skies[1].visible = night;
      water.material.uniforms.waterColor.value.set(night ? 0x15313d : 0x365f5a);
      water.material.uniforms.sunColor.value.set(night ? 0x99abd0 : 0xffedd0);
      for (const torch of torches) torch.light.intensity = night ? 20 : 9;
    },
    update(delta, time, camera, night) {
      for (const sky of skies) {
        sky.position.copy(camera.position);
        sky.material.uniforms.time.value = time;
      }
      water.material.uniforms.time.value += delta * .58;
      for (const { flame, light, phase } of torches) {
        light.intensity = (night ? 21 : 9) + 2 * Math.sin(time * 9 + phase) + Math.sin(time * 17 + phase);
        fireTime = time + phase;
        flame.update(fireClock);
      }
    }
  };
}
