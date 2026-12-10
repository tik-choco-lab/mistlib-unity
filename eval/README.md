# Isolated connection evaluation

This directory measures first connection, message exchange, and reconnection between MistLib peers on
**one machine, over loopback only**. It is outside the UPM package and is not shipped to users.

Every peer runs engine **0.7.1**, the version this package bundles:

| Peer | What runs |
| --- | --- |
| `native` | The package's `Runtime/Plugins/Linux/x86_64/libmistlib.so`, called through Python ctypes in its own process (`native_peer.py`) |
| `web` | `@tik-choco/mistlib@0.7.1` (wasm) in a headless Chromium tab from Playwright (`web_peer.html`), one browser context per peer |
| `csharp` | The package's real `Runtime/**/*.cs` compiled against a small UnityEngine stub on .NET (`csharp/`). This is **not** Unity Mono or IL2CPP. It needs a .NET 8 SDK in `.cache/dotnet`. When `dotnet build` fails (for example because a sandbox blocks NuGet's named mutexes), `csharp/build-csc.sh` compiles it with the SDK's C# compiler directly; the pair is skipped only if that fails too. |

Discovery uses `relay.mjs`, a minimal Nostr relay on `127.0.0.1`. Every peer gets this configuration:

```json
{"signaling":{"mode":"nostr","nostr":{"relays":["ws://127.0.0.1:<port>"],
  "inviteSalt":"mistlib-unity-eval","inviteCode":"<random per run>"}},"iceServers":[]}
```

Engine 0.7.1 takes ICE servers as the flat `iceServers` key; a nested `webrtc` object is rejected.

## Run

Linux x86_64, Node 22 or newer, Python 3. Playwright 1.65.2 uses Chromium revision 1255
(`npx playwright install chromium` if it is not cached).

```sh
cd eval
npm ci
node run.mjs                                   # all pairs and scenarios, 10 trials each
node run.mjs --pairs native-web --trials 3 --scenarios first
```

| Option / variable | Default | Meaning |
| --- | --- | --- |
| `--pairs` | `native-native,native-web,web-web,csharp-native` | Pairs to run. Peer `a` survives; peer `b` is restarted in reconnect scenarios. |
| `--scenarios` | `first,messages,reconnect` | See below. |
| `--trials` | `10` | Trials per pair and scenario. |
| `--timeout` | `60` | Seconds before a step counts as failed. |
| `--chromium-mdns` | off | Keep Chromium's mDNS host-candidate obfuscation (the browser default). |
| `EVAL_HELLO_METHOD` | `3` | `MistDeliveryMethod` of the test message that decides "connected both ways" (3 is `ReliableUnordered`). |
| `EVAL_HELLO_AFTER_CONNECTED` | off | `1`: each side sends the test message only after it has seen `PeerConnected` for the other. |
| `EVAL_NATIVE_LIB` | bundled 0.7.1 | Another `libmistlib.so`, for comparing engine versions (native pairs only). |

Each run writes `results/<UTC timestamp>/results.json` (raw data) and `summary.md`. `results/` is
not committed.

