// Floor plan, room names, "What is documented?", German and English.
import { FLOORS, ROOMS } from './rooms.js';
import { PLAN } from './plan.js';
import { EVIDENCE, showEvidence } from './doc.js';

const $ = (id) => document.getElementById(id);
const TEXT = {
  lead: ['Gehen Sie durch ein Haus, das 1904 für Sonnenberg bei Wiesbaden entworfen wurde, vom Keller bis unters Dach.', 'Walk through a house designed in 1904 for Sonnenberg near Wiesbaden, from the cellar to the attic.'],
  walk: ['Gehen', 'Walk'], walkKeys: ['W A S D oder Pfeiltasten', 'W A S D or arrow keys'], walkTouch: ['Steuerkreuz unten links', 'Joystick at the bottom left'],
  look: ['Umsehen', 'Look'], lookKeys: ['Maus bewegen oder ziehen', 'Move the mouse, or drag'], lookTouch: ['Irgendwo sonst ziehen', 'Drag anywhere else'],
  doors: ['Türen', 'Doors'], doorsKeys: ['Tür anklicken oder E', 'Click the door or press E'], doorsTouch: ['Tür oder Knopf antippen', 'Tap the door or the button'],
  faster: ['Schneller', 'Faster'], fasterKeys: ['Umschalttaste halten', 'Hold Shift'],
  free: ['Maus lösen', 'Free the mouse'],
  loading: ['Das Haus wird geladen', 'Loading the house'], failed: ['Das Haus konnte nicht geladen werden. Bitte laden Sie die Seite neu.', 'The house could not be loaded. Reload the page to try again.'],
  home: ['Zur Startseite', 'Back to the start page'], angle: ['Drehung', 'Rotation'], speed: ['Tempo', 'Speed'],
  enter: ['Im Garten beginnen', 'Start in the garden'], about: ['Pläne, Fotos, Annahmen', 'Plans, photos, assumptions'],
  note: ['Das Haus folgt den Plänen von 1904. Einrichtung, Farben, Garten und Nachbarschaft sind ergänzt.', 'The house follows the 1904 plans. Furnishing, colours, garden and neighbourhood are added.'],
  building: ['Das Haus wird aufgebaut', 'Building the house'], rest: ['Räume laden noch', 'Rooms still loading'],
  legal: ['Datenschutz', 'Privacy'],
  plan: ['Grundriss', 'Floor plan'], doc: ['Was ist belegt?', 'What is documented?'], garden: ['Garten', 'Garden'], balcony: ['Balkon', 'Balcony'],
  close: ['Schließen', 'Close'], more: ['Mehr zu den Quellen', 'More about the sources'], jump: ['Raum anklicken, um dorthin zu springen.', 'Click a room to jump there.'],
  k1: ['Aus den Plänen', 'From the plans'], k2: ['Raum nach Plan, Oberfläche ergänzt', 'Room from the plans, finish added'], k3: ['Aus Fotos', 'From photos'], k4: ['Ergänzt, ohne Beleg', 'Added, without evidence'],
  onPlan: ['Im Plan', 'On the plan'],
  gardenNote: ['Für den Garten gibt es keinen Plan. Mauer, Pforte und die beiden großen Nadelbäume folgen undatierten Fotos, die später entstanden sind. Alles andere ist ergänzt, auch die Nachbarhäuser. Beim Haus zeigt die Farbe die Form: Putzton und Dachziegel folgen späteren Fotos.', 'There is no plan for the garden. Wall, gate and the two large conifers follow undated photos taken later. Everything else is added, including the neighbouring houses. On the house the colour stands for its shape: plaster colour and roof tiles follow later photos.'],
  balconyNote: ['Lage und Form der Balkone stehen in Grundriss und Ansichten. Beim Balkon am Speisezimmer widersprechen sich zwei Blätter: gebaut ist die Steinbrüstung, das andere zeigt ein Eisengeländer.', 'Position and shape of the balconies are on the plan and the elevations. For the dining-room balcony two sheets disagree: the stone parapet is built here, the other sheet shows an iron railing.'],
};
const DOORS = { door: ['Tür', 'door'], 'front door': ['Haustür', 'front door'], 'balcony door': ['Balkontür', 'balcony door'], 'cellar door': ['Kellertür', 'cellar door'] };
let lang = /^de/i.test(navigator.language || '') ? 0 : 1;
try { lang = +(localStorage.getItem('lang') ?? lang) ? 1 : 0; } catch { /* storage may be blocked */ }
export const t = (k) => TEXT[k][lang];
export const doorText = (d) => {
  const n = (DOORS[d.label] || DOORS.door)[lang];
  return lang ? `${d.open ? 'Close' : 'Open'} ${n}` : `${n} ${d.open ? 'schließen' : 'öffnen'}`;
};

