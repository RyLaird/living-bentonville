# Living Bentonville bugs

Small, quick fixes, separate from the bigger work in `BACKLOG.md`. Newest at the top. When something is fixed, tick it
and say how.

## Open

- [ ] Terrain and roads overlap or roads dip under the ground when zoomed in. Mostly while tiles load (also seen on the
      live Boston site, so the engine's own level-of-detail swap); anything that stays after loading is likely the coarse
      worldwide elevation. LiDAR bake (Dec 16): improved, more detail and truer hills, but some artifacts remain: so the
      rest is likely the engine's tile and road drape, not the ground data. Next: note where and at what zoom they show.
- [ ] Climb figures run low on rolling singletrack (coarse worldwide elevation). Compare a few trails with Strava; should
      improve with the LiDAR bake.

## Fixed

- [x] Ride bar did not show while riding until the browser's developer tools were opened (a repaint). Likely Chrome on Mac
      not painting a blurred overlay above the live 3D canvas: the blur is gone and the bar has its own layer.
      (`web/src/style.css`) Confirm on the Mac.

- [x] Names beside place pins showed for layers that were switched off. Now made again whenever a layer is switched, only
      for places whose layer is on; trail system names hide while every trail layer is off. (`web/src/main.ts`)
- [x] Map layer names in the Layers panel showed a line swatch for places. Now a pin or a sign. (`web/src/ui/app.ts`)
