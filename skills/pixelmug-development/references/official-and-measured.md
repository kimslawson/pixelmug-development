# PixelMug S1: what the official docs don't tell you

Half 1 of the `pixelmug-development` skill. It's a community layer on the official base.
It holds only what the official sources lack:

- behaviour measured on a real PixelMug S1 Pro;
- the places where the SDK's names differ from the docs;
- undocumented modules;
- official answers that aren't in the docs yet;
- gotchas.

For the community tools built on top, see `community-tools.md`.

**The official base. Read it first, and don't copy it here:**

- **API reference**: the PixelMug docs, https://bubble-pixelmug.github.io/pixelmug-docs/en/.
  Fetch the page about the module or RPC you're using. Its sections are named below.
- **Creating projects**: the official **`pixelmug-studio`** skill
  (`bubble-pixelmug/pixelmug-dev-resources`, `skills/pixelmug-studio/`). It covers the
  template choice, the project contract (`bot/` entry, `mps.json`, the WebApp build),
  runtime variables (`STUDIO_MPS_ID`…), Home Assistant, validation, and the debug-run
  steps (`/test-in-this-chat`).
- **Examples**: `pixelmug-dev-resources/examples/`. Adapting a complete example beats
  inventing an API call.

**Tags.** Each fact carries one:

- **[Measured date, fw]**: found by testing on a PixelMug S1 Pro. "pre-142" means a
  firmware older than 01.01.0142.
- **[SDK source]**: read from the published `@jeejio-bubble/bot` package.
- **[Official answer]**: from the official Discord, not yet in the docs.
- **[Studio source]**: read from `bubble-pixelmug/pixelmug-studio`.

**→ docs** marks a finding that belongs in the platform docs. Section 13 collects them for
the PixelMug team.

## Contents

