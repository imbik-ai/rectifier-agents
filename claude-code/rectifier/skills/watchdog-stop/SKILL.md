---
name: watchdog:stop
description: Stop rectifier watchdog for this Claude Code session, and stop each watch that this session started. When the user asks to stop watching, use it.
---

# Stop rectifier watchdog

1. Watch mode needs rectifier 0.11.0 or later. If `rectifier --version` prints an older version, no watch of this
   session runs: tell the user so, and stop here.
2. Run `rectifier watch off --session ${CLAUDE_SESSION_ID}`. It stops each watch that this session started. A watch
   that the user or another session started goes on. The hooks of `/rectifier:watchdog:start` then start no more watches and
   give you no more lines.
3. If a Monitor in this session follows a watch that you started yourself, stop the Monitor with TaskStop.
4. Tell the user in one line what stopped. A review in flight goes on at the service. To read its findings, run
   `rectifier status <job> --wait`.

To stop the watch in one checkout only, run `rectifier watch stop -C <checkout>`. That checkout then gets no new
watch until `/rectifier:watchdog:start` runs again.
