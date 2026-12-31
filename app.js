import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { makePlants } from './plants.js';
import { makeSky, makeSurround } from './surround.js';
import { MeshBVH } from 'three-mesh-bvh';
import { Walker, doorDistance } from './walker.js';
import { markable } from './doc.js';
import { ROOMS } from './rooms.js';
import * as ui from './ui.js';
import { LIGHT } from './files.js';
import { data, loadRest, onProgress, preload, texture, unpack } from './load.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;

// Model axes: x along the street front, y up, z = minus the depth of the house. Yaw 0 looks along -z.
const PLACES = { garden: { at: [-2.6, -2.3, 4.5], look: [0.3, 1.8, -6.6] } };
for (const r of ROOMS) PLACES[r.id] = r;
const WALK = 1.7, RUN = 3.6;

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const EXPOSURE = { outside: 0.85, inside: 2.3 };     // the eye adapts when entering the house
renderer.toneMappingExposure = EXPOSURE.outside;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc2cad6, 90, 900);
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 900);
camera.rotation.order = 'YXZ';
scene.add(camera);

let sky;

let walker, eye = 1.6, doors = [], solid, walking = false, yaw = 0, pitch = 0, eyeY = 0, orbit = 2.4;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register((parser) => {
  parser.textureLoader = { load: (url, done, _, fail) => texture(url.split('/').pop(), { photo: true }).then(done, fail) };
  return { name: 'own-pictures' };
});
const bar = (share) => {
  $('bar').style.width = `${Math.round(share * 100)}%`;
  $('load').textContent = `${ui.t('loading')}, ${Math.round(share * 100)} %`;
};
async function load() {
  onProgress((share) => bar(0.02 + share * 0.94));
  bar(0.02);
  preload();
  const maps = {}, zones = LIGHT.zones.map(async (z) => {
    const t = maps[z] = await texture(`light_${z}`);
    t.flipY = false; t.channel = 1; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  });
  const [house, plants, around, sheet, pictures, photo] = await Promise.all([
    data('house.bin'), data('plants.bin'), data('surround.bin'), texture('leaves'), texture('sprites', { clear: true }), texture('sky'), ...zones]);
  $('bar').style.width = '97%';
  $('load').textContent = ui.t('building');
  await new Promise((r) => setTimeout(r, 30));            // let the text appear before the computing starts
  for (const t of [sheet, pictures, photo]) t.needsUpdate = true;
  sky = makeSky(photo);
  const surround = makeSurround(unpack(around)), plant = unpack(plants);
  scene.add(sky, surround);
  await MeshoptDecoder.ready;
  const cards = new Uint8Array(plant.count * plant.stride);
  MeshoptDecoder.decodeVertexBuffer(cards, plant.count, plant.stride, plant.cards);
  plant.cards = cards;
  start(await loader.parseAsync(house, ''), LIGHT, maps, makePlants(plant, sheet, pictures), surround.userData.walls);
  const used = () => {
    const all = new Set([pictures, ...Object.values(maps)]);
    scene.traverse((o) => { if (o.material?.map) all.add(o.material.map); });
    return all;
  };
  await loadRest(used, (share) => { $('rest').textContent = `${ui.t('rest')}, ${Math.round(share * 100)} %`; });
  $('rest').hidden = true;
  document.body.dataset.complete = '1';
}
load().catch((err) => {
  console.error(err);
  $('load').textContent = ui.t('failed');
});

