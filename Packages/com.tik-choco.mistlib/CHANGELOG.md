# Changelog

## Unreleased

- Docs: added `llms.txt` (outside the package) and an "API reference" section to the READMEs (en/ja/zh)
  that lists every public type and member. `scripts/check-docs.mjs` now fails when a public member of
  `Runtime/API` is missing from it, or when `llms.txt` disagrees with the package version, engine
  versions, install URL, or `Justfile` recipes; `just bump` updates `llms.txt` with the READMEs.
- Added the Agent Skill `skills/mistlib-unity` (outside the package): route choice between this package
  and the mistlib-examples wrapper, integration rules, and two separate checks, A (a clean project's
  first exchange with a browser) and B (repeated Play Mode sessions). The READMEs (en/ja/zh) gained a
  "Check your setup" section, and the Japanese and Chinese READMEs now carry the full event table and
  the maintainer note. `scripts/check-docs.mjs` (in CI and `just check`) keeps the READMEs and the skill
  in agreement.
- Added `eval/browser_peer.html` (a browser peer on engine 0.7.1 for checks A and B),
  `eval/check-browser-page.mjs` (its automated proxy), and `eval/compile-check.sh` (runtime, samples,
  and README C# snippets against the UnityEngine stub).
- Docs: `COMPATIBILITY.md` records a known issue: a browser page that stays joined while the other peer
  re-initializes repeatedly sometimes stops connecting to the new node ID (engines 0.7.1 and
  0.8.0-beta.6); **Leave** then **Join** in the page recovers it.
- Basic Room sample: added **Reply To Messages** (off by default), which answers the sender with
  `Unity got: <text>`. Received messages are now logged as UTF-8 text, and peer connect and disconnect
  are logged with the peer ID.
- Docs: added the isolated connection evaluation of 2026-12-10 to `COMPATIBILITY.md` (first connection,
  message exchange, and reconnection between native, browser, and mixed peers on engine 0.7.1, on one
  machine over loopback). The READMEs now say to send to a peer only after its `PeerConnected`: in the
  evaluation, `ReliableOrdered` messages sent from the join onward first got through 8.4–9.2 s after
  the join in 22 of 30 trials, and within 20 ms of `PeerConnected` in 30 of 30 when the sender waited.
- Docs: the READMEs explain that a partial `ConfigJson` uses the flat keys `GetConfigJson()` returns
  (`iceServers`, not a nested `webrtc` object), that a later `Initialize` in the same process starts
  from the previous configuration, and how to try two nodes on one machine with a loopback relay and
  no external services. The `ConfigJson` rejection message names the flat-key rule.
- Added `eval/` (outside the package): the harness used for the evaluation, with a minimal loopback
  Nostr relay (`eval/relay.mjs`).

- Docs: added a "Which MistLib package?" guide to the READMEs (browser tutorial first, this package vs.
  the mistlib-examples Unity wrapper vs. mistlib, engine-version matching, and MistNet as a separate
  earlier library). Moved the maintainer note to the end of the English README.
- Editor: a `MistClient` still initialized when Play Mode ends (if it was initialized in Play Mode) or
  before a script reload is now disposed with a warning. It leaves every room, so the native engine,
  which cannot unregister callbacks, stops calling into scripts Unity is about to unload. A native
  check showed no callbacks after `leave_all_rooms`. With domain reload disabled, the next Play Mode
  session no longer fails because a forgotten client still holds the process.
- The error for a second initialized client now says to dispose the first one or use another process.
- Docs: added `COMPATIBILITY.md` with the supported versions, the engine versions used by related
  projects, and the native re-run and mixed-version checks run on 2026-12-10. Unity Editor
  behaviour is listed as not verified. The READMEs now say mixed engine versions are unsupported rather
  than unable to connect, and describe Play Mode re-runs as not verified in Unity.

## [0.7.1] - 2026-10-26

- Require exactly MistLib engine 0.7.1; the package version matches the engine version.
- Breaking: renamed `MistEventType.Join` / `Leave` to `PeerConnected` / `PeerDisconnected` (2 / 3), with no
  compatibility aliases. The existing `AreaOfInterest*` names and native values 0–9 are unchanged.
- Added `RoomJoined` (10), `RoomJoinFailed` (11), and `RoomLeft` (12) to the unified application
  event contract. Media codes 100/101 remain reserved for wasm's separate callback API.
- Basic Room reports asynchronous join results and completed leaves. Capsule Sync waits for
  `RoomJoined` before publishing, displays join failures/room exits, and hides peers on room exit
  or `AllConnectionsLost`; room events are handled before filtering empty/self senders.
- Pinned all 13 application event values in contract tests and documented the unified payloads.
- Bundled the official MistLib 0.7.1 release libraries for Linux x86_64, Windows x86_64, and macOS
  ARM64; updated all three SHA-256 checksums and source/license provenance to tag `v0.7.1`.

## [0.7.0] - 2026-10-26

- Bundled MistLib 0.7.0 for Windows x86_64, Linux x86_64, and macOS ARM64; updated binary checksums
  and required exports. Initialization still requires an exact engine version match.
- Added `LeaveAllRooms()` and use native `leave_all_rooms` during disposal. `LeaveRoom(roomId)`
  continues to use `leave_room_id`, the per-room native entry point in 0.7.0.
- Added `MistDeliveryMethod.ReliableUnordered` (code 3), with reliable ordered fallback on peers
  without support, and demonstrated it in Basic Room.
- Added static `MistClient.GetNativeVersion()` and `GetNativeBuildInfoJson()` queries that do not
  require client initialization; initialized clients also expose version and build information.
- The engine now enables the CP50 storage transfer defaults, including reliable unordered bulk
  transfers and adaptive pacing. Configuration JSON continues to pass through to the engine.

- Moved the UPM package into `Packages/com.tik-choco.mistlib`; Git installs now use
  `?path=Packages/com.tik-choco.mistlib` before the revision fragment. Repository READMEs and
  development scripts remain outside the package and no longer carry Unity metadata.

- Added English, Japanese, and Simplified Chinese READMEs with matching installation, lifecycle,
  platform, and configuration privacy guidance.
- Removed resolved configuration JSON from Basic Room startup logs.
- Added current-file and native-string secret scanning to validation and release workflows, pinned
  workflow actions to commits, and disabled checkout credential persistence.
- Validation checks package metadata, tarball contents, local documentation links, and sample
  assembly definitions.

- `MistClientOptions` now runs with every field empty: an empty `ConfigJson` sends `{}` so the engine
  applies its own defaults, and an empty `NodeId` becomes a generated unique ID.
- `SignalingUrl` and `ConfigJson` are now both optional; supplying both is still rejected.
- Added `MistRuntimeHost.Copy Effective Config JSON`, which fills the Inspector field from
  `MistClient.GetConfigJson()` instead of from defaults restated in C#.
- Added the **Capsule Sync** sample: a locally driven capsule plus one capsule per peer, labelled
  with the coordinates each node reports, so position sync is visible rather than only logged.
- Fixed remote-capsule rollback by making the sequenced high-rate broadcast authoritative for
  rendering; AOI-scoped engine position snapshots now refresh liveness without changing position.
- Remote capsules are now hidden and pooled when they leave the AOI. Delayed position messages
  cannot make them reappear, and a returning peer is placed at its first fresh broadcast position
  before rendering resumes.
- `validate-package.sh` now checks that every sample declared in `package.json` exists.

## [0.6.2] - 2026-09-10

- Created the standalone `com.tik-choco.mistlib` UPM package.
- Added Windows x86_64, Linux x86_64, and macOS ARM64 native libraries from MistLib 0.6.2.
- Added native version verification, non-null zero-length FFI inputs, and main-thread callback pumping.
- Added a minimal room sample, package validation, and release packaging workflow.
