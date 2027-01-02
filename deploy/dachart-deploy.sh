#!/bin/bash
# DaChart deploy: build on server 1, prove on staging, promote the same
# release directory to production. Written after the 2026-12-29 incident in
# which a prebuilt better-sqlite3 binary (GLIBC_2.33+) reached production and
# the API could not start. Two rules make that class of failure structural:
#   1. better-sqlite3 is always compiled from source on this server, and
#   2. no release is activated unless the built binary loads here first
#      (the `check` gate below) and the target smoke check passes after.
#
# Usage:
#   dachart-deploy.sh build    <target> <source_dir> [release_id]
#   dachart-deploy.sh check    <release_dir>
#   dachart-deploy.sh activate <target> <release_id>
#   dachart-deploy.sh deploy   <target> <source_dir> [release_id]
#   dachart-deploy.sh promote  <release_id>     (staging release -> prod)
#   dachart-deploy.sh rollback <target>
#
# target: staging | prod
#   staging  /var/www/dachart-staging, service dachart-staging (current symlink)
#   prod     /var/www/dachart-app,     service dachart (unit WorkingDirectory)
#
# Run as user muse on server 1 (privileged steps go through sudo -n).
set -uo pipefail

NODE_HOME=/opt/plesk/node/22
export PATH="$NODE_HOME/bin:$PATH"
SERVER_GLIBC="GLIBC_2.31"   # Ubuntu 20.04 on server 1
TOOLS_DIR="$(cd "$(dirname "$0")" && pwd)"

target_config() {
  case "$1" in
    staging) ROOT=/var/www/dachart-staging; SERVICE=dachart-staging ;;
    prod)    ROOT=/var/www/dachart-app;     SERVICE=dachart ;;
    *) echo "unknown target: $1" >&2; exit 2 ;;
  esac
}

die() { echo "DEPLOY FAIL: $1" >&2; exit 1; }
info() { echo "==> $1"; }

# ---------------------------------------------------------------- check ----
# The hard gate. A release that fails here is never activated.
# check_native covers the binary only (used mid-build, before dist exists);
# cmd_check adds the built-server requirement (used before activation).
check_native() {
  local dir="$1"
  [ -d "$dir" ] || die "release dir not found: $dir"
  # The workspace installs with pnpm's hoisted linker, so the flat
  # dependency tree sits in the root node_modules as it did under npm;
  # readlink -f covers both a real directory and a store symlink.
  local bsq
  bsq=$(readlink -f "$dir/node_modules/better-sqlite3" 2>/dev/null || true)
  [ -n "$bsq" ] && [ -d "$bsq" ] || die "better-sqlite3 not found under node_modules in $dir"
  local node_file="$bsq/build/Release/better_sqlite3.node"
  [ -f "$node_file" ] || die "better-sqlite3 binary missing: $node_file"

  # The binary's newest required GLIBC symbol must exist on this server
  local max_glibc
  max_glibc=$(objdump -T "$node_file" | grep -oE 'GLIBC_[0-9]+\.[0-9]+' | sort -Vu | tail -1)
  if [ -n "$max_glibc" ] && [ "$max_glibc" != "$SERVER_GLIBC" ] && \
     [ "$(printf '%s\n%s\n' "$SERVER_GLIBC" "$max_glibc" | sort -V | tail -1)" = "$max_glibc" ]; then
    die "better-sqlite3 requires $max_glibc but this server has $SERVER_GLIBC — refusing release"
  fi

  # The binary must actually load and answer a query on this machine
  local out
  out=$(cd "$dir" && node -e "const db=require('better-sqlite3')(':memory:'); const r=db.prepare('SELECT 1+1 AS two').get(); if(!r || r.two!==2) process.exit(2); console.log('SQLITE_OK')" 2>&1) \
    || die "better-sqlite3 load check failed: $out"
  echo "$out" | grep -q 'SQLITE_OK' || die "better-sqlite3 load check gave unexpected output: $out"
  echo "CHECK OK: $dir (better-sqlite3 loads, max symbol $max_glibc <= $SERVER_GLIBC)"
}

cmd_check() {
  local dir="$1"
  [ -d "$dir" ] || die "release dir not found: $dir"
  [ -f "$dir/dist-server/server/main.js" ] || die "server build missing in $dir (dist-server/server/main.js)"
  check_native "$dir"
}

