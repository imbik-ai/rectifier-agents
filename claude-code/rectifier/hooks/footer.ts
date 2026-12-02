// The status line of `rectifier review --watch`: a Claude Code mod (Claude Code 2.1.287 or later). It shows nothing
// while no watch runs. It shows how far a review is while one runs, and the last review's new findings when the watch
// is idle. A session can have several watches, one per checkout, so it shows all of them in one line.
//
// `rectifier watch status --session <id> -C <root> --json` says which watches run: one in each checkout of the
// session's record, which /rectifier:watch keeps (`rectifier watch on`), and the one in the session's own checkout.
// It reads each watch's lock, so a watch that was killed and left its status file behind is not shown. The mod runs it
// once when the session starts, and every 2 s while a watch runs. When none runs, it runs it again only once a file it
// looks at changes: the session's record, or the status file of the session's checkout. So a session with no watch
// starts one process in all.
//
// It only reads. It never sends, retries or requeues a review.
import type { Register } from 'claude-code'

const EVERY_MS = 2000
const RETRY_MS = 300_000 // after a CLI that is not installed, too old, or wrong three times in a row
const MISSES = 3
const CELLS = 8

type Last = { job?: string; new?: number; failed?: boolean } | null
type Watch = { checkout: string; state?: string; job?: string; progress?: number | null; last?: Last }
type Said = { record: string; here: string | null; watches: Watch[] }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    if (!e.isInteractive) return started // `claude -p` and the SDK draw no status line
    const env = { RECTIFIER_NO_AUTO_UPDATE: '1' } // a status line must not upgrade the CLI unseen
    let said: Said | null = null
    let seen = '' // what the files looked like when the CLI last said that no watch runs
    let busy = false
    let quietUntil = 0 // no run before then
    let misses = 0 // failed runs in a row

    const look = async () => {
      // The transcript's id: the hooks' session_id and CLAUDE_CODE_SESSION_ID, which `rectifier watch on` records
      // under. Read each time: /clear starts a new one.
      const session = await $.session.id()
      const root = await $.session.root()
      const record = said ? await $.fs.stat(said.record).catch(() => null) : null
      const here = said?.here ? await $.fs.stat(`${said.here}/.rectifier/watch-status.json`).catch(() => null) : null
      const now = [session, root, record?.mtimeMs ?? '', here?.mtimeMs ?? ''].join('|')
      if (said && said.watches.length === 0 && now === seen) return
      if (Date.now() < quietUntil) return

      const ran = await $.process
        .run(['rectifier', 'watch', 'status', '--session', session, '-C', root, '--json'], { env, timeoutMs: 10_000 })
        .catch(() => null)
      // Exit code 0 when a watch runs, 1 when none does, 2 from a CLI too old to know the command. A CLI that never
      // answered, is that old, or failed three times in a row is asked again in 5 minutes, with no line. One failure
      // after an answer, such as a CLI that updates itself right then, keeps the line and is asked again next look.
      const answer = ran && (ran.exitCode === 0 || ran.exitCode === 1) ? parsed(ran.stdout) : null
      if (!answer) {
        misses += 1
        if (!said || ran?.exitCode === 2 || misses >= MISSES) {
          said = null
          misses = 0
          quietUntil = Date.now() + RETRY_MS
          $.ui.status(undefined)
        }
        return
      }
      said = answer
      misses = 0
      seen = now
      $.ui.status(line(said.watches))
    }

    $.clock.every(EVERY_MS, () => {
      if (busy) return
      busy = true
      look()
        .catch(() => $.ui.status(undefined))
        .finally(() => {
          busy = false
        })
    })
    return started
  })
}

/** The CLI's answer, or null when it is not one. */
function parsed(stdout: string): Said | null {
  try {
    const said = JSON.parse(stdout) as Said
    return said && typeof said.record === 'string' && Array.isArray(said.watches) ? said : null
  } catch {
    return null
  }
}

/** The status line for the session's watches, or undefined to show none. */
function line(watches: Watch[]): string | undefined {
  if (watches.length === 0) return undefined
  const [only] = watches
  if (watches.length === 1 && only) {
    const now = doing(only, true)
    return `rectifier: ${now ? `${now} in` : 'watching'} ${name(only.checkout)}${now ? '' : found(only.last)}`
  }
  // Reviews in flight first, then each idle watch's last review, as the line for one watch shows it.
  const parts = [
    ...watches.filter(w => doing(w, false)).map(w => `${doing(w, false)} in ${name(w.checkout)}`),
    ...watches
      .filter(w => !doing(w, false) && w.last?.job)
      .map(w => `${w.last?.failed ? 'review failed' : plural(w.last?.new ?? 0, 'new finding')} in ${name(w.checkout)}`),
  ]
  return [`rectifier: ${watches.length} watching`, ...parts].join(', ')
}

/** What a watch does now, when it does more than wait for a change. */
function doing(w: Watch, bar: boolean): string {
  const progress = typeof w.progress === 'number' ? Math.max(0, Math.min(100, Math.round(w.progress))) : null
  if (w.state === 'running' && progress !== null) {
    const full = Math.round((progress / 100) * CELLS)
    return `review ${progress}%${bar ? ` ${'▰'.repeat(full)}${'▱'.repeat(CELLS - full)}` : ''}`
  }
  if (w.state === 'running') return 'review running'
  if (w.state === 'pending') return 'review queued'
  if (w.state === 'sending') return 'sending a review'
  if (w.state === 'waiting') return 'review waits'
  return ''
}

/** The last review's result, after an idle watch's name. */
function found(last: Last | undefined): string {
  if (!last?.job) return ''
  if (last.failed) return ', last review failed'
  return `, last review: ${plural(last.new ?? 0, 'new finding')}`
}

function name(checkout: string): string {
  return checkout.split(/[\\/]/).filter(Boolean).pop() ?? checkout
}

function plural(n: number, what: string): string {
  return `${n} ${what}${n === 1 ? '' : 's'}`
}
