# justdroid.fun: how it works

A full read of the mirror. Line numbers are written as `(L123)` and point at **`index.html`** (the preloader) in
sections 2 and 3, and at **`main/index.html`** (the site) in sections 4 and 5, unless another file is named. Code comments
are in Indonesian; quotes below are translated.

The site is a Solana meme-coin page for "$DROID" (a cream-painted, rusty robot). There is no framework, no bundler and
no build step in what ships: two hand-written HTML files, a vendored three.js in each, a small config module and assets.

| File | Size | What it is |
|---|---|---|
| `index.html` | 66 KB, 980 lines | Preloader: a classic-script three.js **r147** scene drawn on a canvas *over* the site |
| `main/index.html` | 86 KB, 1564 lines | The site: an ES-module three.js **r170** scene (import map) |
| `main/config.js` | 4.7 KB | Contract address, socials, buy-platform URL builders, validation |
| `main/supabase-public.js` | 0.4 KB | Supabase URL / anon key / project slug, imported but **unused** in this build |
| `vendor/three/*.js` | ~770 KB | r147 `three.min.js` + `examples/js` addons (EffectComposer, passes, Bokeh, Bloom, RoomEnvironment, RoundedBox, GLTF, Draco) |
| `main/vendor/three/` | 1.6 MB | r170 `three.module.js` + GLTFLoader, DRACOLoader, FontLoader, TextGeometry, BufferGeometryUtils, `helvetiker_bold.typeface.json` |
| `main/vendor/draco/` | 1.0 MB | Draco wasm decoder, used by both pages |

Note: `NOTES.md` describes a "pull-ring" you pull to enter, and says DROID "stands under a parachute". Neither is quite
what the code does: the ring is the hanger the console swings from (you can shove the console, but you enter with
START / A / Enter / a tap on the screen), and the parachute is a 2D picture in the back-wall wallpaper, not 3D geometry.
Details below.

---

## 1. Architecture

### 1.1 Two documents, one origin

```
index.html  (preloader, z-index 1-2)
 ├─ <iframe id="main" src="main/index.html" inert aria-hidden tabindex=-1>   (L50)  the real site, full-screen, underneath
 ├─ <canvas id="gl">         (L51)  preloader WebGL, position:fixed, z-index 1, fades with .out {opacity:0}
 └─ <div id="boot"><i></div> (L52)  CSS-only amber loading stripe, shown until the preloader's first frame
```

The page starts **both** at once. The browser begins fetching `main/index.html` (and everything it loads) as soon as the
iframe tag is parsed, in parallel with the preloader's 15 synchronous vendor scripts (L54–68). By the time the visitor
presses START, the site behind is already booted, compiled and paused.

`window.clankerPreloader = true` is set in the preloader's `<head>` (L47). The comment: "main/ holds its intro until the
preloader calls startIntro()".

### 1.2 How they talk (all same-origin)

| Direction | Mechanism | Where |
|---|---|---|
| Preloader → site, every frame | **Reads the child's DOM**: `iframe.contentDocument.getElementById('boot-progress')` (`value/max × 0.97`) and `#boot-status` text (trailing dots stripped, max 26 chars) | `pollMain` index.html L705–712 |
| Site → preloader, once | `window.parent.postMessage('main:ready', location.origin)` after the site's boot completes | main L1557–1558 |
| Preloader receives it | listener registered **before** the 3D build so an early message is not lost; checks `e.origin` and `e.source === iframe.contentWindow` | index.html L393 |
| Site asks "am I hidden?" | `heldByPreloader()` reads `parent.clankerPreloader && !parent.clankerEntered`; while true the render loop returns early (still calls `clock.getDelta()`) | main L1484–1488 |
| Preloader → site, hand-off | `releaseMain()`: sets `window.clankerEntered = true`, removes `inert`/`aria-hidden`/`tabindex` from the iframe, calls `iframe.contentWindow.startIntro()` in a try/catch | index.html L972–976 |

Translated comment on why the site pauses (main L1481): "behind the Droid preloader this site isn't visible: don't render
(two WebGL scenes at once = 30 fps on a phone); the loop stays scheduled and resumes once the preloader sets
clankerEntered."

**Ready condition** (L390–391): `BOOT.ready` needs both `BOOT.main` (the postMessage arrived) and `BOOT.shot` (the
screenshot texture for the CRT loaded or failed). Until then, START flashes `LOADING...` and plays a deny beep (L767).

**Race cases handled:**
- If the site is already loaded when the preloader script runs, or later on iframe `load`, a **35 s fallback timer** marks
  `BOOT.main` anyway, so a site that fails to boot still lets you through to its own error screen (L394–396).
- If the preloader releases before the site has finished booting (no-WebGL path, or the fallback), `startIntro` doesn't
  exist yet. When the site finishes, it sees `parent.clankerEntered === true`, so `pre` is false and it calls
  `startIntro()` itself (main L1556–1559).
- No WebGL / any exception in the preloader's async main: remove canvas and boot div, `releaseMain()`, focus the iframe
  (L965–970).

### 1.3 The hand-off (what "entering" looks like)

1. `enter()` (L765): `ENTERING = true`, enter jingle, `setMode('push')`. With `prefers-reduced-motion` it skips straight
   to `reveal()`.
2. **push** (1.2 s, `DUR.push`): camera eases from wherever it is to a pose perpendicular to the CRT, at the distance that
   makes the screen exactly fill the viewport (`screenFrame`, L748–752). Pendulum damping goes up (the console stops
   swinging).
3. **morph** (0.9 s): a full-screen overlay quad is drawn **after** the composer, straight to the canvas. Its four
   vertices start at the LCD's four corners projected to NDC and lerp to the viewport corners; its texture crop lerps from
   "LCD crop" to "full-page cover crop" of the same screenshot; `uMorph` fades out every CRT artefact (L943–959). The
   result: the green phosphor screen grows into a clean full-screen picture of the site.
4. **reveal** (0.4 s): `releaseMain()` (site starts rendering and its intro), canvas gets `.out` (CSS opacity transition
   0.4 s), so the screenshot cross-fades into the live site underneath (L773–777).
5. **teardown** (+60 ms): remove key listeners, dispose every geometry, material and texture by traversal, the overlay,
   screenshot, OSD texture, render target, composer, PMREM; `renderer.dispose()` + `forceContextLoss()`; remove the
   canvas and boot div; close the AudioContext; focus the iframe (L779–790). After this the page is just the site.

The trick that makes it seamless is that `assets/screen/main-desktop.jpg` (1600×1000) and `main-mobile.jpg` (780×1688,
chosen when `innerWidth/innerHeight < .9`, L693) are screenshots of the site's first frame. Caveat: the mirrored
screenshots are from an older build (they show "CA Coming Soon" and a different desk), so the final frame doesn't match
the live one exactly; the 0.4 s cross-fade hides most of it.

Mode times advance with **real** time (`raw`, capped at 0.25 s) once entering, not the 0.05-capped `dt`, "so the
transition takes as long on slow devices" (L902–903).

### 1.4 Load order

**Preloader:** HTML/CSS → Google Fonts CSS (Archivo Black, DotGothic16, Montserrat 700, Russo One, Silkscreen, L32) →
15 vendor scripts (sync) → IIFE → `build()` awaits `document.fonts.load` for each face, **capped at 3.5 s** (L93–97) →
wall/paint/sticker canvases → workshop props → GLB requested (async) → `main()`: screenshot texture, composer, overlay,
listeners → first frame removes `#boot` (L960).

**Site** (main L96–126, L1238–1562):
1. `#boot` overlay (wordmark SVG + `<progress max=6>`) and a 30 s `failBoot` timer with a "Try again" button.
2. `await import('./config.js?v=ca1795930997')` → `loadProjectConfig()`; on error show the `config.js:` message or a
   generic one and stop.
3. Title/description/meta overrides from config; adds `twitter:site`/`twitter:creator` from the X URL.
4. Renderer, scene, camera, room built once with gradient placeholders (`buildRoom()` L1238).
5. Five boot promises tick the progress bar: `screensReady + sequenceReady` ("Five displays ready"), `modelReady`,
   `fontReady`, `galleryReady` (list.json + 18 thumbs), `iconsReady` (otc, dexscreener, stonk icons) (L1536–1543).
   Brand logos and custom social icons load in the background and never block.
6. `await renderer.compileAsync(scene, camera)` (L1545), wait so the boot screen shows for **at least 1.2 s**, render one
   frame, progress = 6, hide `#boot`, define `window.startIntro`, then postMessage or self-start.

`buildRoom()` actually runs three times during boot: placeholder (L1238), after the config microtask (L196), after the
wallpapers load (L1245).

### 1.5 Versioning

Plain query strings, bumped by hand per asset: `config.js?v=ca1795930997` (looks like CA-derived or a timestamp),
`clanker.glb?v=rig4`, `wp-main-parachute.webp?v=2`, `ws-floor.webp?v=2`, other `ws-*?v=1`, screenshots `?v=droid2`,
logo/turntable/wordmark/sequence `?v=droid1`, gallery `?v=2` (`GAL_V`), brands `?v=1`, favicons `?v=2`, OG image `?v=3`.
Both pages load the GLB with the **same** URL (`main/assets/clanker.glb?v=rig4`) so the second load is an HTTP cache hit.

### 1.6 Config and "admin"

`main/config.js`:
- `CONFIG` (frozen defaults): all-string keys `twitter_url, telegram_url, community_url, dexscreener_url, *_icon_url,
  contract_address, buy_platform, chart_platform, title, description, connection_status, chain, pair_label`
  (`pair_label: 'DROID | Anthropic'`).
- `httpsUrl(v)`: only `https:` URLs with no username/password, else `null`.
- `validateConfig`: every key must be a string; CA must match `^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$`
  (EVM or base58 Solana); social URLs must pass `httpsUrl` or boot fails; icon URLs that fail are blanked; up to 8 extra
  `social_links` `{label ≤40 chars, url, icon_url}`; everything frozen.
