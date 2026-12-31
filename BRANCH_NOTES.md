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
