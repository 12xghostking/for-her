import * as THREE from 'three';

export interface CameraTargetState {
  x: number;
  y: number;
  z: number;
  /** Subtle breathing drift when at full portrait view. */
  driftYaw: number;
  driftPitch: number;
}

/**
 * Perspective camera (fov 45°). Smoothly pans & dollies between the full portrait
 * view (z ~ 4.45) and an intimate macro close-up on any clicked word (z ~ 0.68).
 */
export class SceneCamera {
  readonly camera: THREE.PerspectiveCamera;
  private lookTarget = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(45, Math.max(0.2, aspect), 0.05, 40);
    this.camera.position.set(0, 0.05, 4.45);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = Math.max(0.2, width / Math.max(1, height));
    this.camera.updateProjectionMatrix();
  }

  update(state: CameraTargetState): void {
    const z = Math.min(6.2, Math.max(0.45, state.z));
    const dx = Math.sin(state.driftYaw) * z;
    const dy = Math.sin(state.driftPitch) * z * 0.68;

    this.lookTarget.set(state.x, state.y, 0);
    this.camera.position.set(state.x + dx, state.y + dy, z);
    this.camera.lookAt(this.lookTarget);
    this.camera.updateMatrixWorld();
  }
}
