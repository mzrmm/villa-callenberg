// Neighbouring houses, far meadows and the sky. Their light is already calculated per corner.
import * as THREE from 'three';
import { markPlain } from './doc.js';

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function makeSurround(info) {
  const group = new THREE.Group(), buf = bytes(info.data).buffer;
  const part = (Type, [at, n]) => new Type(buf, at, n);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const shapes = Object.fromEntries(Object.entries(info.types).map(([k, t]) => [k, {
    pos: part(Int16Array, t.pos), mat: part(Uint8Array, t.mat), tri: part(Uint16Array, t.tri), palette: t.palette,
  }]));
  for (const h of info.houses) {
    const s = shapes[h.type], lit = part(Uint8Array, h.light), n = s.mat.length, g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3), c = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) {
      const paint = s.palette[s.mat[i]], sun = lit[i * 2] / 255, open = lit[i * 2 + 1] / 255;
      for (let k = 0; k < 3; k++) {
        p[i * 3 + k] = s.pos[i * 3 + k] / 1000;
        c[i * 3 + k] = 255 * Math.min(1, paint[k] * (sun * info.sun[k] + open * info.sky[k])) ** (1 / 2.2);
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
    g.setIndex(new THREE.BufferAttribute(s.tri, 1));
    const m = new THREE.Mesh(g, material);
    m.position.fromArray(h.at);
    m.rotation.y = h.turn;
    group.add(m);
  }
  // the two houses next door also stop a visitor
  group.updateMatrixWorld(true);
  const walls = group.children.slice().sort((a, b) => a.position.lengthSq() - b.position.lengthSq()).slice(0, 2).map((m) => {
    const g = m.geometry.clone().deleteAttribute('color').toNonIndexed().applyMatrix4(m.matrixWorld);
    return g.attributes.position.array;
  });
  group.userData.walls = walls;
  const land = new THREE.BufferGeometry(), f = info.land;
  land.setAttribute('position', new THREE.BufferAttribute(part(Float32Array, f.pos), 3));
  land.setAttribute('color', new THREE.BufferAttribute(part(Uint8Array, f.col), 3, true));
  land.setIndex(new THREE.BufferAttribute(part(Uint32Array, f.tri), 1));
  group.add(new THREE.Mesh(land, material));
  // colours are stored with a curve, so that 8 bit are enough
  material.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= pow(vColor.rgb, vec3(2.2));');
  };
  markPlain(material);
  return group;
}

// The photographed sky covers the upper half and a little below the horizon. It ignores the exposure, so windows stay readable from inside.
export function makeSky(photo) {
  photo.generateMipmaps = false;
  photo.minFilter = THREE.LinearFilter;
  photo.wrapS = THREE.RepeatWrapping;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { photo: { value: photo } },
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D photo; varying vec3 d; void main() {
      vec3 n = normalize(d);
      float u = 1.0 - atan(-n.z, n.x) / 6.2831853, v = 0.5 - asin(clamp(n.y, -1.0, 1.0)) / 3.14159265;
      gl_FragColor = vec4(texture2D(photo, vec2(u, 1.0 - min(v / 0.5625, 0.995))).rgb, 1.0);
    }`,
  }));
  return sky;
}
