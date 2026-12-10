<div align="center">

# mistlib-unity

**面向 Unity 共享 3D 空间的点对点网络库。**

[English](README.md) · [日本語](README.ja.md) · 简体中文

</div>

这是通过 Unity Package Manager 使用 [MistLib](https://github.com/tik-choco-lab/mistlib) 的绑定包，
提供 C# API 并捆绑 MistLib 引擎 0.7.1；包版本和引擎版本均为 0.7.1。节点通过 Nostr 中继发现彼此，通过 WebRTC 数据通道通信。
引擎根据 3D 空间中的距离管理兴趣区域（AOI）和节点连接。

## 选择哪个包

初次使用 MistLib 时，建议先在不使用 Unity 的情况下试用：[MistLib 网站](https://tik-choco-lab.github.io/mistlib/)提供概览，
mistlib-examples 的[五分钟教程](https://github.com/tik-choco-lab/mistlib-examples/blob/main/README.zh-CN.md#在同一台电脑的两个标签页中收发消息)只需 Python 3 和浏览器，即可连接两个标签页并互发消息。

| 目的 | 使用 |
| --- | --- |
| 为 Unity 桌面应用添加 P2P 网络，并捆绑已发布的引擎 | **本包。** [安装](#安装)后导入 [Capsule Sync](#示例) 示例。 |
| 在 Unity 中试用较新的（测试版）引擎，将 Unity 与浏览器演示连接，或使用 Python | [mistlib-examples](https://github.com/tik-choco-lab/mistlib-examples/tree/main/wrappers/unity) 中的 Unity 封装（Python 用 Python 封装） |
| 在浏览器中或通过 C/C++ 使用 MistLib | [mistlib](https://github.com/tik-choco-lab/mistlib)（npm 包和原生发布版） |

- 请在所有节点上使用相同的引擎版本，这是受支持的配置。本包捆绑引擎 0.7.1，浏览器教程和 mistlib-examples
  使用 0.8.0-beta.6。原生层面的抽查中 0.7.1 能与 0.7.3 和 0.8.0-beta.6 连接，但不保证不同版本可以混用。
  版本列表和已验证范围请参阅 [COMPATIBILITY.md](COMPATIBILITY.md)（英文）。
- 两个 Unity 包的名称都是 `com.tik-choco.mistlib`，但 C# API 不同（本包为 `TikChoco.MistLib.MistClient`，
  mistlib-examples 为 `MistLib.MistEngine`）。每个项目只安装其中一个。
- 在线的浏览器教程和演示加载引擎 0.8.0-beta.6，因此不是本包受支持的连接对象。要将本包与浏览器一起验证，
  请使用加载引擎 0.7.1 的 `eval/browser_peer.html`（参见[检查设置](#检查设置)）。
- 面向 AI 编程代理的 Agent Skill 位于 [`skills/mistlib-unity/SKILL.md`](skills/mistlib-unity/SKILL.md)，
  其中的包选择、集成规则和检查步骤与本 README 一致。
- [MistNet](https://github.com/tik-choco-lab/mistnet) 是早期仅支持 Unity 的网络库，是拥有独立 API 的另一个项目，
  并非 MistLib 的封装。新项目请从 MistLib 开始。

## 开发状态

此包处于**实验阶段**。0.7.1 原生 ABI 没有关闭运行时或注销回调的函数。
每个进程只能使用一个已初始化的客户端。`Dispose()` 会退出所有房间并停止向托管端分发事件，
但原生运行时会一直保留到进程退出。在同一个 Editor 中反复进入 Play Mode 尚未在 Unity 中验证；在原生层面，
已确认同一进程在退出后可以再次加入（[详情](COMPATIBILITY.md#repeated-play-mode-in-one-editor)）。
请务必释放客户端。若 Play Mode 结束时或脚本重载前仍有已初始化的客户端，Editor 会将其释放并输出警告。
如果再次运行后节点不再产生事件，请重启 Editor。

## 环境要求

- Unity 6000.0 或更新版本。
- Windows x86_64、Linux x86_64 或 Apple 芯片的 macOS。
- Windows：提供 `VCRUNTIME140.dll` 的 Microsoft Visual C++ 运行库。
- Linux：glibc 2.34 或更新版本，以及兼容的 OpenSSL 3（`libssl.so.3`、`libcrypto.so.3`）。
- macOS：原生库的最低要求为 macOS 11；还需满足所用 Unity 版本的操作系统要求。
- 用于节点发现的出站 HTTPS／WebSocket 连接，以及通过 ICE／STUN 或 TURN 建立的 WebRTC 连接。

不支持 Android、iOS、WebGL、Windows ARM64、Intel Mac 和 Universal macOS Player。

## 安装

UPM 包位于 `Packages/com.tik-choco.mistlib/`。仓库 README 和开发脚本位于包目录之外。
从原来的仓库根目录布局迁移时，请在 Git 依赖 URL 中添加下面的 `?path=` 参数。

使用本地检出目录时，在 Unity Package Manager 中选择 **Install package from disk**，然后选择 `Packages/com.tik-choco.mistlib/package.json`。

如需从 `main` 分支安装，请通过 Package Manager 添加以下 Git URL，
或将其写入 `Packages/manifest.json`：

```json
{
  "dependencies": {
    "com.tik-choco.mistlib": "https://github.com/tik-choco-lab/mistlib-unity.git?path=Packages/com.tik-choco.mistlib#main"
  }
}
```

`#` 后面用于指定 Git 分支、标签或提交。如需使用开发分支，请改为 `#develop`。
`#v0.7.1` 这样的版本引用仅在对应标签已创建时可用。
使用分支引用时，更新包会获取该分支的变更；如需固定版本，请指定提交哈希。

## 最小用法

将以下组件添加到一个空 GameObject。空选项使用原生引擎的默认值；`NodeId` 为空时会生成唯一 ID。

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

原生回调的数据会复制到托管队列中。`PumpCallbacks()` 在调用 `Initialize` 的线程上分发回调，
通常是 Unity 主线程。也可以使用 `MistRuntimeHost` 管理客户端，并从 `Update` 自动处理回调。

`client.LeaveRoom("lobby")` 退出一个房间；`client.LeaveAllRooms()` 退出所有房间。
`Dispose()` 也会退出所有房间。0.7.1 的 C ABI 仍使用 `leave_room_id` 退出单个房间；
已弃用的原生 `leave_room()` 不接受参数，会退出所有房间。

`SendMessage` 接受以下 `MistDeliveryMethod` 值：

| 值 | 代码 | 传递方式 |
| --- | --- | --- |
| `ReliableOrdered` | 0 | 可靠，保持顺序 |
| `UnreliableOrdered` | 1 | 可能丢失消息，保持顺序 |
| `Unreliable` | 2 | 可能丢失消息或乱序 |
| `ReliableUnordered` | 3 | 可靠，无顺序保证；对不支持的节点回退到可靠有序传递 |

**请在收到某个节点的 `PeerConnected` 之后再向它发送消息。** 更早发送的消息可能丢失。使用
`ReliableOrdered` 时，之后发往该节点的 `ReliableOrdered` 消息还会被暂缓约 8 秒，因为接收方会先等待缺失的消息，
超时后才放弃。在[隔离环境评估](COMPATIBILITY.md#isolated-connection-evaluation)（英文）中，加入后立即用
`ReliableOrdered` 发送的节点，在 30 次中有 22 次要到加入后 8.4–9.2 秒才收到第一条消息；等待 `PeerConnected`
后再发送的节点，30 次中 30 次都在该事件后 20 毫秒内收到。其他传递方式没有出现暂缓。

`MistClient.GetNativeVersion()` 和 `MistClient.GetNativeBuildInfoJson()` 无需初始化客户端即可查询
已加载的库。初始化后可通过 `client.NativeVersion` 和 `client.NativeBuildInfoJson` 获取版本和
具体构建信息。初始化要求引擎版本为 0.7.1。

## 引擎 0.7.1 的事件

`MistEventType` 使用 native/wasm 统一的应用事件代码 0–12。包版本 0.7.1 将 `Join` 重命名为
`PeerConnected`（2），将 `Leave` 重命名为 `PeerDisconnected`（3），以区分节点连接与房间生命周期，
不保留兼容别名。`AreaOfInterest*` 的名称和值保持不变。
新增 `RoomJoined`（10）、`RoomJoinFailed`（11）和 `RoomLeft`（12）。

| 代码 | `MistEventType` | `FromNodeId` / `Data` |
| --- | --- | --- |
| 0 | `Raw` | 发送方 / 应用字节 |
| 1 | `Overlay` | 发送方 / overlay 应用字节（调试用） |
| 2 | `PeerConnected` | 节点 / UTF-8 `joined` |
| 3 | `PeerDisconnected` | 节点 / UTF-8 `left` |
| 4 | `Neighbors` | 合成的 `rust` / 节点数组 JSON |
| 5 | `AreaOfInterestEntered` | 节点 / UTF-8 `entered` |
| 6 | `AreaOfInterestLeft` | 节点 / UTF-8 `left` |
| 7 | `NodePositionUpdated` | 节点 / JSON `{"x":..,"y":..,"z":..}`，即使没有移动也在每次 AOI tick 发送 |
| 8 | `AreaOfInterestNodes` | 合成的 `rust` / AOI 节点数组 JSON |
| 9 | `AllConnectionsLost` | 本地节点 / JSON `{"reason":"allConnectionsLost","connectedCount":0}` |
| 10 | `RoomJoined` | 空 / 空字节 |
| 11 | `RoomJoinFailed` | 空 / UTF-8 失败或取消原因 |
| 12 | `RoomLeft` | 空 / 空字节 |

每个事件都通过 `RoomId` 标识房间。房间事件的 `FromNodeId` 为空。
`Initialize` 启动加入流程，应通过 `RoomJoined` 确认就绪；失败或启动取消通过 `RoomJoinFailed`
携带 UTF-8 原因，退出清理完成后通过 `RoomLeft` 通知。
节点连接、断开与 AOI 进入、离开的负载分别为固定字符串 `joined`、`left`、`entered`、`left`。
`NodePositionUpdated`（7）在每次 AOI tick 发送位置 JSON。
`AllConnectionsLost`（9）在已有连接的会话变为空时通知一次，重新连接后可再次触发；
初始空房间或显式退出不会触发。100/101 属于独立的 wasm 媒体回调（`TrackAdded`/`TrackRemoved`），本原生包装器不公开这些事件。

## API 参考

所有公开类型都在命名空间 `TikChoco.MistLib`（程序集 `TikChoco.MistLib`）中。
如果这里缺少某个公开成员，`node scripts/check-docs.mjs` 会失败。

`MistClient`（`IDisposable`）。每个进程只能有一个已初始化的客户端；请在调用 `Initialize` 的线程上调用其方法。

| 成员 | 用途 |
| --- | --- |
| `GetNativeVersion()`, `GetNativeBuildInfoJson()` | 静态方法。无需初始化即可返回已加载库的版本和构建信息 |
| `Initialize(MistClientOptions options)` | 启动节点并加入 `InitialRoom`。已有其他客户端初始化时抛出 `InvalidOperationException`；引擎拒绝配置或版本不是 0.7.1 时抛出 `MistNativeException` |
| `IsInitialized`, `NodeId`, `NativeVersion`, `NativeBuildInfoJson` | `Initialize` 之后的状态。选项为空时 `NodeId` 是生成的 ID |
| `EventReceived` | `Action<MistEvent>`，由 `PumpCallbacks` 触发 |
| `LogReceived` | `Action<MistLogEvent>`，由 `PumpCallbacks` 触发 |
| `PumpCallbacks(int maximumPerQueue = 1024)` | 分发队列中的事件和日志。每帧调用 |
| `JoinRoom(string roomId)`, `LeaveRoom(string roomId)`, `LeaveAllRooms()` | 加入和离开房间。通过 `RoomJoined`、`RoomJoinFailed`、`RoomLeft` 确认结果 |
| `SendMessage(string targetNodeId, byte[] data, MistDeliveryMethod deliveryMethod = MistDeliveryMethod.Unreliable, string roomId = null)` | `targetNodeId` 为空时发送给房间内所有已连接的对等端。节点在多个房间中时请传入 `roomId` |
| `UpdatePosition(Vector3 position, string roomId = null)` | 用于兴趣区域（AOI）的位置。游戏状态通过 `SendMessage` 发送 |
| `GetConfigJson()`, `SetConfigJson(string configJson)` | 读取或修改引擎配置（[配置与隐私](#配置与隐私)） |
| `GetStatsJson()` | 引擎统计信息（JSON） |
| `StorageAdd(string name, byte[] data)`, `StorageAddAt(string name, byte[] data, Vector3 position)` | 以内容寻址方式存储数据，返回 CID 或 `null` |
| `StorageGet(string cid)` | 返回数据；无法获取时返回 `null` |
| `Dispose()` | 离开所有房间并停止事件分发。原生运行时仍保持加载（[开发状态](#开发状态)） |

其他类型：

| 类型 | 成员 |
| --- | --- |
| `MistClientOptions` | `NodeId`, `SignalingUrl`, `ConfigJson`, `InitialRoom`；常量 `EngineDefaultsJson`（`{}`） |
| `MistEvent` | `Type`（`MistEventType`）, `RoomId`, `FromNodeId`, `Data`（`byte[]`） |
| `MistLogEvent` | `Level`（`MistLogLevel`：`Debug`, `Info`, `Warning`, `Error`）, `Message` |
| `MistDeliveryMethod` | 见[最小用法](#最小用法) |
| `MistRuntimeHost` | `MonoBehaviour`。`Initialize(MistClientOptions options)`, `Client`；在 `Update` 中分发回调，在 `OnDestroy` 中释放 |
| `MistVersion` | 常量 `Package` 和 `Engine` |
| `MistNativeException` | 原生库拒绝调用或返回无效数据时抛出 |

## 示例

在 Package Manager 窗口中导入示例。

| 示例 | 演示内容 |
| --- | --- |
| [Capsule Sync](Packages/com.tik-choco.mistlib/Samples~/CapsuleSync/README.md) | 用 WASD 或方向键移动本地胶囊体，通过带序号的位置广播让其他节点的胶囊体跟随。建议从这里开始。 |
| [Basic Room](Packages/com.tik-choco.mistlib/Samples~/BasicRoom/README.md) | 初始化、加入房间、处理回调和记录事件。 |

两个节点需要两个进程，例如 Editor 加一个独立构建，或运行两个独立 Player。
两端必须使用相同的房间和节点发现配置。启动步骤及 Multiplayer Play Mode 说明请参阅 Capsule Sync README。
这些示例用于演示，不实现应用层身份验证，也不验证其他节点发来的游戏操作。

## 配置与隐私

只指定需要覆盖的值。例如：

```csharp
client.Initialize(new MistClientOptions
{
    InitialRoom = "lobby",
    ConfigJson = "{\"aoiRange\":20.0}"
});
```

省略的键使用原生默认值。`GetConfigJson()` 返回解析后的完整配置，其中也包含已配置的凭据。
只指定部分值的 `ConfigJson` 使用与 `GetConfigJson()` 相同的键：`aoiRange`、`iceServers` 等顶层键，
以及 `signaling` 对象。未知的键，以及部分配置中 `"webrtc": {"iceServers": []}` 这样的嵌套对象会被拒绝，
`Initialize` 会抛出 `MistNativeException`。`SignalingUrl` 用于选择旧版 WebSocket 传输，不能与非空
`ConfigJson` 同时使用。

引擎配置在进程结束前一直保留。同一进程中之后的 `Initialize`（例如同一 Editor 中的下一次 Play Mode）
从上一次会话的设置开始，而不是从默认值开始。此时若 `ConfigJson` 为空，会继续使用之前设置的中继和
ICE 服务器。要恢复默认值，请重新设置所有改过的键，或重启 Editor。

### 不依赖外部服务试用

同一台机器上的两个节点可以通过回环地址上的 Nostr 中继互相发现，不使用中继列表、STUN 或公共中继：

```csharp
ConfigJson = "{\"signaling\":{\"mode\":\"nostr\",\"nostr\":{\"relays\":[\"ws://127.0.0.1:7777\"]," +
             "\"inviteSalt\":\"my-local-test\",\"inviteCode\":\"local-1\"}},\"iceServers\":[]}"
```

任何在该地址运行的 NIP-01 中继都可以使用。本仓库包含一个用于测试的最小中继：
`cd eval && npm ci && node relay.mjs 7777`。两个节点请使用相同设置。其他机器上的节点需要可访问的中继，
跨 NAT 时还需在 `iceServers` 中指定 STUN 或 TURN 服务器。

0.7.1 默认启用 CP50 存储传输设置，包括可靠无序的批量传输和自适应节奏控制。
可通过扁平配置 JSON 的 `storageTransfer` 或完整配置 JSON 的 `storage.transfer` 覆盖设置；
省略的键保留引擎默认值。

如需自己的节点发现范围，请配置 `signaling.nostr.relays`、`inviteSalt` 和 `inviteCode`。
节点之间的邀请配置必须一致。如果显式指定公共中继，却仍使用引擎内置的占位邀请参数，引擎会拒绝该配置。
默认配置会连接外部中继列表和 STUN 服务，可用于试运行示例；实际部署时请审查连接目标和配置。
邀请参数用于限定节点发现范围，不能代替应用层身份验证。WebRTC 节点和网络服务可能获知 IP 地址及连接元数据。

请勿将真实邀请码、TURN 凭据或私钥提交到版本库，也不要记录完整配置。
`MistRuntimeHost` 的 **Copy Effective Config JSON** 会将配置复制到可序列化的 Inspector 字段。
保存或分享场景和 Prefab 前，请移除凭据。即使没有提交到此仓库，嵌入已分发 Unity Player 的凭据仍可被提取。

## 检查设置

检查分为两项，都在一台电脑上使用回环中继完成，不依赖外部服务。通过其中一项并不能说明另一项的结果。

| 检查 | 通过条件 | 步骤 |
| --- | --- | --- |
| A. 首次交换 | 安装本包和 Basic Room 示例（开启 **Reply To Messages**）的新 Unity 项目加入 `eval/browser_peer.html` 的房间，双方都报告 `PeerConnected`，页面发送的消息以 `Unity got: <text>` 返回 | [检查 A](skills/mistlib-unity/references/check-a-first-exchange.md)（英文） |
| B. 重复进入 Play Mode | 保持页面打开，在同一个 Editor 中之后的 Play Mode 会话（启用和禁用域重载）每次都使用新的节点 ID 连接并完成往返，且没有警告 | [检查 B](skills/mistlib-unity/references/check-b-play-mode.md)（英文） |

这两项检查尚未在 Unity Editor 中运行（[已验证范围](COMPATIBILITY.md)）。不需要 Unity 的部分可用以下命令检查：

```sh
just check                # package layout, native checksums, secret scan, docs consistency
just compile-check        # runtime, samples, and README C# snippets against a UnityEngine stub
just check-browser-page   # browser_peer.html with a native 0.7.1 peer that replies like Basic Room
```

在检查 B 中，保持加入状态的页面有时不再连接下一次会话的节点 ID。新打开的页面可以立即连接，
在页面中依次按 **Leave** 和 **Join** 即可恢复
（[已知问题](COMPATIBILITY.md#known-issue-an-open-browser-page-stops-connecting-to-new-sessions)）。

## 原生引擎与许可证

捆绑的 Linux x86_64、Windows x86_64 和 macOS ARM64 库来自官方
[MistLib v0.7.1 发行版](https://github.com/tik-choco-lab/mistlib/releases/tag/v0.7.1)。
初始化要求引擎版本精确为 0.7.1，与包版本一致。
可使用 `scripts/fetch-engine.sh 0.7.1` 获取产物。`bash scripts/validate-package.sh` 检查包结构、
版本声明是否一致、原生导出符号以及三个 SHA-256 摘要。

Unity 托管绑定、示例和文档采用 **Apache-2.0**，MistLib 原生引擎采用 **MPL-2.0**。
其依赖库分别适用各自的许可证。请参阅 [LICENSE.md](LICENSE.md)、[LICENSES](Packages/com.tik-choco.mistlib/LICENSES) 和
[Third Party Notices](Packages/com.tik-choco.mistlib/Third%20Party%20Notices.md)。

## 维护者

发布流程见 [RELEASING.md](RELEASING.md)（英文）。
