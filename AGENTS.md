# AGENTS.md

This file provides guidance to AI agents when working with code in this repository.

## Project Overview

PhoenixKitBoards — a PhoenixKit plugin module providing collaborative
infinite-canvas **boards**. An admin creates a board from the sidebar and opens
it: an infinite [Fresco](https://hex.pm/packages/fresco) canvas with the
[Etcher](https://hex.pm/packages/etcher) drawing layer (shapes, text, images).
Everyone on the same board sees each other's edits, cursors, and presence in
real time. One board = one row in `phoenix_kit_boards`, its `Fresco.Canvas`
document serialized into the `data` jsonb column.

Two things deliberately do *not* live in that column: a pasted image is
uploaded to PhoenixKit's Storage module and the shape keeps its URL, and a
pasted URL is unfurled server-side into a preview card that goes through the
same upload path. Both exist because the whole annotation list is re-emitted
on every edit — see "Images and links" below.

Implements the `PhoenixKit.Module` behaviour for auto-discovery — the host app
adds the dep and enables the module; the sidebar tab, routes, permission, CSS,
and JS all wire up with no host configuration.

## Common Commands

```bash
mix deps.get                # Install dependencies
mix test                    # Run all tests (no database required)
mix test test/phoenix_kit_boards_test.exs
mix format                  # Format code
mix credo --strict          # Lint / code quality
mix dialyzer                # Static type checking
mix precommit               # compile --warnings-as-errors + deps.unlock check + hex.audit + quality.ci
mix quality                 # format + credo --strict + dialyzer
mix quality.ci              # format --check-formatted + credo --strict + dialyzer
```

## Dependencies

This is a **library** (not a standalone Phoenix app) — no `config/`, endpoint,
or router of its own.

- `phoenix_kit` (`>= 3.13.0 and < 4.0.0`) — Module behaviour, Settings, RepoHelper, Dashboard tabs, `Utils.Routes`, `SchemaPrefix`, `Modules.Storage` for image uploads, `PhoenixKit.Offline` (the offline switch and service worker boards wire in) and `PhoenixKitWeb.CSP` (the page's nonce for the inline scripts), both called unguarded
- `phoenix_live_view` (`~> 1.1`) — the two admin LiveViews
- `gettext` (`~> 1.0`) — `PhoenixKitBoards.Gettext`, the backend that translates the
  permission labels in the admin matrix
- `fresco` (`>= 0.17.0 and < 1.0.0`) — the infinite-canvas engine and `Fresco.Canvas` document
- `etcher` (`~> 0.28`) — the annotation/drawing layer over the canvas
- `req` (`~> 0.5`) — fetches the page behind a pasted link
- `floki` (`>= 0.34.0`) — reads its OpenGraph tags
- `open_fresco` (`~> 0.2`) — lays the preview card out and emits it as SVG
- `lazy_html` (test only)

`fresco` / `etcher` are deliberately tighter than core's pins, because this
module calls things core never does and an older release would degrade rather
than fail — `setImageUploader` / `setLinkUnfurler` (0.10), `onShapesMoving` /
`toolBadge` (0.11), `onDrawing` / `applyDrawing` (etcher 0.18), and a second
finger that pinches rather than feeding the stroke (fresco 0.13.1), PDF export and
the viewer's bar nav (fresco 0.16, etcher 0.25). Narrower is still compatible — a two-part `~>` runs to the
next major, so core admits everything this asks for. **Core loading the JS is
also why this module needs no host JS setup:** `fresco.js` and `etcher.js` are
already there, so `<Fresco.canvas>` and `<Etcher.layer>` work out of the box.

`open_fresco` can rasterise to PNG through an optional `:resvg` NIF or a CLI
on PATH, but this module never asks it to — cards are emitted as SVG and the
browser rasterises them. **Do not add a rasterizer requirement**; see the
`PhoenixKitBoards.LinkPreview` moduledoc for why that path was rejected.

## Local cross-repo development

`phoenix_kit`, `fresco`, and `etcher` resolve from Hex by default. Export
`<APP>_PATH` to swap any of them for a local `path:` + `override: true` dep at
resolve time:

```bash
PHOENIX_KIT_PATH=../phoenix_kit FRESCO_PATH=../fresco mix test
```

Unset = the published pin, so `mix hex.publish` and CI are unaffected.
Implemented via `pk_dep/3` in `mix.exs` — never hand-edit a path dep in.

## Architecture

### Key modules

- **`PhoenixKitBoards`** (`lib/phoenix_kit_boards.ex`) — the `PhoenixKit.Module`
  facade: module key/name, enable/disable, permission metadata, admin tab,
  `route_module/0`, `migration_module/0`, `css_sources/0`, `js_sources/0`.
- **`PhoenixKitBoards.Boards`** (`boards.ex`) — the context. Board CRUD against
  the host repo via `PhoenixKit.RepoHelper.repo()`, canvas load/save into the
  `data` column, and the annotation-list helpers the collaboration layer uses.
- **`PhoenixKitBoards.Board`** (`board.ex`) — the Ecto schema: a board optionally
  belongs to a place (`scope_type` + `scope_id`, both or neither), is `private`
  (creator only) or `shared`, and is `canvas` or `quick` (made by quick capture).
- **`PhoenixKitBoards.Access`** (`access.ex`) — who may open a board / act in a
  place. Two permission keys: the base **`boards`** is the user's and
  **`boards.manage`** the admin's. A holder of `boards.manage` (`admin?/1`) opens
  anything and is never run past the hook. Anyone else needs the base key
  (`Scope.can?/2`, which includes `boards_enabled`) **and** the module's rule
  (private is the creator's) **and** the host's `:authorize` hook, which **fails
  closed**; without the base key the hook is not asked. The session's `Scope` is
  an optional last argument and is built from the user (`Scope.for_user/1`) when
  not given, so a plain map holds nothing. A board with no place opens for
  `boards.manage` only, and lists ask `can_list?/3`, which applies the same rule —
  a list must not show what the board page will not open.
- **`PhoenixKitBoards.MediaFolders`** (`media_folders.ex`) — one media folder per
  board, on core's `ResourceFolders` convention. The *parent* is decided when the
  board is created and kept in `folder_parent_uuid` (the root is stored as the
  nil uuid, because NULL means "never resolved"); the board's own folder is made
  lazily by the first upload. Read its moduledoc before touching it.
- **`PhoenixKitBoards.Uploads`** (`uploads.ex`) — stores a file and files it into
  the board's folder. **Filing never fails an upload.** `BoardLive` and quick
  capture share it.
- **`PhoenixKitBoards.Quick`** (`quick.ex`) — a board from nothing, a note or an image;
  builds the shapes with the structure the editor writes, sized for the 12000 ×
  8000 canvas a board starts with.
- **`Web.BoardsPanel`** / **`Web.Components`** — the drop-in widget (a
  `LiveComponent` and its function-component wrapper): a grid of square tiles,
  one per board, plus a last tile of the same size that makes one (big **+** =
  empty canvas that opens, **Text** / **Image** = a canvas with the note or picture
  already on it, which stays on the page). With no boards the new-board tile is
  alone and centred. In the grid the tile's two small buttons are icon-only so it
  stays square. Every event re-checks the board against the widget's own place and
  the user; the browser's ids are never trusted. It refreshes on a timer because a
  component cannot attach `handle_info` hooks — **do not subscribe the host's
  process to PubSub from the component**: a host `handle_info` with no catch-all
  would crash. It deliberately does not manage places/projects — the host chooses
  `scope`.

### Permissions

`permission_metadata/0` declares `sub_permissions: [manage]`; the labels go through
`PhoenixKitBoards.Gettext` (pinned by `translatable_labels/0`, the way
`phoenix_kit_dashboards` does it). The `/admin/boards` tab is
`permission: "boards.manage"`, but core cannot tie a `route_module/0` route to a
sub-key (the router checks the base key only), so `Web.IndexLive` and `Web.BoardLive`
on the `:show` action ask `Access.admin?/1` themselves and redirect to the admin home
with a flash. The route's module key is the base `boards` key, so core's scope
refresh stays on the page when `boards.manage` is taken away and `boards` remains.
Both pages export `phoenix_kit_scope_changed/1` and leave in that callback.
`/dashboard/boards/:id` (`:user`) is the user side: `Access.can_open?/3`.

`migrate_legacy/0` grants `boards.manage` once to every role holding `boards`, then
sets the `boards_manage_backfilled` setting (`"true"`, module `"boards"`). That name is a
**contract** — a host that grants the keys in its own migration reads it. A failed
pass leaves it unset and runs again on the next boot; a role granted `boards` later
gets only the narrow meaning. Core runs it only for an enabled module, so a site that
enables Boards later gets the grant at that first boot, for every role holding `boards`
then. Breaking change for hosts: users with no `boards` key
lose the widget and the board page (they used to need nothing).

### Routes

| Path | LiveView | Action |
|------|----------|--------|
| `/admin/boards` | `Web.IndexLive` | `:index` |
| `/admin/boards/:id` | `Web.BoardLive` | `:show` |
| `/dashboard/boards/:id` | `Web.BoardLive` | `:user` |

The `:user` route is generated by core from `user_dashboard_tabs/0` (a hidden tab
with a `live_view`), inside the authenticated `live_session`. On it `BoardLive`
asks `Access.can_open?/3` and answers one "Board not found." for both missing and
forbidden. Pages that embed the panel are in *other* live_sessions, so links to
it and redirects back are plain (`href`, `redirect`) — `navigate` would be refused
and logged. The hooks bundle route sits in the admin scope but has no plug-level
auth, so non-admins can load it.

Both a localized (`/:locale/admin/...`) and a non-localized set are defined, as
PhoenixKit requires. **Each route needs a unique `:as`** — hence the
`_localized` suffixes in `routes.ex`. The admin tab carries no `:live_view`
because this is a multi-page module (routes come from `route_module/0`); the
tab is the sidebar entry and active-state anchor only, matched by `:prefix`.

### Database table

**`phoenix_kit_boards`** — one row per board.

- `uuid` (UUIDv7 primary key), `name` (string, required, 1–200 chars)
- `data` (jsonb, not null) — the serialized `Fresco.Canvas` document, including
  `extensions.etcher` with the annotation list
- `created_by` (binary_id, optional)
- `scope_type` / `scope_id` — the place the board belongs to (both or neither;
  `scope_type` is `^[a-z][a-z0-9_]*$`)
- `visibility` (`private` | `shared`, default `shared`), `kind` (`canvas` | `quick`)
- `folder_uuid` (the board's media folder), `folder_parent_uuid` (where it goes)
- `preview` (jsonb: first text, first image URL, shape count — written on every
  save, read by lists), `pinned_at`, `archived_at`
- `inserted_at` / `updated_at` (`:utc_datetime_usec`)

This is the only table. Lists of a place's boards are served by
`Boards.list_for_scope/3`, which applies the visibility rule; the save path
announces `{:boards_scope_changed, board_uuid}` on `Boards.scope_topic/1` — never
a name, so a private board does not leak — and only when `preview` changed.

### Collaboration protocol

All real-time traffic for a board rides one PubSub topic:
`"phoenix_kit_boards:<board_uuid>"`. Messages, all tagged with the sender's
`self()` so senders can ignore their own:

| Message | Meaning |
|---------|---------|
| `{:board_delta, delta, from}` | A stored edit changed the annotation list |
| `{:board_join, peer, from}` | A newcomer arrived |
| `{:board_hello, peer, from}` | Reply to a join, so the newcomer learns about existing viewers |
| `{:board_leave, peer_id}` | A viewer disconnected (sent from `terminate/2`) |
| `{:board_cursor, id, x, y, meta, from}` | A pointer moved, in **canvas** coordinates |
| `{:board_media, uuid, action, position, from}` | Shared playback (play/pause/seek) |
| `:board_access_changed` | Recheck access after visibility changes or deletion (no sender to exclude) |

Cursors, in-flight drags and in-progress strokes (`"drawing"` / `"drawn"`, keyed by sender, ghosts that no edit replaces — the client retires one on `drawn` or after `GHOST_TTL_MS` of silence) also have an optional ephemeral channel
(`BoardSocket` / `BoardChannel`) so they do not queue behind LiveView work.
The LiveView path is the fallback when the host has not mounted the socket.
Channel tokens include the issuing LiveView PID; the channel monitors it and
closes when that authorized page ends. A remount's token replaces the old
connection. User board pages recheck access before durable events, received
annotations and deferred image storage, and every five seconds while idle.

**Echo suppression is server-side**, via `when from == self()` guards on each
`handle_info/2` clause. Editing re-emits the *entire* annotation list
(`etcher:annotations-changed`); the LiveView diffs it against the list it last
held, applies that change to the stored row under a lock (`Boards.apply_edit/3`),
and broadcasts the effective delta after it is stored. Its `base_revision` and
`revision` are opaque tokens kept with the document in `extensions.boards_sync`,
under the same row lock. Peers apply consecutive revisions directly; a gap,
out-of-order message or older sender without tokens triggers a reload of the
committed row. Transactions do not order different senders' PubSub messages.
The client receives only the effective change without remounting the canvas;
an already applied revision changes nothing. A content edit preserves the
stored z-order unless the editor explicitly reordered surviving shapes.

Cursors are sent in canvas coordinates rather than screen pixels so they track
each viewer's own pan and zoom.

Mount-time `push_event`s (channel token, stored prefs) wait for `board:ready`
from the hooks — under runtime-hook delivery they otherwise dispatch before
anyone is listening. Annotation changes that arrive before BoardSync's ready
are held and sent as one delta on it.

**A reconnect is a new process facing an old page.** The new LiveView mounts
from the stored board while the page still shows the board from before the
drop, plus offline edits the server never got (hook events pushed while
disconnected are dropped). So BoardSync snapshots the board on
`disconnected()` and, on `reconnected()`, sends `board:ready` with `resync`:
its whole list and the uuids it created/updated/deleted since. The server puts
only those on top of the stored board (a peer's delete beats an offline edit),
stores that, and pushes the page the diff from what it holds. Pinned by
`test/js/reconnect_resync_test.js` and `board_access_lifecycle_test.exs`.

**`board:apply` deletes last.** Etcher's `deleteShape` reports the whole list
to the server synchronously and patching reports nothing, so deleting first
stored the old version of every shape the same delta updated.

**A list that omits a shape is a delete — unless the shape is brand new from a
peer.** `peer_arrivals` records when each shape this client has not vouched for
arrived (the whole board at mount, peer creates thereafter); for `@peer_grace_ms`
a list that omits one has it put back, and the sender is told even when the
resulting diff is empty. Arrivals are acknowledged from what the sender *listed*,
never from the merged list. Pinned by `test/stale_list_test.exs`.

**Position in the annotation list is z-order** — etcher paints in array order —
so the diff has to treat a reshuffle as a real change, and every delta carries
an `"order"` list of all uuids that the client re-imposes with
`setShapeOrder`. Keying the diff by uuid alone made a pure reorder look
identical to no edit at all. Pinned by `test/board_delta_test.exs`.

### Images and links

Both features exist for the same reason: the whole annotation list is
re-emitted on every edit, so anything living *inside* a shape is re-sent every
time anything on the board changes.

- **Images.** `BoardSync` registers `layer.setImageUploader`, feeding the file
  to a hidden `live_file_input` via `this.upload/2`. `handle_image_progress/3`
  announces progress 100 and returns, then `handle_info({:store_board_image, _})`
  writes through `PhoenixKit.Modules.Storage` — storing inside the progress
  callback blocks the LiveView so no events flush, and the 15 s silence
  watchdog embeds a large video. Classify through `Storage.determine_file_type/2`
  (never hardcode `"image"` — `@image_accept` invites audio and video) and hash
  with SHA256 so dedupe matches the media library. The form is load-bearing —
  `this.upload/2` dispatches a bubbling `input` event and a form's `phx-change`
  is what carries it to the server. Request and reply are paired **by order**,
  which is only sound because `uploadImage` serialises pastes and `max_entries`
  is 1; a timed-out upload therefore stays in the client queue as a tombstone
  rather than being spliced out, so a late reply can't land on the wrong
  request.
- **Links.** `layer.setLinkUnfurler` → `handle_event("board:unfurl", …)` →
  `LinkPreview.unfurl/1`, replying with an SVG the client rasterises and sends
  back through the image path above.

**The unfurl fetches a URL a user pasted, from inside the server's network.**
The shared URI validation behind `LinkPreview.safe_uri/1` is the defence, and
*every* hop of *both* fetchers (page and hero image) must go through it. Requests
connect to the validated IP, keeping the original HTTP Host and TLS hostname
so DNS cannot change the destination after validation. This means Req's
automatic redirect following stays off (`redirect: false`) and redirects are
walked by hand. A fetcher that lets Req follow a `Location` checks the first
address and then goes wherever it is told. The body cap is likewise enforced
as the response streams (`into:`), not after it has all arrived.

`handle_event("board:unfurl", …)` rescues: the contract is that a link which
can't be previewed stays on the canvas as text, and a raise would instead take
the board down.

### Client-side assets

`priv/static/assets/phoenix_kit_boards.js` — the collaboration + cursor hook
bundle, declared through `js_sources/0` with global `PhoenixKitBoardsHooks`.
Core's `:phoenix_kit_js_sources` compiler concatenates it into the host's
`phoenix_kit_modules.js` (loaded before `app.js`) and folds the global into
`window.PhoenixKitHooks`. The host does nothing.

### Offline boards

Opt-in, `config :phoenix_kit, offline_annotations: true` — **core's** switch
(`PhoenixKit.Offline.enabled?/0`), and core serves the service worker
(`PhoenixKit.Offline.worker_url/0`). Do not serve a second one from this
module: a site has one worker, and the media viewer and a board registering
different URLs would keep replacing each other. The machinery is Etcher's
(`offline` / `offline_sw` on `Etcher.layer`); this module only wires it:

- the layer gets `offline="board:<uuid>"`; the page's outer element is
  `data-offline-root`, the presence roster `data-offline-hide`;
- the disconnected render (`board: nil`) is `data-offline-slot` and, opened
  from the offline copy, loads Fresco and Etcher through
  `PhoenixKitLibraries.loadVendored` — no hook mounts offline, and hosts load
  them only when one does;
- **a save that was not stored must reply `%{saved: false}`.** Etcher reads any
  other reply as stored and drops the device's copy. Pinned by
  `test/integration/offline_save_reply_test.exs`.

Offline edits come back through Etcher's own three-way merge on the next online
load and are saved through the ordinary `etcher:annotations-changed`, so they
take the same path (and the same `peer_arrivals` / revision rules) as any edit.
This is separate from BoardSync's reconnect resync, which covers a socket that
drops while the page stays open.

### Versioned migrations

`PhoenixKitBoards.Migrations` is the coordinator `mix phoenix_kit.update`
discovers. It compares `migrated_version_runtime/1` (installed) against
`current_version/0` (what the code needs) and, when behind, generates a host
migration calling `up/1`. The host never hand-writes a migration, and the
host's `--prefix` (named-schema installs) is honoured.

The installed version is tracked with a **`COMMENT ON TABLE`** on
`phoenix_kit_boards` itself — mirroring core's `PhoenixKit.Migrations.Postgres`
— not merely "does the table exist", so a future V2 can distinguish "not
installed" from "installed at V1".

- `0` — table absent
- `1` — table present, UUIDv7 primary key
- `2` — scope, visibility, kind, folder pointers, preview, pin/archive columns
  (additive and defaulted: existing boards become unscoped and shared)

Adding a version means: bump `@current_version`, add `up_vN/1` + `down_vN/1`,
add the `apply_step/3` clauses, and teach `infer_version/2` the new shape.

## Critical Conventions

- **Module key** is `"boards"`, consistent across every callback.
- **One setting**: `boards_enabled` (boolean, default `false`). `enabled?/0`
  must rescue *and* catch `:exit` and fall back to `false` — it runs before the
  DB may be available, and a sandbox shutdown mid-test raises an exit that
  `rescue` alone will not catch.
- **Navigation** always goes through `PhoenixKitBoards.Paths`, never a
  hardcoded path — the host's URL prefix and locale are applied by
  `PhoenixKit.Utils.Routes.path/1`.
- **Every table-backed schema must `use PhoenixKit.SchemaPrefix`.** Without it,
  queries silently fall back to `search_path` resolution — invisible on public
  installs, broken on prefixed ones. Pinned by
  `test/schema_prefix_conformance_test.exs`.
- **`version/0` in `lib/phoenix_kit_boards.ex` is a hardcoded string**, separate
  from `@version` in `mix.exs`. A release must update **both** — see the release
  checklist below.
- **Repo access** is always `PhoenixKit.RepoHelper.repo()`; this module owns no
  repo of its own.
- **`Web.BoardLive` loads nothing on the disconnected mount.** LiveView mounts
  twice (HTTP render, then WebSocket connect), so `mount/3` guards the whole
  fetch behind `connected?/1` and assigns `board: nil` otherwise; `render/1` has
  a matching `board: nil` clause showing a spinner. Note that moving work to
  `handle_params/3` would *not* help — it also runs on both passes. Two reasons
  this page can skip the disconnected render outright rather than needing
  `assign_async/3`: it is unusable without a socket (the canvas is hook-driven),
  and `#board-root` is `phx-update="ignore"`, so anything rendered into that
  subtree on the HTTP pass would be pinned and never replaced. The `board: nil`
  clause therefore omits `#board-root` entirely, letting the connected render
  insert it fresh.

## Content-Security-Policy

The module works under a host policy like `script-src 'self' 'nonce-…'`
(core's `guides/content-security-policy.md`). Rules:

- **Every inline `<script>` / `<style>` carries a nonce resolved by
  `PhoenixKitBoards.Web.CSP.script_nonce/1`**: the value the host passed
  (`script_nonce` of `boards_panel`, `:script_csp_nonce` on the board page,
  `nonce` of `RuntimeHooks.scripts/1`), else the nonce core knows for the page.
  Core's `PhoenixKitWeb.CSP` is called unguarded (the core floor has it); with
  no `csp_nonce_assign_key` configured it knows no nonce, the helper answers
  `nil`, and no attribute is rendered. Never render `nonce=""`: it matches
  nothing.
- **No inline event handlers** (`onclick=`, `onerror=` …), in markup or in HTML
  the JS builds: no nonce covers an attribute. Use a `phx-` binding,
  `Phoenix.LiveView.JS` or a hook. A `<style>` / `<script>` created from JS
  takes the nonce first (the shim of `RuntimeHooks` sets `el.nonce`; for a
  style, `window.PhoenixKitInternals.adoptStyle(el)` when it exists).
- The panel is a LiveComponent in the **host's** LiveView: after the socket
  connects, core knows the nonce there only when the host's live session
  carries it (`session: {PhoenixKitWeb.CSP, :live_session, []}` +
  `on_mount PhoenixKitWeb.CSP`, core's guide); otherwise the host keeps passing
  `script_nonce`.
- `test/csp_inline_tags_test.exs` enforces the tag and handler rules over
  `lib/` and `priv/static/assets/*.js`. Inline `style="…"` attributes (the
  cursors' markup among them) are not covered.

## Testing

Two levels. **Unit** tests need no database. **Integration** tests
(`test/integration/`, tagged `:integration` via `PhoenixKitBoards.DataCase`) run
against real PostgreSQL and are excluded — silently, with the run still exiting 0 —
when it cannot be reached, so **check the "excluded" count in the output**.

```bash
PHOENIX_KIT_PATH=../phoenix_kit FRESCO_PATH=../fresco ETCHER_PATH=../etcher \
PGHOST=postgres PGUSER=... PGPASSWORD=... PGDATABASE=<a database the role may use> \
  mix test
```

`test_helper.exs` builds core's schema with `PhoenixKit.Migration.ensure_current/2`
and then this module's own chain (re-run on every start), starts core's settings
cache and PubSub, and a bare `Test.Endpoint` so `Phoenix.LiveViewTest` can mount
the panel through `Test.HostLive`. Files uploaded in tests go to the test
database's local bucket, whose path is *relative* — point it at a temp directory
(`Repo.update_all("phoenix_kit_buckets", set: [endpoint: tmp])`, rolled back with
the sandbox) or files appear in this repository.

Guards that matter (the panel refusing another place's board, someone else's
private one, a non-creator's action, a create without permission) each have a test
that fails when the guard is removed — keep it that way.

## Versioning & Releases

Released on Hex as `phoenix_kit_boards`, one `v`-prefixed git tag per release.

### Tagging

Tags use a **`v` prefix**, matching `phoenix_kit` core and the rest of the
umbrella:

```bash
git tag -a v0.1.0 -m "Release 0.1.0"
git push origin v0.1.0
```

This must stay in step with `docs.source_ref` in `mix.exs`, which is
`"v#{@version}"`. ExDoc bakes that ref into every "Source" link in the
generated HTML, so a bare tag (`0.1.0`) against a `v`-prefixed ref points at a
tag that does not exist and 404s every source link on HexDocs — for that
release, permanently, since fixing `mix.exs` afterwards only affects subsequent
releases. Ten sibling modules had exactly this defect (2026-07-25).

### Release order

Publish to Hex **before** tagging — never tag a release that failed to publish.

1. Update `@version` in `mix.exs` **and** `version/0` in `lib/phoenix_kit_boards.ex`
2. Add a `CHANGELOG.md` entry
3. Run `mix precommit` — ensure zero warnings/errors before proceeding
4. Commit and push, and verify the push succeeded
5. `mix hex.publish --yes`
6. `git tag -a v<x.y.z> -m "Release <x.y.z>" && git push origin v<x.y.z>`

## Commit Messages

Start with an action verb: `Add`, `Update`, `Fix`, `Remove`, `Merge`.

## Review files

- **Review files** (same rule as `phoenix_kit` core). Where a review goes depends on what was reviewed:

  | What was reviewed | Where the review goes |
  |---|---|
  | One pull request | `dev_docs/pull_requests/{year}/{pr_number}-{slug}/{AGENT}_REVIEW.md` |
  | A release (everything since the last release, before the next) | `dev_docs/release_reviews/{version}/{AGENT}_REVIEW.md` |
  | Anything else (direct commits, a batch of merges, a topic, a week) | `dev_docs/reviews/{YYYY-MM-DD}-{topic}/{AGENT}_REVIEW.md` |

- ⚠️ **`dev_docs/pull_requests/` holds pull requests only.** Every folder in it starts with a real PR number. A review of anything that is not one PR goes to `release_reviews/` or `reviews/`. A review of several PRs at once writes one file per PR there and its summary in `reviews/`.
- **Only `pull_requests/` has a `{year}/` level.** `release_reviews/` is by version (`1.2.0`, no `v`), `reviews/` by the day of the review and a topic (`2026-11-05-direct-commits`).
- **A release review is filed under the version it is for**, not under a date. The folder is made when the first review is written, and is used by every agent reviewing that release.
- **Each agent writes its own file** (`CLAUDE_REVIEW.md`, `CODEX_REVIEW.md`, `GEMINI_REVIEW.md`, …) and never edits another agent's. A second review of the same thing by the same agent is a new section in its own file, or a file with the date in its name (`CODEX_REVIEW_2026-11-21.md`). `FOLLOW_UP.md` beside the reviews records how each finding was resolved.
- **A review is written to its file, not only said in the chat.** A review that fixed things names the commits.
- **Severities:** `BUG - CRITICAL/HIGH/MEDIUM`, `IMPROVEMENT - HIGH/MEDIUM`, `NITPICK`.
