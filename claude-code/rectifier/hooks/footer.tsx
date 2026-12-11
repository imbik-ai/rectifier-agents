// rectifier watchdog's band above the prompt: a Claude Code mod (Claude Code 2.1.287 or later). It shows nothing while
// no watch runs. It shows how far a review is while one runs, and when the watch is idle, how many of its findings are
// still open (no `rectifier verdict` answer yet), or all clear. A session can have several watches, one per checkout, so it shows all of them in one row,
// in color: names dim, the bar in an orange-to-gold blend with a shimmer, and the theme's own green for all clear,
// yellow for issues and red for a failure.
//
// `rectifier watchdog status --session <id> -C <root> --json` says which watches run: one in each checkout of the
// session's record, which /rectifier:watchdog:start keeps (`rectifier watchdog on`), and the one in the session's own
// checkout. It reads each watch's lock, so a watch that was killed and left its status file behind is not shown. The
// mod runs it once when the session starts, and every 2 s while a watch runs. When none runs, it runs it again only
// once a file it looks at changes: the session's record, or the status file of the session's checkout. So a session
// with no watch starts one process in all. The answer goes into the session's state (`band`), which the band reads.
//
// A running review's progress is a bar that fills from the left, a whole cell at a time, and a percentage beside it
// (1% at least, so a review that has started never reads 0%). While a review runs, its filled cells rise and fall like an audio meter, a small step every 250 ms,
// drawn from the last answer: the CLI is still asked only every 2 s.
//
// A watch with reviews in several slots (`slots` in the CLI's answer) draws them as braille bars racing on one line, in
// the same cells: one review fills each cell's 4 dot rows, two take 2 rows each, three or four take 1 row each. Each
// fills in half-cell steps and springs on its own; the percentage beside them is the furthest running review's.
//
// The words play on the name: a clean review is all clear, an idle watch on patrol.
//
// An idle watch's count is its `open` from the CLI: the findings its reviews found in this session that no
// `rectifier verdict` answered yet, so it falls as they are answered. Where the CLI gives none (a finding the watch
// printed is not read yet, no finding there is counted by checkout, or the CLI is older), the last review's new
// findings stand in, as "N issues". Open findings and a failure stay on the row; with none open it shows all clear for
// `CLEAN_FOR_S` after the later of the last review's end and the last answer, then leaves the row.
//
// The row ends with the session's tally, dim: "· 3 open findings, 12 caught this session", or "· 12 caught this
// session" when every finding the watches caught has a `rectifier verdict` answer. A finding answered not-real is not
// counted. Nothing while they caught none.
//
// The row stays on one line: wider than the band, it drops the tally, and then is cut with "…".
//
// It only reads. It never sends, retries or requeues a review.
import { atom, read, update } from 'claude-code'
import type { Register, Timer } from 'claude-code'

import type { Band, Slot, Tally, Watch } from '../types'

const EVERY_MS = 2000
const RETRY_MS = 300_000 // after a CLI that is not installed, too old, or wrong three times in a row
const MISSES = 3
const CELLS = 10 // the bar's width with one watch
const SHARED_CELLS = 8 // each bar's width when several watches share the row
const TRACK = '▁▂' // the cells not yet reached: very low and dim, rippling a little (Alex, 2026-12-01)
const LEVELS = '▄▅▆▇█' // the filled cells' heights, from low to full
const CLEAN_FOR_S = 120 // how long a clean review's "all clear" stays on the row
// The filled cells blend from the accent orange to the gold of the name, and a bright shimmer sweeps through them.
const FROM = [0xd9, 0x77, 0x57]
const TO = [0xe5, 0xb9, 0x35]
const SHINE = '#FFE7A3'
const SWEEP = 10 // frames from one shimmer to the next, about 2.5 s
// The fill springs toward each new percentage, which comes only every 2 s, with a little overshoot.
const STIFF = 0.14
const DAMP = 0.6
const FRAME_MS = 250 // how often a running review's bar is drawn again, from the last answer

