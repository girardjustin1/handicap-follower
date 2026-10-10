#!/bin/zsh
# ROAR live scores, Mac BACKUP: launchd (com.roar.live-games) runs this every 120 s.
#
# Installed at ~/Library/Application Support/ROAR/live-games-run.sh; this copy in the repo
# (engine/launchd/live-games-run.sh) is the versioned one — edit here, then copy it there.
#
# The cloud polls first: the `live-games` Edge Function, called by pg_cron every 2 minutes.
# Each run here asks Supabase for the cloud's heartbeat (live_poller.heartbeat_at) and
# exits without calling TheRundown if the cloud had a successful pass in the last 5
# minutes (`--backup`, decided in supabase/functions/_shared/live-core.ts backupDecision).
# If the cloud has gone quiet it polls exactly as the cloud would, with the same state in
# the database. Both pollers take the live_poller lease first, so they never poll at once.
#
# Before starting node at all: exit at once unless a game on the board is live or within
# 30 minutes of kickoff (the cached next-wake — written by a Mac pass, or copied from the
# cloud's when the cloud is healthy), or that schedule is more than 30 minutes old.
# No git here: launchd can't run git in ~/Documents. The runner is updated by hand after merge.
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
RUNNER="$HOME/Documents/trade/hf-worktrees/engine-runner"
ENGINE="$RUNNER/engine"
CACHE="$ENGINE/out/cache/live-games"
# A no-op until the runner has the live-games engine.
[ -f "$ENGINE/src/live-games.ts" ] || exit 0
WAKE_FILE="$CACHE/next-wake"
NOW=$(date +%s)
if [ -f "$WAKE_FILE" ]; then
  WAKE=$(head -1 "$WAKE_FILE" 2>/dev/null | tr -cd '0-9')
  AGE=$(( NOW - $(stat -f %m "$WAKE_FILE") ))
  # Nothing near kickoff and the schedule is fresh: nothing to do.
  if [ -n "$WAKE" ] && [ "$NOW" -lt "$WAKE" ] && [ "$AGE" -lt 1800 ]; then exit 0; fi
fi
LOG="$HOME/Library/Logs/ROAR/live-games-$(date +%Y-%m-%d).log"
exec >>"$LOG" 2>&1
LOCK="$HOME/Library/Application Support/ROAR/live-games.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  # A run that died without cleaning up leaves its lock; one older than 10 minutes is stale.
  if [ $(( NOW - $(stat -f %m "$LOCK" 2>/dev/null || echo "$NOW") )) -gt 600 ]; then
    rmdir "$LOCK" 2>/dev/null; mkdir "$LOCK" 2>/dev/null || exit 0
  else
    echo "$(date '+%H:%M:%S') previous run still going; skipping"; exit 0
  fi
fi
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
cd "$ENGINE" || { echo "cannot cd to $ENGINE"; exit 1; }
echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') live-games"
# node directly (not via pnpm) so the 110 s alarm stops the run itself if a call hangs.
# (A file test, not grep: launchd's tools may not read ~/Documents, node and test can.)
if [ -f "$RUNNER/supabase/functions/_shared/live-core.ts" ]; then
  # The runner has the shared poller: it checks the heartbeat and takes the lease itself.
  /usr/bin/perl -e 'alarm shift; exec @ARGV' 110 node src/live-games.ts --once --backup || echo "live-games exited $?"
else
  # A runner from before the cloud poller: the gate checks the heartbeat and holds the
  # lease around the old engine's pass, so the two never poll at once.
  GATE="$HOME/Library/Application Support/ROAR/live-games-gate.mjs"
  RUN_ID=$(uuidgen | tr 'A-Z' 'a-z')
  node "$GATE" check "$RUNNER/.env" "$RUN_ID" || exit 0
  /usr/bin/perl -e 'alarm shift; exec @ARGV' 100 node src/live-games.ts --once || echo "live-games exited $?"
  node "$GATE" release "$RUNNER/.env" "$RUN_ID" || echo "gate release failed (the lease expires by itself)"
fi
