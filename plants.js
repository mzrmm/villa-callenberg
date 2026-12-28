// Garden plants: every leaf cluster is one small textured card, drawn in a single call.
import * as THREE from 'three';
import { markable, markShader } from './doc.js';

const CONIFERS = [[5.6, 5.0], [15.0, -3.8]];      // the two trunks whose place the old photos show
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function makePlants(info, sheet, pictures) {
  const group = new THREE.Group();
  const raw = bytes(info.cards), n = info.count, step = info.stride / 2;
  const u16 = new Uint16Array(raw.buffer), i16 = new Int16Array(raw.buffer);
  const place = new Uint16Array(n * 3), kind = new Float32Array(n), u = new Int16Array(n * 3), v = new Int16Array(n * 3), col = new Uint8Array(n * 3), photo = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = i * step;
    for (let k = 0; k < 3; k++) {
      place[i * 3 + k] = u16[s + k];
      u[i * 3 + k] = i16[s + 4 + k];
      v[i * 3 + k] = i16[s + 8 + k];
      col[i * 3 + k] = raw[i * info.stride + 24 + k];
    }
    kind[i] = u16[s + 3];
    photo[i] = u16[s + 7] ? 3 : 4;         // the two big conifers are on the old photos
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n;
  g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(place, 3, true));
  g.setAttribute('aU', new THREE.InstancedBufferAttribute(u, 3, true));
  g.setAttribute('aV', new THREE.InstancedBufferAttribute(v, 3, true));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3, true));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
  g.setAttribute('aPhoto', new THREE.InstancedBufferAttribute(photo, 1));
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.anisotropy = 4;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      sheet: { value: null }, lo: { value: new THREE.Vector3(...info.lo) },
      size: { value: new THREE.Vector3(...info.hi).sub(new THREE.Vector3(...info.lo)) }, axis: { value: info.axis },
    }]),
    vertexShader: `
      attribute vec3 aPlace, aU, aV, aCol; attribute float aKind, aPhoto; varying float vPhoto;
      uniform vec3 lo, size; uniform float axis;
      varying vec2 vUv; varying vec3 vCol;
      #include <fog_pars_vertex>
      void main() {
        vec2 cell = vec2(mod(aKind, 4.0), 1.0 - floor(aKind / 4.0));
        vUv = (cell + 0.5 + position.xy * 0.492) * vec2(0.25, 0.5);
        vCol = pow(aCol, vec3(2.2)); vPhoto = aPhoto;
        vec4 mvPosition = modelViewMatrix * vec4(lo + aPlace * size + (aU * position.x + aV * position.y) * axis, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D sheet; varying vec2 vUv; varying vec3 vCol; varying float vPhoto;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 t = texture2D(sheet, vUv);
        float a = (t.a - 0.42) / max(fwidth(t.a), 0.0001) + 0.5;
        if (a < 0.05) discard;
        gl_FragColor = vec4(vCol * (t.g * 1.9), clamp(a, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.sheet.value = sheet;
  markShader(m, 'vPhoto');
  const cards = new THREE.Mesh(g, m);
  cards.frustumCulled = false;
  group.add(cards);

  const w = bytes(info.wood), count = w.length / 16, f = new Float32Array(w.buffer), p = new Float32Array(count * 3), c = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      p[i * 3 + k] = f[i * 4 + k];
      c[i * 3 + k] = (w[i * 16 + 12 + k] / 255) ** 2.2;
    }
  }
  const wood = new THREE.BufferGeometry(), known = new Float32Array(count).fill(4);
  for (let i = 0; i < count; i++) if (CONIFERS.some(([x, z]) => Math.hypot(p[i * 3] - x, p[i * 3 + 2] - z) < 0.8)) known[i] = 3;
  wood.setAttribute('_beleg', new THREE.BufferAttribute(known, 1));
  wood.setAttribute('position', new THREE.BufferAttribute(p, 3));
  wood.setAttribute('color', new THREE.BufferAttribute(c, 3));
  group.add(new THREE.Mesh(wood, markable(new THREE.MeshBasicMaterial({ vertexColors: true }))));
  group.add(farPlants(info, pictures));
  group.userData.trunks = p;
  return group;
}

// Woods and distant gardens: one upright picture per plant, chosen from eight directions of view.
function farPlants(info, sheet) {
  const raw = new Float32Array(bytes(info.far).buffer), n = raw.length / 5, { cols, rows, views, types, gain } = info.sprites;
  const size = Object.values(types).sort((a, b) => a.row - b.row).map((t) => t.size);
  const at = new Float32Array(n * 4), kind = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [x, y, z, scale, row] = raw.subarray(i * 5, i * 5 + 5);
    at.set([x, y, z, scale * size[row]], i * 4);
    kind.set([row, 0.82 + 0.36 * ((i * 0.618034) % 1)], i * 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = n;
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 2));
  sheet.colorSpace = THREE.NoColorSpace;
  sheet.anisotropy = 4;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { sheet: { value: null }, grid: { value: new THREE.Vector3(cols, rows, views) }, gain: { value: gain } }]),
    vertexShader: `
      attribute vec4 aAt; attribute vec2 aKind;
      uniform vec3 grid; varying vec2 vA, vB; varying float vMix, vTone;
      #include <fog_pars_vertex>
      vec2 cell(float k, vec2 p) {
        float n = aKind.x * grid.z + mod(k, grid.z);
        return vec2(mod(n, grid.x) + p.x, grid.y - 1.0 - floor(n / grid.x) + p.y) / grid.xy;
      }
      void main() {
        vec2 to = cameraPosition.xz - aAt.xz; to /= max(length(to), 0.001);
        float k = mod(atan(-to.y, to.x) / 6.2831853 * grid.z + grid.z, grid.z);
        vec2 p = vec2(position.x + 0.5, position.y) * 0.985 + 0.0075;
        vA = cell(floor(k), p); vB = cell(floor(k) + 1.0, p); vMix = smoothstep(0.35, 0.65, fract(k)); vTone = aKind.y;
        vec3 w = vec3(aAt.x + to.y * position.x * aAt.w, aAt.y + (position.y - 0.012) * aAt.w, aAt.z - to.x * position.x * aAt.w);
        vec4 mvPosition = viewMatrix * vec4(w, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D sheet; uniform float gain; varying vec2 vA, vB; varying float vMix, vTone;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec4 t = mix(texture2D(sheet, vA), texture2D(sheet, vB), vMix);
        float a = (t.a - 0.38) / max(fwidth(t.a), 0.0001) + 0.5;
        if (a < 0.05) discard;
        gl_FragColor = vec4(pow(t.rgb, vec3(2.2)) * gain * vTone, clamp(a, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.sheet.value = sheet;
  markShader(m);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
