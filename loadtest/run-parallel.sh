#!/usr/bin/env bash
# Run N load generators in parallel (one Node process is itself a bottleneck above ~1000 clients)
# and print an aggregate. usage: ./run-parallel.sh <label> <generators> <docs-each> <per-doc> <duration>
set -euo pipefail
label=${1:?label}; gens=${2:-3}; docs=${3:-60}; per=${4:-10}; dur=${5:-25}
mkdir -p results
pids=()
for i in $(seq 1 "$gens"); do
  node ws-load.mjs --base "${BASE:-http://localhost:4000}" --bases "${BASES:-${BASE:-http://localhost:4000}}" --docs "$docs" --per-doc "$per" --duration "$dur" --rate 2 --out "results/$label-gen$i.json" >/dev/null 2>&1 &
  pids+=($!)
done
for p in "${pids[@]}"; do wait "$p" || true; done
node aggregate.mjs "$label" "$gens"
