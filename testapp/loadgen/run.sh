#!/bin/bash
set -e

GATEWAY="http://gateway:3000"
CONCURRENCY=${CONCURRENCY:-10}

echo "Waiting for gateway..."
until curl -sf "$GATEWAY/health" > /dev/null 2>&1; do
  sleep 1
done
echo "Gateway ready. Starting load with concurrency=$CONCURRENCY"

send_hash() {
  while true; do
    curl -sf -X POST "$GATEWAY/auth/hash" \
      -H "Content-Type: application/json" \
      -d '{"password":"loadtest-password-123"}' \
      > /dev/null 2>&1 || true
  done
}

send_compute() {
  while true; do
    curl -sf -X POST "$GATEWAY/work/compute" \
      -H "Content-Type: application/json" \
      -d '{"duration":2}' \
      > /dev/null 2>&1 || true
  done
}

send_health() {
  while true; do
    curl -sf "$GATEWAY/health" > /dev/null 2>&1 || true
    sleep 0.1
  done
}

hash_workers=$(( CONCURRENCY * 4 / 10 ))
compute_workers=$(( CONCURRENCY * 4 / 10 ))
health_workers=$(( CONCURRENCY - hash_workers - compute_workers ))
[ "$health_workers" -lt 1 ] && health_workers=1

for i in $(seq 1 $hash_workers); do
  send_hash &
done

for i in $(seq 1 $compute_workers); do
  send_compute &
done

for i in $(seq 1 $health_workers); do
  send_health &
done

echo "Load running: ${hash_workers} hash, ${compute_workers} compute, ${health_workers} health workers"
wait
