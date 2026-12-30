---
name: pixelmug-development
description: Community layer on the official PixelMug platform, for writing device-side MicroPython for the PixelMug S1 (Pro / Lite) 32×16 LED mug well. It holds what the official docs lack (hardware limits and behaviour measured on a real mug, SDK names that differ from the docs such as talGetCupTemperature and talMpyPushMessage, the undocumented mpy_message and mpyvm_event messaging, gotchas in loops, touch, tilt, colour, fonts, sound, NVS, battery and Studio debug runs) plus the community tools (mugui, mug fonts and mugtext, mugsim, mugreel, icon editor, Mug Launcher) and their app patterns. Use it whenever someone writes, debugs or reviews code that runs on a PixelMug or talks to a running mug app (micropyxel, mpy_button, g_sensor, temp, audio_service, esp32.NVS, pushMessage), or asks things like why their mug app freezes, whether the mug can do swipes, or how to test without the mug. To create a new Studio project, use the official pixelmug-studio skill first, then this one for the code inside.
---

# PixelMug development: the community layer

The PixelMug S1 is a mug with a 32 × 16 RGB LED screen, one touch pad, a motion sensor,
a water-temperature sensor and a speaker, on an ESP32-S3 running MicroPython. Apps are
a Bubble **Bot** (Node.js) plus optional on-mug MicroPython (**MPY**) and a **WebApp**.

This skill is a community layer on the official base. It doesn't repeat that base.

| For | Use |
|---|---|
| Creating a Studio project: template, `bot/` + `mpy/` + `webapp/` layout, `mps.json`, runtime variables, Home Assistant, validation, debug-run steps | the official **`pixelmug-studio`** skill (`bubble-pixelmug/pixelmug-dev-resources`, `skills/pixelmug-studio/`) |
| API reference: Bot SDK, device RPC, MicroPyxel, `mpy_button`, `g_sensor`, `temp`, audio, network, BLE | the official docs: https://bubble-pixelmug.github.io/pixelmug-docs/en/. Fetch the page you need |
| Complete working examples | `pixelmug-dev-resources/examples/` |
| **What the docs don't say**: measured behaviour, SDK name differences, undocumented modules, gotchas | **this skill, half 1** |
| **Community libraries and tools**, and app patterns | **this skill, half 2** |

When the task is "make me a new PixelMug app", let `pixelmug-studio` make the project.
Use this skill for writing the device code well, and for checking it against the hardware.

## The two references: read the one you need

| File | What's in it | Read it when |
|---|---|---|
| `references/official-and-measured.md` | **Half 1: what testing found, beside the official docs.** SDK names against the docs, Bot↔MPY messaging, Bot-side behaviour (battery, charging, `talPrintText`), Studio consequences and bugs, then runtime, display, touch, motion, temperature, sound, hardware and firmware findings. Every fact is tagged *[Measured date, firmware]*, *[SDK source]* or *[Official answer]*. Findings marked **→ docs** belong in the platform docs; §13 lists them for the PixelMug team | Any question about what the mug really does, or why something fails |
| `references/community-tools.md` | **Half 2: the community layer.** mugsim, mugreel, mugui (Input, Settings, the dialog style rules, DatePicker, Remote), the fonts and mugtext, the icon editor, the Mug Launcher, shared app patterns (NVS settings, IP time zone and location, sound), example apps | Writing an app's UI, input, text, settings or demo; testing without a mug; running several apps in one install |

Both have tables of contents, so read only the section you need. When you pass on a
finding, keep its tag, so the reader knows how sure it is. The community tools are
unofficial: say so when recommending them to someone who might take them for part of
the SDK.

## The gotchas that bite first

Check device code against these before anything else. The details and sources are in
half 1.

1. **Every loop iteration must sleep.** A loop with no `time.sleep_ms` stops the mug
   answering Studio within about 6 s, and the app is dead until reinstalled. Pace each
   frame by about 40-60 ms, or use `pyxel.run`. Long setup work counts too: compute in
   ~20 ms bursts with a sleep after each, and keep big tables as data files (importing
   57 KB of Python took 4.5 s with no pause).
2. **The touch pad is one on/off pad.** There are no swipes, drags or positions.
   **Holding it 1 s exits the app.** Use tap, double tap, triple tap (counted in your
   own code) and short presses, then motion: tilt, shake, knocks.
3. **Tilt**: pitch is left/right (+ = rim tipped left), roll is toward/away (− = toward
   the user). It's clean to about 60°. Yaw tracks turning the mug on the table.
4. **SDK names**: the docs' `talGetWaterTemperature` and `talGetDisplayOnOff` exist only
   on the `/ext` class. The wire names are `talGetCupTemperature` and `talGetSwitch`.
   `pushMessage` is the wire method `talMpyPushMessage`.
5. **Bot → app**: `mpy_message.onMessage(callback)`, and **the callback gets the text**
   (one str argument). Queue it and handle it between frames.