// The light is already calculated: large faces take it from an image per zone, ornament from its corner points.
function bakedMaterial(old, zone, light, maps) {
  const name = old.name.replace(/^w_/, '');
  const m = new THREE.MeshBasicMaterial({ name, map: old.map, color: old.color, side: old.side });
  if (m.map) m.map.anisotropy = 8;
  if (name === 'Dachziegel_First') m.color.setRGB(0.095, 0.125, 0.163);      // ridge in the blue-grey of the roof tiles
  if (name === 'Glas') {
    m.color.setRGB(0.05, 0.07, 0.08); m.transparent = true; m.opacity = 0.16; m.depthWrite = false;
  } else if (name === 'Opalglas_Lampe') {
    m.color.setRGB(1.5, 1.25, 0.9);
  } else if (name === 'Spiegel') {
    m.color.setRGB(0.10, 0.11, 0.10);
  } else if (name === 'Vorhang') {
    m.vertexColors = true;          // cloth lets light through; folds() shades it
  } else if (zone === 'vc') {
    m.vertexColors = true;          // stored with a curve and 8 bit
    m.color.multiplyScalar(light.max.vc);
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= pow(vColor.rgb, vec3(2.2)) + 0.005;');
    };
  } else {
    m.lightMap = maps[zone];
    m.lightMapIntensity = Math.PI * light.max[zone];
  }
  if (name === 'Ziegel_Schornstein') { m.color.setScalar(zone === 'vc' ? light.max.vc : 1); darkStone(m, false); }
  if (name === 'Sandstein') darkStone(m, true);
  return markable(m);
}