type Said = { record: string; here: string | null; watches: Watch[]; tally?: Tally; asked?: number }
/** One stretch of the row, in one of the theme's colors, or dim. */
type Part = { text: string; color?: string; dim?: boolean }

const GOLD = '#E5B935' // "rectifier watchdog": no theme key is gold

const band = atom({ plugin: 'rectifier', key: 'band' } as const, null as Band)

export const register: Register = on => {
  let timers: Timer[] = [] // the last session start's, so a second start (such as /clear) replaces them
  let generation = 0 // which start draws: a look still running from an older start draws nothing
  let cleared = false // the plain status line an older build pinned, taken down once
  // Each hand-off row's line, by its instance and text, from the first count the CLI was asked for after the row was
  // first drawn: it never changes after. A count asked for before then may not hold the row's own findings yet.
  const handed = new Map<string, string>()
  const firstDrawn = new Map<string, number>()
  const lastShown = new Map<string, string>() // until it freezes: the last line drawn with a count, kept over a miss

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    if (!e.isInteractive) return started // `claude -p` and the SDK draw no band
    const env = { RECTIFIER_NO_AUTO_UPDATE: '1' } // the band must not upgrade the CLI unseen
    let said: Said | null = null
    let seen = '' // what the files looked like when the CLI last said that no watch runs
    let busy = false
    let quietUntil = 0 // no run before then
    let misses = 0 // failed runs in a row
    let frame = 0 // the motion's step
    const springs = new Map<string, { x: number; v: number }>() // each review's eased progress and speed, by job
    // The shown percentage creeps up 1 with a 10% chance at each 250 ms frame (about every 2.5 s, unevenly; 5% past
    // 90%) while the
    // service reports no more, so a long quiet stretch still moves: never below the real progress, never past 99%
    // before the service says 100% (Alex, 2026-12-01).
    const paced = new Map<string, number>()
    const live = (w: Watch) => w.state === 'running' || w.state === 'pending'
    const advance = (watches: Watch[], creep: boolean) => {
      const jobs = new Set<string>()
      for (const w of [...watches, ...watches.flatMap(slotsOf)]) {
        // The lead is one of the slots too: each review creeps once a frame.
        if (!w.job || !live(w) || jobs.has(w.job)) continue
        jobs.add(w.job)
        const actual = w.state === 'running' && typeof w.progress === 'number' ? w.progress : 1
        const before = paced.get(w.job)
        // Past 90% the creep slows to a 5% chance, so the last stretch does not race ahead of the review.
        const chance = before !== undefined && before >= 90 ? 0.05 : 0.1
        const crept = before === undefined ? actual : before + (creep && Math.random() < chance ? 1 : 0)
        // A queued review creeps no higher than 5%, so a long wait in the queue never shows progress the review has not
        // made; once it runs, its real percentage takes over from there.
        const cap = w.state === 'pending' ? 5 : 99
        paced.set(w.job, actual >= 100 ? 100 : Math.max(actual, Math.min(cap, crept)))
      }
      for (const job of [...paced.keys()]) if (!jobs.has(job)) paced.delete(job)
    }
    const pacedOf = (w: Watch): Watch => (w.job && paced.has(w.job) ? { ...w, progress: paced.get(w.job) } : w)
    const targetOf = (w: Watch): number | null => (live(w) ? (typeof w.progress === 'number' ? w.progress : 1) : null)
    // A live review's spring, made at 1% the first time it is seen, by a frame or by a redraw between frames alike, so
    // a review first seen at 47% fills from one cell rather than flashing its whole bar first.
    const springOf = (job: string, target: number) => {
      const spring = springs.get(job) ?? { x: Math.min(target, 1), v: 0 }
      springs.set(job, spring)
      return spring
    }
    const step = (w: Watch): number | undefined => {
      const target = targetOf(w)
      if (!w.job || target === null) return undefined
      const spring = springOf(w.job, target)
      spring.v = (spring.v + (target - spring.x) * STIFF) * DAMP
      spring.x += spring.v
      return spring.x
    }
    // With slots, each live review's bar springs on its own (`bars`, in the order sent); the lead's is one of them.
    const eased = (watches: Watch[]): Watch[] =>
      watches.map(pacedOf).map(w => {
        const live_ = slotsOf(w).map(pacedOf).filter(live)
        if (live_.length) {
          const bars = live_.map(s => step(s) ?? 1)
          return { ...w, bars, eased: w.job ? springs.get(w.job)?.x : undefined }
        }
        const x = step(w)
        return x === undefined ? w : { ...w, eased: x }
      })
    // The springs where they are, for a redraw between frames, and the springs of reviews no longer listed dropped.
    const current = (watches: Watch[]): Watch[] => {
      const jobs = new Set([...watches, ...watches.flatMap(slotsOf)].map(w => w.job).filter(Boolean))
      for (const job of [...springs.keys()]) if (!jobs.has(job)) springs.delete(job)
      return watches.map(pacedOf).map(w => {
        const live_ = slotsOf(w).map(pacedOf).filter(live)
        if (live_.length) {
          const bars = live_.map(s => springOf(s.job ?? '', targetOf(s) ?? 1).x)
          return { ...w, bars, eased: w.job ? springs.get(w.job)?.x : undefined }
        }
        if (!w.job) return w
        const target = targetOf(w)
        if (target !== null) return { ...w, eased: springOf(w.job, target).x }
        return springs.has(w.job) ? { ...w, eased: springs.get(w.job)?.x } : w
      })
    }
    const mine = ++generation
    const show = (now: Said | null) => {
      if (mine === generation) {
        const value: Band = now ? { watches: now.watches, frame, tally: now.tally ?? null, asked: now.asked } : null
        void update($, band, () => value).catch(() => {})
      }
    }

    const look = async () => {
      // The transcript's id: the hooks' session_id and CLAUDE_CODE_SESSION_ID, which `rectifier watchdog on` records
      // under. Read each time: /clear starts a new one.
      const session = await $.session.id()
      const root = await $.session.root()
      const record = said ? await $.fs.stat(said.record).catch(() => null) : null
      const here = said?.here ? await $.fs.stat(`${said.here}/.rectifier/watch-status.json`).catch(() => null) : null
      const now = [session, root, record?.mtimeMs ?? '', here?.mtimeMs ?? ''].join('|')
      if (said && said.watches.length === 0 && now === seen) return
      if (Date.now() < quietUntil) return

      const asked = Date.now() // when the CLI was asked: a hand-off row keeps the first count asked after it came
      const ran = await $.process
        .run(['rectifier', 'watchdog', 'status', '--session', session, '-C', root, '--json'], { env, timeoutMs: 10_000 })
        .catch(() => null)
      // Exit code 0 when a watch runs, 1 when none does, 2 from a CLI too old to know the command (before 0.11.6). A CLI that never
      // answered, is that old, or failed three times in a row is asked again in 5 minutes, with no band. One failure
      // after an answer, such as a CLI that updates itself right then, keeps the band and is asked again next look.
      const answer = ran && (ran.exitCode === 0 || ran.exitCode === 1) ? parsed(ran.stdout) : null
      if (!answer) {
        misses += 1
        if (!said || ran?.exitCode === 2 || misses >= MISSES) {
          said = null
          misses = 0
          quietUntil = Date.now() + RETRY_MS
          show(null)
        }
        return
      }
      said = { ...answer, watches: answer.watches.map(lead), asked }
      misses = 0
      seen = now
      show({ ...said, watches: current(said.watches) })
    }

    for (const t of timers) {
      try {
        t.cancel()
      } catch {
        // already stopped: nothing to do
      }
    }
    timers = []

    timers.push(
      $.clock.every(FRAME_MS, () => {
        if (!said?.watches.some(w => w.state === 'pending' || w.state === 'running')) return
        frame += 1
        advance(said.watches, true)
        show({ ...said, watches: eased(said.watches) })
      }),
    )

    const tick = () => {
      // Drawn again from the last answer too, so a clean result leaves the row on time while no watch runs and the
      // CLI is not asked.
      if (said) {
        advance(said.watches, false) // a new answer counts at once; only frames creep
        show({ ...said, watches: current(said.watches) })
      }
      if (busy) return
      busy = true
      look()
        .catch(() => show(null))
        .finally(() => {
          busy = false
        })
    }
    timers.push($.clock.every(EVERY_MS, tick))
    tick() // the first look at once, not 2 s after the session starts
    return started
  })

  // The watchdog hands its findings to Claude through a hook, which Claude Code shows as "Stop hook feedback". Such a
  // row reads "rectifier watchdog" instead, with the session's open findings when there are any; every other row is
  // left as it is. Since Claude Code 2.1.3xx the row's text is only the notification's summary ("Stop hook feedback"),
  // without the hook's lines, so a row is the watchdog's when it is a notification with that summary in a session
  // whose band has watches; an older row whose text still carries a watchdog group counts too.
  // Collapsed, the engine draws such a row as one dim line naming its sender, so the mod draws that line itself;
  // expanded (ctrl+o), the row is the engine's, whole and unchanged.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    const text = typeof e.props.text === 'string' ? e.props.text : ''
    // Only a row the engine made (a hook's feedback comes as a notification): a message a person typed or sent that
    // happens to quote a watchdog group stays as it was.
    const made = ['task-notification', 'unclassified'].includes(String(e.props.origin?.kind ?? ''))
    if (!made) return next(e)
    const key = `${e.requestId}\n${text}`
    let line = handed.get(key)
    if (line === undefined) {
      const now = text.includes(GROUP) || FEEDBACK.test(text) ? await read($, band).catch(() => null) : null
      if (!text.includes(GROUP) && !now?.watches.length) return next(e)
      line = now?.tally ? handoff(now.tally) : (lastShown.get(key) ?? handoff(now?.tally))
      if (now?.tally) lastShown.set(key, line)
      // Kept from the first count asked for after the row came, so it holds the row's own findings: the row says what
      // was open then, and a later count or a look that failed does not change it (alex, 2026-12-10). The band's
      // answer to that look draws the row again, as a write to the band redraws its readers.
      const first = firstDrawn.get(key) ?? Date.now()
      firstDrawn.set(key, first)
      if (now?.tally && (now.asked ?? 0) >= first) handed.set(key, line)
    }
    if (e.props.isExpanded) return next(e) // ctrl+o shows the engine's text as it stored it
    const { Text } = $.ui.resolve(e)
    // One line, cut with "…" at the edge: "watchdog", the count, then the worst open finding (alex, 2026-12-10).
    return (
      <Text dimColor wrap="truncate-end">
        ● {line}
      </Text>
    )
  })
  on('ui.render', { component: 'InfoNotice' }, ($, e, next) => {
    const text = typeof e.props.text === 'string' ? e.props.text : ''
    // A notice has no origin: only one in the engine's own "hook feedback" words and carrying a watchdog group.
    if (!/hook feedback/i.test(text) || !text.includes(GROUP)) return next(e)
    return next({ ...e, props: { ...e.props, text: relabel(text) } })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (!cleared) {
      cleared = true
      try {
        $.ui.status(undefined)
      } catch {
        // nothing pinned, or not allowed while drawing: a new session has none
      }
    }
    // A band that cannot be drawn draws nothing: it never takes the prompt's band down with it.
    const now = await read($, band).catch(() => null)
    let parts: Part[] | undefined
    try {
      // The band's width, which an older Claude Code may not give: then the row is drawn as it comes.
      const columns = e.props.bodyColumns
      const width = typeof columns === 'number' && Number.isFinite(columns) ? Math.max(0, Math.floor(columns)) : undefined
      parts = !e.props.hasSurvey && now ? row(now.watches, now.frame, now.tally, width) : undefined
    } catch {
      parts = undefined
    }
    if (!parts?.length) return next(e) // nothing to draw, or a band with no room: no blank row either
    const { Box, Text } = $.ui.resolve(e)
    // A blank row above, so the band stands apart from the transcript.
    return (
      <Box flexDirection="column">
        <Text> </Text>
        <Box>
          {parts.map((p, i) => (
            <Text key={String(i)} color={p.color} dimColor={p.dim}>
              {p.text}
            </Text>
          ))}
        </Box>
      </Box>
    )
  })
}

