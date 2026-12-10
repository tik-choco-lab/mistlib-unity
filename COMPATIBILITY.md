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
| Unity Editor, Play Mode entered more than once, with or without domain reload | **Not verified.** No Unity Editor was available for this check. If a node stops producing events, restart the Editor (and any Multiplayer Play Mode virtual players). The procedure to run is [check B](skills/mistlib-unity/references/check-b-play-mode.md). |
| A browser page stays joined while the other peer re-initializes in the same process again and again | **Known issue**, see [below](#known-issue-an-open-browser-page-stops-connecting-to-new-sessions). |

The native results above are why `MistClient` leaves all rooms before Unity reloads scripts.
Starting with the next package release, the Editor also disposes a client that is still
initialized when Play Mode ends or before a script reload, and logs a warning. Dispose clients
yourself, for example from `OnDestroy` or with `MistRuntimeHost`.

## Isolated connection evaluation

**Checked (2026-12-10)** with the harness in [`eval/`](eval/README.md), on one Linux x86_64 machine
(kernel 7.0, glibc 2.43) over loopback only. Discovery used a Nostr relay on `127.0.0.1`, with
`iceServers: []` and a fresh invite code per run. No public relay, relay list, or STUN server was
used. Sampling every 250 ms found 0 sockets with a non-loopback remote address, and the browser
made 0 requests to other hosts.

| Peer | Engine | Runtime |
| --- | --- | --- |
| `native` | 0.7.1, the package's `libmistlib.so` (commit `ec586ec`) | Python 3.14 ctypes, one process per peer |
| `web` | `@tik-choco/mistlib@0.7.1` wasm (commit `ec586ec`) | Headless Chromium 159.0.8154.6 (Playwright 1.65.2), one tab per peer |

Each row has 10 trials with fresh peers and a fresh room. Times are median / p95 in milliseconds.
"Both ways" means a `ReliableUnordered` test message, resent every 200 ms, has arrived in both
directions. It is timed from the join call (first connection) or from when peer b was killed or
left (reconnection). A trial succeeds when both ways work within 60 s.

| Pair | Case | Success | `PeerConnected` | Both ways | Survivor's `PeerDisconnected` |
| --- | --- | --- | --- | --- | --- |
| native–native | First connection | 10/10 | 482 / 675 | 603 / 815 | — |
| native–web | First connection | 10/10 | 607 / 1103 | 613 / 1108 | — |
| web–web | First connection | 10/10 | 619 / 1023 | 620 / 1025 | — |
| native–native | b killed, restarted with the same node ID | 10/10 | 83 / 3046 | 225 / 3233 | 77 / 89 |
| native–web | b (web) closed, reopened with the same node ID | 10/10 | 3354 / 3370 | 3360 / 3385 | 116 / 130 |
| web–web | b closed, reopened with the same node ID | 10/10 | 265 / 272 | 266 / 273 | not reported |
| native–native | b killed, restarted with a new node ID | 10/10 | 31 / 235 | 220 / 422 | 10666 / 12668 |
| native–web | b (web) closed, reopened with a new node ID | 10/10 | 349 / 364 | 357 / 370 | 12656 / 14561 |
| web–web | b closed, reopened with a new node ID | 10/10 | 219 / 265 | 258 / 276 | 10411 / 11811 |
| native–native | b left and re-initialized in the same process with a new node ID (the call order of a second Play Mode session) | 10/10 | 66 / 267 | 254 / 454 | 52 / 53 |
| native–web | Same, b is web | 10/10 | 294 / 300 | 309 / 310 | 53 / 54 |
| web–web | Same | 10/10 | 211 / 312 | 212 / 406 | 3 / 3 |
| native–native | b killed and not restarted | 10/10 | — | — | 12467 / 14671 |
| native–web | b (web) closed and not reopened | 10/10 | — | — | 13964 / 14363 |
| web–web | b closed and not reopened | 10/10 | — | — | 11991 / 12008 |

Message exchange: after the first connection, each side sent 200 messages per delivery method,
5 ms apart, both as direct messages and as room broadcasts. Across the three pairs and 10 trials,
all 96,000 messages arrived, with no duplicates and none out of order. The p95 latency was at most
1.1 ms, measured by wall clock.

What this means for a first connection:

- **Send to a peer only after `PeerConnected` for it.** When both sides sent the test message with
  `ReliableOrdered` from the join onward, it got through only 8.4–9.2 s after the join in 22 of 30
  trials (native–native 2/10, native–web 10/10, web–web 10/10). With a native receiver, only the
  direction from the browser was delayed. The 0.7.1 receiver holds ordered messages that follow a
  missing one for up to 8 s (`REORDER_GAP_TIMEOUT`). When each side waited for `PeerConnected`
  first, all 30 trials got through within 20 ms of the event. `UnreliableOrdered`, `Unreliable`, and
  `ReliableUnordered` were not delayed. As a spot check, native engine 0.7.3 also showed the delay
  in 1 of 10 native–native trials.
- A peer that crashes or closes its tab without leaving is reported as `PeerDisconnected` after
  about 10–15 s. A peer that leaves first is reported within about 50 ms in native–native and
  native–web pairs.
- When a browser peer returns with the same node ID, a native peer took about 3.4 s to reconnect,
  compared with about 0.3 s with a new node ID.
- Chromium hides host addresses behind mDNS names by default. The runs above turned that off
  (`--disable-features=WebRtcHideLocalIpsWithMdns`). With the browser default, 5 of 5 first
  connections still succeeded in each of native–web and web–web, but native–web took 1540 ms
  (median) to `PeerConnected` instead of 607 ms.
- A partial configuration must use the flat `iceServers` key; engine 0.7.1 rejects
  `{"webrtc":{"iceServers":[]}}`.

**Not verified by this evaluation:**

- The Unity Editor and Unity players (Mono or IL2CPP). The `MistClient` C# layer was not run in this
  evaluation because the .NET SDK could not be installed then. A later spot check on 2026-12-10 ran it
  on .NET 8 (not Unity) as `csharp-native`, 3 trials per row, peer b being the C# peer: first
  connection 3/3 (`PeerConnected` median 193 ms, both ways 202 ms), and `Dispose()` followed by a new
  `MistClient` initialized with a new node ID in the same process 3/3 (`PeerConnected` 64 ms, both
  ways 255 ms, survivor's `PeerDisconnected` 52 ms).
- Windows, macOS, and any second device. Peers on one LAN, behind home NATs, on mobile or CGNAT
  networks, or with UDP blocked were not tested, nor were STUN, TURN, packet loss, relay outages,
  more than two peers, long sessions, storage, and media.

## Unity checks A and B

The READMEs and the [Agent Skill](skills/mistlib-unity/SKILL.md) define two separate checks:
[A](skills/mistlib-unity/references/check-a-first-exchange.md), a clean Unity project's first message
round trip with `eval/browser_peer.html`, and [B](skills/mistlib-unity/references/check-b-play-mode.md),
repeated Play Mode sessions in one Editor with that page left open.

| Check | Status |
| --- | --- |
| A in a Unity Editor | **Not run.** No Unity Editor was available. |
| B in a Unity Editor | **Not run.** No Unity Editor was available. |
| Proxy for A and B without Unity: `eval/check-browser-page.mjs` (page in headless Chromium 159, native 0.7.1 peer replying like Basic Room, same-process re-initialization three times) | **Checked** 2026-12-10, Linux x86_64, loopback only: first round trip and three re-initializations passed in every run; some runs hit the known issue below and passed after the page's Leave and Join. |

Add a row here only from a filled-in record of a real run.

## Known issue: an open browser page stops connecting to new sessions

**Checked (2026-12-10, Linux x86_64, loopback relay, `iceServers: []`, headless Chromium 159).** A
browser page stayed joined while a native peer in one process repeatedly left all rooms, registered its
callbacks, initialized with a new node ID, and joined again, the call order of repeated Play Mode
sessions. Sessions followed each other within about a second unless noted.

| Engines | Sessions | Page never reported `PeerConnected` for the new node ID |
| --- | --- | --- |
| 0.7.1 (native and wasm) | 98 | 20 (first stall at session 2–6) |
| 0.7.1, 5 s pause between sessions | 5 | 2 |
| 0.8.0-beta.6 (native and wasm) | 14 | 3 |

- In a stall, the native peer reported `RoomJoined` but neither side reported `PeerConnected`. Waits of
  30 s, and in four cases 90 s, did not end it.
- The stalled peer was the page: a second, fresh page connected to the same native session at once
  (1 of 1), and **Leave** then **Join** in the stalled page (new node ID) connected in 0.5–1.6 s
  (11 of 11).
- With a native peer staying in the room instead of the page, 10 consecutive re-initializations all
  connected (62–3463 ms).

What it means for Unity: in check B, the open browser tab may stop seeing new Play Mode sessions.
This is not a Unity Editor measurement, and public relays and other browsers were not tried. Record a
stall as this issue, recover with **Leave** and **Join** in the page, and treat it as a Unity failure
only if a fresh page cannot connect either. `node check-browser-page.mjs` reports stalls and recovers
them the same way; `--strict` makes a stall fail.

## Package checks

`bash scripts/validate-package.sh` checks the package layout, version declarations, native exports,
and the three SHA-256 checksums. `scripts/scan-secrets.sh` scans files and native binary strings.
Both passed on 2026-12-10. `node scripts/check-docs.mjs` checks that the three READMEs and the Agent
Skill agree on versions, links, code, and API names; it passed on 2026-12-10. `bash eval/compile-check.sh`
compiled the runtime (with and without `UNITY_EDITOR`), both samples, and the C# snippets in the
READMEs and the skill against `eval/csharp/UnityStub.cs` with the C# compiler of .NET SDK 8.0.428
(C# 9, .NET Standard 2.1) on 2026-12-10. That is not a Unity compile. The NUnit tests in
`Tests/Editor` run only inside Unity. They were not run for this page.
