#!/bin/bash
# DaChart smoke check. Runs against the nginx vhost (not the raw node port),
# so it proves the whole serving path, not just the process.
#
#   dachart-smoke.sh --target staging|prod [--public-only]
#
# staging: health, login with the seeded test user, one authenticated call,
#          headless-Chrome rendered-page check (app root mounted + STAGING
#          banner present), service log scan.
# prod:    public endpoints only (health + app shell). Never uses
#          credentials against production.
#
# Exit 0 = every check passed. First failure aborts with exit 1.
set -uo pipefail

TARGET=""
PUBLIC_ONLY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET="$2"; shift 2 ;;
    --public-only) PUBLIC_ONLY=1; shift ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

case "$TARGET" in
  staging)
    BASE="https://staging.dachart.investomatico.com"
    SERVICE="dachart-staging"
    ROOT="/var/www/dachart-staging"
    # Public DNS for the staging name is added by Simon separately; until
    # then (and harmlessly afterwards) resolve to server 1 directly. The
    # staging vhost currently has no public LE cert, hence -k locally.
    RESOLVE=(--resolve "staging.dachart.investomatico.com:443:217.154.68.174")
    CURL_INSECURE="-k"
    CHROME_RESOLVER=(--host-resolver-rules="MAP staging.dachart.investomatico.com 217.154.68.174" --ignore-certificate-errors)
    ;;
  prod)
    BASE="https://dachart.investomatico.com"
    SERVICE="dachart"
    ROOT="/var/www/dachart-app"
    RESOLVE=()
    CURL_INSECURE=""
    CHROME_RESOLVER=()
    PUBLIC_ONLY=1
    ;;
  *) echo "usage: $0 --target staging|prod [--public-only]" >&2; exit 2 ;;
esac

fail() { echo "SMOKE FAIL: $1" >&2; exit 1; }
pass() { echo "SMOKE OK: $1"; }

# 1. Service is up
systemctl is-active --quiet "$SERVICE" || fail "service $SERVICE is not active"
pass "service $SERVICE active"

# 2. Health endpoint, retried for up to 60 s (restart + migrations take time)
HEALTH=""
for i in $(seq 1 30); do
  HEALTH=$(curl -s $CURL_INSECURE "${RESOLVE[@]}" -w $'\n%{http_code}' "$BASE/api/v1/health" 2>/dev/null || true)
  [ "$(echo "$HEALTH" | tail -1)" = "200" ] && break
  sleep 2
done
[ "$(echo "$HEALTH" | tail -1)" = "200" ] || fail "health endpoint did not return 200 within 60s"
echo "$HEALTH" | head -1 | grep -q '"status":"ok"' || fail "health body is not {\"status\":\"ok\"}: $(echo "$HEALTH" | head -1)"
pass "GET /api/v1/health -> 200 {status: ok}"

if [ "$PUBLIC_ONLY" -eq 0 ]; then
  # 3. Login with the seeded staging test user (credentials live only in the
  #    target env file; they are read here, never printed)
  TEST_EMAIL=$(grep '^STAGING_TEST_EMAIL=' "$ROOT/dachart.env" | cut -d= -f2-)
  TEST_PASSWORD=$(grep '^STAGING_TEST_PASSWORD=' "$ROOT/dachart.env" | cut -d= -f2-)
  [ -n "$TEST_EMAIL" ] && [ -n "$TEST_PASSWORD" ] || fail "staging test user not configured in $ROOT/dachart.env"
  LOGIN=$(curl -s $CURL_INSECURE "${RESOLVE[@]}" -w $'\n%{http_code}' -X POST "$BASE/api/v1/auth/login" \
    -H 'Content-Type: application/json' \
    -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\"}")
  [ "$(echo "$LOGIN" | tail -1)" = "200" ] || fail "login did not return 200 (got $(echo "$LOGIN" | tail -1))"
  TOKEN=$(echo "$LOGIN" | head -1 | jq -r '.accessToken // empty')
  [ -n "$TOKEN" ] || fail "login response has no accessToken"
  pass "POST /api/v1/auth/login -> 200, token issued"

  # 4. One authenticated API call
  CODE=$(curl -s $CURL_INSECURE "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' "$BASE/api/v1/layouts" \
    -H "Authorization: Bearer $TOKEN")
  [ "$CODE" = "200" ] || fail "authenticated GET /api/v1/layouts returned $CODE"
  pass "GET /api/v1/layouts (authenticated) -> 200"
fi

# 5. Rendered page: headless Chrome must mount the app root (a bare HTTP 200
#    on index.html does not prove the SPA boots)
CHROME_TMP=$(mktemp -d)
DOM=$(google-chrome --headless=new --disable-gpu --no-sandbox --disable-dev-shm-usage \
  --user-data-dir="$CHROME_TMP" "${CHROME_RESOLVER[@]}" \
  --virtual-time-budget=20000 --timeout=30000 --dump-dom "$BASE/app/" 2>/dev/null || true)
rm -rf "$CHROME_TMP"
[ -n "$DOM" ] || fail "headless Chrome returned no DOM for $BASE/app/"
echo "$DOM" | grep -q 'id="app"' || fail "rendered DOM has no #app root"
# The Vue app renders its shell into #app; an unmounted root stays empty
echo "$DOM" | grep -qE 'id="app"[^>]*>\s*<' || fail "rendered #app root is empty (SPA did not mount)"
if [ "$TARGET" = "staging" ]; then
  echo "$DOM" | grep -q 'STAGING — NOT PRODUCTION' || fail "STAGING banner missing in rendered page"
fi
pass "rendered page: #app mounted$([ "$TARGET" = staging ] && echo ', STAGING banner present')"

# 6. No errors in the journal for the CURRENT service invocation (a plain
#    time window would blame this release for a previous one's crash loop)
INV=$(systemctl show -p InvocationID --value "$SERVICE" 2>/dev/null || true)
if [ -n "$INV" ]; then
  ERRS=$(sudo -n journalctl _SYSTEMD_INVOCATION_ID="$INV" -p err --no-pager 2>/dev/null | grep -v '^-- ' || true)
  [ -z "$ERRS" ] || fail "journal for $SERVICE (current invocation) has error-priority lines"
  FATAL=$(sudo -n journalctl _SYSTEMD_INVOCATION_ID="$INV" --no-pager 2>/dev/null | grep -iE "ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|GLIBC_[0-9]|cannot open shared object" || true)
  [ -z "$FATAL" ] || fail "journal for $SERVICE shows a fatal startup pattern: $(echo "$FATAL" | head -1)"
fi
pass "journal scan: current $SERVICE invocation is error-free"

echo "SMOKE PASS ($TARGET)"
