# PixelMug community tools

Half 2 of the `pixelmug-development` skill: a community layer of tools and libraries
built on the official platform, developed together in the authors' working repository
(`pixelmug-hacking`). They're unofficial, and the PixelMug team doesn't support them.

They sit on top of the official base: the PixelMug docs for the APIs, and the official
`pixelmug-studio` skill for creating and running Studio projects. For the measured facts
behind these tools' design choices, see `official-and-measured.md`.

Everything here runs in MicroPython on the mug, or in plain Python 3.9+ on a desktop,
with no packages unless a section says otherwise.

## Contents

1. [Where to get them](#1-where-to-get-them)
2. [mugsim: the desktop simulator](#2-mugsim-the-desktop-simulator)
3. [mugreel: demo GIFs and movies](#3-mugreel-demo-gifs-and-movies)
4. [mugui: UI for the mug](#4-mugui-ui-for-the-mug)
5. [Fonts and mugtext](#5-fonts-and-mugtext)
6. [Icon editor and icon16.json](#6-icon-editor-and-icon16json)
7. [Mug Launcher](#7-mug-launcher)
8. [App patterns](#8-app-patterns)
9. [Example apps](#9-example-apps)

---

## 1. Where to get them

| Tool | Public home | Path in the working repo |
|---|---|---|
| mugsim | https://github.com/kimslawson/mugsim | `mugsim/` |
| mugreel | https://github.com/kimslawson/mugreel | `mugreel/` |
| mugui + mugtext | https://github.com/kimslawson/mugui | `shared/mugui/` |
| Fonts, font editor, font build tool | https://github.com/kimslawson/mugui, in `fonts/` | `shared/fonts/` |
| Icon editor | not published yet | `shared/icon-editor/` |
| mps-install (install an app for keeps, no server) | https://github.com/kimslawson/pixelmug-development, `tools/mps-install.mjs` and `INSTALLING.md` | `pixelmug-development/tools/` |
| Mug Launcher | not published yet | `pixelmug-apps/launcher/` |
| Example apps | not published yet | `pixelmug-apps/*` |

mugsim, mugreel and mugui are public (MIT): point anyone to those repos, and give paths
as they are there. The rest is in the authors' private working repo. Describe what those
tools do and how, rather than telling a user to run a script they don't have.

For maintainers: the folders in the working repo are the originals. The public repos are
mirrors, made by `shared/spinoffs.py`. mugui's is built from two folders: `shared/mugui`
at its top and `shared/fonts` as `fonts/`.

## 2. mugsim: the desktop simulator

It runs a Studio project's **unmodified** `mpy/__main__.py` in desktop Python, with
stand-in firmware modules, and shows the mug in a browser.

```sh
python3 sim.py path/to/project     # the folder that holds mpy/; then http://localhost:8732
```

Options: `--port`, `--speed 60` (a faster virtual clock), `--start 2026-12-21T16:00Z`,
`--no-watch`, `--palette 16` and `--rgb565` (to try stricter firmware). `pip install .`
adds a `mugsim` command.

- **Display**: the live 32 × 16 frame.
- **Touch pad**: click or hold it, or press the space bar. It uses the firmware's
  timing: 50 ms minimum, `click` 250 ms after the release, `double`, and a 1 s hold
  that exits.
- **Tilt**: drag the pad (up to 30°) or use the arrow keys (25°). **Shake** with S.
- **Clock**: ×10 to ×3600, with **Set** and **Now**. Ticks, sleeps, `run()` pacing and
  `gmtime` all follow it.
- **Messages**: a box that sends text the way a Bot's `pushMessage` would, to
  `mpy_message.onMessage`. `mpyvm_event.report` INFO reports show in the log in green,
  cut to 63 bytes as on the mug.
- **NVS** (`esp32.NVS`) survives restarts while mugsim runs. **Power off/on** keeps it.
  **Factory reset** clears it.
- **Redeploy on save**: any change under `mpy/` restarts the app.
- Local pages can POST to `/message` and GET `/state`, so a WebApp in development can
  stand in for the Bot.

Simulated: `micropyxel` (drawing, palette, `text` in the built-in font only, `run`,
events), `mpy_button`, `time`, `requests`/`urequests` (real network, HTTP/1.1),
`g_sensor` (euler, attitude, accel from the controls, with no events), `esp32.NVS`,
`micropython`, `mpy_message`, `mpyvm_event`, `audio_service`, `gc`, `sys`. Not
simulated: images, tilemaps, micropyxel's sound, BDF fonts, PixelDust, BLE, sockets.
Those raise `NotImplementedError` with the call's name.

**Sound** (`audio_service`): PCM playback goes to the page. Press **Sound on**, and tick
*as the mug's speaker* to hear it faint below 1 kHz, as the mug plays it (a filter fitted
to the 2026-12-26 measurement, within about 4 dB from 315 Hz up). The playback
queue holds 200 ms and drains in real time, so a full one raises `EAGAIN` as on the mug.
Recording gives 16 kHz PCM from the computer's microphone (**Mic on**), or a made-up
"tsk-boom" 0.3 s in. Opus runs with a stand-in codec (mugsim's "Opus" packets are 8-bit
mu-law, so an app's Opus code works but real Opus packets are refused). As on the mug,
Opus recording gives packets only through `sink="event"` (the queue gives `read()`
nothing), and each `poll()` hands over at most one frame. There's a
`spectrum_analyzer` with the firmware's API (Goertzel filters on 16 log-spaced bands). No
VAD. `@micropython.viper`
code runs as plain Python, if it gets stand-ins for `ptr8`/`ptr16`/`ptr32` (memoryview
casts) on CPython.

**Two mugs at once**: run one mugsim per mug, each on its own port. On real mugs a Bot
sits between them (a report from one mug, a `pushMessage` to the other).
`examples/relay.py` plays that Bot, passing every report from each mugsim to the others,
and `examples/pair` is a two-mug app to try it with. A stand-in for a Bot with more logic
uses the same calls: `GET /state?since=N&fv=F` (new lines in `logs`; a report is a line
of kind `"event"`, the app's prints are kind `"app"`), `POST /message` with
`{"text": "…"}`, and `POST /touch`, `/tilt` and `/shake` to drive the inputs.
Pages on this computer may call them too.

What it can't tell you: speed (the mug is about 200 × slower), memory, MicroPython
differences (CPython doubles, not float32), and the Bot or WebApp side. Each run uses a
fresh copy of `mpy/`, and no `__pycache__` lands in your project.

## 3. mugreel: demo GIFs and movies

It films an unmodified app on mugsim's mug from a short script. No mug is needed.

```sh
python3 -m mugreel path/to/project -o demo.gif --caption "Hello, mug"   # 8 s of the start
```

```python
from mugreel import Reel
mug = Reel("path/to/project", start="2026-12-21T16:00Z", seed=3)
mug.web("https://ipapi.co/", json={...})       # canned answers; everything else is offline
mug.nvs("my-app", level=4)                     # what the mug remembers
mug.caption("Tilt: the marble rolls"); mug.tilt(right=15, seconds=1)
mug.caption("Tap: another colour");    mug.tap(); mug.wait(1.5)
mug.message('{"ask": {"text": "Coffee?"}}')    # a pushMessage
mug.events                                     # what the app reported (mpyVmEvent)
mug.save("demo.gif")                           # or .mp4, with sound (needs ffmpeg): micropyxel's
                                               # and audio_service PCM; the mic hears mugsim's stand-in
```

The calls are `wait`, `tap(n)`, `hold`, `tilt(left=/right=/away=/toward=, seconds=)`,
`level`, `shake`, `message`, `caption`, `skip` and `save`. To play a game,
`mug.find("name")` reads a variable inside the running app and `mug.pixel(x, y)` reads an
LED, so a script can react, for example by steering the bat towards the ball. Only these
calls move time, so a reel comes out the same every time.

Since mugreel never goes online, no real location or account ends up in a GIF. Use
`web()` for any lookups. To keep a GIF small, tilt less, or use `led=10` or `fps=20`.
mugreel doesn't support `asyncio`, threads or the gyro, and it can't show the app's
computing time.

Make new app demos as mugreel scripts. Older apps have their own `tools/make_demo.py`.

## 4. mugui: UI for the mug

From the [mugui repo](https://github.com/kimslawson/mugui), copy the `mugui/` package and
`mugtext.py` into the app's `mpy/`, then `import mugui`. The package carries Mug Sans,
which every piece draws its text in by default. It falls back to the mug's built-in font
only if `mugtext.py` is missing. The tests run on mugreel's simulated mug: clone mugreel
beside mugui, then `python3 -m unittest discover -s tests`. (Maintainers: in the working
repo, `shared/mugui/sync.py` copies the package into the apps listed in its `APPS`.)

### Input: one call per frame

```python
inp = mugui.Input()            # starts g_sensor if there is one
while True:
    dt = inp.frame()           # paces the frame (frame_ms=40), reads everything, returns seconds
    for e in inp.events:       # "tap" "double" "triple"(triple=True) "left" "right" "away" "toward" "shake" "spin"
        ...
    inp.pitch, inp.roll        # degrees; + = rim tipped left / away
    inp.yaw                    # degrees, the mug's turn on the table (0-360)
    inp.downhill               # (x, y) in g: where a ball would roll (x + right, y + down)
    inp.accel, inp.pressed, inp.held_s
```

Tilt steps fire past `tilt_deg` (12°) and repeat while held (`repeat_first_s`,
`repeat_s`). A tilt counts as let go below 60 % of `tilt_deg`. A shake is
`shake_jolts` (4) swings past `shake_g` (0.8 g) within 1 s. A spin is a turn of about a
full circle on the table (`spin_deg`, 330°: hands stop short) within `spin_s` (3 s), at
least 85 % of it one way, not counting readings while tipped past 45°.
`mugui.Input.log_turns = True` prints when a turn passes half a circle, for chasing
problems (the Mug Launcher sets it). `invert_x` and `invert_y` flip `downhill`. **Use `mugui.Input` for all input in an app the launcher may run:**
the launcher stops apps through its `between_frames` hook.

### Settings: kept in NVS

```python
s = mugui.Settings("labyrinth", fiendish=False, speed=3)   # namespace and keys ≤ 15 chars
s["speed"] = 4                                             # saved at once
menu = mugui.SettingsMenu(s, [mugui.Action("New maze", "new"),
                              mugui.Toggle("Mode", "fiendish", "Classic", "Fiendish"),
                              mugui.Choice("Speed", "speed", (1, 2, 3, 4, 5))], title="Labyrinth")
result = menu.run(inp)         # "done" or an Action's result; menu.changed lists the keys
```

The values are bools, ints, floats or short strings. They survive redeploys (files
don't) but not a factory reset. On a desktop they go to `settings-<ns>.json`. The menu's
title shows the focused setting's value (not "Label: value", which got cut off).

### Dialogs and their style rules

```python
choice = mugui.ask("Erase?", ("No", "Yes"), icon="warning", accent=0xFF3B5C, inp=inp)
d = mugui.Dialog("Erase?", ("No", "Yes")); d.update(dt, inp.pitch); d.draw(); d.tap()  # by hand
```

Keep to the house style, so every mug app feels the same:

- A black background, white content, and **one accent colour** (per app or dialog) for
  the focused button only.
- Buttons are **filled**, with the label knocked out in black and 1-px rounded corners.
  They fill the bottom row (rows 9-15). They're right-aligned if they fit; otherwise
  the row pans so the focused button and a peek of the next stay in view. Labels show
  in full up to 7 characters. `disabled=(i,)` greys a button and the focus skips it.
- **Icons are 7 × 7 and one colour, and they live in the Mug Moji font, not in code**:
  `mugui.ICONS` maps each name (`warning`, `info`, `question`, `error`, `ok`, `mug`,
  `heart`, `calendar`, `settings`) to a Mug Moji character, and the dialog draws that
  glyph's one-colour shape. Any other Mug Moji character works too (`icon="★"`), as do
  your own 7 strings of `#`/`.`, or `None` for a full-width title. `mugui.icon_rows(icon,
  size=5)` gives the 5 × 5 version from Mug Moji 5, for small spots in your own drawing.
  The package carries `mug-moji.mugfont.json` and `mug-moji5.mugfont.json` (an app's own
  `fonts/` copies win), so an icon is changed by editing the font.
- **Titles**: 6 characters fit beside an icon (8 without). Longer ones scroll as a
  **marquee**: pinned 3 s, a smooth scroll at 10 px/s, pinned 3 s at the end, then back.
  The window starts 1 px left of the text, so a sliver of the scrolling letter shows.
- **Input**: tilt left/right past 10° moves the focus (holding repeats every 0.45 s).
  A tap chooses.
- The dialog uses **palette slots 251-254** (`palette_base`). Avoid them, or move them.
- The text is **Mug Sans** unless `font=mugui.BUILTIN` (the 4 × 6 font) or another
  `mugtext.Font` is given.

### Date (and time) picker

`mugui.DatePicker(today, shown=..., order="MDY"|"DMY"|"YMD", time=False, years=(1900, 2100))`.
Its fields open sliding lists. OK stays grey until the value differs from `shown`. Then
come Today (or Now) and Cancel. `tap()` returns `None` while open, then `("ok", tuple)`
or `("cancel", None)`. A day the new month lacks becomes its last day.

### Remote: questions and messages from a Bot or phone

```python
remote = mugui.Remote.install()     # once; registers mpy_message.onMessage
remote.on("holler", fn)             # fn(value) for {"holler": value}
remote.report({"x": 1})             # up as an mpyVmEvent; ≤ 63 bytes of JSON or it's refused
```

`{"ask": {"id": "a7", "text": "Coffee?", "buttons": ["No", "Yes"], "icon": "question",
"accent": "FFB000", "default": 1}}` (only `text` is needed, with up to 8 buttons) shows a
dialog over whatever is running. The app pauses underneath and gets its screen and
palette back afterwards. `{"cancel": "a7"}` takes it down. A plain `/ask Coffee? | No |
Yes` works too. The answer goes up as `{"id":"a7","b":1,"t":"Yes"}` (`"b":-1` if it was
taken down). Ids are cut to 24 characters, and the label is dropped if the answer
wouldn't fit in 63 bytes. **[Verified on the mug 2026-12-23, fw 0143]**: the dialog
appeared over a running app, and the answer reached the Bot and was posted back in the
chat.

## 5. Fonts and mugtext

The built-in font is a 4 px monospace. On a 32 px screen, "i . , :" waste room, so
these fonts are **proportional and kerned**. No antialiasing: it was tried and
dropped, because grey partial pixels read as noise at this size.

| Font | What it is |
|---|---|
| **Mug Sans** | Proportional: 5 px capitals, 4 px x-height, 1 px descenders, 1 px tracking. i l . , : ! ' are 1 px, M W m w 5 px, digits 3 px (they line up). ASCII plus • and arrows ← ↑ → ↓. mugui's default |
| Mug OEM | The built-in font as measured, monospaced, with k and m fixed |
| Mug LCD 5x7 | 5 × 7 in a 6 × 8 cell, after the HD44780 character LCD: 5 characters × 2 lines |
| Mug Moji / Mug Moji 5 | 24 **colour** symbols, 7 px or 5 px tall, each with a one-colour version: ☕ ❤ ✓ ✗ ⚠ ★ ☀ ☁ ☂ ⚡ ❄ ♪ ☺ ✉ ⏰ ℹ ❓ ⊗ ⚙ 📅, and in the Private Use Area a mug without steam (U+E000), a maze (U+E001) and a note (U+E002). The one-colour versions are mugui's icons, and the apps' own |
| Bubble's Bot text fonts | `talPrintText`'s SMALL, MEDIUM and LARGE. They're Bubble's, so they aren't shipped: `fonts/tools/bubble/` fetches them through the Bot SDK and decodes them to BDF, or to mug font sources with `--source` |

```python
import mugtext
moji = mugtext.Font("fonts/mug-moji.mugfont.json")                 # palette slots 224-234
sans = mugtext.Font("fonts/mug-sans.mugfont.json", fallback=moji)
sans.text(1, 1, "\u2615 120 mg", 7)        # y = top of the capitals; colour symbol inline
sans.width("Hello, mug!")                  # 35
rain = mugtext.palette(mugtext.RAINBOW, 200)
sans.text(1, 1, "Rainbow", rain)                                   # per character
sans.text(1, 1, "Sunset", 7, rows=mugtext.gradient(0xFFE14A, 0xFF4D4D, 210, 6))
sans.text(1, 1, "Busy bg", 7, outline=1)   # or shadow=5, or col=lambda i, ch, row: ...
```

`mugtext` draws with `pset`, so it respects `clip()` and works in mugsim. A character
the font lacks advances by the space width. `"\n"` starts a new line.

All of these are in the mugui repo's `fonts/` folder, with the tools below. Paths here
are relative to that folder.

- **Terms** (`NOTICE.md`): Mug Sans, Mug Moji and Mug LCD 5x7 are original work, under
  MIT. Mug OEM is MicroPyxel's built-in font with `k` and `m` redrawn; the original
  glyphs are Bubble's. Fusion Pixel's catalogue entry is TakWolf's, under the SIL OFL 1.1.
- **Sources**: `src/<id>.json`, with `metrics` (`cap`, `x_height`,
  `descent`, `line_height`, `tracking`, `space`), `glyphs` (`rows` of `#`/`.`, `y`, and
  optionally `x` and `advance`) and `kerning` (`"To": -1`). Colour fonts add a `palette`
  and per-glyph `colours`.
- **Build**: `python3 tools/mugfont.py` writes `build/<id>.mugfont.json`
  (for mugtext, with kerning), `build/<id>.bdf` (for `pyxel.Font`, without kerning), a
  specimen PNG, the catalogue (`fonts.md`) and `designer.html`. `--index` rebuilds only
  those last two.
- **Editor**: `python3 editor/server.py` (http://127.0.0.1:8750). Paint
  pixels, set widths, bearings and kerning (click between two letters in a preview), and
  compare fonts with samples on a 32 × 16 mug. Colour fonts get a Pixels | Colour switch.
  ⌘S saves, rebuilds, and copies the built fonts to where they're used (in the working
  repo through `shared/mugui/sync.py`: mugui, every app, Holler's WebApp; in the public
  mugui repo, into the package beside the fonts), so editing is the whole job.
- **Measuring** (working repo only): `pixelmug-apps/fontprobe` measures every glyph of
  every font on the real mug, and its `catalogue.py` writes the catalogue entries.
  `pixelmug-apps/fontlab` compares the fonts and styles on the LEDs. Check a new font
  this way before trusting it: BDF fonts have the zero-width-space trap.

## 6. Icon editor and icon16.json

Apps carry a 16 × 16 icon for the launcher's icon view: `icon16.json`, beside `mpy/`.

```json
{"pal": ["D8202A", "A8ACB0"], "rows": ["................", ".00000000000000.", "…16 rows"]}
```

Each character is an index into `pal` (`0-9a-zA-Z`), and `.` is off. Flags' art uses the
same format. Draw icons with `python3 -B shared/icon-editor/server.py [folder | app |
apps.txt]` (http://127.0.0.1:8751). It has Paint, Select and Pick, cut and paste between
icons, and a preview between the icon's neighbours as on the mug. Each save keeps the
old icon in `history/`.

## 7. Mug Launcher

The mug holds one installed app. The launcher bundles several apps into one install
and switches between them from the Bot, with no reinstall.

- **Bundle**: list the app folders in `apps.txt`, then run
  `python3 -B pixelmug-apps/launcher/tools/bundle.py` (or `--list my.txt`, or pass
  names). Each app is packed into one compressed file, `mpy/apps/<name>.app`, with
  `apps/index.json` listing the apps and their icons (generated, not in git). They share
  one copy of mugui and mugtext, and the launcher's `mps.json` merges their dependencies.
  Run it again after changing an app.
- **Why packed**: Studio's upload costs about 0.6 s per file, and its cleanup before each
  upload times out with too many files on the mug (half 1, section 4). Packing took the
  bundle from 98 files to 23, and a start from about 2 minutes (often failing) to about 50 s.
- **Mounted, not unpacked**: the launcher mounts the running app's pack at `/app` as a
  read-only filesystem written in Python (`PackFS`, via `os.mount`) and runs it there.
  Small files are inflated into memory when opened; big stored ones (Mugsynth's kits) are
  read from the pack a slice at a time. What an app writes goes to `appdata/<name>/`.
  Apps mount in about 5 ms and run about a second after `/run` (unpacking took up to 26 s,
  since the flash writes slowly). In desktop Python, packs are unpacked instead.
  `bundle.py --plain` gives loose folders. An app's `tools/prebuild.py` runs before it's
  packed.
- **Apps must read input through `mugui.Input`** (the bundler warns if one doesn't).
  Each runs in its own folder as its working directory. Its modules are dropped when it
  stops, so two apps' `config.py` files don't collide.
- **Protocol**: the Bot sends `pushMessage` JSON: `{"run": "<name>"}` and
  `{"home": true}`, and mugui's `{"ask": ...}` / `{"cancel": ...}`. The launcher hears it
  through `mpy_message.onMessage` and stops the app between two frames (`Input.between_frames`),
  so the app's own clean-up runs. A `/run` waits while a question is up.
- **Bot commands**: `/run <name>` (names match loosely: `/run moon`), `/apps`,
  `/home`, `/ask Text | A | B`, `/autostart on|off` (`talEnableMPSAutoStart` with
  `version: ""`, fw 01.01.0142+; it only takes effect for an installed launcher, deployed
  under an MPS id from `/newMPS`, and then survives power cycles), `/bindPixelMug`,
  `/installMPY`. The last app is kept in
  NVS (`launcher`/`app`).
- **Installed for keeps** **[On the mug 2026-12-30]** with the on-ramp (`INSTALLING.md`):
  bundle, raise the version, install; then the Bot runs in Studio with auto-run off and
  `LAUNCHER_MPS_ID` set to the MPS id, so `/autostart` points at the installed launcher.
  `/run`, links, questions and Mugtalk's relay work with it.
- **On the mug**: the icon view (tilt to slide, tap to run) and, on a double tap, a
  text view with a sliding list. Holding 1 s still exits to the mug's home screen.
- **Spin to go home**: in any app, turning the mug a full circle on the table within 3 s
  (mugui's `"spin"`) goes back to the apps screen, as `/home` does. **[Verified on the mug
  2026-12-27, fw 0143]** Turn it without touching the pad: the first try dropped to the
  mug's clock screen instead, most likely because a hand rested on the pad (the
  firmware's 1 s quit). That cause is likely, not proven. Twice since, a turn with the pad
  untouched also dropped to the clock, with no traceback; it's unexplained, so the
  launcher logs each step ("turned N degrees", "a full turn: home", then the app's
  clean-up) to show how far the next one gets.
- **[Verified on the mug 2026-12-23, fw 0143, Studio debug run]**: `/run`, `/home` and
  taps switch apps cleanly. pyxel restarts fine app after app, and free heap stayed at
  about 4.3 MB after four big apps.
- **Command links (Siri and Shortcuts)**: with `LAUNCHER_HTTP_PORT` and a secret
  `LAUNCHER_LINK_TOKEN` (16+ characters) set as Studio runtime variables, the Bot also
  serves `/run?app=`, `/home`, `/ask?text=&buttons=A|B&wait=50`, `/answer?id=`, `/apps`
  and `/battery`. Each needs `token=`, and `format=text` returns a spoken sentence. An
  iPhone Shortcut is just **Get Contents of URL → Speak Text**. Use the computer's LAN
  IP address, not its `.local` name: the name can resolve to a link-local interface,
  and the phone times out. Siri gives up after about 10 s, so a waited-for answer also
  goes to the chat and to `/answer`. The links work on the home network, or remotely
  over a private VPN such as Tailscale. Never put the token in a public repo.
- **Battery log**: the Bot reads `talGetBatteryLevel` every 10 min, debounces
  `CurChargingState` (10 s), and writes `bot/data/battery.jsonl`. See half 1 for why the
  readings need care.

## 8. App patterns

Patterns the example apps share. Copy them rather than reinventing them.

**`config.py` for developer settings.** Each app has a commented `config.py` in `mpy/`
(edit it, then redeploy). Use `mugui.Settings` for settings the user changes on the mug.
If the app will be listed in the Agents store, settings belong in a WebApp or Bot
commands.

**Location and time zone from the IP address** (`daylight-globe/mpy/location.py`,
`moon-calendar/mpy/place.py`, `caffiend/mpy/tzoffset.py`):

- The mug's clock is UTC with no time zone, so look the offset up: `https://ipapi.co/utc_offset/`
  returns `"-0500"`, which follows daylight saving. Check it again daily.
- For the location, try `https://ipinfo.io/json` (`"loc": "lat,lon"`) and then
  `https://ipapi.co/json/` (`latitude`, `longitude`, `utc_offset`, `country_code`). Both
  send a Content-Length, which the firmware's HTTP/1.0 client needs.
- Validate the ranges, and **keep the answer in a cache file** (`location.json`) for the
  next start. Fall back to the `config.py` values.
- **Privacy**: the location is city-level from the public IP address. Never print
  coordinates to the log. Ship a placeholder in `config.py` (Greenwich:
  `51.4779, -0.0015`, offset 0), never your own.
- Look things up only once the clock has synced (year ≥ 2024), and only between frames,
  never mid-animation. The country code also gives the date order (MDY/DMY/YMD) and a
  12- or 24-hour clock.

**Network calls**: `import requests` inside the function, so the app still runs without
it. Set `timeout=8`, check `status_code`, and close in `finally`. Catch everything and
keep going offline.

**Sound** (`bricka-breaka/mpy/sfx.py`, `caffiend/mpy/cheers.py`): an Sfx class that
does `audio_service.audio.init(enable_input=False, enable_output=True,
with_opus_encoder=False, with_opus_decoder=False)` and `configure(output_volume=…)`.
After `pyxel.init(start_audio=True)` it defines `pyxel.sounds(i).set(notes, tones,
volumes, effects, speed)` and sets each channel's gain to share/tone-gain, so the layers
peak together just under 1.0. It wraps everything in `try` and goes silent if audio is
missing (mugsim doesn't play micropyxel's sound). Put what matters between about 1 and 6 kHz (Pyxel `c4`, 1047 Hz, and up). Lower
notes are faint, so give them bright tones (square, pulse, noise) whose overtones
reach the loud band.

**Voice between mugs** (`mugtalk`): one `audio_service` init with input, output and both
Opus codecs. It records Opus at 16 kHz in 60 ms packets through `sink="event"`, keeping
its `record_frame` callback in an attribute and calling `poll()` several times a frame.
The recording goes to the Bot over a Bot HTTP route (`bot/talk.js`: declared under
`/mps/talk/` in `package.json`, listening on `POLLING_PORT`, replying with
`Content-Length` and `Connection: close`), which passes it to the other mugs. The URL it
gives the mugs has the computer's LAN address in place of Studio's `.local` name.
`tools/devrelay.mjs` stands in for the Bot between two mugsims. One `spectrum_analyzer`
drives the meter, switched between microphone and speaker with `enable_on_pcm`. A Mic
setting sets `input_gain`, 4× the firmware's 25 by default (100), since the firmware's own
level recorded messages too quiet to hear well.

**Samples** (`mugsynth/mpy/engine.py`, `dsp.py`): one PCM stream plays at a time, so mix
every voice yourself. Keep samples at 16 kHz (the speaker is about 8 dB down by 8 kHz),
and mix them in viper functions; the same code runs on a desktop with memoryview casts as
`ptr16`/`ptr32`. Then step the mix up to 48 kHz and `write(chunk, wait=False)` 20 ms
chunks until you're about 160 ms ahead by `ticks_ms()`. On `OSError` keep the chunk
and retry it next frame. Rotate a ring of buffers rather than reusing one, and start
voices at the exact sample their step falls on, not at a frame. To record, end the
stream, `deinit()`, `init(enable_input=True, …)`, read the 16 kHz frames, then
`deinit()` and reopen for output.

**Frame loop**: one `inp.frame()` per loop (it sleeps), or `pyxel.run`. Never a loop
that doesn't yield. Cache the expensive drawing (shading, maps), and log the fps and
`gc.mem_free()` now and then, not every frame.

**Big tables as data**: a table written as Python code costs a compile and a run at
import, which can't pause; Flags' 57 KB `flags.py` took about 4.5 s and lost Studio. Flags
keeps `flags.py` as the source and has `tools/prebuild.py` write `flags.json`, which loads
in about 0.4 s.

**Probes**: when a fact is in doubt, measure it on the mug with a small probe app and
write down the date and firmware. `sysprobe` reports the chip, memory, flash, modules and
speed. `inputprobe` logs touch and motion. `color-probe` tests palette limits and
precision. `fontprobe` measures fonts. `speakerprobe` plays tones for a frequency
response. `vfsprobe` checks that a filesystem written in Python mounts and imports, and
times the flash. Record it with QuickTime rather than `ffmpeg -f avfoundation`, which has dropped
samples and made the tones look short.

## 9. Example apps

All are Studio projects (Bot + MPY) in `pixelmug-apps/`, and each runs in mugsim:

| App | Shows how to |
|---|---|
| labyrinth | mugui `Input` (downhill tilt), `Settings` + `SettingsMenu`. The cleanest small example |
| sketchy | tilt drawing, shake to erase, an Erase? dialog |
| bricka-breaka | a tilt game, Sfx with music and loops, power-ups |
| flags | 197 flags as palette art, tilt to browse, a flag pixel editor; its table loaded as JSON |
| daylight-globe | a shaded 3D globe at ~5 fps, IP location, DatePicker with time |
| moon-calendar | astronomy, IP place and date order, DatePicker, dim-level tuning |
| caffiend | a caffeine model, time zone lookup, a drink picker with sound |
| dialogue (Holler) | mugui `Remote`: questions between mugs through a Bot, a WebApp and links |
| launcher | bundling apps, pushMessage protocol, auto-start, command links, battery log |
| mugsynth | an 8-track sampler: sampled TR-style kits, `audio_service` PCM mixed in viper, microphone recording, a step grid for one pad and tilt |
| mugtalk | push-to-talk voice messages between mugs: recording and playing through `audio_service`, a Bot relay over its HTTP routes, a stand-in relay for two mugsims |
| muguidemo | a tour of the mugui dialogs |
| sysprobe, inputprobe, color-probe, fontprobe, fontlab | probes, as above |
| mugui's `examples/lamp` | the smallest whole app with `Input` + `Settings` (in the public mugui repo) |
