import * as THREE from 'three';
const doorWorldPosition = new THREE.Vector3();
// Atualiza a animação das portas
export function updateDoors(doors, camera, isOrbitMode, delta, onOpen) {
    const opened = new Set();
    for (const door of doors) {
        const previous = door.target;
        if (isOrbitMode) {
            door.target = door.manualOpen ? 1 : 0;
        } else {
            door.pivot.getWorldPosition(doorWorldPosition);
            const distance = camera.position.distanceTo(doorWorldPosition);
            door.target = distance <= door.triggerDistance ? 1 : 0;
        }

        const id = door.groupId || door;
        if (door.target === 1 && previous !== 1 && !opened.has(id)) {
            opened.add(id);
            onOpen?.();
        }
        door.progress = THREE.MathUtils.damp(door.progress, door.target, 3.1, delta);
        door.pivot.rotation.y = THREE.MathUtils.lerp(
            door.closedAngle,
            door.openAngle,
            door.progress
        );
    }
}

// Abre ou fecha a porta clicada
export function toggleDoorByObject(doors, object) {
  for (const door of doors) {
    if (object === door.panel || object.parent === door.panel) {

      // Portão com duas folhas
      if (door.groupId) {
        const sameGate = doors.filter(d => d.groupId === door.groupId);
        const value = !sameGate.some(d => d.manualOpen);
        sameGate.forEach(d => d.manualOpen = value);
      }
      else {
        door.manualOpen = !door.manualOpen;
      }

      return true;
    }
  }

  return false;
}