The results in [COMPATIBILITY.md](../COMPATIBILITY.md#isolated-connection-evaluation) came from:

```sh
node run.mjs --pairs native-native,native-web,web-web               # main tables
EVAL_HELLO_METHOD=0 node run.mjs --pairs native-native,native-web,web-web --scenarios first
EVAL_HELLO_METHOD=0 EVAL_HELLO_AFTER_CONNECTED=1 node run.mjs --pairs native-native,native-web,web-web --scenarios first
EVAL_HELLO_METHOD=1 node run.mjs --pairs native-native,native-web,web-web --scenarios first
node run.mjs --pairs native-web,web-web --scenarios first --trials 5 --chromium-mdns
EVAL_HELLO_METHOD=0 EVAL_NATIVE_LIB=/path/to/0.7.3/libmistlib.so node run.mjs --pairs native-native --scenarios first
```

## Manual checks with the browser counterpart

`browser_peer.html` is the other side for the Basic Room sample: join, see `PeerConnected`, send a
message, and see the reply. It makes no requests beyond the files it is served from and the relay URL
you enter, and it sets `iceServers: []`.

```sh
cd eval
npm ci
node relay.mjs 7777                                      # terminal 1
python3 -m http.server 8000 --bind 127.0.0.1             # terminal 2, in eval/
```

Open `http://localhost:8000/browser_peer.html` and press **Join**. The defaults are relay
`ws://127.0.0.1:7777`, invite salt `mistlib-unity-check`, invite code `local-1`, and room `lobby`; the
URL query (`?relay=&salt=&code=&room=`) overrides them. The page shows the config it uses. Put that
JSON in the sample's **Config Json**, keep the room `lobby`, and enable **Reply To Messages**.

- **A, first message:** in a clean Unity project, import the sample and enter Play Mode. After the
  page lists the peer, send a message. The page shows `Round trip complete`.
- **B, repeated Play Mode:** stop Play Mode and start it again in the same Editor, several times,
  leaving the page joined. Each time the old peer ID should disappear, a new one should appear, and a
  message should make the round trip. An empty **Node Id** gives a new ID each time.

**Join** after **Leave** uses a new node ID.

## Automated browser check

```sh
cd eval
npm ci
node check-browser-page.mjs                    # or from the repository root: just check-browser-page
node check-browser-page.mjs --chromium-mdns    # keep the browser's default mDNS obfuscation
```

It starts the relay and an HTTP server on free `127.0.0.1` ports, opens `browser_peer.html` in
headless Chromium, and runs a native peer that replies like the sample with **Reply To Messages** on:

- A: both sides see `PeerConnected`, the page sends one message, and the reply comes back.
- B: the native peer leaves all rooms, initializes again with a new node ID in the same process, and
  rejoins, three times. Each time the page sees `PeerDisconnected` for the old ID, `PeerConnected` for
  the new one, and a round trip.
- The page then leaves and joins with a new ID, and a round trip works again.

It prints a pass/fail line with timings per step and exits non-zero on failure. It is a proxy: it does
not run Unity, the C# sample, or Play Mode.

A page that stays joined sometimes stops connecting to the re-initialized peer (the
[known issue](../COMPATIBILITY.md#known-issue-an-open-browser-page-stops-connecting-to-new-sessions)).
When the page reports no `PeerConnected` within 15 s, the check applies the documented recovery
(**Leave**, then **Join** in the page), marks the step `PASS (known issue: page stalled, recovered)` with
`stalledMs` and `recoveredMs`, and still requires the round trip. `--strict` fails on a stall instead.

| Option / variable | Default | Meaning |
| --- | --- | --- |
| `--strict` | off | A stall fails the check. |
| `--chromium-mdns` | off | Keep Chromium's mDNS host-candidate obfuscation. |
| `CHECK_REJOINS` | `3` | Same-process re-initializations of the native peer. |
| `CHECK_REJOIN_PAUSE_MS` | `0` | Pause between leaving and the next initialization. |
| `CHECK_STALL_MS` | `15000` | Wait for `PeerConnected` before a re-initialization counts as stalled. |
| `CHECK_STEP_TIMEOUT_MS` | `30000` | Timeout of every other step. |
| `CHECK_NATIVE_LIB`, `CHECK_WASM_DIR` | bundled 0.7.1, `node_modules/@tik-choco/mistlib` | Another native library and wasm package directory, to compare engine versions. Use the same version on both. |

## Compile check

```sh
bash eval/compile-check.sh                     # or: just compile-check
```

Builds the package `Runtime/` (also with `UNITY_EDITOR` defined), both samples, and every C# example
in the READMEs and the Agent Skill that declares a type, against `csharp/UnityStub.cs` as C# 9 /
.NET Standard 2.1. It calls the SDK's C# compiler directly, so it needs no NuGet restore or network.
It needs a .NET 8 SDK in `eval/.cache/dotnet` and prints the install command if there is none. The stub
only declares the signatures in use, so this is not a Unity compile.

## Scenarios

- `first`: two fresh peers, fresh room. Times from the join call to `RoomJoined`, to
  `PeerConnected`, and until a test message has arrived in both directions. The test message is
  resent every 200 ms until it arrives.
- `messages`: after connecting, 200 messages per delivery method in each direction, 5 ms apart,
  first as direct messages and then as room broadcasts: received, duplicates, out of order,
  latency.
- `kill-only`: peer `b` is killed (process SIGKILL, or tab closed). Time until `a` reports
  `PeerDisconnected`.
- `kill-same-id`, `kill-new-id`: `b` is killed and started again at once with the same or a new
  node ID. Time until both ways work again.
- `reinit-new-id`: `b` calls `leave_all_rooms`, registers its callbacks again, and calls
  `init_with_config` with a new node ID and `join_room` in the same process. This replays what a
  second Play Mode session does in one Unity Editor process, without Unity.

`--scenarios reconnect` runs the last four; each can also be named on its own, for example
`--scenarios first,reinit-new-id`.

## Isolation and limits

- Peers talk only to the loopback relay and to each other. The run stops if `get_config` does not
  read back exactly the loopback relay and an empty `iceServers`.
- Every 250 ms the orchestrator lists the sockets of its child processes (Python, Chromium and its
  network service, .NET) from `/proc` and records any non-loopback remote address. Unconnected UDP
  sends are not visible this way, and short-lived sockets can be missed. For a hard guarantee, run
  it in a network namespace that only has loopback.
- Chromium aborts and counts every request to a host other than `127.0.0.1` or `localhost`.
  Chromium runs with `--disable-features=WebRtcHideLocalIpsWithMdns` unless `--chromium-mdns` is
  given.
- One machine and loopback: no NAT, packet loss, STUN, or TURN; no Windows, macOS, or second
  device; no Unity Editor or Unity player. The `csharp` peer covers the package's C# layer on .NET
  only.
- Latency is receive minus send wall-clock time. Browser clocks have 1 ms resolution, so native-web
  latencies can be slightly negative.
