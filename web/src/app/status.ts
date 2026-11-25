/**
 * Service status shown across the app.
 *
 * While ROAR is paused (owner, 2026-11-25: stop the running costs for now) the engine and the
 * cloud jobs are off, so no new picks, lines or results arrive. A notice under the tab bar says
 * so. To resume: set `paused` to null, turn the jobs back on, and ship.
 */
export interface PausedStatus {
  /** ET date the pause started, shown in the notice. */
  since: string;
}

export const paused: PausedStatus | null = { since: 'Nov 25' };
