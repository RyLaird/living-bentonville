/**
 * The place this build shows. Everything that names it lives in cities/<id>/; the engine reads it here.
 * CITY=<id> picks the folder (boston when unset). The browser bundle and the tests get the file inlined by
 * Vite (`__CITY__`); the server reads it from disk.
 */
export interface Pose { x: number; z: number; dist: number; az: number; tilt: number }
export type RunwayPair = [a: string, alat: number, alon: number, b: string, blat: number, blon: number];
/**
 * What a saved view is about, lit up on the map while it is picked: the buildings within `r` metres of a point (only those
 * whose name holds one of `names`, when given), or the trails of one trail system, by its name on the map.
 */
export type Area = { x: number; z: number; r: number; names?: string[] } | { trails: string };

/** A town square brought to life (city.json `square`), in metres east and south of the city's centre. */
export interface Square {
  /** note on where the facts come from; not shown */ about?: string;
  fountain?: { lat: number; lon: number; /** outer radius of the basin */ r: number; /** outer radius of the paving round it */ paved?: number; /** benches: compass bearing from the fountain and metres from its middle */ benches?: [bearing: number, far: number][] };
  /** how many parties are out at the busiest hour */
  walkers: number;
  /** people riding bikes at the busiest hour, and the paths they ride: as `walks`, and best kept clear of the fountain */ riders?: number; rides?: { busy?: number; paths: [x: number, z: number][][] }[];
  /** footpaths by block. Blocks do not join across a street, so nobody walks out in front of the cars. `busy`: how crowded against the rest (1) */
  walks: { busy?: number; paths: [x: number, z: number][][] }[];
}
/** A water tower drawn in 3D where the building map has a box, or nothing (web/src/live/tower.ts). */
export interface WaterTower { /** where the facts come from; not shown */ about?: string; lat: number; lon: number; /** to the top of the dome, metres */ height: number; /** the tank's radius */ r: number; legs?: number; /** painted round the tank */ name?: string; /** colours of the band behind the name and the line over it */ band?: string; line?: string; /** a pump house: metres east and south of the middle */ hut?: [number, number]; /** take away the building that stands within this many metres; one tower may */ cut?: number }
export interface RideLink { n: string; trail?: string; line?: [number, number][]; near?: number; /** the names its streets and paths have on OpenStreetMap, which a ride between stops then prefers */ ways?: string[]; serves?: string[]; end?: [number, number] }
export interface City {
  /** format of this file; the engine refuses one it does not know */
  v: 1;
  /** folder name: lowercase letters, digits and hyphens */
  id: string;
  /** "Boston" */
  name: string;
  /** "Living Boston" */
  title: string;
  /** the wider area in words, "Greater Boston" */
  region: string;
  description: string;
  /** IANA time zone the city keeps */
  tz: string;
  /** origin of the local metric frame: x east and z south of here, in metres */
  center: { lat: number; lon: number };
  /** what is baked and what feeds are clipped to */
  bounds: { south: number; west: number; north: number; east: number };
  /** where ships are followed: [south, west, north, east]. Left out, the bounds are used. */
  sea?: [number, number, number, number];
  /** where aircraft are asked for: a point and a radius in nautical miles. Left out, the centre and 40. */
  air?: { lat: number; lon: number; nm: number };
  /** the main airport, for runway use and for telling an arrival from an overflight */
  airport?: {
    icao: string; iata: string; name: string; lat: number; lon: number;
    /** height drawn for aircraft on the ground here, metres */
    groundM?: number;
    /** GPS height minus sea-level height here (geoid undulation), metres */
    geoidM?: number;
    /** threshold coordinates of each runway's two ends (OurAirports publishes them) */
    runways?: RunwayPair[];
  };
  /**
   * Transit agencies that publish GTFS-realtime vehicle positions. Each becomes a feed named transit-<id>, with no code:
   * the engine reads `vehicles` every 15 seconds and `gtfs` (the agency's static GTFS zip) once a day for route names.
   * Each needs a source record of that name in the city's registry.
   */
  transit?: { id: string; name: string; vehicles: string; gtfs?: string }[];
  /**
   * How leaves and grass follow the year. "north" is a northern temperate city, tuned on Boston, and is what a city gets
   * when this is left out. "south" is the same calendar six months on. "evergreen" has no seasons: trees stay in leaf and
   * grass stays green.
   */
  seasons?: 'north' | 'south' | 'evergreen';
  /** how numbers and times are written: "us" (the default) is °F, mph, feet and a 12-hour clock with the month first;
   * "metric" is °C, km/h, metres and a 24-hour clock with the day first. The words stay English either way. */
  units?: 'us' | 'metric';
  view: { open: Pose; openPhone?: Pose };
  /** saved views offered under Places, each with what to bring forward when it is picked under "I want to..." */
  places?: [string, Partial<Pose>, Area?][];
  labels?: {
    /** names drawn on water and other open ground: [name, x, z, most kilometres of camera distance it shows at] */
    water?: [string, number, number, number][];
    /** squares worth a label, as a regular expression on the name */
    squares?: string;
    /** how close in street names show, as the most metres per pixel (default 0.75; larger shows them from farther out). Test with ?streets=N */
    streetZoom?: number;
    /** names along a city's own baked trails, up to this many metres per pixel; off when unset. Test with ?trailnames=N */
    trailZoom?: number;
  };
  text?: {
    /** what the picture shown with a shared link (static/media/social.jpg, 1200 by 630) is of */
    picture?: string;
    searchHint?: string;
    /** the search box's placeholder, when the engine's ("A place, route, flight, vessel or event") does not fit */
    searchPlaceholder?: string;
    /** the first words of the welcome card, when the engine's (about trains, buses, ferries and planes) do not fit */
    welcome?: string;
    /** the welcome's first words on a touch screen, when `welcome` speaks of hovering or clicking */
    welcomeTouch?: string;
    /** About's opening, after the description, when the engine's (about vehicles, sun, tide and weather) does not fit */
    about?: string;
    /** About's whole first paragraph, in place of the description and about together */
    intro?: string;
    /** false leaves out About's "How it knows" heading and legend; the source note then sits under Sources */
    legend?: boolean;
    /** About's "Getting around", when the engine's does not fit */
    gettingAround?: string;
    /** where building shapes come from, inside the core model and outside it */
    buildingCore?: string; buildingRest?: string;
    form?: string;
    /** the Sources paragraph: strings, and [label, address] pairs for links */
    credits?: (string | [string, string])[];
    /** who runs this, and what it is not */
    standing?: string;
    /** the local name of the bike share, and of any layer in the Layers panel by its id */
    bikeshare?: string; layers?: Record<string, string>;
    /** short paragraphs for About, on what else this city has to find */
    more?: string[];
    /** the city's text pages (pages.json) as [label, address], listed in About and for a reader without scripts */
    guides?: [string, string][];
    /** the heading over those paragraphs, when "More to find" does not fit */
    moreTitle?: string;
    /** About's "Coming soon": one short line for each feature on the way */
    soon?: string[];
    /** How a visitor can add or fix a trail, place or anything else; shown in About under Help improve the map. */
    contribute?: string;
    /** The always-visible map credit in the corner: [text, link] parts, as credits. Default: OpenStreetMap contributors. */
    corner?: (string | [string, string])[];
  };
  /** where the code is, for the About panel */
  repo?: string;
  /** who made this city's site: shown as "by <name>" under the title and in About, linked when there is a `url` */
  by?: { name: string; url?: string };
  /** the address this city is published at. The signup form is shown only there (and on localhost), so a copy elsewhere does not carry it. */
  home?: string;
  /**
   * An email signup, shown in About and at the end of a tour. It is a plain form posted to `action` in a new tab, with one
   * field named `email` and, when `tag` is given, a hidden field named `tag`. `label` is the field's label, `note` a line
   * under it, and `credit` a [text, address] link to the service that sends the mail.
   */
  newsletter?: { action: string; label: string; tag?: string; note?: string; credit?: [string, string] };
  /** false takes away the engine's own credit: "Part of Living World" under the title and in About, and "Built on Living Boston" in About */
  credit?: boolean;
  /** false takes away only "Part of Living World", for a city not on that globe; "Built on Living Boston" stays */
  world?: boolean;
  /** false leaves the line under the title (who made it, Part of Living World) out of the map; About still says it */
  byline?: boolean;
  /** false hides the City activity box in the lower left */
  feed?: boolean;
  /**
   * The Layers panel for this city. `hide`: layer ids left out of the panel and off (things the city has no data for).
   * `on` / `off`: layer ids shown or not from the start (a visitor's own choice, once made, is kept). `groups`: a group's
   * name as this city shows it ("Harbor & sky": "Weather"). `views`: a View switch's name as this city shows it.
   */
  layers?: { hide?: string[]; on?: string[]; off?: string[]; groups?: Record<string, string>; views?: Record<string, string> };
  /**
   * "I want to...": ways in by intent, shown as a list on the map. Each id is one the engine knows (weather: a riding
   * weather outlook; trails: find a trail; events: group rides and bike events, from the city's static/events.json; eat: eat and
   * drink; see: see the city's places; rent: rent a bike); `later` shows it, not yet open.
   */
  explore?: { id: string; label: string; later?: boolean }[];
  /**
   * What local riders know about getting about by bike, for a dealt day in Eat and drink. `links`: good ways to ride between
   * trails and town, each worded as the card says it ("along the river path"): a named trail on the map or a line of [x, z] in metres from the centre (one point does for a district),
   * how near a place must be to count as on it (`near`, 300 m), the trail systems it serves (a trail also serves any system
   * within a kilometre of it) and `end`, where a ride along it from a far system is best finished. `notes`: a line of advice per system.
   */
  rides?: { links?: RideLink[]; notes?: Record<string, string> };
  /** A town square brought to life: a fountain, and people walking the paths about it (drawn by web/src/live/square.ts). Adds "People downtown" to the Layers panel. */
  square?: Square;
  /** water towers worth seeing, at most three */
  towers?: WaterTower[];
  /** live feeds this city does not run, as adapter ids or patterns (as DISABLE_ADAPTERS in .env, which still adds to these) */
  feeds?: { off?: string[] };
}

