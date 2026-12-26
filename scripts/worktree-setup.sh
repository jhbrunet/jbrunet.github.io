#!/bin/sh
set -eu

if [ -n "${T3CODE_PROJECT_ROOT:-}" ]; then
  for f in .env .env.local; do
    if [ -f "$T3CODE_PROJECT_ROOT/$f" ] && [ ! -f "$f" ]; then
      cp "$T3CODE_PROJECT_ROOT/$f" "$f"
    fi
  done
fi

npm ci --prefer-offline --no-audit --no-fund
