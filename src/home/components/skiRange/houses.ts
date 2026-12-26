/** Every building with a gable roof, from garden chalet to grand hotel: two instanced meshes, windows painted in the shader. */
import * as THREE from 'three';
import { MeshBuilder, litMaterial, type SharedUniforms } from './kit';

export interface HouseSpec {
  x: number;
  /** Ground floor level */
  y: number;
  z: number;
  /** Direction the front gable faces */
  yaw: number;
  width: number;
  depth: number;
  floors: number;
  floorHeight: number;
  /** Ridge height above the eaves */
  rise: number;
  /** Upper storeys and gables */
  timber: number;
  /** Rendered lower storeys: one, or `stone` of them */
  plaster: number;
  stone?: number;
  /** Second ridge across the first, for hotels */
  cross?: boolean;
}

/** Unit walls: x and z in +-0.5, the eaves at y = 1. aTag.x: 1 wall, 2 footing, 3 balcony; aTag.z: 1 on the flanks. */
function wallGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0).color(0xffffff);
  const ring = (y0: number, y1: number) => {
    for (const s of [1, -1]) {
      b.t[2] = 0;
      b.quad3([-0.5 * s, y0, 0.5 * s, 0.5 * s, y0, 0.5 * s, 0.5 * s, y1, 0.5 * s, -0.5 * s, y1, 0.5 * s]);
      b.t[2] = 1;
      b.quad3([0.5 * s, y0, 0.5 * s, 0.5 * s, y0, -0.5 * s, 0.5 * s, y1, -0.5 * s, 0.5 * s, y1, 0.5 * s]);
    }
  };
  b.tag(1);
  ring(0, 1);
  b.tag(2);
  ring(-1.3, 0);
  b.tag(3);
  b.box(0, 0.53, 0.56, 0.94, 0.085, 0.12);
  return b.build();
}

/** Unit roof: eaves of the walls at y = 0, ridge at y = 1. aTag.x: 1 snow, 2 fascia, 3 gable, 4 chimney. */
function roofGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder().frame(0, 0, 0).color(0xffffff);
  const x = 0.61;
  const z = 0.57;
  const lo = -0.22;
  const thick = 0.24;
  for (const s of [1, -1]) {
    const q = (p: number[]) => b.quad3(s > 0 ? p : [p[3], p[4], p[5], p[0], p[1], p[2], p[9], p[10], p[11], p[6], p[7], p[8]]);
    b.tag(1);
    q([s * x, lo + thick, z, s * x, lo + thick, -z, 0, 1 + thick, -z, 0, 1 + thick, z]);
    b.tag(2);
    q([s * x, lo, -z, s * x, lo, z, 0, 1, z, 0, 1, -z]);
    q([s * x, lo, z, s * x, lo, -z, s * x, lo + thick, -z, s * x, lo + thick, z]);
    for (const e of [1, -1]) {
      const f = [0, 1, z * e, s * x, lo, z * e, s * x, lo + thick, z * e, 0, 1 + thick, z * e];
      b.quad3(s > 0 !== e > 0 ? f : [f[3], f[4], f[5], f[0], f[1], f[2], f[9], f[10], f[11], f[6], f[7], f[8]]);
    }
    b.tag(3);
    b.tri3([-0.5 * s, 0, 0.5 * s, 0.5 * s, 0, 0.5 * s, 0, 1, 0.5 * s]);
  }
  b.tag(4);
  b.box(0.2, 1.02, -0.2, 0.1, 0.9, 0.08);
  return b.build();
}

const WALL_FRAGMENT = `
if (vHouse.z < 1.5) {
  float storey = floor(vHouse.y);
  diffuseColor.rgb = storey < vBase.w - 0.5 ? vBase.rgb : diffuseColor.rgb;
  vec2 c = fract(vHouse.xy);
  vec2 w = clamp(vec2(length(vec2(dFdx(vHouse.x), dFdy(vHouse.x))), length(vec2(dFdx(vHouse.y), dFdy(vHouse.y)))), 0.001, 1.0);
  vec2 e0 = smoothstep(vec2(0.27, 0.3) - w * 0.5, vec2(0.27, 0.3) + w * 0.5, c);
  vec2 e1 = smoothstep(vec2(0.73, 0.8) + w * 0.5, vec2(0.73, 0.8) - w * 0.5, c);
  // A balcony rail runs under the windows of the upper storeys
  float rail = (1.0 - smoothstep(0.16, 0.16 + w.y, c.y)) * step(0.5, storey) * (1.0 - smoothstep(0.35, 0.8, w.y));
  diffuseColor.rgb *= 1.0 - rail * 0.5;
  // Single panes up close, an even share of glass once they are smaller than a pixel
  float pane = mix(e0.x * e1.x * e0.y * e1.y, 0.23, smoothstep(0.45, 1.0, max(w.x, w.y)));
  float n = fract(sin(floor(vHouse.x) * 12.99 + storey * 78.23 + vHouse.w * 37.7) * 43758.55);
  float lit = mix(step(0.4, n) * (0.55 + 0.6 * fract(n * 7.3)), 0.5, smoothstep(0.45, 1.0, w.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.085, 0.12), pane);
  totalEmissiveRadiance += vec3(1.0, 0.6, 0.25) * pane * lit * uNight * 1.25;
}`;

