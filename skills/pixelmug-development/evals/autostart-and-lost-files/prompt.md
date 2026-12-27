---
tags: [skill-creator]
max_turns: 20
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

My PixelMug app runs fine from PixelMug Studio. I added a /autostart command to the bot that calls talEnableMPSAutoStart with process.env.STUDIO_MPS_ID and STUDIO_MPS_VERSION and it returns true, but when I power-cycle the mug it just goes to the home screen. Separately, the app saves a high score to highscore.txt and it's gone every time I change the code and restart the agent. Firmware says 01.01.0143. What's going on and how do I fix both?
