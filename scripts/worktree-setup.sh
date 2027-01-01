#!/bin/sh
set -eu

if [ -n "${T3CODE_PROJECT_ROOT:-}" ]; then
  for f in .env .env.local; do
    if [ -f "$T3CODE_PROJECT_ROOT/$f" ] && [ ! -f "$f" ]; then
      cp "$T3CODE_PROJECT_ROOT/$f" "$f"
    fi
  done
fi

LOCK_FILE="${T3_INSTALL_LOCK_FILE:-/tmp/t3-worktree-install.lock}"
LOCK_RECLAIM_DIR="${LOCK_FILE}.reclaim"
LOCK_TIMEOUT="${T3_INSTALL_LOCK_TIMEOUT:-600}"
LOCK_TMP=""
LOCK_HELD=0
RECLAIM_HELD=0

cleanup_install_lock() {
  if [ -n "$LOCK_TMP" ]; then
    rm -f "$LOCK_TMP" 2>/dev/null || true
    LOCK_TMP=""
  fi
  if [ "$RECLAIM_HELD" -eq 1 ]; then
    rmdir "$LOCK_RECLAIM_DIR" 2>/dev/null || true
    RECLAIM_HELD=0
  fi
  if [ "$LOCK_HELD" -eq 1 ]; then
    if [ "$(cat "$LOCK_FILE" 2>/dev/null || true)" = "$$" ]; then
      rm -f "$LOCK_FILE" 2>/dev/null || true
    fi
    LOCK_HELD=0
  fi
}

reclaim_stale_lock() {
  dead_pid="$1"
  if mkdir "$LOCK_RECLAIM_DIR" 2>/dev/null; then
    RECLAIM_HELD=1
    cur_pid="$(cat "$LOCK_FILE" 2>/dev/null || true)"
    if [ "$cur_pid" = "$dead_pid" ] && ! kill -0 "$cur_pid" 2>/dev/null; then
      rm -f "$LOCK_FILE" 2>/dev/null || true
    fi
    rmdir "$LOCK_RECLAIM_DIR" 2>/dev/null || true
    RECLAIM_HELD=0
  elif [ -n "$(find "$LOCK_RECLAIM_DIR" -prune -mmin +1 2>/dev/null || true)" ]; then
    # A previous cleanup was killed part-way. Clear it; the next pass retries.
    rmdir "$LOCK_RECLAIM_DIR" 2>/dev/null || true
  fi
}

acquire_install_lock() {
  trap 'cleanup_install_lock' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  LOCK_TMP="$(mktemp "${LOCK_FILE}.XXXXXX")"
  printf '%s\n' "$$" > "$LOCK_TMP"
  start_ts="$(date +%s)"

  while ! ln "$LOCK_TMP" "$LOCK_FILE" 2>/dev/null; do
    old_pid="$(cat "$LOCK_FILE" 2>/dev/null || true)"
    if [ -n "$old_pid" ] && ! kill -0 "$old_pid" 2>/dev/null; then
      reclaim_stale_lock "$old_pid"
    fi
    elapsed=$(($(date +%s) - start_ts))
    if [ "$elapsed" -ge "$LOCK_TIMEOUT" ]; then
      echo "ERROR: timed out after ${LOCK_TIMEOUT}s waiting for install lock ${LOCK_FILE} (holder PID: ${old_pid:-unknown})" >&2
      exit 1
    fi
    sleep 1
  done

  LOCK_HELD=1
  rm -f "$LOCK_TMP" 2>/dev/null || true
  LOCK_TMP=""
}

acquire_install_lock
npm ci --prefer-offline --no-audit --no-fund