- `BUY_BUILDERS` (comment: "same as admin-melly/lib/platforms.ts; CA always encoded"):

  | id | URL |
  |---|---|
  | float | `https://www.floatlaunch.xyz/tokens/{CA}` |
  | pumpfun | `https://pump.fun/coin/{CA}` |
  | stonkfun | `https://www.stonkfun.xyz/token/{CA}` |
  | jup | `https://jup.ag/swap/SOL-{CA}` |
  | raydium | `https://raydium.io/swap/?inputMint=sol&outputMint={CA}` |
  | axiom | `https://axiom.trade/t/{CA}` |
  | bullx | `https://bullx.io/terminal?chainId=1399811149&address={CA}` |
  | pons | `https://www.ponsfamily.com/launchpad/{CA}` |
  | uniswap | `https://app.uniswap.org/swap?outputCurrency={CA}&chain={chain}` |
  | pancakeswap | `https://pancakeswap.finance/swap?outputCurrency={CA}` |
  | `custom:<template>` | template with `{CA}` replaced (encoded), then `httpsUrl`-checked |

- `getChartBrand(url, platform)`: explicit `chart_platform` if known, else hostname of the DexScreener URL mapped through
  `dexscreener.com / birdeye.so / axiom.trade / photon-sol.tinyastro.io / geckoterminal.com`.
- `SITE` (live values): chain `solana`, X `https://x.com/justdroid`, CA `6i1z27nNKiycr5Y5oQnPgpe74ULdRhGxn7rDQFxBpump`,
  `buy_platform: 'pumpfun'`, `chart_platform: 'dexscreener'`. `loadProjectConfig()` copies `SITE`, derives
  `dexscreener_url = https://dexscreener.com/solana/<CA>` and validates.

**Supabase is vestigial.** `config.js` imports `SUPABASE_URL, SUPABASE_ANON_KEY, PROJECT_SLUG` from
`supabase-public.js` ("Generated by node build-config.mjs", slug `clanker2`) but never uses them; the comment above `SITE`
says "local settings (no Supabase)". The admin panel the comments mention (`admin-melly`) isn't in the mirror. The page
still ships the public anon JWT.

### 1.7 Fallbacks summary

| Failure | Behaviour |
|---|---|
| Fonts slow | 3.5 s cap, canvas text uses fallbacks (`"Arial Black"`, `Courier New`, …) |
| No WebGL in preloader | skip straight to the site |
| Site never posts ready | 35 s after iframe load, START is allowed anyway |
| Screenshot 404 | `BOOT.shot = true` anyway; CRT shows phosphor-black (`uHasScreen` stays 0) |
| Site asset fails | 30 s timer or any boot promise rejection → "Assets failed to load" + Try again (reload) |
| Orbitron font JSON fails | falls back to `helvetiker_bold.typeface.json` |
| Parachute sequence 404 (it is) | static `wp-main-parachute.webp` |
| Brand logo 404 (they all are) | hand-drawn canvas icon or a text label ("BUY", "CHT") |
| Custom icon without CORS | `crossOrigin='anonymous'` makes it fail to load rather than taint the canvas → default icon |
| DexScreener / GeckoTerminal fail or offline | simulated candles and fake stats |

---

## 2. Preloader in depth (`index.html`)

### 2.1 Setup (L71–114)

- Helpers: `clamp`, `lerp`, cubic `ease` in-out, `rnd(a,b)`, `col(hex)` = sRGB→linear `Color`.
- Flags: `RM` (reduced motion), `COARSE` (pointer: coarse), `SMALL` (min viewport side < 640), `LOW = COARSE || SMALL`.
- Renderer: `antialias:false` (MSAA is done on the composer target instead), `outputEncoding = LinearEncoding`,
  `NoToneMapping` (tone mapping, grading and gamma happen in the final shader), `PCFSoftShadowMap`, clear black.
  `ANISO = min(8, maxAnisotropy)`. Pixel ratio `min(dpr, LOW ? 1.75 : 2)`.
- Camera: `PerspectiveCamera(30°, 1, 0.05, 60)`.
- Environment: `PMREMGenerator.fromScene(new RoomEnvironment(), 0.04)` → `scene.environment`. Every material then turns
  `envMapIntensity` down (0.08–0.45) so reflections are a hint, not chrome.

### 2.2 "Poster space" (L82–83)

The whole console was designed on a **1200×1500 px comp** and placed with two converters:

```js
const wx = x => (x - 600) / 600;   // 600 px = 1 world unit, x centred at 600
const wy = y => (820 - y) / 600;   // y flipped, origin at poster y = 820 (the device centre)
```

So every part is placed in pixels read off the design: wall mount `(603, 70)`, ring `y 170`, swing pivot `y 245`, chain
ends `y 432`, body hole `y 437`, screen centre `y 637.5`, bezel opening `y 470–805`, label `y 833`, D-pad `(445, 968)`,
A `(705, 1015)`, B `(812, 938)`, START/SELECT caps `(570|632, 1131)`, body spans `y 420–1220` (so
`BH = 800/600 = 1.333`, `BW = 1.0`). World origin = device centre. The back wall is a 9×6 plane centred at `y = 0.1`
(`WALL`, L117) at `z = 0`.

### 2.3 The hanging console and its "pull-ring" (L541–561, L761–762, L879–885)

Hierarchy:

```
scene
 ├─ mount      RoundedBox .088×.12×.05 at (wx 603, wy 70)       colour #6c4c3b
 ├─ ring       Torus r .124, tube .0075, at (0, wy 170, .03)    "metal" #a89880, metalness 1, rough .34
 └─ swing      Group at pivot (0, wy 245, .03)    ← rotated by the pendulum
     └─ dev    Group offset (0, -PIV, -.03)       ← so dev's local coords = world coords at rest
         ├─ 5 chain links: Torus r .017 tube .0045, scaled y×1.55, every other link rotated 90° about Y
         ├─ holeRing: Torus r .029 through the body hole, rotated y = π/2.3
         └─ body, bezel, LCD, glass, decals, D-pad, A/B, START/SELECT
```

There is **no pull gesture**. Interaction is a damped pendulum you can shove:

```js
// per frame (L880-884); still = camera is pushing in / morphing / revealing
sw.w  += (-11.5*sin(sw.th) - (still ? 14 : 1.6)*sw.w) * dt;  sw.th += sw.w*dt;  sw.th = clamp(sw.th, -.6, .6);
sw.tww += (-30*sw.tw - (still ? 18 : 2.6)*sw.tww) * dt;      sw.tw += sw.tww*dt;   // small twist spring
if (still) { sw.th *= exp(-dt*8); sw.tw *= exp(-dt*8); }
swing.rotation.z = sw.th;  swing.rotation.y = sw.tw*.25;  ring.rotation.z = sw.th*.35;
```

- `g/L = 11.5` → natural period about 1.85 s. Starting angle 0.2 rad (0.02 with reduced motion), so it is already swaying
  when the page opens.
- `kick(v, t)` adds angular velocity (L762). Clicking the **body** kicks by `-localX × 0.5` plus a random twist (L849);
  **dragging** the body kicks by `dx × 0.0016` per pixel (L861); every button press adds a tiny random kick (L805).
- The ring itself turns at 35% of the swing angle, so the hanger reads as connected.

### 2.4 Console body and controls (L563–641)

- `ext(shape, depth, bevel)`: `ExtrudeGeometry` with bevel, `curveSegments: 24`, translated by the bevel so the back sits on
  z=0. `rrShape(w,h,r)`: rounded-rect `Shape` with `absarc` corners.
- **Body**: rounded rect 1.0×1.333, r .045, a round hole (r .017) for the chain, depth .07, bevel .012, offset `GAP .012`
  off the wall. Material: white × worn-paint map (repeat 1.1), roughness .62 × plastic map, bump = plastic map at
  `.0006`, metalness .15, env .14. `FZ = GAP + BD + 2·BV` is the face plane all decals sit on.
- **Bezel**: dark (`#2a1913`, rough .36) rounded rect .9×.558, r .03, 2 mm thick.
- **CRT** `.87 × .87·146/240` plane with the CRT shader (2.5), plus a **glass** plane `.884 × .542`: `MeshStandardMaterial`
  white, roughness .06, metalness 1, opacity .055, `alphaMap` = diagonal glint gradient, `envMapIntensity 2.2` (a streak of
  room reflection across the tube).
- **Decals** (L591–604): planes with `transparent, alphaTest .02, depthWrite false, polygonOffset -2`, a hair in front of
  `FZ`:

  | Decal | Size | Poster pos | Rot |
  |---|---|---|---|
  | `DROID` stencil plate (`makeLabel`) | .42×.0656 | (600, 833) | 0 |
  | Robot-head sticker | .15 | (640, 905) | -.08 |
  | Caution triangle | .12 | (368, 1160) | .1 |
  | `DROID!` sticker (orange gradient, skewed) | .28×.096 | (600, 1078) | -.06 |
  | `UNIT-07` sticker (blue, DotGothic16) | .2×.062 | (822, 1050) | .12 |
  | `BEEP` sticker (cream→rust, underline) | .26×.123 | (708, 1180) | -.16 |
  | `START  SELECT` labels | .26×.0325 | (600, 1151) | 0 |
  | Speaker grille | .125 | (822, 1132) | 0 |

- **D-pad** (L606–618): recess disc r .176 (`#4a3226`); a 12-point cross shape (arm half-length .136, half-width .045)
  extruded .014 with bevel .007, colour `#6c4c3b`; arrow marks on a transparent plane on top.
- **A/B** (L620–635): pill recess along the A→B line (`atan2` for its angle, length + .17, height .162); buttons are a
  **`LatheGeometry`** of a 6-point profile (radius .064, height .03, rounded shoulder), 48 segments, rotated to face +Z.
  `MeshPhysicalMaterial` `#c9824a`, roughness .32, clearcoat .6/.3, emissive `#4a2208` × .35. Letter on a circle plane.
- **START/SELECT** caps: rounded rect .08×.022 extruded .005, `#8c6a4f`.
- Pressing: every frame each control's z lerps to `base − depth` (A/B 12 mm, caps 4 mm) with `k = 1 − 0.0005^dt`; the
  D-pad tilts ±0.1 rad on X/Y by direction (L887–891).
- Every pickable mesh carries `userData.ctl` (`body`, `screen`, `dpad`, `A`, `B`, `START`, `SELECT`).

### 2.5 The CRT screen (L316–387)

**Sizes.** `LW×LH = 240×146` is the screen aspect. The OSD canvas is `480×292`. The ASCII grid is
`ASCII_COLS = 120` columns × `round(.6·120·146/240) = 44` rows (glyphs are 0.6 as wide as tall).

