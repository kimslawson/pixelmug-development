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

| Class | Import | Temperature, display state | `pushMessage`, `talPrintText` |
|---|---|---|---|
| base | `@jeejio-bubble/bot/devices/pixelmug-s1` | `talGetCupTemperature`, `talGetSwitch` (the firmware's own names) | absent |
| ext | `@jeejio-bubble/bot/devices/pixelmug-s1/ext` | `talGetWaterTemperature`, `talGetDisplayOnOff` (aliases that send the names above) | present |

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

- **[Measured 2026-12-23, fw 01.01.0143]** `mpy_message.onMessage(callback)` registers the
  handler, and **the callback gets the Bot's `pushMessage` text**. Taking the last
  argument, and decoding it if it's bytes, works. The log showed `'{"run":"flags"}'`
  arriving. Undocumented upstream. **→ docs**
- **Not pinned down yet:** how many arguments the firmware passes, and of what type. The
  Mug Launcher logs this once per run ("Launcher: onMessage got N argument(s): …"), so
  its next run on the mug will settle it. Until then, accept any number of arguments.
- Keep the callback tiny: queue the message and act on it in your loop, between frames.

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
    range. No battery specs are published. The MPY side can't read the battery. **→ docs**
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
  - Auto-start needs a real install: an MPS record in the Creator account plus Studio's
    cloud deployment, which injects the real id. How a third-party developer gets an MPS
    record wasn't public as of 2026-12-23. Ask PixelMug support on Discord. **→ docs**
- **The 1-second UI poll gets rate-limited.** **[Measured 2026-12-24, Studio v0.1.4]**
  - A watcher in `ui/App.vue` re-fires on every state poll and calls
    `/api/deploy/servers` and the cloud nodes about once a second on any page.
  - Jeejio answers **HTTP 429**, and the Deploy page shows "Unable to refresh cloud
    servers".
  - The Bot runs in the Studio server, not in the tab, but closing the tab stops it.
    Report this on Discord.
- **A swallowed error.** **[Measured 2026-12-13]** "Could not load device slots. Check
  the bot token and network" hides the cloud's real error (`src/creator.mjs`,
  `botSlots`). One case was code 10207, "bot token invalid or not usable", which was
  cloud-side.
- Studio reads the Bot token only when the agent starts, so restart after changing it.
  Because the agent must restart, the user also has to send the test-chat command again
  (see the official skill). Batch Bot changes, and tell the user before a restart.

## 5. The MPY runtime

Docs: *On-Device MicroPython → MPY basics*, and *Network* (HTTP/1.0 with no chunked
responses, so pick services that send `Content-Length`).

- **Every loop iteration must sleep.** **[Measured 2026-12-04, pre-142]**
  - A spin loop with no `time.sleep_ms` made the mug stop answering Studio's WebREPL
    check within about 6 s, and the app was dead until it was reinstalled.
  - A pause of ≥ 60 ms per frame fixed it (85 s of spinning ran clean). `pyxel.run`
    paces itself.
  - The docs give only polling and log noise as the reasons for a delay. **→ docs**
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
- **The default 16 colours aren't documented**, and nobody has measured them. mugsim
  assumes Pyxel's 16. Set your colours with `pyxel.set_palette([...], start)` at startup.
  **→ docs**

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
- Accel is the simplest tilt input: upright ≈ (0, 0, 1), ax ≈ −sin(tilt left),
  ay ≈ −sin(tilt toward the user).
- Events:
  - NO_MOTION, ANY_MOTION and FLAT are levels, reported every ~25 ms.
  - TAP fired for some knocks. TILT, ORIENTATION and SIG_MOTION fired rarely.
  - STEP_DETECTOR fires falsely when the mug is handled.

## 9. Water temperature

Docs: *Water Temperature* (`temp`).

- **[Measured 2026-12-08, pre-142]** `temp.read()` always returned 125.0.
  - The fix came in 01.01.0142 (Discord, 2026-12-21). The docs' changelog lists it under
    0143. **→ docs**
  - On older firmware, treat 125.0 as "no reading". After the fix another developer
    read 42 °C from warm tap water.
- **[Measured 2026-12-08]** Trip callbacks fire **only from `temp.check()`**, which your
  loop must call. Each crossing fires once and re-arms on recovery. There's no
  hysteresis, so expect chatter near the threshold. `set_unit()` doesn't convert
  thresholds already set. **→ docs**
- The chip's own temperature is `esp32.mcu_temperature()`, about 34-35 °C.

## 10. Sound and the speaker

Docs: *Audio Service*, *MicroPyxel → sound / audio*, *Prompt Sound Player*.
**[Measured 2026-12-08, pre-142]**

- **The speaker plays nothing below about 800 Hz.** Its energy lands at 1.2-7.5 kHz. Use
  high notes and noise. **→ docs**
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

Everything marked **→ docs** above, in one place, to pass back to the PixelMug team
(Discord, or a pull request to `pixelmug-docs`):

1. **S1 RPC**: say that `talGetWaterTemperature` and `talGetDisplayOnOff` are `/ext`
   aliases of `talGetCupTemperature` and `talGetSwitch`, that `pushMessage` is
   `talMpyPushMessage`, and which other class methods are public.
2. **MPY**: document `mpy_message.onMessage` (the callback gets the pushed text; say how
   many arguments, and of what type) and
   `mpyvm_event.report` (codes, the 63-byte limit, `mpyVmEvent`/`mpyVmError`).
3. `talPrintText` fails while an MPY app runs.
4. **Battery**: steps of 20, low readings on the charger, `CurChargingState`
   flicker, and no reading from MPY.
5. Auto-start from a debug run (`local-debug`) can't work, and how third parties get an
   MPS record.
6. Loops must sleep, or the mug stops answering WebREPL; the docs give only polling and log noise as reasons.
7. NVS as the place for settings that survive redeploys.
8. The clock is UTC with no time zone, unsynced at first.
9. `NUM_COLORS = 16` against 0-254, and the default palette's colours.
10. BDF glyphs with no pixels get zero width.
11. Touch has no position (no swipes).
12. `temp` trips need `check()`, have no hysteresis, and `set_unit()` doesn't convert
    thresholds.
13. The speaker's low cutoff (~800 Hz), the note-name octave, and the default gains.
14. The changelog's version for the `temp` fix and auto-start (0142 or 0143).
15. Sleep, OTA, Wi-Fi and factory-reset behaviour, from the Discord answers.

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

None of these had been answered as of 2026-12-26:

- How third-party developers get an MPS record and install for keeps.
- Whether `mpyVmEvent` from an **installed** MPS comes through Bubble's cloud. Debug
  runs relay reports through Studio, so an installed app is still untested.
- Whether auto-start (for example the launcher's `/autostart on`) survives a power cycle.
  That needs an installed app, not a `local-debug` run.
- How many arguments `mpy_message.onMessage` passes, and of what type (section 2).
- Battery specs, and charge rates on other cables.
- The default palette's colours.
