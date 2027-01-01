# Bentonville trail data

## The rule

**Only OpenStreetMap goes into the map.** The OZ Trails database (CAST, University of Arkansas) is downloaded for
checking and reports only, until its use is confirmed with its owners. Nothing derived from it is written to a file the
map reads.

| Script | Reads | Writes | Goes into the map? |
|---|---|---|---|
| `trails_inventory.py` | OpenStreetMap extract | `trails.geojson`, `trail_areas.geojson` | yes (OSM) |
| `trails_merge.py` | the two files above | `trails_merged.geojson`, `segments.geojson` | yes (OSM). It never reads OZ, and stops if an OZ field appears |
| `trail_layers.py` | `segments.geojson`, `trails_merged.geojson` | `web/public/city/o/` (the map's trail layers) | yes (OSM). Stops if an OZ field appears |
| `ride_graph.py` | the extract, `segments.geojson`, `trails_merged.geojson` | `web/public/city/o/ride.json.gz` (what Deal me a day finds its way on) | yes (OSM) |
| `oz_compare.py` | OZ download + the OSM files | `compare.geojson`, `reports/` | **no**: checking only |

All output is in `.geo/bentonville/`, which is not committed.

## Our own lists (in `cities/bentonville/`, committed, ours to publish)

- **`trail_names.json`**: names that mean the same trail (Tunnel Vision 2 to 7 are Tunnel Vision; the Greenway's names).
- **`one_way.json`**: one-way trails, on top of OpenStreetMap's tags. `down` adds downhill-only trails OpenStreetMap does
  not mark; `not` takes the arrows off one it marks wrongly. Run `trail_layers.py` after editing. It also prints trails
  whose name or description suggests one-way but have no tag, as leads to check.
- **`trail_levels.json`**: our own difficulty ratings, over OpenStreetMap's. Run `trail_layers.py` after editing, then
  `ride_graph.py` so Deal me a day knows them too.
- **`systems.json`**: trail systems OpenStreetMap does not outline as a park, by trail name or by town.

## To do

- **Subdivide Back 40.** For now every Bella Vista dirt trail outside a mapped park is "Back 40". Split it into the real
  systems (the Back 40 loop, Blowing Springs, Little Sugar, the Tunnel Vision area and so on) from riding, signs and
  local groups, and outline them in OpenStreetMap where they are parks.
- **One-way trails.** OZ marks 13 trails one-way (Rock Solid, Catapult, Dragon Scales, Climb Line...). Check them on
  the ground and tag `oneway:bicycle` in OpenStreetMap.
- **Tunnel Vision** is about 38 km as merged; MTB Project lists it at over 25 miles, so that is right.
- **Unrated MTB trails.** Add `mtb:scale:imba` in OpenStreetMap from trail signs, starting with the longest.

## Trails on the map

`npm run bake` runs `cities/bentonville/bake.sh`: the normal worldwide bake, then inventory, merge and trail layers.
To refresh only the trails (seconds, no full bake), then reload the page:

```sh
.geo/venv-world/bin/python cities/bentonville/bake/trails_merge.py
.geo/venv-world/bin/python cities/bentonville/bake/trail_layers.py web/public/city
.geo/venv-world/bin/python cities/bentonville/bake/ride_graph.py web/public/city
```

The trail layers are under **Trails & nature** in the Layers panel (press L); places are under **Ride** and **Eat and drink**. Their look comes from
`cities/bentonville/trail_style.json`; add a palette name to try another: `trail_layers.py web/public/city ozark`.

## Rating places

```sh
npm run rate               # the cards
npm run rate -- --check    # what is saved so far
```

Shows coffee, drinks and food places as cards to swipe, on this computer or a phone on the same Wi-Fi. Answers go straight into
`places_local.json`; run `trail_layers.py` afterwards to put them on the map. **Find** looks up any place by name, to rate it or change its
rating, and adds one the map does not have. Chains (a brand on OpenStreetMap, or fast food under one name in three places or more) are listed
last and dealt only where there is nothing else, unless rated a favorite or good stop; `"chain": true` or `false` on a place settles it. The one choice
`dress` says what a rider can show up in: `bike` (sweaty is fine), `clean` (change first) or `dressy`; `serves` lists beer, wine and cocktails; `ride` means easy to
ride to. Whether singletrack is close and whether a busy road
is in the way are guessed as the crow flies (`streets.py`, `../rate/ratings.ts`) and can be corrected on the card. The ratings
are public like the rest of this repository, including the places ruled out.

## Running a check

```sh
sh cities/bentonville/bake/check_trails.sh
```

Fetches a newer OpenStreetMap extract if there is one, refreshes OZ, runs all three scripts, and saves dated reports in
`.geo/bentonville/reports/`, including what changed since the last run.

## Reading the reports

- **closed in OZ**: an OpenStreetMap trail that matches only trails OZ marks terminated or closed. Check these first.
- **OSM only / OZ only**: a trail one side has and the other lacks: new, informal, private, or missing.
- **Per trail**: where OZ's difficulty differs, which trails OZ marks one-way. These are leads for fixing OpenStreetMap
  from what is on the ground (signs, riding it), not for copying OZ.
