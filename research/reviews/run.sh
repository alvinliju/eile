#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p data
exec 9>data/run.lock
flock -n 9 || { echo "Another run is in progress" >&2; exit 1; }
snapshot=$(timeout 300 .venv/bin/python collect.py | tee /dev/stderr | tail -1)
.venv/bin/python analyze.py "$snapshot" > "${snapshot%.sqlite}.csv"
cat "${snapshot%.sqlite}.csv"
