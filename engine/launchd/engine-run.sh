#!/bin/zsh
# ROAR engine: scheduled run on this Mac (launchd: com.roar.engine), 9 times a day.
# Finds and processes new episodes and X posts (Claude spend capped at $2 per run), grades
# finished games, refreshes lines and sends alerts. (Discord was dropped as a source on Oct 20.)
#
# Installed at ~/Library/Application Support/ROAR/engine-run.sh; this copy in the repo
# (engine/launchd/engine-run.sh) is the versioned one — edit here, then copy it there.
# Shares engine.lock with the caption watcher (captions-run.sh): they never run at once.
set -u
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
# Xcode's git directly: the /usr/bin/git stub is blocked from ~/Documents under launchd.
GIT=/Applications/Xcode.app/Contents/Developer/usr/bin/git
[ -x "$GIT" ] || GIT=/Library/Developer/CommandLineTools/usr/bin/git
REPO="$HOME/Documents/trade/handicap-follower"
RUNNER="$HOME/Documents/trade/hf-worktrees/engine-runner"
LOG="$HOME/Library/Logs/ROAR/engine-$(date +%Y-%m-%d).log"
exec >>"$LOG" 2>&1
# launchd starts us in a directory we may not be allowed to read; git needs a readable cwd.
cd "$RUNNER" || { echo "cannot cd to $RUNNER"; exit 1; }
echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') run start"
# Only one run at a time. The caption watcher may hold the lock for a minute or two (longer
# while it imports an episode): wait for it rather than skip this run's grading and alerts.
# A lock older than 2 hours is left over from a run that died (the Mac slept, say).
LOCK="$HOME/Library/Application Support/ROAR/engine.lock"
WAITED=0
while ! mkdir "$LOCK" 2>/dev/null; do
  if [ $(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s) )) -gt 7200 ]; then
    echo "removing a stale lock"; rmdir "$LOCK" 2>/dev/null; continue
  fi
  if [ "$WAITED" -ge 1200 ]; then echo "another run still in progress after 20 minutes; skipping"; exit 0; fi
  sleep 30; WAITED=$(( WAITED + 30 ))
done
[ "$WAITED" -gt 0 ] && echo "waited ${WAITED}s for the caption watcher"
trap 'rmdir "$LOCK"' EXIT
# No self-update here: macOS blocks git in ~/Documents for background jobs. The runner
# worktree is moved to the latest main by hand after engine changes merge (see VERSION).
echo "engine at $(cat "$RUNNER/.roar-engine-version" 2>/dev/null || echo unknown)"
cd "$RUNNER/engine" || exit 1
pnpm install --frozen-lockfile --silent || echo "warning: pnpm install failed"
echo "--- ingest"
pnpm -s ingest --spend --max-usd 2 --x-daily-usd 10 || echo "ingest exited $?"
echo "--- dedupe"
# `run`: plain `pnpm dedupe` is pnpm's own lockfile command, so the check never ran (until 2026-10-22).
pnpm -s run dedupe || echo "dedupe exited $?"
echo "--- grade"
pnpm -s grade || echo "grade exited $?"
echo "--- refresh-lines"
pnpm -s refresh-lines || echo "refresh-lines exited $?"
echo "--- notify"
pnpm -s notify || echo "notify exited $?"
echo "--- push"
pnpm -s push || echo "push exited $?"
# Mondays, once: how the review queue went last week (engine/out/review-report-<date>.md).
if [ "$(date +%u)" = 1 ] && [ ! -e "out/review-report-$(date -u +%Y-%m-%d).md" ]; then
  echo "--- review-report"
  pnpm -s review-report --days 7 --save > /dev/null || echo "review-report exited $?"
fi
echo "=== $(date '+%H:%M:%S') run end"