const GROUP = 'rectifier watchdog in '

/** A notification row whose whole text is the engine's summary for a hook's feedback, "Stop hook feedback" and the
 * like, as Claude Code 2.1.3xx gives it. */
const FEEDBACK = /^\s*\S+ hook feedback:?\s*$/i

/** A hook row's text with Claude Code's "Stop hook feedback" (or any "... hook feedback") label renamed. */
function relabel(text: string): string {
  return text.replace(/^[^\n]*hook feedback:?/i, 'Responding to rectifier watchdog')
}

/** A watch with reviews in several slots, as the band draws it: the one furthest along, a running one before a queued
 * one, so the bar shows the review nearest its end (alex, 2026-12-10). A watch with no slots is as it came. */
function lead(w: Watch): Watch {
  const slots = Array.isArray(w.slots) ? w.slots.filter((s): s is Slot => !!s && typeof s.job === 'string') : []
  if (slots.length === 0) return w
  const far = (s: Slot) => (typeof s.progress === 'number' ? s.progress : 0)
  const running = slots.filter(s => s.state === 'running')
  const best = (running.length ? running : slots).reduce((a, b) => (far(b) > far(a) ? b : a))
  return { ...w, job: best.job, state: best.state ?? 'pending', progress: best.progress ?? null }
}

