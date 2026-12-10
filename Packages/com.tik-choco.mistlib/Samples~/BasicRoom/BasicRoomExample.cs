using System.Text;
using TikChoco.MistLib;
using UnityEngine;

namespace TikChoco.MistLib.Samples
{
    public sealed class BasicRoomExample : MonoBehaviour
    {
        [Tooltip("Leave empty for a generated unique ID.")]
        [SerializeField] private string nodeId;
        [SerializeField] private string roomId = "lobby";
        [Tooltip("Leave empty to run on the engine defaults. Only the keys you set are overridden.")]
        [SerializeField, TextArea(6, 20)] private string configJson;
        [Tooltip("Reply to each received message's sender with \"Unity got: <text>\".")]
        [SerializeField] private bool replyToMessages = false;

        private const string ReplyPrefix = "Unity got: ";
        private const int LoggedTextLimit = 200;

        private MistClient client;

        private void Start()
        {
            client = new MistClient();
            client.EventReceived += OnMistEvent;
            client.LogReceived += OnMistLog;
            client.Initialize(new MistClientOptions
            {
                NodeId = nodeId,
                ConfigJson = configJson,
                InitialRoom = roomId
            });
            Debug.Log($"MistLib {client.NativeVersion}: node {client.NodeId} joining {roomId}.");
        }

        private void Update()
        {
            client?.PumpCallbacks();
        }

        private void OnDestroy()
        {
            client?.Dispose();
            client = null;
        }

        [ContextMenu("Broadcast Hello")]
        private void BroadcastHello()
        {
            client?.SendMessage(
                string.Empty,
                Encoding.UTF8.GetBytes("hello from Unity"),
                MistDeliveryMethod.ReliableUnordered,
                roomId);
        }

        [ContextMenu("Leave Room")]
        private void LeaveRoom()
        {
            client?.LeaveRoom(roomId);
        }

        [ContextMenu("Leave All Rooms")]
        private void LeaveAllRooms()
        {
            client?.LeaveAllRooms();
        }

        private void OnMistEvent(MistEvent item)
        {
            switch (item.Type)
            {
                case MistEventType.RoomJoined:
                    Debug.Log($"MistLib room joined: {item.RoomId}");
                    return;
                case MistEventType.RoomJoinFailed:
                    Debug.LogError($"MistLib room join failed: {item.RoomId}: {Encoding.UTF8.GetString(item.Data)}");
                    return;
                case MistEventType.RoomLeft:
                    Debug.Log($"MistLib room left: {item.RoomId}");
                    return;
                case MistEventType.PeerConnected:
                    Debug.Log($"MistLib peer connected: {item.FromNodeId} (room {item.RoomId})");
                    return;
                case MistEventType.PeerDisconnected:
                    Debug.Log($"MistLib peer disconnected: {item.FromNodeId} (room {item.RoomId})");
                    return;
                case MistEventType.Raw:
                    OnMistMessage(item);
                    return;
            }

            Debug.Log($"MistLib event={item.Type} room={item.RoomId} from={item.FromNodeId} bytes={item.Data.Length}");
        }

        private void OnMistMessage(MistEvent item)
        {
            var text = Encoding.UTF8.GetString(item.Data);
            var shown = text.Length <= LoggedTextLimit ? text : text.Substring(0, LoggedTextLimit) + "...";
            Debug.Log($"MistLib event={item.Type} room={item.RoomId} from={item.FromNodeId} text={shown}");

            // Replies are not answered, so two copies with this option on do not echo forever.
            if (!replyToMessages || string.IsNullOrEmpty(item.FromNodeId) ||
                text.StartsWith(ReplyPrefix, System.StringComparison.Ordinal))
            {
                return;
            }

            client?.SendMessage(
                item.FromNodeId,
                Encoding.UTF8.GetBytes(ReplyPrefix + text),
                MistDeliveryMethod.ReliableUnordered,
                item.RoomId);
        }

        private static void OnMistLog(MistLogEvent item)
        {
            Debug.Log($"MistLib [{item.Level}] {item.Message}");
        }
    }
}
