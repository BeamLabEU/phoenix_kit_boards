# Vibe Review — PR #18 + the post-#16 changes

**Title:** Update db_connection to 2.10.3 and mdex to 0.15.0 (security
advisories) — plus everything merged after the #15/#16 reviews:
`e18a049` (inline scripts take the page's CSP nonce from core, #17),
`dfa3830` / `d8a6bdd` (lib upgrades), `ab31adb` (bump to 0.9.0).
**Author:** Tymofii Shapovalov (timujinne, PR #18), Dmitri Don (the rest)
**Merged:** 2026-12-01, into `main` (merge commit `059ec1b`; PR commits
`ae6059d`, `060e1cf`)
**Reviewer:** Mistral Vibe
**Date:** 2026-12-01

---

## Verdict

PR #18 itself is clean — lock-only, and the merge correctly kept `main`'s
lock. The CSP-nonce work in `e18a049` is sound: I verified the feature-detect
against core's actual `PhoenixKitWeb.CSP` and the claim that some supported
cores lack it is true (the module is new in core **3.10.0**, while the pin
still admits 3.7.0–3.9.x). One real flake found and fixed: the export hook's
JS test asserted on wall-clock readiness and failed under parallel
`node --test` runs on a loaded box.

---

## Findings

### FLAKY TEST - HIGH (fixed) — `test/js/panel_export_test.js` raced the wall clock

The hook under test waits for the Etcher layer with a 100 ms poll and two
`requestAnimationFrame`s; the test made readiness wall-clock
(`readyAt = Date.now() + layerReadyAfter`) and asserted after fixed sleeps
(`tick(100)` / `tick(20)`). Under `node --test test/js/*.js` (files run in
parallel) on a loaded box the sleeps slip past `readyAt`, or the hook's
four timer hops have not run yet — observed: 2/2 parallel runs failed at the
filename-cleaning assert (`actual: []`), 4/6 runs failed when the file was
run 6× concurrently with CPU burners, while serial runs always passed.

Fix: readiness is now a flag the test flips (`w.state.ready`), never the
clock, and every positive assertion waits through an `until(cond)` helper
with a 10 s deadline instead of a fixed sleep. Negative assertions are
deterministic by construction (with `ready = false` the hook cannot start).
Verified: 3/3 parallel full-suite runs and 8/8 concurrent instances under
CPU burners pass (13/13).

### NITPICK - MEDIUM (fixed) — the CSP lint's nonce-resolution check read raw source

`test/csp_inline_tags_test.exs` exempted an inline tag when the file merely
*contained* the string `CSP.script_nonce(` — a mention in a doc heredoc or a
comment would have satisfied it. The check now runs over the markup-stripped
source (docs/HEEx comments/`#` lines blanked), so the resolution must be in
real code. The scan still sees exactly the five inline tags (board page 1,
panel 3, runtime hooks 1), all in files that resolve through
`CSP.script_nonce/1`.

### Checked, no findings

- **PR #18 is lock-only and the merge resolution is right.** The PR branch
  (`060e1cf`) moved db_connection 2.10.2 → 2.10.3, mdex 0.14.8 → 0.15.0,
  mdex_native 0.3.3 → 0.3.5, lazy_html 0.1.15 → 0.1.16. `d8a6bdd` on `main`
  already carried all four byte for byte; taking the PR's lock would have
  downgraded 14 other packages (phoenix_kit, ecto, etcher, …). The merge
  (`059ec1b`) kept `main`'s lock — `git diff d8a6bdd 059ec1b -- mix.lock` is
  empty and the current lock has 2.10.3 / 0.15.0 / 0.3.5 / 0.1.16. mdex 0.15.0
  drops the deprecated `~m` sigil; no call site in `lib/` uses it, and the
  locked mdex_native 0.3.5 satisfies mdex's `>= 0.3.4`.
- **The other lock commits are pure upgrades within the declared
  requirements** (`mix.exs` deps unchanged except the version bump):
  `dfa3830` (ex_aws 2.8.1, ex_aws_s3 2.6.0, lazy_html 0.1.15, mdex 0.14.8,
  phoenix_kit 3.8.0) and `d8a6bdd` (db_connection 2.10.3, ecto(_sql) 3.15.0,
  eqrcode 0.3.0, etcher 0.29.3, fresco 0.17.1, h2 0.19.1, hackney 4.12.5,
  leaf 0.13.7, mdex 0.15.0, phoenix_kit 3.10.0, phoenix_kit_templates 0.2.6,
  wax_ 0.7.1, webtransport 0.5.14). Locked etcher 0.29.3 satisfies `~> 0.28`
  and fresco 0.17.1 satisfies `>= 0.17.0 and < 1.0.0`.
- **`PhoenixKitBoards.Web.CSP` (new in `e18a049`) matches core's real API.**
  Core 3.10.0's `PhoenixKitWeb.CSP.nonce/1` reads the page's nonces from the
  process dictionary (`deps/phoenix_kit/lib/phoenix_kit_web/csp.ex:66`); the
  feature-detect (`Code.ensure_loaded?` + `function_exported?(:nonce, 1)`)
  returns `nil` on cores 3.7.0–3.9.x, which have no such module — core's own
  CHANGELOG dates the module to 3.10.0, so within the pin's `>= 3.7.0` range
  the detect is load-bearing, not decorative. Host-passed values still win
  (`script_nonce/1` guard), and `""` counts as none, so `nonce=""` is never
  rendered.
- **The fallback actually fires on the module's own pages.** Core mounts
  module routes (`route_module/0`) inside live sessions that carry
  `session: {PhoenixKitWeb.CSP, :live_session, []}` + `on_mount
  PhoenixKitWeb.CSP` (`deps/phoenix_kit/lib/phoenix_kit_web/integration.ex`),
  so the board page's connected render has the nonce in its process; the
  dead render is covered by the plug (`put_nonces` after the `:browser`
  pipeline). The panel in a *host* LiveView gets it only when the host's
  live session carries it — exactly what AGENTS.md now documents.
- **Every inline tag goes through the helper**: board page offline loader +
  `<RuntimeHooks.scripts>` (`board_live.ex:1497,1600`, via
  `assigns[:script_csp_nonce]`, a conn assign a host CSP plug can set),
  the panel's three runtime hooks (`boards_panel.ex:936,986,1042`, nonce
  resolved in `update/2` at line 228), and the shim's own
  `<script data-phx-runtime-hook>` (`runtime_hooks.ex:68`) — which also
  passes the nonce into the JS (`var NONCE = …`, JSON-encoded, applied to
  the bundle element it creates). The panel hook bodies are read from
  `priv/static/assets/boards_panel_*.js` at compile time
  (`@external_resource`), so the JS lint covers them too.
- **Version bump is consistent**: `@version "0.9.0"` in `mix.exs`,
  `version/0` → `"0.9.0"` in `lib/phoenix_kit_boards.ex`, `docs.source_ref`
  `"v0.9.0"`, tag `v0.9.0` exists; CHANGELOG has `## 0.9.0 - 2026-11-23`
  plus an `## Unreleased` section for the CSP change.

## Gate

- `mix test`: **473 tests, 0 failures** (integration included; PostgreSQL on
  `postgres-test`).
- `node --test test/js/*.js`: **13/13 pass**, 3/3 parallel runs after the
  flake fix (was 12/13 failing `panel_export_test.js` before).
- `mix format` clean; `mix precommit` **EXIT=0** — compile
  `--warnings-as-errors`, `deps.unlock --check-unused`, `hex.audit`,
  `format --check-formatted`, credo --strict (824 mods/funs, no issues),
  dialyzer (0 errors) — all after the fixes above.
