/**
 * Rating cards for Ryan, on his own machine only:  npm run rate
 *
 * Shows the coffee, drinks and food places of the baked map one card at a time, and saves each answer straight into
 * cities/bentonville/places_local.json, which the next trail_layers.py run puts on the map. Nothing here is part of the
 * site: the page is never built and the server never runs it.
 *
 * The link it prints works on this computer and on a phone on the same Wi-Fi. It carries a key made fresh on each start,
 * and nothing is read or saved without it.
 *
 * npm run rate -- --check  prints what is saved so far and stops.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { toLat, toLon, toX, toZ } from '../../../shared/geo.ts';
import { loadEnv } from '../../../server/src/core/env.ts';
import { apply, type Baked, clean, type Entry, entryFor, type Guess, guess, type Line, rated, ratingOf, type Rating, spot, twins } from './ratings.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(HERE, '../../..');
loadEnv();
const PORT = +(process.env.RATE_PORT ?? 5180), KEY = process.env.RATE_KEY ?? randomBytes(6).toString('hex');
const LOCAL = process.env.RATE_FILE ?? join(ROOT, 'cities/bentonville/places_local.json');
const TILES = join(process.env.TILES_DIR ? resolve(ROOT, process.env.TILES_DIR) : join(ROOT, 'web/public'), 'city');
const GEO = join(ROOT, '.geo/bentonville'), STREETS = join(GEO, 'streets.json'), LAYERS = join(GEO, 'osm/layers.pkl');
const KINDS = ['coffee', 'drinks', 'food'], KIND_NAMES: Record<string, string> = { coffee: 'Coffee', drinks: 'Brewery or bar', food: 'Food' };
/** the small map on a card reaches this many metres from the place, at most */
const VIEW_MAX = 3000;

// ---------------------------------------------------------------- the baked map
const baked = <T>(name: string): T => {
  const f = join(TILES, 'o', name + '.json.gz');
  if (!existsSync(f)) { console.error(`${f} is missing. Bake the map first (npm run bake), or run trail_layers.py.`); process.exit(1); }
  return JSON.parse(gunzipSync(readFileSync(f)).toString()) as T;
};
const all = baked<{ places: Baked[] }>('places').places;
const trails = baked<{ trails: { n?: string; layer: string; lines: Line[] }[] }>('trails').trails;
const dirt = trails.filter((t) => t.layer.startsWith('mtb-')).flatMap((t) => t.lines), paved = trails.filter((t) => t.layer === 'paved').flatMap((t) => t.lines);

