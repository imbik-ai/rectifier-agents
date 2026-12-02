---
name: watchdog:start
description: Start rectifier watchdog for this whole Claude Code session. Each checkout the session works in, each worktree too, gets a `rectifier review --watch`, and each finding comes to you as the review finds it. When the user asks to watch, or to keep reviewing while you edit, use it.
hooks:
  PreToolUse:
    - matcher: "Edit|Write|MultiEdit|NotebookEdit"
      hooks:
        - type: command
          command: "command -v rectifier >/dev/null 2>&1 && RECTIFIER_NO_AUTO_UPDATE=1 rectifier --version 2>/dev/null | awk '{split($2, v, \".\")} END {exit !(v[1] + 0 > 0 || v[2] + 0 >= 11)}' && rectifier watch hook >/dev/null 2>&1 || true"
          async: true
  PostToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: "command -v rectifier >/dev/null 2>&1 && RECTIFIER_NO_AUTO_UPDATE=1 rectifier --version 2>/dev/null | awk '{split($2, v, \".\")} END {exit !(v[1] + 0 > 0 || v[2] + 0 >= 11)}' && rectifier watch hook >/dev/null 2>&1 || true"
          async: true
    - matcher: "*"
      hooks:
        - type: command
          command: "command -v rectifier >/dev/null 2>&1 && RECTIFIER_NO_AUTO_UPDATE=1 rectifier --version 2>/dev/null | awk '{split($2, v, \".\")} END {exit !(v[1] + 0 > 0 || v[2] + 0 >= 11)}' && exec rectifier watch tell || true"
          asyncRewake: true
          timeout: 1800
  Stop:
    - hooks:
        - type: command
          command: "command -v rectifier >/dev/null 2>&1 && RECTIFIER_NO_AUTO_UPDATE=1 rectifier --version 2>/dev/null | awk '{split($2, v, \".\")} END {exit !(v[1] + 0 > 0 || v[2] + 0 >= 11)}' && exec rectifier watch tell || true"
          asyncRewake: true
          timeout: 1800
---

# rectifier watchdog

When the user runs this skill, they agree to send the changes of each checkout this session works in for review. Do
not list the files, and do not ask again.

1. Make sure that the CLI is installed and signed in: `rectifier --version` and `rectifier whoami`. If either fails,
   do what the rectifier skill (`/rectifier:rectifier`), section "Set up", says. Watch mode needs rectifier 0.11.0 or
   later. If `rectifier --version` prints an older version, tell the user to run `uv tool upgrade imbik-rectifier`, or
   `pipx upgrade imbik-rectifier` if they installed it with pipx, and stop here. Until then, the hooks of this skill
   do nothing.
2. Start the watchdog, and start watches for the work already in progress. Until this step runs, the hooks do
   nothing. Run:
   `rectifier watch on --session ${CLAUDE_SESSION_ID} <checkout> ...`
   Name each checkout that this session worked in so far, each worktree too, and the current folder. Each one with
   work in progress gets a watch: uncommitted changes, or commits from the last 3 days whose changes its default
   branch does not have yet. A checkout with no such work gets its watch at its first edit.
3. From now on, the hooks of this skill do the rest. Before an edit in a checkout with no watch, they start one. They
   give you the lines of each watch as they come, also while you wait for the user. Do not start a watch or a Monitor
   yourself. Each group of lines starts with `rectifier watchdog in <checkout>:`. To read the lines and act on them,
   follow the rectifier skill, sections "Read the lines" and "Act on the lines".
4. A line can start with `watch ended:` and say that the watchdog is off for this session. Then tell the user once, and
   do not start a watch yourself. When the task is done, review it once with `rectifier review`.

To stop the watchdog, use `/rectifier:watchdog:stop`. When the session ends, its watches stop too.

A watch review is never sent again. If one fails, the next edit sends a new one.
