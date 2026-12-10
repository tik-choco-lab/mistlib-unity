<div align="center">

# mistlib-unity

**Unityの共有3D空間に向けたP2Pネットワークライブラリ。**

[English](README.md) · 日本語 · [简体中文](README.zh.md)

</div>

[MistLib](https://github.com/tik-choco-lab/mistlib)をUnity Package Managerから使うためのパッケージです。
C# APIとMistLibエンジン0.7.1を同梱し、パッケージとエンジンのバージョンはどちらも0.7.1です。ピアはNostrリレーで互いを発見し、
WebRTCデータチャネルで通信します。エンジンは3D空間での距離に基づいて関心領域（AOI）と接続先を管理します。

## どのパッケージを使うか

MistLibが初めてなら、まずUnityなしで試してください。[MistLibのサイト](https://tik-choco-lab.github.io/mistlib/)で
概要を確認でき、mistlib-examplesの[5分チュートリアル](https://github.com/tik-choco-lab/mistlib-examples/blob/main/README.ja.md#同じ-pc-の-2-つのタブでメッセージをやり取りする)では
Python 3とブラウザーだけで、2つのタブをつないでメッセージを送り合えます。

| やりたいこと | 使うもの |
| --- | --- |
| リリース済みエンジンを同梱した形で、UnityのデスクトップアプリにP2P通信を加える | **このパッケージ。** [インストール](#インストール)して、[Capsule Sync](#サンプル)サンプルを読み込みます。 |
| 新しい（ベータ版の）エンジンをUnityで試す、Unityとブラウザーのデモをつなぐ、Pythonから使う | [mistlib-examples](https://github.com/tik-choco-lab/mistlib-examples/tree/main/wrappers/unity)のUnityラッパー（PythonはPythonラッパー） |
| ブラウザーやC/C++からMistLibを使う | [mistlib](https://github.com/tik-choco-lab/mistlib)（npmパッケージとネイティブのリリース） |

- すべてのピアで同じエンジンバージョンを使ってください。サポートしているのはこの構成です。このパッケージはエンジン0.7.1を同梱し、
  ブラウザーのチュートリアルとmistlib-examplesは0.8.0-beta.6を使います。ネイティブでの確認では0.7.1と0.7.3・0.8.0-beta.6が
  接続できましたが、異なるバージョンの組み合わせは保証しません。対応版の一覧と確認済みの範囲は[COMPATIBILITY.md](COMPATIBILITY.md)（英語）を参照してください。
- どちらのUnityパッケージも名前は`com.tik-choco.mistlib`ですが、C# APIが異なります
  （ここでは`TikChoco.MistLib.MistClient`、mistlib-examplesでは`MistLib.MistEngine`）。1つのプロジェクトには片方だけを入れてください。
- 公開中のブラウザーチュートリアルとデモはエンジン0.8.0-beta.6を読み込むため、このパッケージの相手としてはサポート対象外です。
  このパッケージをブラウザーと組み合わせて確かめるときは、エンジン0.7.1を読み込む`eval/browser_peer.html`を使います
  （[セットアップの確認](#セットアップの確認)を参照）。
- AIコーディングエージェント向けのAgent Skillとして[`skills/mistlib-unity/SKILL.md`](skills/mistlib-unity/SKILL.md)があります。
  パッケージの選び方、組み込みのルール、確認手順はこのREADMEと同じです。
- [MistNet](https://github.com/tik-choco-lab/mistnet)は以前のUnity専用ネットワークライブラリです。
  独自のAPIを持つ別プロジェクトで、MistLibのラッパーではありません。新しいプロジェクトはMistLibで始めてください。

## 開発状況

このパッケージは**実験段階**です。0.7.1のネイティブABIにはシャットダウンと
コールバック登録解除の関数がありません。初期化するクライアントは1プロセスにつき1つにしてください。
`Dispose()`はすべてのルームから退出し、マネージド側へのイベント配信を止めますが、ネイティブランタイムは
プロセス終了まで残ります。同じEditorでのPlay Modeの繰り返しはUnityでは未検証です。ネイティブでは、
同じプロセスで退出後に再参加できることを確認しました（[詳細](COMPATIBILITY.md#repeated-play-mode-in-one-editor)）。
クライアントは必ず破棄してください。Play Mode終了時やスクリプト再読み込みの前に初期化済みのクライアントが
残っていると、Editorがそれを破棄して警告を出します。再実行後にイベントが届かなくなった場合はEditorを再起動してください。

## 必要な環境

- Unity 6000.0以降。
- Windows x86_64、Linux x86_64、またはAppleシリコンのmacOS。
- Windows：`VCRUNTIME140.dll`を提供するMicrosoft Visual C++ランタイム。
- Linux：glibc 2.34以降と互換性のあるOpenSSL 3（`libssl.so.3`、`libcrypto.so.3`）。
- macOS：ネイティブライブラリの最低要件はmacOS 11。利用するUnityのOS要件も満たしてください。
- ピア発見用のHTTPS／WebSocket接続と、ICE／STUNまたはTURNを通したWebRTC接続。

Android、iOS、WebGL、Windows ARM64、Intel Mac、Universal macOSプレイヤーは未サポートです。

## インストール

UPMパッケージは `Packages/com.tik-choco.mistlib/` に配置しています。リポジトリのREADMEと
開発用スクリプトはパッケージ外にあります。旧ルート構成から移行する場合は、Git依存のURLに
以下の `?path=` パラメーターを追加してください。

ローカルのチェックアウトを使う場合は、Unity Package Managerの**Install package from disk**で
`Packages/com.tik-choco.mistlib/package.json`を選択してください。

`main`ブランチからインストールするには、Package Managerから次のGit URLを追加するか、
`Packages/manifest.json`に記述します。

```json
{
  "dependencies": {
    "com.tik-choco.mistlib": "https://github.com/tik-choco-lab/mistlib-unity.git?path=Packages/com.tik-choco.mistlib#main"
  }
}
```

`#`の後ろはGitのブランチ・タグ・コミットを指定します。開発ブランチを使う場合は`#develop`に変更します。
`#v0.7.1`のようなバージョン指定は、そのタグが作成されている場合にだけ利用できます。
ブランチ指定ではパッケージ更新時にそのブランチの変更が反映されるため、固定した版が必要な場合はコミットハッシュを指定してください。

## 最小の使い方

次のコンポーネントを空のGameObjectに追加します。空のオプションにはネイティブエンジンの既定値が適用され、
`NodeId`が空の場合は一意なIDが生成されます。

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

ネイティブコールバックのデータはマネージドキューにコピーされ、`PumpCallbacks()`により`Initialize`を呼んだ
スレッド（通常はUnityのメインスレッド）へ配信されます。`MistRuntimeHost`を使うと、クライアントの所有と
`Update`からのコールバック処理を任せられます。

`client.LeaveRoom("lobby")`は1つのルームから、`client.LeaveAllRooms()`はすべてのルームから退出します。
`Dispose()`もすべてのルームから退出します。0.7.1のC ABIでは個別退出に`leave_room_id`を使います。
非推奨のネイティブ関数`leave_room()`は引数を取らず、すべてのルームから退出します。

`SendMessage`には次の`MistDeliveryMethod`を指定できます。

| 値 | コード | 配信 |
| --- | --- | --- |
| `ReliableOrdered` | 0 | 信頼性あり、順序を維持 |
| `UnreliableOrdered` | 1 | 欠落の可能性あり、順序を維持 |
| `Unreliable` | 2 | 欠落・順序変更の可能性あり |
| `ReliableUnordered` | 3 | 信頼性あり、順序保証なし。非対応のピアには信頼性・順序保証ありで配信 |

**ピアへの送信は、そのピアの`PeerConnected`を受け取ってから行ってください。** それより前に送ったメッセージは
失われることがあります。`ReliableOrdered`では、そのピアへの以降の`ReliableOrdered`のメッセージも約8秒間保留されます。
受信側が欠けたメッセージを待ってから諦めるためです。[隔離環境での評価](COMPATIBILITY.md#isolated-connection-evaluation)
（英語）では、参加した直後から`ReliableOrdered`で送ったピアは、30回中22回で最初のメッセージが届くまで参加から
8.4〜9.2秒かかりました。`PeerConnected`を待ってから送ったピアは、30回中30回でイベントから20ミリ秒以内に届きました。
ほかの配信方法では保留は起きませんでした。

`MistClient.GetNativeVersion()`と`MistClient.GetNativeBuildInfoJson()`はクライアントを初期化せずに
ロード済みライブラリを照会できます。初期化後は`client.NativeVersion`と`client.NativeBuildInfoJson`から
バージョンとビルド情報を取得できます。初期化には0.7.1が必要です。

## エンジン0.7.1のイベント

`MistEventType`はnative/wasm共通のコード0〜12を使います。パッケージ0.7.1では、ピア接続とルームの
ライフサイクルを区別するため、`Join`を`PeerConnected`（2）、`Leave`を`PeerDisconnected`（3）へ
改名し、互換aliasは残していません。`AreaOfInterest*`の名前と値は維持しています。
`RoomJoined`（10）、`RoomJoinFailed`（11）、`RoomLeft`（12）を追加しました。

| コード | `MistEventType` | `FromNodeId` / `Data` |
| --- | --- | --- |
| 0 | `Raw` | 送信元 / アプリケーションのバイト列 |
| 1 | `Overlay` | 送信元 / オーバーレイのアプリケーションバイト列（デバッグ用） |
| 2 | `PeerConnected` | ピア / UTF-8 `joined` |
| 3 | `PeerDisconnected` | ピア / UTF-8 `left` |
| 4 | `Neighbors` | 合成された`rust` / ノード配列のJSON |
| 5 | `AreaOfInterestEntered` | ノード / UTF-8 `entered` |
| 6 | `AreaOfInterestLeft` | ノード / UTF-8 `left` |
| 7 | `NodePositionUpdated` | ノード / JSON `{"x":..,"y":..,"z":..}`。移動がなくてもAOIのtickごとに通知 |
| 8 | `AreaOfInterestNodes` | 合成された`rust` / AOIノード配列のJSON |
| 9 | `AllConnectionsLost` | ローカルノード / JSON `{"reason":"allConnectionsLost","connectedCount":0}` |
| 10 | `RoomJoined` | 空 / 空のバイト列 |
| 11 | `RoomJoinFailed` | 空 / UTF-8の失敗またはキャンセルの理由 |
| 12 | `RoomLeft` | 空 / 空のバイト列 |

各イベントの`RoomId`でルームを識別します。ルームイベントの`FromNodeId`は空です。
`Initialize`直後ではなく`RoomJoined`で参加完了を確認してください。参加失敗・起動キャンセルは
`RoomJoinFailed`のUTF-8理由文字列、退出処理完了は`RoomLeft`で通知します。
ピア接続・切断とAOI入退域のペイロードは固定文字列`joined`、`left`、`entered`、`left`です。
`NodePositionUpdated`（7）はAOIのtickごとに位置JSONを通知します。
`AllConnectionsLost`（9）は接続済みセッションが空になったとき1回通知し、再接続後に再度有効になります。
初期空室・明示的退出では発火しません。100/101は別のwasmメディアcallback（`TrackAdded`/`TrackRemoved`）専用で、このラッパーでは公開しません。

## APIリファレンス

公開型はすべて名前空間`TikChoco.MistLib`（アセンブリ`TikChoco.MistLib`）にあります。
公開メンバーがここに載っていないと`node scripts/check-docs.mjs`が失敗します。

`MistClient`（`IDisposable`）。初期化済みのクライアントは1プロセスに1つだけです。メソッドは
`Initialize`を呼んだスレッドから呼んでください。

| メンバー | 用途 |
| --- | --- |
| `GetNativeVersion()`, `GetNativeBuildInfoJson()` | static。初期化せずに、ロードしたライブラリのバージョンとビルド情報を返す |
| `Initialize(MistClientOptions options)` | ノードを起動し`InitialRoom`に参加する。別のクライアントが初期化済みなら`InvalidOperationException`、エンジンが設定を拒否したか0.7.1でなければ`MistNativeException` |
| `IsInitialized`, `NodeId`, `NativeVersion`, `NativeBuildInfoJson` | `Initialize`後の状態。オプションが空なら`NodeId`は生成されたID |
| `EventReceived` | `Action<MistEvent>`。`PumpCallbacks`から呼ばれる |
| `LogReceived` | `Action<MistLogEvent>`。`PumpCallbacks`から呼ばれる |
| `PumpCallbacks(int maximumPerQueue = 1024)` | キューにあるイベントとログを配信する。毎フレーム呼ぶ |
| `JoinRoom(string roomId)`, `LeaveRoom(string roomId)`, `LeaveAllRooms()` | ルームへの参加と退出。`RoomJoined`、`RoomJoinFailed`、`RoomLeft`で結果を確認する |
| `SendMessage(string targetNodeId, byte[] data, MistDeliveryMethod deliveryMethod = MistDeliveryMethod.Unreliable, string roomId = null)` | `targetNodeId`が空ならルーム内の接続済みピア全員に送る。複数のルームに参加しているときは`roomId`を渡す |
| `UpdatePosition(Vector3 position, string roomId = null)` | エリアオブインタレスト用の位置。ゲームの状態は`SendMessage`で送る |
| `GetConfigJson()`, `SetConfigJson(string configJson)` | エンジン設定の読み取りと変更（[設定とプライバシー](#設定とプライバシー)） |
| `GetStatsJson()` | エンジンの統計情報（JSON） |
| `StorageAdd(string name, byte[] data)`, `StorageAddAt(string name, byte[] data, Vector3 position)` | コンテンツアドレス方式でデータを保存し、CIDか`null`を返す |
| `StorageGet(string cid)` | データを返す。取得できなければ`null` |
| `Dispose()` | すべてのルームから退出し、イベント配信を止める。ネイティブランタイムはロードされたまま（[開発状況](#開発状況)） |

その他の型:

| 型 | メンバー |
| --- | --- |
| `MistClientOptions` | `NodeId`, `SignalingUrl`, `ConfigJson`, `InitialRoom`。定数`EngineDefaultsJson`（`{}`） |
| `MistEvent` | `Type`（`MistEventType`）, `RoomId`, `FromNodeId`, `Data`（`byte[]`） |
| `MistLogEvent` | `Level`（`MistLogLevel`: `Debug`, `Info`, `Warning`, `Error`）, `Message` |
| `MistDeliveryMethod` | [最小の使い方](#最小の使い方)を参照 |
| `MistRuntimeHost` | `MonoBehaviour`。`Initialize(MistClientOptions options)`, `Client`。`Update`でコールバックを配信し、`OnDestroy`で破棄する |
| `MistVersion` | 定数`Package`と`Engine` |
| `MistNativeException` | ネイティブライブラリが呼び出しを拒否したか、不正なデータを返したときに投げられる |

## サンプル

Package Managerのウィンドウからインポートしてください。

| サンプル | 内容 |
| --- | --- |
| [Capsule Sync](Packages/com.tik-choco.mistlib/Samples~/CapsuleSync/README.md) | WASDまたは矢印キーで自分のカプセルを動かし、連番付き位置ブロードキャストで相手のカプセルが追従する様子を確認できます。最初はこちらがおすすめです。 |
| [Basic Room](Packages/com.tik-choco.mistlib/Samples~/BasicRoom/README.md) | 初期化、ルーム参加、コールバック処理、イベントのログ出力を示します。 |

2ノードを動かすには、Editorとスタンドアロンビルド、または2つのスタンドアロンプレイヤーなど、
2つのプロセスが必要です。両方でルームとピア発見の設定を揃えてください。
起動手順やMultiplayer Play ModeについてはCapsule SyncのREADMEを参照してください。
サンプルは動作例であり、アプリケーションの認証やピアから受け取ったゲーム操作の検証は実装していません。

## 設定とプライバシー

変更する値だけ指定します。例えば次の設定でAOIの範囲を変更できます。

```csharp
client.Initialize(new MistClientOptions
{
    InitialRoom = "lobby",
    ConfigJson = "{\"aoiRange\":20.0}"
});
```

省略したキーにはネイティブ側の既定値が適用されます。`GetConfigJson()`は設定済みの認証情報も含む
解決済み設定を返します。一部だけを指定する`ConfigJson`では`GetConfigJson()`と同じキーを使います。
`aoiRange`や`iceServers`のようなトップレベルのキーと、`signaling`オブジェクトです。未知のキーや、
一部だけの設定での`"webrtc": {"iceServers": []}`のような入れ子のオブジェクトは拒否され、
`Initialize`は`MistNativeException`を投げます。`SignalingUrl`は従来のWebSocketトランスポートを選択し、
空でない`ConfigJson`との併用はできません。

エンジンの設定はプロセスが終わるまで残ります。同じプロセスでの2回目以降の`Initialize`（同じEditorでの
次のPlay Modeなど）は、既定値ではなく前回のセッションの設定から始まります。このとき`ConfigJson`が空だと、
前回設定したリレーやICEサーバーがそのまま使われます。既定値に戻すには、変更したキーをすべて設定し直すか、
Editorを再起動してください。

### 外部サービスなしで試す

同じマシンの2つのノードは、ループバック上のNostrリレーを通して互いを見つけられます。リレーの一覧、STUN、
公開リレーは使いません。

```csharp
ConfigJson = "{\"signaling\":{\"mode\":\"nostr\",\"nostr\":{\"relays\":[\"ws://127.0.0.1:7777\"]," +
             "\"inviteSalt\":\"my-local-test\",\"inviteCode\":\"local-1\"}},\"iceServers\":[]}"
```

このアドレスで動くNIP-01リレーなら何でも使えます。このリポジトリにはテスト用の最小のリレーがあります：
`cd eval && npm ci && node relay.mjs 7777`。両方のノードで同じ設定を使ってください。別のマシンのノードには
到達できるリレーが必要で、NATを越える場合は`iceServers`にSTUNまたはTURNサーバーを指定します。

0.7.1では、信頼性あり・順序保証なしのbulk転送と適応的ペーシングを含むCP50ストレージ転送設定が
既定で有効です。変更する場合はflat形式の設定JSONで`storageTransfer`、完全な設定JSONで
`storage.transfer`を指定します。省略したキーにはエンジンの既定値が適用されます。

独自のピア発見範囲を使う場合は`signaling.nostr.relays`、`inviteSalt`、`inviteCode`を設定します。
ピア同士で招待設定を一致させてください。公開リレーを明示的に指定しながら組み込みのプレースホルダーの
招待設定を使う構成は、エンジンに拒否されます。既定では外部のリレー一覧とSTUNサービスへ接続します。
サンプルの試用に利用できますが、実際の運用では接続先と設定を確認してください。
招待設定はピア発見の範囲を決めるもので、アプリケーションの認証を代替しません。
WebRTCのピアやネットワークサービスにはIPアドレスや接続メタデータが伝わる場合があります。

実際の招待コード、TURN認証情報、秘密鍵をGitへ登録しないでください。解決済み設定のログ出力も避けてください。
`MistRuntimeHost`の**Copy Effective Config JSON**は設定をシリアライズ対象のInspectorフィールドへコピーします。
シーンやPrefabを保存・共有する前に認証情報を除いてください。リポジトリに登録しなくても、配布するUnity
プレイヤーに埋め込んだ認証情報は取り出せます。

## セットアップの確認

確認は2つに分かれています。どちらも1台のPC上でループバックのリレーを使い、外部サービスは使いません。
片方が通っても、もう片方の結果は分かりません。

| 確認 | 合格条件 | 手順 |
| --- | --- | --- |
| A. 初回のやり取り | このパッケージとBasic Roomサンプル（**Reply To Messages**をオン）を入れた新しいUnityプロジェクトが`eval/browser_peer.html`のルームに参加し、双方が`PeerConnected`を通知し、ページから送ったメッセージが`Unity got: <text>`として返ってくる | [確認A](skills/mistlib-unity/references/check-a-first-exchange.md)（英語） |
| B. Play Modeの繰り返し | ページを開いたまま、同じEditorで続けて開始したPlay Mode（ドメインのリロードあり・なし）が毎回新しいノードIDで接続し、往復が完了し、警告が出ない | [確認B](skills/mistlib-unity/references/check-b-play-mode.md)（英語） |

どちらの確認もまだUnity Editorでは実施していません（[確認済みの範囲](COMPATIBILITY.md)）。Unityを必要としない
部分は次のコマンドで確認できます。

```sh
just check                # package layout, native checksums, secret scan, docs consistency
just compile-check        # runtime, samples, and README C# snippets against a UnityEngine stub
just check-browser-page   # browser_peer.html with a native 0.7.1 peer that replies like Basic Room
```

確認Bでは、参加したままのページが次のセッションのノードIDに接続しなくなることがあります。新しく開いたページはすぐに
接続でき、ページで**Leave**、続けて**Join**を押すと回復します
（[既知の問題](COMPATIBILITY.md#known-issue-an-open-browser-page-stops-connecting-to-new-sessions)）。

## ネイティブエンジンとライセンス

同梱のLinux x86_64、Windows x86_64、macOS ARM64ライブラリは公式の
[MistLib v0.7.1リリース](https://github.com/tik-choco-lab/mistlib/releases/tag/v0.7.1)の成果物です。
初期化にはパッケージと同じエンジン0.7.1との完全一致が必要です。
`scripts/fetch-engine.sh 0.7.1`で取得できます。`bash scripts/validate-package.sh`はパッケージ構造、
バージョン宣言の一致、ネイティブのエクスポート、3つのSHA-256を検証します。

Unityのマネージドバインディング、サンプル、ドキュメントは**Apache-2.0**、MistLibのネイティブエンジンは
**MPL-2.0**です。依存ライブラリにはそれぞれのライセンスが適用されます。
[LICENSE.md](LICENSE.md)、[LICENSES](Packages/com.tik-choco.mistlib/LICENSES)、[Third Party Notices](Packages/com.tik-choco.mistlib/Third%20Party%20Notices.md)を参照してください。

## メンテナー向け

リリース手順は[RELEASING.md](RELEASING.md)（英語）を参照してください。
