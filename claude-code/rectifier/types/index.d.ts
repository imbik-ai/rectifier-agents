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
}
/** The session's final findings: how many its watches caught, and how many no `rectifier verdict` answered yet. */
export type Tally = { caught: number; open: number }
export type Band = { watches: Watch[]; frame: number; tally?: Tally | null } | null

declare module 'claude-code' {
  interface PluginState {
    rectifier: { band: Band }
  }
}
