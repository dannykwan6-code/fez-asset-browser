/**
 * One 3D viewport: renderer + orbit controls + framing + view presets.
 * Two instances power Comparison Mode. Fresh code for MUSE-06.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type ViewPreset = 'iso' | 'front' | 'side' | 'top';

export class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private content: THREE.Object3D | null = null;
  private raf = 0;
  private disposed = false;
  /** Set by the app for synced-camera comparison. */
  onCameraChange: (() => void) | null = null;
  private suppressSync = false;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x14181f);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 500);
    this.camera.position.set(3.2, 2.2, 4.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.addEventListener('change', () => {
      if (!this.suppressSync) this.onCameraChange?.();
    });

    const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2118, 1.15);
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(4, 6, 3);
    const rim = new THREE.DirectionalLight(0x88aaff, 1.0);
    rim.position.set(-5, 3, -4);
    this.scene.add(hemi, key, rim);

    const grid = new THREE.GridHelper(10, 20, 0x3a4356, 0x232a38);
    grid.position.y = -0.001;
    this.scene.add(grid);

    this.resize();
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  resize(): void {
    const w = Math.max(50, this.container.clientWidth);
    const h = Math.max(50, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setContent(obj: THREE.Object3D | null): void {
    if (this.content) {
      this.scene.remove(this.content);
      disposeObject(this.content);
    }
    this.content = obj;
    if (obj) {
      this.scene.add(obj);
      this.frameObject(obj);
    }
  }

  get hasContent(): boolean {
    return this.content !== null;
  }

  /** Centre + scale-to-fit framing; keeps original proportions. */
  frameObject(obj: THREE.Object3D): void {
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const centre = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z) / 2 || 1;
    // Lift so the base sits on the grid.
    obj.position.y += -box.min.y;
    centre.y += -box.min.y;
    this.controls.target.copy(centre);
    const dist = radius / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.45;
    const dir = new THREE.Vector3(0.75, 0.45, 1).normalize();
    this.camera.position.copy(centre).addScaledVector(dir, Math.max(dist, 1.2));
    this.camera.near = Math.max(0.01, dist / 100);
    this.camera.far = dist * 50 + 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setView(preset: ViewPreset): void {
    const target = this.controls.target.clone();
    const dist = this.camera.position.distanceTo(target) || 4;
    const dirs: Record<ViewPreset, THREE.Vector3> = {
      iso: new THREE.Vector3(0.75, 0.45, 1),
      front: new THREE.Vector3(0, 0.12, 1),
      side: new THREE.Vector3(1, 0.12, 0),
      top: new THREE.Vector3(0.001, 1, 0.001),
    };
    this.camera.position.copy(target).addScaledVector(dirs[preset].normalize(), dist);
    this.controls.update();
  }

  /** Copy another viewer's camera (synced comparison). */
  copyCameraFrom(other: Viewer): void {
    this.suppressSync = true;
    this.camera.position.copy(other.camera.position);
    this.controls.target.copy(other.controls.target);
    this.controls.update();
    this.suppressSync = false;
  }

  setWireframe(on: boolean): void {
    this.content?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = on;
        });
      }
    });
  }

  /** Apply a texture to every mesh material that has a map slot (pairing preview). */
  applyTextureToContent(texture: THREE.Texture | null): void {
    this.content?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          if ('map' in m) {
            const std = m as THREE.MeshStandardMaterial;
            // Pairing preview: texture replaces the tint so it is actually
            // visible (material colour would multiply it dark). Original
            // colour is restored when the pairing is removed.
            if (texture) {
              if (std.userData.origColor === undefined) {
                std.userData.origColor = std.color.getHex();
              }
              std.color.setHex(0xffffff);
            } else if (std.userData.origColor !== undefined) {
              std.color.setHex(std.userData.origColor);
            }
            std.map = texture;
            m.needsUpdate = true;
          }
        });
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}

/** A flat preview plane for texture entries (correct aspect, repeat 1×1). */
export function texturePreviewPlane(texture: THREE.Texture, width: number, height: number): THREE.Group {
  const aspect = width > 0 && height > 0 ? width / height : 1;
  const h = 2.2;
  const w = h * aspect;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
  );
  plane.name = 'texture-preview';
  plane.position.y = h / 2 + 0.05;
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x2c3444, roughness: 0.6 }),
  );
  frame.name = 'texture-frame';
  frame.position.set(0, h / 2 + 0.05, -0.03);
  const group = new THREE.Group();
  group.add(frame, plane);
  return group;
}
