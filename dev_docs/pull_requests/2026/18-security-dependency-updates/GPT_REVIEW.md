# Review of PR #18

The PR updates four Hex lock entries. Comparing its head (`060e1cf`) with its merge base (`e18a049`) identified the following changes.

| Package | Previous version | Reviewed version |
| --- | --- | --- |
| db_connection | 2.10.2 | 2.10.3 |
| mdex | 0.14.8 | 0.15.0 |
| mdex_native | 0.3.3 | 0.3.5 |
| lazy_html | 0.1.15 | 0.1.16 |

**Merge finding.** Commit `d8a6bdd` on `main` already contains all four entries byte for byte, including checksums and dependency requirements. Taking the PR's whole lockfile would downgrade 14 other packages, including PhoenixKit, Ecto, and Etcher. The merge retains the lockfile from `main`.

MDEx 0.15.0 removes the deprecated `~m` sigil. Boards has no call sites that use it. The locked `mdex_native` satisfies MDEx's updated minimum of 0.3.4.

**Validation.** `mix precommit` passed, including the Hex audit, strict Credo checks, and Dialyzer. With PostgreSQL connected, `mix test` passed all 473 tests. All 13 JavaScript test files also passed under `node --test test/js/*.js`.
