import * as THREE from 'three';

// Manchas em coordenadas de mundo evitam repetir o envelhecimento a cada
// ladrilho da textura. A normal da alvenaria continua sendo amostrada pelo Three.
function limestoneFinish(shader) {
  shader.vertexShader = 'varying vec3 stonePosition;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\nstonePosition = (modelMatrix * vec4(position, 1.0)).xyz;'
  );
  shader.fragmentShader = `
    varying vec3 stonePosition;
    float stoneHash(vec3 p) {
      p = fract(p * .3183099 + .1) * 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float stoneNoise(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      f = f*f*(3.0-2.0*f);
      float a = mix(stoneHash(i), stoneHash(i + vec3(1,0,0)), f.x);
      float b = mix(stoneHash(i + vec3(0,1,0)), stoneHash(i + vec3(1,1,0)), f.x);
      float c = mix(stoneHash(i + vec3(0,0,1)), stoneHash(i + vec3(1,0,1)), f.x);
      float d = mix(stoneHash(i + vec3(0,1,1)), stoneHash(i + vec3(1,1,1)), f.x);
      return mix(mix(a,b,f.y), mix(c,d,f.y), f.z);
    }
  ` + shader.fragmentShader.replace('#include <map_fragment>', `
    vec3 stoneTexel = texture2D(map, vMapUv).rgb;
    float tone = dot(stoneTexel, vec3(.2126,.7152,.0722));
    float patches = stoneNoise(stonePosition * .27) * .64 + stoneNoise(stonePosition * .83) * .36;
    vec3 limestone = mix(vec3(.82,.89,.95), vec3(1.15,1.00,.80), patches);
    vec3 stoneBase = (vec3(.12) + mix(vec3(tone), stoneTexel, .22) * 1.07) * limestone;
    float lowerWall = (1.0 - smoothstep(-.4, 1.9, stonePosition.y)) * smoothstep(.40,.78,patches);
    diffuseColor.rgb *= mix(stoneBase, stoneBase * vec3(.63,.78,.55), lowerWall * .46);
    diffuseColor.rgb *= .90 + .20 * patches;
  `);
}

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
  const dressedStone = texture('cement.jpg');
  const planks = texture('floorWood.jpg');
  const metal = texture('darkcement.jpg');
  const grass = texture('grass.jpg');
  const gravel = texture('Pebbles/Pebbles_002_COLOR.jpg');
  const gravelNormal = texture('Pebbles/Pebbles_002_NRM.jpg', false);
  function surface(map, color, tile, extra = {}) {
    const material = new THREE.MeshPhongMaterial({ map, color, shininess: 8, ...extra });
    material.userData.tile = tile;
    return material;
  }
  function masonry(color) {
    const material = new THREE.MeshStandardMaterial({
      color, map: stone, normalMap: relief, normalScale: new THREE.Vector2(.44, .44), roughness: .91
    });
    material.userData.tile = 1.85;
    material.onBeforeCompile = limestoneFinish;
    return material;
  }

  return {
    stone: masonry(0xf0e7d7), stoneLight: masonry(0xfff6e4), stoneDark: masonry(0xc5b6a3),
    opening: masonry(0x73695e),
    pedestal: surface(dressedStone, 0xd9c8aa, .68, { bumpMap: dressedStone, bumpScale: .034 }),
    pedestalTrim: surface(dressedStone, 0xafa18b, .72, { bumpMap: dressedStone, bumpScale: .026 }),
    wood: surface(planks, 0xb49a83, 2.4, { bumpMap: planks, bumpScale: 0.08 }),
    woodDark: surface(planks, 0x876044, 2.4, { bumpMap: planks, bumpScale: 0.08 }),
    iron: surface(metal, 0x858e96, 1.4, { shininess: 45, specular: 0x9b9c9a }),
    grass: surface(grass, 0xa9ad82, 5), grassDark: surface(grass, 0x87946b, 5),
    sand: surface(gravel, 0xc4ad8a, .72, { normalMap: gravelNormal, normalScale: new THREE.Vector2(.38, .38) })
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
