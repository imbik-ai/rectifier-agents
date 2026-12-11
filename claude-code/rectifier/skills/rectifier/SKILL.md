---
name: rectifier
description: Review code changes with rectifier, imbik's code review agent, through the `rectifier` CLI. Use it for a review of a branch, of commits or of uncommitted changes before a pull request. Also use it for the state or the findings of a rectifier review, to keep reviewing while the user edits, and to go through the findings of the account's Deep Scans.
---

# rectifier

`rectifier` sends changes in a git checkout to rectifier's review service and prints the review as markdown. The
review runs on the service. Nothing needs pushing, and no pull request is needed.

## Set up

1. Make sure that the CLI is installed: `rectifier --version`. If it is missing, install it with
   `uv tool install imbik-rectifier`, or `pipx install imbik-rectifier`. It needs Python 3.10 or later, and git.
2. Make sure that the CLI is signed in: `rectifier whoami`. If it is not, run `rectifier login`. It opens the
   user's browser on rectifier's sign-in page and waits up to 10 minutes. Tell the user to check that the code and
   the host name on the page match the terminal, then to approve. With no browser on this machine, run
   `rectifier login --no-browser`, and give the user the link it prints.
3. The CLI upgrades itself, at most once a day, when the service has a newer version. After a command, it prints
   two lines on stderr, `updating rectifier 0.6.9 to 0.7.2...` and then `updated rectifier 0.6.9 to 0.7.2`, and
   updates this file. That command ran on the old version, and the next one runs on the new one. If a command says
   that the CLI is too old, run it again after the `updated` line. If the CLI says only that a newer version is out,
   or that it stays at its version, or a command still says that the CLI is too old, upgrade it with
   `uv tool upgrade imbik-rectifier`, or `pipx upgrade imbik-rectifier`, and then run `rectifier skill install` again
   to update this file.

The CLI needs the network, and `rectifier login` writes its token under the user's home folder. If your commands run
in a sandbox that blocks the network, such as the default sandbox of Codex or Cursor, ask the user to approve running
`rectifier` outside the sandbox.

Never ask the user to paste a token into the chat. If `RECTIFIER_CLI_TOKEN` is set, the CLI uses it, and
`rectifier login` is not needed.

The token is kept in one folder for the machine's user: `$XDG_CONFIG_HOME/rectifier`, or `~/.config/rectifier`
when `XDG_CONFIG_HOME` is not set, and `%LOCALAPPDATA%\rectifier` on Windows. If the user has two Claude Code
configurations, for example one for work and one for personal projects, each can sign in to its own account: set
`RECTIFIER_CONFIG_DIR` to an absolute path of its own in that configuration's `settings.json` `env`, then run
`rectifier login` in a new session of it. The setting needs CLI 0.9.0 or later. An older CLI ignores it and keeps one token for every configuration, so run
`rectifier --version` first. A configuration without the
setting uses the shared folder. If
`RECTIFIER_CLI_TOKEN` is set, it still wins over the token in the folder.

## When to review

You know how the user works, so you decide when to review and which findings to act on.

- Run `rectifier review` at the checkpoints that the user already has: their self-review step, before a commit, and
  before a pull request. For work not committed yet, add `--uncommitted --base` and the remote's default branch, such
  as `origin/main`. Do not add a new loop.
- Use the watch only for a long, open-ended session, or when the user asks for it.
- A finding can be on code that is temporary on purpose, for example debug code that a debugging skill allows. Do not
  fix it in the middle of the task: answer it `already-known`, with a note that says why it is temporary. Before the
  commit, remove the code if it is still there. Code that is already in a commit is not temporary: fix it.
- Fix a finding only if it can happen in normal use and it matters: wrong output, lost data or a security hole.
  Fix a security hole or data loss even if it happens only rarely. Answer a real finding below that bar
  `not-worth-fixing`, with the reason in the note.