/** A watch's reviews in its slots, each as a watch of its own for the pacing and the springs, keyed by its job. */
function slotsOf(w: Watch): Watch[] {
  const slots = Array.isArray(w.slots) ? w.slots.filter((s): s is Slot => !!s && typeof s.job === 'string') : []
  return slots.map(s => ({ checkout: w.checkout, job: s.job, state: s.state ?? 'pending', progress: s.progress ?? null }))
}

/** Which of a braille cell's 4 dot rows each bar takes, by how many bars there are: one fills the cell's height, two
 * take half each, three or four take one row each (alex, 2026-12-10). */
const ROWS: number[][][] = [[], [[0, 1, 2, 3]], [[0, 1], [2, 3]], [[0], [1], [2]], [[0], [1], [2], [3]]]
const LEFT = [0x01, 0x02, 0x04, 0x40] // each dot row's left dot in a braille cell (U+2800 + bits)
const RIGHT = [0x08, 0x10, 0x20, 0x80]
const dot = (side: number[], row: number) => side[row] ?? 0

/** Up to 4 bars in `cells` braille cells, each filling in half-cell steps, in the bar's colors and shimmer. A cell no
 * bar reaches is blank: a dim track of dots read as full in some terminals (alex, 2026-12-10). */
function braille(bars: number[], cells: number, frame: number): Part[] {
  // With more than 4 slots (`--slots` takes up to 8), the 4 furthest along, kept in the order sent, so the lead's bar
  // is always among them.
  const top = new Set(bars.map((p, i) => [p, i] as const).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, i]) => i))
  const shown = bars.filter((_, i) => top.has(i))
  const rows = ROWS[shown.length] ?? []
  const dots = shown.map(p => Math.min(cells * 2, Math.max(1, Math.round((p / 100) * cells * 2))))
  const shine = Math.floor(frame / SWEEP) % 2 === 0 ? frame % SWEEP : -1
  return Array.from({ length: cells }, (_, c) => {
    let bits = 0
    rows.forEach((its, i) => {
      const n = dots[i] ?? 0
      for (const r of its) {
        if (n >= 2 * c + 1) bits |= dot(LEFT, r)
        if (n >= 2 * c + 2) bits |= dot(RIGHT, r)
      }
    })
    const color = c === shine ? SHINE : blend(cells > 1 ? c / (cells - 1) : 0)
    return { text: String.fromCharCode(0x2800 + bits), color }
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

/** The band's row for the session's watches, with the session's tally at its end, or undefined to draw none. Fitted to
 * `width` cells when it is given, so it never wraps onto a second row: the tally goes first, then the row is cut. */
function row(watches: Watch[], frame: number, tally?: Tally | null, width?: number): Part[] | undefined {
  // One watch's own "3 open" beside a tally that says the same open count would say the number twice.
  const tallied = (tally?.caught ?? 0) > 0 && typeof tally?.open === 'number' && tally.open > 0 ? tally.open : 0
  const parts = watchRow(watches, frame, tallied)
  if (!parts) return undefined
  const whole = [...parts, ...counted(tally)]
  if (width === undefined || cells(whole) <= width) return whole
  // The tally does not fit and goes: the watch's own count, left out beside it, comes back.
  return cut(tallied ? (watchRow(watches, frame) ?? parts) : parts, width)
}

/** The cells a character takes: none for a combining mark, a zero-width one or a variation selector, two for a wide one
 * (CJK, Hangul, full-width forms, most emoji), else one. A checkout's name can hold such characters; the rest of the
 * row is one cell a character. */
function wide(ch: string): number {
  const c = ch.codePointAt(0) ?? 0
  if ((c >= 0x0300 && c <= 0x036f) || (c >= 0x200b && c <= 0x200f) || (c >= 0xfe00 && c <= 0xfe0f) || c === 0x2060) {
    return 0
  }
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) ||
    (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) ||
    (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1f64f) || (c >= 0x1f680 && c <= 0x1f6ff) || (c >= 0x1f900 && c <= 0x1faff) ||
    (c >= 0x20000 && c <= 0x3fffd)
    ? 2
    : 1
}

/** How many cells `parts` take. */
function cells(parts: Part[]): number {
  return parts.reduce((n, p) => n + [...p.text].reduce((m, ch) => m + wide(ch), 0), 0)
}

/** `parts` cut to `width` cells, the last one kept ending in "…"; nothing for a band with no room. */
function cut(parts: Part[], width: number): Part[] {
  if (cells(parts) <= width) return parts
  if (width < 1) return []
  const out: Part[] = []
  let left = width - 1 // a cell for the "…"
  for (const p of parts) {
    let kept = ''
    for (const ch of p.text) {
      if (wide(ch) > left) {
        out.push({ ...p, text: `${kept}…` })
        return out
      }
      kept += ch
      left -= wide(ch)
    }
    out.push(p)
  }
  return out
}

/** What the collapsed row of a watchdog hand-off says: "watchdog: 3 open findings · [High] watch.py:1258 Restart
 * reimports the old install", with the worst open finding's file by its name only; "watchdog: 3 open findings" when
 * the CLI names no worst one; "watchdog" with none open. */
function handoff(tally?: Tally | null): string {
  const open = typeof tally?.open === 'number' ? Math.max(0, tally.open) : 0
  if (!open) return 'watchdog'
  const count = `watchdog: ${open} open finding${open === 1 ? '' : 's'}`
  const worst = tally?.worst
  if (!worst || typeof worst.severity !== 'string' || typeof worst.title !== 'string') return count
  const name = typeof worst.file === 'string' ? flat(worst.file.split('/').filter(Boolean).pop() ?? '') : ''
  const where = name ? `${name}${typeof worst.line === 'number' ? `:${worst.line}` : ''} ` : ''
  return `${count} · [${flat(worst.severity)}] ${where}${flat(worst.title)}`
}

/** Text from a review as one plain line: control characters, line breaks among them, become single spaces, so it
 * cannot break the row or move the terminal's cursor. */
function flat(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, ' ').trim()
}

