// Fetches the data files: first what the garden needs, with one progress for everything, then the pictures of the rooms.
import * as THREE from 'three';
import { DATA, TEX } from './files.js';

const total = Object.values(DATA).reduce((a, b) => a + b, 0) + Object.values(TEX).reduce((a, t) => a + (t[2] ? t[1] : 0), 0);
let loaded = 0, report = () => {};
export const onProgress = (f) => { report = f; };

// Connections can break off or stand still: then the download goes on from where it stopped.
const TRIES = 6, STILL = 12000;
async function get(url, size, count) {
  let chunks = [], n = 0, counted = 0;
  for (let failed = 0; ;) {
    const before = n, stop = new AbortController();
    let clock;
    const wind = () => { clearTimeout(clock); clock = setTimeout(() => stop.abort(new Error(`${url}: no data`)), STILL); };
    try {
      wind();
      const r = await fetch(url, { signal: stop.signal, headers: n ? { Range: `bytes=${n}-` } : {} });
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      if (n && !(r.status === 206 && r.headers.get('content-range') === `bytes ${n}-${size - 1}/${size}`)) { chunks = []; n = 0; if (r.status === 206) throw new Error(`${url}: wrong part`); }
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        wind();
        chunks.push(value);
        n += value.length;
        if (count && n > counted) { loaded += Math.min(n, size) - counted; counted = Math.min(n, size); report(loaded / total); }
      }
      if (n !== size) throw new Error(`${url}: ${n} of ${size} bytes`);
      return new Blob(chunks);
    } catch (err) {
      if (n > size) { chunks = []; n = 0; }
      failed = n > before ? 1 : failed + 1;               // progress counts as a new start
      if (failed >= TRIES) throw err;
      console.info('trying again:', err.message);
      await new Promise((f) => setTimeout(f, 400 * 2 ** (failed - 1)));
    } finally { clearTimeout(clock); }
  }
}

// .bin files are packed with gzip
export async function data(name) {
  const blob = await get(name, DATA[name], true);
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export function unpack(buffer) {
  const n = new Uint32Array(buffer, 0, 1)[0], info = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
  let at = 4 + n;
  for (const [k, size] of Object.entries(info.parts)) { info[k] = new Uint8Array(buffer.slice(at, at + size)); at += size; }
  return info;
}

async function image(name, count) {
  const [file, size] = TEX[name], url = URL.createObjectURL(await get(`tex/${file}`, size, count)), img = new Image();
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  return img;
}
// phones have little graphics memory: half-size photo textures there
function half(img) {
  if (img.width < 512) return img;
  const c = document.createElement('canvas');
  c.width = img.width / 2; c.height = img.height / 2;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const small = matchMedia('(pointer: coarse)').matches;
function dab(colour) {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const x = c.getContext('2d');
  if (colour) { x.fillStyle = colour; x.fillRect(0, 0, 1, 1); }
  return c;
}

// A picture that is not needed at once starts as a single point of its mean colour (or transparent) and is filled in by loadRest().
const early = new Map(), later = new Map();
export function preload() {
  for (const [name, t] of Object.entries(TEX)) if (t[2]) early.set(name, image(name, true));
  for (const p of early.values()) p.catch(() => {});       // reported by whoever waits for the picture
}
export async function texture(name, { photo = false, clear = false } = {}) {
  const key = TEX[name][0].replace(/\.\w+$/, '');
  if (early.has(key)) { const img = await early.get(key); return new THREE.Texture(photo && small ? half(img) : img); }
  if (!later.has(key)) later.set(key, { photo, source: new THREE.TextureSource(dab(clear ? null : TEX[key][3])) });
  const t = new THREE.Texture();
  t.source = later.get(key).source;
  return t;
}

export async function loadRest(textures, onStep) {
  const size = (k) => TEX[k][1], all = [...later.keys()].reduce((a, k) => a + size(k), 0);
  const queue = [...later.keys()].sort((a, b) => rank(a) - rank(b));
  let done = 0;
  const worker = async () => {
    for (let k; (k = queue.shift());) {
      const { photo, source } = later.get(k);
      try {
        const img = await image(k);
        const users = [...textures()].filter((t) => t.source === source);
        for (const t of users) t.dispose();                 // the size changes, so the graphics memory is asked for again
        source.data = photo && small ? half(img) : img;
        for (const t of users) t.needsUpdate = true;
      } catch (err) { console.warn(err); }
      done += size(k);
      onStep(done / all);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
}
// far trees first, then the light of the ground floor
const rank = (k) => ['sprites', 'light_EG', 'light_OG', 'light_KG', 'light_DG'].indexOf(k) + 1 || 6;
