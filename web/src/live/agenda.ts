/** Group rides and bike events (a city's static/events.json), and which of them are on when. Quiet in a city without the file. */
export type Spot2 = [x: number, z: number];
interface Entry { id: string; n: string; by?: string; what?: string; where?: string; /** what a rider should ask or know first */ ask?: string; lat?: number; lon?: number; /** metres the pin stands above the ground */ up?: number; trail?: string; url?: string; checked?: string; hold?: boolean }
export interface GroupRide extends Entry { day: string; /** "18:30" */ time?: string; months?: [number, number]; level?: string }
export interface BikeEvent extends Entry { from: string; to?: string; grounds?: string; view?: { x: number; z: number; dist: number; az: number; tilt: number } }
/** What a festival's grounds hold (fest.ts draws it), in metres east and south of the centre. */
export interface Grounds {
  edge: Spot2[]; rows?: { a: Spot2; b: Spot2; step: number; off: number; size: number }[]; tents?: [number, number, number][];
  marquees?: { at: Spot2; w: number; l: number; peaks: number; color: number }[]; stage?: Spot2; wheel?: Spot2; jumps?: { from: Spot2; to: Spot2; n: number }; pump?: { at: Spot2; rx: number; rz: number };
  /** people standing: corner x, z, width, depth, how many, and the bearing they face (any way without one) */ crowd?: [x: number, z: number, w: number, d: number, n: number, facing?: number][];
  /** people strolling and riding about, as on a town square (city.json `square`) */ walkers?: number; walks?: { busy?: number; paths: Spot2[][] }[]; riders?: number; rides?: { busy?: number; paths: Spot2[][] }[];
}
export interface AgendaFile { rides?: GroupRide[]; events?: BikeEvent[]; grounds?: Record<string, Grounds> }
/** A ride or event as shown: `tag` is what its pin says, `today` whether it is on today. */
export type Item = { kind: 'ride'; id: string; r: GroupRide; tag: [string]; days: number; today: boolean; /** out of season now */ rest: boolean } | { kind: 'event'; id: string; r: BikeEvent; tag: [string, string]; days: number; today: boolean; rest: false };

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const num = (d: string) => Date.parse(d + 'T00:00:00Z') / 86400e3;
const inSeason = (m: [number, number] | undefined, month: number) => !m || (m[0] <= m[1] ? month >= m[0] && month <= m[1] : month >= m[0] || month <= m[1]);
/** A ride stays "today" this long after it starts, in minutes: late riders still look for it. */
const LATE = 60;

/** What is coming, soonest first: rides by their next day (`days` from today), events that are not over. `today` is YYYY-MM-DD and `minute` the minute of the day, both in the city's own time. */
export function agenda(f: AgendaFile, today: string, minute: number): Item[] {
  const t = num(today), wd = new Date(t * 86400e3).getUTCDay(), out: Item[] = [];
  for (const r of f.rides ?? []) {
    const d = DAYS.indexOf(r.day); if (r.hold || d < 0) continue; let days = (d - wd + 7) % 7; const [h, m] = (r.time ?? '23:00').split(':').map(Number);
    if (!days && minute > h * 60 + m + LATE) days = 7;
    const rest = !inSeason(r.months, new Date((t + days) * 86400e3).getUTCMonth() + 1);
    out.push({ kind: 'ride', id: r.id, r, tag: [r.day.toUpperCase()], days, today: !days && !rest, rest });
  }
  for (const r of f.events ?? []) {
    const a = num(r.from), b = num(r.to ?? r.from); if (r.hold || !(b >= t)) continue; const d = new Date(a * 86400e3);
    out.push({ kind: 'event', id: r.id, r, tag: [MONTHS[d.getUTCMonth()].slice(0, 3).toUpperCase(), String(d.getUTCDate())], days: Math.max(0, a - t), today: a <= t, rest: false });
  }
  return out.sort((a, b) => a.days - b.days || (a.r as GroupRide).time?.localeCompare((b.r as GroupRide).time ?? '99') || 0);
}
/** "September 24 to 26", "September 30 to October 2", "October 16" */
export function span(e: BikeEvent): string {
  const p = (s: string) => s.split('-').map(Number), [, m, d] = p(e.from), a = `${MONTHS[m - 1]} ${d}`; if (!e.to || e.to === e.from) return a; const [, n, k] = p(e.to); return `${a} to ${n === m ? k : `${MONTHS[n - 1]} ${k}`}`;
}
export const season = (m: [number, number]) => `${MONTHS[m[0] - 1]} to ${MONTHS[m[1] - 1]}`;

export async function loadAgenda(): Promise<AgendaFile | null> {
  try { const r = await fetch('/events.json', { priority: 'low', cache: 'no-cache' }); if (!r.ok || !/json/.test(r.headers.get('content-type') ?? '')) return null; return (await r.json()) as AgendaFile; } catch { return null; }
}
