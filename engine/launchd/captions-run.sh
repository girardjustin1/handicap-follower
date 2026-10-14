#!/bin/zsh
# ROAR caption watcher: launchd (com.roar.captions) runs this every 15 minutes.
#
# Installed at ~/Library/Application Support/ROAR/captions-run.sh; this copy in the repo
# (engine/launchd/captions-run.sh) is the versioned one — edit here, then copy it there.
#
# The 9-a-day engine run (engine-run.sh) can leave a new episode waiting for hours: a live
# show only gets YouTube's auto-captions some time after it ends. This checks YouTube in
# between: `ingest --sources youtube` lists each channel (free), and imports an episode only
# once its captions exist — the same one-time cost as the full run, just sooner. Nothing
# else (no grading, lines, X or alerts; the full run does those).
#
# Quiet hours 1–8 AM (no shows air). Shares engine.lock with engine-run.sh, so the two never
# run at once (the full run waits for this one); if the full run is going, this turn is skipped.
# No git here: launchd can't run git in ~/Documents. The runner is updated by hand after merge.
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
HOUR=$(date +%H)
if [ "$HOUR" -ge 1 ] && [ "$HOUR" -lt 8 ]; then exit 0; fi
RUNNER="$HOME/Documents/trade/hf-worktrees/engine-runner"
LOG="$HOME/Library/Logs/ROAR/captions-$(date +%Y-%m-%d).log"
LOCK="$HOME/Library/Application Support/ROAR/engine.lock"
mkdir "$LOCK" 2>/dev/null || exit 0
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
exec >>"$LOG" 2>&1
cd "$RUNNER/engine" || { echo "cannot cd to $RUNNER/engine"; exit 1; }
echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') captions"
# perl alarm: a hung yt-dlp or extract can't hold the lock past 40 minutes.
/usr/bin/perl -e 'alarm shift; exec @ARGV' 2400 pnpm -s ingest --sources youtube --spend --max-usd 2 || echo "ingest exited $?"
echo "=== $(date '+%H:%M:%S') end"
