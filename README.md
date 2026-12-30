# pixelmug-development

A Claude skill for building apps for the **PixelMug S1** (Pro / Lite), the mug with a
32 × 16 LED screen. It's a community layer on the official PixelMug platform. It knows
what the official docs don't say yet:

- **Measured behaviour**: the touch pad has no position (so no swipes), tilt axes and
  signs, the 63-byte limit on reports to the Bot, the speaker's response (faint below
  1 kHz), streaming PCM and mixing samples in viper, recording Opus, palette precision
  and LED dim levels, flash speeds, battery readings on the charger, hardware internals.
  Each fact carries the date and firmware it was measured on.
- **SDK names that differ from the docs** (`talGetCupTemperature`, `talGetSwitch`,
  `talMpyPushMessage`), and the undocumented `mpy_message` / `mpyvm_event` messaging
  between a Bot and a running mug app.
- **Gotchas**: loops (and long imports) that don't pause lose the mug, files vanish on
  redeploy (use NVS), `audio_service` drops callbacks you don't keep, chunked HTTP
  replies arrive empty, Studio debug runs are never installs (so auto-start can't work
  from one), and more.
- **Studio beyond its docs**: driving it from a script (its local API and run log, to
  redeploy and watch a mug without the window), Bot HTTP routes the mug can reach, and
  why uploads of many files time out.
- **Community tools**: [mugsim](https://github.com/kimslawson/mugsim) (desktop simulator, with sound),
  [mugreel](https://github.com/kimslawson/mugreel) (demo GIFs and movies),
  [mugui](https://github.com/kimslawson/mugui) (input, settings, dialogs, and the mug fonts
  with mugtext, Mug Sans among them), the icon editor and the Mug Launcher, plus the app
  patterns they share.

## What you can ask it

Ask in your own words; the skill comes in when the work is about the mug. For example:

- *"Install my app on the mug for keeps, so it survives a power cycle."* It walks through
  the unofficial on-ramp ([INSTALLING.md](INSTALLING.md)): an MPS id from `/newMPS`, then
  `tools/mps-install.mjs` to upload and install it without a cloud server. No AI needed
  for that part: the guide is written for people.

- *"Make a mug app where tilting rolls a marble around a maze."* It writes the
  MicroPython with mugui's input, sized for 32 × 16, and tries it in mugsim before the mug.
- *"My app works for a few seconds and then the mug goes back to its home screen."* It
  knows the usual causes (a loop with no pause, a long import, a dropped callback) and
  how to tell them apart in Studio's log.
- *"Can the mug do swipes? Can it play two sounds at once? How loud is it below 500 Hz?"*
  It answers from measurements, and says when something hasn't been measured yet,
  suggesting a small probe app to find out.
- *"Add a settings menu that remembers the brightness."* mugui's menus, kept in NVS so
  they survive a redeploy.
- *"Let me answer a question on the mug from my phone,"* or *"send voice messages
  between two mugs."* The Bot side, the messages between Bot and mug, and the limits
  on each.
- *"Make a demo GIF of my app."* A short mugreel script films it, with no mug needed.
- *"Put all my apps on the mug at once."* The Mug Launcher, which packs them into one
  install that switches apps from the chat.
- *"I'm away from the mug: test this anyway."* mugsim and mugreel scripts, and (with
  your OK) redeploying through a running Studio.
- *"What should we tell the PixelMug team?"* The doc fixes it has collected, written up
  to send.

It's meant to sit beside the official **`pixelmug-studio`** skill, not replace it:

| For | Use |
|---|---|
| Creating a Studio project (templates, layout, runtime variables, validation) | the official [`pixelmug-studio`](https://github.com/bubble-pixelmug/pixelmug-dev-resources/tree/master/skills/pixelmug-studio) skill |
| API reference | the [PixelMug docs](https://bubble-pixelmug.github.io/pixelmug-docs/en/) |
| Writing device-side MicroPython well, and the community tools | **this skill** |

Findings that belong in the official docs are marked **→ docs** in the skill, and listed
together for the PixelMug team (`references/official-and-measured.md`, §13).

This is an unofficial community project. It isn't made or supported by the PixelMug team.

## Install

**Claude Code**, as a plugin:

```
/plugin marketplace add kimslawson/pixelmug-development
/plugin install pixelmug-development@pixelmug-development
```

**Claude Code**, as a plain skill: copy `skills/pixelmug-development/` into
`~/.claude/skills/` (for you) or `.claude/skills/` (for one project).

**Claude apps**: zip the `skills/pixelmug-development` folder and upload it where you
manage your skills.

The skill triggers on PixelMug work by itself: mug MicroPython, `micropyxel`,
`g_sensor`, `pushMessage`, "can the mug do swipes", and so on.

## What's inside

```
INSTALLING.md                             installing an app for keeps, without a server (for people)
tools/mps-install.mjs                     the script that guide uses: pack, upload, install
skills/pixelmug-development/
├── SKILL.md                              what to use when, the gotchas that bite first, how to work
├── references/
│   ├── official-and-measured.md          half 1: what testing found beside the official docs
│   └── community-tools.md                half 2: the community tools and app patterns
└── evals/                                test prompts and checks (claude plugin eval)
```

The two halves are kept apart because they change for different reasons. Half 1 changes
with new firmware, SDK and docs releases. Half 2 changes with the tools. `SKILL.md` says
how each is kept current.

## Contributing

Corrections and new measurements are welcome, as issues or pull requests. Give a
measurement its date and firmware version. Keep personal details out of examples:
real coordinates, LAN addresses, tokens, device or Bot ids.

This repository is a mirror. The skill is developed together with the tools it
describes, and copied here by a script, so a pull request is carried over by hand rather
than merged here directly.

## License

[MIT](LICENSE).
