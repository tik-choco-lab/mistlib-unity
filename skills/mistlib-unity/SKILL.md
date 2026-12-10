---
name: mistlib-unity
description: Add MistLib peer-to-peer networking (WebRTC rooms found through Nostr relays) to a Unity 6 desktop project with the com.tik-choco.mistlib package from mistlib-unity (MistClient / MistRuntimeHost, bundled engine 0.7.1). Covers choosing between this package and the mistlib-examples Unity wrapper (MistEngine, engine 0.8.0-beta.6), starting from the Basic Room and Capsule Sync samples, and two separate checks — a clean Unity project's first message exchange with a browser, and repeated Play Mode sessions in one Editor. Use when a task mentions MistLib, mistlib-unity, com.tik-choco.mistlib, MistClient, MistRuntimeHost, or P2P rooms in Unity.
---

# MistLib in Unity (mistlib-unity)

Facts in this skill match the repository's `README.md`, `COMPATIBILITY.md`, and package
`Packages/com.tik-choco.mistlib` (version 0.7.1, engine 0.7.1). If they disagree, the package source
and `COMPATIBILITY.md` win; report the mismatch.

## 1. Pick the route first

There are two Unity packages. Both are named `com.tik-choco.mistlib`, so a project can hold only one.

| Situation | Route | C# entry point | Engine |
| --- | --- | --- | --- |
| Add P2P networking to a Unity desktop app with a released engine bundled (**recommended default**) | This package, installed by Git URL | `TikChoco.MistLib.MistClient`, `MistRuntimeHost` | 0.7.1, bundled |
| Connect Unity to the hosted browser tutorial or demos, or try the beta engine | Unity wrapper in [mistlib-examples](https://github.com/tik-choco-lab/mistlib-examples/tree/main/wrappers/unity) | `MistLib.MistEngine` (singleton component) | 0.8.0-beta.6, from `just fetch 0.8.0-beta.6` |

Rules:

- Every peer in a room must run the same engine version. The hosted browser tutorial and demos load
  engine 0.8.0-beta.6, so this package (0.7.1) is not a supported partner for them. To pair this
  package with a browser, use `eval/browser_peer.html` from this repository, which loads engine 0.7.1.
- Before editing, find out which package the project already has: look in `Packages/manifest.json`
  for `com.tik-choco.mistlib` and its URL (`mistlib-unity.git?path=Packages/com.tik-choco.mistlib` is
  this package; a local `file:` path to `wrappers/unity/MistLib` is the mistlib-examples wrapper), and
  grep the scripts for `TikChoco.MistLib` versus `using MistLib;`. Do not mix the two APIs.
- If the task needs the mistlib-examples route, follow that repository's README section
  "Exchange messages between Unity and a browser" and its `COMPATIBILITY.md`; the rest of this skill
  is about this package.

## 2. Install

Requirements: Unity 6000.0 or newer; Windows x86_64, Linux x86_64 (glibc 2.34+, OpenSSL 3), or macOS
on Apple silicon (11+). Android, iOS, WebGL, Windows ARM64, and Intel or Universal macOS are not
supported.

Add to `Packages/manifest.json` (or Package Manager > Install package from Git URL):

```json
{
  "dependencies": {
    "com.tik-choco.mistlib": "https://github.com/tik-choco-lab/mistlib-unity.git?path=Packages/com.tik-choco.mistlib#main"
  }
}
```

Use a commit hash after `#` for a fixed revision. A local clone can be installed with **Install package
from disk** on `Packages/com.tik-choco.mistlib/package.json`.

## 3. Integrate from the samples

Import a sample from Package Manager (MistLib > Samples) and copy from it rather than writing from
scratch:

| Sample | Start from it when |
| --- | --- |
| Basic Room (`BasicRoomExample`) | You need the lifecycle, room events, logging, and a message round trip. **Reply To Messages** answers each message with `Unity got: <text>`. |
| Capsule Sync (`CapsuleSyncExample`) | You need position sync: `UpdatePosition`, area of interest, and sequenced broadcasts. |

The minimal shape (same as the README's "Minimal use"):

```csharp
using TikChoco.MistLib;
using UnityEngine;

public sealed class RoomExample : MonoBehaviour
{
    private MistClient client;

    private void Start()
    {
        client = new MistClient();
        client.EventReceived += item =>
            Debug.Log($"MistLib: {item.Type} from {item.FromNodeId}");
        client.Initialize(new MistClientOptions { InitialRoom = "lobby" });
    }

    private void Update()
    {
        if (client != null && client.IsInitialized)
            client.PumpCallbacks();
    }

    private void OnDestroy() => client?.Dispose();
}
```

`MistRuntimeHost` is the component form: it owns a `MistClient`, pumps callbacks in `Update`, and
disposes in `OnDestroy`. The README's [API reference](../../README.md#api-reference) lists every public
member, including rooms, `SendMessage`, storage, and configuration; the docs check keeps it in step with
the package source.

Rules that prevent the common failures:

1. **One initialized `MistClient` per process.** A second `Initialize` throws
   `InvalidOperationException`. Two nodes need two processes (Editor plus a build, two builds, or
   Multiplayer Play Mode virtual players), never two components in one scene.
2. **Always `Dispose()`** (from `OnDestroy`, or let `MistRuntimeHost` do it). The native runtime cannot
   be unloaded or have its callbacks unregistered; `Dispose()` leaves every room so the engine stops
   calling into scripts. The Editor disposes a forgotten client on Play Mode exit or script reload and
   logs a warning — treat that warning as a bug in your code.
3. **Call `PumpCallbacks()` every frame** on the thread that called `Initialize`; events are queued
   until then.
4. **Wait for `RoomJoined` (10)** before treating the room as ready, and **send to a peer only after
   its `PeerConnected` (2)**. With `ReliableOrdered`, an early message can hold back later ones for
   about 8 s. Room events (10–12) have an empty `FromNodeId`; check `RoomId` before filtering on the
   sender.
5. **Leave `NodeId` empty** so each session gets a new `unity-…` ID. Reusing an ID right after leaving
   delays reconnection.
6. **`ConfigJson` is partial and flat**: only the keys you set are overridden, using the keys
   `GetConfigJson()` returns (`aoiRange`, `iceServers`, the `signaling` object). A nested
   `{"webrtc":{"iceServers":[]}}` is rejected. `SignalingUrl` and a non-empty `ConfigJson` cannot be
   combined. Configuration persists for the whole process, so the next Play Mode session starts from
   the previous session's settings.
7. **Discovery scope**: an empty `ConfigJson` uses public relays and STUN with a placeholder invite —
   fine for trying samples. For a real deployment set `signaling.nostr.relays`, `inviteSalt`, and
   `inviteCode` (all peers identical). Never commit real invite codes, TURN credentials, or keys, and
   do not log `GetConfigJson()` output.

Event codes: 0 `Raw`, 1 `Overlay`, 2 `PeerConnected`, 3 `PeerDisconnected`, 4 `Neighbors`,
5 `AreaOfInterestEntered`, 6 `AreaOfInterestLeft`, 7 `NodePositionUpdated`, 8 `AreaOfInterestNodes`,
9 `AllConnectionsLost`, 10 `RoomJoined`, 11 `RoomJoinFailed`, 12 `RoomLeft`. Delivery methods:
0 `ReliableOrdered`, 1 `UnreliableOrdered`, 2 `Unreliable`, 3 `ReliableUnordered`.

## 4. Verify — two separate checks

Run and report them separately; passing one says nothing about the other.

| Check | Question it answers | Procedure |
| --- | --- | --- |
| A. First exchange | Does a clean Unity project with this package join a room with a browser, see `PeerConnected`, and complete a message round trip? | [references/check-a-first-exchange.md](references/check-a-first-exchange.md) |
| B. Play Mode repetition | In one Editor, do later Play Mode sessions (with and without domain reload) join again, get a new node ID, and exchange messages, with no warnings or stale callbacks? | [references/check-b-play-mode.md](references/check-b-play-mode.md) |

Both use the loopback relay and `eval/browser_peer.html` from a clone of this repository, so they
need no external service. Automated proxies that do not need Unity (run from the repository root):

| Command | What it proves | What it does not |
| --- | --- | --- |
| `just check` | Package layout, versions, native checksums, secret scan, and docs consistency (`scripts/check-docs.mjs`) | Runtime behaviour |
| `just compile-check` | Runtime, both samples, and the C# snippets in the READMEs and this skill compile against a UnityEngine stub | A real Unity compile (Mono, IL2CPP) |
| `just check-browser-page` | `browser_peer.html` and a native 0.7.1 peer that replies like Basic Room complete check A's steps, then three same-process re-initializations as in check B | Unity, the C# layer, Play Mode itself |

Report results as **checked** only for what actually ran, with date, OS, Unity version, package
revision, and browser. Unity Editor runs of checks A and B are not yet recorded in
`COMPATIBILITY.md`; until they are, say "not verified in Unity".

## 5. Known issue to expect in check B

With engines 0.7.1 and 0.8.0-beta.6, a browser page that **stays joined** while the Unity side
re-initializes again and again sometimes stops connecting to the new node ID: Unity logs
`RoomJoined` but neither side reports `PeerConnected`. A freshly opened page connects to the same Unity
session at once. Recovery: in the page press **Leave**, then **Join** (it takes a new node ID). See
`COMPATIBILITY.md` for the measured rate. Record such a stall as this known issue, not as a Unity
failure, unless a fresh page cannot connect either.

## 6. Troubleshooting

| Symptom | Likely cause and fix |
| --- | --- |
| `DllNotFoundException` or `PlatformNotSupportedException` | Unsupported platform or missing OS libraries (OpenSSL 3, glibc 2.34, VC++ runtime). |
| `MistNativeException`: "The native engine rejected ConfigJson" | Invalid JSON, unknown or nested keys, or public relays without your own `inviteSalt` and `inviteCode`. Use flat keys. |
| `MistNativeException`: "MistLib native version … does not match" | The loaded library is not 0.7.1, for example plug-ins copied from mistlib-examples. Remove them and reinstall the package. |
| `RoomJoined` but no `PeerConnected` | Peers differ in engine version, relays, `inviteSalt`, `inviteCode`, or room; or the peer's network blocks WebRTC (needs STUN/TURN in `iceServers` across NATs). |
| Messages arrive about 8 s late | Sent with `ReliableOrdered` before `PeerConnected`, or a node ID was reused right after leaving. |
| Second `Initialize` throws `InvalidOperationException` | A client is still initialized in this process; dispose it or use another process. |
| A node stops producing events after a re-run | Restart the Editor (and any virtual players), then report it with the check B record. |
