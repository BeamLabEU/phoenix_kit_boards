# Claude Review — everything since v0.9.0 (PR #18, issue #17, lock refreshes)

**Scope:** `v0.9.0..25facf6`, the whole unreleased range before the 0.10.0
release: `e18a049` (inline scripts take the page's CSP nonce from core,
issue #17), PR #18 (`ae6059d`, `060e1cf`, merged as `059ec1b`: db_connection
2.10.3 and mdex 0.15.0 for security advisories), `4429540` (Vibe's review
fixes), `dfa3830` / `d8a6bdd` / `25facf6` (lock refreshes, which brought in
core 3.11.0).
**Authors:** Tymofii Shapovalov (PR #18), Dmitri Don (the rest)
**Reviewer:** Claude (Opus 5.5)
**Date:** 2026-12-06

Read after `GPT_REVIEW.md` and `VIBE_REVIEW.md` in this directory, which
cover the same range up to `4429540`; their findings are not repeated.

---

## Verdict

Sound, and ready to release once the core floor is raised. The lock already
resolved core 3.11.0, but `mix.exs` still admitted 3.7.0, so the feature
detection in `Web.CSP` protected against cores the module was never tested
on. Raising the floor to 3.11.0, as asked, makes that guard dead code, and
it is removed. No behavioural bugs were found in the CSP code itself.

## What was checked

- **`Web.CSP` against core 3.11.0's `PhoenixKitWeb.CSP`.** `nonce/1` reads
  the process dictionary, which core's integration plug fills for the dead
  render and core's `on_mount` fills from the live session. Every call site
  runs in the process that has it: `BoardsPanel.update/2` in the host's
  LiveView, `BoardLive.render/1` and `RuntimeHooks.scripts/1` in the board's
  own LiveView. Both board routes are in core's live sessions, which carry
  the nonces. The panel in a host session without core's `on_mount` gets no
  nonce after connect. That limitation is documented in `AGENTS.md` and the
  panel docs, and `script_nonce` remains the way out.
- **Escaping.** The nonce goes into the shim through `Jason.encode!` and
  into the attribute through HEEx, so neither path can render `nonce=""`
  (`script_nonce/1` turns an empty string into a fallback, and
  `nonce/1` turns core's `""` into `nil`).
- **`test/csp_inline_tags_test.exs`** fails when a nonce is missing from
  `lib/` and from the JS bundles. Vibe's tightening, which requires
  `CSP.script_nonce(` in code rather than in a comment, holds.
- **The dependency bumps** (`v0.9.0..HEAD -- mix.lock`): core 3.7.0 → 3.11.0,
  etcher 0.29.1 → 0.31.0, fresco 0.17.0 → 0.17.1, ecto/ecto_sql 3.15,
  db_connection 2.10.3 and mdex 0.15.1 (advisories), and patch-level updates.
  etcher 0.30 and 0.31 only add features. The new `:dimension_chain` tool is
  opt-in, so the board's tool list is unaffected. Core 3.11.0 requires
  `fresco >= 0.17.1` and `etcher >= 0.29.4`, which is stricter than this
  module's own pins, so those pins stay as they are.
  `mix hex.outdated` reports everything up to date.
- **New core components clashing with ours** (umbrella `AGENTS.md`, rule 6).
  The build compiles with `--warnings-as-errors` against 3.11.0, so there
  are no clashes.

## Findings

### IMPROVEMENT - MEDIUM (fixed) — core floor below what the module is built for

`mix.exs` pinned `phoenix_kit >= 3.7.0`, the lock resolved 3.11.0, and
nothing ran against 3.7–3.10. `Web.CSP` worked around the gap with
`Code.ensure_loaded?` / `function_exported?` and
`@compile {:no_warn_undefined, PhoenixKitWeb.CSP}`, so the CSP fallback had
two code paths and only one of them was tested.

Fix: the floor is now `>= 3.11.0 and < 4.0.0`. `Web.CSP.nonce/1` calls
`PhoenixKitWeb.CSP.nonce/1` directly and keeps only the empty-string
normalisation. The `mix.exs` comment, `README.md` requirements and both
`AGENTS.md` entries now give the floor and the reason for it (`PhoenixKitWeb.CSP`
arrived in 3.10.0). Hosts on core 3.7–3.10 stay on boards 0.9.0, so this is
a minor release.

### TEST - LOW (fixed) — the fallback test had a branch for the missing module

`runtime_hooks_test.exs` asserted the core fallback only
`if Code.ensure_loaded?(PhoenixKitWeb.CSP)`, else something weaker, and
carried its own `no_warn_undefined`. Both are gone. Two tests were added to
cover what the old one did not:

- with neither a host nonce nor core's nonce, no `<script>` tag carries the
  attribute and the shim gets `var NONCE = null;`. The tags are checked
  rather than the whole HTML, because the shim's own comment mentions
  `nonce={...}`.
- an empty host nonce falls through to core's nonce (`script_nonce("") ==
  "c0re"`) and never renders `nonce=""`. The old test compared two values
  that are both `nil` when no core nonce is set, so it could not fail.

### NITPICK (not changed) — the shim does not escape `</script>`

`Jason.encode!` does not escape `/`, so a nonce containing `</script>`
would end the shim's script early. Nonces come from the host's own plug,
are base64 in practice, and an attacker who controls them already controls
the policy. Not worth an `escape: :html_safe` here.

## Gate

- `mix precommit` (compile `--warnings-as-errors`, `deps.unlock
  --check-unused`, `hex.audit`, format, `credo --strict`, dialyzer): passed.
- `mix test` against `postgres-test`: 474 tests, 0 failures, **0 excluded**
  (the integration tests ran).
- `node --test test/js/*.js`: 13/13.
