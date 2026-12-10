// .NET peer (not Unity Mono/IL2CPP) speaking the same JSON-lines protocol as native_peer.py,
// using only the public MistClient API. Usage: dotnet MistEvalPeer.dll <path/to/libmistlib.so>
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading;
using TikChoco.MistLib;

internal static class Program
{
    private sealed class Received { public List<int> Seqs = new(); public List<double> Lat = new(); }
    private static readonly Dictionary<(string, int), Received> Store = new();
    private static MistClient client;

    private static double Now() => (DateTime.UtcNow - DateTime.UnixEpoch).TotalMilliseconds;

    private static void Emit(object value)
    {
        Console.Out.WriteLine(JsonSerializer.Serialize(value));
        Console.Out.Flush();
    }

    private static void OnEvent(MistEvent item)
    {
        var t = Now();
        var kind = (int)item.Type;
        if (item.Type == MistEventType.Raw)
        {
            try
            {
                using var doc = JsonDocument.Parse(item.Data);
                var m = doc.RootElement;
                var k = m.GetProperty("k").GetString();
                if (k == "m")
                {
                    var key = (m.GetProperty("p").GetString(), m.GetProperty("m").GetInt32());
                    if (!Store.TryGetValue(key, out var r)) Store[key] = r = new Received();
                    r.Seqs.Add(m.GetProperty("s").GetInt32());
                    r.Lat.Add(t - m.GetProperty("t").GetDouble());
                }
                else if (k == "h")
                {
                    Emit(new { ev = "hello", t, from = item.FromNodeId, tag = m.GetProperty("tag").GetString() });
                }
            }
            catch (JsonException) { }
            return;
        }
        if (kind == 1 || kind == 4 || kind == 7 || kind == 8) return;
        Emit(new { ev = "mist", t, kind, room = item.RoomId, from = item.FromNodeId,
                   data = Encoding.UTF8.GetString(item.Data, 0, Math.Min(300, item.Data.Length)) });
    }

    private static void Send(string target, object value, int method, string room = null) =>
        client.SendMessage(target, JsonSerializer.SerializeToUtf8Bytes(value), (MistDeliveryMethod)method, room);

    private static Dictionary<string, object> Stats(string phase)
    {
        var result = new Dictionary<string, object>();
        foreach (var pair in Store.Where(p => p.Key.Item1 == phase))
        {
            var seen = new HashSet<int>();
            int dup = 0, ooo = 0, high = -1;
            foreach (var s in pair.Value.Seqs)
            {
                if (!seen.Add(s)) { dup++; continue; }
                if (s < high) ooo++;
                high = Math.Max(high, s);
            }
            result[pair.Key.Item2.ToString()] =
                new { unique = seen.Count, dup, outOfOrder = ooo, latencies = pair.Value.Lat };
        }
        return result;
    }

    private static void Main(string[] args)
    {
        var library = args[0];
        NativeLibrary.SetDllImportResolver(typeof(MistClient).Assembly,
            (name, assembly, path) => name == "mistlib" ? NativeLibrary.Load(library) : IntPtr.Zero);

        var commands = new BlockingCollection<string>();
        new Thread(() =>
        {
            string line;
            while ((line = Console.ReadLine()) != null) commands.Add(line);
            commands.Add("{\"cmd\":\"quit\"}");
        }) { IsBackground = true }.Start();

        Emit(new { ev = "ready", t = Now(), version = MistClient.GetNativeVersion(),
                   buildInfo = MistClient.GetNativeBuildInfoJson() });

        JsonElement burst = default;
        var seq = -1; // -1: no burst in progress
        var clock = Stopwatch.StartNew();
        double next = 0;
        while (true)
        {
            // Polling PumpCallbacks every ~1 ms adds up to that much receive latency.
            if (commands.TryTake(out var line, 1))
            {
                var c = JsonDocument.Parse(line).RootElement.Clone();
                var name = c.GetProperty("cmd").GetString();
                if (name == "init")
                {
                    client = new MistClient();
                    client.EventReceived += OnEvent;
                    client.LogReceived += log =>
                    {
                        if (log.Level >= MistLogLevel.Warning)
                            Emit(new { ev = "log", t = Now(), level = (int)log.Level, msg = log.Message });
                    };
                    var ok = true;
                    var config = "";
                    try
                    {
                        client.Initialize(new MistClientOptions
                        {
                            NodeId = c.GetProperty("nodeId").GetString(),
                            ConfigJson = c.GetProperty("config").GetRawText()
                        });
                        config = client.GetConfigJson();
                    }
                    catch (MistNativeException e) { ok = false; config = e.Message; }
                    Emit(new { ev = "init", t = Now(), ok, config });
                }
                else if (name == "join")
                {
                    Emit(new { ev = "joinCalled", t = Now() });
                    client.JoinRoom(c.GetProperty("room").GetString());
                }
                else if (name == "hello")
                {
                    Send(c.GetProperty("target").GetString(), new { k = "h", tag = c.GetProperty("tag").GetString() },
                         c.TryGetProperty("method", out var hm) ? hm.GetInt32() : 0);
                }
                else if (name == "burst") { burst = c; seq = 0; next = clock.Elapsed.TotalMilliseconds; }
                else if (name == "stats")
                {
                    var phase = c.GetProperty("phase").GetString();
                    Emit(new { ev = "stats", phase, methods = Stats(phase) });
                }
                else if (name == "leave" || name == "quit")
                {
                    client?.Dispose(); // leaves all rooms
                    client = null;
                    if (name == "quit") return;
                    Emit(new { ev = "left", t = Now() });
                }
            }

            client?.PumpCallbacks();

            if (seq >= 0 && clock.Elapsed.TotalMilliseconds >= next)
            {
                var method = burst.GetProperty("method").GetInt32();
                var phase = burst.GetProperty("phase").GetString();
                var room = burst.TryGetProperty("room", out var r) ? r.GetString() : null;
                Send(burst.GetProperty("target").GetString(),
                     new { k = "m", p = phase, m = method, s = seq, t = Now() }, method, room);
                next += burst.GetProperty("intervalMs").GetDouble();
                if (++seq >= burst.GetProperty("count").GetInt32())
                {
                    seq = -1;
                    Emit(new { ev = "burstDone", method, phase });
                }
            }
        }
    }
}