const inside = (o, x, y) => {
  let hit = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    if ((o[i][1] > y) !== (o[j][1] > y) && x < (o[j][0] - o[i][0]) * (y - o[i][1]) / (o[j][1] - o[i][1]) + o[i][0]) hit = !hit;
  }
  return hit;
};
const inHouse = (x, y) => x > 0.2 && x < 11.3 && y > 0.2 && y < 14.2;

let game, floor = 'EG', shown = 'EG', here = null, place = '', marker, planOpen = false, docOpen = false;

export function connect(api) {
  game = api;
  $('planButton').addEventListener('click', () => openPlan(!planOpen));
  $('docButton').addEventListener('click', () => openDoc(!docOpen));
  $('gardenButton').addEventListener('click', () => { game.jump(game.places.garden); $('gardenButton').blur(); });
  $('planClose').addEventListener('click', () => { openPlan(false); $('planButton').focus(); });
  for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => setLang(+b.dataset.lang));
  for (const b of document.querySelectorAll('[data-about]')) b.addEventListener('click', () => { game.release(); $('about').showModal(); });
  $('about').addEventListener('click', (e) => { if (e.target === $('about')) $('about').close(); });
  $('aboutClose').addEventListener('click', () => $('about').close());
  $('floors').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { shown = b.dataset.floor; drawPlan(); $('floors').querySelector(`[data-floor=${shown}]`).focus(); } });
  const pick = (e) => {
    const g = e.target.closest('[data-room]');
    if (!g) return;
    e.preventDefault();
    const r = ROOMS.find((q) => q.id === g.dataset.room);
    game.jump({ at: r.at, look: r.look });
    if (matchMedia('(max-width: 700px)').matches) openPlan(false);
  };
  $('plan').addEventListener('click', pick);
  $('plan').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pick(e); });
  addEventListener('keydown', (e) => {
    if (!game.walking() || $('about').open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') openPlan(!planOpen);
    if (e.code === 'KeyI') openDoc(!docOpen);
  });
}

export const language = () => lang;
export function setLang(n) {
  lang = n;
  try { localStorage.setItem('lang', n); } catch { /* only for this visit then */ }
  document.documentElement.lang = n ? 'en' : 'de';
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t(e.dataset.t);
  for (const e of document.querySelectorAll('[data-label]')) e.setAttribute('aria-label', t(e.dataset.label));
  for (const e of document.querySelectorAll('[data-only]')) e.hidden = +e.dataset.only !== n;
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', +b.dataset.lang === n);
  $('homeButton').title = `${t('home')} (H)`;
  place = '';
  drawPlan();
}

function openPlan(on) {
  planOpen = on;
  document.body.classList.toggle('plan', on);
  $('planPanel').hidden = !on;
  $('planButton').setAttribute('aria-expanded', on);
  if (on) { game.release(); shown = floor; drawPlan(); }
}
export function closePanels() { openPlan(false); openDoc(false); }
function openDoc(on) {
  docOpen = on;
  $('docPanel').hidden = !on;
  $('docButton').setAttribute('aria-pressed', on);
  document.body.classList.toggle('doc', on);
  showEvidence(on);
  place = '';
}

