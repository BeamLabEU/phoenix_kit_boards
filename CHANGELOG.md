# Changelog

All notable changes to **PhoenixKitBoards** are documented here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this
project adheres to [Semantic Versioning](https://semver.org/).

## 0.10.0 - 2026-12-06

Needs **phoenix_kit 3.11.0** or later.

### Changed (breaking)

- **The `phoenix_kit` floor is now 3.11.0.** The inline scripts take the page's
  nonce from core's `PhoenixKitWeb.CSP` (first in 3.10.0), now called
  directly. Hosts on core 3.7–3.10 stay on 0.9.0.

### Changed

- **The inline scripts take the page's Content-Security-Policy nonce from core
  when the host passes none.** The panel's three runtime hooks (paste, viewer,
  export), the board page's hook scripts and its offline loader already had a
  `nonce` attribute, but only with a value the host handed in (`script_nonce`,
  `:script_csp_nonce`), so a host with `script-src 'self' 'nonce-…'` that
  rendered the panel without it got the scripts blocked. They now fall back to
  the nonce core knows (`PhoenixKitBoards.Web.CSP`, when the host sets core's
  `csp_nonce_assign_key`); a value the host passes still wins, and with no
  nonce configured no attribute is rendered. The module
  renders no inline event handlers and no inline `<style>`;
  `test/csp_inline_tags_test.exs` fails on a new one or on an inline tag
  without the nonce. Inline `style="…"` attributes are not covered. (#17)

### Security

- **db_connection 2.10.3 and mdex 0.15.1 in the lock**, past their security
  advisories (EEF-CVE-2026-133555 for db_connection). Both come in through core
  (this module pins neither), so a host gets the fix by updating its own lock. (#18)

## 0.9.0 - 2026-11-23

Needs **phoenix_kit 3.7.0** or later, the first core with `PhoenixKit.Offline`
and the first that admits fresco 0.17.

### Added

- **Offline boards**, opt-in with `config :phoenix_kit, offline_annotations: true`
  (PhoenixKit's own switch, shared with the media viewer; the service worker is
  core's `etcher-offline-sw.js`, one per site). A board opened online once is kept
  on the device and opens, draws and measures with no connection; when the
  connection is back the page reloads and sends the edits, merged shape by shape
  with whatever changed on the server meanwhile. A save the server could not
  store now answers `%{saved: false}`, so the device keeps its copy and sends it
  again. Needs a secure page (https, or localhost); the copy stays in that
  browser after sign-out, so turn it on only where devices are not shared.

### Changed (breaking)

- **The `phoenix_kit` floor is now 3.7.0** (fresco `>= 0.17.0`, `etcher ~> 0.28`).
  The board page calls `PhoenixKit.Offline` — the offline switch and the service
  worker — directly, and no older core has it.

### Fixed

- **A malformed `etcher:annotations-changed` event is no longer acknowledged as
  stored.** It answers `%{saved: false}` like a failed write; Etcher reads any
  other reply as stored and would have dropped the device's only copy.
- **The board page's own `initials/1` helper is renamed to `presence_initials/1`**,
  so it cannot clash with the `initials/1` core's `UserInfo` exports (imported by
  every `use PhoenixKitWeb, :live_view` module) — a host taking the core release
  that adds it would not have compiled with the old name.

## 0.8.0 - 2026-11-15

Needs **phoenix_kit 3.6.0** or later, the first core that admits fresco 0.16
and etcher 0.25.

### Changed (breaking)

- **Two permissions: `boards` for users, `boards.manage` for admins.** The base
  `boards` key now covers the widget and `/dashboard/boards/:id`, where your
  `:authorize` hook still decides which places. The new `boards.manage`
  sub-key covers `/admin/boards` and every board in every place, and the hook
  is not asked. On the first boot with the module enabled, every role that
  held `boards` is also given `boards.manage`, so nobody loses the admin
  pages. The `boards_manage_backfilled` setting records that this ran.
  **Users with no `boards` permission lose the widget and the board page**,
  which used to need no permission at all. Grant them the base key.
- **The widget opens boards over the page by default** (`open: :overlay`). It
  frames the board page in an `<iframe>` with a close button and an
  open-in-new-tab link, and leaves the person where they were. A host whose
  Content-Security-Policy forbids framing its own pages
  (`frame-ancestors 'none'`) gets an empty overlay. Pass `open={:navigate}`
  for the old behaviour.
- The `phoenix_kit` floor is now 3.6.0, and fresco 0.16 / etcher 0.25 are the
  new minimums.

### Added

- **Export as PDF** on the board page and in every tile's menu. From a tile,
  the board is drawn off screen with the board page's own viewer, exported,
  and taken down again.
- **The board page uses the media viewer's controls:** one dark nav bar,
  Etcher's View | Annotate switch, the zoom readout and slider, and the 1:1
  button.
- **Laser measure**, opt-in with `config :phoenix_kit, laser_measure: true`
  (the same switch as PhoenixKit's media viewer): a Bosch meter's readings
  become shape labels. Only while it is on does the overlay's frame get the
  `bluetooth` permission.
- The `boards.manage` label and description are translated (en, et, ru).

### Fixed

- **The first click on an empty widget was lost.** The "Paste text or an
  image" hint appeared on focus and moved the buttons between mousedown and
  mouseup, so the click missed them.
- **The overlay no longer loads the site's home page.** That happened when the
  open board was deleted, made private or closed to the viewer. The frame now
  says "Board not found." and loads nothing.
- **A failed save now shows in the overlay.** The framed page has no host
  layout, so its "Could not save the board." message was never shown.
- **"Export as PDF" no longer stays disabled for good** when the browser never
  answers (the export script failed to load). The server gives up after 45
  seconds, a late answer from an abandoned export can't end the next one, and
  an export taken down early stops polling for the drawing layer.
- **Moving the widget to another place closes an open board and cancels an
  export**, instead of leaving the old place's board over the new one.
- **A PDF exported from a tile is named like one from the board page.** The
  download is `<name>.pdf`, and `\ / : * ? " < > |` are replaced. The status
  line still shows the board's real name.
- **A slow PDF export is no longer reported as failed while it is still
  running.** The 45 second limit applies until the browser starts the export.
  After that the server waits three minutes. A copy taken down in that window
  does not start the download.
- **Taking `boards.manage` away closes the admin list and an open board
  immediately**, including when the person still holds `boards`. The widget
  drops rename and delete for boards the person does not own on its next
  refresh.
- **Escape closes the overlay from inside the board too.** Key presses inside
  the frame never reached the page around it. An Escape that Etcher uses (to
  cancel a stroke, deselect or close a menu) and one typed into a field still
  stay with the board.
- **A board closed when access was lost no longer reopens when access comes
  back**, and an export interrupted that way does not restart on its own.

## 0.7.0 - 2026-11-11

Includes everything listed under 0.6.0, which was never published to Hex.

### Added

- **Paste to make a board.** Click into the widget (or tab to it) and paste: text
  makes a note board, and images, with any text that came with them, make ONE
  board holding all of them (a note across the top, the pictures in a grid under
  it). It listens only while the widget has focus and never while you are typing
  in one of its fields, so a paste elsewhere on the page is untouched. The
  new-board tile shows "Paste text or an image" while it is listening, a short
  notice with **Undo** follows each paste, and the board stays on the page so
  several pastes in a row work. `paste={false}` turns it off; `script_nonce`
  covers a Content-Security-Policy. Choosing or dropping several pictures at once
  now makes one board of them too (up to eight), where it used to take one.
- **A board reopens where you left it.** The zoom and pan are remembered per
  board in the browser and put back when you return.

### Fixed

- **Opening an old board with embedded images tells everyone already on it.**
  The images are moved into storage when a board opens, and nobody else on the
  board was told, so they kept the heavy embedded copies and wrote them back the
  next time they touched one of those shapes.
- **A viewer whose connection dies no longer lingers on the board.** The "who is
  online" list relied on a goodbye sent when a page closed cleanly, which a
  killed connection, a crash or a lost node never sends, leaving a ghost avatar
  and cursor until everyone reloaded. Each peer's process is now watched from
  the moment it is heard of.
- **Pasting a link no longer holds your board.** The page was fetched inside the
  LiveView, so for as long as a slow site took (up to 12 seconds) your edits,
  your cursor and what your peers sent you all waited. It is fetched in a task
  and answered with an event paired to the paste; at most three run at once.
- **A tile's menu is no longer cut off.** It opened inside its tile and, on a
  small screen, went behind the tiles after it. It now spans the tile and sits
  above its neighbours while open.
- **The LiveView cursor fallback only relays numbers**, as the channel path
  already did.
- **Two people saving at once no longer overwrite each other.** An edit used to
  be saved as the editor's whole shape list, so a save made from a list that was
  a moment stale erased whatever a peer had saved in between, and each editor
  replaced their own list with whichever list arrived last. The edit is now
  saved as what it changed, applied to the stored board under a row lock, and
  peers are told that change after it is stored (and in the order it was
  stored), not the whole list before it is written.
- **A page that reconnects catches up, and keeps what was done offline.** A
  reconnect starts a new LiveView from the stored board while the page still
  shows the board from before its line dropped, so it missed every peer change
  until its next edit — and that edit wrote the peers' shapes back to their old
  versions. The page now reports its board and what it changed since the drop;
  those changes go on top of the stored board (a peer's delete wins over an
  offline edit of the same shape), and the page is sent what it lacks. The
  cursor channel is also re-established on reconnect.
- **Applying a peer's edit no longer reverts part of it.** When one edit both
  deleted a shape and changed another, the receiving page reported the board
  mid-update with the old version of the changed shape, and that was stored.
- **Someone opening a board while another person saves no longer misses that
  save.** The page subscribes before reading the board and hands the browser
  any change that arrived while its scripts were still loading.
- **Edits arriving out of order no longer roll a viewer back**, and an ordinary
  edit made from a slightly stale list keeps the stored layering.
- **Peers are shown by display name, never by email address.** Since the user
  route, people sharing a board are not all admins.
- **A widget with no place lists admin-only boards to admins only**, matching
  who may open them.
- **Pasting is turned off when the widget loses permission to create**, and any
  pending pasted images and caption are dropped rather than carried into the
  next board. Pending clipboard content also no longer crosses into a widget
  showing a different place or user.

## 0.6.0 - 2026-10-30 (not published)

Boards can now belong to a place inside a host app, be private or shared, keep
their files in a media folder of their own, and be made from a drop-in widget.

### Added

- **A quick-board widget**, `PhoenixKitBoards.Web.Components.boards_panel/1` (the
  `PhoenixKitBoards.Web.BoardsPanel` LiveComponent). A grid of square tiles, one
  per board, and a last tile of the same size that makes one: the big **+** makes
  an empty canvas and opens it, **Text** makes a canvas with a note already on
  it, **Image** (camera or file, and a drop target) makes a canvas with the
  picture already on it. A tile's menu renames, pins, makes private or shared,
  archives or deletes. With no boards yet the new-board tile is alone and
  centred. It does not manage places or projects — the host chooses what place
  it is for. Attributes: `scope`, `label`, `show_label`, `folder`,
  `visibility_options`, `default_visibility`, `actions`, `limit`, `open`,
  `return_to`, `poll`, `class`. It re-reads itself on a timer; hosts wanting
  instant updates use `Boards.subscribe_scope/1` and `BoardsPanel.refresh/2`.
- **Places.** A board optionally belongs to a place, `{scope_type, scope_id}`:
  strings, integers or atoms, stored as strings. A place with a missing id shows
  nothing — never the boards that belong nowhere. `Boards.list_for_scope/3`,
  `count_for_scope/3`, `normalize_scope/1`, `scope_topic/1`.
- **Private and shared boards.** `visibility` is `private` (the creator only) or
  `shared`; `Boards.set_visibility/3`, `pin/2`, `unpin/2`, `archive/2`,
  `unarchive/2`. Existing boards become unscoped and shared.
- **Who may see a place is the host's call:** an optional
  `config :phoenix_kit_boards, :authorize, {Mod, :can?}`, called as
  `can?(:view | :create, user, scope)`. A hook that raises, exits or answers
  anything but a boolean **denies**. It can narrow access, never widen a private
  board. Admins with the `boards` permission still open anything.
  `PhoenixKitBoards.Access`.
- **Boards open for people who are not admins** at `/dashboard/boards/:id` (a
  hidden user-dashboard tab, from which core generates the route), with a
  validated `return_to` back link. A missing board and a forbidden one answer the
  same "Board not found."
- **A media folder per board.** Every upload on a board is filed in the board's
  own folder, made on its first upload, so one folder holds exactly one board's
  files. Default `Boards / <place> / <board>`; override per widget with
  `folder={{:under, uuid}}`, `{:path, [...]}`, `:root` or a function, or for the
  whole app with the `:attachments_parent_folder` / `:attachments_folder_name`
  hooks. The folder follows a rename of the board (unless it was renamed by hand
  or named by the hook), may sit in **any storage library**, and is trashed with
  the board; files are never deleted. `PhoenixKitBoards.MediaFolders`,
  `PhoenixKitBoards.Uploads`.
- **Quick capture.** `PhoenixKitBoards.Quick` makes a board from nothing, a note
  or an image, sized for the canvas a board starts with.
- **Migration V2** (additive; every column nullable or defaulted): `scope_type`,
  `scope_id`, `visibility`, `kind`, `folder_uuid`, `folder_parent_uuid`,
  `preview`, `pinned_at`, `archived_at`. Hosts run `mix phoenix_kit.update`.
- **Database tests** — a `DataCase`, a bare endpoint for `Phoenix.LiveViewTest`
  and integration tests for all of the above (the module had none).

### Changed

- **The core floor is now `>= 2.64.1`** (was `>= 2.0.0`; the ceiling is
  unchanged). The new code calls `Storage.ResourceFolders`, `Libraries.media?/1`,
  `Storage.create_folder/1`, `trash_folder/1`, `store_file_in_buckets`'s
  `:library_uuid`, `Auth.merge_user_custom_fields/3`, `Scope.can?/2` and
  `TimeDisplay`, none of them guarded; all exist from 2.64.1.
- Saving a board stores a small `preview` (first text, first image, shape count)
  and announces `{:boards_scope_changed, board_uuid}` on the place's topic when
  it changed. The message carries no name, so a private board does not leak.
- **The fresco and etcher floors move to `fresco >= 0.15.0` and `etcher ~> 0.23`**,
  the releases core pins now, and the locked `bandit` is updated (the old one
  failed `mix hex.audit`). With etcher 0.24 a pasted image comes in at a usable
  size, once core's pin allows it.

### Fixed

- **The editor's preferences were never saved.** The `etcher:prefs-changed`
  clause sat below the `"etcher:" <> _` catch-all, which swallowed it. It is now
  above it, and capped at 8 KB since the report comes from the browser.

## 0.5.0 - 2026-10-27

### Changed

- **Core pin widened to accept core 3.x** (ceiling `< 4.0.0`; the floor is unchanged).

## 0.4.7 - 2026-10-01

### Fixed

- Runtime hooks now install their helper methods before mounting. Hosts using
  automatic hook delivery previously hit missing-method errors, preventing
  collaboration, preference loading and the storage upload integration.
- The dynamically loaded hook bundle inherits the supplied CSP nonce.
- Ephemeral traffic is dropped while the channel is rejoining, even when its
  WebSocket has already reconnected, preventing buffered stroke replay.
- Repeated stale-list restore replies no longer append duplicate shapes or
  overwrite edits made after the first restore.
- Delayed frames and end messages from older strokes cannot replace or retire
  a newer stroke. Closing a board cancels its ghost timers and retires ghosts.

## 0.4.6 - 2026-10-01

### Added

- **Peers watch a stroke as it is drawn** (#8). A new `"drawing"` / `"drawn"`
  pair on the ephemeral channel relays the in-progress shape (kind, geometry,
  style), numbered per stroke so a frame from a finished stroke is ignored.
  Requires etcher 0.18 (`onDrawing` / `applyDrawing`).

### Fixed

- **A stale list no longer deletes somebody's work** (#8). A shape a peer drew
  in the last 5 s is put back when a list omits it, instead of being read as a
  delete. Follow-ups to the PR: the restore protection is no longer ended by
  the first stale list (a second one queued behind the same stalled socket
  deleted the shape), and the sender is now told about restored shapes even
  when the corrected list diffs to nothing — previously their canvas showed
  the shape deleted while the board still held it.
- Channel pushes are dropped while the socket is down rather than buffered and
  replayed on reconnect (#8).
- A peer's in-progress stroke is taken down after 4 s of silence, so a sender
  who loses their line or closes the tab mid-stroke no longer leaves a ghost
  line on everyone else's screen.
- Text selection on touch screens no longer takes the page with it (#8), and
  fresco is held at 0.13.1+ so a second finger pinches instead of feeding the
  stroke.
- `version/0` had drifted behind `@version` (`0.4.4` vs `0.4.5`).

## 0.4.5 - 2026-09-07

### Fixed

- Removed duplicate page headings from the Boards index page and a board's toolbar — each repeated the title already shown in the top breadcrumb bar.

## 0.4.4 - 2026-08-14

### Fixed

- **Audio and video pasted onto a board were stored as `file_type: "image"`**
  (#7). `@image_accept` deliberately invites those formats, and `store/4` then
  hardcoded `"image"` — broken thumbnails on the media page, invisible to the
  video/audio filters, image variant processing run against a `.mov`. New
  uploads are classified through `Storage.determine_file_type/2`, the same
  function every core upload path already uses.

- **The same file pasted onto a board and later uploaded through the media
  page minted two rows.** Boards hashed with MD5; the media library hashes
  with SHA256, and `store_file_in_buckets/6` dedupes on that value. The
  checksum is now streamed SHA256, matching `Auth.calculate_file_hash/1`.

- **A large video upload could be embedded after the bytes had already
  arrived.** `handle_image_progress/3` stored the file inside the `done?`
  branch, so `push_event` could not flush until the hash + bucket write
  finished. The client's watchdog is 15 s of silence; a video near the 256 MB
  cap tripped it and the shape kept the bytes. The LiveView now announces
  progress 100 and returns, then stores; 100% rearms the watchdog for five
  minutes rather than 15 seconds.

### Changed

- etcher lock `0.11.0` → `0.12.1`. The `~> 0.11` constraint already admitted
  it; 0.12 is additive on every API this module calls (selection/snap/clipboard
  on etcher's side; the two new prefs ride the existing opaque blob).

## 0.4.3 - 2026-08-11

### Fixed

- **Live cursors, in-flight drags and stored preferences never arrived** (#6),
  the third release running whose symptom was "collaboration is broken". 0.4.1
  fixed bundle *delivery*; this fixes what delivering late does to the join
  handshake.

  Anything `push_event`-ed from the connected `mount` rides the join reply and
  is dispatched the moment it lands. That was safe while hooks were registered
  on the host's LiveSocket at construction time — `mounted` had already run.
  Under runtime-hook delivery it is a race that is *always* lost: the shim's
  `mounted` starts a ~40 KB fetch, and the real `BoardSync.mounted`, where
  `handleEvent("board:channel")` is registered, runs hundreds of milliseconds
  later. Both of this board's mount-time pushes are load-bearing — the
  ephemeral channel's token and the user's preferences — so the board rendered,
  edited and saved while the collaborative half silently never started. A host
  log showed 12 successful bundle fetches and zero `BoardSocket` connections.

  Both hooks now push `board:ready` as the last thing their `mounted` does, and
  the LiveView answers with the prefs and the channel offer; `mount_connected`
  pushes nothing. Correct under both delivery models — a host-registered hook
  simply pings a few milliseconds earlier — and any push added later inherits
  the guarantee instead of quietly reintroducing the race.

## 0.4.2 - 2026-08-11

### Changed

- Dependency updates: `phoenix_kit` 2.2.0 and the transitive set it pulls
  (`phoenix` 1.8.10, `hackney` 4.7.3). No source changes in this package.

## [0.4.1] - 2026-08-11

### Fixed

- **The hook bundle was refused with a 403 on every load, so boards were never
  collaborative** (#5). 0.4.0 moved hook delivery onto a route this module
  serves, and `Plug.CSRFProtection` refuses any GET that returns a JavaScript
  content-type, is not an XHR, and has not opted out — all three held, because
  the shim loads the bundle with `document.createElement("script")`. The guard
  runs in `before_send`, so a signed-in admin with a perfectly good session got
  the same 403 and it never presented as an authorization problem. The route
  now sets `plug_skip_csrf_protection`, which is safe here: the bundle is read
  at compile time and is byte-identical for every visitor, carrying no user,
  session or board data.

- **A failed bundle load was memoized**, so one bad response left the tab
  non-collaborative until someone reloaded it, and navigating between boards
  never retried. The failure is now forgotten, and the dead `<script>` node is
  removed rather than left in `<head>`.

### Changed

- **A failed load now says why.** A script element's error event carries no
  status, so the shim refetches and reports it — naming CSRF's
  cross-origin-script guard on a 403, and the page's Content-Security-Policy
  when the refetch succeeds (the response was fine; something blocked execution).
  It also no longer contradicts itself: the "loaded but defined no hooks"
  message is suppressed on a path where nothing loaded at all.

## [0.4.0] - 2026-08-10

### Changed

- **⚠️ Requires `phoenix_kit ~> 2.0`.** The core pin moved to `~> 2.0`, so this
  release no longer resolves against core 1.7. Core 2.0.0 squashes the
  migration chain into a single `V135` baseline and *refuses* to migrate a
  database below it — check `mix phoenix_kit.status` **before** upgrading. A
  host below V135 must install `phoenix_kit 1.7.236` (the migration bridge),
  migrate to at least V135, and only then move to 2.0. This package does not
  call migration internals, so the change is the pin itself.

### Added

- **Collaboration works on any host, with no JS setup.** The board page now
  delivers its own hooks as LiveView runtime hooks, and serves the bundle from
  a route this module owns. Adding the dependency is the whole installation —
  no `compilers:` entry, no vendor `<script>` tag, no `app.js` import.

  Hosts running core's `:phoenix_kit_js_sources` compiler are unaffected:
  LiveView checks the host's own registration first, so it keeps using that
  and there is never a second copy. A host enforcing a Content-Security-Policy
  can pass a nonce.

### Fixed

- **Collaboration silently did nothing on some hosts.** The hooks were
  delivered only through `js_sources/0`, which only core's
  `:phoenix_kit_js_sources` compiler consumes. A host that bundles dependency
  JS its own way got no hooks and no error anywhere — the board rendered, the
  canvas worked, local edits saved, and only peers' edits and cursors never
  arrived, so it read as "collaboration is broken" rather than "the JS never
  loaded". See the runtime-hook delivery above.

## [0.3.0] — 2026-08-08

### Added

- **Audio and video on a board, played together.** Drop or paste an audio or
  video file and it becomes a player (etcher 0.11). Whoever presses play, pauses, or
  scrubs drives it for everyone in the room — a teacher and their students
  hear the same moment of a recording.

  Anyone may control it: commands are relayed verbatim over the board's
  existing PubSub topic and the last one to arrive wins. There is no
  ownership check and no conflict resolution, because for a shared listening
  session there is nothing to resolve — the useful behaviour is that the
  transport does what the last person to touch it said.

  Uploads accept audio and video alongside images, with the size cap raised to
  256MB (a screen recording runs to hundreds of MB where a pasted screenshot
  is under one). This is the LiveView upload channel, which chunks — not the
  socket's frame limit. Past this the answer isn't a bigger number but an
  external uploader, so bytes go straight to storage instead of through the
  server; worth doing when someone actually hits it.

  Upload progress reaches the placeholder Etcher draws on drop. The LiveView
  has pushed `board:image-progress` all along and the hook only used it to
  keep a watchdog alive; it now also feeds Etcher's bar, so a large file
  shows how far along it is rather than only that it started.

  The accept list is filtered at runtime against what the host's `mime`
  config can actually resolve. `allow_upload` raises on a filter it can't
  map — and on a default install `.m4a`, `.ogg`, `.m4v` and `audio/mp4` are
  all unmappable — which took the whole board page down at mount instead of
  degrading. Every format is named both by extension and by MIME type, so
  dropping one form leaves the other.

  A peer joining **while something is already playing** is caught up: on join
  the room is asked to announce where it is, and the answer is relayed.
  Clients already in step ignore it, since it lands inside etcher's drift
  tolerance, so this costs one round trip per join.

- **Watch someone move a shape while they are moving it.** Shapes are emitted
  for persistence when a gesture *ends*, so a peer saw nothing for the length
  of a drag and then the shape somewhere new. In-flight positions travel too
  now, and peers patch them into place as they arrive.

  Nothing about them is stored: the edit itself still lands the usual way on
  release, and an abandoned drag snaps back rather than leaving everyone at a
  position nobody recorded.

- **A cursor shows who is holding what.** A peer's pointer is drawn as the
  cursor they actually have in hand — etcher's own per-tool mark, in that
  person's colour — rather than as one of several identical arrows with a name
  beside it. Someone holding nothing keeps the arrow.

- **Cursors and in-flight drags have a channel of their own.** Both are
  high-rate and worthless a moment later, and through a LiveView every
  position paid for a render and a diff, queued behind that process's real
  work — saving edits, uploads, link previews.

  Optional, because sockets are declared on the endpoint and that belongs to
  the host. One line enables it:

  ```elixir
  socket "/phoenix_kit/board", PhoenixKitBoards.Web.BoardSocket, websocket: true
  ```

  A host that skips it loses nothing that worked before: cursors fall back to
  the LiveView relay, and live drags simply don't appear. The client also
  falls back while the channel is joining, or if it fails, so a socket that
  dies mid-session degrades rather than dropping cursors silently.

  Joining is governed by a signed token naming the board and the peer, minted
  by the LiveView that rendered the page. The channel re-derives both from it,
  so a client cannot join a board it was never shown, or present as somebody
  else.

### Fixed

- **The whole board was sent on every edit.** `Fresco.canvas` writes the
  annotations into `data-extensions`, and the template rendered the canvas
  assign — which every edit changes. So each edit re-encoded and diffed the
  entire board and pushed the result down the socket, from either end. On a
  board carrying a few images that is megabytes, per edit.

  All of it was discarded on arrival, since `#board-root` is
  `phx-update="ignore"`. The cost was not: the encode blocked the LiveView
  while cursor messages queued behind it, which is what made remote cursors
  choppy and about a second late, and a frame that size is enough to drop the
  socket and remount the peer. The canvas is rendered once at mount now and
  skipped forever after.

- **An image pasted before uploads worked was re-sent forever.** An image
  whose upload fails is embedded in the shape as a base64 data URL so the
  paste survives, and the client re-sends every shape on every edit — so one
  screenshot went up the socket again each time anyone nudged a marker. Those
  bytes are moved into storage the first time they arrive and the shape
  rewritten to point at the stored file, once per image, at open as well as on
  edit. A real board went from 5.36 MB per edit to 22.9 KB.

- **Watching a peer edit flashed the whole board.** Every changed shape was
  deleted and re-added, which rebuilds the element — media reloads, images
  re-decode — and because re-adding appends, the layering was then re-imposed
  across every shape on the board. Changed shapes are patched in place now,
  and the order re-imposed only when it can actually have moved.

- **A peer's cursor stuttered.** Its position was handed to a CSS transition,
  and a transition restarts every time the transform is set, so an early or
  late packet visibly changed the cursor's speed. Positions feed an
  animation-frame loop now, interpolating over the interval they are
  measurably arriving at, which decouples what is drawn from when packets
  land. Cursors are also held in canvas coordinates and converted per frame,
  so a peer standing still stays on the spot they are pointing at while you
  pan or zoom.

- **A shape the viewer could not patch jumped to the front and stayed there.**
  Layering is only re-imposed when it can have moved, and an update was assumed
  not to move anything. But an update patching cannot express — a peer removed
  a style or metadata key, the shape changed kind, or this viewer's etcher has
  no `patchShape` at all — falls back to deleting and re-adding it, and
  re-adding appends. On an older etcher that is *every* peer edit, quietly
  reshuffling the board one shape at a time for that viewer alone, with nothing
  to correct it until someone added or removed something. The decision now
  comes from what actually happened on this client, which is the only place it
  can: the server cannot know which of its updates a given viewer managed to
  patch.

- **Leaving a board left its socket open and a draw loop running.** The
  ephemeral channel lives on a map that outlives the page and nothing closed
  it, so walking back to the board list kept the connection joined with a
  cursor handler still holding the torn-down hook. Every packet from a peer
  still on that board then drew into an element no longer in the document and
  restarted the animation-frame loop, which by then had nothing left to cancel
  it — one per board opened, for the life of the tab. Both hooks close the link
  on teardown now, and a packet that races the close lands nowhere.

- **The media transport relayed two unchecked fields.** `uuid` and `action`
  arrive from a browser and go straight to every peer; every other value on
  that path is constrained, and these were not. Non-string commands are now
  ignored rather than passed on. Not narrowed further than that on purpose —
  the vocabulary is etcher's, and a whitelist here would silently drop a
  command a later release adds.

- **The optional socket was undocumented where a host would look.** The one
  endpoint line that enables it appeared only in this changelog and the
  module's own docs, which disagreed on what it should say — so on an ordinary
  install the channel silently never engaged and cursors quietly used the
  fallback the feature exists to replace. It is in the README now, together
  with the `board_socket_path` override.

## [0.2.0] — 2026-08-04

First release to reach Hex — 0.1.0 was tagged in the changelog but never
published, so everything below ships alongside it.

### Added

- **Pasted images go to storage, not into the board.** Paste, drop, or pick an
  image and it is uploaded through PhoenixKit's Storage module; the shape keeps
  a URL. Etcher re-emits the *whole* annotation list on every edit, so an
  embedded screenshot was re-sent in full every time anything on the board
  changed — two or three of them pushed routine edits past the socket's frame
  limit, where the socket closes with 1009 and the edit is silently lost.
  Requires the Storage module with at least one bucket enabled; without it
  Etcher falls back to embedding, so a paste is never lost to a failed upload.
- **Pasted URLs become preview cards.** The server fetches the page, reads its
  OpenGraph tags, and draws a card, which goes through the same upload path as
  any other board image. The fetch is guarded: only `http(s)`, a
  private/loopback/link-local/CGNAT/reserved address check on every hop
  including redirects, a 2MB cap enforced as the body streams, and a 12s budget
  for the whole unfurl. No rasterizer needed — cards are emitted as SVG and
  rasterised by the browser. A link that can't be previewed stays as text.
- **Boards open ready to edit** — annotation mode on and the grabber selected,
  so the toolbar is visible and the first drag pans rather than draws.

### Fixed

- **Z-order changes were silently dropped.** Position in the annotation list
  *is* z-order, but the diff keyed purely by uuid, so a pure reshuffle produced
  an empty delta: bringing a caption in front of an image was neither saved nor
  sent to the other viewers. Deltas now carry the full uuid order and the
  client re-imposes it — needed on every delta, not just reorders, because
  applying an edit removes and re-adds shapes and re-adding appends.
- **An unstamped boards table was assumed to be current.** With the
  `COMMENT ON TABLE` version marker missing — a table predating stamping, or a
  dump that dropped comments — `read_version/1` returned a hardcoded `1`.
  `mix phoenix_kit.update` then generated nothing, `create_if_not_exists` made
  a forced re-run a no-op, and the mismatch surfaced only at runtime as
  `column p0.uuid does not exist`, with no upgrade path out. The version is now
  inferred from the table's actual columns, and `up/1` refuses a table matching
  no known version, with recovery instructions.
- **Link previews could reach private addresses through a redirect.** The hero
  image fetch let `Req` follow redirects itself, so the address check ran on
  the first hop only and a `Location` header could point anywhere — including
  at a cloud metadata endpoint, whose response was then inlined into the card.
  Page and hero now share one guarded walk that checks every hop.
- **A failed link preview could take the board down.** The unfurl ran unrescued
  in the LiveView process, so a raise anywhere in fetch/parse/render cost the
  user their board view rather than just the preview.
- **A page body was capped only after being read in full**, so a URL serving
  gigabytes cost gigabytes before it was rejected.
- **Repeated pastes of an image missing from storage returned a dead URL.** The
  upload path short-circuited on a checksum lookup, skipping the check that
  re-stores an object that has gone missing from its bucket.
- **A timed-out upload could hand a later paste the wrong image.** Replies are
  paired with requests by order; dropping a timed-out request from the queue
  let a late reply settle the next one instead.

### Changed

- `fresco` and `etcher` are now pinned `~> 0.10`. `fresco` matches PhoenixKit
  core exactly; `etcher` is deliberately tighter than core's `~> 0.9` because
  `setImageUploader` and `setLinkUnfurler` arrived in 0.10.0, and core's
  constraint would resolve 0.9.0 and leave both features silently degraded.
- New dependencies for link previews: `req`, `floki`, `open_fresco`.
- **Hosts should raise the LiveView socket's `max_frame_size`** — see the
  README. This is headroom for the embed fallback, not the normal path.

## [0.1.0] — 2026-07-22

Initial release.

### Added

- **Boards admin** — a `Boards` sidebar tab; create, open, and delete
  collaborative infinite-canvas boards (`/admin/boards`, `/admin/boards/:id`).
- **Collaboration** — multiple people on one board see each other's shapes,
  text, and images appear live (Etcher annotations synced over PubSub, echo
  suppressed server-side; deltas applied without a canvas remount).
- **Presence + live cursors** — a roster of who's viewing and their cursors,
  in canvas coordinates (so they track each viewer's pan/zoom), over the
  board's PubSub topic.
- **DB persistence** — one row per board in `phoenix_kit_boards`; the
  `Fresco.Canvas` document lives in the `data` jsonb column. Table created by
  the versioned migration coordinator (`mix phoenix_kit.update`).
- **Zero JS setup** — reuses the fresco/etcher engines PhoenixKit core already
  loads; the collaboration hook ships via `js_sources/0`.