- Do not dismiss a finding on your own code on your own word. Give the evidence in the note.
- Watch for a review loop that does not end. If two rounds in a row find new problems in code that your own fixes
  added, stop fixing edges. Replace that code with the simplest version that fails safe, even if it does less, tell
  the user what you cut, and answer each finding the cut leaves with `rectifier verdict`, with a note that names the
  cut. The watch's thrash note (below) is the same signal. The one exception, for both: never cut a fix for a
  security hole or data loss. Escalate that finding to the user, and label it after the user decides.

## Review a change

| Command | Reviews |
| --- | --- |
| `rectifier review` | The branch since it left the default branch |
| `rectifier review --last 3` | The last 3 commits, as one change |
| `rectifier review abc123..def456` | A range, as one change |
| `rectifier review --uncommitted` | Staged, unstaged and untracked changes, against HEAD |
| `rectifier review --uncommitted --base origin/main` | The uncommitted changes and the commits since `origin/main` |

- Use a full review unless the user asks for a light one. `--full` asks for a full review, and `--light` for a light
  one. A line on stderr says which kind runs, such as `starting full review`.
- A review takes several minutes. Run it in the background, or run it with `--no-wait`. `--no-wait` prints the
  review's job and exits. Then `rectifier status <job> --wait` waits for the end and prints the review.
- `rectifier review` reads the whole branch every time. After you commit fixes, review only the new commits with
  `--last N`.
- If the output says that no new review ran, these commits were reviewed in the last hour, and the output shows
  that review. Do not add `--force` unless the user asks.
- `--uncommitted` sends nothing the first time. It lists the files that it sends, prints the same command with
  `--confirm <code>`, and exits with code 3. Show the list to the user. If the user agrees and the list holds no
  secrets, run the command with the code.
- If the command with the code lists the files again and exits with code 3, the files changed, its text
  on how long Rectifier keeps the files changed, for example after a CLI upgrade, or `RECTIFIER_URL` names another
  service. Show the new list to the user. If the user
  agrees and the list holds no secrets, run the new command with the new code.
- If the list holds files that must not be sent, or files that are not part of the change, leave them out with
  `--path`, a git pathspec: `--path src/` sends only that folder, and `--path ':!scratch/'` leaves one out. Give it
  again for more. Run the command again, and show the user the new list.
- Do not use `--post` unless the user asks. It posts the review on the branch's open pull request.
- `-C <dir>` reviews the checkout in `<dir>`. `--json` prints JSON instead of markdown.

### Exit codes

| Exit code | Meaning |
| --- | --- |
| 0 | Nothing blocks |
| 1 | A finding blocks |
| 2 | The review did not run or did not complete. The error is on stderr. |
| 3 | The command waits for the user to agree to the files it sends (`--confirm`) |
| 4 | `rectifier status` without `--wait`: the review has not ended yet. `rectifier watchdog stop`: the watch still runs after 15 s |
| 5 | `--watch` ended because the service will not take it: the token was refused, this rectifier is too old, or `--watch` is not open for the account. Do not start it again. |
| 130 | The command was stopped with Ctrl-C, or `rectifier watchdog stop` stopped the watch (after a `watch ended:` line: do not start it again). A review it was waiting for continues. |

### Act on the findings

The review prints each finding with its severity, its file and line, and a "Message to fix with an agent". It also
saves the review under `.rectifier/reviews/` in the checkout, which git ignores.

- Check each finding against the current code before you change anything.
- If the finding is real, follow its message to fix it.
- If the finding is wrong or not worth fixing, change nothing, and tell the user why.
- Each finding has an id under its title, and the report's last line names the review's id (`review.id` and
  `findings[].id` in the JSON saved under `.rectifier/reviews/`). Answer each finding you checked with `rectifier
  verdict`, as for `rectifier report` below, with a note that gives the evidence. This works after `rectifier status`
  no longer has the result, and only with the token of the user who asked for the review: another user's token gets
  "no review". `rectifier report <review id>` prints the findings again.

