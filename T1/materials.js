import * as THREE from 'three';

export function createMaterials(manager) {
  const loader = new THREE.TextureLoader(manager);
  function texture(path, color = true) {
    const map = loader.load(new URL('../assets/textures/' + path, import.meta.url).href);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.anisotropy = 4;
    return map;
  }

  const stone = texture('displacement/rockWall_original.jpg');
  const relief = texture('displacement/rockWall_Normal.jpg', false);
  const planks = texture('floorWood.jpg');
  const metal = texture('darkcement.jpg');
  const grass = texture('grass.jpg');
  const sand = texture('sand.jpg');
  function surface(map, color, tile, extra = {}) {
    const material = new THREE.MeshPhongMaterial({ map, color, shininess: 8, ...extra });
    material.userData.tile = tile;
    return material;
  }
  function masonry(color) {
    return surface(stone, color, 2.45, { normalMap: relief, normalScale: new THREE.Vector2(0.8, 0.8) });
  }

  return {
    stone: masonry(0xd3c9b4), stoneLight: masonry(0xf6e9d0), stoneDark: masonry(0x928b7e),
    opening: masonry(0x635b50),
    wood: surface(planks, 0xc28e62, 2.4, { bumpMap: planks, bumpScale: 0.08 }),
    woodDark: surface(planks, 0x876044, 2.4, { bumpMap: planks, bumpScale: 0.08 }),
    iron: surface(metal, 0x858e96, 1.4, { shininess: 45, specular: 0x9b9c9a }),
    grass: surface(grass, 0xa9ad82, 5), grassDark: surface(grass, 0x87946b, 5),
    sand: surface(sand, 0xd3b68a, 4)
  };
}

// Projection in model units keeps bricks the same size on walls and CSG cuts.
export function applySurfaceUVs(root) {
  root.updateWorldMatrix(true, true);
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const local = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  root.traverse(mesh => {
    const tile = mesh.material?.userData.tile;
    if (!mesh.isMesh || !tile) return;
    const { position, normal: normals, uv } = mesh.geometry.attributes;
    if (!uv || !normals) return;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    const csgCylinder = mesh.userData.textureCylinder;
    const cylinder = mesh.geometry.type === 'CylinderGeometry' ? mesh.geometry.parameters : null;
    for (let i = 0; i < position.count; i++) {
      local.fromBufferAttribute(position, i);
      point.copy(local).applyMatrix4(mesh.matrixWorld);
      normal.fromBufferAttribute(normals, i);
      if (cylinder && Math.abs(normal.y) < 0.8) {
        const circumference = Math.PI * (cylinder.radiusTop + cylinder.radiusBottom);
        uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(circumference / tile)), point.y / tile);
        continue;
      }
      if (csgCylinder && Math.abs(normal.y) < .12) {
        const x = local.x - csgCylinder.x;
        const z = local.z - csgCylinder.z;
        if (Math.abs(Math.hypot(x, z) - csgCylinder.radius) < .1 &&
            (x * normal.x + z * normal.z) / csgCylinder.radius > .95) {
          const repeats = Math.round(2 * Math.PI * csgCylinder.radius / tile);
          uv.setXY(i, uv.getX(i) * repeats, point.y / tile);
          continue;
        }
      }
      normal.applyNormalMatrix(normalMatrix);
      const x = Math.abs(normal.x), y = Math.abs(normal.y), z = Math.abs(normal.z);
      if (y >= x && y >= z) uv.setXY(i, point.x / tile, -point.z / tile);
      else if (x >= z) uv.setXY(i, -point.z / tile, point.y / tile);
      else uv.setXY(i, point.x / tile, point.y / tile);
    }
    uv.needsUpdate = true;
  });
}