/** The session's tally of findings, dim, as `rectifier watchdog status` says it: "· 3 open findings, 12 caught this
 * session", "· 12 caught this session" with none open, nothing with none caught. */
function counted(tally?: Tally | null): Part[] {
  const caught = typeof tally?.caught === 'number' ? tally.caught : 0
  if (caught <= 0) return []
  const open = typeof tally?.open === 'number' ? Math.max(0, tally.open) : 0
  const opened = open > 0 ? `${open} open finding${open === 1 ? '' : 's'}, ` : ''
  return [sep(` · ${opened}${caught} caught this session`)]
}

/** The row's watches, after the gold name, or undefined to draw none. */
function watchRow(watches: Watch[], frame: number, tallied = 0): Part[] | undefined {
  if (watches.length === 0) return undefined
  const head: Part = { text: 'rectifier watchdog: ', color: GOLD } // the band names no plugin, so the row does
  const [only] = watches
  if (watches.length === 1 && only) {
    const now = doing(only, true, frame)
    if (now) return [head, { text: `${name(only.checkout)} `, dim: true }, ...now]
    const own = shown(only) && !(tallied > 0 && typeof only.open === 'number' && only.open === tallied && !only.last?.failed)
    return [head, { text: `on patrol in ${name(only.checkout)}`, dim: true }, ...(own ? [sep(', '), result(only)] : [])]
  }
  // Reviews in flight first, then each idle watch's open findings, as the row for one watch shows them.
  const parts: Part[][] = [
    ...watches.filter(w => doing(w, false, frame)).map(w => [{ text: `${name(w.checkout)} `, dim: true }, ...(doing(w, false, frame) ?? [])]),
    ...watches.filter(w => !doing(w, false, frame) && shown(w)).map(w => [{ text: `${name(w.checkout)} `, dim: true }, result(w)]),
  ]
  if (parts.length === 0) return [head, { text: `on patrol in ${watches.length} checkouts`, dim: true }]
  return [head, ...parts.flatMap((p, i) => (i === 0 ? p : [sep(' · '), ...p]))]
}

