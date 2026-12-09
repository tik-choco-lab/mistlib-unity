# Compatibility and verified scope

This page lists which versions work together and what has actually been checked. "Supported"
means the combination the projects intend to work. "Checked" means someone ran it and saw it
work on the date given. Anything not in a "Checked" row has not been verified.

## Versions

| mistlib-unity package | Bundled engine | Unity | Native plug-ins |
| --- | --- | --- | --- |
| 0.7.1 (`main`, tag `v0.7.1`) | MistLib 0.7.1, exact match required at `Initialize` | 6000.0 or later | Windows x86_64, Linux x86_64 (glibc ≥ 2.34, OpenSSL 3), macOS ARM64 (macOS ≥ 11) |

Android, iOS, WebGL, Windows ARM64, Intel Mac, and universal macOS players are not supported.

Related releases, as of 2026-12-10:

| Project | Engine it uses |
| --- | --- |
| [mistlib](https://github.com/tik-choco-lab/mistlib/releases) stable (`latest` on npm) | 0.7.3 |
| mistlib prerelease (`beta` on npm) | 0.8.0-beta.6 |
| [mistlib-examples](https://github.com/tik-choco-lab/mistlib-examples) wrappers and the five-minute browser tutorial | 0.8.0-beta.6 |
| This package | 0.7.1 |

The native C ABI exported by 0.7.1, 0.7.3, and 0.8.0-beta.6 has the same function list. None of
them has a shutdown or callback-unregistration function.

## Mixing engine versions between peers

**Supported:** every peer in a room runs the same engine version and the same discovery settings.

**Checked (2026-12-10, Linux x86_64, native libraries driven directly, default config, two processes
on one machine, public Nostr relays):** a 0.7.1 peer joined the same room as a 0.7.3 peer and as a
0.8.0-beta.6 peer. Both sides reported `PeerConnected` and AOI events, and room-wide broadcasts
arrived in both directions with `Unreliable` (2). With 0.8.0-beta.6 they also arrived with
`ReliableOrdered` (0) and `ReliableUnordered` (3).

This was a spot check, not a compatibility promise. It did not cover the browser (wasm) engine,
Windows or macOS, NAT traversal between networks, storage, media, or non-default configuration.
If a mixed-version pair does not connect, align the versions before debugging anything else.

## Repeated Play Mode in one Editor

The engine runtime cannot be unloaded, and native callbacks cannot be unregistered. What this
means in practice:

| Scenario | Status |
| --- | --- |
| Run the same process again: `init_with_config` → join → `leave_all_rooms` → `init_with_config` again (new or same node ID) → join | **Checked** at the native level (0.7.1, Linux x86_64, 2026-12-10): three runs in one process, each with `RoomJoined` and `PeerConnected`. Each run's broadcasts reached a peer in another process with `ReliableOrdered` (0), `UnreliableOrdered` (1), and `Unreliable` (2); with `Unreliable` the peer's broadcasts also arrived in every run. The peer saw `PeerDisconnected` and then `PeerConnected` again for each restart. |
| No callbacks after `leave_all_rooms` | **Checked** at the native level: after `RoomLeft`, no further callback fired for 20 s while the remote peer kept sending. |
| Unity Editor, Play Mode entered more than once, with or without domain reload | **Not verified.** No Unity Editor was available for this check. If a node stops producing events, restart the Editor (and any Multiplayer Play Mode virtual players). |

The native results above are why `MistClient` leaves all rooms before Unity reloads scripts.
Starting with the next package release, the Editor also disposes a client that is still
initialized when Play Mode ends or before a script reload, and logs a warning. Dispose clients
yourself, for example from `OnDestroy` or with `MistRuntimeHost`.

## Package checks

`bash scripts/validate-package.sh` checks the package layout, version declarations, native exports,
and the three SHA-256 checksums. `scripts/scan-secrets.sh` scans files and native binary strings.
Both passed on 2026-12-10. The NUnit tests in `Tests/Editor` run only inside Unity. They were not
run for this page.