interface Street { n: string; c: number; l: Line; over?: boolean }
interface Town { n: string; x: number; north: number }
function loadStreets(): { streets: Street[]; towns: Town[] } | null {
  const py = join(ROOT, '.geo/venv-world/bin/python');
  if (existsSync(LAYERS) && existsSync(py) && (!existsSync(STREETS) || statSync(STREETS).mtimeMs < statSync(LAYERS).mtimeMs)) { console.log('reading the streets (once after each bake)...'); spawnSync(py, [join(ROOT, 'cities/bentonville/bake/streets.py')], { stdio: 'inherit' }); }
  try { return JSON.parse(readFileSync(STREETS, 'utf8')); } catch { console.log('no streets found, so the cards will not show them or guess at road crossings'); return null; }
}
/** addresses, which the baked places only carry inside their card text */
const addresses = new Map<string, string>();
try { for (const { properties: t } of JSON.parse(readFileSync(join(GEO, 'places.geojson'), 'utf8')).features) { const a = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '); if (t.osm && a) addresses.set(t.osm, a); } } catch { /* the cards do without */ }

/** the parts of a line within `view` metres of the place, relative to it */
function around(p: Baked, l: Line, view: number): Line[] {
  const out: Line[] = []; let cur: Line = [];
  for (let i = 0; i + 3 < l.length; i += 2) {
    const a = [l[i] - p.x, l[i + 1] - p.north], b = [l[i + 2] - p.x, l[i + 3] - p.north];
    const off = Math.min(a[0], b[0]) > view || Math.max(a[0], b[0]) < -view || Math.min(a[1], b[1]) > view || Math.max(a[1], b[1]) < -view;
    if (off) { if (cur.length) out.push(cur); cur = []; } else { if (!cur.length) cur.push(...a); cur.push(...b); }
  }
  if (cur.length) out.push(cur);
  return out.map((q) => q.map(Math.round));
}
function smallMap(p: Baked, view: number) {
  const near = (q: { x: number; north: number }) => Math.max(Math.abs(q.x - p.x), Math.abs(q.north - p.north)) < view;
  return {
    streets: streets.filter((s) => s.c <= (view > 1500 ? 4 : 5)).flatMap((s) => around(p, s.l, view).map((l) => ({ n: s.n, c: s.c, l }))),
    trails: trails.filter((t) => t.layer === 'paved' || t.layer.startsWith('mtb-')).flatMap((t) => t.lines.flatMap((q) => around(p, q, view)).map((l) => ({ n: t.n ?? '', dirt: t.layer !== 'paved', l }))),
    places: all.filter((q) => q !== p && q.named && near(q) && !twins(p, q)).map((q) => ({ n: q.n, x: Math.round(q.x - p.x), north: Math.round(q.north - p.north) })).sort((a, b) => Math.hypot(a.x, a.north) - Math.hypot(b.x, b.north)).slice(0, 30),
  };
}

// ---------------------------------------------------------------- the list
interface Local { places: Entry[] }
// read afresh each time, so an edit made by hand while the cards are open is kept
const read = () => JSON.parse(readFileSync(LOCAL, 'utf8')) as Local;
function write(d: Local) { const tmp = LOCAL + '.tmp'; writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n'); renameSync(tmp, LOCAL); }

const idOf = (p: Baked) => p.osm || `${p.layer}:${p.n}`;
const byId = new Map(all.filter((p) => p.named && KINDS.includes(p.layer ?? '')).map((p) => [idOf(p), p])), cards = [...byId.values()];
const guesses = new Map<string, Guess>();
const sameName = (p: Baked) => all.filter((q) => q.n.toLowerCase() === p.n.toLowerCase()).length;

/** what to type into a map search: the name, the address when known, and the town */
function lookup(p: Baked, addr: string) {
  const town = towns.map((t) => ({ n: t.n, d: Math.hypot(t.x - p.x, t.north - p.north) })).sort((a, b) => a.d - b.d)[0]?.n ?? 'Bentonville';
  return [p.n, addr, town, 'AR'].filter(Boolean).join(' ');
}
function cardOf(p: Baked, L: Entry[]) {
  const id = idOf(p), e = entryFor(L, p), addr = typeof e?.addr === 'string' ? e.addr : addresses.get(id) ?? '';
  return { id, n: p.n, k: p.k, layer: p.layer, addr, search: lookup(p, addr), square: Math.round(Math.hypot(p.x, p.north)), lat: +toLat(-p.north).toFixed(6), lon: +toLon(p.x).toFixed(6), branches: sameName(p), twins: cards.filter((q) => q !== p && twins(p, q)).map(idOf), guess: guesses.get(id), rating: ratingOf(e) };
}
function deck() { const L = read().places; return cards.map((p) => cardOf(p, L)).sort((a, b) => a.square - b.square); }
/** A place of our own (name, kind, lat, lon) that the last bake has not seen yet joins the cards. */
function own(e: Entry): Baked | null {
  if (e.match || e.retire || typeof e.name !== 'string' || !KINDS.includes(String(e.kind)) || typeof e.lat !== 'number' || typeof e.lon !== 'number') return null;
  const p: Baked = { n: e.name, named: true, k: typeof e.what === 'string' ? e.what : KIND_NAMES[String(e.kind)], layer: String(e.kind), x: toX(e.lon), north: -toZ(e.lat), osm: '' };
  if (byId.has(idOf(p))) return null; all.push(p); cards.push(p); byId.set(idOf(p), p); return p;
}
for (const e of read().places) own(e);

/** What the file holds, for whoever wants to be sure. */
function report() {
  const L = read().places, by = (f: (r: Rating) => boolean) => L.filter((e) => f(ratingOf(e))).map((e) => e._name ?? e.name ?? e.match);
  for (const [title, names] of [['Favorites', by((r) => r.pick === 'favorite' && !r.retire)], ['Good stops', by((r) => r.pick === 'yes' && !r.retire)], ['Ruled out', by((r) => r.pick === 'no' && !r.retire)], ['Listed twice, extra one hidden', by((r) => !!r.same)], ['Closed', by((r) => !!r.retire && !r.same)]] as const) if (names.length) console.log(`${title} (${names.length}): ${names.join(', ')}`);
  console.log(`\n${L.filter((e) => rated(ratingOf(e)) && !e.retire).length} places rated, saved in ${LOCAL}`);
}
if (process.argv.includes('--check')) { report(); process.exit(0); }
const { streets, towns } = loadStreets() ?? { streets: [], towns: [] };
const busyRoads = streets.length ? streets.filter((s) => s.c <= 3 && !s.over).map((s) => s.l) : null, think = (p: Baked) => guesses.set(idOf(p), guess(p, dirt, paved, busyRoads)); cards.forEach(think);

// ---------------------------------------------------------------- http
const FONTS: Record<string, string> = {
  '/ui.woff2': '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
  '/serif.woff2': '@fontsource/newsreader/files/newsreader-latin-500-normal.woff2',
};
const json = (res: ServerResponse, status: number, v: unknown) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(v)); };
const keyOk = (k: string | null | undefined) => { const a = Buffer.from(k ?? ''), b = Buffer.from(KEY); return a.length === b.length && timingSafeEqual(a, b); };
async function bodyOf(req: IncomingMessage) { let s = ''; for await (const c of req) { s += c; if (s.length > 4000) throw new Error('too long'); } return JSON.parse(s) as Record<string, unknown>; }

const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? '/', 'http://localhost'), P = u.pathname;
  try {
    // the page and its fonts hold nothing private; the places and the saving need the key
    if (req.method === 'GET' && P === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' }).end(readFileSync(join(HERE, 'cards.html'))); return; }
    if (req.method === 'GET' && FONTS[P]) { res.writeHead(200, { 'content-type': 'font/woff2', 'cache-control': 'max-age=86400' }).end(readFileSync(join(ROOT, 'node_modules', FONTS[P]))); return; }
    if (!keyOk(req.headers['x-key'] as string | undefined)) return json(res, 403, { error: 'Open the link that npm run rate printed.' });
    if (req.method === 'GET' && P === '/deck') return json(res, 200, { places: deck() });
    if (req.method === 'GET' && P === '/map') { const p = byId.get(u.searchParams.get('id') ?? ''), view = Math.min(VIEW_MAX, Math.max(100, Number(u.searchParams.get('view')) || 0)); return p ? json(res, 200, smallMap(p, view)) : json(res, 404, { error: 'no such place' }); }
    // one answer can touch several places: the one rated, and the ones it was listed twice as
    if (req.method === 'POST' && P === '/save') {
      const b = await bodyOf(req), set = (Array.isArray(b.set) ? b.set : []).slice(0, 10).map((s: { id?: unknown; rating?: unknown }) => ({ p: byId.get(String(s?.id)), r: clean(s?.rating) }));
      const d = read(); if (!set.length) return json(res, 400, { error: 'nothing to save' });
      for (const { p, r } of set) { if (!p || !r) return json(res, 400, { error: 'not a rating' }); apply(d.places, p, r, sameName(p)); }
      write(d); const now = read().places;
      return json(res, 200, { ratings: set.map(({ p }) => ({ id: idOf(p!), rating: ratingOf(entryFor(now, p!)) })) });
    }
    if (req.method === 'POST' && P === '/add') {
      const b = await bodyOf(req), name = typeof b.name === 'string' ? b.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '', at = spot(b.at), kind = String(b.kind);
      if (!name || !KINDS.includes(kind)) return json(res, 400, { error: 'Give it a name and a kind.' }); if (!at) return json(res, 400, { error: 'Paste the spot as the map copies it, like 36.3726, -94.2088.' });
      const d = read(), e: Entry = { name, kind, ...at }; if (byId.has(`${kind}:${name}`) || d.places.some((q) => typeof q.name === 'string' && q.name.toLowerCase() === name.toLowerCase())) return json(res, 400, { error: `${name} is in your list already.` });
      d.places.push(e); write(d); const p = own(e)!; think(p); return json(res, 200, { place: cardOf(p, read().places) });
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: e instanceof Error ? e.message : 'failed' }); }
});
server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Close the other one, or: RATE_PORT=5181 npm run rate` : e); process.exit(1); });
server.listen(PORT, '0.0.0.0', () => {
  const wifi = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  console.log(`\n${cards.length} places to rate.\n\n  On this computer:        http://localhost:${PORT}/#${KEY}${wifi ? `\n  On a phone, same Wi-Fi:  http://${wifi}:${PORT}/#${KEY}` : ''}\n\nAnswers are saved in cities/bentonville/places_local.json as you go. To see what is saved: npm run rate -- --check\nCtrl+C when done, then put them on the map:\n  .geo/venv-world/bin/python cities/bentonville/bake/trail_layers.py\n`);
});
