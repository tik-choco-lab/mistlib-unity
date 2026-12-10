# Check B: repeated Play Mode sessions in one Editor

Question: in one Unity Editor process, do later Play Mode sessions join the room again with a new node
ID, reconnect to a peer that stayed in the room, and exchange messages, with no warnings or callbacks
into unloaded scripts?

Why it needs its own check: the native engine cannot be unloaded and its callbacks cannot be
unregistered, so every Play Mode session reuses the engine that the first session loaded. Its
configuration also carries over from the previous session.

## Before you start

Pass [check A](check-a-first-exchange.md) first, and keep its setup: relay, page joined, Basic Room
with **Reply To Messages** on and **Node Id** empty. Leave the page open and joined for the whole
check; that is the peer that stays in the room.

In **Preferences > General > Script Changes While Playing**, choose **Recompile After Finished
Playing** or **Stop Playing And Recompile**.

## Steps

Run the loop three times with the default Enter Play Mode settings (domain reload on), then three
times with **Project Settings > Editor > Enter Play Mode Settings** set so that the domain is not
reloaded.

1. Enter Play Mode. Note the new `unity-…` node ID in the Console.
2. Wait until the page lists that node, then send a message from the page.
3. Exit Play Mode.

After the six sessions, edit and save any script outside Play Mode to force a script reload, then run
one more session.

## Pass criteria

For every session:

- The node ID differs from all earlier sessions.
- Console: `MistLib room joined: lobby` and `MistLib peer connected: web-…`.
- Page: the new `unity-…` node appears, and the message makes the round trip.
- On exit, the page reports `PeerDisconnected` for that node within a few seconds, and the previous
  node is no longer listed.
- No exceptions, and no MistLib warning that a client was disposed because it was still initialized
  (the sample disposes its client itself).

After the script reload, the next session passes the same criteria.

## Known issue: the page stalls

With engines 0.7.1 and 0.8.0-beta.6, a page that stays joined while the other peer re-initializes
again and again sometimes stops connecting to the new node ID. Unity shows `room joined` but neither
side shows `peer connected`, even after a minute. To tell this apart from a Unity problem:

1. Open a second tab with the same page and press **Join**. If it connects to the Unity node, the
   stall is in the first page.
2. In the first page press **Leave**, then **Join**. It connects again with a new node ID.

Record the session as "page stalled, recovered by Leave/Join" and continue. It is a Unity failure only
if a fresh page cannot connect either. Then restart the Editor and record that too.

## Record

```text
Check B — repeated Play Mode
Date:
OS / CPU:
Unity version:
Package revision:
Browser and version:
Session | Domain reload | Node ID differs | RoomJoined | PeerConnected (ms) | Round trip | PeerDisconnected on exit | Warnings
1       | on            |                 |            |                    |            |                          |
...
7       | after script reload |           |            |                    |            |                          |
Page stalls (session numbers) and recovery:
Result: pass / fail
```

The automated proxy `just check-browser-page` replays the same native call order (leave all rooms,
register callbacks, initialize with a new node ID, join) three times in one process against the page.
It does not run Unity, domain reloads, or the C# layer; do not report it as check B.