**Inputs:** `tScreen` (the screenshot, raw sRGB, no mipmaps), `tOsd` (boot text canvas), `tGlyph` (ASCII atlas),
`uCrop` (vec4 offset/scale into the screenshot), `uMorph` 0→1, `uLinear` (1 inside the scene, 0 for the overlay),
`uBright` 1.12, `uAlpha`, `uHasScreen`.

**Helpers:**
- `coverCrop(texAspect, targetAspect, out, roi)` (L325–330): CSS `object-fit: cover` in UV space, inside a region of
  interest.
- `brightRoi(img)` (L332–341): draws the screenshot at 160 px wide, finds the bounding box of pixels with luma > 45 and
  returns it as a UV rect. The site's screenshot has black margins around the room; this crops to the lit room
  automatically, so the CRT shows the room and not black bars.
- `makeGlyphs()` (L343–348): atlas of the 10-char ramp `' .:-=+*#%@'`, 32×48 px cells, white bold DotGothic16 on
  transparent.

**Fragment shader**, step by step (`fx = 1 − uMorph` scales every artefact so they all die during the morph):
1. Barrel: `c = uv·2−1; c *= 1 + .035·fx·dot(c,c)`.
2. Rounded tube corners: rounded-box SDF with radius `.085·fx`, smoothstep ±.004 → `inside` mask.
3. Chromatic aberration: R and B sampled ±`.0022·fx` in x.
4. **Phosphor tone**: `pl = smoothstep(.42,.9,luma)·.85 + .12·luma` (strong contrast: the sunset sky goes dim, the cream
   robot and clouds glow).
5. **ASCII layer**: sample the screenshot at the *centre of the current grid cell*, quantise its luma to 10 levels, pick
   that glyph from the atlas with the cell's fractional coords → `glyph` alpha.
6. `phos = vec3(.32,1,.28)·(.03 + pl·.85)·(.85 + .22·glyph) + vec3(.008,.025,.008)`: the per-pixel image stays
   readable and the ASCII is only a 22% texture on top.
7. `col = mix(phos, real, smoothstep(0,.65,uMorph))`: green decays into the true colours.
8. OSD composited over (`mix(col, osd.rgb, osd.a)`).
9. Scanlines `cos(uv.y·146·2π)` (depth .26), RGB shadow mask with period 3 px over `240·3` columns (dimming .72, boost
   1.18, half strength), rolling bar `fract(uv.y + t·.13)`, 57 Hz flicker ±2.5%, corner vignette.
10. `col *= inside · mix(uBright, 1, uMorph)`; if `uLinear`, `pow(col, 2.2)` so the in-scene version is linear for the
    post chain.

**Boot OSD** (L390–425), redrawn every frame:
- Background `#071407`; DotGothic16 16 px green `#7dff6a` lines appearing at 0.25 s + 0.3 s each: `DROID v0.3`,
  `MEM CHECK ........ OK`, `SERVO BUS ........ OK`, `MOUNT /main ......`.
- After 1.3 s: progress bar (track `#2f7a28`, fill green) and `NNN%  <status from the site's #boot-status>`.
- Blinking block cursor at 1 Hz.
- When ready, the boot layer fades over 0.6 s and **`PRESS START`** blinks (visible 2 of every 3 ticks at 1.6 Hz) in
  Silkscreen 16 px, `#e0a368` on a `rgba(26,16,11,.78)` rounded pill. Temporary flashes (`LOADING...`, `SOUND ON/OFF`)
  use the same pill for 1.2 s.

### 2.6 Procedural canvas textures (L116–314)

Everything except the screenshot and the GLB is drawn at load time.

| Texture | Size | Recipe |
|---|---|---|
| **Wall** `makeWall` (L142–201) | 3072×2048 (2048×1365 on LOW) | Sand concrete `#c4ab8a`; 260 radial blotches (dark `120,90,66` / light `232,214,182`, α .08–.22). On a **second canvas**: radial "washes" of rust, amber, bronze, a faint sky-blue `rgba(68,104,177)`, oil stains behind the pegboards, 40 drip lines; composited **twice with `multiply`**, once with `blur(0.07 units)` at α .75 and once `blur(0.02)` at α .8 = soft overspray halo + core. Then pegboards and hazard tape (below), a radial room fall-off, 420 curved scratches (light or dark), ±13 per-pixel grain via `getImageData`. |
| **Wall bump** | half res | grey 128 + 900 radial pores (60 or 200) + ±45 noise |
| **Pegboards** `paintWorkshop` (L120–140) | on the wall | Two boards `[-2.45,-.7]→[-.72,1.35]` and mirrored; drop shadow, diagonal gradient `#9a7650→#7a5a3c`, border `#4a3020`, holes every 0.065 units (dark dot + light lower-half crescent = bevelled hole) |
| **Hazard tape** | on the wall | Strip `y −1.02…−1.14` full width: dark base, 45° amber stripes `rgba(216,164,48,.85)` every .16, then 260 `destination-out` dots = worn paint |
| **Plastic** `makePlasticMap` (L203–211) | 1024², repeat | grey 150, 260 random scratch lines, ±17 grain. Used as roughness and bump map on almost every prop |
| **Worn paint** `makeWornPaint` (L214–234) | 1024², repeat | Sand `#edcf91`, 140 dirt blotches, 900 rust specks (radius `rand³·9+.6` = mostly tiny), 160 peel strokes. Repeated because ExtrudeGeometry UVs are world coords |
| **Stickers** (L237–267) | 256² / custom | "Die-cut vinyl" look: **stroke the shape/text with a thick dark outline first** (`lineWidth = h·.2`, round joins), then fill with a vertical gradient. `stickerText(str,font,w,h,fill,fill2,line,skew,rot,extra)` with a shear transform and an `extra` callback for highlights. The robot head is an egg ellipse with rust specks, dome arc, visor curve and two eyes; caution is a rounded triangle `#e8b23a` with a `!` |
| **DROID plate** `makeLabel` | 1024×160 | Russo One 104 px, sheared −0.24, x-scale 1.05, letter-spacing 8 px; light offset copy (emboss), gradient `#5a3a28→#36211b`, then two `destination-out` horizontal bars = **stencil cuts** |
| **Letters / D-pad marks / START-SELECT / grille** | 128–512 | Letter with highlight offset; four chevrons + centre dimple; Montserrat 700 letter-spaced; 6×6 hole grid with two corners cut, each hole with a light lower lip |
| **Dust sprite** | 64² | radial white gradient |
| **Glass glint** | 256² | diagonal band at 38%, used as `alphaMap` |

### 2.7 Workshop props (L460–527)

Built in world space on the wall, all `castShadow`/`receiveShadow`. Materials: **rust** `#9a6a44` metal .75 rough .55,
**steel** `#a8a196` metal .9 rough .35 (both with plastic roughness maps), **amber** `MeshPhysicalMaterial #e0a368`
clearcoat .6.

- **Gears**: a `Shape` of `teeth × 4` points (root radius `.82r`, tooth from 18% to 46% of the pitch), a centre hole and
  5 lightening holes, extruded .028 with bevel, plus a steel axle cylinder. Big (r .27, 16 teeth, rust) at (−1.32, .9);
  small (r .155, 9 teeth, steel) meshing beside it; a "peek" gear (r .14, 10 teeth) behind the console at (.63, .48),
  "visible on phones". Loop: `big.z = t·.22`, `small.z = −a·(16/9) + .2` (`ratio` is returned as 16/9, so it turns at
  the right gear ratio), `peek.z = −a·1.4`. Off with reduced motion.
- **Wrench**: rounded-box handle + full torus ring end + a 1.45π partial torus as the open jaw.
- **Screwdriver**: amber handle cylinder, steel shaft, 4-sided cone tip.
- **Hammer**: amber shaft + rounded-box steel head, hung upside down.
- **Saw**: a `Shape` with 14 alternating teeth, extruded 4 mm (no bevel), rounded-box amber grip.
- **Shelf** with four hex nuts (6-segment cylinders).
- **Pegs**: tiny steel cylinders where each tool hangs.
- **A second DROID**: the same GLB (`main/assets/clanker.glb?v=rig4`, shared cache) scaled to 0.78 tall, recentred so
  its pivot is the top of the head and its back is flush with the wall, colour multiplied to `(.62,.55,.46)` and
  `envMapIntensity .25` "dim and warm like the other tools", hung on a peg at (1.32, .3). No animation. Draco decoder
  disposed afterwards.

### 2.8 Lighting (L643–651)

| Light | Colour | Settings |
|---|---|---|
| Hemisphere | sky `#ffd9a8`, ground `#2a1810` | .22 |
| Key spot ("desert sun from top-left") | `#ffd9a8` | intensity 1.55, distance 9, angle .5, penumbra .85, decay 1.4, at (−.65, 2.9, 2.6) → (0, .15, 0); shadow 2048² (1024 LOW), bias −.0003, normalBias .004, near 1 far 7 (`radius 5` has no effect under PCFSoftShadowMap) |
| Fill spot ("cool sky accent from the right") | `#4468b1` | .65, distance 10, angle .7, penumbra 1, at (2.8, .6, 1.8) |
| Rim point | `#ffc890` | .6, distance 3, at (.9, 1.6, .6) |
| CRT glow point | `#7dff6a` | .45, distance .9. **Bug:** the line that positions it and adds it to `dev` is inside the `//` comment on L651, so this light is created and never added |

**Dust motes** (L653–658): 140 points (70 LOW), `PointsMaterial` size .012, additive, opacity .4, colour `#ffe8c8`, each
with a small velocity plus a sine sway; wrapped vertically, bounced at x ±1.6 and in z.

### 2.9 Post-processing (L663–685, L714–741)

`EffectComposer` on a **HalfFloat** render target with **4× MSAA** on WebGL2:

1. `RenderPass`.
2. **`BokehPass`**: focus = camera distance to `focusTgt`. During the intro, aperture `.012 + .05·phase` and maxblur
   `.0035 + .009·phase` (wide open at the start, closing as the crane finishes); in idle .012/.0035. Enabled only in
   intro, or idle on non-LOW devices; off during push/morph.
3. **`UnrealBloomPass`** strength .62, radius .55, threshold .9, at **half** resolution.
4. **Final `ShaderPass`**:
   - edge chromatic aberration: offset `d·|d|²·.005` (zero in the centre, grows towards corners);
   - **ACES** fit `(x(2.51x+.03))/(x(2.43x+.59)+.14)` on `c·uExp`;
   - warm lift in the shadows: `+vec3(.05,.03,0)·(1 − smoothstep(0,.5,luma))`;
   - saturation ×1.08;
   - vignette `smoothstep(.95,.18,length(d·(1,1.12))·1.22)²`;
   - manual gamma `pow(1/2.2)`;
   - film grain ±.025 from a hash of `uv·res + fract(t·13)`.

