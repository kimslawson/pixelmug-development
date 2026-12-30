# Installing your app on the PixelMug for keeps

An **unofficial on-ramp** to a persistent install, for developers without a cloud server.
Tried on a PixelMug S1 Pro (Developer Preview, firmware 01.01.0143) with PixelMug Studio
0.1.4, December 2026.

## Why

When you run your app from PixelMug Studio (Start agent, with "Run device code
automatically on start"), Studio uploads it over the network into the mug's developer
mode. That's a **debug run**, not an install. The mug forgets it as soon as it's quit or
power-cycled, and only Studio can put it back.

An **installed** app is different:

- it starts by itself after a power cycle (with auto-start on);
- after you quit it, it's still on the mug: on the clock screen, tap to the Python (dev)
  icon and hold the pad for a second, and your app starts again;
- your Bot can keep running in Studio, as before, and talk to it.

Studio's own way to install is a cloud deployment, which runs your Bot on a server of
your own. This guide installs just the device side, from your computer, with a small
script ([`tools/mps-install.mjs`](tools/mps-install.mjs)). It does exactly what Studio does
for the device side: the package it builds is byte-for-byte the one Studio builds.

## What you need

- A PixelMug bound to your Bot in a Bubble chat, and the app as a Studio project
  (`mpy/__main__.py`, `mpy/mps.json`, and `package.json` with `@jeejio-bubble/bot`
  installed: run `npm install` in the project once).
- [Node.js](https://nodejs.org/) 18 or newer.
- Your **Bot token** (from Studio's My Bubble page, or wherever you created the Bot).
- An **MPS id and upload token** (step 1).
- `mps-install.mjs`: download it from this repository's `tools/` folder.

The tokens are secrets: keep them out of your project files and out of git.

## 1. Get an MPS id

In the Bubble App, open a chat with the official **BubbleBot** and send:

```
/newMPS
```

It creates an **MPS id** (a number) and an **upload token**. Write both down. `/myMPS`
lists the ids you have.

Use **one MPS id per app**: installing another app under the same id replaces the first.

## 2. Check `mpy/mps.json`

```json
{
  "name": "my-app",
  "version": "1.0.0",
  "description": "What it does",
  "dependencies": [{ "name": "micropyxel", "version": ">=1.0.0" }]
}
```

`name` is lowercase letters, digits, `.`, `_` and `-`. `version` is `major.minor.patch`.
**Raise the version every time you install a new build** (1.0.0, then 1.0.1, …): the mug
installs a version it doesn't already have. (The script fills in a missing `date` field,
as Studio does.)

## 3. Stop your Bot

Two programs answering as the same Bot take each other's replies, so while you install,
nothing else may run as your Bot. In Studio, press **Stop agent** (or stop your Bot
however you run it).

## 4. Upload and install

In a terminal, in the folder where you put `mps-install.mjs` (macOS and Linux shown;
on Windows PowerShell, set each variable first with `$env:NAME = "value"`):

```bash
MPS_UPLOAD_TOKEN='your upload token' BOT_TOKEN='your Bot token' node mps-install.mjs /path/to/your-project --mps-id 1234567890
```

It packs `mpy/` into `my-app-1.0.0.mps`, uploads it under your MPS id, and then waits:

```
Send any message to your Bot in the chat where your PixelMug is bound …
```

Send your Bot anything ("install") in that chat. The Bot replies "Installing …", and the
terminal shows the mug's progress:

```
talMpyExecOneScript: 261 (accepted)
talEnableMPSAutoStart: true
mug: mpyVmEvent "INSTALL_START"
mug: mpyVmEvent "INSTALL_SUCCESS"
mug: mpyVmEvent "MPS_IS_RUNNING"
Done.
```

**On the mug:** it shows **LOADING** while it downloads and installs, then a big green
**checkmark** when it's done, and your app starts. It takes about half a minute for an
800 KB app.

`--no-autostart` installs without turning auto-start on. `--pack-only` just writes the
`.mps` file so you can look inside (it's an ordinary zip); `--upload-only` and
`--install-only` do one half.

## 5. Run your Bot again, without auto-run

Start your Bot as before, but in Studio first open **Select application** and **turn off
"Run device code automatically on start"**. Otherwise Studio puts the mug back in
developer mode with its debug upload, replacing your installed app until the next power
cycle.

If your Bot calls `talEnableMPSAutoStart` itself, give it your real MPS id: in a debug run,
Studio's `STUDIO_MPS_ID` is `local-debug`, which isn't installed anywhere. (Add your id as
one of the project's Runtime environment variables and read that instead.)

## Updating

Raise `version` in `mpy/mps.json`, then steps 3 to 5 again. The mug replaces the
installed version.

## Good to know

- **Quitting:** hold the pad for a second and the mug asks **QUIT?**. Tap to go back to the
  app, or hold again to quit (with a falling-rain animation). It goes to the clock screen.
- **Starting it again:** on the clock screen, tap to the Python (dev) icon and hold the pad
  for a second.
- **Power cycles:** with auto-start on, your app comes right back. The setting is kept in
  the mug's NVS.
- **No log:** Studio only shows a mug's output during its own debug runs. To debug, run the
  app from Studio again (auto-run on) and install again when it's fixed.
- **Reports still work:** `mpyvm_event.report()` from an installed app reaches your Bot
  (the PixelMug team confirms it), so a Bot can still hear from it.
- **Why a script, not Studio:** in a debug run, Studio redirects every
  `talMpyExecOneScript` (the "install and run this MPS" call) to its own network upload,
  whatever MPS id you give, so a Bot running inside Studio can't install anything. The
  script makes that call from outside Studio.

## Where this comes from

The steps come from Studio 0.1.4's source (how it packs and uploads an MPS, and the
device calls its Bot template makes) and from the PixelMug team's answers on the
official Discord (December 2026): `/newMPS`, one MPS id per app, reports from installed
apps, and auto-start across power cycles. It's unofficial: if Studio gains a way to
install without a server, use that instead.
