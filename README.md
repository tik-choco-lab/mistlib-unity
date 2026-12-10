<div align="center">

# mistlib-unity

**Peer-to-peer networking for shared 3D spaces in Unity.**

English · [日本語](README.ja.md) · [简体中文](README.zh.md)

</div>

Unity Package Manager bindings for [MistLib](https://github.com/tik-choco-lab/mistlib), with a C# API
and bundled MistLib engine 0.7.1. The package and engine versions both use 0.7.1.
Peers communicate through WebRTC data channels and find each other through Nostr relays. The engine
uses 3D proximity to manage its area of interest and peer connections.

## Which MistLib package?

New to MistLib? Try it without Unity first: the [MistLib site](https://tik-choco-lab.github.io/mistlib/)
gives an overview, and the [5-minute tutorial](https://github.com/tik-choco-lab/mistlib-examples#exchange-messages-in-two-tabs-on-one-computer)
in mistlib-examples connects two browser tabs and exchanges messages using only Python 3 and a browser.

| You want to | Use |
| --- | --- |
| Add P2P networking to a Unity desktop app with a released engine bundled | **This package.** [Install](#install) it, then import the [Capsule Sync](#samples) sample. |
| Try a newer (beta) engine in Unity, connect Unity to the browser demos, or use Python | The Unity wrapper in [mistlib-examples](https://github.com/tik-choco-lab/mistlib-examples/tree/main/wrappers/unity) (Python: its Python wrapper) |
| Use MistLib in a browser or from C/C++ | [mistlib](https://github.com/tik-choco-lab/mistlib) (npm package and native releases) |

- Run the same engine version on every peer; that is the supported setup. This package bundles
  engine 0.7.1, while the browser tutorial and mistlib-examples use 0.8.0-beta.6. A native spot check
  connected 0.7.1 with 0.7.3 and 0.8.0-beta.6, but mixed versions are not guaranteed. See
  [COMPATIBILITY.md](COMPATIBILITY.md) for the version list and what has been checked.
- Both Unity packages are named `com.tik-choco.mistlib` but have different C# APIs
  (`TikChoco.MistLib.MistClient` here, `MistLib.MistEngine` in mistlib-examples). Install only one per project.
- The hosted browser tutorial and demos load engine 0.8.0-beta.6, so they are not a supported partner
  for this package. To test this package against a browser, use `eval/browser_peer.html`, which loads
  engine 0.7.1 (see [Check your setup](#check-your-setup)).
- AI coding agents: [`skills/mistlib-unity/SKILL.md`](skills/mistlib-unity/SKILL.md) is an Agent Skill
  with the same route choice, integration rules, and checks as this README.
- [MistNet](https://github.com/tik-choco-lab/mistnet) is the earlier Unity-only networking library.
  It is a separate project with its own API, not a MistLib wrapper. Start new projects with MistLib.

## Status

This package is **experimental**. The 0.7.1 native ABI has no shutdown or
callback-unregistration function. Use one initialized client per process. `Dispose()` leaves all
rooms and stops managed event delivery, but the native runtime stays alive until the process exits.
Repeated Play Mode sessions in one Editor are not verified in Unity. At the native level, joining
again in the same process after leaving worked ([details](COMPATIBILITY.md#repeated-play-mode-in-one-editor)).
Always dispose the client. The Editor disposes a client that is still initialized when Play Mode ends
or before a script reload, and logs a warning. If a node stops producing events after a re-run,
restart the Editor.

## Requirements

- Unity 6000.0 or newer.
- Windows x86_64, Linux x86_64, or macOS on Apple silicon.
- Windows: Microsoft Visual C++ runtime providing `VCRUNTIME140.dll`.
- Linux: glibc 2.34 or newer and compatible OpenSSL 3 (`libssl.so.3`, `libcrypto.so.3`).
- macOS: the native library targets macOS 11 or newer; also meet your Unity version's OS requirements.
- Outbound HTTPS/WebSocket access for discovery, and WebRTC connectivity through ICE/STUN or TURN.

Android, iOS, WebGL, Windows ARM64, Intel macOS, and Universal macOS players are unsupported.

## Install

The UPM package lives in `Packages/com.tik-choco.mistlib/`. Repository READMEs and development
scripts are outside that directory. When migrating from the old root layout, update the Git
dependency URL to include the `?path=` parameter shown below.

For a local checkout, open Unity Package Manager, choose **Install package from disk**, and select
`Packages/com.tik-choco.mistlib/package.json`.

Add the `main` branch Git URL through Package Manager or put it in
`Packages/manifest.json`:

```json
{
  "dependencies": {
    "com.tik-choco.mistlib": "https://github.com/tik-choco-lab/mistlib-unity.git?path=Packages/com.tik-choco.mistlib#main"
  }
}
```

The fragment after `#` selects a Git branch, tag, or commit. Use `#develop` to install the
development branch. A version reference such as `#v0.7.1` works only after that tag exists.
Branch references follow that branch when you update the package; use a commit hash when you need a
fixed revision.

## Minimal use

Add this component to an empty GameObject. Empty options keep the native engine's defaults, and an
empty `NodeId` generates a unique ID.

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

Native callbacks are copied into managed queues; `PumpCallbacks()` delivers them on the thread that
called `Initialize`, normally Unity's main thread. `MistRuntimeHost` can own the client and pump
callbacks from `Update` for you.

`client.LeaveRoom("lobby")` leaves one room; `client.LeaveAllRooms()` leaves every room.
`Dispose()` also leaves every room. In the 0.7.1 C ABI, per-room leave still uses `leave_room_id`;
the deprecated native `leave_room()` takes no arguments and leaves all rooms.

`SendMessage` accepts these `MistDeliveryMethod` values:

| Value | Code | Delivery |
| --- | --- | --- |
| `ReliableOrdered` | 0 | Reliable, in order |
| `UnreliableOrdered` | 1 | May drop messages, preserves order |
| `Unreliable` | 2 | May drop or reorder messages |
| `ReliableUnordered` | 3 | Reliable, may reorder; falls back to reliable ordered on peers without support |

**Send to a peer only after `PeerConnected` for it.** A message sent earlier can be lost. With
`ReliableOrdered` it can also hold back your following `ReliableOrdered` messages to that peer for about
8 seconds, because the receiver waits for the missing message before it gives up on it. In the
[isolated evaluation](COMPATIBILITY.md#isolated-connection-evaluation), peers that sent `ReliableOrdered`
from the moment they joined first got a message through 8.4–9.2 seconds after the join in 22 of 30
trials. Peers that waited for `PeerConnected` got it through within 20 ms of the event in
30 of 30. The other delivery methods were not held back.

`MistClient.GetNativeVersion()` and `MistClient.GetNativeBuildInfoJson()` query the loaded library
without initializing a client. After initialization, use `client.NativeVersion` and
`client.NativeBuildInfoJson` for the version and exact build details. Initialization requires 0.7.1.

## Events in engine 0.7.1

`MistEventType` uses the engine's unified native/wasm application codes. Package 0.7.1 renames
`Join` to `PeerConnected` and `Leave` to `PeerDisconnected`, without compatibility aliases, to
separate peer connectivity from room lifecycle. The existing `AreaOfInterest*` names spell out AOI
and retain their meaning and values.

| Code | `MistEventType` | `FromNodeId` / `Data` |
| --- | --- | --- |
| 0 | `Raw` | Sender / application bytes |
| 1 | `Overlay` | Sender / overlay application bytes (debugging) |
| 2 | `PeerConnected` | Peer / UTF-8 `joined` |
| 3 | `PeerDisconnected` | Peer / UTF-8 `left` |
| 4 | `Neighbors` | Synthetic `rust` / JSON node array |
| 5 | `AreaOfInterestEntered` | Node / UTF-8 `entered` |
| 6 | `AreaOfInterestLeft` | Node / UTF-8 `left` |
| 7 | `NodePositionUpdated` | Node / JSON `{"x":..,"y":..,"z":..}` on every AOI tick, even without movement |
| 8 | `AreaOfInterestNodes` | Synthetic `rust` / JSON AOI node array |
| 9 | `AllConnectionsLost` | Local node / JSON `{"reason":"allConnectionsLost","connectedCount":0}` |
| 10 | `RoomJoined` | Empty / empty bytes |
| 11 | `RoomJoinFailed` | Empty / UTF-8 failure or cancellation reason |
| 12 | `RoomLeft` | Empty / empty bytes |

Every event carries `RoomId` through the native v2 callback. Handle room events before excluding
empty senders. `Initialize` starts the join; `RoomJoined` reports readiness (also on a rejoin to an
active room). A canceled startup reports `RoomJoinFailed`; `RoomLeft` reports an active session's
completed cleanup, once per room when leaving all rooms. `AllConnectionsLost` fires once after a
tick observes a previously connected session become empty, rearms after reconnection, and does not
fire for an initially empty room or explicit leave.

Codes 100/101 remain reserved for the separate wasm media callback (`TrackAdded`/`TrackRemoved`);
this native Unity wrapper has no corresponding media callback and does not add them to `MistEventType`.

## API reference

Every public type is in the `TikChoco.MistLib` namespace (assembly `TikChoco.MistLib`).
`node scripts/check-docs.mjs` fails when a public member is missing here.

`MistClient` (`IDisposable`). Only one initialized client per process; call its methods on the thread
that called `Initialize`.

| Member | Use |
| --- | --- |
| `GetNativeVersion()`, `GetNativeBuildInfoJson()` | Static. Version and build details of the loaded library, without initializing |
| `Initialize(MistClientOptions options)` | Starts the node and joins `InitialRoom`. Throws `InvalidOperationException` when another client is initialized, `MistNativeException` when the engine rejects the configuration or is not 0.7.1 |
| `IsInitialized`, `NodeId`, `NativeVersion`, `NativeBuildInfoJson` | State after `Initialize`. `NodeId` is the generated ID when the option was empty |
| `EventReceived` | `Action<MistEvent>`, raised from `PumpCallbacks` |
| `LogReceived` | `Action<MistLogEvent>`, raised from `PumpCallbacks` |
| `PumpCallbacks(int maximumPerQueue = 1024)` | Delivers queued events and logs. Call every frame |
| `JoinRoom(string roomId)`, `LeaveRoom(string roomId)`, `LeaveAllRooms()` | Room membership. Watch `RoomJoined`, `RoomJoinFailed`, and `RoomLeft` |
| `SendMessage(string targetNodeId, byte[] data, MistDeliveryMethod deliveryMethod = MistDeliveryMethod.Unreliable, string roomId = null)` | An empty `targetNodeId` sends to every connected peer in the room. Pass `roomId` when the node is in more than one room |
| `UpdatePosition(Vector3 position, string roomId = null)` | Position for the area of interest. Game state goes through `SendMessage` |
| `GetConfigJson()`, `SetConfigJson(string configJson)` | Read or change the engine configuration ([Configuration and privacy](#configuration-and-privacy)) |
| `GetStatsJson()` | Engine statistics as JSON |
| `StorageAdd(string name, byte[] data)`, `StorageAddAt(string name, byte[] data, Vector3 position)` | Stores a content-addressed blob and returns its CID, or `null` |
| `StorageGet(string cid)` | Returns the blob, or `null` when it is not available |
| `Dispose()` | Leaves every room and stops event delivery. The native runtime stays loaded ([Status](#status)) |

Other types:

| Type | Members |
| --- | --- |
| `MistClientOptions` | `NodeId`, `SignalingUrl`, `ConfigJson`, `InitialRoom`; constant `EngineDefaultsJson` (`{}`) |
| `MistEvent` | `Type` (`MistEventType`), `RoomId`, `FromNodeId`, `Data` (`byte[]`) |
| `MistLogEvent` | `Level` (`MistLogLevel`: `Debug`, `Info`, `Warning`, `Error`), `Message` |
| `MistDeliveryMethod` | See [Minimal use](#minimal-use) |
| `MistRuntimeHost` | `MonoBehaviour`. `Initialize(MistClientOptions options)`, `Client`; pumps callbacks in `Update` and disposes in `OnDestroy` |
| `MistVersion` | Constants `Package` and `Engine` |
| `MistNativeException` | Thrown when the native library rejects a call or returns invalid data |

## Samples

Import samples from the Package Manager window.

| Sample | What it demonstrates |
| --- | --- |
| [Capsule Sync](Packages/com.tik-choco.mistlib/Samples~/CapsuleSync/README.md) | Move a local capsule with WASD or arrow keys and see peer capsules follow sequenced position broadcasts. Start here. |
| [Basic Room](Packages/com.tik-choco.mistlib/Samples~/BasicRoom/README.md) | Initialize, join a room, pump callbacks, and log events. |

Two nodes require two processes: an Editor and a standalone build, or two standalone players. Use the
same room and discovery settings in both. See the Capsule Sync README for setup instructions and
Multiplayer Play Mode notes. The samples are demonstrations; they do not implement application-level
authentication or validate game actions from peers.

## Configuration and privacy

Set only the fields you want to override. For example:

```csharp
client.Initialize(new MistClientOptions
{
    InitialRoom = "lobby",
    ConfigJson = "{\"aoiRange\":20.0}"
});
```

Omitted keys keep the native defaults. `GetConfigJson()` returns the resolved configuration, including
any configured credentials. A partial `ConfigJson` uses the same keys as `GetConfigJson()`: flat
top-level keys such as `aoiRange` and `iceServers`, plus the `signaling` object. Unknown keys, and
nested objects such as `"webrtc": {"iceServers": []}` in a partial configuration, are rejected, and
`Initialize` throws `MistNativeException`.
`SignalingUrl` selects the legacy WebSocket transport and cannot be combined with a non-empty
`ConfigJson`.

The engine keeps its configuration for the life of the process. A later `Initialize` in the same
process, such as the next Play Mode session in the same Editor, starts from the previous session's
settings rather than from the defaults. An empty `ConfigJson` then keeps the relays and ICE servers you
set before. Set every key you changed again, or restart the Editor, to go back to the defaults.

### Try it without external services

Two nodes on one machine can find each other through a Nostr relay on loopback, with no relay list,
STUN, or public relay:

```csharp
ConfigJson = "{\"signaling\":{\"mode\":\"nostr\",\"nostr\":{\"relays\":[\"ws://127.0.0.1:7777\"]," +
             "\"inviteSalt\":\"my-local-test\",\"inviteCode\":\"local-1\"}},\"iceServers\":[]}"
```

Any NIP-01 relay on that address works. This repository includes a minimal one for testing:
`cd eval && npm ci && node relay.mjs 7777`. Use the same settings in both nodes. Nodes on other
machines need a relay they can reach and, across NATs, STUN or TURN servers in `iceServers`.

0.7.1 enables the engine's CP50 storage transfer defaults, including reliable unordered bulk
transfers and adaptive pacing. Override them through `storageTransfer` in flat configuration JSON
or `storage.transfer` in full configuration JSON; omitted keys keep the engine defaults.

For your own discovery scope, configure `signaling.nostr.relays`, `inviteSalt`, and `inviteCode`.
Peers must use matching invite settings. The engine rejects explicitly configured public relays with
its built-in placeholder invite pair. The defaults connect to external relay-list and STUN services;
they are suitable for trying the samples, and should be reviewed for your deployment. Invite settings
scope discovery and do not replace application-level authentication. WebRTC peers and network
services may learn IP addresses and connection metadata.

Keep real invite codes, TURN credentials, and private keys out of source control. Avoid logging the
resolved configuration. **Copy Effective Config JSON** on `MistRuntimeHost` copies it into a serialized
Inspector field; remove credentials before saving or sharing the scene or prefab. Credentials embedded
in a distributed Unity player can be extracted, even when kept out of this repository.

## Check your setup

Two separate checks, both on one computer with the loopback relay and no external services. Passing
one says nothing about the other.

| Check | Passes when | Steps |
| --- | --- | --- |
| A. First exchange | A new Unity project with this package and the Basic Room sample (**Reply To Messages** on) joins the room of `eval/browser_peer.html`, both sides report `PeerConnected`, and a message from the page comes back as `Unity got: <text>` | [check A](skills/mistlib-unity/references/check-a-first-exchange.md) |
| B. Play Mode repetition | With the page left open, later Play Mode sessions in the same Editor, with and without domain reload, get a new node ID, connect, and complete the round trip, with no warnings | [check B](skills/mistlib-unity/references/check-b-play-mode.md) |

Neither check has been run in a Unity Editor yet ([verified scope](COMPATIBILITY.md)). These commands
check the parts that do not need Unity:

```sh
just check                # package layout, native checksums, secret scan, docs consistency
just compile-check        # runtime, samples, and README C# snippets against a UnityEngine stub
just check-browser-page   # browser_peer.html with a native 0.7.1 peer that replies like Basic Room
```

In check B, a page that stays joined sometimes stops connecting to the next session's node ID. A fresh
page connects at once, and **Leave** then **Join** in the page recovers it
([known issue](COMPATIBILITY.md#known-issue-an-open-browser-page-stops-connecting-to-new-sessions)).

## Native engine and license

The bundled Linux x86_64, Windows x86_64, and macOS ARM64 libraries are from the official
[MistLib v0.7.1 release](https://github.com/tik-choco-lab/mistlib/releases/tag/v0.7.1).
Initialization requires exactly engine 0.7.1, matching the package version.
`scripts/fetch-engine.sh 0.7.1` fetches these artifacts; `bash scripts/validate-package.sh` checks
the package structure, matching version declarations, native exports, and all three SHA-256 digests.

The managed Unity bindings, samples, and documentation are **Apache-2.0**. The MistLib native engine is
**MPL-2.0**; its dependencies have their own licenses. See [LICENSE.md](LICENSE.md),
[LICENSES](Packages/com.tik-choco.mistlib/LICENSES), and [Third Party Notices](Packages/com.tik-choco.mistlib/Third%20Party%20Notices.md).

## Maintainers

See [RELEASING.md](RELEASING.md) for the release flow.
