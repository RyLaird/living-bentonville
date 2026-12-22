/**
 * The rules behind the rating cards: what a rating holds, which places_local.json entry it belongs in, and what the map
 * can guess about a place before Ryan has said anything. No files or network here (server.ts has those).
 */
export type Pick = 'favorite' | 'yes' | 'no';
export interface Rating { pick?: Pick; coffee?: boolean; local?: boolean; hangout?: boolean; singletrack?: boolean; road?: boolean; during?: boolean; after?: boolean; patio?: boolean; rack?: boolean; note?: string; retire?: boolean }
/** a place as the bake writes it (o/places.json) */
export interface Baked { n: string; named?: boolean; k: string; layer?: string; x: number; north: number; osm?: string }
/** an entry in places_local.json */
export type Entry = Record<string, unknown> & { match?: string; name?: string };
/** a line in metres east and north of the centre: x, north, x, north... */
export type Line = number[];

export const PICKS: Pick[] = ['favorite', 'yes', 'no'];
/** kept only when true */
const TICKS = ['coffee', 'local', 'hangout', 'during', 'after', 'patio', 'rack'] as const;
/** kept as true or false: false says Ryan looked and it is not so, which corrects the guess */
const FACTS = ['singletrack', 'road'] as const;
const FIELDS = ['pick', ...TICKS, ...FACTS] as const;
const NOTE_MAX = 200;

const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

/** The entry that already speaks for this place, or undefined. Its OpenStreetMap id wins over its name. */
export function entryFor(entries: Entry[], p: Baked): Entry | undefined {
  return (p.osm ? entries.find((e) => e.match === p.osm) : undefined) ?? entries.find((e) => (e.match ? same(e.match, p.n) || (!/^(node|way|relation)\/\d+$/.test(e.match) && same(e.name, p.n)) : same(e.name, p.n)));
}

export function ratingOf(e: Entry | undefined): Rating {
  const r: Record<string, unknown> = {};
  if (e) for (const k of [...FIELDS, 'note', 'retire']) if (e[k] !== undefined) r[k] = e[k];
  return r as Rating;
}
export const rated = (r: Rating) => PICKS.includes(r.pick as Pick);

/** What came from the page, with anything unknown dropped. Null when it is not a rating. */
export function clean(v: unknown): Rating | null {
  if (!v || typeof v !== 'object') return null;
  const q = v as Record<string, unknown>, r: Rating = {};
  if (q.pick !== undefined) { if (!PICKS.includes(q.pick as Pick)) return null; r.pick = q.pick as Pick; }
  for (const k of TICKS) if (q[k] === true) r[k] = true;
  for (const k of FACTS) if (typeof q[k] === 'boolean') r[k] = q[k] as boolean;
  if (typeof q.note === 'string') { const n = q.note.replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX); if (n) r.note = n; }
  if (q.retire === true) r.retire = true;
  return r;
}

/**
 * Put a rating in the list (changed in place): into the place's own entry when it has one, else a new entry by its
 * OpenStreetMap id. What else the entry says (address, website, hours) is kept. An empty rating takes the rating away,
 * and the entry too if nothing else was in it.
 */
export function apply(entries: Entry[], p: Baked, r: Rating, sameName = 1): void {
  let e = entryFor(entries, p);
  // an entry by name covers every branch of a chain; one branch's rating gets an entry of its own
  if (e && p.osm && e.match !== p.osm && sameName > 1) e = undefined;
  if (!e) { if (!p.osm) throw new Error(`"${p.n}" has no OpenStreetMap id and no entry of its own`); e = { match: p.osm, _name: p.n }; entries.push(e); }
  for (const k of [...FIELDS, 'note', 'retire']) delete e[k];
  Object.assign(e, r);
  if (!Object.keys(e).some((k) => k !== 'match' && k !== '_name')) entries.splice(entries.indexOf(e), 1);
}

/** The nearest point of some lines to (x, n), and how far it is. */
export function nearest(x: number, n: number, lines: Line[]): { d: number; x: number; n: number } | null {
  let best: { d: number; x: number; n: number } | null = null;
  for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) {
    const ax = l[i], an = l[i + 1], dx = l[i + 2] - ax, dn = l[i + 3] - an, len = dx * dx + dn * dn;
    const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (n - an) * dn) / len)) : 0, px = ax + t * dx, pn = an + t * dn, d = Math.hypot(px - x, pn - n);
    if (!best || d < best.d) best = { d, x: px, n: pn };
  }
  return best;
}
/** Does the straight line a to b cross any of these lines? */
export function crosses(ax: number, an: number, bx: number, bn: number, lines: Line[]): boolean {
  const side = (px: number, pn: number, qx: number, qn: number, rx: number, rn: number) => (qx - px) * (rn - pn) - (qn - pn) * (rx - px);
  for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) {
    const cx = l[i], cn = l[i + 1], dx = l[i + 2], dn = l[i + 3];
    if (side(ax, an, bx, bn, cx, cn) * side(ax, an, bx, bn, dx, dn) < 0 && side(cx, cn, dx, dn, ax, an) * side(cx, cn, dx, dn, bx, bn) < 0) return true;
  }
  return false;
}

/** singletrack counts as close by within this many metres */
export const CLOSE = 600;
/** past this, the way to the nearest trail says nothing about the place */
const FAR = 3000;
export interface Guess { /** metres to the nearest dirt trail */ dirt?: number; /** metres to the nearest trail of any kind */ trail?: number; singletrack?: boolean; road?: boolean }
/** What the map suggests, as the crow flies. `roads` is null when the busy roads are not known. */
export function guess(p: { x: number; north: number }, dirt: Line[], paved: Line[], roads: Line[] | null): Guess {
  const d = nearest(p.x, p.north, dirt), v = nearest(p.x, p.north, paved), near = !d ? v : !v ? d : v.d < d.d ? v : d, g: Guess = {};
  if (d) { g.dirt = Math.round(d.d); g.singletrack = d.d <= CLOSE; }
  if (near) { g.trail = Math.round(near.d); if (roads && near.d <= FAR) g.road = crosses(p.x, p.north, near.x, near.n, roads); }
  return g;
}