// Chimneys of dark stone, as on the old photos: blocks drawn from the position. The caps belong to the sandstone parts and are found by their place.
const STACKS = [[2.5, -5.67], [6.71, -5.69], [3.07, -9.78]];
function darkStone(m, caps) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.vertexShader = 'varying vec3 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = (modelMatrix * vec4(position, 1.0)).xyz;');
    const where = caps ? `vAt.y > 13.6 && (${STACKS.map(([x, z]) => `(abs(vAt.x - ${x.toFixed(2)}) < 0.6 && abs(vAt.z + ${(-z).toFixed(2)}) < 0.42)`).join(' || ')})` : 'true';
    s.fragmentShader = `varying vec3 vAt;
      float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float cloud(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f); return mix(mix(grain(i), grain(i + vec2(1, 0)), f.x), mix(grain(i + vec2(0, 1)), grain(i + 1.0), f.x), f.y); }
      ` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (${where}) {
        vec3 n = abs(cross(dFdx(vAt), dFdy(vAt)));
        vec2 p = vec2(n.x > n.z ? vAt.z : vAt.x, vAt.y);
        float row = floor(p.y / 0.19), at = p.x / 0.36 + 0.5 * mod(row, 2.0) + 0.2 * grain(vec2(row, 3.0));
        vec2 e = vec2(min(fract(at), 1.0 - fract(at)) * 0.36, min(fract(p.y / 0.19), 1.0 - fract(p.y / 0.19)) * 0.19);
        float w = max(fwidth(p.x) + fwidth(p.y), 0.004), joint = ${caps ? '0.0' : '(1.0 - smoothstep(0.004, 0.006 + w, min(e.x, e.y))) * min(1.0, 0.012 / w)'};
        float tone = 0.78 + 0.34 * grain(vec2(floor(at), row)) + 0.30 * (cloud(p * 14.0) - 0.5) + 0.22 * (cloud(p * 55.0) - 0.5);
        diffuseColor.rgb = diffuse * vec3(0.060, 0.063, 0.070) * ${caps ? '1.15 * (0.6 + 0.4 * tone)' : 'tone'} * (1.0 - 0.45 * joint);
      }`);
  };
}

// Curtains: brightness from the direction of each fold instead of calculated light.
function folds(g) {
  g.computeVertexNormals();
  const n = g.attributes.normal, c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) c.fill(0.2 + 0.24 * Math.abs(n.getX(i) * 0.8 + n.getZ(i) * 0.6), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

function start(gltf, light, maps, plants, neighbours) {
  const solidParts = [], leaves = [], extras = [];
  gltf.scene.updateMatrixWorld(true);
  for (const o of gltf.scene.children.slice()) {
    if (o.userData.hinge) (o.name.endsWith('_v') ? extras : leaves).push(o);
    else if (!o.name.endsWith('_n')) solidParts.push(o);
    const zone = o.userData.kind === 'vc' ? 'vc' : o.userData.zone, made = new Map();
    o.traverse((m) => {
      if (!m.isMesh) return;
      if (!made.has(m.material)) made.set(m.material, bakedMaterial(m.material, zone, light, maps));
      m.material = made.get(m.material);
      if (m.material.name === 'Vorhang') folds(m.geometry);
    });
  }
  scene.add(gltf.scene, plants);

  solid = new MeshBVH(collisionGeometry(solidParts, [plants.userData.trunks, ...neighbours]));
  doors = leaves.map(makeDoor);
  for (const o of extras) doors[leaves.findIndex((l) => l.name === o.name.slice(0, -2))].pivot.attach(o);
  walker = new Walker(solid, doors);

  // handle for the automatic walking test
  window.villa = { walker, doors, solid, PLACES, camera, renderer, scene, THREE, go, toggle, view, draw,
    snap: () => { eyeY = walker.pos.y; for (let i = 0; i < 80; i++) draw(0.05, true); }, EXPOSURE, jump, ui };
  $('load').hidden = $('track').hidden = true;
  $('enter').hidden = $('turn').hidden = false;
  $('enter').focus({ preventScroll: true });
  document.body.dataset.ready = '1';
}

function collisionGeometry(roots, more) {
  const chunks = more.slice();
  let n = more.reduce((sum, c) => sum + c.length, 0);
  for (const root of roots) root.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position, ix = m.geometry.index;
    const out = new Float32Array(ix.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < ix.count; i++) {
      v.fromBufferAttribute(p, ix.getX(i)).applyMatrix4(m.matrixWorld).toArray(out, i * 3);
    }
    chunks.push(out);
    n += out.length;
  });
  const all = new Float32Array(n);
  let at = 0;
  for (const c of chunks) { all.set(c, at); at += c.length; }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(all, 3));
}

function makeDoor(leaf) {
  const { hinge, swing, door, label } = leaf.userData;
  const box = new THREE.Box3().setFromObject(leaf);
  const pivot = new THREE.Group();
  pivot.position.fromArray(hinge);
  scene.add(pivot);
  pivot.updateMatrixWorld(true);
  pivot.attach(leaf);
  // the leaf as a line on the floor, from the hinge to the far corner of its box
  const far = (lo, hi, h) => (Math.abs(lo - h) > Math.abs(hi - h) ? lo : hi);
  let x1 = far(box.min.x, box.max.x, hinge[0]), z1 = far(box.min.z, box.max.z, hinge[2]);
  const w = box.max.x - box.min.x, d = box.max.z - box.min.z;
  let x0 = hinge[0], z0 = hinge[2];
  if (w > 3 * d) z0 = z1 = (box.min.z + box.max.z) / 2;
  else if (d > 3 * w) x0 = x1 = (box.min.x + box.max.x) / 2;
  return { id: door, label, pivot, swing, open: false, angle: 0, x0, z0, x1, z1, y0: box.min.y, y1: box.max.y };
}

// ---- doors -------------------------------------------------------------------------------------
const aim = new THREE.Raycaster();
function doorAt(ndc) {
  aim.setFromCamera(ndc, camera);
  aim.far = 3;
  const hit = aim.intersectObjects(doors.map((d) => d.pivot), true)[0];
  if (!hit) return null;
  const wall = solid.raycastFirst(aim.ray, THREE.DoubleSide);
  if (wall && wall.distance < hit.distance - 0.2) return null;
  return doors.find((d) => d.pivot === hit.object || isInside(hit.object, d.pivot));
}
function isInside(o, root) {
  for (; o; o = o.parent) if (o === root) return true;
  return false;
}
function nearestDoor() {
  const aimed = doorAt(new THREE.Vector2());
  if (aimed) return aimed;
  let best = null, score = 1.5;
  for (const d of doors) {
    if (walker.pos.y + 1 < d.y0 || walker.pos.y + 0.5 > d.y1) continue;
    const s = doorDistance(d, walker.pos);
    const ahead = (s.x * Math.sin(yaw) + s.z * Math.cos(yaw)) / (s.d || 1);   // 1 = straight ahead
    if (s.d < score && (ahead > 0.4 || s.d < 0.4)) { score = s.d; best = d; }
  }
  return best;
}
function toggle(door, force) {
  if (!door) return;
  const group = doors.filter((d) => d.id === door.id), open = force ?? !door.open;
  if (!open && group.some((d) => doorDistance(d, walker.pos).d < 0.32 && Math.abs(walker.pos.y - d.y0) < 1)) return;
  for (const d of group) d.open = open;
}
function swingDoors(dt) {
  for (const d of doors) {
    const goal = d.open ? d.swing : 0;
    if (d.angle === goal) continue;
    const step = 2.6 * dt;
    d.angle += Math.max(-step, Math.min(step, goal - d.angle));
    d.pivot.rotation.y = d.angle;
  }
}

// ---- controls ----------------------------------------------------------------------------------
const keys = new Set(), stick = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if (!walking || $('about').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyE' && !e.repeat) toggle(nearestDoor());
  if (e.code === 'KeyH' && !e.repeat) { home(); return; }
  if (/^(Arrow|Key[WASDE]|Shift)/.test(e.code)) { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

function look(dx, dy, k) {
  yaw -= dx * k;
  pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * k));
}
const canvas = renderer.domElement;
const locked = () => document.pointerLockElement === canvas;
function lock() {
  if (touch || !canvas.requestPointerLock) return;
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* dragging still works */ }
}
document.addEventListener('mousemove', (e) => { if (walking && locked()) look(e.movementX, e.movementY, 0.0021); });

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (!walking || drag) return;
  if (locked()) { toggle(doorAt(new THREE.Vector2())); return; }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = e.clientX; drag.y = e.clientY;
  look(-dx, -dy, touch ? 0.0052 : 0.0036);
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.moved < 8 && e.type === 'pointerup') {
    const d = doorAt(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2));
    if (d) toggle(d); else lock();
  }
  drag = null;
};
canvas.addEventListener('pointerup', drop);
canvas.addEventListener('pointercancel', drop);

const pad = $('stick'), knob = $('knob');
let padId = null;
const steer = (e) => {
  const r = pad.getBoundingClientRect(), m = r.width / 2;
  let x = (e.clientX - r.left - m) / m, y = (e.clientY - r.top - m) / m;
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  stick.x = x; stick.y = y;
  knob.style.transform = `translate(${x * m * 0.6}px, ${y * m * 0.6}px)`;
};
pad.addEventListener('pointerdown', (e) => { padId = e.pointerId; pad.setPointerCapture(padId); steer(e); });
pad.addEventListener('pointermove', (e) => { if (e.pointerId === padId) steer(e); });
for (const t of ['pointerup', 'pointercancel']) {
  pad.addEventListener(t, (e) => {
    if (e.pointerId !== padId) return;
    padId = null; stick.x = stick.y = 0; knob.style.transform = '';
  });
}

function view(x, y, z) {
  const dx = x - walker.pos.x, dy = y - walker.pos.y - walker.eye, dz = z - walker.pos.z;
  yaw = Math.atan2(-dx, -dz);
  pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
function jump(p) {
  walker.place(...p.at);
  eyeY = walker.pos.y;
  view(...p.look);
}
const go = (name) => jump(PLACES[name]);
ui.connect({ jump, places: PLACES, walking: () => walking, release: () => { keys.clear(); if (locked()) document.exitPointerLock(); } });
ui.setLang(ui.language());
$('enter').addEventListener('click', () => {
  walking = true;
  camera.clearViewOffset();
  document.body.classList.add('walking');
  document.body.classList.toggle('touch', touch);
  go('garden');
  lock();
});
$('homeButton').addEventListener('click', home);
function home() {
  walking = false;
  if (locked()) document.exitPointerLock();
  keys.clear();
  drag = padId = null; stick.x = stick.y = 0; knob.style.transform = '';
  ui.closePanels();
  document.body.classList.remove('walking', 'touch');
  $('enter').focus({ preventScroll: true });
}

// ---- start page: turning around the house ------------------------------------------------------
const FASTEST = 0.05, TURN = 2 * Math.PI;                 // radians per second
let speed = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1, held = false;
function showTurn() {
  const deg = Math.round(orbit / TURN * 360);
  if (!held) $('angle').value = deg;
  $('angleText').textContent = `${deg}°`;
}
function showSpeed() {
  $('speed').value = speed * 100;
  $('speedText').textContent = `${Math.round(speed * 100)} %`;
}
$('angle').addEventListener('input', () => { orbit = $('angle').value / 360 * TURN; showTurn(); });
$('angle').addEventListener('pointerdown', () => { held = true; });
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, () => { held = false; });
$('speed').addEventListener('input', () => { speed = $('speed').value / 100; showSpeed(); });
showSpeed();
$('door').addEventListener('click', () => { toggle(nearestDoor()); $('door').blur(); });

// ---- loop --------------------------------------------------------------------------------------
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 0.8 ? 80 : 68;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

function walk(dt) {
  const on = (...c) => c.some((k) => keys.has(k));
  let f = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - stick.y;
  let s = (on('KeyD') ? 1 : 0) - (on('KeyA') ? 1 : 0) + stick.x;
  const turn = (on('ArrowLeft') ? 1 : 0) - (on('ArrowRight') ? 1 : 0);
  yaw += turn * 1.7 * dt;
  const l = Math.hypot(f, s);
  if (l > 1) { f /= l; s /= l; }
  if (l > 0.05) {
    const v = (on('ShiftLeft', 'ShiftRight') ? RUN : WALK) * dt;
    walker.move((-Math.sin(yaw) * f + Math.cos(yaw) * s) * v, (-Math.cos(yaw) * f - Math.sin(yaw) * s) * v);
  }
}
function draw(dt, still) {
  if (walker) swingDoors(dt);
  if (walking) {
    walk(dt);
    eyeY += (walker.pos.y - eyeY) * Math.min(1, dt * 11);     // climb stairs smoothly
    eye += (walker.eye - eye) * Math.min(1, dt * 9);
    camera.position.set(walker.pos.x, eyeY + eye, walker.pos.z);
    camera.rotation.set(pitch, yaw, 0);
    const p = walker.pos, inside = p.x > 0.2 && p.x < 11.3 && p.z < -0.2 && p.z > -14.2;
    const goal = inside ? EXPOSURE.inside : EXPOSURE.outside;
    renderer.toneMappingExposure += (goal - renderer.toneMappingExposure) * Math.min(1, dt * 1.8);
    const d = nearestDoor();
    $('door').hidden = !d;
    if (d) $('door').firstElementChild.textContent = ui.doorText(d);
    ui.locate(walker.pos, yaw);
  } else {
    renderer.toneMappingExposure = EXPOSURE.outside;
    if (!held && speed) orbit = (orbit + dt * FASTEST * speed) % TURN;
    showTurn();
    // circle the house and keep it in the part of the screen that the start panel leaves free
    const w = innerWidth, h = innerHeight, small = w <= 700, r = small ? 36 : 29;
    camera.setViewOffset(w, h, small ? 0 : -Math.min(430, w) / 2, small ? h * 0.27 : 0, w, h);
    camera.position.set(5.5 + Math.cos(orbit) * r, 10, -7 + Math.sin(orbit) * r);
    camera.lookAt(5.5, 4.5, -7);
  }
  sky?.position.copy(camera.position);
  if (!still) renderer.render(scene, camera);
}
let last = 0;
renderer.setAnimationLoop((t) => {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  draw(dt);
});