## Look up reviews

- `rectifier status <job>` says where a review is: waiting, running and how far, or ended. After the end, the command
  prints the review. Rectifier keeps a result for an hour after the review ends; after that, `rectifier report <review
  id>` reads its findings, by the review id the report names.
- `rectifier reviews` lists the account's reviews, with the newest first. `--repo org/name`, `--pr N` and
  `--status` narrow the list. `--json` prints JSON.
- `rectifier report --pr N` prints the findings that Rectifier posted on pull request N of this repository, laid out
  as a `rectifier review` report but without the impact or the message for an agent. It reads the newest review of the
  pull request that completed. Use it when the user asks you to fix Rectifier's findings on a pull or merge request.
  `--repo org/name` names another repository, and `--json` prints JSON. Exit code 1 means a finding blocks.
  Reading a review's findings is asked again a few times after a 429, 502, 503, 504 or dropped connection; when reading
  many reviews, read them one at a time rather than in parallel.
- After you push to a pull request or comment `@rectifier review` on it, run
  `rectifier report --pr <n> --wait --timeout 360` to wait for that review and print its findings. Run it from the
  checkout at the commit you pushed: it waits for the review of that HEAD (of any commit when HEAD is detached, the
  checkout is of another repository, or it is on Azure DevOps). Exit codes: 0 nothing blocks, 1 a finding blocks,
  2 read the message on stderr, which says what to do (the review failed or was cancelled, Rectifier kept no record of
  its findings, or no review of HEAD started), 4 the time limit passed while the review had not ended, or before a new
  review did, or the service did not answer for 2 minutes: run the same command again. A CLI older than 0.7.0
  refuses `--wait`: upgrade it with `uv tool upgrade imbik-rectifier` (step 3 of Set up).
- The report also lists the Code Health findings that the review's Code Health comment posted. Each has a kind,
  such as wrong doc or leftover, and a level, worth fixing or optional, in place of a severity. A Code Health finding
  never blocks. In the JSON, `kind` is `code_health` for these and `bug` for the others.
- Handle every finding of `rectifier report`, Code Health findings included, in one of three ways, once you have
  checked it against the code:
  - Fix it, when it is real and the fix is yours to make.
  - Answer it with `rectifier verdict`, with a note that gives the evidence: the code, a test result or the
    documented behavior that shows what it is. Do this too when the user tells you what it is.
  - Escalate it to the user, when it needs their decision: a design or product choice, or a disagreement you cannot
    settle with evidence. Say what the finding is, what you found, and what the choice is. Do not label it to make it
    go away; label it after the user decides.
- To answer a finding, run `rectifier verdict <review> <finding> <label> [--note "..."]`. `<review>` is
  the review's id, which the report's last line names (`review.id` in the JSON), and `<finding>` the finding's id
  (`id` in the JSON). A later answer on the same finding replaces the earlier one. A finding of a review whose
  findings Rectifier no longer keeps cannot be answered: exit code 2.
