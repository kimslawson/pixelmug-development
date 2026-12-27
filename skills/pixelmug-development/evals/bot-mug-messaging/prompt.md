---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

I've got a Bubble bot (Node, @jeejio-bubble/bot 0.1.11) for my PixelMug S1 and an mpy app running on the mug. I want: (1) a /color red command in the bot that tells the running mug app to switch its fill colour, (2) the mug app to report back to the bot which colour it is now showing plus a little status text like 'switched at frame 1234, brightness ok, palette slot 17', and (3) a /temp command that replies with the water temperature. Write the bot handler code and the mpy side.
