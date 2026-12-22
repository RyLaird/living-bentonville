/**
 * Rating cards for Ryan, on his own machine only:  npm run rate
 *
 * Shows the coffee, drinks and food places of the baked map one card at a time, and saves each answer straight into
 * cities/bentonville/places_local.json, which the next trail_layers.py run puts on the map. Nothing here is part of the
 * site: the page is never built and the server never runs it.
 *
 * The link it prints works on this computer and on a phone on the same Wi-Fi. It carries a key made fresh on each start,
 * and nothing is read or saved without it.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { toLat, toLon } from '../../../shared/geo.ts';
import { loadEnv } from '../../../server/src/core/env.ts';
import { apply, type Baked, clean, type Entry, entryFor, type Guess, guess, type Line, ratingOf } from './ratings.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(HERE, '../../..');
loadEnv();
const PORT = +(process.env.RATE_PORT ?? 5180), KEY = process.env.RATE_KEY ?? randomBytes(6).toString('hex');
const LOCAL = process.env.RATE_FILE ?? join(ROOT, 'cities/bentonville/places_local.json');
const TILES = join(process.env.TILES_DIR ? resolve(ROOT, process.env.TILES_DIR) : join(ROOT, 'web/public'), 'city');
const GEO = join(ROOT, '.geo/bentonville'), ROADS = join(GEO, 'busy_roads.json'), LAYERS = join(GEO, 'osm/layers.pkl');
const KINDS = ['coffee', 'drinks', 'food'];
/** the small map on a card: this many metres from the place to its edge */
const VIEW = 900;

// ---------------------------------------------------------------- the baked map
const baked = <T>(name: string): T => {
  const f = join(TILES, 'o', name + '.json.gz');
  if (!existsSync(f)) { console.error(`${f} is missing. Bake the map first (npm run bake), or run trail_layers.py.`); process.exit(1); }
  return JSON.parse(gunzipSync(readFileSync(f)).toString()) as T;
};
const all = baked<{ places: Baked[] }>('places').places;
const trails = baked<{ trails: { layer: string; lines: Line[] }[] }>('trails').trails;
const dirt = trails.filter((t) => t.layer.startsWith('mtb-')).flatMap((t) => t.lines), paved = trails.filter((t) => t.layer === 'paved').flatMap((t) => t.lines);

function busyRoads(): Line[] | null {
  const py = join(ROOT, '.geo/venv-world/bin/python');
  if (existsSync(LAYERS) && existsSync(py) && (!existsSync(ROADS) || statSync(ROADS).mtimeMs < statSync(LAYERS).mtimeMs)) { console.log('finding the busy roads (once after each bake)...'); spawnSync(py, [join(ROOT, 'cities/bentonville/bake/busy_roads.py')], { stdio: 'inherit' }); }
  try { return (JSON.parse(readFileSync(ROADS, 'utf8')) as { roads: { l: Line }[] }).roads.map((r) => r.l); } catch { console.log('no busy roads found, so the cards will not guess at road crossings'); return null; }
}
const roads = busyRoads();

/** the parts of some lines that fall in the card's small map, relative to the place */
function around(p: Baked, lines: Line[]): Line[] {
  const out: Line[] = [];
  for (const l of lines) {
    let cur: Line = [];
    for (let i = 0; i + 3 < l.length; i += 2) {
      const a = [l[i] - p.x, l[i + 1] - p.north], b = [l[i + 2] - p.x, l[i + 3] - p.north];
      const off = Math.min(a[0], b[0]) > VIEW || Math.max(a[0], b[0]) < -VIEW || Math.min(a[1], b[1]) > VIEW || Math.max(a[1], b[1]) < -VIEW;
      if (off) { if (cur.length) out.push(cur); cur = []; } else { if (!cur.length) cur.push(...a); cur.push(...b); }
    }
    if (cur.length) out.push(cur);
  }
  return out.map((l) => l.map(Math.round));
}

// ---------------------------------------------------------------- the list
interface Local { places: Entry[] }
// read afresh each time, so an edit made by hand while the cards are open is kept
const read = () => JSON.parse(readFileSync(LOCAL, 'utf8')) as Local;
function write(d: Local) { const tmp = LOCAL + '.tmp'; writeFileSync(tmp, JSON.stringify(d, null, 2) + '\n'); renameSync(tmp, LOCAL); }

const cards = all.filter((p) => p.named && KINDS.includes(p.layer ?? ''));
const idOf = (p: Baked) => p.osm || `${p.layer}:${p.n}`;
const byId = new Map(cards.map((p) => [idOf(p), p]));
const guesses = new Map<string, Guess>(cards.map((p) => [idOf(p), guess(p, dirt, paved, roads)]));
const sameName = (p: Baked) => all.filter((q) => q.n.toLowerCase() === p.n.toLowerCase()).length;

function deck() {
  const L = read().places;
  return cards.map((p) => {
    const e = entryFor(L, p);
    return { id: idOf(p), n: p.n, k: p.k, layer: p.layer, addr: typeof e?.addr === 'string' ? e.addr : '', square: Math.round(Math.hypot(p.x, p.north)), lat: +toLat(-p.north).toFixed(6), lon: +toLon(p.x).toFixed(6), branches: sameName(p), guess: guesses.get(idOf(p)), rating: ratingOf(e) };
  }).sort((a, b) => a.square - b.square);
}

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
    if (req.method === 'GET' && P === '/deck') return json(res, 200, { view: VIEW, places: deck() });
    if (req.method === 'GET' && P === '/map') { const p = byId.get(u.searchParams.get('id') ?? ''); return p ? json(res, 200, { dirt: around(p, dirt), paved: around(p, paved), roads: around(p, roads ?? []) }) : json(res, 404, { error: 'no such place' }); }
    if (req.method === 'POST' && P === '/save') {
      const b = await bodyOf(req), p = byId.get(String(b.id)), r = clean(b.rating); if (!p || !r) return json(res, 400, { error: 'not a rating' });
      const d = read(); apply(d.places, p, r, sameName(p)); write(d);
      return json(res, 200, { rating: ratingOf(entryFor(d.places, p)) });
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: e instanceof Error ? e.message : 'failed' }); }
});
server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Close the other one, or: RATE_PORT=5181 npm run rate` : e); process.exit(1); });
server.listen(PORT, '0.0.0.0', () => {
  const wifi = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  console.log(`\n${cards.length} places to rate.\n\n  On this computer:        http://localhost:${PORT}/#${KEY}${wifi ? `\n  On a phone, same Wi-Fi:  http://${wifi}:${PORT}/#${KEY}` : ''}\n\nAnswers are saved in cities/bentonville/places_local.json as you go. Ctrl+C when done, then put them on the map:\n  .geo/venv-world/bin/python cities/bentonville/bake/trail_layers.py\n`);
});
