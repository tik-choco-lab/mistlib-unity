# Check A: first exchange between a clean Unity project and a browser

Question: does a new Unity project with only this package installed join a room with a browser peer,
see `PeerConnected` on both sides, and complete a message round trip?

Everything runs on one computer over loopback: a local Nostr relay, `iceServers: []`, and no public
relay or STUN server. The browser side is `eval/browser_peer.html`, which loads engine 0.7.1 like the
package. Do not use the hosted mistlib-examples tutorial for this check: it loads engine 0.8.0-beta.6.

## Needs

- Unity 6000.0 or newer on Windows x86_64, Linux x86_64, or macOS on Apple silicon.
- A clone of this repository, Node 22 or newer, Python 3, and a Chromium-based browser or Firefox on
  the same computer.

## Steps

1. **Relay and page.** In the clone:

   ```sh
   cd eval
   npm ci
   node relay.mjs 7777                                  # terminal 1, keep running
   python3 -m http.server 8000 --bind 127.0.0.1         # terminal 2, in eval/
   ```

   Open `http://localhost:8000/browser_peer.html`. It shows the engine version `0.7.1` and the
   configuration it will use. Press **Join**; the page shows `RoomJoined: lobby`.
2. **Clean project.** Create a new Unity project from a standard 3D template. Do not add any other
   MistLib package.
3. **Install.** Add `com.tik-choco.mistlib` by Git URL (see the README), pinned to the revision you
   are checking. Package Manager shows MistLib 0.7.1. The Console has no compile errors.
4. **Sample.** In Package Manager, import the **Basic Room** sample. Add `BasicRoomExample` to an
   empty GameObject, and set:
   - **Room Id**: `lobby`
   - **Node Id**: empty
   - **Config Json**: the JSON the page shows, by default
     `{"signaling":{"mode":"nostr","nostr":{"relays":["ws://127.0.0.1:7777"],"inviteSalt":"mistlib-unity-check","inviteCode":"local-1"}},"iceServers":[]}`
   - **Reply To Messages**: on
5. **Play.** Enter Play Mode.
6. **Send.** When the page lists the `unity-…` peer, type a message in the page and press **Send**.

## Pass criteria

All of these, within 30 s of entering Play Mode:

- Console: `MistLib 0.7.1: node unity-… joining lobby.`, then `MistLib room joined: lobby`, then
  `MistLib peer connected: web-…`.
- Page: the `unity-…` node under connected peers.
- Console: a `Raw` line with the text you sent. Page: `Round trip complete: "<text>" came back from unity-…`.
- No exceptions in the Console and no error lines in the page log.

Then exit Play Mode. The page should report `PeerDisconnected` for the `unity-…` node within a few
seconds, and the Console should show no MistLib warning about a client that was still initialized.

## If it fails

| Where it stopped | Check |
| --- | --- |
| Page does not show `0.7.1` | `npm ci` was not run in `eval/`, or the page was not served from `eval/`. |
| Unity throws at `Initialize` | Config Json pasted incompletely, or a nested `webrtc` key. See the README's configuration section. |
| `room joined` on both sides, no `peer connected` | Relay not running on port 7777, or the invite salt, invite code, or room differ. Both sides must show the same configuration. |
| Peer connected, no reply | **Reply To Messages** is off, or the message was sent before the page listed the peer. |

## Record

Copy into the report, and into `COMPATIBILITY.md` only if every line is filled from a real run:

```text
Check A — first exchange
Date:
OS / CPU:
Unity version:
Package revision (Git URL fragment or commit):
Browser and version:
Enter Play Mode -> RoomJoined:     ms
Enter Play Mode -> PeerConnected:  ms
Send -> Round trip complete:       ms
Result: pass / fail (where it stopped)
```

The automated proxy `just check-browser-page` runs the same page against a native 0.7.1 peer that
replies like Basic Room. It does not run Unity; do not report it as check A.