export class Houses {
  readonly meshes: THREE.InstancedMesh[] = [];

  constructor(shared: SharedUniforms, list: readonly HouseSpec[]) {
    const walls = wallGeometry();
    const roof = roofGeometry();
    const n = list.length;
    const roofs = list.reduce((k, h) => k + (h.cross ? 2 : 1), 0);
    const cells = new Float32Array(n * 4);
    const base = new Float32Array(n * 4);
    walls.setAttribute('aHouse', new THREE.InstancedBufferAttribute(cells, 4));
    walls.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 4));
    const wallMesh = new THREE.InstancedMesh(
      walls,
      litMaterial(shared, {
        key: 'wall',
        dusk: 0.8,
        vertexPars: 'attribute vec4 aHouse;\nattribute vec4 aBase;\nvarying vec4 vHouse;\nvarying vec4 vBase;',
        vertexColor: `
          vBase = aBase;
          vHouse = vec4(
            aTag.z > 0.5 ? (position.z + 0.5) * aHouse.y : (position.x + 0.5) * aHouse.x, position.y * aHouse.z, aTag.x,
            aHouse.w + aTag.z * 3.7 + (normal.x + normal.z) * 1.3
          );
          if (aTag.x > 2.5) vColor.rgb *= 0.62;
          else if (aTag.x > 1.5) vColor.rgb = vec3(0.24, 0.23, 0.22);`,
        // Bungalows have no balcony
        vertexPosition: 'if (aTag.x > 2.5 && aHouse.z < 1.5) transformed = vec3(0.0, 0.2, 0.0);',
        fragmentPars: 'varying vec4 vHouse;\nvarying vec4 vBase;',
        fragmentColor: WALL_FRAGMENT,
      }),
      n
    );
    const roofMesh = new THREE.InstancedMesh(
      roof,
      litMaterial(shared, {
        key: 'roof',
        dusk: 0.9,
        vertexColor: `
          if (aTag.x < 1.5) vColor.rgb = vec3(0.9, 0.945, 0.985);
          else if (aTag.x < 2.5) vColor.rgb *= 0.55;
          else if (aTag.x > 3.5) vColor.rgb = vec3(0.2, 0.18, 0.17);`,
      }),
      roofs
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    let r = 0;
    list.forEach((h, i) => {
      const height = h.floors * h.floorHeight;
      q.setFromAxisAngle(up, h.yaw);
      wallMesh.setMatrixAt(i, m.compose(p.set(h.x, h.y, h.z), q, s.set(h.width, height, h.depth)));
      wallMesh.setColorAt(i, c.set(h.timber));
      const pitch = h.floorHeight * 1.15;
      cells[i * 4] = Math.max(2, Math.round(h.width / pitch));
      cells[i * 4 + 1] = Math.max(2, Math.round(h.depth / pitch));
      cells[i * 4 + 2] = h.floors;
      cells[i * 4 + 3] = (i * 0.618) % 1;
      c.set(h.plaster).toArray(base, i * 4);
      base[i * 4 + 3] = h.stone ?? 1;
      roofMesh.setMatrixAt(r, m.compose(p.set(h.x, h.y + height, h.z), q, s.set(h.width, h.rise, h.depth)));
      roofMesh.setColorAt(r, c.set(h.timber));
      r += 1;
      if (h.cross) {
        q.setFromAxisAngle(up, h.yaw + Math.PI / 2);
        roofMesh.setMatrixAt(r, m.compose(p, q, s.set(h.depth * 0.42, h.rise * 0.86, h.width * 1.06)));
        roofMesh.setColorAt(r, c.set(h.timber));
        r += 1;
      }
    });
    for (const mesh of [wallMesh, roofMesh]) {
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.meshes.push(mesh);
    }
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}