- To answer several findings of one review, write the answers to a file and send them in one request:
  `rectifier verdict <review> --from answers.json`. The file is a JSON list, or one JSON object a line, of
  objects with the keys `finding` (the finding's id), `label`, `note`, `severity` and `reason` (a bug finding's) and
  `level` (a Code Health finding's); all but `finding` and `label` are optional. `--from -` reads stdin. At most 100, each
  finding once. The service keeps all of them or none: if it refuses one, it names it (`verdicts[<place>]` and its
  id), so fix that answer and send the file again. If the CLI says it cannot tell
  whether the answers were kept (it lost contact with the service), send the same file again: that is safe.
  A service older than this option gets them one at a time instead: the CLI says so, stops at the first it refuses,
  and the answers before it stay kept.
  Prefer this to many single calls.
  If the CLI refuses `--from`, it sent nothing: upgrade it (step 3 of Set up), or answer one at a time.
- A bug finding answered `not-real`, `out-of-scope`, `already-known` or `not-worth-fixing` is held back on later
  reviews of the same pull
  or merge request, as a resolved thread is, until a later answer on it says `real`. A thread a member resolved still
  holds it after that, until it is unresolved. A Critical finding is never held. An answer on a
  `rectifier review` that was not posted holds nothing back: only findings a review posted are held.
  The next review reads the label and the note under the finding, so a note with evidence is what keeps a finding
  from coming back reworded.
- For a bug finding, the label is `real`, `not-real`, `out-of-scope`, `already-known` or `not-worth-fixing`.
  `out-of-scope` is a real defect in code or of a kind the user does not want reviewed; `not-worth-fixing` is a real
  defect that is not worth the change; the other labels mean what they mean for `scan-verdict` below.
- With `real`, `out-of-scope`, `already-known` and `not-worth-fixing`, always give the severity you judge right, also when the
  finding's own severity is right: `--severity Critical|High|Medium|Low`. Do not add it to `not-real`.
  A lower severity than later reviews of the change would give the finding is the one they show it at when they
  raise it again, so `real --severity Low` stops a High finding from blocking. It never raises a finding, never lowers
  one a review rated Critical, and a newer verdict with no severity gives the rating back. It follows the finding by
  file and title, not line, so a later finding with the same title in the same file takes it too.
- With `not-real` on a bug finding, always say why with `--reason`: `misread` (the finding misreads the code),
  `unreachable` (the path it names cannot happen), `intended` (the behavior is by design), `handled` (the failure
  is handled in another place), `speculative` (a risk with no concrete path to a failure) or `other` (the note says
  why). Only `not-real` takes a reason, and a Code Health finding takes none.
- For a Code Health finding, the label is `real`, `not-real`, `already-known` or `not-worth-fixing`.
  `not-worth-fixing` is true, but not worth the change. If the level is wrong, add the right one:
  `--level worth_fixing|optional`, with `real` or `already-known` only.
- If the CLI refuses `--severity`, `--reason`, `--level` or `not-worth-fixing`, it sent nothing: upgrade it (step 3
  of Set up), then run the same `rectifier verdict` again. If it says that the service did not keep the severity,
  reason or level, the label is kept; run the verdict again later to add it.

## Go through Deep Scan findings

A Deep Scan reads a whole repository, not a change. Use these commands when the user asks you to go through or fix
the findings of the account's Deep Scans.

- `rectifier scans` lists the account's finished Deep Scans, with the newest first: the repository, when the scan
  finished, its findings by severity, the commit it read, and the scan's id. `--json` prints JSON.
- `rectifier scan-report <id>` prints the findings of one scan: severity, title, file and lines, what it is, why it is
  a defect, and a link to the code.
- `rectifier scan-report --all --json` prints the findings of the newest finished scan of each repository, as
  `{"scans": [{"scan", "report"}], "skipped"}`. Each `report` has the commit the scan read (`sha`) and its
  `findings`. A non-empty `scanned` (the paths read of a large repository), `left_out` (files not read as generated,
  vendored, built or docs) or a `marks_read` of false means the scan did not read the whole repository.
- The scan read the code at its commit. Before you change anything, check each finding against the current code.
- Once you have checked a finding, or the user tells you what it is, record it with
  `rectifier scan-verdict <scan> <finding> real|not-real|wont-fix|already-known [--note "..."]`. `<finding>` is the
  finding's id, which `scan-report` prints (`id` in the JSON). `wont-fix` is a real defect the user will not fix (of
  low value to them, in test or dead code, or of a kind they do not care about); `already-known` is a real defect they
  already knew of. A later answer on the same finding replaces the earlier one. A finding of a report that expired
  or was deleted cannot be answered: exit code 2. A CLI older than 0.6.9 refuses `wont-fix`; upgrade it (step 3 of
  Set up), or send `out-of-scope`, which the service stores as `wont-fix`.
