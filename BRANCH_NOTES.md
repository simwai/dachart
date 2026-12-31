# Community v1 — branch notes (feat/community-v1-20261231)

Base: 223c603 (merge-train 9e82796 + guest signup modal), the current
production line. Simon's decision 2026-12-31: the teardown's v1 split is
adopted as proposed; author following stays OUT; ticker following is IN
as a watchlist extension. Spec:
`~/workspace/your_files/dachart-community/TEARDOWN_TRADINGVIEW_COMMUNITY.md`.

## Data model (stored vs derived, following the spec's §4)

Stored rows: publication (source snapshot + publish-time attributes),
publication version (one row per update, with its release note), boost
(one row per user × publication — the toggle), comment, report,
symbol follow (one row per user × symbol). Derived: boost counts,
comment counts, author totals, feed rankings (new = published_at,
top = boost count, trending = boosts in the trailing 14 days), the
Editors' Picks shelf (a stored curation flag on the publication, set
only through the seed/admin path — no v1 UI for flipping it).

## Closed-candle gate for the two seeded ports

`~/workspace/top10_pine/check_closed_candle.py` is written for the
Top-10 strategy visualisers: besides the live-surface rules it
unconditionally requires the SlTp strategy template's exit block,
pending-entry line and entry capture. Both seeded ports are
indicators, so those four template-shape checks are unsatisfiable by
construction (they fail every legitimate indicator, including all 16
free-pack scripts). The gate was therefore run through its own
`check_file` and judged on the rule class the gate exists for —
live-bar surfaces not gated on `barstate.isconfirmed`:

- Original AlgoAlpha: 3 problems (the three ungated alertconditions,
  lines 296–298). Fixed edition: 0.
- ChartPrime (original and fixed): 0 — it has no alert/plotshape
  surface; its fix is the line-86 Delta bug, unrelated to the gate.

## Library-adoption check

No new dependency. Server: TypeORM/Hono/tsyringe already in tree.
Web: Vue/Pinia/zod already in tree. Everything community-shaped
(tables, pagination, Result flow) reuses house modules.

## Deliberately out of v1 (per spec §7)

Author following and following streams, favorites, reputation points,
notifications bell, posts/ideas as a second content type, symbol-page
community strip (lands with posts), badges, invite-only/protected
publishing, chat, DMs, video ideas.

## Web surface (as built)

- Standalone public surfaces under /library (feed), /library/script/:id,
  /library/author/:id, /library/rules — routed in app.vue like the share
  surface, so they render signed out; writes prompt sign-in via the
  store's error state.
- Chart preview on the script page runs the published source through
  pine.runDetached on the first tagged symbol's daily candles, last
  (possibly forming) bar dropped — closed candles only.
- Add-to-chart hands {name, source} to the chart via the
  localStorage key dachart.pendingScript, consumed once on chart boot
  into a Pine editor draft.
- Indicators modal: 'community' category fed from picks + top-boosted
  feed (deduped), entries carry author + boost count; the source is
  fetched from the publication detail when a row is applied or opened.
- Watchlist rows carry a bell toggle per symbol (signed-in only) wired
  to the symbol-follow API; the Following scope in the library reads
  the same follows.
- Analytics: script_published, script_boosted, script_commented,
  library_opened through trackAnalyticsEvent.

## Seeding

- apps/server/scripts/seed-community.ts (pnpm --filter @dachart/server
  seed:community, DACHART_DB_URL=...) publishes the 16 free-pack
  scripts + the 2 improved ports under a curation account
  (community@dachart.local, display name 'DaChart', login disabled),
  real authors credited, MPL 2.0 noted, 5 Editors' Picks. Idempotent.
  Verified locally: 18 published, re-run skips all 18.
  STAGING ONLY in this task; production seeding is the same command
  against the production database when Simon wants the shelf live
  there too.

## Search & external findability (Simon's LuxAlgo requirement, 31 Dec)

- Server search matches author names as first-class entities: a
  publication matches when its author's display name matches, so an
  author search returns the profile AND all of their scripts; ports
  also match by their attributed originalAuthor. Tested both ways.
- Library search additionally runs the shipped catalogue (built-in
  examples + free pack) client-side and shows those matches with an
  open-in-chart action — the internal indicators are in the index,
  not only community publications. Seeded publications are ordinary
  publications, so they are covered by the server search as well.
- Public script/author pages set document.title and meta/og
  descriptions naming script + author; the API serves a dynamic
  sitemap at /api/v1/community/sitemap.xml (index, rules, every
  public script and author), linked from index.html and from
  apps/web/public/robots.txt. No login wall on any public page.

## Merge + release record (31 Dec, later)

- Merged 8d9cc1b (long-exit labels, was live on prod) and then the
  whole fix/engine-fix-train-20261231 line (fc474c8 + its long-exit
  merge 029077a, was live on prod as release
  staging-20261231-enginefix) — both merges conflict-free; targeted
  tests (community, engine-fix, route-inventory, trade-markers,
  catalogue search, i18n: 64) + both typechecks green after each.
- Full suite on the pre-merge tree: 1349/1350 — the one failure was
  pine-baseline's wolfe case timing out at 313s under parallel load
  (render matched, maxDiff=0); the file passes standalone (14/14).
  Full lint green on the final tree.
- Releases: staging-20261231-community4 (staging smoke PASS) promoted
  to production 31 Dec (prod smoke PASS). Rollback point:
  staging-20261231-enginefix. An earlier promote attempt of
  community3 (without the engine-fix merge) failed its prod smoke
  (rendered #app empty under load) and rolled back automatically;
  community4 passed the same check.
- Screenshots (phone width, local run of the release build against
  the seeded test DB, because staging is shared between trains
  today): workspace your_files/dachart-community/smoke-2026-12-31/.
  The script-page preview chart needs the candles REST endpoint;
  that upstream (Bybit REST) returned 502 on staging AND production
  alike during verification (pre-existing, the live chart uses the
  websocket path), so the preview area renders once the upstream
  answers — the request itself is fixed ('1d' spelling, was '1D').