/** What a watch does now, when it does more than wait for a change. */
function doing(w: Watch, alone: boolean, frame: number): Part[] | undefined {
  // Never 0%: a review that has started, or is queued, shows 1% and one cell (Alex, 2026-12-01).
  const progress = typeof w.progress === 'number' ? Math.max(1, Math.min(100, Math.round(w.progress))) : null
  const cells = alone ? CELLS : SHARED_CELLS
  const drawn = typeof w.eased === 'number' ? w.eased : (progress ?? 1)
  if (w.bars?.length) {
    // Reviews in slots: one braille bar each, racing on one line, and the percentage of the one furthest along
    // (alex, 2026-12-10). Padded to 4 cells, so the row does not shift as it grows from 9% to 100%.
    const shown = typeof w.progress === 'number' ? Math.max(1, Math.min(100, Math.round(w.progress))) : 1
    return [...braille(w.bars, cells, frame), { text: ` ${`${shown}%`.padStart(4)}` }]
  }
  if (w.state === 'running' && progress !== null) return [...bar(Math.max(drawn, 1), cells, frame), { text: ` ${progress}%` }]
  // Queued (creeping to 5% at most), or running with no percentage yet.
  if (w.state === 'running' || w.state === 'pending') {
    const shown = typeof w.progress === 'number' ? Math.max(1, Math.round(w.progress)) : 1
    return [...bar(Math.max(drawn, 1), cells, frame), { text: ` ${shown}%` }]
  }
  // 'sending': the upload before a review is queued, a moment long. Not shown (Alex, 2026-12-01).
  // 'waiting': an edit waits out the quiet time, or the review in flight, before it goes. Not shown (Alex, 2026-12-01).
  return undefined
}