- To answer several findings of one scan in one request, run `rectifier scan-verdict <scan> --from answers.json`,
  with a file as for `rectifier verdict --from` but of `{"finding", "label", "note"}` only. The service keeps all of
  them or none, except an older service, which gets them one at a time as above.
- Rectifier deletes a scan's report after 30 days unless the account's plan keeps reports. An expired or deleted
  report cannot be read: `rectifier scan-report <id>` exits 2. `--all` does not read a report that had expired when
  it listed the scans: it reads the newest older scan of that repository whose report is kept, if there is one.
  `skipped` holds only a report that expired or was deleted after the list was read. A 429, 502, 503, 504 or
  dropped connection is asked again a few times first; any other failure, or one that lasts, stops `--all` with exit
  code 2 and no output.

## Review while you edit: `rectifier review --watch`

`--watch` reviews your branch and your uncommitted changes again each time you stop editing for 3 s, with up to 4
reviews at once (from rectifier 0.11.6; before that 10 s and one review, and 30 s with rectifier 0.10.0 or older). It
prints each finding as one line on stdout, so you can act on it while you work. Use it for a long, open-ended session,
or when the user asks for it (see "When to review"). For one review of a finished change, use `rectifier review`
without `--watch`. A watch always runs the fast watch reviewer: do not give it `--full` or `--light`, which it refuses.

### Start the watch

1. Run the watch once in a shell, in the checkout:
   `rectifier review --watch -C <checkout> --base origin/main`
   It lists the files it will send, prints a code, and exits with code 3.
2. Read the list. Make sure that it holds only your own changes, with no secrets and no files that must not leave your
   machine. Look for untracked links and caches, such as a `.venv` linked into the checkout. Add them to
   `.git/info/exclude`, then run step 1 again. Show the list to the user, and wait for the user to agree. With no
   answer, or a no, do not start the watch.
3. When the user agrees, start the watch with the code:
   `rectifier review --watch -C <checkout> --base origin/main --confirm <CODE>`
   The code stays valid for this checkout and base while its text on how long Rectifier keeps the files and the
   service it sends to stay the same. If the watch stops, run the same command again, unless it printed a line that
   starts with `watch ended:` (exit code 5, see below, or 130 after `rectifier watchdog stop`). It remembers what it printed and does not print it again.
   If one of them changed, for example after a CLI upgrade, the command lists the files again and exits with code 3.
   Then go back to step 2, and show the new list to the user.
4. Make sure that a `watching <checkout> against <base>` line comes within a few seconds. If it does not come, the
   output does not reach you. See "Claude Code" below.

Start the watch before the first edit, in the checkout where the edits happen.

`--watch` is open only to some accounts. If the watch says that `--watch` is not open for this account, it stops with exit
code 5, after a line that starts with `watch ended:`. It stops the same way when the token is refused or this
rectifier is too old. Do not start it again: it would stop again. Do what its `watch ended:` line says: run `rectifier review` when the task is done, run `rectifier login`, or upgrade
rectifier.

Use one watch for each checkout, and one branch for each checkout. A second watch in the same checkout exits with code
2. Do not switch branches in a watched checkout. Stop the watch when you finish the task or leave the checkout.

`rectifier watchdog status -C <checkout>` says whether a watch runs there, and where it is. `rectifier watchdog status --line` prints the same as one line, as the plugin's band shows it, for an agent's status line command: add `--session <id>` for every watch of a session and its tally, or `--stdin` to read the session and folder from the agent's status line input. It prints nothing while no watch runs.
`rectifier watchdog stop -C <checkout>` stops it from any shell. The watch then prints a line that starts with
`watch ended:`, so an agent that follows it does not start it again. Rectifier 0.11.5 or older names
`rectifier watchdog` `rectifier watch`: with such a version, use that name. Later versions take both names.

### Read the lines

