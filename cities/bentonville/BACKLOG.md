# Ride Bentonville backlog

What we mean to build, roughly in order. Small quick fixes live in `BUGS.md`. Data rules are in `bake/README.md`: only OpenStreetMap and our own lists go into
the map; OZ is for checking until its use is agreed.

## Found on Google

- [x] Text pages for Coler, Slaughter Pen (with the Castle), the Back 40 and OZ Trails Bike Park at `/trails/...`, with a small map and a table drawn from the baked trails, a
      sitemap and a robots.txt (words in `pages.json`, drawn by `shared/pages.ts`)
- [ ] Ryan's local knowledge on each page: favourite lines, where parking fills up, what dries first after rain
- [ ] More pages once these bring visitors: Little Sugar (Tunnel Vision), Handcut Hollow

## Look of the trails

- [x] Trail layers on the map, one per difficulty (`bake/trail_layers.py`)
- [x] Thinner lines when zoomed out, casing, night colours (engine: `web/src/live/overlays.ts` styles)
- [x] Choose a palette: Ozark earth (others kept in `trail_style.json` to compare)
- [ ] Refine Ozark earth: day and night colours, casing strength
- [x] Trails switched on by default (a layer can say `on`; a visitor's own choice is kept)
- [ ] Hills and buildings hide trails behind them, without the line flickering on the ground
- [x] One-way arrows along downhill-only trails, from OpenStreetMap's one-way tags and our own `one_way.json`
      (`web/src/live/arrows.ts`)
- [ ] Arrows on one-way climbs and loops too (the data is there: `way` in trails.json; only downhill ones are drawn)
- [x] Hover and selection: the trail lifts off the ground in its own colour, the rest fade, the label adds difficulty and length
      (`web/src/live/raised.ts`; compare looks with `?lift=wall`, `ribbon` or `off`)
- [x] Select several trails (Shift-click, Cmd-click or Add trails on the card): total length and climb, each listed
- [x] "3 trails selected" with a clear button, in the status line's place, so a selection is not forgotten while panning
- [x] Compared Deep earth and Warm clay (Dec 22): staying with Ozark earth, since easy trails get lost in both (`trail_style.json`; try
      colours without a bake with `?colors=`)
- [ ] Beyond flat colour: pattern or dashes for unrated or informal trails, a soft glow only on the selected trail

## The panel and live feeds

- [x] Layers panel trimmed to what Bentonville has: Trails & nature, Weather, Traffic (`city.json` → `layers`)
- [x] Feeds off: aircraft, satellites and sky events, earthquakes, ships (`city.json` → `feeds.off`). Kept: weather, wildlife
- [x] "Trails" view switch (vehicle tracks) renamed "Vehicle tracks"
- [ ] Weather alerts for Benton County from the National Weather Service (storms, flash floods), shown in ride activity
- [ ] Trail conditions, if the city or Trailblazers publish open/closed status

## Terrain

- [x] **LiDAR ground**, now the normal bake (`WORLD=1` for the worldwide ground): `LIDAR=1` bake at first with USGS 3DEP 2 m ground models (2015 Benton County survey) on the
      10 m grid; worldwide elevation only in gaps. Baked into its own folder to compare (`TILES_DIR=.geo/lidar-map`).
      Looked at Dec 16: better, more detailed, higher hills; some artifacts remain. Keeping it.
- [x] Climb and descent from the 2 m LiDAR at bake time (`bake/trail_climb.py`): every 2 m, smoothed over 10 m, counted past
      0.3 m like a GPS app; the card and the ride bar use it. Undercounts tightly packed whoops, as GPS apps do
- [x] Real tree canopy from LiDAR height above ground (as Boston does), so Slaughter Pen and Coler stand in real woods
      (Dec 17: `bake/canopy.py` makes `hag2.npy`; the bake plants a tree at each canopy top; check it after the bake)
- [ ] Newer Arkansas LiDAR (2023 onward) when it reaches the Planetary Computer or via the USGS National Map
- [ ] **The Ledger ramp climbs a building**, which the 2015 LiDAR predates (the building opened in 2022), so its profile reads flat. Lift it in trail_climb.py and on the map: rise from street to roof along the ramp, from the building height (stories, or OSM height / Overture). Named by `trail_names.json` → `name_at`; a viewpoint in Places. Also worth tagging the name in OpenStreetMap.

## Trail status (high priority)

- [ ] **Is it dry enough to ride?** Per trail system, and per trail where known: open / closed, wet / dry, freeze-thaw.
      Some trails drain much faster than others, so a system-wide answer is not enough.
- [ ] Source: **Flowfeed** (https://nwa.flowfeed.app): 26 NWA systems incl. Coler, Slaughter Pen, Back 40, Blowing Springs,
      Little Sugar, Lake Atalanta; per system counts of closed trails and High / Medium / Low impact, freeze-thaw; about
      hourly; based on weather data. No API or terms published: ask first (team@flowfeed.app). (Ryan)
- [ ] Other sources to check: closures from the City of Bentonville, Trailblazers, Coler; OZ's own status if they share it
- [ ] Fallback we can build ourselves: rain in the last 24 to 72 hours and temperature from the open weather feed, with a
      drying factor per system or trail that we set from local knowledge ("Slaughter Pen drains fast")
- [ ] **Waiting on Ryan's research**: which systems drain fast or stay wet, and the local rules of thumb (hours after rain,
      freeze-thaw). Then: dry / tacky / soft / wet per system, now and for the coming days, clearly an estimate
- [ ] On the map: colour or badge on system labels and trail cards; a "dry trails now" view

## City activity becomes ride activity

- [ ] The "City activity" box, recast for riders: trail closures and construction, weather that matters for riding,
      bike events, and what is on in Bentonville. Sources to find and verify one by one.
- [x] **Bike events** (done: Find rides and events): weekly group rides and big events as calendar pins, Bentonville Bike Fest's
      grounds in 3D. The list is ours, in `static/events.json`: edit it and reload, no bake. Recheck it each season.
      `?date=2027-09-24` shows the map as on that day
- [x] Bike Fest's people are the square's figures (`web/src/live/figures.ts`): a crowd on the aisles and at the jumps, and jumpers in helmets who ride the line (`jumps.ts`)
- [ ] **Bentonville schedule**: events in town (Visit Bentonville, the city, the Momentary, Crystal Bridges), if published openly

## Weather for planning

- [x] Current weather is already shown. Add a **forecast for planning a trip** (done: Riding weather outlook): the weekend or next few days, with rain,
      wind and temperature by day, and what that means for trail conditions after rain. Open-Meteo's forecast is open
      and needs no key (check terms and attribution).

## Explore: "I want to..." (design in progress)

- [x] **"I want to..." launcher**, always visible on the left (`city.json` → `explore`): Riding weather outlook, Find a trail,
      Eat and drink, Explore areas (was See Bentonville); Design my ride and Where to stay shown as later. Each choice switches on what it needs
      (leaving the rest) and opens its card in the side panel. "All layers" stays one step away.
- [x] Riding weather outlook (launcher label: "Check upcoming ride weather"): 7 days, weekend marked, best riding day in words (rain, wind, comfortable high), from a
      Bentonville forecast feed (Open-Meteo, hourly: `adapters/weather/forecast.ts`)
- [x] Find a trail: difficulty, length and system filters; the list flies to a trail
- [x] Explore areas: the area picked is lit on the map, its buildings in brick red with the rest quieted, or its trail system's
      trails lifted in their own colors with the rest faded, as in Find a trail (`city.json` → `places`, the third item of each)
- [x] Eat and drink: coffee, breweries and food on, nearest the square listed
- [ ] **Eat and drink, built around a ride day** (Eat and drink is only a small start today):
  - [x] Deal me a day (Dec 22, Ryan's pick): choose a trail system and a start time, and the card deals coffee first, a stop partway and
        food or a beer after, numbered and joined on the map with the system's trails lit. One stop can be swapped, or the day dealt
        again. Places known to be shut then are left out; hours come from OSM and many places have none ("hours not listed").
        Distances are straight-line. Ratings (`rate` on a place) will steer it once there are some
  - [x] Deal me a day, round 2 (Dec 22, from Ryan trying it): on the bike all day or driving to the trail; "In the mood for" tags (beer,
        wine, cocktails, meals, no alcohol), guessed from a place's kind, name, note and cuisine until the rating cards say; a gap
        rather than a poor stop where little is good by bike (Bella Vista)
  - [x] Local riding knowledge steers it (Ryan, Dec 22): `city.json` → `rides`: the Greenway ties Bella Vista to town (finish there), downtown
        serves Coler and Slaughter Pen, 8th Street (Third Space, Gateway Park, on to Coler), 3rd Street into Coler, a note on Handcut Hollow
  - [x] Deal me a day, round 3 (Dec 27, Ryan: show how the trails connect and how the navigation will go): the real way
        between the stops on the ride planner's network, drawn with arrows, with distance, time, climb, trail names and a
        step by step list; how far and how hard to choose. Needs `ride_graph.py` once; without it, straight lines as before
  - [ ] Deal me a day, next: other shapes of day (ride, eat, ride again; just a ride and a beer), more tags as ratings grow
  - [ ] Start your ride with coffee: coffee nearest each trailhead and trail system, open at ride time
  - [ ] Refuel midway: food and drink near the trails or on the way between systems (the Greenway links many)
  - [ ] After the ride: breweries and food near where you finish, with patios, bike racks or bike-friendly noted
  - [ ] Opening hours read properly ("open now", "opens 7 am"), distance by trail or path, not as the crow flies
  - [ ] Ties into Design my ride: coffee, trails, lunch, more trails, a beer, as one plan
  - [ ] Bike friendliness rating for each eat and drink place (Ryan, from local knowledge): bike racks, room to lean
        a bike, patio, ride-in welcome, near a trail or the Greenway. Kept in our own list (e.g. bike_friendly.json,
        by OSM id), shown on the card and usable as a filter
  - [ ] Grab a beer during your ride: bars and breweries on or right beside the trails and Greenway, for a mid-ride stop
  - [ ] Bars as their own kind, separate from breweries: today bars, pubs, beer gardens, breweries, distilleries and
        wineries all share the "drinks" pin. Split into Breweries and Bars (own pin pictogram and list section)
  - [ ] Bars feel missing (Ryan): check how many bars OSM has around Bentonville against a local list; likely gaps are
        bars not mapped in OSM, or places tagged restaurant that are really bars. Add missing ones to our own list or
        fix them in OSM
    - Check 1 (Dec 16, Ryan's list): Trailhead Tap is in OSM (bar). Bentonville Taproom (109 S Main St, just off the
      square) is missing. Stoic Brews Alternative (410 SW A St Ste 8, gluten-free brewery) is in the old Pedaler's Pub
      space (Pedaler's Pub moved to 801 SE 8th St and OSM has it right); Stoic is simply missing from OSM. Also not in our drinks
      list: Social Project Brewing (600 SW 41st St) and Lost Forty (8th Street Market). Duplicates to look at:
      Moonbroch x3, Brick Street Brews x2 (more than one location, or a point and a building). E & J Gallo Winery is
      probably not a place to drink (check). 3 drinks places have no name
    - [x] Drinks pin redrawn as a pint glass (the old mug read as coffee at pin size, so bars looked missing)
    - [x] Places list (places_local.json, first version): adds, fixes, retire, ratings on the card; bake prints
          checks. Ratings as filters and a during/after-ride list still to do
    - [x] Option-click on the map shows and copies the spot's lat and lon (for adding places)
    - [x] Rating cards for Ryan (`npm run rate`): favorite, good stop or rule out, plus great coffee, local spot, busy road
          to cross and more, saved into places_local.json
    - [ ] Visitor votes on top of Ryan's ratings (needs: storing votes, spam limits, review, a backup). Undecided
    - [ ] Rating rounds: Claude sends Ryan a short list (e.g. drinks near the Greenway, unrated first); Ryan writes back
          what he knows in plain words; Claude turns it into places_local.json entries. Ryan can also edit the file directly
    - [ ] More things to know about a place (brainstorm Dec 16; decide later which become places_local.json fields).
          Ryan's favourites: the local feel and timing.
      - Local feel (favourite): rider hangout (where local riders really go, group rides start or end there); events
        (group rides, race watch parties, trivia); known for (the one thing to order, in Ryan's words); diet
        (gluten-free, vegetarian, non-alcoholic beer on tap)
      - Timing (favourite): open early (coffee before a sunrise ride, kitchen late after a night ride); busy times
        ("packed Saturday after 11"); seasonal (patio closed in winter, summer hours)
      - Getting there on a bike: trail access (on a trail, short ride off, or road ride; nearest trail or Greenway
        entrance); ride-in route that avoids busy roads; bike parking (rack size, covered, in view of the patio, bike
        valet on event days); muddy-rider welcome (walk in in kit and muddy shoes?)
      - Mid-ride practicalities: water refill, public restrooms, repair stand or pump nearby; quick or slow (grab and
        go vs an hour's sit-down); shade and outdoor seating where you can watch your bike
      - After the ride: room for a group without a reservation; hose or wash station, showers nearby; food trucks on
        site; kid and dog friendly
      - Upkeep: last checked date per entry so stale info shows; closed-for-good flag (kept in our records, off the map)
    - [ ] Places list, more: our own file of additions, renames, retirements by OSM id, plus Ryan's ratings per place:
          bikeability, during ride, after ride, patio, bike rack. Merged in the bake, shown on cards, usable as filters
    - Needs: our own places list (add, rename, retire by OSM id) merged in the bake, so stale or missing places can be
      fixed without waiting on OSM
- [x] Focus: an intent brings its places forward (pins 1.4 times larger, names kept) and fades other places to 30%; trails
      stay as they are. Rent a bike: bike shops forward, trailheads kept, camera fits the shops. Eat and drink: coffee,
      breweries and food forward. Closing the card or choosing something else puts everything back.
- [x] Lists follow the map: Rent a bike, Eat and drink and Find a trail list only what is in view, nearest the middle first,
      updating as you pan and zoom; intent cards are taller
- [x] Find a trail: matching trails light up on the map while the card is open (once a filter is chosen; with
      no filter every trail would glow)
  - [ ] Tune the Find a trail glow later (accepted as is for now): strength and colour, maybe dim the trails that
        don't match instead
- [x] Eat and drink stays where the map is (Dec 22; it used to fly to the square): coffee, drinks or food, each row says which trail it
      is by, a row and its pin light up together, and a place opened from the list has a way back
  - [ ] Still discovering (Ryan): something more playful than a list. Ideas: draw the way to a place from the trail you picked; "on your
        way" stops along the trails selected with Shift-click; a small ring that widens from the middle of the map as you scroll the list
- [ ] Where to stay (later), Design my ride (later: the ride builder)
- [x] **Rent a bike** (first version: shops known to rent, then other bike shops with "call ahead", each with its nearest
      trailhead). Still to do from the plan: bike rental shops and rental stations on the map and listed, with what they rent
      (mountain bikes, e-bikes, kids' bikes) and hours where known, nearest to trailheads or to the visitor's stay.
      OpenStreetMap has shops tagged as renting (`service:bicycle:rental`) and rental stations (`amenity=bicycle_rental`);
      check coverage against the shops Ryan knows, and add missing ones in OpenStreetMap
- [x] Launcher on phones and small screens (collapse to one button)
- [x] Phone layout, first pass: cards as a sheet at the foot of the screen that folds down to its title (swipe or tap the
      handle), tool drawers solid and full width, larger buttons, room for the notch and home bar, ride bar spans the foot,
      a phone on its side keeps the card at the right; taps reach further for trails and pins, pinch zooms toward the fingers
  - [ ] Check on a real phone (Ryan): taps on trails and pins, the sheet's handle, the ride bar, landscape
- [ ] Open-Meteo's free tier is non-commercial: a paid plan if the site ever sells or shows ads

## Downtown square

- [x] A running fountain on the square and people walking the paths and sidewalks about it, some with dogs, and a few riding bikes (`square` in `city.json`, `web/src/live/square.ts`, `stroll.ts`), busier at
      midday and in the evening, fewer at night and in rain; off with "People downtown" under Layers
- [ ] Match the fountain's shape to the real one, from a photo
- [ ] People on the crosswalks: needs the simulated cars to stop for them
- [x] The Bentonville water tower in 3D in place of the low box the building map has there (`towers` in `city.json`, `web/src/live/tower.ts`); no bake needed
- [ ] Match the tower's lettering and red line to a clear photo: they were seen only through branches

## Names on the map

- [x] Trail system labels at mid zoom, from the merged systems (names tidied in `systems.json` → `labels`)
- [ ] **Section names** inside large systems, once the Back 40 is subdivided (see `systems.json` to-do)
- [x] Trail names when zoomed in (Dec 17: soft italic, `city.json` → `labels.trailZoom`); street names repeat along long roads

## Clickable trails

- [x] Click a trail to select the whole trail (not one piece) and show a card: name, system, length, difficulty, surface,
      climb and descent from the terrain, one-way, and a link to the trail in OpenStreetMap (engine: `web/src/live/trails.ts`)
- [x] Search finds trails, trail systems and places (and the placeholder speaks of trails)
- [x] Elevation profile on the card (Dec 17: main line, hover marks the spot on the map, steepest 100 m up and down)
- [ ] Click a system label to fly to it and list its trails by difficulty

## Ride a trail

- [x] **Immersive ride** (first version): "Ride this trail" on the trail card. The camera rides low behind a rider at
      about 12.5 km/h × 1, 3 or 8, turning with the trail and following the ground; pauses when you take the camera.
      Bar: distance, climb, time left, elevation profile, pause / resume, reverse, end. (`web/src/live/ride.ts`)
- [ ] Ride: trails with branches ride their longest line; let the rider choose at forks, or ride a loop in order
- [ ] Ride: honour one-way direction once tagged (start the right way round)
- [ ] Ride: chain trails into a route (a "ride" of several trails), the bridge to Plan your ride
- [ ] Ride: feel: camera height and lag, a bit of lean in turns, speed easing on climbs and descents
- [ ] Ride: **parked (Dec 16)**: works, but not yet useful. Ideas that would make it worth it, in order of use:
  - [x] A small 3D rider instead of the dot: low-poly, clay jersey, leans into turns, wheels turn (first, simple version)
  - [ ] **Ryan's rider model**: a `.glb` (glTF) in `static/models/rider.glb`, about 1.8 m tall, facing -Z (north), wheels
        named `wheel_front` and `wheel_rear` so they keep turning. The engine loads it in place of the simple rider and
        keeps the lean into turns (Ryan likes the tilt and movement: keep that feel)
  - [ ] Rider, better: pedalling, lit by the scene's sun
  - [ ] **Trail preview**: a quick, higher flyover of a trail in 20 to 30 s, steep parts marked on the profile
  - [ ] **Junction callouts**: name the trails you pass ("Pedal Assist on the right") to learn a system before a visit
  - [ ] **Ride a route**: chain trails into a loop from a trailhead (and to coffee after), the bridge to the ride planner
  - [ ] **Share**: a link that starts a ride, or a short clip for social media (the Welcome to Bentonville showpiece)
- [ ] Guided trail tours using the engine's tours (stop to stop with a story), e.g. "A first ride from the square"

## Destination map

- [x] Places from OpenStreetMap: trailheads, bike shops and rentals, repair stations, water and restrooms (Ride);
      coffee, breweries and bars, food, places to stay (Eat and drink). Hover for the name, click for a card.
- [x] Place markers, variant B: one pin shape, deep moss (Ride) and deep clay (Eat and drink), cream pictogram; trailheads
      as a small wooden sign, biggest; softened at night; names beside markers when zoomed in, never twice with hover
- [x] Layers panel legend shows a pin or sign, not a line swatch
- [ ] **Ryan's own pictograms** (Canva): replace the stand-ins in `static/icons/` (spec in `static/icons/README.md`)
- [ ] Tune: pin size, name zoom levels (`trail_style.json` → `places`)
- [ ] Fill gaps from Overture places (open licence) where OpenStreetMap has none
- [ ] On a trailhead's card: the trails that start there
- [x] Opening view looks northwest over the square to Coler and Slaughter Pen
- [x] "Welcome to Bentonville" words, first draft (welcome card, description, About, search): Ryan to edit in `city.json` → `text`
- [x] OpenStreetMap credit always visible in the map's corner (its licence asks for it), with a Credits link to About
- [ ] **Contributions** (Ryan sets up later): the easiest way for a visitor to suggest a trail, restaurant, brewery, fix or
      photo: e.g. a short form per kind (name, where via Option-click, what is wrong or worth knowing), landing as a GitHub
      issue or in a sheet Ryan reviews; anything for OpenStreetMap goes there too. Today: About > Help improve the map
- [ ] Contact the developer in About (Ryan to choose: email, a form, or GitHub only)
- [x] Sharing picture (`static/media/social.jpg`, Coler at golden hour); byline under the title turned off (`byline: false`), credit kept in About

## Going public

- [x] Published at RideBentonville.com, Dec 17 (DigitalOcean + Cloudflare tunnel, `deploy/push.sh`)
- [ ] Add Ride Bentonville to Living World (the engine author's request), keep "Built on Living Boston" in About
- [ ] Offer the general engine improvements (overlay styles, clickable trails and places, per-city layers and feeds,
      the launcher) back to living-boston as a pull request, so future engine updates merge cleanly

## Plan your ride (modelled on the Fogline Bay Area planner)

Ryan's goal: "Plan your ride" works like the Fogline planner (Ryan's own artifact), for Bentonville mountain biking,
with the most iconic rides and our local touches. Lives inside the main map as a planner panel over the 3D view, opened
from "I want to...", not a separate window. A page of its own stays possible later (for phones or sharing a link).

- [ ] Bike-friendly streets (Ryan, Dec 22): check which streets the map shows as good to ride. Several Ryan knows to be very bike
      friendly are not shown as such. Get the list from Ryan, compare it with what OpenStreetMap says (bike lanes, sidepaths, speed
      limits), keep our own fixes in a list, and use it in the ride planner and in Deal me a day (`city.json` → `rides`)
- [ ] Routing in the browser like Fogline: the bake writes a compact graph of trails, Greenway, paths and quiet roads
      (with LiDAR heights per point); a Web Worker finds routes. Bentonville is small, so no BRouter or GraphHopper
      server is needed. Uses difficulty, one-way and surface tags; replaces the earlier BRouter/GraphHopper idea
- [ ] Start, stops and finish: click the map or pick a trailhead, place or search result; drag a route to reshape it
- [ ] Ride shape: loop, out and back, one way; plan by distance or by time, with a few route ideas side by side
- [ ] Rider settings: hardest trail colour allowed (green, blue, black, double black), flow vs technical, climbing
      (avoid, fine, seek), singletrack vs Greenway and roads, bike (trail, e-bike, gravel), rider speed
- [ ] Route card: distance, time, climb (from LiDAR, counted like the trail climb), mix of trail colours and surfaces,
      trail systems it goes through, a list of the trails in order
- [ ] Elevation strip under the map, coloured by grade, trail colour or surface; hover shows the spot on the map
- [ ] Named climbs and descents on the route (Fogline's categorised climbs, for MTB: the big climbs and the best descents)
- [ ] Iconic rides ("Ride a classic"): a hand-picked list (Ryan) such as Slaughter Pen to Coler, the Back 40 loop,
      the Razorback Greenway end to end, Mount Kessler, a Bella Vista and Bentonville day; each with a short local note
- [ ] Local touches on every route: coffee before, a mid-ride beer or food stop, after-ride patio from our places list
      (bike friendliness, rider hangout, open at ride time), water and repair stands on the way, rentals at the start
- [ ] Ride weather for the chosen day and time (from the riding weather outlook), and trail status once that exists
- [ ] Fly the route in 3D with the rider (from "Ride a trail"), and a turn list
- [ ] GPX: download for a bike computer or phone, import a GPX to see it on the map; save rides on this device
- [ ] Later: describe a ride in words ("2 hours of blue flow from downtown with a beer at the end")

## Upkeep

- [ ] Run `bake/check_trails.sh` weekly on the Mac (launchd), keep the reports
- [ ] Fix OpenStreetMap from the reports: difficulty, one-way, Back 40 systems (to-do list in `bake/README.md`)
- [ ] OZ: hear back from CAST / Trailblazers on using their data (Ryan)
- [ ] Offer the overlay styles (`overlays.ts`) back to living-boston as a pull request

## Corrections done

- [x] Dec 18: Conjunction Junction and Victim of Gravity removed (no longer at Hand Cut Hollow): `trail_names.json` → `retire`
- [x] Dec 18: Bike Works (Bella Vista) and Night Owl Tavern closed: `places_local.json` → `retire`
- [x] Dec 18: Water and restrooms layer on by default