The morph overlay is rendered afterwards with `autoClear = false` into the default framebuffer (L956), so it is not
tone-mapped or bloomed (`uLinear = 0`).

**Adaptive resolution** (L961–963): after 1.5 s, average 90 frames; if slower than 38 fps and PR > 1, drop PR by 0.5 once
and resize.

### 2.10 Camera moves (L743–760, L902–941)

- `frame(target, halfH, halfW)` = distance at which a box fits the 30° frustum, whichever axis is tighter.
- **Intro** (4.2 s, 1.2 s with reduced motion): from `(.28, 1.2, 1.05)` looking at `(0, 1.08, .03)` (close on the ring and
  mount) to the idle frame (target `(0,.1,0)`, fit 1.27 high or .64 wide). Ease in-out, plus `+sin(u·π)·.12` vertical arc.
  The focus point pulls from the ring to the console face between 25% and 80% of the move.
- **Idle**: idle frame + mouse parallax (`±.16` x, `±.1` y, scaled by distance / 4.6) + slow drift sines (0.21 / 0.17 Hz);
  exponential follow `1 − .004^dt`. Mouse is smoothed by `1 − .02^dt`.
- **Push / morph / reveal**: see 1.3. On portrait screens the width term wins, so the camera pulls back to keep the whole
  console in view.

### 2.11 Input (L791–866)

| Input | Action |
|---|---|
| `Enter` | START → enter |
| `Z`, `J`, `Space` | A → enter |
| `X`, `K` | B (feedback only) |
| `Shift` | SELECT → toggle sound, flashes `SOUND ON/OFF` |
| Arrows / WASD | D-pad (visual tilt + click only) |
| Tap/click the CRT | enter |
| Tap/click a button mesh | that button |
| Press on D-pad | 8-way direction from the hit point in the pad's local plane: ray ∩ plane, `atan2`, a direction counts when `|sin|` or `|cos| > .38`, dead zone r .016 |
| Click / drag the body | kick the pendulum |

