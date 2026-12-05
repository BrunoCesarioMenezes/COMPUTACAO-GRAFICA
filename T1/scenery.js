import * as THREE from 'three';
import { GLTFLoader } from '../build/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from '../build/jsm/utils/BufferGeometryUtils.js';

export async function loadScenery(manager) {
  const loader = new GLTFLoader(manager);
  const load = async name => {
    const { scene } = await loader.loadAsync(new URL(`./assets/scenery/${name}.glb`, import.meta.url).href);
    scene.updateMatrixWorld(true);
    return scene;
  };
  const [pine, maple, torch] = await Promise.all([
    load('pine_tree_low-poly'), load('maple_tree'), load('torch')
  ]);

  // Com o recorte alfa, a folhagem escreve profundidade normalmente nas instâncias.
  pine.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.material.transparent = false;
    mesh.material.alphaTest = .35;
    mesh.material.depthWrite = true;
  });

  // A exportação deixou o fundo das folhas opaco. O canal verde do mapa
  // empacotado separa as folhas da margem da textura.
  const materials = new Set();
  maple.traverse(mesh => {
    if (mesh.isMesh && mesh.material.name === 'sugar_maple_leaf') materials.add(mesh.material);
  });
  for (const material of materials) {
    material.alphaMap = material.roughnessMap;
    material.alphaTest = .40;
    material.side = THREE.DoubleSide;
    material.roughness = .95;
    material.metalness = 0;
    material.emissiveIntensity = .12;
  }

  return {
    pine: combineParts(pine),
    maple: combineParts(maple, mesh => /^sugar_maple_/.test(mesh.material.name)),
    // A chama do GLB é uma imagem plana. A chama animada do jogo usa o mesmo suporte.
    torch: combineParts(torch, mesh => /torch_torch/.test(mesh.name))
  };
}

function combineParts(model, include = () => true) {
  const batches = new Map();
  model.traverse(mesh => {
    if (!mesh.isMesh || !include(mesh)) return;

    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    source.applyMatrix4(mesh.matrixWorld);
    const geometry = new THREE.BufferGeometry();
    // O bordo é composto por milhares de primitivas. Todos os lotes usam o
    // mesmo layout para unir peças originalmente exportadas com atributos extras.
    for (const name of ['position', 'normal', 'uv']) geometry.setAttribute(name, source.getAttribute(name));
    const { material } = mesh;
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  });

  if (!batches.size) throw new Error(`Modelo de cenário vazio: ${model.name}`);
  const bounds = new THREE.Box3();
  const parts = Array.from(batches, ([material, sources]) => {
    const geometry = mergeGeometries(sources);
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox);
    return { geometry, material };
  });
  return { parts, bounds };
}

export function addSceneryInstances(parent, model, transforms, name, castShadow = false) {
  for (const { geometry, material } of model.parts) {
    const batch = new THREE.InstancedMesh(geometry, material, transforms.length);
    transforms.forEach((transform, index) => batch.setMatrixAt(index, transform));
    batch.name = name;
    batch.castShadow = castShadow;
    batch.receiveShadow = true;
    batch.userData.noCollision = batch.userData.noProjectileHit = true;
    parent.add(batch);
  }
}