const middle = (o) => {
  // largest free spot for the name: middle of the widest horizontal cut
  let best = [0, 0, 0];
  const ys = o.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  for (let k = 0.3; k <= 0.71; k += 0.1) {
    const y = lo + (hi - lo) * k + 0.001, xs = [];
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) if ((o[i][1] > y) !== (o[j][1] > y)) xs.push(o[i][0] + (y - o[i][1]) / (o[j][1] - o[i][1]) * (o[j][0] - o[i][0]));
    xs.sort((a, b) => a - b);
    const w = xs[xs.length - 1] - xs[0], s = w - Math.abs(k - 0.5) * 0.5;
    if (s > best[2]) best = [(xs[0] + xs[xs.length - 1]) / 2, y, s];
  }
  return best;
};
function drawPlan() {
  const rooms = ROOMS.filter((r) => r.floor === shown);
  $('floors').innerHTML = Object.entries(FLOORS).map(([k, f]) => `<button data-floor="${k}" aria-pressed="${k === shown}">${f.short[lang]}</button>`).join('');
  $('planTitle').textContent = FLOORS[shown].name[lang];
  const label = (r) => {
    if (r.id.startsWith('treppe')) return '';
    const [x, y, w] = middle(r.outline), words = r.names[lang].replace(/,.*/, '').split(' ');
    const lines = r.names[lang].replace(/,.*/, '').length * 0.27 < w - 0.2 ? [words.join(' ')] : words, wide = Math.max(...lines.map((l) => l.length)) * 0.27;
    const size = Math.min(0.5, 0.5 * (w - 0.15) / wide);
    if (size < 0.36) return '';
    return lines.map((l, i) => `<text x="${x.toFixed(2)}" y="${(-y + 0.17 + (i - (lines.length - 1) / 2) * size * 1.1).toFixed(2)}" font-size="${size.toFixed(2)}">${l}</text>`).join('');
  };
  $('plan').innerHTML = `<path class="foot" d="M0 0H9.95V-3.2H11.48V-14.5H4.72V-13.93H0Z"/>${rooms.map((r) => `<g data-room="${r.id}" role="button" tabindex="0" aria-label="${r.names[lang]}"><title>${r.names[lang]}</title><path d="M${r.outline.map(([x, y]) => `${x} ${-y}`).join('L')}Z"/></g>`).join('')}
    <path class="steps" d="${PLAN[shown].steps}"/><path class="walls" fill-rule="evenodd" d="${PLAN[shown].walls}"/>
    <g class="names" aria-hidden="true">${rooms.map(label).join('')}</g><path id="me" d="M0 -.62L.42 .44L0 .2L-.42 .44Z"/>`;
  marker = $('me');
  place = '';
}

export function locate(pos, yaw) {
  const x = pos.x, y = -pos.z;
  let f = 'KG';
  for (const [k, v] of Object.entries(FLOORS)) if (pos.y > v.y - 0.45) f = k;
  let room = ROOMS.find((r) => r.floor === f && inside(r.outline, x, y));
  if (!room && here && inHouse(x, y) && here.floor === f) room = here;     // in a doorway
  const out = !room && !inHouse(x, y), high = out && x > -1 && x < 13.5 && y > -1.6 && y < 14.6 && (pos.y > 3.5 || (pos.y > -0.3 && x > 11.3));
  here = room || null;
  if (out && !high) f = 'EG';
  if (marker) {
    const show = shown === f;
    marker.style.display = show ? '' : 'none';
    marker.setAttribute('transform', `translate(${Math.max(-0.2, Math.min(11.7, x)).toFixed(2)} ${Math.max(-14.7, Math.min(1.1, -y)).toFixed(2)}) rotate(${(-yaw * 57.2958).toFixed(0)})`);
  }
  if (f !== floor) { floor = f; if (planOpen && shown !== f) { shown = f; drawPlan(); } }
  const key = room ? room.id : high ? 'balcony' : out ? 'garden' : f;
  if (key === place) return;
  place = key;
  const name = room ? room.names[lang] : high ? t('balcony') : out ? t('garden') : FLOORS[f].name[lang];
  $('room').textContent = name;
  $('storey').textContent = room ? FLOORS[f].name[lang] : '';
  for (const g of $('plan').querySelectorAll('[data-room]')) g.classList.toggle('now', g.dataset.room === room?.id);
  $('docRoom').textContent = name;
  $('docNote').textContent = room ? room.notes[lang] : high ? t('balconyNote') : out ? t('gardenNote') : '';
  $('docSheet').textContent = room?.plan ? `${t('onPlan')}: „${room.plan}“, ${lang ? 'sheet' : 'Blatt'} ${FLOORS[f].sheet}` : '';
}

EVIDENCE.forEach((c, i) => document.documentElement.style.setProperty(`--k${i + 1}`, c));
