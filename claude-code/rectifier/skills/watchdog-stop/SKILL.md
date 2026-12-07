---
name: watchdog:stop
description: Stop rectifier watchdog for this Claude Code session, and stop each watch that this session started. When the user asks to stop watching, use it.
---

# Stop rectifier watchdog

1. Watch mode needs rectifier 0.11.0 or later. If `rectifier --version` prints an older version, no watch of this
   session runs: tell the user so, and stop here. Rectifier 0.11.0 to 0.11.5 names the commands below
   `rectifier watch` in place of `rectifier watchdog`: with one of those versions, run them under that name.
2. Run `rectifier watchdog off --session ${CLAUDE_SESSION_ID}`, with no folders. It stops each watch that this session
   started. A watch that the user or another session started goes on. The watchdog's hooks then start no more watches
   and give you and your sub-agents no more lines. `watchdog off` takes no folders: with a folder, it exits with code 2
   and stops nothing.
3. If a Monitor in this session follows a watch that you started yourself, stop the Monitor with TaskStop.
4. Tell the user in one line what stopped. A review in flight goes on at the service. To read its findings, run
   `rectifier status <job> --wait`.

To stop the watch in some checkouts only, and keep the watchdog on for the others, run
`rectifier watchdog stop --session ${CLAUDE_SESSION_ID} <checkout> ...`. Those checkouts then get no new watch until
`/rectifier:watchdog:start` runs again, also one that runs no watch now. A rectifier of 0.11.2 or older refuses
`--session` with `stop` and stops nothing: then run `rectifier watch stop -C <checkout>` for each checkout.
