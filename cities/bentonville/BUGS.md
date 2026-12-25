# Ride Bentonville bugs

Small, quick fixes, separate from the bigger work in `BACKLOG.md`. Newest at the top. When something is fixed, tick it
and say how.

## Open

- [ ] Terrain and roads overlap or roads dip under the ground when zoomed in. Mostly while tiles load (also seen on the
      live Boston site, so the engine's own level-of-detail swap); anything that stays after loading is likely the coarse
      worldwide elevation. LiDAR bake (Dec 16): improved, more detail and truer hills, but some artifacts remain: so the
      rest is likely the engine's tile and road drape, not the ground data.
      Dec 17, Ryan's screenshot at 36.38387, -94.20555 (zoomed in close): a flat grey wedge over the road and tan ground
      cutting through the green. Likely cause found: the engine placed each tile's culling sphere at sea level (Boston),
      and Bentonville sits 300 to 450 m up, so a ground tile whose corner was on screen could be culled, leaving a hole
      (or the coarse 4 km far ground showing through). Spheres now sit on the ground and hold the tile's real heights
      (`web/src/engine/tiles.ts`). Check that spot again; if roads still dip on steep slopes, the next fix is in the bake:
      sample road heights on the ground mesh's own triangles instead of the smooth grid.
      Same day, with ?tint=1 (each ground part its own colour): the bare ground pokes up through roads and parks on
      slopes. That first fix was not it. Cause: the ground mesh is flat triangles on a 31 m grid, but roads and the
      edges of areas took the smooth (bilinear) height between grid points, and road strips stayed level across a
      slope; on LiDAR hills that is metres apart. Fix in the bake (`tools/bake/bake.py`): ground(), the exact height
      of the ground mesh; near tiles cut on triangles; road edges each take the ground's height. Needs a full bake.
      After the bake Ryan reports a great improvement; parked here, reopen if more shows up.
- [ ] Climb figures: now measured from the 2 m LiDAR at bake. Compare a few trails with Strava and note the gap here.

## Fixed

- [x] Buildings too far underground on slopes (the Momentary, Crystal Bridges, and in general). Cause: each building stood on
      the lowest corner of its outline with its whole height counted from there, so the hill swallowed the uphill side.
      Fix in the bake (`tools/bake/seat.py`): the height counts from the middle of the ground under it, the roof stays clear
      of the highest ground, and large outlines on steep ground step down the slope. The Momentary and Crystal Bridges take
      their roofs from the LiDAR survey, block by block (`bake.json` → `measured`). Needs a full bake.

- [x] Ride bar did not show while riding until the browser's developer tools were opened. Cause: its styles had been
      added inside a block that only applies to windows narrower than 900 px; on a wide window the bar was unstyled and
      fell below the map. Opening the developer tools narrowed the page, so it appeared. Moved out; checked with the real
      stylesheet at 1440 and 800 px wide. (A first guess, the blur behind the bar, was wrong.) (`web/src/style.css`)

- [x] Names beside place pins showed for layers that were switched off. Now made again whenever a layer is switched, only
      for places whose layer is on; trail system names hide while every trail layer is off. (`web/src/main.ts`)
- [x] Map layer names in the Layers panel showed a line swatch for places. Now a pin or a sign. (`web/src/ui/app.ts`)
