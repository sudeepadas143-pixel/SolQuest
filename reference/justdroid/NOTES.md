# justdroid.fun mirror

Mirrored 2026-11-29 for reference, like `reference/itshoss/`. Every file the live site actually serves is here (13 MB),
and the copy runs locally: `cd reference/justdroid && python3 -m http.server 8766`, then open http://localhost:8766/.

Not included because the live site returns 404 for them too: `main/assets/brands/*` (exchange logos) and
`main/assets/parachute-sequence/page-*.webp`. The live price feed (api.dexscreener.com / geckoterminal) is fetched at
runtime; offline it falls back to the site's own simulated chart.

## Layout
- `index.html`: **preloader**, a full-screen three.js scene drawn over the real site, which sits underneath in an
  `<iframe src="main/index.html">`. Classic-script three.js (`vendor/three/*.js`: EffectComposer, RenderPass,
  UnrealBloomPass, BokehPass, RoomEnvironment, RoundedBoxGeometry, GLTF + Draco loaders).
- `main/index.html`: **the site**, ES-module three.js via an import map (`main/vendor/three/build/three.module.js` +
  `examples/jsm` addons: GLTFLoader, DRACOLoader, FontLoader, TextGeometry). Config in `main/config.js` (contract
  address, buy-platform URL builders, links); `main/supabase-public.js` reads the admin-set config.
- `main/assets/clanker.glb` (3.9 MB, Draco): the DROID robot, rigged (`?v=rig4`).
- `main/assets/ws-{floor,ceiling,left,right}.webp`: the workshop room's walls (one baked image per side).
- `main/assets/gallery/g*.jpg` + `t*.jpg`: gallery illustrations and thumbs (`list.json`: ids 03–21).
- Fonts: Orbitron Black and Helvetiker Bold as three.js typeface JSON (3D text); Archivo Black, DotGothic16,
  Montserrat, Russo One and Silkscreen from Google Fonts.

## How it plays (code comments are in Indonesian)
1. **Preloader**: a night desert wall with a game-console-shaped device hanging from a **metal ring on a chain**, swinging
   on a pendulum (you can shove it, not pull it). Its CRT screen shows a green phosphor boot and a PRESS START prompt,
   with loading progress read live from the iframe (same origin). You enter with START / A / Enter or a tap on the screen.
   Procedural textures for worn cream paint and rust, die-cut vinyl stickers, two pegboards with 3D tools (gears turn
   on loop, a saw), hazard tape. An ASCII glyph atlas morphs the green phosphor image into the real screenshot
   (`assets/screen/main-*.jpg`) of the site behind. Post: bloom, bokeh and edge chromatic aberration.
2. On START the camera pushes into the CRT and hands over to **the site**: a workshop room built from the four `ws-*` images, with an
   **asymmetric (off-axis) frustum** computed from a "head" position driven by the mouse, so the room looks like a window into a
   box. DROID (a rigged GLB with Idle and Walk clips) stands in the middle; the parachute is part of the back-wall picture.
   A 3D "DROID" title floats above him. Full detail, with line references, in BREAKDOWN.md.
3. The back wall is a **fake macOS desktop** drawn to a canvas texture: menu bar, a Dock with hover zoom
   (apps + BUY + socials, hit-tested on the zoomed geometry), dark title bars with traffic lights and a contract-address chip (a toast/notification
   element exists in the code but is permanently hidden). Side walls: a green hologram screen of DROID, and a live candlestick chart
   (DexScreener → GeckoTerminal OHLCV, simulated until data arrives).
4. Gallery: a 3×3 grid of illustration thumbnails, paged.
