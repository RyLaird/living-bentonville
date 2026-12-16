# Living Bentonville backlog

What we mean to build, roughly in order. Data rules are in `bake/README.md`: only OpenStreetMap and our own lists go into
the map; OZ is for checking until its use is agreed.

## Look of the trails

- [x] Trail layers on the map, one per difficulty (`bake/trail_layers.py`)
- [x] Thinner lines when zoomed out, casing, night colours (engine: `web/src/live/overlays.ts` styles)
- [x] Choose a palette: Ozark earth (others kept in `trail_style.json` to compare)
- [ ] Refine Ozark earth: day and night colours, casing strength
- [x] Trails switched on by default (a layer can say `on`; a visitor's own choice is kept)
- [ ] Hills and buildings hide trails behind them, without the line flickering on the ground
- [ ] One-way arrows along downhill-only and uphill-only trails (after they are tagged in OpenStreetMap)
- [ ] Beyond flat colour: pattern or dashes for unrated or informal trails, a soft glow only on the selected trail

## The panel and live feeds

- [x] Layers panel trimmed to what Bentonville has: Trails & nature, Weather, Traffic (`city.json` → `layers`)
- [x] Feeds off: aircraft, satellites and sky events, earthquakes, ships (`city.json` → `feeds.off`). Kept: weather, wildlife
- [x] "Trails" view switch (vehicle tracks) renamed "Vehicle tracks"
- [ ] Weather alerts for Benton County from the National Weather Service (storms, flash floods): a feed for riders
- [ ] Trail conditions, if the city or Trailblazers publish open/closed status

## Names on the map

- [x] Trail system labels at mid zoom, from the merged systems (names tidied in `systems.json` → `labels`)
- [ ] **Section names** inside large systems, once the Back 40 is subdivided (see `systems.json` to-do)
- [ ] Trail names along the line when zoomed in

## Clickable trails

- [x] Click a trail to select the whole trail (not one piece) and show a card: name, system, length, difficulty, surface,
      climb and descent from the terrain, one-way, and a link to the trail in OpenStreetMap (engine: `web/src/live/trails.ts`)
- [ ] Find a trail by name in search
- [ ] Elevation profile on the card
- [ ] Click a system label to fly to it and list its trails by difficulty

## Ride a trail

- [ ] **Immersive ride**: pick a trail and the camera rides it at riding speed, low behind the rider, following the
      terrain, like the engine's ride-along for buses and trains. Speed control, elevation profile at the foot of the screen.
- [ ] Guided trail tours using the engine's tours (stop to stop with a story), e.g. "A first ride from the square"

## Destination map

- [x] Places from OpenStreetMap: trailheads, bike shops and rentals, repair stations, water and restrooms (Ride);
      coffee, breweries and bars, food, places to stay (Eat and drink). Hover for the name, click for a card.
- [ ] Icons for places instead of plain dots
- [ ] Fill gaps from Overture places (open licence) where OpenStreetMap has none
- [ ] On a trailhead's card: the trails that start there
- [x] Opening view looks northwest over the square to Coler and Slaughter Pen
- [ ] "Welcome to Bentonville" words in `city.json` (title, description, About)

## Ride planner (its own page, later)

- [ ] Routing on OpenStreetMap trails with an MTB profile (BRouter or GraphHopper), using difficulty and one-way tags

## Upkeep

- [ ] Run `bake/check_trails.sh` weekly on the Mac (launchd), keep the reports
- [ ] Fix OpenStreetMap from the reports: difficulty, one-way, Back 40 systems (to-do list in `bake/README.md`)
- [ ] OZ: hear back from CAST / Trailblazers on using their data (Ryan)
- [ ] Offer the overlay styles (`overlays.ts`) back to living-boston as a pull request
