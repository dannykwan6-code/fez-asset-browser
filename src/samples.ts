/**
 * Built-in PROCEDURAL SAMPLES — clearly labelled SAMPLE_NOT_FEZ everywhere.
 * They exist only so every function (preview / pairing / comparison /
 * import pipeline) can be proven out of the box before real M009 files
 * arrive. They are not FEZ assets and must never be presented as such.
 */
import * as THREE from 'three';

export interface ModelStats {
  partCount: number;
  vertexCount: number;
  triangleCount: number;
  partNames: string[];
}

export function computeModelStats(root: THREE.Object3D): ModelStats {
  let partCount = 0;
  let vertexCount = 0;
  let triangleCount = 0;
  const partNames: string[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      partCount += 1;
      partNames.push(mesh.name || `part-${partCount}`);
      const pos = mesh.geometry.getAttribute('position');
      if (pos) vertexCount += pos.count;
      const index = mesh.geometry.getIndex();
      triangleCount += index ? index.count / 3 : pos ? pos.count / 3 : 0;
    }
  });
  return { partCount, vertexCount, triangleCount: Math.round(triangleCount), partNames };
}

function mat(color: number, roughness = 0.55, metalness = 0.15): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

/** Stylised capsule character with named parts (head/body/arms/legs/cape). */
export function buildSampleCharacter(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'SAMPLE_character';
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.85, 6, 18), mat(0x3d6fb4));
  body.name = 'body';
  body.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), mat(0xf2c9a0, 0.7, 0));
  head.name = 'head';
  head.position.y = 2.15;
  const helm = new THREE.Mesh(
    new THREE.ConeGeometry(0.4, 0.55, 24, 1, true),
    mat(0xc8a13a, 0.35, 0.7),
  );
  helm.name = 'helm';
  helm.position.y = 2.48;
  const armGeo = new THREE.CapsuleGeometry(0.13, 0.62, 4, 12);
  const armL = new THREE.Mesh(armGeo, mat(0x35598c));
  armL.name = 'arm_left';
  armL.position.set(-0.62, 1.35, 0);
  armL.rotation.z = 0.35;
  const armR = new THREE.Mesh(armGeo, mat(0x35598c));
  armR.name = 'arm_right';
  armR.position.set(0.62, 1.35, 0);
  armR.rotation.z = -0.35;
  const legGeo = new THREE.CapsuleGeometry(0.16, 0.5, 4, 12);
  const legL = new THREE.Mesh(legGeo, mat(0x2c2f3a));
  legL.name = 'leg_left';
  legL.position.set(-0.22, 0.38, 0);
  const legR = new THREE.Mesh(legGeo, mat(0x2c2f3a));
  legR.name = 'leg_right';
  legR.position.set(0.22, 0.38, 0);
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.5, 1, 6), mat(0x7a2436, 0.85, 0));
  cape.name = 'cape';
  cape.position.set(0, 1.25, -0.45);
  cape.rotation.x = 0.12;
  (cape.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 28), mat(0x9aa3ad, 0.3, 0.85));
  shield.name = 'shield';
  shield.position.set(-0.85, 1.15, 0.25);
  shield.rotation.z = Math.PI / 2;
  g.add(body, head, helm, armL, armR, legL, legR, cape, shield);
  return g;
}

/** Stylised long sword with named parts (blade/guard/grip/pommel/gem). */
export function buildSampleSword(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'SAMPLE_sword';
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.09, 0);
  bladeShape.lineTo(0.09, 0);
  bladeShape.lineTo(0.045, 1.55);
  bladeShape.lineTo(0, 1.85);
  bladeShape.lineTo(-0.045, 1.55);
  bladeShape.closePath();
  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(bladeShape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012 }),
    mat(0xd7dde6, 0.35, 0.55),
  );
  blade.name = 'blade';
  blade.position.set(0, 0.55, -0.017);
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.35, 0.012), mat(0x8f9aa8, 0.35, 0.85));
  fuller.name = 'fuller';
  fuller.position.set(0, 1.28, 0.032);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.09, 0.12), mat(0xc8a13a, 0.4, 0.5));
  guard.name = 'guard';
  guard.position.y = 0.5;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.42, 16), mat(0x4a2f22, 0.9, 0));
  grip.name = 'grip';
  grip.position.y = 0.25;
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), mat(0xc8a13a, 0.4, 0.5));
  pommel.name = 'pommel';
  pommel.position.y = 0.0;
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), mat(0xb03060, 0.15, 0.2));
  gem.name = 'gem';
  gem.position.set(0, 0.5, 0.09);
  g.add(blade, fuller, guard, grip, pommel, gem);
  g.position.y = -0.9;
  const wrap = new THREE.Group();
  wrap.add(g);
  wrap.rotation.z = -0.5;
  return wrap;
}

export function buildSampleModel(kind: string): THREE.Group | null {
  if (kind === 'character') return buildSampleCharacter();
  if (kind === 'sword') return buildSampleSword();
  return null;
}

/** Procedural canvas textures (checker / rune). Returns a canvas element. */
export function buildSampleTextureCanvas(kind: string, size = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  if (kind === 'tex-rune') {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1d2b53');
    grad.addColorStop(1, '#3a1d53');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#e8c766';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f4e2a0';
    ctx.font = `bold ${Math.round(size * 0.22)}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('範', size / 2, size / 2);
    ctx.font = `${Math.round(size * 0.07)}px sans-serif`;
    ctx.fillText('SAMPLE', size / 2, size * 0.88);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = size / 2 + Math.cos(a) * size * 0.29;
      const y = size / 2 + Math.sin(a) * size * 0.29;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // checker
    const cells = 8;
    const cell = size / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#d8d8d8' : '#3a3f4a';
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    ctx.fillStyle = '#c0392b';
    ctx.font = `bold ${Math.round(size * 0.09)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('SAMPLE', size / 2, size / 2);
  }
  return canvas;
}

export function sampleTexture(kind: string): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(buildSampleTextureCanvas(kind));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
