---
name: watchdog:autostart
description: Turn rectifier watchdog on in every new Claude Code session on this machine, or, with `off`, stop doing so. When the user asks to always watch, to start the watchdog in each session, or to stop that, use it.
argument-hint: "[off]"
---

# rectifier watchdog autostart

When the user runs this skill with no argument, they agree to send, from every new session on this machine, the changes
of each checkout that session works in for review. Do not list the files, and do not ask again.

1. Make sure that the CLI is installed and signed in: `rectifier --version` and `rectifier whoami`. If either fails,
   do what the rectifier skill (`/rectifier:rectifier`), section "Set up", says. Autostart needs rectifier 0.12.4 or
   later. If `rectifier --version` prints an older version, tell the user to run `uv tool upgrade imbik-rectifier`, or
   `pipx upgrade imbik-rectifier` if they installed it with pipx, and stop here.
2. If the argument is `off`, run `rectifier watchdog autostart off`. Otherwise, run `rectifier watchdog autostart on`.
   With any other argument, tell the user that the skill takes `off` or nothing, and stop here.
3. Tell the user in one or two lines what the command printed. Then:
   - After `on`: from the next session on, each new session starts with its watchdog on, and each checkout gets its
     watch at its first edit. The band above the prompt says "ready to review" until then. Autostart does not change
     this session: to turn the watchdog on here too, run `/rectifier:watchdog:start`. `/rectifier:watchdog:stop` stops
     it in one session only, and autostart stays on.
   - After `off`: new sessions start with the watchdog off. This session, and any other session that is on now, stays
     on until `/rectifier:watchdog:stop` or its end.

Autostart is kept in the rectifier configuration folder (`RECTIFIER_CONFIG_DIR`, or `~/.config/rectifier`). If the user
has two Claude Code configurations, each with its own `RECTIFIER_CONFIG_DIR`, each one has its own autostart.