Details: press **edges** only (`ctlState` counts held sources so key + pointer don't double-fire); multi-touch tracked in a
`Map` by `pointerId` with pointer capture; `navigator.vibrate(8)` on presses, 5 on D-pad changes; key repeats are
swallowed; window `blur` clears everything; hover cursor is `pointer` on controls and `grab` on the body; context menu
blocked. The canvas has a full `aria-label` explaining the keys (L51).

### 2.12 Audio (L427–457)

All Web Audio, no files. The context is created on the first press (autoplay rules) and suspended while the tab is
hidden (L866).

| Sound | Recipe |
|---|---|
| Room hum | 100 Hz sawtooth → low-pass 220 Hz → gain .018, continuous |
| Air | 2 s of leaky-integrated white noise (`last = (last + .02·rand)/1.02`, ×3.2: brown-ish), looped, gain .05 |
| `click` | 25 ms noise burst low-passed at 4 kHz + 20 ms 2200 Hz square blip |
| `deny` | 120 ms 180 Hz square |
| `enter` | square arpeggio C5–E5–G5–C6 (523/659/784/1046 Hz), 120 ms notes 90 ms apart, + a 120 Hz sawtooth sweeping up 900 Hz over 1.1 s from +0.3 s, + 0.5 s noise whoosh (LP 2.5 kHz) |

`tone(f, dur, type, vol, slide, delay)` uses exponential gain decay to .001 and an optional exponential pitch ramp.
Buses: SFX gain .5 → master .9 (0 when muted).

### 2.13 Mobile handling

`LOW` → wall texture 2048 instead of 3072, shadow map 1024, 70 dust motes, PR cap 1.75, no bokeh in idle, portrait
screenshot under aspect .9, camera framing by width. Touch works through the same pointer handlers
(`touch-action: none` on the canvas), with haptics. Resize also listens to `visualViewport`.

---

## 3. Main site in depth (`main/index.html`)

### 3.1 Renderer and world units (L127–149)

- `WebGLRenderer({antialias:true})`, PR `min(dpr, 2)`, PCFSoft shadows, **ACESFilmic** tone mapping, r170 defaults
  (sRGB output, physically based light units).
- Scene background black, `Fog(0x000000, 14, 30)` (only reaches anything when the room is made very deep).
- The **screen is a window at z = 0**, `H = 3` units tall; the room extends into −z.
  `W = H · max(2, aspect)` (never narrower than 2:1), `DEPTH = W · depthScale` with `depthScale = 0.4` default
  (range 0.4–2.5). At 16:9: `W = 6`, `DEPTH = 2.4`.

### 3.2 The workshop room (L611–691)

`buildRoom()` builds five planes, each a "monitor" with its own canvas texture:

| idx | Surface | Plane | Rotation | Position | Image |
|---|---|---|---|---|---|
| 0 | back wall (main screen) | W × H | — | (0, 0, −DEPTH) | `wp-main-parachute.webp` 1774×887 |
| 1 | floor | W × DEPTH | x −π/2 | (0, −H/2, −DEPTH/2) | `ws-floor.webp` 1536×1024 |
| 2 | ceiling | W × DEPTH | x +π/2 | (0, H/2, −DEPTH/2) | `ws-ceiling.webp` 1536×1024 |
| 3 | left | DEPTH × H | y +π/2 | (−W/2, 0, −DEPTH/2) | `ws-left.webp` 1400² |
| 4 | right | DEPTH × H | y −π/2 | (W/2, 0, −DEPTH/2) | `ws-right.webp` 1400² |

The `ws-*` images are pre-rendered paintings of a workshop (comment: "walls/floor/ceiling = robot workshop
(scripts/render-workshop.mjs)"): a concrete floor with yellow bay lines, "DROID WORKS / BAY 07" and a hazard strip at its
bottom edge; a ribbed ceiling with two fluorescent tubes; rusty corrugated side walls with dark wainscoting and hazard
tape.

**How an image becomes a wall** (`desktopTexture`, L470–480): a canvas **736 px wide** and `736·h/w` tall (W=6,
DEPTH=2.4: back 736×368, floor/ceiling 736×294, sides 736×920), the image drawn with `coverDraw` (CSS `cover`, centred
crop), then `drawDesktopUI` on top. The material is `MeshStandardMaterial({map, emissive: white, emissiveMap: same
texture, emissiveIntensity: .45, roughness .85})`: the walls are lit by the room *and* glow like monitors. Because the
crop is "cover", the room's proportions decide how much of each painting shows; nothing is UV-mapped by hand.

**Each wall is also a light** (L630–634): a `PointLight(colour, 3, 0, 2)` 0.55 units in front of the wall's centre,
coloured by `avgColor(img)`: draw the image into a **1×1 canvas** to get the average, then raise saturation ×1.3 and
lightness to at least 0.5.

**Frame and seams:**
- 8 dark boxes (`#4a3226`, 6 mm, `MeshBasicMaterial`, not tone-mapped) along every edge where two "monitors" meet.
- **Bezel** (L668–680): an `ExtrudeGeometry` ring, outer rounded rect `(W/2+.14) × (H/2+.14)` r .22, hole `W/2 × H/2`
  r .12, depth .18, bevel .025×3, at z −.18 (front face ≈ z 0.025). Material white, metalness .05, roughness .96, with
  the **chipped-paint** map + bump (scale 1.6). It is the picture frame of the "window".
- **Broken cables** (L520–547): three `CatmullRomCurve3` → `TubeGeometry` (r .014, jacket `#1a1411`) hanging from the
  bezel into the opening, three splayed copper strands (`#c87a3a`) at each tip, and per tip a spark rig: additive
  `Sprite` flash (`#bfe0ff`), 22 additive `Points` (`#ffe0a0`, size .045), and a `PointLight #9cc8ff`.
  `updateSparks` (L549–570): fire every 1.2–3.7 s (30% chance of a 0.15 s double-tap; ×3 slower with reduced motion),
  0.3 s life, random flicker (×1 or ×.35), light up to 7, particles get random velocities and gravity 4.
- **Desk** (L573–609) against the left wall, modelled at human scale then scaled ×0.68 so it is about half the robot's
  height: rust-textured top, steel legs and rails, a keyboard with **48 separate keycap boxes**, a tilted mini status
  screen (green `#6dff7a`, unlit material), a CPU tower with green and amber LEDs, four tube cables running into wall
  sockets. Length `min(1.7, L·.62/.68)`.

**Textures** (L484–516): `rustTex()` 512² (base `#5a3a26`, 220 rust blooms, 1400 specks, 120 cream scratches) and
`chippedPaint()` 1024² colour + bump: base `#6a5442`, 260 dirt blotches, **180 random 7–12-sided polygon chips** filled
with rust (`rgb(120–160, 58–78, 28–40)`) or bare steel `#8f877a`, a light rim stroke on each chip (lifted paint edge),
and the same polygons stamped darker into the bump map so chips are recessed. Both are cached across rebuilds.

**Rebuilds:** `buildRoom()` disposes the previous group (keeping the cached textures) and rebuilds everything on boot,
resize and depth change; it also re-places the 3D title and re-pins the windows to their walls.

### 3.3 The off-axis ("window into a box") projection (L1260–1270, L1298–1309, L1453–1478)

The camera never rotates. It sits at the virtual head position `(hx, hy, hz)` looking down −z, and its projection matrix
is rebuilt every frame as an **asymmetric frustum through a fixed rectangle on the z = 0 plane**:

```js
function updateProjection(hx, hy, hz) {
  const s = NEAR / hz;                                       // similar triangles: plane z=0 → near plane
  const viewH = Math.max(H + .4, (W + .4) / aspect()) * 1.22; // the rectangle seen through the "window"
  const viewW = viewH * aspect();
  camera.projectionMatrix.makePerspective(
    s * (-viewW/2 - hx),   // left
    s * ( viewW/2 - hx),   // right
    s * ( viewH/2 - hy),   // top
    s * (-viewH/2 - hy),   // bottom
    NEAR, FAR);            // 0.1, 100
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.position.set(hx, hy, hz);
}
```

In general form: for a screen rectangle `[x0,x1]×[y0,y1]` at z = 0 and an eye at `(ex, ey, ez)`, the near-plane extents
are `left = n(x0 − ex)/ez`, `right = n(x1 − ex)/ez`, `bottom = n(y0 − ey)/ez`, `top = n(y1 − ey)/ez`. Here the rectangle
is not the room opening (W×H) but a larger `viewW × viewH` centred on it: the opening plus 0.2 units each side, ×1.22,
widened to the viewport aspect. So the bezel always sits inside the viewport with a black margin, and the
rectangle stays pinned to the browser edges while the head moves. The room behind shears like a real box seen through a
window.

At 16:9, `W = 6`: `viewH = max(3.4, 6.4/1.778) · 1.22 = 4.39`, `viewW = 7.81`, so the room opening fills about 77% of
the width. On a portrait phone (aspect 0.46) `W` is still 6 (2:1 minimum), so `viewH ≈ 17`: the room shrinks to a
letterboxed band about 18% of the screen height (matches `assets/screen/main-mobile.jpg`).

**Head position from the mouse** (head tracking was removed on purpose; translated comment, L1298–1301: "meme-coin users
are suspicious of sites that ask for device permissions, so the code must not even remain to be found in DevTools"):

```js
target.x = -DIRX * clamp(mx - .5, -.5, .5) * 1.8 * W * 0.7;   // ±0.63·W
target.y = -DIRY * clamp(.5 - my, -.5, .5) * 1.8 * H * 0.7;   // ±0.63·H
// z fixed at 4.5
```

It is deliberately **inverted** ("cursor right → virtual head left, room shifts the other way", a user request). `X` / `Y`
keys flip each axis. Smoothing is an adaptive brake (L1473–1479): `k = 1 − exp(−dt · clamp(3·dist, .7, 12))`, so jitter
is damped hard and big moves stay quick. While a window is being dragged the head stays still.

**Alternative "lock" mode** (`M` key, L1276–1296): a normal 50° camera orbiting the back wall's centre at radius
`R = map(head.z, 2.2…9 → max(.8, DEPTH−2.5)…DEPTH+.3)`, yaw/pitch = `head·0.06` clamped to `asin(.8·(W/2)/R)` and
`asin(.8·(H/2)/R)`.

`[` / `]` change `depthScale` by 0.05 and rebuild the room (a hidden `<input type=range>` still exists, L80–81).

### 3.4 DROID, the character (L739–885)

**The asset** (`main/assets/clanker.glb`, 3.94 MB, inspected with gltf-transform):

| Property | Value |
|---|---|
| Generator | Khronos glTF Blender I/O v4.5.48 |
| Compression | `KHR_draco_mesh_compression` (required) on POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0 |
| Mesh | 1 mesh `Mesh_0` (node `Clanker`), 1 primitive, **165,150 vertices, 299,102 triangles**, u32 indices, ~12 MB on GPU |
| Material | `Material_0`, double-sided, opaque: baseColor + normal + metallicRoughness |
| Textures | three **2048×2048 JPEGs** (base 1.53 MB, normal 735 KB, MR 692 KB), ~22 MB VRAM each uncompressed |
| Skin | `ClankerRig`, **16 joints** |
| Bones | `hips` → `spine` → (`neck` → `head`), (`upperarm.L` → `forearm.L` → `hand.L`), (`upperarm.R` → `forearm.R` → `hand.R`); `hips` → `thigh.L` → `shin.L` → `foot.L`, `thigh.R` → `shin.R` → `foot.R`. `hips` carries a 180° X rotation |
| Clips | **`Idle` 4.0 s** (48 channels, 929 keys), **`Walk` 1.0 s** (48 channels, 473 keys); T/R/S on all 16 bones. Comment: "1 cycle = 2 steps" |
| Rig style | comment (L740): "rigid robot rig (scripts/blender/rig-clanker.py): 16 bones, each mesh part follows one bone 100%" |
| Bind-pose bbox | x ±0.95, y −0.93…0.94, z −0.21…0.20 (as reported; not the skinned pose) |

GLTFLoader strips dots from node names, so `upperarm.L` is found as `upperarmL` (L779–781).

**Placement:** scaled so the model is 0.85 units tall in the 3-unit room (`.85 / bboxHeight`); `frustumCulled = false`
("skinned: rest bbox ≠ pose"); feet on the floor at `y = −H/2 − minY·scale`; starts at `z = −0.45·DEPTH` (in front of the
back wall, under the wallpaper's parachute, which is why it reads as having just landed).

**Clip blending** (L811–815): both clips play all the time. `Idle` weight `1 − walkAmp`, `Walk` weight `walkAmp`. Walk's
`timeScale = 0` and its time is **set from a phase accumulator**: `walkCycle.time = (walkPhase / 2π mod 1) · duration`.
`walkPhase += dt·10` only while moving, so the legs cycle with travel and freeze when he stops. `walkAmp` eases with
`dt·8`.

**Locomotion** (L848–879):
- Follows the cursor: on pointer move, ray ∩ floor plane `y = −H/2` → target `(x, z ≤ −0.4)`.
- Speed 1.5 units/s straight-line; "moving" when > 0.06 from the target.
- Yaw towards the motion (or towards the hovered Dock icon on the back wall) along the shortest arc, `dt·8` rate.
- Bounds: `|x| ≤ W/2 − .45` with the left edge pushed in by the desk depth (.34); `z` from `−DEPTH + .4` to `.85`
  (following) or `−.4` (parked).
- Procedural body motion on the inner model: bob `|sin(phase)|·.045·walkAmp` (two bumps per cycle = per step) plus an
  idle breathing `sin(1.6t)·.008`; roll `sin(phase)·.06` (weight shift); forward lean `.07`.
- `F` toggles follow / park. **Park** (L802–808) = stand just left of the Dock (`dockGeom` left edge mapped from canvas
  px to world x, minus .5) at `z = −DEPTH + .95`. While the Dock is hovered he also parks and turns to look at the icon
  under the cursor.

**Walking off the edge, the cartoon fall** (L816–846, L1433–1443):
- If the cursor is on the black margin outside the room opening (ray ∩ `z = 0` plane lands outside `|x| ≤ W/2, |y| ≤ H/2`,
  window mode only), the target becomes the **front lip**: `z = .85`.
- Crossing `z > .2` starts the fall: `walkerHang = 1.2` s.
- **Hang (frozen mid-air)**: position doesn't change. He turns to face the camera, then after 0.35 s a "surprise" ramp
  starts: a fast tremble roll `sin(…·38)·.035` and `panicPose(hang=true)`: arms raised and shaking at 7 rad/s, head bowed
  .42 rad ("looking down at the drop"), spine .12.
- **Release**: velocity `(0, 0, .35)`, pitch spin 1.4 rad/s. Then gravity `9.8`, air drag `×(1 − .12·dt)`, pitch forward
  capped at 1.05 rad ("falling, not lying flat against the front glass"), `panicPose(hang=false)` ramping in over 0.25 s:
  windmilling arms at 16 rad/s, legs pedalling at 11 rad/s.
- Below `y < −H/2 − 6`: instantly respawn at the centre, standing.

**`twist(bone, x, y, z, angle)`** (L754–759) is the procedural layer: the axis is given in the model's space (X =
character right, Y = up, Z = towards viewer), converted to the bone's parent space via
`axis · q(walkerInner) · q(parent)⁻¹`, and **pre-multiplied** onto the bone's quaternion. Applied after
`mixer.update()`, so it adds to the clip pose every frame and never accumulates (the mixer rewrites the quaternions next
frame). Bones driven: `upperarmL/R`, `forearmL/R`, `thighL/R`, `shinL/R`, `head`, `spine`. Not driven: `hips`, `neck`,
hands, feet.

**The parachute** is the back wall's wallpaper, not 3D. `drawParachute` (L202–211) would play a **72-frame sprite
sequence** for 6 s at 12 fps from three pages of 6×4 cells of 736×368 (`parachute-sequence/page-{0,1,2}.webp`), starting
at `startIntro()`, then fall back to the still image. Those pages are 404 on the live site too, so you always see the
still `wp-main-parachute.webp` (DROID under a blue parachute in an orange sky). While the sequence runs, the main screen
redraws every frame.

### 3.5 3D title text (L701–737, L1499–1504)

- Font: `assets/orbitron_black.typeface.json` (Orbitron Black, 40 glyphs, resolution 1000); fallback
  `helvetiker_bold.typeface.json`. The comment says "Super Bouncer (dafont) converted to typeface.json", which doesn't
  match the file.
- One `TextGeometry` per letter of `DROID`: size .46, depth .16, `curveSegments 8`, bevel .02 / .012 / 3. Advance =
  glyph bbox width + .14·size; then the word is centred.
- Alternating materials ("Droid metal plates: cream paint and rusty steel per letter"): even letters (D, O, D) rusty
  steel `#b07a50`, rough .32, metal .8, emissive `#4a2410` × .25; odd letters (R, I) cream `#edcf91`, rough .38, metal
  .55, emissive `#6c4c3b` × .22. Cast shadows.
- Placed at `y = .55`, `z = −0.5·DEPTH` (mid-room), scaled down when `W < word width + .5`.
- Motion: group yaw `sin(.55t)·.5`, group bob `sin(.8t)·.12`, each letter hops `|sin(2.4t + i·.5)|·.1` (a ripple).

### 3.6 The fake macOS desktop (back wall, L212–468)

Everything below is 2D canvas drawn into the 736-px-wide back-wall texture. The comment on resolution (L471): "736 ≈
512/0.7: UI elements are drawn in fixed px, so they look about 30% smaller".

**Redraw rate:** the back wall redraws at **4 fps** (clock and CA chip), or every frame while the Dock is hovered, its
zoom is easing out, or the parachute sequence plays (L1522–1528). The other walls are drawn once per `buildRoom`.

**Menu bar** (L410–425): 20 px strip `#141416d0`; 14 px logo; **DROID** bold 11 px; `File Edit View Go Window Help`
(not interactive); right-aligned clock `Sat 21:31` from `new Date()`. A 2 px `#05070d` border around every wall = monitor
bezel.

**Dock items** (`dockItems`, L303–319), in order:
1. `folder` → `app:gallery` (opens the gallery window)
2. `media` → `app:wmplayer` (**no such window exists**, the click does nothing)
3. `buy` → `url:<getBuyUrl>` or `empty:Buy coming soon`; icon = brand logo if `buy_platform` set
4. `chart` → `url:<dexscreener_url>` or `empty:Chart coming soon`
5. `x` → X URL (always shown; `empty:` if unset)
6. `tg`, `com` → only if configured
7. Extra `social_links` with custom icons or two-letter labels

**Dock geometry** (`dockGeom`, L321–326): slot `S = 40`, `GAP = 8`, width `n·48 + 8`, height 52, centred, 8 px from
the bottom.

**Magnification** (L370–405), the macOS formula:

```js
scale(cx) = 1 + (DOCK_MAG − 1) · dockAmt · exp(−(dockPxSmooth − cx)² / (2 · DOCK_RANGE²))   // MAG 1.9, RANGE 58 px
```

- Scales are evaluated at the **unscaled** slot centres; each slot's width becomes `S·scale`.
- Icons sit on the Dock's base line (`dy + dh − 6`) and grow **upwards**.
- **Anchoring**: when zoomed, the row is shifted so the icon under the cursor stays under the cursor:
  `u = (px − (dx+GAP))/(S+GAP)`, `i0 = floor(u)`, `fr = u − i0`,
  `start = px − (Σ_{i<i0}(w_i + GAP) + fr·(w_{i0} + GAP))`. Without zoom the row is centred. Translated comment:
  "without this the icons run away from the cursor and clicks land in the gaps."
- Smoothing in `animate()`: `dockPxSmooth` snaps on entry then follows at `dt·18`; `dockAmt` eases 0↔1 at `dt·10`.
- **One layout function for drawing and hit-testing** (`dockLayout`): clicks are tested against the rects actually drawn.
- Hover band (L1446–1452): `y ∈ [dy − S·0.9 − 30, dy + dh]`, `x ∈ [dx − S, dx + dw + S]` in canvas px (it includes the
  CA chip above).
- Icons are designed at 24 px (`drawIcon`, L232–300) and drawn with `ctx.scale(iw/24)`: dark tile `#1a120d` with an amber
  rim; folder, Safari-style compass (`#f2bd80→#c46a30` with a `#F2B233` needle), play triangle, Terminal `>_`, pump.fun
  pill (`#f5f5f5`/`#5ef3a5`, rotated 45°), X logo from an SVG `Path2D`, Telegram circle `#29A9EB`, a three-people
  Community glyph, brand logos via `fitImg`, or text labels. Default X/TG/Community brand icons get tinted white with
  `source-in`.

**"Liquid Glass" panels** (`glassPanel`, L330–369; there is no `backdrop-filter` on a canvas texture, so it is built by
hand):
1. Copy the region behind the panel (padded by 2× blur) to a scratch canvas.
2. Clip to the rounded rect and redraw it with `ctx.filter = 'blur(Npx) saturate(1.7)'` → frosted.
3. Optional flat scrim `rgba(8,11,18,scrim)` for text contrast.
4. Body tint gradient: white `tint·.55` → `rgba(198,214,236,tint·.26)` → `rgba(9,13,22,tint·.95)`.
5. Top sheen: white `sheen` → 0 over the top 45%.
6. Rim stroke 1.2 px, gradient white .78 → .14 → .34 (bright top and bottom edges).
Dock: blur 11, tint .19, radius = half height (pill). CA chip: blur 9, tint .10, sheen .05, scrim .5.

**CA chip** (`caChip`, L450–468, drawn L432–446): sits 3 px above the tallest (zoomed) icon, as wide as the Dock, grows
with zoom (`z = 1 + .35·dockAmt`, height `16z`, bold monospace `9z` px). Label `CA` in amber `#e0a368`, address in white
with a text shadow, `COPY` at the right (70% white), `COPIED` in green `#7dff6a` for 1.5 s after a click. Long addresses
are **middle-truncated** by shrinking `n` until `ca.slice(0,n) + '…' + ca.slice(-n)` fits the measured room. With no CA
it reads `Coming Soon`. Click (inside the chip rect, in canvas px) → `navigator.clipboard.writeText`.

**Notification HUD toasts are dead code.** `#hud` is styled as a macOS notification (bottom-right, `#2a2a2ee6`, 12 px
radius, `backdrop-filter: blur(12px)`), but it has `display:none!important` (L37) and `hint()` starts with `return;`
("HUD tips removed (2026-11-28)", L1313). Every `flash()` message ("Buy coming soon", "CA copied", "window mode", …)
goes nowhere. The only visible feedback is the chip's COPIED state.

### 3.7 Windows (L887–937, L1359–1427)

`makeWindow(o)` creates a canvas (`o.cw × o.ch`), a plane `o.wWorld` wide with `MeshBasicMaterial({toneMapped:false})`
(the UI shows its exact sRGB colours), and a `PointLight(o.accent, 5, 0, 2)` 0.45 in front so the window lights the room.
There used to be a grey frame mesh; it was removed.

`chrome(ctx, w, h, title)` (L890–901): body `#1e1e20`; 28 px title bar gradient `#39393d→#2a2a2c` with a black hairline;
traffic lights r 6 at x 16/36/56: `#ff5f57`, `#febc2e`, `#28c840` with a `#00000045` outline; centred title bold 12 px
`#c9c9cc`.

`placeOnWall(win, wallIdx, fx, fy)` (L922–937): pins a window to a wall in that wall's local frame. Margins: .3 on side
walls (the bezel covers their front edge), .15 elsewhere, .18 vertically. If too big, the window is **shrunk to fit**.
Positions are clamped, stored as fractions (`fx, fy`) so rebuilds keep them, and offset 0.04 along the wall normal.

**Interaction:**
- `pointerdown` on a window → start a drag, remembering the hit in canvas px (`uv.x·cw`, `(1−uv.y)·ch`). Any
  `pointerdown` while the lightbox is open closes it instead.
- `pointermove` while dragging: raycast **all five walls** and re-pin the window to whichever wall the cursor is on,
  "crossing walls = moving to another extended display".
- `pointerup` without movement: on the title bar, red (`px ≤ 26`) and yellow (`≤ 46`) both hide the window, green (`≤ 66`)
  toggles a 1.35× "zoom"; elsewhere the window's `onClick(px, py)` runs and the window is marked dirty.
- `pointerup` on empty space with < 6 px travel → `wallIconClick` (Dock / CA chip).
- Redraw throttling (L1512–1520): each visible window redraws at its own `fps` (default 10) or immediately when `dirty`;
  only then is `tex.needsUpdate` set.

### 3.8 The Safari window and the live chart (L939–1110)

`title: 'iexplore'` (the internal name is from an earlier Windows-XP version; it is drawn as "DROID - Safari"),
512×420 px, 1.9 units wide, on the **right wall** (`wallIdx 4, fy .15`), default tab 2 (DexScreener).

Layout in canvas px: title bar 0–28; menu bar 28–44 (`Safari File Edit View History Help`, 44 px apart, the open menu is
highlighted `#d4884a`); tabs 44–66 (three 118-px tabs: `X / DROID`, `DROID Community`, `DexScreener`); address bar
66–88 (`🔒 <url>`); content from 88. A dropdown shows `DROID / Reload / Moon it / Close`; only **Close** does anything.
Clicking the address bar or content opens the tab's real URL in a new tab, but only if config supplied one
(`BTABS[i].real`).

- **X tab** (L946–966): black page, banner = crop of the main wallpaper, round avatar = logo, `DROID`, handle from the X
  URL + "· 42K followers", three made-up posts with made-up like counts.
- **Community tab** (L967–987): same layout, banner from `ws-right`, "42,069 members", three made-up posts.
- **DexScreener tab** (L1012–1052):
  - Header: `CFG.pair_label` (`DROID | Anthropic`), price to 8 decimals, 24 h change with ▲/▼ in `#3fb950` / `#f85149`,
    a faint `DEXSCREENER` watermark.
  - Chart area: top `y0 + 34`, height `h − y0 − 84`, 26 slots of `(w − 24)/26` px.
  - **Live candles**: `OHLCV` rows `[ts, o, h, l, c, vol]`; price scale from the min low / max high of the set
    (`max(hi−lo, 1e−12)`); wick = 1 px line high→low at slot centre; body = `fillRect(x+1, top, slotW−3, max(2, height))`;
    volume bars at 50% alpha up from `h − 42`, `4 + 20·vol/vmax` px.
  - **Simulated fallback**: `P(i) = 140 + 52 sin(.5i) + 22 sin(1.7i) + 9 sin(3.7i) − 3.2i`, candle `i` opens at `P(i)`
    and closes at `P(i+1)`; the last candle's close wiggles `8 sin(3t)`; wicks ±10 px; volume `6 + 18|sin(2.3i)|`;
    the price shown is `0.00042069·(1 + .04 sin 2t)` and `+420.69%`.
  - Footer: `5m candles · live` or `5m candles · loading live data`, and `MC <fdv>  LIQ <liquidity.usd>  VOL <volume.h24>`
    formatted `$x.xK/M/B`, or the fake `MC $42.0M LIQ $6.9M VOL $12.3M`.

**Data fetch** (`loadDex`, L993–1011), on boot and every 60 s when a CA exists:
1. `GET https://api.dexscreener.com/latest/dex/tokens/<CA>` → `pairs[0]` (first pair as returned, not sorted by
   liquidity).
2. If it has a `pairAddress`: network = `CFG.chain` (here `solana`) or a chainId map (`ethereum→eth`, `bsc`,
   `polygon→polygon_pos`, `arbitrum`, `base`, `avalanche→avax`, `optimism`), then
   `GET https://api.geckoterminal.com/api/v2/networks/<net>/pools/<pair>/ohlcv/minute?aggregate=5&limit=26` →
   `data.attributes.ohlcv_list`, reversed to oldest→newest.
Both APIs are public and CORS-open. Errors only go to `console.warn`.

### 3.9 The green "hologram" diagnostic screen (L1186–1236)

`title: 'diag'`, 560×440 px at **24 fps**, `wWorld 4` (auto-shrunk to fit the **left wall**, above the desk), accent
`#3bd16a`, title `UNIT-07 - Diagnostic`.

- Background `#030b05` with a 24 px grid `#0e3a1a`.
- A turntable ellipse (70×12 px) with a bright arc rotating at 2 rad/s.
- **Turntable sprite**: `clanker-turntable.webp` (1536×1280) is a 6×4 atlas of 24 frames of 256×320, rendered from Blender
  (`scripts/blender/render-clanker-turntable.py`). Played **ping-pong** at 11 fps over yaw −70°…+70°
  (`k = floor(t·11) mod 46; i = k < 24 ? k : 46 − k`).
- **Tinting**: copy the frame into a scratch canvas with `globalCompositeOperation = 'copy'`, then `source-atop` fill
  `rgba(60,255,110,.62)` → the robot turns into a green silhouette that keeps its shading.
- A scan band (16 px gradient + 1 px line) sweeping up and down at `sin(1.4t)`.
- Joint markers `HEAD, NECK, CORE, HIP, KNEE` (6 px squares that follow the yaw by `sin(yaw)·8` px) with leader lines to
  labels.
- Data panel: `SCAN // DROID`, `YAW ±NN°`, bars `SERVO .92`, `RUST .63` (yellow-green `#c8e86a`), `OIL .41`,
  `HOPE .99`, each jittering ±3%; `STATUS: NOMINAL` blinking `#6dff7a`/`#1f7a32`.
- Every third row darkened (scanlines) and a radial vignette.
Fonts: Menlo / Courier New.

### 3.10 Gallery (L1111–1184)

- `assets/gallery/list.json` = 18 ids (`03, 05–21`). Thumbs `t<id>.jpg` are **360×360** and are part of the boot gate;
  full images `g<id>.jpg` are **1400 px** wide (1400×1400, or 1400×594 for 03 and 05) and load on demand.
- Window `title: 'gallery'`, 512×500 px, 1.7 units, on the back wall at `fx .45, fy −.1`, **hidden** until the Dock
  folder is clicked.
- 3×3 grid per page: cell width `(w − 20 − 20)/3`, height `(h − 78 − 20)/3`, 10 px gaps, from y 38. Each thumb is
  cover-cropped into its cell with a `#48484d` outline. Pages = `ceil(18/9) = 2`.
- Footer: `18 objects. Click for the 3D lightbox`, `1 / 2`, and ◀ ▶ buttons (26×22 px, active `#3a3a3f` + amber glyph,
  disabled `#2a2a2c` + `#555`). Hit areas: `|px − (w−96)| < 14` and `|px − (w−24)| < 14` in the bottom 30 px.
- Click a thumb → **lightbox**: a 1024×860 canvas on a 1.6×1.345 plane (unlit, own white point light), chrome drawn at 2×
  scale ("meme viewer - DROID gallery"), image fitted inside a `#111` area. Shown immediately with the **thumb**, then
  replaced by the full image when it loads, but only if the same item is still open (`lightbox.cur`). Full images are
  memoised in a `Map` of promises.
- The lightbox floats at `(0, −.02, −max(.8, .35·DEPTH))`, in front of the 3D title, bobs `sin(.9t)·.05`, and
  `lookAt(camera)` every frame. Any pointerdown closes it.

### 3.11 Buy / link builders in practice

`buyUrl()` = `getBuyUrl(CFG)` (pump.fun with the live CA). All outbound links use
`window.open(url, '_blank', 'noopener,noreferrer')` ("the destination doesn't receive the visit's origin"). Items whose
URL isn't configured carry `empty:<message>` and only call `flash()` (which is silenced, 3.6). Brand logos for platforms
are expected in `assets/brands/*.svg|png`, which 404, so BUY shows a `BUY` text tile and the chart shows the bundled
`dexscreener.png`.

### 3.12 Input summary (site)

| Input | Effect |
|---|---|
| Mouse / touch move | head parallax (inverted), DROID walks to the floor point under the cursor, Dock hover |
| Cursor in the black margin | DROID walks to the front lip and falls off |
| Click Dock icon | open window or link |
| Click CA chip | copy address |
| Drag a window | move it, across walls |
| Traffic lights | close / hide / 1.35× zoom |
| Click inside Safari / Gallery | menus, tabs, links, paging, lightbox |
| `F` | DROID follow / park |
| `X` / `Y` | flip parallax axis |
| `M` | window ↔ lock view mode |
| `[` / `]` | room depth −/+ 0.05 |
| `1` | mouse mode (the only mode left) |

All handlers are on `window`, ignore events while `#boot` is visible and skip `BUTTON`/`INPUT` targets. The canvas has
`touch-action: none` (comment: otherwise the browser steals finger gestures, sends `pointercancel` and window drags break
mid-way; pinch would zoom the page with no way back). There is no wheel handler, despite a comment mentioning
"scroll for depth".

### 3.13 Resize, DPR and performance choices

- Resize is polled in the loop (`checkResize`, L1463–1469), which "also catches a tab that was just shown". It calls
  `renderer.setSize`, recomputes `W`/`DEPTH` and rebuilds the room. The projection uses `aspect()` every frame, with a
  16:9 fallback when the window has no size. DPR changes (moving to another monitor) are not handled.
- PR capped at 2; no adaptive resolution on this page.
- Canvas-texture uploads are throttled (10 fps windows, 24 fps diag, 4 fps back wall).
- Rendering is skipped entirely while behind the preloader.
- `renderer.compileAsync` before the boot screen is dismissed, so first interaction doesn't stall on shader compiles.
- Not optimised: about 15 point lights (5 wall, 3 window, 3 spark, lightbox, key, fill, view), and the key light is a
  **shadow-casting PointLight** (cube shadow map = 6 extra depth passes per frame); a 299k-triangle skinned mesh for a
  figure ~250 px tall; ~60 separate desk meshes; `matchMedia` queried every frame in `updateSparks`.

### 3.14 Accessibility

- Preloader canvas: `tabindex=0` and an `aria-label` that lists every key; full keyboard path to enter; reduced motion
  skips the intro crane, push and morph, stops the gears and nearly stops the swing.
- The iframe is `inert` + `aria-hidden` until released, then focused.
- Site boot screen: wordmark `alt="DROID"`, labelled `<progress>`, `role=status aria-live=polite` status line (visually
  hidden but still read), a focus-visible Retry button.
- After boot, the site is a single unlabelled canvas: the Dock, CA chip, links and gallery are **mouse/touch only**, with
  no DOM equivalents and no keyboard focus. Reduced motion only affects the sparks and the parachute sequence; parallax,
  text bobbing and the walking robot keep going.

---

## 4. Visual design system

### 4.1 Palette

Character palette, defined in the preloader as `PAL` "sampled from the Droid illustrations" (L86) and reused across both
pages:

| Name | Hex | Used for |
|---|---|---|
| sand | `#edcf91` | worn paint base, cream title letters, CA scratches |
| sun / amber | `#e0a368` | main accent: CSS `--amber`, PRESS START, CA label, chart icon, progress bars, screwdriver/saw handles, Dock tile rims |
| rust | `#a87d54` | BEEP sticker gradient |
| rustDark | `#6c4c3b` | wall mount, D-pad, START/SELECT text, emissive of cream letters, CSS borders |
| bronze | `#36211b` | sticker outlines, label gradient end |
| sky | `#4468b1` | fill light, UNIT-07 sticker, blue wall wash |

Other recurring values:

| Group | Values |
|---|---|
| Darks | `#000` page; `#1a100b` / `#3a2519` / `#120a06` (fallback gradient, CSS `--rail`, retry text); `#2a1913` (bezel, grille, CSS panels `#2a1913cc`); `#4a3226` (recesses, seams); `#1a120d` (Dock tiles) |
| Metal | rust `#9a6a44`, steel `#a8a196`, chain `#a89880`, buttons `#c9824a` (emissive `#4a2208`), caps `#8c6a4f`, title steel `#b07a50` (emissive `#4a2410`), bezel paint `#6a5442`, rust tex `#5a3a26`, desk `#b08a66` / `#8a8378` / `#221a15` |
| Wall | sand concrete `#c4ab8a`; pegboard `#9a7650→#7a5a3c`, `#4a3020`; hazard `rgb(216,164,48)` on `rgb(36,22,14)` |
| Phosphor green | `#7dff6a` (CRT text, glow, COPIED), `#2f7a28` (dim), `#071407` (CRT bg); diag `#6dff7a`, `#1f7a32`, `#030b05`, `#0e3a1a`, `#c8e86a`; desk LEDs `#6dff7a` |
| Stickers | `#f6e2b0→#cfa66e` (head), `#e8b23a` (caution), `#f0a860→#c46a30` (DROID!), `#9db8ec` / `#14213d` (UNIT-07), `#3a1f12` (A/B letters) |
| macOS chrome | menu bar `#141416d0`, text `#f2f2f2`; window `#1e1e20`, title bar `#39393d→#2a2a2c`, title `#c9c9cc`; traffic lights `#ff5f57 #febc2e #28c840`; tabs `#3a3a3f / #28282b / #1f1f22`, address field `#1c1c1e`; menu highlight `#d4884a`; dropdown `#2c2c30f2`; gallery `#232326`, `#48484d`; HUD `#2a2a2ee6` |
| Chart | bg `#0d1117`, text `#e6edf3`, up `#3fb950`, down `#f85149`, watermark `#30363d`, footer `#7d8590` |
| Fake X | `#000`, cards `#16181c`, text `#e7e9ea`, muted `#71767b` |
| Sparks | flash `#bfe0ff`, particles `#ffe0a0`, light `#9cc8ff`; cable jacket `#1a1411`, copper `#c87a3a` |
| Wordmark SVG | fill `#d4884a`, stroke `#7a3f1c` (18 units, `paint-order: stroke`) |
| Site text | `#f4e6cc` |

### 4.2 Fonts

| Font | Source | Where |
|---|---|---|
| **Russo One** | Google Fonts | DROID stencil plate, A/B button letters, BEEP sticker |
| **Archivo Black** | Google Fonts | caution `!`, `DROID!` sticker |
| **DotGothic16** | Google Fonts | CRT boot text, ASCII glyph atlas, `UNIT-07` sticker |
| **Silkscreen** | Google Fonts | `PRESS START` / flash messages on the CRT |
| **Montserrat 700** | Google Fonts | `START  SELECT` labels |
| Orbitron Black | `typeface.json` | the 3D `DROID` title (Helvetiker Bold fallback) |
| `-apple-system`, Helvetica | system | menu bar, window titles, Safari chrome, gallery, site CSS |
| Tahoma | system | fake X / Community / DexScreener tab content |
| `monospace` / Menlo / Courier New | system | CA chip, prices, diag screen, Terminal icon |

The Google Fonts link is only on the preloader page; the iframe never loads them, so the site uses only system fonts and
the typeface JSON.

### 4.3 Materials

| Object | Material | Key settings |
|---|---|---|
| Preloader wall | Standard | map + bump .006, rough .93, env .08 |
| Console body | Standard | worn paint map, rough .62 × plastic, bump .0006, metal .15, env .14 |
| Props rust / steel | Standard | metal .75 / .9, rough .55 / .35 × plastic, env .3 / .45 |
| Handles, A/B | Physical | clearcoat .6, rough .32–.35 |
| CRT | Shader | custom (2.5) |
| Glass | Standard | rough .06, metal 1, opacity .055, glint alphaMap, env 2.2, no depth write |
| Decals | Standard | transparent, alphaTest .02, polygonOffset −2, no depth write |
| Hanging DROID (preloader) | GLB, colour × (.62,.55,.46), env .25 |
| Room walls | Standard | canvas map + same map as emissive ×.45, rough .85 |
| Bezel | Standard | chipped paint map + bump 1.6, rough .96, metal .05 |
| Title letters | Standard | see 3.5 |
| Windows, lightbox, seams, LEDs | Basic | `toneMapped: false` |
| DROID (site) | GLB PBR as authored (base/normal/MR 2048²) |

### 4.4 Lighting rigs

- **Preloader**: warm "desert sun" shadow-casting spot from top-left, cool blue fill spot from the right, warm rim point,
  weak hemisphere, a RoomEnvironment PMREM at low intensity, bloom threshold .9 so only the CRT and highlights bloom. The
  intended green CRT spill light is never added (2.8).
- **Site**: warm ambient `#6b4a34` .6; key `PointLight #ffe2c4` 13, decay 1.8, shadow 1024² at `(−.25W, 1, −.3·DEPTH)`;
  fill `#ffb070` 6 at `(.3W, −.8, −.8·DEPTH)`; a **viewer light** `#fff3dd` 9 that follows the head at `head·.35`,
  `z .85` ("objects approaching the screen, the mascot!, get lit"); one light per wall in the wall's average colour; one
  per window in its accent colour; spark lights; ACES tone mapping. The room is lit mostly by its own glowing walls.

### 4.5 Texture and asset resolutions

| Asset | Resolution | Notes |
|---|---|---|
| Preloader wall canvas | 3072×2048 (LOW 2048×1365) + half-res bump | generated |
| Plastic, worn paint | 1024² | generated, repeated |
| Stickers / letters | 128–1024 px | generated |
| CRT OSD | 480×292 | redrawn every frame |
| Glyph atlas | 320×48 | 10 glyphs |
| Screenshots | 1600×1000 / 780×1688 JPEG | 126 KB / 48 KB |
| `wp-main-parachute.webp` | 1774×887 | back wall |
| `ws-floor`, `ws-ceiling` | 1536×1024 WebP | 363 / 226 KB |
| `ws-left`, `ws-right` | 1400×1400 WebP | ~300 KB each |
| Wall canvases | 736 px wide | sides 736×920 at default depth |
| Window canvases | 512×420, 512×500, 560×440; lightbox 1024×860 | |
| Turntable atlas | 1536×1280 WebP (24 × 256×320) | |
| Gallery | 18 × 360² thumbs, 18 × 1400 px full | |
| Chipped paint / rust | 1024² / 512² | generated |
| GLB textures | 3 × 2048² JPEG | |
| Logo | 512² PNG; favicons 32/64, touch icon 180 | |

---

## 5. Techniques worth stealing

1. **Preloader over a same-origin iframe of the real site.** The site boots in parallel, pauses its own rendering while
   covered, reports readiness with one `postMessage`, and the preloader reads progress straight out of the child's DOM.
   No shared bundle, no coupling beyond two globals and one message.
2. **Hand-off by screenshot.** Put a screenshot of the site's first frame on an in-scene screen, push the camera at it,
   then grow a full-screen quad from the screen's **projected corners** to the viewport while lerping the texture crop,
   and cross-fade the canvas away to the live page. Dispose everything and `forceContextLoss()` afterwards.
3. **`brightRoi`**: auto-crop a screenshot to its lit area by thresholding a 160-px thumbnail. No hand-tuned crop numbers.
4. **One CRT shader with a single "morph" knob** that scales every artefact (barrel, rounded corners, CA, scanlines,
   shadow mask, roll bar, flicker, vignette) and mixes phosphor → true colour.
5. **ASCII as texture, not replacement**: sample the image at each cell centre, pick a glyph from a ramp atlas, and use it
   to modulate a per-pixel phosphor image by ~20%. Readable and still "terminal".
6. **Design-comp coordinates** (`wx/wy`, 600 px = 1 unit): lay out a 3D object from a flat poster.
7. **Die-cut sticker look**: stroke text/shape with a fat dark outline, then fill with a gradient; place as
   `polygonOffset` decals.
8. **Double-blur multiply compositing** for spray-paint overspray (wide soft halo + tight core) and `destination-out`
   dots for worn paint on hazard tape.
9. **Gear pairs that turn at the right ratio** from a parametric tooth shape (`teeth × 4` points + holes).
10. **Damped pendulum you can shove**, with stronger damping during camera moves so the target holds still.
11. **Off-axis projection from a fixed on-screen rectangle** (`makePerspective` with asymmetric extents scaled by
    `near/eyeZ`): instant "window into a box" from mouse parallax, no head tracking or permissions.
12. **Walls that are emissive canvases plus a point light in their average colour** (1×1 `drawImage` = average colour).
13. **A desktop UI on a canvas texture with one layout function for drawing and hit-testing**, hit-tested through
    raycast `uv → canvas px`.
14. **macOS Dock magnification with cursor anchoring**: Gaussian scale per slot, then offset the row so the hovered icon
    stays under the pointer.
15. **Frosted glass on a canvas**: copy the region behind, redraw it clipped with `ctx.filter = blur() saturate()`, add
    tint, sheen and a gradient rim.
16. **Windows that move between walls** by re-raycasting all wall meshes during the drag and re-pinning in the hit wall's
    local frame, with fit-to-wall shrinking.
17. **Canvas-texture upload throttling** per window (`fps`, `dirty`).
18. **Driving a walk clip's time from a distance-based phase** and blending Idle/Walk by weight: no foot sliding, legs
    stop when the body stops.
19. **Model-space procedural bone twists layered after the mixer** (`twist()`): the axis is converted to each bone's parent
    space, so pivots stay at the joints and nothing accumulates.
20. **Cartoon physics**: walk past the edge, hang 1.2 s frozen and trembling while looking at the viewer, then fall.
21. **Tinted sprite turntable**: a 24-frame Blender render atlas, ping-ponged, recoloured with `source-atop`, with fake
    scan lines and joint call-outs: a cheap "hologram".
22. **Thumb first, sharp later** in the lightbox, guarded by "is this still the open item".
23. **Middle-ellipsis** truncation of a contract address by measuring text.
24. **Config hardening**: HTTPS-only URLs without credentials, address regex, `custom:` buy templates with `{CA}`,
    `noopener,noreferrer` on every outbound link, `crossOrigin` on remote icons so they can't taint the canvas.
25. **`compileAsync` before dismissing the boot screen**, a minimum boot time, and a one-shot adaptive pixel ratio
    measured over 90 frames.
26. **All sound synthesised**: a 100 Hz hum, brown-ish noise room tone, square-wave arpeggio and an upward saw sweep for
    "enter".

---

## 6. Weak spots

1. **The CRT's green glow light is never added**: its position/add code sits inside a `//` comment on index.html L651.
2. **All toast/HUD feedback is dead**: `#hud` is `display:none!important` and `hint()` returns immediately, so "Buy coming
   soon", "CA copied", "window mode", depth changes etc. show nothing. The `TIPS` text still advertises keys and a player.
3. **The media icon in the Dock does nothing**: it targets `app:wmplayer` and no window has that title.
4. **15+ 404s per visit**: three parachute-sequence pages and every `assets/brands/*` logo. The parachute "intro" never
   plays.
5. **Two three.js copies** (r147 classic, r170 ESM) and two Draco decoders; the 3.9 MB GLB is fetched once but parsed and
   decoded twice (once for a dimmed prop on a pegboard).
6. **Heavy character**: 299k triangles and three 2048² textures (~67 MB VRAM uncompressed) for a 0.85-unit figure.
7. **Light count**: ~15 point lights in the site, and the shadow caster is a point light (cube shadow map, 6 passes).
   Many small separate meshes (48 keycaps), no merging or instancing.
8. **Blurry desktop UI on large screens**: wall canvases are 736 px wide regardless of viewport or DPR; menu-bar text is
   11 px on a canvas that gets stretched ~2× on a 1080p display.
9. **`buildRoom()` rebuilds everything** (all canvases, geometry, lights) on every resize and depth change, and runs 3×
   during boot.
10. **Portrait phones**: `W` never drops below 2·H, so the room is a small band (~18% of the height) in a black screen.
    No touch-specific affordances (hover-only Dock magnification, cursor-driven walking).
11. **DPR changes are ignored** in the site (resize only checks `innerWidth/innerHeight`).
12. **Misleading fallbacks**: when the API fails, the chart shows invented numbers (`MC $42.0M`, `+420.69%`, a moving
    price) styled exactly like live data; only a small footer says "loading live data". The X/Community tabs show
    invented follower and like counts next to the real handle.
13. **`pairs[0]`** from DexScreener isn't necessarily the main pool; no sort by liquidity.
14. **Stale screenshots**: the preloader's hand-off image shows an older build ("CA Coming Soon", different desk), so the
    morph doesn't land exactly on the live frame.
15. **Site accessibility**: after boot everything is inside one canvas: no keyboard navigation, no focusable links, no
    accessible name, and reduced motion is mostly ignored.
16. **Vestigial code shipped**: unused Supabase module (with its anon key), hidden `#flips` debug buttons and depth
    slider, an `if(false)` stonk Dock item, the `'iexplore'` name, and font comments that don't match the file.
17. **`ctx.filter` dependency**: the glass panels and the preloader's overspray rely on canvas `filter`, which some
    browsers (older Safari, as far as I know) ignore; the code has no fallback, so the effect just disappears there
    (exact support matrix: unclear).
18. Small things: `shadow.radius` is set under `PCFSoftShadowMap` where it does nothing; `updateSparks` calls `matchMedia`
    every frame; the robot respawns by teleporting with no transition; the preloader redraws and re-uploads its OSD
    canvas every frame even when nothing changed.