6. **App → Bot**: `mpyvm_event.report(mpyvm_event.INFO, 0, text)` arrives as
   `mpyVmEvent`. It's **cut to 63 bytes**, so send compact JSON and let the Bot write the
   sentences.
7. **Files are wiped on redeploy. NVS isn't.** Keep settings in `esp32.NVS` (names ≤ 15
   characters) or `mugui.Settings`. Unbinding the mug (a factory reset) clears NVS too.
8. **The clock is UTC with no time zone**, and it may be unsynced (year < 2024) just
   after power-on.
9. **Colour**: indices 0-254 with exact RGB, despite `NUM_COLORS = 16`. Dim values glow
   brighter than their numbers (2-4 per channel is "barely there"). The default palette
   is Pyxel's 16 (confirmed by the team); set your own for anything else.
10. **Sound**: the speaker is loudest from about 1 to 6 kHz and fades steadily below
    1 kHz (−15 dB at 800 Hz, −28 dB at 500 Hz, nothing measurable at 250 Hz). Pyxel note
    names are two octaves above standard (`a2` = 440 Hz). It's quiet by default, so raise
    the gains. Only one PCM stream plays at a time, so mix several voices yourself.
    Keep a reference to every `audio_service` callback (it doesn't), and record Opus
    with `sink="event"`, not the queue.
11. **Bot side**: `talPrintText` fails while an MPY app runs. The battery level comes in
    steps of 20 and reads low on the charger, at least on Developer Preview hardware
    (the team says those readings may be inaccurate; the battery is 1,100 mAh, about 20
    minutes to full). `CurChargingState` flickers, so debounce it for about 10 s.
12. **Studio debug runs are never installs** (MPS id `local-debug`), so auto-start set
    from one points at nothing. To install for keeps, get an MPS id with `/newMPS` from
    the official BubbleBot, one id per app. Without a cloud server, install the device
    side with the unofficial on-ramp: [`INSTALLING.md`](../../INSTALLING.md) and
    `tools/mps-install.mjs` (a Studio debug run can't install: Studio redirects the call).
    Auto-start then survives power cycles, and after a quit the app starts again from the
    mug's Python (dev) icon.

## How to work on a PixelMug task

1. **Start from the official base.** For a new app, the `pixelmug-studio` skill makes
   the project. For any API, fetch the docs page, and prefer adapting a complete example.
2. **Check the call against half 1** for the module you're using: name differences,
   measured limits, gotchas. If something is unknown (half 1's "Open questions"), say
   so, and suggest a small probe app to measure it rather than guessing.
3. **Design for 32 × 16.** Count the pixels. The built-in font is 4 px a character (8
   characters × 2 lines), and Mug Sans fits more. Use one accent colour, and mugui's
   dialog look for menus.
4. **Try it in mugsim first** (`python3 sim.py <project>`). Then run it on the mug.
   mugsim can't show speed (the mug is about 200 × slower), memory, or MicroPython
   quirks.
5. **When the user is away from the mug**, test with mugreel scripts (inputs, `find()`,
   the app's reports) and mugsim's HTTP calls. A running Studio can redeploy from a
   script, and its run log can be followed (half 1, "Driving Studio from a script"), but
   ask first, since a redeploy replaces what the mug is running. Leave what needs hands
   and ears (sound, how a gesture feels) for when they're back.
6. **Make a demo** with mugreel once it works.
7. **Keep personal data out**: no real coordinates (use the Greenwich placeholder),
   tokens, LAN addresses or device ids in code, logs, GIFs or docs.
8. **Report what the docs should say.** When you find something new that the docs get
   wrong or leave out, add it to half 1 with its tag and **→ docs**, so it can go back to
   the PixelMug team.

## Keeping it current

Both halves change as the platform and the tools do. Update the half that changed, and
keep the two apart.

- **Half 1 (`official-and-measured.md`)**: only what the official base lacks.
  - When a new firmware, SDK, Studio or docs version comes out: re-read the changelog and
    the SDK's `devices/*.d.ts`. Delete what the docs or the official skill now cover,
    and tick it off in §13. Fix the entries that changed.
  - Add a measurement only with its date and firmware. Re-test old ones on new firmware
    when it matters.
  - When an official source confirms or contradicts a measurement, say so beside it.
  - Move answered items out of "Open questions".
- **Half 2 (`community-tools.md`)**: update it in the same change as the tool's README,
  from the README and code. (Maintainers: this skill, mugsim and mugreel are developed
  in the working repo and mirrored to their public repos with `shared/spinoffs.py`.
  Edit the originals, never the mirrors.)
- **This file**: change the gotcha list only when a gotcha in a half changes, and keep
  it short. It's the part every reader sees.
- Before publishing a change, check it for personal data: names, home location, LAN
  addresses, tokens, link secrets, email addresses, and device or Bot ids.