# ---------------------------------------------------------------- build ----
cmd_build() {
  local target="$1" source_dir="$2" release_id="${3:-$(date +%Y%m%d-%H%M)}"
  target_config "$target"
  [ -d "$source_dir" ] || die "source dir not found: $source_dir"
  local rel="$ROOT/releases/$release_id"
  [ -e "$rel" ] && die "release already exists: $rel"
  mkdir -p "$rel"

  info "copying source -> $rel"
  # Excludes are anchored to the transfer root (leading /): an unanchored
  # "data" would also drop apps/server/src/data/ and produce a broken
  # release. The workspace adds per-package node_modules and the shared
  # package's built dist/, which the build below regenerates.
  rsync -a \
    --exclude=/node_modules --exclude=/apps/*/node_modules --exclude=/packages/*/node_modules \
    --exclude=/.git --exclude=/dist --exclude=/dist-server --exclude=/packages/*/dist \
    --exclude=/data --exclude=/.cache --exclude=/.npm \
    "$source_dir"/ "$rel"/ || die "source copy failed"

  info "pnpm install (on server 1)"
  (
    cd "$rel" || exit 1
    export HOME="$ROOT"
    export HUSKY=0 CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
    # corepack runs the pnpm version pinned in package.json's
    # packageManager field, so the server installs with the same pnpm
    # that produced the committed lockfile. The store lives under the
    # target root (shared by its releases), and packages are copied out
    # of it rather than hardlinked: the better-sqlite3 rebuild below
    # compiles in place, and a copy keeps that inside this release.
    corepack pnpm install --frozen-lockfile --store-dir "$ROOT/.pnpm-store" \
      --package-import-method=copy
  ) || die "pnpm install failed"

  info "rebuilding better-sqlite3 from source (gcc-10/g++-10)"
  (
    BSQ_DIR=$(readlink -f "$rel/node_modules/better-sqlite3") || exit 1
    [ -d "$BSQ_DIR" ] || exit 1
    cd "$BSQ_DIR" || exit 1
    export HOME="$ROOT"
    export CC=gcc-10 CXX=g++-10
    # Remove every prebuilt artifact first so nothing prebuilt can survive;
    # then compile in place with npm's bundled node-gyp.
    rm -rf build prebuilds
    node "$NODE_HOME/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js" rebuild --release
  ) || die "better-sqlite3 source build failed"

  check_native "$rel"

  info "building web (base /app/) and server"
  (
    cd "$rel" || exit 1
    export HOME="$ROOT" COREPACK_ENABLE_DOWNLOAD_PROMPT=0
    corepack pnpm --filter @dachart/shared run build
    corepack pnpm --filter @dachart/server run build
    corepack pnpm --filter @dachart/web exec vite build --base=/app/
  ) || die "app build failed"
  [ -f "$rel/dist/index.html" ] || die "web build missing: $rel/dist/index.html"
  cmd_check "$rel"

  # Group-writable like the rest of the tree; the service reads as dachart
  sudo -n chown -R muse:dachart "$rel"
  find "$rel" -type d -exec chmod 2775 {} +
  find "$rel" -type f -exec chmod 664 {} +
  find "$rel" -path "*/node_modules/.bin/*" -type f -exec chmod 775 {} + 2>/dev/null || true

  echo "BUILD OK: $release_id ($rel)"
}

# ------------------------------------------------------------- activate ----
# Umami keeps one website entry per property, and staging has its own
# (its pageviews stay visible, apart from production). The release is
# built once with the production website id and promoted unchanged, so
# the staging webroot copy -- never the release directory itself -- gets
# the staging id rewritten into its shell after every sync. The app's
# analytics wrapper drops staging events as a second line of defence if
# this rewrite is ever missed.
UMAMI_PROD_WEBSITE_ID="7c897215-dc37-4a11-a384-149e29865b21"
UMAMI_STAGING_WEBSITE_ID="f69dd7bf-eb30-4138-a8c2-5af887ce9f9f"

apply_staging_umami_id() {
  # $1 = target, $2 = target root
  [ "$1" = "staging" ] || return 0
  local shell="$2/webroot/app/index.html"
  [ -f "$shell" ] || die "staging shell missing for Umami id rewrite: $shell"
  sed -i "s/$UMAMI_PROD_WEBSITE_ID/$UMAMI_STAGING_WEBSITE_ID/g" "$shell"
  grep -q "$UMAMI_STAGING_WEBSITE_ID" "$shell" \
    || die "Umami id rewrite failed on $shell (staging id not present after sed)"
  info "staging shell now reports to the staging Umami website"
}

sync_webroot() {
  # $1 = target root, $2 = release dir, $3 = release id (backup naming)
  local root="$1" rel="$2" id="$3"
  if [ -d "$root/webroot/app" ]; then
    sudo -n rm -rf "$root/webroot/app-backup-$id"
    sudo -n mv "$root/webroot/app" "$root/webroot/app-backup-$id"
  fi
  mkdir -p "$root/webroot/app"
  rsync -a "$rel/dist"/ "$root/webroot/app"/ || return 1
  sudo -n chown -R muse:dachart "$root/webroot/app"
  find "$root/webroot/app" -type d -exec chmod 2775 {} +
  find "$root/webroot/app" -type f -exec chmod 664 {} +
}

current_release() {  # echoes the currently active release id for a target root
  local root="$1"
  if [ -L "$root/current" ]; then
    basename "$(readlink "$root/current")"
  else
    # prod convention: the unit's WorkingDirectory names the release
    grep -oP 'WorkingDirectory=\K.*' /etc/systemd/system/dachart.service | xargs -r basename
  fi
}

set_active_release() {
  # $1 = target, $2 = root, $3 = service, $4 = release id
  local target="$1" root="$2" service="$3" id="$4" rel="$2/releases/$4"
  if [ "$target" = "staging" ]; then
    ln -sfn "$rel" "$root/current"
  else
    sudo -n sed -i "s|^WorkingDirectory=.*|WorkingDirectory=$rel|" /etc/systemd/system/dachart.service
    sudo -n systemctl daemon-reload
  fi
}

cmd_activate() {
  local target="$1" release_id="$2"
  target_config "$target"
  local rel="$ROOT/releases/$release_id"
  [ -d "$rel" ] || die "release not found: $rel"

  # Hard gate: re-check immediately before switching, every time
  cmd_check "$rel" || die "activation refused for $release_id (check failed)"

  local prev
  prev=$(current_release "$ROOT" || true)
  info "activating $release_id on $target (previous: ${prev:-none})"
  sync_webroot "$ROOT" "$rel" "$release_id" || die "webroot sync failed"
  apply_staging_umami_id "$target" "$ROOT"
  set_active_release "$target" "$ROOT" "$SERVICE" "$release_id"
  sudo -n systemctl restart "$SERVICE"

  if "$TOOLS_DIR/dachart-smoke.sh" --target "$target"; then
    echo "ACTIVATE OK: $target now runs $release_id"
  else
    echo "smoke failed for $release_id on $target — rolling back" >&2
    if [ -n "${prev:-}" ] && [ "$prev" != "$release_id" ] && [ -d "$ROOT/releases/$prev" ]; then
      sync_webroot "$ROOT" "$ROOT/releases/$prev" "$release_id-rollback"
      apply_staging_umami_id "$target" "$ROOT"
      set_active_release "$target" "$ROOT" "$SERVICE" "$prev"
      sudo -n systemctl restart "$SERVICE"
      echo "rolled back to $prev" >&2
    fi
    die "activation of $release_id on $target failed its smoke check"
  fi
}

# -------------------------------------------------------------- promote ----
cmd_promote() {
  local release_id="$1"
  local src="/var/www/dachart-staging/releases/$release_id"
  local dst="/var/www/dachart-app/releases/$release_id"
  [ -d "$src" ] || die "staging release not found: $src"
  [ -e "$dst" ] && die "prod release already exists: $dst"
  cmd_check "$src" || die "promotion refused (check failed on staging release)"
  info "promoting the same release directory $release_id staging -> prod"
  sudo -n cp -a "$src" "$dst"
  sudo -n chown -R muse:dachart "$dst"
  cmd_activate prod "$release_id"
}

# ------------------------------------------------------------- rollback ----
cmd_rollback() {
  local target="$1"
  target_config "$target"
  local cur prev
  cur=$(current_release "$ROOT" || true)
  prev=$(ls -1 "$ROOT/releases" | sort -r | grep -vx "${cur:-}" | head -1 || true)
  [ -n "$prev" ] || die "no previous release to roll back to on $target"
  info "rolling back $target: $cur -> $prev"
  cmd_activate "$target" "$prev"
}

# ----------------------------------------------------------------- main ----
CMD="${1:-}"; shift || true
case "$CMD" in
  build)    cmd_build "$@" ;;
  check)    cmd_check "$@" ;;
  activate) cmd_activate "$@" ;;
  deploy)   T="$1"; S="$2"; ID="${3:-$(date +%Y%m%d-%H%M)}"; cmd_build "$T" "$S" "$ID"; cmd_activate "$T" "$ID" ;;
  promote)  cmd_promote "$@" ;;
  rollback) cmd_rollback "$@" ;;
  *) sed -n '2,20p' "$0"; exit 2 ;;
esac