/** An idle watch's open findings: the CLI's `open`, or the last review's new findings where it gives none. */
function opened(w: Watch): number {
  return typeof w.open === 'number' ? Math.max(0, w.open) : (w.last?.new ?? 0)
}

/** Whether an idle watch is worth a place on the row: open findings and a failure stay; with none open, all clear for
 * `CLEAN_FOR_S` after the later of the last review's end (`last.at`) and the last answer (`answered_at`), and then it
 * leaves the row. */
function shown(w: Watch): boolean {
  if (opened(w) > 0) return true // a restarted watch, with no review of its own yet, keeps the session's open count
  if (!w.last?.job) return false
  if (w.last.failed) return true
  // Timed from when the review ended, not the watch's last change: a restarted watch keeps its last result, and an old
  // "all clear" must not look new. A last result with no time (an older CLI) is not shown.
  const since = Math.max(typeof w.last.at === 'number' ? w.last.at : 0, typeof w.answered_at === 'number' ? w.answered_at : 0)
  return since > 0 && Date.now() / 1000 - since < CLEAN_FOR_S
}

/** An idle watch's result: review failed, all clear, 3 open, or 3 issues where the CLI gives no open count. */
function result(w: Watch): Part {
  if (w.last?.failed) return { text: 'review failed', color: 'error' }
  const n = opened(w)
  if (n === 0) return { text: 'all clear', color: 'success' }
  return { text: typeof w.open === 'number' ? `${n} open` : plural(n, 'issue'), color: 'warning' }
}

