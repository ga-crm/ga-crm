#!/usr/bin/env bash
# Runs on the VPS, as the deploy user (gacrm), from .github/workflows/staging.yml.
# Unpacks a release next to the previous ones, migrates, switches `current` to it and restarts the
# API, the realtime process and the workers (worker, worker-heavy); if the API or the realtime
# process does not answer its health check or a worker does not stay up, `current` goes back to
# the previous release.
#
# Layout under /opt/ga-crm (written by deploy/setup-server.sh):
#   .env                       the only configuration; never in git
#   docker-compose.yml, infra/ PostgreSQL, Valkey (cache and queue), MinIO (refreshed from each release)
#   incoming/<sha>.tgz         archives uploaded by the workflow
#   releases/<sha>-<time>/     backend/, frontend/, deploy/, and a link to ../../.env
#   current -> releases/...    what systemd (API, realtime, workers) and nginx (web app) serve
set -euo pipefail

SHA="${1:?usage: remote-deploy.sh <git sha>}"
APP_DIR="${APP_DIR:-/opt/ga-crm}"
KEEP_RELEASES=5

log() { printf '\n==> %s\n' "$*"; }
fail() { printf '\nDEPLOY FAILED: %s\n' "$*" >&2; exit 1; }

[[ "$SHA" =~ ^[0-9a-f]{7,40}$ ]] || fail "not a git sha: $SHA"
ARCHIVE="$APP_DIR/incoming/$SHA.tgz"
# A new folder every time, so running the same commit again never touches the live one
RELEASE="$APP_DIR/releases/$SHA-$(date -u +%Y%m%d%H%M%S)"

cd "$APP_DIR"
# One deploy at a time, even when someone also runs it by hand
exec 9>"$APP_DIR/.deploy.lock"
flock -n 9 || fail "another deploy is running"

[[ -f "$ARCHIVE" ]] || fail "missing $ARCHIVE"
[[ -f .env ]] || fail "$APP_DIR/.env does not exist; run deploy/setup-server.sh first (deploy/README.md)"
# 640: gacrm writes it, the API user (group gacrm) reads it, nobody else
[[ "$(stat -c %a .env)" == 640 ]] || fail ".env must be mode 640: chmod 640 $APP_DIR/.env"
# The API refuses unsafe settings in production; checking here stops before anything changes
grep -qx 'NODE_ENV=production' .env || fail ".env must say NODE_ENV=production"
if grep -qE '^[A-Z0-9_]+=__GENERATE__$' .env; then
  fail ".env still has __GENERATE__ values; run node scripts/setup-env.mjs"
fi
# Since the worker process (G7): its unit, its sudo rights and QUEUE_REDIS_URL come from
# setup-server.sh. A server set up before then runs it once more (deploy/README.md).
[[ -f /etc/systemd/system/ga-crm-worker.service ]] ||
  fail "ga-crm-worker is not installed; run deploy/setup-server.sh again (deploy/README.md)"
# Since worker-heavy (G7 stage 3): its unit and sudo rights, the same way
[[ -f /etc/systemd/system/ga-crm-worker-heavy.service ]] ||
  fail "ga-crm-worker-heavy is not installed; run deploy/setup-server.sh again (deploy/README.md)"
# Since the realtime process (G7 stage 4): its unit, its sudo rights and the nginx upstream
[[ -f /etc/systemd/system/ga-crm-realtime.service && -f /etc/nginx/conf.d/ga-crm-upstreams.conf ]] ||
  fail "ga-crm-realtime is not installed; run deploy/setup-server.sh again (deploy/README.md)"
grep -qE '^QUEUE_REDIS_URL=.+' .env ||
  fail ".env has no QUEUE_REDIS_URL; run deploy/setup-server.sh again (deploy/README.md)"

# A key the .env does not have reads as empty, so its default applies below. Without `|| true`, grep
# finding nothing fails the pipeline (pipefail) and set -e ends the deploy with no message: a .env
# from before the realtime process has no REALTIME_PORT.
env_value() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- || true; }
API_PORT="$(env_value API_PORT)"
API_PORT="${API_PORT:-4200}"
METRICS_PORT="$(env_value METRICS_PORT)"
METRICS_PORT="${METRICS_PORT:-8428}"
# Decided 17/12/2026: the processes push to the monitoring of the Platform Admin. A .env from before
# has no METRICS_URL and gets it once; METRICS_URL= (empty) written by hand keeps it off.
if ! grep -qE '^METRICS_URL=' .env; then
  printf '\n# Monitoring (Quản trị nền tảng > Giám sát hệ thống), added by remote-deploy.sh\nMETRICS_URL=http://127.0.0.1:%s\n' "$METRICS_PORT" >>.env
  log "Added METRICS_URL to .env"
fi
REALTIME_PORT="$(env_value REALTIME_PORT)"
REALTIME_PORT="${REALTIME_PORT:-4201}"

# A deploy that stops half-way (any exit but success) leaves no release behind to take a slot
# among the kept ones; a release that `current` points at is never removed
cleanup_failed() {
  local status=$?
  if [[ $status -ne 0 && -d "$RELEASE" &&
    "$(readlink -f "$APP_DIR/current" 2>/dev/null)" != "$(readlink -f "$RELEASE")" ]]; then
    rm -rf "$RELEASE"
  fi
}
trap cleanup_failed EXIT

log "Unpacking $SHA"
mkdir -p "$RELEASE"
tar -xzf "$ARCHIVE" -C "$RELEASE"
rm -f "$ARCHIVE"
# The API reads the .env three folders above dist/config, which is the release folder
ln -sfn "$APP_DIR/.env" "$RELEASE/.env"

