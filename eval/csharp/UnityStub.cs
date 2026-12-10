// Just enough of UnityEngine/AOT to compile the package Runtime sources under plain .NET.
using System;

namespace UnityEngine
{
    public struct Vector3 { public float x, y, z; }
    public static class Application { public static bool isPlaying => true; }
    public static class Debug
    {
        // stdout carries the protocol, so logs go to stderr.
        public static void Log(object message) => Console.Error.WriteLine(message);
        public static void LogWarning(object message) => Console.Error.WriteLine(message);
        public static void LogError(object message) => Console.Error.WriteLine(message);
    }
    public class MonoBehaviour { }
    public class UnityException : Exception { }
    public sealed class SerializeField : Attribute { }
    public sealed class DisallowMultipleComponent : Attribute { }
    public sealed class TooltipAttribute : Attribute { public TooltipAttribute(string text) { } }
    public sealed class TextAreaAttribute : Attribute { public TextAreaAttribute(int min, int max) { } }
    public sealed class ContextMenu : Attribute { public ContextMenu(string name) { } }
}

namespace AOT
{
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class MonoPInvokeCallbackAttribute : Attribute
    {
        public MonoPInvokeCallbackAttribute(Type type) { }
    }
}
