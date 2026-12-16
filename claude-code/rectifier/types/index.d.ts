// The state the band above the prompt draws from (footer.tsx): the session's watches as `rectifier watchdog status`
// last said, with each bar's eased progress, the motion's frame, and the session's tally of findings. Claude Code
// holds it for the session, so a redraw reads it.
export type Last = { job?: string; new?: number; failed?: boolean; at?: number } | null
export type Watch = {
  checkout: string
  state?: string
  job?: string
  progress?: number | null
  last?: Last
  at?: number
  /** The watch's findings no `rectifier verdict` answered yet; null when the CLI cannot count them yet. */
  open?: number | null
  /** When the newest answer to one of its findings was noted, in seconds since the epoch. */
  answered_at?: number | null
  /** The progress the bar draws: it springs toward `progress` a little each frame, so the fill glides. */
  eased?: number
  /** With `--slots`, each review in flight, in the order sent: the band shows the one furthest along (`lead`). */
  slots?: Slot[]
  /** With slots, each live review's eased progress, in the order sent: one braille bar each. */
  bars?: number[]
}
export type Slot = { job: string; state?: string; progress?: number | null }
/** The open finding the collapsed row of a watchdog hand-off names: the newest of the worst severity. */
export type Worst = { severity: string; title: string; file?: string; line?: number }
/** The session's final findings: how many its watches caught, how many no `rectifier verdict` answered yet, and the
 * worst open one, or null when the record names none. */
export type Tally = { caught: number; open: number; worst?: Worst | null }
/** One hand-off of watch lines to the main agent: when, in seconds since the epoch, how many new findings it held, and
 * the worst of the findings it caught. */
export type Handoff = { at: number; new: number; worst?: Worst; unanswered?: number }
/** `on`: the session's watchdog is on, which the band shows as "ready to review" while no watch runs yet. `handoffs`:
 * the session's latest hand-offs, which the collapsed hand-off rows name. */
export type Band = {
  watches: Watch[]
  frame: number
  tally?: Tally | null
  asked?: number
  on?: boolean
  handoffs?: Handoff[]
} | null

declare module 'claude-code' {
  interface PluginState {
    rectifier: { band: Band }
  }
}