1. [SDK names that differ from the docs](#1-sdk-names-that-differ-from-the-docs)
2. [Talking between Bot and MPY](#2-talking-between-bot-and-mpy)
3. [Bot-side behaviour](#3-bot-side-behaviour)
4. [Studio, beyond the official skill](#4-studio-beyond-the-official-skill)
5. [The MPY runtime](#5-the-mpy-runtime)
6. [Display and MicroPyxel](#6-display-and-micropyxel)
7. [Touch](#7-touch)
8. [Motion (g_sensor)](#8-motion-g_sensor)
9. [Water temperature](#9-water-temperature)
10. [Sound and the speaker](#10-sound-and-the-speaker)
11. [Hardware](#11-hardware)
12. [Firmware and device behaviour](#12-firmware-and-device-behaviour)
13. [For the PixelMug team: suggested doc fixes](#13-for-the-pixelmug-team-suggested-doc-fixes)
14. [Bubble App and the Agents store](#14-bubble-app-and-the-agents-store)
15. [Open questions](#15-open-questions)

---

## 1. SDK names that differ from the docs

Docs: *Bot → Device RPC SDK → PixelMug S1 RPC*.

**[SDK source, 0.1.11]** The SDK has two classes for the S1. The docs show only the second.

| Class | Import                                       | Temperature, display state                                                         | `pushMessage`, `talPrintText` |
| ----- | -------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------- |
| base  | `@jeejio-bubble/bot/devices/pixelmug-s1`     | `talGetCupTemperature`, `talGetSwitch` (the firmware's own names)                  | absent                        |
| ext   | `@jeejio-bubble/bot/devices/pixelmug-s1/ext` | `talGetWaterTemperature`, `talGetDisplayOnOff` (aliases that send the names above) | present                       |

- `pushMessage({message})` sends the wire method **`talMpyPushMessage`**. The device logs
  and events show that name, not `pushMessage`.
- The `/ext` module also exports a frozen `rpc` object. With a base-class device, call
  `ext.pushMessage(...)` / `await ext.talPrintText(...)` from `import { rpc as ext } from
  '.../pixelmug-s1/ext'`. **[Measured 2026-12-09, SDK 0.1.9]**: a base-class device had
  no `talPrintText`, and calling it through `ext` worked.
- Not in the docs, but on the class: `talPrintWithRemoteFont`,
  `talSetLocalTimeSyncEnabled`, `talMpyStartREPL`, `talMpyRebootStartREPL` and
  `talMpyGetStudioState`. Studio uses the REPL ones. Test them before relying on them.
- The docs name the S1 methods without saying that the docs' names are aliases. **→ docs**

## 2. Talking between Bot and MPY

The docs say the running app "must handle" `pushMessage`, but neither module below is
documented (as of 2026-12-21). **→ docs**

### Bot → app: `mpy_message.onMessage`

- **[Measured 2026-12-23 and 27, fw 01.01.0143]** `mpy_message.onMessage(callback)`
  registers the handler, and **the firmware calls it with one argument: the Bot's
  `pushMessage` text, as a str**. The log showed `'{"run":"flags"}'` arriving, and the
  Mug Launcher logged "onMessage got 1 argument(s): str". A bound method passed straight
  in works. **[Official answer, Discord 2026-12-30]** The team confirms it: the current implementation passes
  exactly one argument, a `str` holding the pushed text. Not in the docs yet. **→ docs**
- Keep the callback tiny: queue the message and act on it in your loop, between frames.
  Taking the last argument and decoding bytes, as below, costs nothing and also covers a
  firmware that passes something else.

```python
import mpy_message
inbox = []
def on_message(*args):
    msg = args[-1] if args else ""
    inbox.append(msg.decode() if isinstance(msg, bytes) else str(msg))
mpy_message.onMessage(on_message)
```

### App → Bot and WebApp: `mpyvm_event.report`

**[Studio source]** `mpyvm_event.report(code, value=0, message=b"")`:

- `code` and `value` are 32-bit ints, and `message` is str or bytes.
- `INFO` reaches the Bot and WebApp as **`mpyVmEvent`**, carrying the message (or
  `str(value)` if the message is empty). The Bot reads it through the S1 class's
  `parseNotify()` (docs: *Bot → Device Notifications*).
- `ERROR` becomes `mpyVmError` with `"INSTALL_ERROR:<value>"`. Other codes are accepted
  but not forwarded.
- **The message is cut to 63 bytes** (the firmware has `char message[64]`), at a whole
  UTF-8 character. Send compact JSON, drop optional fields when a report would be too
  long, and let the Bot build the sentences. mugui's `Remote.report` refuses anything
  longer.
- **[Measured 2026-12-23, fw 0143, Studio debug run]** A report reached the Bot (Studio
  logs "MPY event forwarded"). Studio's README says reports also work from an installed
  MPS. That hasn't been verified through Bubble's cloud.

## 3. Bot-side behaviour

- **`talPrintText`** **[Measured 2026-12-09]**:
  - The mug refuses it with "Application-defined Error" while an MPY app is running.
    Exit the app first (hold the pad 1 s). **→ docs**
  - The Jeejio cloud renders the text (`textToFontAssociation` returns a font `.bin`
    the mug downloads). SMALL is 3 × 6 capitals at a 4 px advance, MEDIUM 4 × 7 at 5 px,
    LARGE 5 × 8 at 6 px, all with real lowercase.
- **Battery** **[Measured 2026-12-24, fw 0143]**:
  - `talGetBatteryLevel` comes in **steps of 20** (30, 50, 70, 90).
  - It **reads low on the charger**: 70 % off the base read 30 % the moment it went back
    on, then rose about one step every 30 min on the supplied USB-C-to-A cable.
  - Report it as approximate, and keep charger readings out of any "off the charger"
    range. The MPY side can't read the battery. **→ docs**
  - **[Official answer, Discord 2026-12-30]** The battery is **1,100 mAh**, with fast charging: full in about
    **20 minutes**. The team says the one-step-per-30-minutes reading above "may not be
    accurate", and that the Settings page's battery display is to be fixed. The
    readings above came from **Developer Preview hardware**, which the team says has
    relatively low charging efficiency and noise; production hardware has improved
    charging. Treat these measurements as Developer Preview behaviour.
- **`CurChargingState`** **[Measured 2026-12-24, fw 0143]**:
  - It **flickers** when the mug moves on its base. Count a change only once it has held
    for about 10 s.
  - It is sent only on a change, so a Bot that was down doesn't know the state until the
    next change. **→ docs**

## 4. Studio, beyond the official skill

The official `pixelmug-studio` skill covers running and debugging. These are the
consequences and bugs it doesn't mention.

- **A debug run is never an install.** **[Studio source; measured 2026-12-23]**
  - Debug runs use the MPS id `local-debug`. Studio intercepts every
    `talMpyExecOneScript` and uploads over WebREPL instead.
  - So `talEnableMPSAutoStart` called from a debug run returns `true` but points the
    mug at an app that isn't installed, and after a power cycle it opens the home screen.
  - Auto-start needs a real install, under a real MPS id. **[Official answer, Discord 2026-12-30]** In the Bubble
    App, send **`/newMPS`** to the official BubbleBot: it creates an MPS id and an
    upload token. **`/myMPS`** lists your registrations. Choose the MPS id when
    deploying. Use **a separate MPS id for each application**: publishing another app
    under the same id overwrites the first. Auto-start set for an installed app is kept
    in NVS, so it **survives a power cycle**. Not in the docs yet. **→ docs**
- **Installing without a cloud server: an unofficial on-ramp.** **[Studio 0.1.4 source;
  done on the mug 2026-12-30, fw 0143]** Studio's screens only upload an MPS as part of a
  cloud deployment, which runs the Bot on your own server. The device side can be
  installed from a computer instead, and it works: [`INSTALLING.md`](../../../INSTALLING.md)
  is the step-by-step guide, and [`tools/mps-install.mjs`](../../../tools/mps-install.mjs)
  does it. What it rests on:
  - **A debug run can't install.** Studio's Bot runtime (`src/runtime/StudioLaunch.js`)
    redirects every `talMpyExecOneScript` to its own WebREPL upload, whatever the id. So
    the install call has to come from a Bot running outside Studio, with Studio's agent
    stopped (two programs answering as one Bot take each other's device replies).
  - **Packing:** `mpy/` as an uncompressed zip, `<name>-<version>.mps`, every path under
    `<name>-<version>/`; `mps.json` needs `name` (`[a-z0-9._-]`, ≤ 64) and a semver
    `version`, and a missing `date` is filled in. The tool's package is byte-for-byte
    Studio's.
  - **Uploading:** a multipart POST to `https://us.jeejio.com/im/openApi/mps/file` with
    `secretKey` (the upload token from `/newMPS`), `appId` (the MPS id) and `file`. The
    reply's `code` is 200 (or 0) on success.
  - **Installing:** `talMpyExecOneScript({id, version})` answered **261** for a first
    install and **263** for an update to a new version; the mug then reported
    `INSTALL_START`, `INSTALL_SUCCESS` and `MPS_IS_RUNNING` (about 30 s for 800 KB), showing
    **LOADING** and then a big green checkmark. `talEnableMPSAutoStart({id, version: "",
    enable: true})` returned `true`, and the app came back after a power cycle.
  - **Afterwards** the Bot can run in Studio again with "Run device code automatically on
    start" **off** (or Studio's debug upload replaces the installed app until the next
    power cycle), and pushes from it reach the installed app. A Bot that sets auto-start
    itself needs the real MPS id, not Studio's `local-debug`. Studio shows no device log
    for an installed app.
- **The 1-second UI poll gets rate-limited.** **[Measured 2026-12-24, Studio v0.1.4]**
  - A watcher in `ui/App.vue` re-fires on every state poll and calls
    `/api/deploy/servers` and the cloud nodes about once a second on any page.
  - Jeejio answers **HTTP 429**, and the Deploy page shows "Unable to refresh cloud
    servers".
  - The Bot runs in the Studio server, not in the tab, but closing the tab stops it.
    Report this on Discord.
- **Big uploads are slow, and the cleanup before them can time out.** **[Studio
  source; measured 2026-12-27, Studio v0.1.4, fw 0143]**
  - Before each upload Studio deletes every file on the mug in one WebREPL command, and
    every WebREPL operation gives up after 15 s (`src/deploy.mjs`, `src/webrepl.mjs`).
  - With about 100 files that cleanup took about 12 s, and often went over. The start then
    fails with "WebREPL operation timed out" before any file is sent, and nothing retries.
  - Each file then costs about 0.6 s of round trips plus about 3.5 s per 100 KB: 98 files
    and 1.1 MB took about 100 s on every start.
  - Keep the file count low: pack many small files into one and unpack on the mug
    (`deflate` is in the firmware). The Mug Launcher does this (see half 2).
- **A swallowed error.** **[Measured 2026-12-13]** "Could not load device slots. Check
  the bot token and network" hides the cloud's real error (`src/creator.mjs`,
  `botSlots`). One case was code 10207, "bot token invalid or not usable", which was
  cloud-side.
- Studio reads the Bot token only when the agent starts, so restart after changing it.
  Because the agent must restart, the user also has to send the test-chat command again
  (see the official skill). Batch Bot changes, and tell the user before a restart.
- **Bot HTTP routes, beyond the official skill.** **[Studio source, 0.1.4, 2026-12-27]**
  The official skill covers declaring them (`/mps/` paths in `package.json`'s `pixelmug`
  `botHttpRoutes` or `botHttpRoutePrefixes`). What it leaves out:
  - Studio forwards a declared route to `127.0.0.1:POLLING_PORT` (8817 unless Studio sets
    it), and **the Bot itself must listen there** (`http.createServer(…).listen(port)`).
    Studio checks prefixes when the agent starts: each must start with `/mps/`, end with
    `/`, and not be `/mps/` alone.
  - In a local debug run `STUDIO_BOT_PUBLIC_BASE_URL` is `http://pixelmug-studio.local:7979/`.
    Phones and **mugs may not resolve `.local` names**, so a Bot that hands the URL to a
    mug should swap in the computer's LAN address.
  - The worked example is the Mugtalk app's `bot/talk.js` (voice messages relayed between
    mugs), in the working repo.

### Driving Studio from a script

**[Studio source 0.1.4; used 2026-12-27, fw 0143]** None of this is documented.

- **Run from source, as a long-lived process.** Install with
  `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci` and `npm run build`, then start
  `node src/server.mjs --port 8787` in the background. Coding tools may stop a "preview
  server" that looks idle, and stopping Studio stops the Bot.
  - It prints `http://127.0.0.1:8787/#studioToken=…`, with a **new token every start**.
    The sign-in and the Bot token live only in its memory, so after a restart the user
    signs in again and sends the test-chat command again. Treat the Studio token as a
    secret: keep it out of logs, commits and chat.
- **Its local API takes the same token**, as `Authorization: Bearer <token>`:
  - `GET /api/state`: the open project (`project.path`), the devices and whether they're
    `ONLINE`, `runtimeConfig.autoRunMpy`, and `events.launches`. Each launch has a
    `launchId`, a `state` (`running`, `completed`, `failed`…), `canRerun` and
    `canRunMpyAgain`.
  - `POST /api/run/rerun` with `{"launchId": …}` uploads `mpy/` again and starts it, as
    the UI's rerun button does. It refuses while a launch is still deploying, and when
    the Bot hasn't polled Studio in the last 10 s. **The Bot keeps running**, so this is
    the way to try MPY changes. A Bot change needs an agent restart, and so the test-chat
    command again. The Mug Launcher's 23 files and 791 KB took about 56 s.
  - `POST /api/run/mpy/again` with `{"launchId": …}` runs the app again without
    uploading, but only while that launch's WebREPL is still connected
    (`canRunMpyAgain`).
  - `POST /api/run/start` and `/api/run/stop` start and stop the whole run (start needs
    the signed-in session). `POST /api/project/open` with `{"path": …}` refuses while a
    run is going.
  - Ask before redeploying: it replaces whatever the mug is running, perhaps something
    the user (or another agent) is in the middle of.
- **The run's log is a file**: `<project>/debug/run-<time>-<id>/events.log`, with the same
  events in `events.jsonl`. Each line is
  `[time][mpy|bot][log|info|warn|error][launch-<id>:<seq>] text`, so a script can follow a
  run with `tail` and `grep` and wait for a line. The newest `debug/run-*` folder (by
  time) is the current run. `WebREPL disconnected; application state unknown` means
  Studio lost the mug: it slept, crashed, or blocked too long (§5). Keep `debug/` out of
  git.
- **A debug run's Bot always gets Studio's copy of the SDK.** Studio's loader
  (`src/runtime/studio-sdk-loader.js`) resolves `@jeejio-bubble/bot` to its own
  `node_modules`, whatever version the project installed, so that its debug adapter
  patches the same `BubbleBot` class. A deployed Bot uses the project's own copy, so pin
  the version Studio ships. Studio also puts its own `node_modules` on `NODE_PATH`,
  which only `require()` uses, not ESM `import`. Other packages come from the project's
  `node_modules`, so `npm install` in the project still matters.
- **Studio sets some environment names itself**: `BOT_TOKEN`, `BOT_API_BASE_URL`,
  `SERVE_WEBAPP`, `WEBAPP_HOST`, `WEBAPP_PORT`, `WEBAPP_URL`, `POLLING_PORT`,
  `NODE_PATH`, `NODE_OPTIONS` and `NODE_ENV` (`src/project-environment.mjs`). A project
  can't set them as its own variables, so use other names for app settings.

## 5. The MPY runtime

Docs: *On-Device MicroPython → MPY basics*, and *Network* (HTTP/1.0 with no chunked
responses, so pick services that send `Content-Length`).

- **A chunked reply comes back empty, and late.** **[Measured 2026-12-27, fw 0143]** A
  Node reply with no `Content-Length` reached the mug's `requests` as an empty body that
  wouldn't parse, and only after Node's 5 s keep-alive ran out. A Bot's HTTP routes
  should send `Content-Length` and `Connection: close`. **→ docs**

- **Every loop iteration must sleep.** **[Measured 2026-12-04, pre-142]**
  - A spin loop with no `time.sleep_ms` made the mug stop answering Studio's WebREPL
    check within about 6 s, and the app was dead until it was reinstalled.
  - A pause of ≥ 60 ms per frame fixed it (85 s of spinning ran clean). `pyxel.run`
    paces itself.
  - **Long setup work counts too.** **[Measured 2026-12-26, fw 01.01.0143]** An app that
    built tone tables at startup (about 10 s of `math.sin`, with only a 1 ms pause every
    ~0.4 s) lost Studio's WebREPL connection about 11 s after starting. The mug went back
    to its home screen with no traceback, twice.
    - Doing the same work in bursts of about 20 ms, each followed by a 20 ms
      `time.sleep_ms`, ran cleanly (about 8 s of setup).
    - Do the same for any long computation outside the frame loop: precomputing, parsing,
      decoding.
  - **Importing a big module is long work too.** **[Measured 2026-12-27, fw 0143]**
    - Flags' 57 KB `flags.py` (a table of 197 flags written as Python) took 1.8 s to
      compile and 2.7 s to run: about 4.5 s in one `import`, with no way to pause inside
      it. Studio lost the mug every time (and sometimes since 2026-12-26).
    - The same table as JSON loads in about 0.4 s. Keep big tables as data files, not
      code, or split them across modules imported with a pause between.
  - The docs give only polling and log noise as the reasons for a delay. **→ docs**
- **The flash reads fast and writes slowly.** **[Measured 2026-12-27, fw 0143]** A 128 KB
  file wrote at about 60 KB/s and read back at about 670 KB/s; 32 seek-and-read slices of
  4 KB took 84 ms in all. Read big data in place rather than copying or unpacking it at
  run time: unpacking a 553 KB app took 26 s. **→ docs**
- **A filesystem written in Python can be mounted.** **[Measured 2026-12-27, fw 0143]**
  `os.mount` accepts an object with MicroPython's user-filesystem methods (`stat`,
  `ilistdir`, `open`, `chdir`, `getcwd`…). Imports, packages, `chdir`, relative `open` in
  text and binary, and `json.load` all work from it (`pixelmug-apps/vfsprobe`: 14 of 14).
  The Mug Launcher serves each app from its pack this way. **→ docs**
- **Settings belong in NVS.**
  - NVS survives redeploys (measured, Dec 2026, through mugui.Settings) and OTA
    (official answer, 2026-12-21), but not a factory reset. Files don't survive a
    redeploy (docs).
  - Use `esp32.NVS`, with the namespace and keys at most 15 characters:
    `set_i32`/`get_i32`, `set_blob`/`get_blob`, then `commit()`.
  - The docs warn that files are lost but don't offer NVS. **→ docs**
- **The clock is UTC with no time zone.** **[Measured 2026-12]**
  - `time.localtime()` equals `time.gmtime()`, with the Unix epoch.
  - The firmware syncs the clock after Wi-Fi comes up, so right after power-on the year
    can be unset. Treat a year below 2024 as "not synced yet". **→ docs**
- **[Official answer, 2026-12-21]** After an auto-start the network may not be up yet.
  Retry network calls with a backoff.

## 6. Display and MicroPyxel

Docs: *MicroPyxel* (graphics, images, fonts, tilemaps, runtime).

**Colour** **[Measured 2026-12-02, pre-142, micropyxel 1.0.0]**:

- Indices **0-254** work (255 raises `ValueError`), with **exact 24-bit RGB**. The docs
  agree on 0-254, but `NUM_COLORS` still reads 16. **→ docs**
- `set_palette` of about 253 entries takes 35-39 ms, 512 `pset`s about 5 ms,
  `render_graphics` about 1 ms.
- **There's no low-end cutoff.** Values 0-62 are dim but lit. (Phone videos make them
  look off. Trust your eyes.)
- **[2026-12-13] Dim levels look brighter than their numbers.** For "barely there" on a
  dark screen, use channel values of about 2-4. (8, 10, 13) looked almost fully lit.
- **The default 16 colours** **[Official answer, Discord 2026-12-30]** are Pyxel's 16, by name: 0 BLACK `000000`,
  1 NAVY `2B335F`, 2 PURPLE `7E2072`, 3 GREEN `19959C`, 4 BROWN `8B4852`, 5 DARK_BLUE
  `395C98`, 6 LIGHT_BLUE `A9C1FF`, 7 WHITE `EEEEEE`, 8 RED `D4186C`, 9 ORANGE `D38441`,
  10 YELLOW `E9C35B`, 11 LIME `70C6A9`, 12 CYAN `7696DE`, 13 GRAY `A3A3A3`, 14 PINK
  `FF9798`, 15 PEACH `EDC7B0` (constants `COLOR_BLACK` … `COLOR_PEACH`). An image with
  no palette of its own, or loaded with `include_colors` false or omitted, is quantised
  to the nearest of these. mugsim uses exactly these. Not in the docs yet. **→ docs**

**Speed** **[Measured 2026-12-04]**: the mug is about 165-300 × slower than desktop
CPython. A shaded 3D globe ran at about 5 fps. Cache what you can.

**Fonts** **[Measured 2026-12-09]**:

- **Built-in**: a 4 × 6 cell, every advance 4 px. It draws codes 33-127 (127 is a solid
  block) and nothing for 0-31 or 128-255. Capitals and digits are 3 × 5. The lowercase
  is real lowercase, with 1-px descenders on g p q y. A newline moves down 6 px. That
  fits 8 characters × 2 lines.
- **BDF**: `pyxel.Font("x.bdf")` works, but **a glyph with no pixels gets zero width**.
  In a BDF whose space is blank, "A B" draws as "AB", whatever its DWIDTH says. **→ docs**
- **The READY screen** (shown when Python mode starts an app) uses a 3 × 4 uppercase
  firmware font, which MicroPyxel can't reach.

## 7. Touch

Docs: *Touch* (`mpy_button`, with click, double, and a long press of ≥ 1 s).
**[Measured 2026-12-08, pre-142]**

- **It's one on/off pad: no position, so no swipes or drags.** Every press from 57 to
  829 ms came out as `click`. The docs say "touch area" but never say there's no
  position. **→ docs**
- **Holding 1 s exits the app** (firmware). So there's no usable hold gesture: time a
  shorter press with `is_pressed()`. `stats()` also exists.
- The gestures that work are tap, double tap, a triple tap counted in your own code, and
  press duration. For more, use motion: tilt, shake, TAP knocks.

## 8. Motion (g_sensor)

Docs: *G-sensor* (readings, events, axes). **[Measured 2026-12-08, pre-142]**

- **pitch = left/right**: + is the rim tipped to the user's left. **roll =
  toward/away**: − is toward the user.
- The readings are clean to about 60-70°. Past about 80°, gimbal lock makes yaw and roll
  jump by 100° or more.
- At rest pitch and roll hold within ±0.3° and the gyro within ±0.5 °/s. Readings change
  at ≥ 45 Hz.
- **Yaw follows turning the mug on the table** (0-360°, gz up to about 280 °/s), with no
  drift seen over 6-8 s. It's usable as relative rotation.
  - **[Measured 2026-12-27, fw 0143]** It's good enough for a gesture: a full turn by hand
    within 3 s, summed from yaw changes frame by frame, was recognised on the mug.
  - Whoever turns the mug must keep off the touch pad, or holding it for 1 s quits the
    app (the firmware's long-press exit). A first try that dropped to the clock screen
    was most likely that: likely, not proven.
  - **Not every drop is the pad.** **[Seen 2026-12-27, fw 0143]** Twice, a turn made
    with the pad untouched dropped the mug to its clock screen, with no Python traceback,
    so something below Python stopped or reset it. Both times the running app was
    Mugtalk, which keeps the microphone, speaker and spectrum analyser open; one was on
    the charging base. Four other turns that day went home cleanly, two of them from
    Mugtalk. Unexplained: see Open questions.
- Accel is the simplest tilt input: upright ≈ (0, 0, 1), ax ≈ −sin(tilt left),
  ay ≈ −sin(tilt toward the user).
- Events:
  - NO_MOTION, ANY_MOTION and FLAT are levels, reported every ~25 ms.
  - TAP fired for some knocks. TILT, ORIENTATION and SIG_MOTION fired rarely.
  - STEP_DETECTOR fires falsely when the mug is handled.

## 9. Water temperature

Docs: *Water Temperature* (`temp`).

- **[Measured 2026-12-08, pre-142]** `temp.read()` always returned 125.0.
  - The fix came in 01.01.0142 (Discord, 2026-12-21). The docs' changelog lists it
    under firmware 01.01.0143. **→ docs**
  - On older firmware, treat 125.0 as "no reading". After the fix another developer
    read 42 °C from warm tap water.
- **[Measured 2026-12-08]** Trip callbacks fire **only from `temp.check()`**, which your
  loop must call. Each crossing fires once and re-arms on recovery. There's no
  hysteresis, so expect chatter near the threshold. `set_unit()` doesn't convert
  thresholds already set. **→ docs**
- The chip's own temperature is `esp32.mcu_temperature()`, about 34-35 °C.

## 10. Sound and the speaker

Docs: *Audio Service*, *MicroPyxel → sound / audio*, *Prompt Sound Player*.

- **The speaker fades steadily below 1 kHz; there's no hard cutoff.** **[Measured
  2026-12-26, fw 01.01.0143]** Pure tones at one level (−6 dBFS, volume 70), recorded
  with a laptop microphone at 20 cm, in two passes that agreed within 1-3 dB:
  - Relative to 1 kHz: −15 dB at 800 Hz, −18 dB at 630 Hz, −28 dB at 500 Hz, −33 dB at
    400 Hz, −40 dB at 315 Hz. At 250 Hz and below, nothing could be told apart from the
    room's noise.
  - From 1 to 6.3 kHz it's roughly flat (within about ±5 dB, with a dip near 2.5 kHz).
    It's down about 8 dB at 8-10 kHz and 15 dB at 12.5 kHz.
  - Distortion is low: the 2nd and 3rd harmonics stay 15-50 dB below the tone.
  - So put the parts that matter between about 1 and 6 kHz. Lower notes are faint but
    there, and their overtones carry them.
  - This replaces an earlier note (2026-12-08) that said the speaker "plays nothing below
    ~800 Hz". That came from one phone recording of a sound with almost no low content.
  - The probe app is `pixelmug-apps/speakerprobe` in the working repo. **→ docs**
- **Streaming PCM keeps up, in real time.** **[Measured 2026-12-27, fw 0143]** An app
  mixing 8 tracks of 16 kHz samples in viper, then writing 48 kHz PCM in 20 ms chunks
  with `write(wait=False)` about 160 ms ahead, by `ticks_ms()`:
  - The mixing took about 0.5 ms per chunk, with no gaps in 10 minutes.
  - The queue-full error (`OSError`) came only while the queue first filled; retrying
    the same chunk later worked.
  - `get_playback_queue_depths()` read (3, 0) while about 160 ms was written ahead.
    **→ docs**
  - `audio.stats()` returns `playback_depth`, `idle`, `event_dropped`, `decode_depth`,
    `active_play` (`id`, `state`), `output_volume`, `playback_count` and `input_gain`.
  - The default `input_gain` is 25.0. Recording at 16 kHz worked after
    `deinit()` and `init(enable_input=True, …)`, and playback resumed after another
    `deinit()` and `init()`. **→ docs**
  - **The default gain records speech quietly.** **[Measured 2026-12-27, fw 0143]** At 25,
    a spoken take could peak at as little as 7 % of full scale, and voice messages played
    back too quiet to follow. At `input_gain=100` they were "good and loud": the loudest
    moments reached 63 % of full scale. The official audio-opus-record example uses 150.
    Louder speech also made bigger Opus packets (about 1.8 KB/s against 1.2 KB/s at 25).
    **→ docs** (what scale the gain uses, and a recommended value for speech)
- **Keep your own reference to `audio_service` callbacks.** **[Measured 2026-12-27, fw
  0143]** `audio.on("record_frame", self._frame)`, with the bound method made on the
  spot, crashed inside `audio.poll()` with "TypeError: 'str' object isn't callable" (a
  tuple the next time): the module doesn't keep the callback alive, so it was collected
  and its memory reused. Store it first (`self.on_frame = self._frame`, then
  `audio.on("record_frame", self.on_frame)`). `mpy_message.onMessage` has worked with a
  bound method passed straight in. **→ docs**
- **Record Opus through events, not the queue.** **[Measured 2026-12-27, fw 0143]**
  Opus recording with `sink="queue"` gave `read()` nothing at all. `sink="event"` with
  a `record_frame` callback works, the way the official audio-opus-record example does
  it. Call `poll()` several times a frame: each call hands over at most one frame. (PCM
  through `sink="queue"` works, as Mugsynth records.) **→ docs**
- **Input, output and both Opus codecs can be open at once**: `init(enable_input=True,
  enable_output=True, with_opus_encoder=True, with_opus_decoder=True)` **[Measured
  2026-12-27, fw 0143]**. Opus at 16 kHz in 60 ms packets came to 14.6 s in 18.7 KB,
  about 1.3 KB/s.
- **Make one `spectrum_analyzer` and keep it.** **[Measured 2026-12-27, fw 0143; likely,
  not proven]** Making a new one at each switch between input and output rebooted the
  mug, with no traceback, while making the third. One analyser, reused and switched only
  with `enable_on_pcm(1)` / `enable_on_pcm(2)`, has held through repeated record and play
  cycles. The docs already say to reuse one.

**[Measured 2026-12-08, pre-142]**

- MicroPyxel note names are Pyxel's, **two octaves above standard**: `a2` is 440 Hz,
  `a4` 1760 Hz, `b4` about 1976 Hz. **→ docs**
- **It's quiet by default.** Each channel's gain is 0.125. The tone gains are noise 0.6,
  square 0.8 and pulse 0.8.
  - For effects you can hear, raise the channel gains
    (`pyxel.channels(ch).set_gain(level / pyxel.tones(t).get_gain())`).
  - Set `audio_service.audio.configure(output_volume=100)`.
  - Keep the layers that play together below 1.0 in total.

## 11. Hardware

No specs are published. All of this is **[Measured 2026-12-04, pre-142]** (sysprobe):

- **ESP32-S3 at 240 MHz**, octal PSRAM, MicroPython 1.27.0-preview. 32-bit,
  **single-precision floats**.
- **Memory**: a **Python heap of about 4 MB**. Internal SRAM is almost all used by the
  firmware. The 32 KB data cache reads in 193 ns, and in 450 ns past it.
  `gc.mem_free()` read about 3.8-4.3 MB in apps.
- **Flash**, 16 MB:
  - `ota_0`/`ota_1`, 4.8 MB each, encrypted;
  - `model` 1 MB, `jeeKey` 4 KB, `spiffs` 256 KB;
  - **`mpy` 5 MB FAT, mounted at `/`**;
  - `nvs` 76 KB, coredump 256 KB.
- **Modules** beyond stock MicroPython: `_pyxel_core`, `mpy_message`, `mpyvm_event`,
  `pixel_dust`, `pixel_effects`, `playgif`, `vdisp`, `temp`, `sysmon`, `use_aes`,
  `use_md5`, `audio_service`, `g_sensor`, `mps_websocket`, `_webrepl`. Missing:
  `framebuf`, `espnow`, `neopixel`, `esp`.
- **Speed**:
  - a Python loop iteration takes about 2.2 µs, a float op about 9 µs, a call about
    8.5 µs, and a viper loop iteration about 63 ns;
  - memcpy runs at 15-18 MB/s;
  - **threads share one core**: 2 threads take 2.5 × as long.

## 12. Firmware and device behaviour

Docs: *Changelog*, and *MPY basics → MPS Auto Start*.

- **Quitting and relaunching an installed app** **[Seen 2026-12-30, fw 0143]**:
  - Holding the pad 1 s shows a **QUIT?** prompt over the app. A tap goes back to the app;
    holding again quits, with a falling-rain animation, to the clock screen.
  - On the clock screen, tapping to the **Python (dev) icon** and holding 1 s starts the
    installed app again, with no Studio. (A Studio debug run isn't there to relaunch.)
  - A power cycle with auto-start on starts it straight away.
- **Versions** **[Official answer, Discord 2026-12-21]**: 01.01.0142 brought the `temp`
  fix and MPS auto-start (SDK 0.1.11). The docs' changelog puts both under **0143**,
  which OTA offered from 2026-12-22. **→ docs**
- **Auto-start** doesn't work from a Studio debug run (section 4).
- **Not in the docs yet** **[Official answers, Discord 2026-12-21/22]** **→ docs**:
  - **Screen-off sleep** (idle off the charger, or the power button): the MicroPython VM,
    its timers and its clock pause. Audio, BLE and motion get suspend requests. Wi-Fi
    stops but keeps its credentials. Movement or the button wakes it, and the app
    resumes. There's no Bluetooth wake.
  - **OTA** doesn't format NVS on purpose. A failed download keeps the old firmware.
  - **Wi-Fi**: the preferred network first, then other saved ones in range. Saved
    networks can be deleted in the device's settings.
  - **Factory reset = unbinding** the mug from the Bubble account. It clears the
    binding, Wi-Fi, the auto-start setting, MPS metadata, **all NVS**, the local time
    settings and SPIFFS, and keeps the firmware. Raw MPS files may stay.

## 13. For the PixelMug team: suggested doc fixes

These are the findings marked **→ docs** above, gathered in one place and written so
they can go straight to the PixelMug team, on Discord or as a pull request to
`pixelmug-docs`. Each item says what the docs say now, what testing found (and when, on
what firmware), and what would help. Unless noted, the testing was on a PixelMug S1 Pro
with `@jeejio-bubble/bot` 0.1.9-0.1.11 and PixelMug Studio 0.1.4.

**Status [Official answer, 2026-12-30]:** the PixelMug team acknowledged the list on
Discord and is reviewing it, item by item, with the firmware, SDK and Studio teams. Their
order: first, add the missing API details, limits, parameter formats and device
behaviour to the docs; then correct docs that don't match the implementation; then
pick out what should be fixed in the firmware, SDK or Studio; and say which behaviours
are officially supported and which are implementation details. They'll update the docs
and changelog as each item is verified.

- Items marked *Answered on Discord* have the team's answer already; the rest are
  **pending**. When the docs or changelog cover one, mark it done here and remove it
  from the sections above (see "Keeping it current" in SKILL.md).
- When they call a behaviour an implementation detail rather than supported, say so
  beside it, so apps don't come to depend on it.
- Items 20-22 were written after the list and its 2026-12-27 follow-up for the Discord
  thread were drafted, so they may not have been posted yet.

1. **The S1 RPC names are aliases, which the docs don't say.**
   
   - *Now:* the S1 RPC page lists `talGetWaterTemperature()` and `talGetDisplayOnOff()`,
     imported from `@jeejio-bubble/bot/devices/pixelmug-s1/ext`.
   - *Found:* the SDK also has a base class, `@jeejio-bubble/bot/devices/pixelmug-s1`,
     whose `rpc` uses the firmware's names, `talGetCupTemperature()` and `talGetSwitch()`.
     The `/ext` names are aliases that send those. `pushMessage()` sends the wire method
     `talMpyPushMessage`, which is the name that shows in device logs and events. A
     developer who registers the base class (as some community apps do) finds no
     `talGetWaterTemperature`, no `pushMessage` and no `talPrintText`.
   - *Also on the class but undocumented:* `talPrintWithRemoteFont`,
     `talSetLocalTimeSyncEnabled`, `talMpyStartREPL`, `talMpyRebootStartREPL`,
     `talMpyGetStudioState`.
   - *Suggest:* a short note on the S1 RPC page naming both classes and the wire names,
     and saying which of the extra methods third-party apps may use.

2. **`mpy_message` and `mpyvm_event` aren't documented.**
   
   - *Now:* the S1 RPC page says the running app "must handle" a `pushMessage`, but no
     device page says how. The MPY module list doesn't include either module.
   - *Found (fw 01.01.0143, 2026-12-23):*
     - `mpy_message.onMessage(callback)` registers a handler, and the callback receives
       the Bot's `pushMessage` text: the firmware calls it with one argument, a str
       (confirmed 2026-12-27). A bound method works as the callback.
     - `mpyvm_event.report(code, value, message)` sends an event the other way. `INFO`
       reaches the Bot and WebApp as `mpyVmEvent`, and `ERROR` as `mpyVmError`. The
       message is cut to 63 bytes (Studio's stand-in mirrors the firmware's
       `char message[64]`). We confirmed this in Studio debug runs. **[Official answer, Discord 2026-12-30]** It is a
       general-purpose channel that works from installed apps too: the Bot receives the
       messages by listening for device notify events. The team points to the open-source
       Home Assistant Dashboard (github.com/pixelmug-applications/ha-dashboard) as an
       example of `report()`.
   - *Suggest:* a device page for each module: the callback's signature and the context
     it runs in, the report codes, the 63-byte limit, and whether reports from an
     installed MPS go through the cloud.

3. **`talPrintText` fails while an MPY app is running.**
   
   - *Now:* not mentioned.
   - *Found (2026-12-09):* the mug answers "Application-defined Error" while a MicroPython
     app is running. Once the app exits (holding the pad 1 s), the same call works.
   - *Suggest:* say so on the S1 RPC page. If it's intended, name the error. If it isn't,
     consider it a bug.

4. **Battery and charging readings need a caveat.**
   
   - *Now:* `talGetBatteryLevel()` "reads battery level". `CurChargingState` carries a
     boolean.
   - *Found (fw 0143, 2026-12-24):*
     - The level comes in steps of 20 (30, 50, 70, 90).
     - On the charger it reads low. A mug that read 70 % just off the base read 30 % the
       moment it went back on, then rose about one step every 30 minutes on the supplied
       USB-C-to-A cable.
     - `CurChargingState` flickers when the mug moves on its base, so apps need to
       debounce it (we wait for 10 s of the same state).
     - It's sent only on a change, so a Bot that restarts doesn't know the current state.
     - The MPY side has no way to read the battery.
   - *Suggest:* document the step size and the on-charger behaviour, say whether there's a
     way to read the charging state on demand, and publish basic battery and charging
     specs. An MPY battery API would also help apps that run without a Bot.
   - *Answered on Discord, 2026-12-30:* 1,100 mAh, full in about 20 minutes with fast
     charging; the readings may not be accurate on Developer Preview hardware, and the
     Settings page's battery display is to be fixed. Still worth publishing the specs.

5. **Auto-start can't work from a Studio debug run.**
   
   - *Now:* the docs describe `talEnableMPSAutoStart()` with `STUDIO_MPS_ID` and
     `STUDIO_MPS_VERSION`.
   - *Found (2026-12-23):* in a debug run these are `local-debug` and `local`, and Studio
     uploads over WebREPL instead of installing. The call returns `true`, but after a
     power cycle the mug opens its home screen, because no installed app matches. A real
     install needs an MPS record and Studio's cloud deployment. We couldn't find how a
     third-party developer gets an MPS record.
   - *Suggest:* a note on the auto-start section that it needs an installed app, and a
     page on how third-party developers install for keeps.
   - *Answered on Discord, 2026-12-30:* `/newMPS` to the official BubbleBot creates an MPS
     id and upload token (`/myMPS` lists them); deploy under it, one id per app.
     Auto-start persists across power cycles (NVS). A docs page would still help.

6. **Loops must sleep, or the app dies.**
   
   - *Now:* the MPY basics page says to include a delay "to avoid continuously polling the
     device or flooding the logs".
   - *Found (2026-12-04, firmware before 0142):* a loop with no `time.sleep_ms()` made the
     mug stop answering Studio's WebREPL check within about 6 seconds. The app was then
     dead until it was reinstalled. A pause of 60 ms or more per frame fixed it.
   - *Found again (fw 0143, 2026-12-26), outside a frame loop:* about 10 s of startup
     computing with a 1 ms pause only every ~0.4 s dropped the connection after about
     11 s. The app vanished to the home screen with no error. Computing in ~20 ms bursts
     with 20 ms pauses fixed it.
   - *Suggest:* state it as a rule, with the reason, so it reads as required rather than
     tidy.

7. **NVS is the place for data that must survive a redeploy.**
   
   - *Now:* the MPY basics page warns that files may be deleted on the next load, and
     suggests saving data to an external service.
   - *Found:* `esp32.NVS` works from MPY and survives redeploys. The official Discord
     answer (2026-12-21) confirms it survives OTA and is cleared only by unbinding.
   - *Suggest:* recommend NVS for settings and small state, with its rules (namespace and
     keys up to 15 characters, `commit()`) and what clears it.

8. **The clock is UTC, with no time zone, and starts unsynced.**
   
   - *Now:* the MPY basics page shows `time.ticks_ms()` but says nothing about wall time.
   - *Found:* `time.localtime()` equals `time.gmtime()`, with the Unix epoch. Right after
     power-on, until the clock syncs over Wi-Fi, the year can be unset. Apps that show
     local time have to find the offset themselves (we use an IP time-zone service).
   - *Suggest:* say how and when the clock is set, what to check before trusting it, and
     whether the mug's time zone setting is available to MPY (the SDK has a
     `talSetLocalTimeSyncEnabled` RPC).

9. **`NUM_COLORS` and the default palette.**
   
   - *Now:* the graphics page says palette indices 0-254 are valid. The runtime page lists
     `NUM_COLORS = 16`.
   - *Found (micropyxel 1.0.0, 2026-12-02):* indices 0-254 all work, with exact 24-bit
     colours (255 raises `ValueError`). The default 16 colours aren't listed anywhere.
   - *Suggest:* explain what `NUM_COLORS` means now, and list the 16 default colours, which
     image quantising also uses.

10. **BDF glyphs with no pixels get zero width.**
    
    - *Now:* the fonts page shows `pyxel.Font` loading BDF.
    - *Found (2026-12-09):* a glyph with no pixels gets zero advance, whatever its
      `DWIDTH`. In fonts whose space is blank, "A B" draws as "AB".
    - *Suggest:* fix it to honour `DWIDTH`, or document it as a known limitation.

11. **The touch area has no position.**
    
    - *Now:* the Touch page describes click, double click and `is_pressed()`, and calls it
      a touch area.
    - *Found (2026-12-08):* it's a single on/off pad. Every press from 57 to 829 ms came out
      as `click`, and there's no position, so swipes and drags aren't possible. A touch of
      1 s or more exits the app.
    - *Suggest:* one sentence saying there's no position or swipe, and that the 1 s long
      press is taken by the firmware. Developers coming from phones expect swipes.

12. **`temp` trip thresholds have three surprises.**
    
    - *Now:* the Water Temperature page describes `add_trip()` and the callbacks.
    - *Found (2026-12-08):*
      - Callbacks fire only from `temp.check()`, which the app's loop must call; `read()`
        alone never fires them.
      - There's no hysteresis, so a reading near the threshold chatters.
      - `set_unit()` doesn't convert thresholds already set.
    - *Suggest:* say all three on the page, and consider a hysteresis option.

13. **The speaker's range, the note names and the default volume.**
    
    - *Now:* the sound and audio pages describe the APIs but not the speaker.
    - *Found:*
      - *Frequency response (fw 0143, 2026-12-26).* Pure tones from 100 Hz to 12.5 kHz,
        all at the same level, recorded with a laptop microphone at 20 cm.
        - It's roughly flat from 1 to 6.3 kHz, and fades steadily below 1 kHz: −15 dB at
          800 Hz, −28 dB at 500 Hz, −40 dB at 315 Hz relative to 1 kHz.
        - Below about 250 Hz nothing was measurable above the room's noise.
        - The top falls about 8 dB at 8-10 kHz and 15 dB at 12.5 kHz.
        - We'd welcome the team's own response curve, measured with a proper microphone.
      - *Note names (2026-12-08).* MicroPyxel's note names follow Pyxel, two octaves above
        standard pitch (`a2` is 440 Hz).
      - *Default gain (2026-12-08).* Each channel's default gain is 0.125, so effects are
        very quiet until it and `output_volume` are raised.
    - *Suggest:* a short "the speaker" section with the response curve and these numbers,
      so sound designers put melodies where the speaker is loud and don't write bass lines
      that disappear.

14. **The changelog's version for the `temp` fix and auto-start.**
    
    - *Now:* the changelog lists both under firmware 01.01.0143.
    - *Found:* the Discord announcement on 2026-12-21 gave 01.01.0142 for both, and OTA
      offered 0143 the next day.
    - *Suggest:* check which release they belong to, and add a 0142 entry if it was a
      separate release.

15. **Sleep, OTA, Wi-Fi and factory reset, from the Discord answers.**
    
    - *Now:* these official answers (2026-12-21/22) exist only on Discord.
    - *Found there:*
      - Screen-off sleep pauses the MicroPython VM, its timers and its clock; Wi-Fi stops
        but keeps its credentials; movement or the button wakes it, and the app resumes.
      - OTA doesn't format NVS on purpose.
      - The mug connects to its preferred network first, then other saved ones in range.
      - Unbinding clears the binding, Wi-Fi, the auto-start setting, MPS metadata, all NVS,
        the time settings and SPIFFS, and keeps the firmware.
    - *Suggest:* a device-behaviour page, so app developers can plan for sleep and resets.

16. **How much the playback queue holds, and the default input gain.**
    
    - *Now:* the playback page describes `open_stream()` and `write()`, and the
      controller page calls `input_gain` a multiplier, but neither gives sizes or defaults.
    - *Found (fw 0143, 2026-12-27):* writing 48 kHz PCM in 20 ms chunks about 160 ms
      ahead, `get_playback_queue_depths()` read (3, 0), and `write(wait=False)` raised the
      queue-full error only while the queue first filled. `stats()` reported
      `input_gain` 25.0 by default.
    - *Suggest:* say how many chunks (or milliseconds) the queue holds, what the depths
      count, and the default and useful range of `input_gain`.

17. **Studio's cleanup before an upload times out on bigger apps.**
    - *Now:* not mentioned. Studio clears the mug with one WebREPL `exec`, and every
      WebREPL operation times out after 15 s.
    - *Found (Studio 0.1.4, fw 0143, 2026-12-27):* with about 100 files on the mug the
      cleanup took about 12 s, and starts often failed there ("WebREPL operation timed
      out") with no retry. Each file also costs about 0.6 s of round trips (mkdir/chdir,
      put, stat) plus about 29 KB/s of data, so 100 files and 1 MB take about 100 s per start.
    - *Suggest:* a longer timeout for the cleanup, or deleting in batches; a retry when a
      start times out; fewer round trips per file; and skipping files that haven't changed.

18. **Long imports and slow flash writes.**
    - *Now:* not mentioned.
    - *Found (fw 0143, 2026-12-27):* importing a 57 KB module took about 4.5 s (1.8 s to
      compile, 2.7 s to run) with no pause possible, and Studio's WebREPL check lost the
      mug every time. The flash writes at about 60 KB/s but reads at about 670 KB/s.
    - *Suggest:* say how long Studio's liveness check waits; mention that big modules
      block that long (and whether precompiled `.mpy` files are supported, which would
      skip the compile); give the flash's write and read speeds.

19. **Mounting a filesystem written in Python works: document it?**
    - *Now:* not mentioned.
    - *Found (fw 0143, 2026-12-27):* `os.mount` takes a Python object with the
      user-filesystem methods, and imports, `chdir`, relative paths and `json.load` all
      work from it. We use it to serve apps from packed files without writing them out.
    - *Suggest:* say whether this is supported for apps to rely on.

20. **`audio_service`: callback lifetimes, and Opus recording.**
    - *Now:* the Audio Service page shows `on()` and both sinks without caveats.
    - *Found (fw 0143, 2026-12-27):*
      - `audio.on("record_frame", obj.method)` with a bound method made on the spot
        crashed later inside `poll()` ("'str' object isn't callable"): the module doesn't
        keep the callback alive, so it was collected. Keeping a reference fixed it.
      - Opus recording with `sink="queue"` gave `read()` nothing; `sink="event"` with a
        `record_frame` callback works, at most one frame per `poll()`.
      - A new `spectrum_analyzer` made at each switch between input and output rebooted
        the mug on the third (reusing one works).
    - *Suggest:* say that callbacks must be kept referenced (or have the module keep
      them), say which sinks Opus recording supports, and how many frames a `poll()`
      delivers.

21. **The firmware's `requests` and chunked replies.**
    - *Now:* the Network page says chunked responses aren't supported.
    - *Found (fw 0143, 2026-12-27):* a chunked reply arrives as an empty body, and only
      once the server's keep-alive (5 s in Node) closes the connection.
    - *Suggest:* add that delay, and recommend `Content-Length` plus
      `Connection: close` for Bot HTTP routes the MPY side calls.

22. **`audio_service`'s microphone gain.**
    - *Now:* `configure(input_gain=…)` is described as a multiplier, "chosen based on
      actual recording results", with no default or scale given.
    - *Found (fw 0143, 2026-12-27):* the default is 25.0 (from `audio.stats()`), which
      recorded speech too quietly for voice messages (as little as 7 % of full scale);
      100 was clear and loud (peaks around 63 %). The official Opus example uses 150.
    - *Suggest:* give the default, what 1.0 means, and a recommended range for speech.

## 14. Bubble App and the Agents store

**[Measured 2026-12-07]**

- The Bubble App's **Agents** tab is the app store. "Agent" is the user-facing name for
  a Studio project.
- A listing shows an icon, the name, the developer, how many people added it, a
  description, **Add** and **Share**, a category and compatible devices (S1 Lite, S1 Pro).
- As of December 2026 only first-party agents are listed. Third-party publishing was
  being set up, with requirements not yet public.
- To prepare, have an icon, a short description, a category and the compatible devices
  ready. Put user-facing settings in a WebApp or Bot commands, not in `config.py`.

## 15. Open questions

Each says what we know so far and what would settle it.

**Answered by the PixelMug team on Discord, 2026-12-30** (details in their sections): how
to install an app for keeps (`/newMPS`, section 4); whether reports from an installed app
reach the Bot (yes, section 2); whether auto-start survives a power cycle (yes, NVS,
section 4); the battery's specs (1,100 mAh, about 20 minutes to full, section 3); the
default palette (Pyxel's 16, section 6); and `onMessage`'s arguments (one `str`,
section 2). Not yet tried here: an installed app, its reports, and auto-start after a
power cycle.

- **Why did a turn on the table sometimes stop the mug?** Twice a full turn dropped the
  mug to its clock screen with the pad untouched and no traceback (see Motion). The Mug
  Launcher now logs each step: "turned N degrees" at half a circle (mugui's
  `Input.log_turns`), "a full turn: home", and the running app's own clean-up, each given
  50 ms to reach Studio. *Settled by:* those lines around the next drop, or the team
  knowing of a firmware reset tied to fast rotation, audio or the charging contact.