Each line starts with a word that tells you what it is. `<job>` is the watch review's job. It is not the review's
id that `rectifier verdict <review> <finding>` takes, and `<n>` is not the finding's id.

- `finding <job>/<n> <severity> <file>:<line> <title> (details: ...) -- answer: rectifier verdict <review> <finding>
  <label>`: a final finding of the review, and the command that answers it, with the review's id and the finding's id.
  A watch prints and counts no finding rated Low, unless it blocks. A `(given to sub-agent ...)`
  note can follow it: the command ends before that note. You can also type
  `rectifier verdict <job>/<n> <label>`, but only when the job ran once; otherwise use the command on the line.
- `review <job> done: N new findings, ...`: the review ended. `read since <sha>` means that it read only what changed
  since an earlier review. `read the whole branch` means that it read all of the branch.
- `note: round 3 of new edge cases at <file>:<lines>. ...`: 3 reviews in a row each found a new finding near the
  same lines. Stop patching that spot. Replace the rule or the claim there with the simplest version that fails
  safe, or drop it, except a fix for a security hole or data loss (see "When to review"). The note is not a finding: it takes no verdict. It shows once for each spot in a session.
  `--no-thrash-note` turns it off.
- `again <job>/<n> = <job0>/<m> <file>:<line> <title> (...)`: a repeat. Reviews that run at once cannot see
  each other's findings, so two of them can find one problem and say it in other words. This finding is at the spot of
  the finding `<job0>/<m>` that an earlier review printed, and the service checked that the two are the same problem.
  It is not a new finding, it is not in the count of open findings, and it needs no answer: when you answer
  `<job0>/<m>`, `rectifier verdict` sends the same answer for it. Do nothing with it, unless its title names a
  different problem. Then treat it as a new finding, and answer it with `rectifier verdict <job>/<n> <label>`. A line
  that ends with `its answer was not sent here` names the command to send it.
- `watch idle: ...`: the watch stopped by itself, after the minutes `--idle-exit` gave with no change and no review in
  flight, or because a different version of the CLI was installed and it could not restart. It is not a
  `watch ended:` line: start the watch again when you edit the checkout again.
- `rectifier watchdog restarting (CLI upgraded)`: a different version of the CLI was installed, and the watch runs
  again on it by itself. Do nothing.
- `review not sent: ...` or `review <job> failed: ...`: no result came for this checkpoint. Your next change sends a
  new review.
- `not sent: N untracked file(s) ..., left out of every review: ...`: these untracked files are too large, binary,
  unreadable or named like data, such as `.csv` or `.sqlite`. Reviews go out without them. If they are the only change
  on the branch, no review goes out. A data file also named like a secret, such as `.env.csv`, is not left out: it
  stops the review with the `looks like a secret` line.
- `not sent: <file> looks like a secret; ...`: no review goes out while the changes add that file. The watch goes by
  the file's name alone, so the file can be a real secret or one the project means to commit, such as a test fixture.
  Ask the user before you change anything, and never delete the file.
  - If the project means to commit the file, the watch cannot review this branch while the branch adds it. Tell the
    user so, and do not hide a file the project tracks.
  - Otherwise, add its name to the checkout's exclude file, whose path `git rev-parse --git-path info/exclude` prints
    (in a plain checkout, `.git/info/exclude`). If the file is staged, also unstage it with `git rm --cached <file>`.
  - If a commit on the branch adds it, add its name to the exclude file first. Then take it out of those commits with
    `git rm --cached <file>` as you amend each one, so that the copy on disk stays, untracked. If the branch was
    pushed, the file is still in the remote's history: tell the user to replace the secret.
  The next review then goes.

A line can carry `(read <sha>, N commits behind HEAD)`, before its answer command. This means that the review read
older code than your checkout holds now. If the code at a finding's own lines changed after the review read it, the
watch drops the finding and prints no line for it. A newer review reads the changed lines and finds it again if it is
still there.

