---
name: watchdog:start
description: Start rectifier watchdog for this whole Claude Code session. Each checkout the session works in, each worktree too, gets a `rectifier review --watch`, and each finding comes to you as the review finds it. When the user asks to watch, or to keep reviewing while you edit, use it.
---

# rectifier watchdog

When the user runs this skill, they agree to send the changes of each checkout this session works in for review. Do
not list the files, and do not ask again.

1. Make sure that the CLI is installed and signed in: `rectifier --version` and `rectifier whoami`. If either fails,
   do what the rectifier skill (`/rectifier:rectifier`), section "Set up", says. The watchdog needs rectifier 0.11.6 or
   later. If `rectifier --version` prints an older version, tell the user to run `uv tool upgrade imbik-rectifier`, or
   `pipx upgrade imbik-rectifier` if they installed it with pipx, and stop here. Until then, the watchdog's hooks do
   nothing.
2. Start the watchdog, and start watches for the work already in progress. Until this step runs, the hooks do
   nothing. Run:
   `rectifier watchdog on --session ${CLAUDE_SESSION_ID} <checkout> ...`
   Name each checkout that this session worked in so far, each worktree too, and the current folder. Each one with
   work in progress gets a watch: uncommitted changes, or commits from the last 3 days whose changes its default
   branch does not have yet. A checkout with no such work gets its watch at its first edit.
3. From now on, the rectifier plugin's hooks do the rest, for you and for each sub-agent you start. Before an edit in a
   checkout with no watch, they start one. They give you the lines of each watch as they come, also while you wait
   for the user. Do not start a watch or a Monitor yourself. Each group of lines starts with
   `rectifier watchdog in <checkout>:`. To read the lines and act on them, follow the rectifier skill, sections
   "Read the lines" and "Act on the lines". Fix a finding only if it can happen in normal use and it matters: wrong
   output, lost data or a security hole. Fix a security hole or data loss even if it happens only rarely. Answer a
   real finding below that bar `not-worth-fixing`, with the reason in the note.
4. Sub-agents get their own findings. A sub-agent gets the lines of each checkout it edits with a file edit tool or a
   shell command, after each of its tool calls. Before it ends, it waits a while for a review of its last edit and gets the lines it has not seen yet. Do
   not tell a sub-agent to start a watch. You still get every line. A line that ends with
   `(given to sub-agent <id>)` already reached a sub-agent that still runs: do not pass it on to that sub-agent. Act
   on a line yourself, or pass it on, when it has no such mark, when the sub-agent has ended, or when it names a
   file that you edited. Check the sub-agent's report for what it did with each finding it got.
5. A line can start with `watch ended:` and say that the watchdog is off for this session. Then tell the user once, and
   do not start a watch yourself. When the task is done, review it once with `rectifier review`.

To stop the watchdog, use `/rectifier:watchdog:stop`. When the session ends, its watches stop too. If you resume the
session, the watchdog comes back on, unless it was stopped with `/rectifier:watchdog:stop`.

A watch review is never sent again. If one fails, the next edit sends a new one.
