#!/bin/zsh
# ROAR watcher: launchd (com.roar.captions) runs this every 15 minutes — new YouTube episodes
# (once captioned) and new X posts.
#
# Installed at ~/Library/Application Support/ROAR/captions-run.sh; this copy in the repo
# (engine/launchd/captions-run.sh) is the versioned one — edit here, then copy it there.
#
# The 9-a-day engine run (engine-run.sh) can leave a new episode waiting for hours: a live
# show only gets YouTube's auto-captions some time after it ends. This checks YouTube in
# between: `ingest` lists each channel (free), and imports an episode only once its captions
# exist — the same one-time cost as the full run, just sooner. It reads X too (new posts since
# each account's cursor; Claude only for posts with something to read), under a $10 a day cap
# on X extraction, then sends the new-pick alerts (notify --no-daily, push). Grading, lines
# and The Daily ROAR stay with the full run.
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
/usr/bin/perl -e 'alarm shift; exec @ARGV' 2400 pnpm -s ingest --spend --max-usd 2 --x-daily-usd 10 || echo "ingest exited $?"
# The same pick posted twice (X and YouTube) counts once, before anyone is alerted.
# `run`: plain `pnpm dedupe` is pnpm's own lockfile command, so the check never ran (until 2026-10-22).
pnpm -s run dedupe || echo "dedupe exited $?"
pnpm -s notify --no-daily || echo "notify exited $?"
pnpm -s push || echo "push exited $?"
echo "=== $(date '+%H:%M:%S') end"