A line can also carry `(possibly stale: <file:line> changed since <sha>)`. This means that code the finding names
changed after the review read it. Read the code again before you act on it. If the finding is stale, answer it with
`rectifier verdict` and do not tell the user about it.

### Act on the lines

- Before you fix a finding, check it against your current code. Your code can have changed since the review read it.
- Answer every final finding with `rectifier verdict`, as you do a pull request's, when you fix it or decide not to:
  copy the command after `-- answer:` on its line, put a label in place of `<label>`, and add `--note "..."`. It works
  from any folder on the machine that ran the watch, with the same `RECTIFIER_CONFIG_DIR` as the watch. An answer that
  the CLI refuses does not mean that watch findings cannot be answered: read the message. Without the command at the
  end of the line (an older CLI), answer by the review's id, in the last line of the report that `(details: ...)`
  names, and the finding's id, under its title. A finding that you do not answer stays open in `rectifier watchdog status
  --session`.
- Each review reads one checkpoint. A finding can be true for an older checkpoint and gone in your current code. Answer
  such a finding `real` with `--stale`, and a note that says where the code changed. The count leaves it out, and
  `--stale` is not sent to the service. In a `--from` file, add `"stale": true` to the answer.
- A review takes some minutes. Keep working while it runs. A new change starts a new review while fewer than 4 run,
  and none is stopped. With `--no-slots`, a new change replaces the running review, but not more than 2 in a row.

### Claude Code

With the rectifier plugin, `/rectifier:watchdog:start` starts rectifier watchdog for the whole session: its hooks start a watch in
each checkout the session works in, and give you the lines. Then do not start a watch or a Monitor yourself. Its hooks
work for sub-agents too: a sub-agent gets the lines of the checkouts it edits, so it does not start a watch either.
`/rectifier:watchdog:stop` stops it. To stop the watches of some checkouts only, and keep the watchdog on, run
`rectifier watchdog stop --session ${CLAUDE_SESSION_ID} <checkout> ...`, not `rectifier watchdog off`. A rectifier of 0.11.2 or
older refuses it and stops nothing: then run `rectifier watch stop -C <checkout>` for each checkout.

Without the plugin, follow the watch with the Monitor tool, not with a Bash command in the background. Monitor gives you each line as an
event when it prints.

- Command: `rectifier review --watch -C <checkout> --base origin/main --confirm <CODE> 2>&1`
- `timeout_ms`: 600000 (10 min). A headless run (`claude -p`) allows no more. An interactive session allows up to 1800000.
- When the Monitor ends at its timeout, start it again with the same command. Do this every time, for as long as the
  task goes on, unless the watch printed a line that starts with `watch ended:`. The watch goes on where it stopped.
  If the command lists the files and exits with code 3 instead, go back to step 2 of "Start the watch".
- To filter the lines, use `/usr/bin/grep --line-buffered`, for example
  `| /usr/bin/grep --line-buffered -v "^review .*: sent"`. Do not use a bare `grep`. In the Claude Code shell, `grep`
  can be a wrapper that holds each line back until the next line comes. Then a line can reach you minutes late, or
  only when the watch stops.
- Stop the watch with TaskStop on the Monitor.

### Codex, Cursor and other agents

If your agent cannot get lines as events, start the watch in the background and send its output to a file outside the
checkout:

`rectifier review --watch -C <checkout> --base origin/main --confirm <CODE> > "${TMPDIR:-/tmp}/rectifier-watch.log" 2>&1 &`

Read the new lines of that file after each edit and before you say that a task is done, for example with `tail -n 40`.
Make sure that the file has a `watching` line. If the process ends, start it again with the same command, unless it
printed a line that starts with `watch ended:`. If the file then ends with a list of files and a `--confirm` command, go
back to step 2 of "Start the watch". Stop the watch with `rectifier watchdog stop -C <checkout>` when you finish.