/** The engine's own credit, which every city shows in About unless its file says `"credit": false`. */
export const ENGINE = { title: 'Living Boston', repo: 'https://github.com/RealMithrandir/living-boston', world: ['Living World', 'https://world.pja.fyi'] as [string, string] };

declare const __CITY__: City | undefined;
// held in a name so the bundler does not take the paths below for assets to ship
const HERE = import.meta.url;

function read(): City {
  if (typeof __CITY__ !== 'undefined') return __CITY__;
  const p = (globalThis as any).process, fs = p?.getBuiltinModule?.('node:fs'), url = p?.getBuiltinModule?.('node:url');
  if (!fs || !url) throw new Error('The city file could not be read: this needs Node 20.19 or newer, or a Vite build.');
  const id = cityId(), f = url.fileURLToPath(new URL(`../cities/${id}/city.json`, HERE));
  if (!fs.existsSync(f)) throw new Error(`No city "${id}": ${f} is missing. Set CITY to a folder under cities/.`);
  return check(JSON.parse(fs.readFileSync(f, 'utf8')), id);
}

/** The folder under cities/ in use. */
export function cityId(): string {
  if (typeof __CITY__ !== 'undefined') return __CITY__.id;
  const p = (globalThis as any).process; let id = p?.env?.CITY;
  // the .env file is read later than this module, so look there for this one name
  if (!id) try { const fs = p?.getBuiltinModule?.('node:fs'), url = p?.getBuiltinModule?.('node:url'); id = /^\s*CITY\s*=\s*['"]?([a-z0-9-]+)/m.exec(fs.readFileSync(url.fileURLToPath(new URL('../.env', HERE)), 'utf8'))?.[1]; } catch { /* no .env */ }
  id ||= 'boston';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error(`CITY must be lowercase letters, digits and hyphens, not "${id}"`);
  return id;
}

/** Say plainly what is wrong with a city file. */
export function check(c: any, id: string): City {
  const bad = (m: string): never => { throw new Error(`cities/${id}/city.json: ${m}`); };
  if (!c || typeof c !== 'object') bad('must hold one JSON object');
  if (c.v !== 1) bad(`"v" is ${JSON.stringify(c.v)}; this engine reads version 1`);
  if (c.id !== id) bad(`"id" is ${JSON.stringify(c.id)} but the folder is "${id}"`);
  for (const k of ['name', 'title', 'region', 'description', 'tz']) if (typeof c[k] !== 'string' || !c[k]) bad(`"${k}" is required`);
  const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && v >= lo && v <= hi;
  if (!num(c.center?.lat, -90, 90) || !num(c.center?.lon, -180, 180)) bad('"center" needs lat and lon');
  const b = c.bounds ?? {};
  if (!num(b.south, -90, 90) || !num(b.north, -90, 90) || !num(b.west, -180, 180) || !num(b.east, -180, 180) || b.south >= b.north || b.west >= b.east) bad('"bounds" needs south < north and west < east');
  if (c.center.lat < b.south || c.center.lat > b.north || c.center.lon < b.west || c.center.lon > b.east) bad('"center" must lie inside "bounds"');
  try { new Intl.DateTimeFormat('en', { timeZone: c.tz }); } catch { bad(`"tz" is not a time zone name: ${c.tz}`); }
  if (!c.view?.open || !['x', 'z', 'dist', 'az', 'tilt'].every((k) => typeof c.view.open[k] === 'number')) bad('"view.open" needs x, z, dist, az and tilt');
  const web = (v: unknown) => { try { return typeof v === 'string' && new URL(v).protocol === 'https:'; } catch { return false; } };
  if (c.units !== undefined && c.units !== 'us' && c.units !== 'metric') bad('"units" is "us" or "metric"');
  if (c.by !== undefined && (typeof c.by?.name !== 'string' || !c.by.name || (c.by.url !== undefined && !web(c.by.url)))) bad('"by" needs a name, and its "url" must be an https address');
  if (c.home !== undefined && !web(c.home)) bad('"home" must be an https address');
  if (c.repo !== undefined && !web(c.repo)) bad('"repo" must be an https address');
  const n = c.newsletter;
  if (n !== undefined && (!web(n?.action) || typeof n.label !== 'string' || !n.label || (n.tag !== undefined && !/^[a-z0-9-]+$/.test(n.tag)) || (n.credit !== undefined && !(Array.isArray(n.credit) && typeof n.credit[0] === 'string' && web(n.credit[1]))))) bad('"newsletter" needs an https "action" and a "label"; "tag" is lowercase letters, digits and hyphens; "credit" is [text, https address]');
  if (c.credit !== undefined && typeof c.credit !== 'boolean') bad('"credit" is true or false');
  if (c.seasons !== undefined && !['north', 'south', 'evergreen'].includes(c.seasons)) bad('"seasons" is "north", "south" or "evergreen"');
  const strs = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((s) => typeof s === 'string'));
  const L = c.layers;
  if (L !== undefined && (typeof L !== 'object' || !strs(L.hide) || !strs(L.on) || !strs(L.off))) bad('"layers" holds lists of layer ids: "hide", "on", "off"');
  for (const [n, , a] of c.places ?? []) if (a !== undefined && typeof a?.trails !== 'string' && (!['x', 'z', 'r'].every((k) => typeof a?.[k] === 'number') || !strs(a.names))) bad(`the area of "${n}" in "places" needs x, z and r (and perhaps "names"), or "trails"`);
  if (c.feeds !== undefined && !strs(c.feeds?.off)) bad('"feeds.off" is a list of adapter ids');
  if (c.towers !== undefined && (!Array.isArray(c.towers) || c.towers.length > 3 || !c.towers.every((t: any) => num(t?.lat, b.south, b.north) && num(t.lon, b.west, b.east) && num(t.height, 5, 150) && num(t.r, 1, 40)))) bad('"towers" is a list of up to three, each with lat and lon inside "bounds", height and r in metres');
  const q = c.square;
  if (q !== undefined && (!num(q?.walkers, 0, 400) || !Array.isArray(q.walks) || (q.riders !== undefined && (!num(q.riders, 0, 100) || !Array.isArray(q.rides))) || ![...q.walks, ...(q.rides ?? [])].every((w: any) => Array.isArray(w?.paths) && w.paths.every((p: any) => Array.isArray(p) && p.length > 1 && p.every((v: any) => num(v?.[0], -1e5, 1e5) && num(v?.[1], -1e5, 1e5)))))) bad('"square" needs walkers (a number) and walks (with riders, rides too), each with paths of two or more [x, z] points');
  if (q?.fountain !== undefined && (!num(q.fountain?.lat, b.south, b.north) || !num(q.fountain?.lon, b.west, b.east) || !num(q.fountain?.r, 1, 30))) bad('"square.fountain" needs lat and lon inside "bounds" and r, its radius in metres');
  return c as City;
}

export const CITY: City = read();