function sep(text: string): Part {
  return { text, dim: true }
}

/** A bar `cells` wide, filled to `progress` percent in whole cells (at least one past 0%), as moving heights in the
 * accent color, then the dim empty track. */
function bar(progress: number, cells: number, frame: number): Part[] {
  // At least one cell once a review is live (the spring can dip under 1%), and never more than the bar holds (it can
  // overshoot past 100%).
  const full = Math.min(cells, Math.max(1, Math.round((progress / 100) * cells)))
  // Where the shimmer is, sweeping left to right. Every other sweep is skipped, so it runs half the time; past the
  // bar's end, or in a skipped sweep, no cell shines.
  const shine = Math.floor(frame / SWEEP) % 2 === 0 ? frame % SWEEP : -1
  const filled: Part[] = Array.from({ length: full }, (_, i) => ({
    text: level(i, frame, i === full - 1),
    color: i === shine ? SHINE : blend(cells > 1 ? i / (cells - 1) : 0),
  }))
  // The track takes the same gradient, dim, and the shimmer runs on through it at full brightness.
  const track: Part[] = Array.from({ length: cells - full }, (_, k) => {
    const i = full + k
    return i === shine ? { text: ripple(i, frame), color: SHINE } : { text: ripple(i, frame), color: blend(cells > 1 ? i / (cells - 1) : 0), dim: true }
  })
  return [...filled, ...track]
}

/** The color `t` of the way (0 to 1) from the accent orange to the gold. */
function blend(t: number): string {
  return `#${FROM.map((a, k) => Math.round(a + ((TO[k] ?? a) - a) * t).toString(16).padStart(2, '0')).join('')}`
}

/** An empty cell at `frame`: ▁ or ▂, on a slow wave of its own, so the track ripples under the bar. */
function ripple(i: number, frame: number): string {
  return TRACK[Math.sin(i * 0.9 - frame * 0.27) + 0.4 * Math.sin(i * 0.37 + frame * 0.11) > 0.55 ? 1 : 0] ?? '▁'
}

/** One cell's height at `frame`: two slow waves whose speeds never line up, so the shapes roll across the bar without
 * repeating, and a cell moves at most one level a frame. The leading cell sways a little more. */
function level(i: number, frame: number, lead: boolean): string {
  let v = 0.5 + 0.3 * Math.sin(i * 1.1 + frame * 0.31) + 0.2 * Math.sin(i * 0.47 - frame * 0.19 + 1.3)
  if (lead) v += 0.1 * Math.sin(frame * 0.53)
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, Math.floor(v * LEVELS.length)))] ?? '█'
}

/** A checkout's folder name, with any control character (a newline, a tab) drawn as a space, so the row stays one line. */
function name(checkout: string): string {
  return (checkout.split(/[\\/]/).filter(Boolean).pop() ?? checkout).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
}

function plural(n: number, what: string): string {
  return `${n} ${what}${n === 1 ? '' : 's'}`
}