log "Refreshing the stack files"
cp "$RELEASE/stack/docker-compose.yml" "$RELEASE/stack/.env.example" "$APP_DIR/"
mkdir -p "$APP_DIR/scripts" "$APP_DIR/infra"
cp "$RELEASE/stack/scripts/setup-env.mjs" "$APP_DIR/scripts/"
cp -R "$RELEASE/stack/infra/." "$APP_DIR/infra/"

log "Installing API packages"
# --ignore-scripts: no package of the API needs an install script, and none gets to run one here
(cd "$RELEASE/backend" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)

log "Starting PostgreSQL, Valkey (cache and queue) and MinIO"
docker compose --project-directory "$APP_DIR" --env-file "$APP_DIR/.env" up -d --wait postgres valkey valkey-queue minio

# Decided 17/12/2026: monitoring never stops a deploy; the page says when it does not answer
log "Starting monitoring (VictoriaMetrics, node, PostgreSQL and Valkey exporters)"
docker compose --project-directory "$APP_DIR" --env-file "$APP_DIR/.env" --profile monitoring \
  up -d victoriametrics node-exporter postgres-exporter valkey-exporter ||
  log "WARNING: monitoring did not start; the app is deployed without it"

# Before the switch: a failed migration leaves the running release untouched.
# Migrations only add; a rollback below does not undo them.
log "Migrating the database"
(cd "$RELEASE/backend" && node dist/core/db/migrate.js)

PREVIOUS="$(readlink "$APP_DIR/current" 2>/dev/null || true)"

# worker-heavy exists from the release that writes large imports as a job (G7 stage 3); an older
# one writes them inside the API and would refuse `--queues=imports`
HEAVY_MARK=backend/dist/modules/imports/commit/import-commit.job.js
# The realtime process exists from G7 stage 4; an older release serves sockets inside the API,
# where nginx's backup upstream finds them
REALTIME_MARK=backend/dist/realtime.js

switch_to() {
  ln -sfn "$1" "$APP_DIR/current.next"
  mv -Tf "$APP_DIR/current.next" "$APP_DIR/current"
  sudo /usr/bin/systemctl restart ga-crm-api
  if [[ -f "$1/$REALTIME_MARK" ]]; then
    sudo /usr/bin/systemctl restart ga-crm-realtime
  else
    sudo /usr/bin/systemctl stop ga-crm-realtime
  fi
  # A release from before the worker runs its timers inside the API, so the worker stops
  if [[ -f "$1/backend/dist/worker.js" ]]; then
    sudo /usr/bin/systemctl restart ga-crm-worker
  else
    sudo /usr/bin/systemctl stop ga-crm-worker
  fi
  if [[ -f "$1/$HEAVY_MARK" ]]; then
    sudo /usr/bin/systemctl restart ga-crm-worker-heavy
  else
    sudo /usr/bin/systemctl stop ga-crm-worker-heavy
  fi
}

answers() {
  for _ in $(seq 1 30); do
    if curl -fsS -m 3 "$1" >/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}

# The API, and the realtime process when the release has one (it answers GET /health and nothing else)
healthy() {
  answers "http://127.0.0.1:$API_PORT/api/v1/health" || return 1
  [[ -f "$APP_DIR/current/$REALTIME_MARK" ]] || return 0
  answers "http://127.0.0.1:$REALTIME_PORT/health"
}

# A worker has no port: it is up when systemd keeps it running for ten seconds in a row
worker_up() {
  local units=()
  [[ -f "$APP_DIR/current/backend/dist/worker.js" ]] && units+=(ga-crm-worker)
  [[ -f "$APP_DIR/current/$HEAVY_MARK" ]] && units+=(ga-crm-worker-heavy)
  [[ ${#units[@]} -gt 0 ]] || return 0
  for _ in $(seq 1 10); do
    # One at a time: with several units, is-active succeeds when any of them runs
    for unit in "${units[@]}"; do
      systemctl is-active --quiet "$unit" || return 1
    done
    sleep 1
  done
}

log "Switching to $(basename "$RELEASE")"
switch_to "$RELEASE"
if ! healthy || ! worker_up; then
  sudo /usr/bin/journalctl -u ga-crm-api -n 40 --no-pager || true
  sudo /usr/bin/journalctl -u ga-crm-realtime -n 40 --no-pager || true
  sudo /usr/bin/journalctl -u ga-crm-worker -n 40 --no-pager || true
  sudo /usr/bin/journalctl -u ga-crm-worker-heavy -n 40 --no-pager || true
  if [[ -n "$PREVIOUS" && -d "$PREVIOUS" ]]; then
    log "Health check failed; going back to $(basename "$PREVIOUS")"
    switch_to "$PREVIOUS"
    { healthy && worker_up; } || fail "the previous release does not start either"
  fi
  fail "the API (http://127.0.0.1:$API_PORT/api/v1/health) or the realtime process (http://127.0.0.1:$REALTIME_PORT/health) did not answer, or a worker did not stay up"
fi

log "Cleaning up"
# Archives of deploys that stopped before unpacking
find "$APP_DIR/incoming" -name '*.tgz' -mtime +7 -delete
# Newest first; keep a few for a manual rollback, and never the live one
LIVE="$(readlink -f "$APP_DIR/current")"
ls -1dt "$APP_DIR"/releases/*/ | tail -n +"$((KEEP_RELEASES + 1))" | while read -r old; do
  [[ "$(readlink -f "$old")" == "$LIVE" ]] || rm -rf "$old"
done

log "Deployed $SHA"
