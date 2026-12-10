// Just enough of UnityEngine/AOT to compile the package Runtime sources under plain .NET.
using System;

namespace UnityEngine
{
    // Signatures only for what Runtime/ and Samples~/ use; nothing here behaves like Unity.
    public struct Vector3
    {
        public float x, y, z;
        public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
        public static Vector3 zero => default;
        public static Vector3 up => new Vector3(0, 1, 0);
        public float sqrMagnitude => x * x + y * y + z * z;
        public void Normalize() { }
        public static Vector3 Lerp(Vector3 a, Vector3 b, float t) => a;
        public static Vector3 operator +(Vector3 a, Vector3 b) => a;
        public static Vector3 operator *(Vector3 a, float b) => a;
        public static bool operator ==(Vector3 a, Vector3 b) => a.x == b.x && a.y == b.y && a.z == b.z;
        public static bool operator !=(Vector3 a, Vector3 b) => !(a == b);
        public override bool Equals(object other) => other is Vector3 v && this == v;
        public override int GetHashCode() => (x, y, z).GetHashCode();
    }
    public static class Application { public static bool isPlaying => true; }
    public static class Debug
    {
        // stdout carries the protocol, so logs go to stderr.
        public static void Log(object message) => Console.Error.WriteLine(message);
        public static void LogWarning(object message) => Console.Error.WriteLine(message);
        public static void LogError(object message) => Console.Error.WriteLine(message);
        public static void LogException(Exception exception, Object context) => Console.Error.WriteLine(exception);
    }
    public class Object
    {
        public string name { get; set; }
        public static void Destroy(Object target) { }
        public static T FindAnyObjectByType<T>() where T : Object => null;
    }
    public class Component : Object
    {
        public Transform transform => null;
        public GameObject gameObject => null;
        public string tag { get; set; }
        public T GetComponent<T>() => default;
    }
    public class Behaviour : Component { }
    public class MonoBehaviour : Behaviour { }
    public sealed class GameObject : Object
    {
        public GameObject() { }
        public GameObject(string name) { this.name = name; }
        public Transform transform => null;
        public static GameObject CreatePrimitive(PrimitiveType type) => null;
        public T AddComponent<T>() where T : Component => null;
        public T GetComponent<T>() => default;
    }
    public sealed class Transform : Component
    {
        public Vector3 position { get; set; }
        public Vector3 localScale { get; set; }
        public Quaternion rotation { get; set; }
        public void SetParent(Transform parent, bool worldPositionStays) { }
        public void SetPositionAndRotation(Vector3 position, Quaternion rotation) { }
    }
    public enum PrimitiveType { Capsule, Plane, Cube }
    public struct Quaternion { public static Quaternion Euler(float x, float y, float z) => default; }
    public struct Color { public Color(float r, float g, float b) { } }
    public sealed class Material : Object { public Color color { get; set; } }
    public sealed class Renderer : Component { public bool enabled { get; set; } public Material material => null; }
    public sealed class Collider : Component { }
    public enum CameraClearFlags { SolidColor }
    public sealed class Camera : Behaviour
    {
        public static Camera main => null;
        public CameraClearFlags clearFlags { get; set; }
        public Color backgroundColor { get; set; }
        public Vector3 WorldToScreenPoint(Vector3 position) => default;
    }
    public enum LightType { Directional }
    public sealed class Light : Behaviour { public LightType type { get; set; } public float intensity { get; set; } }
    public static class Time { public static float time => 0; public static float deltaTime => 0; }
    public static class Mathf { public static float Max(float a, float b) => a; public static float Exp(float p) => p; }
    public static class Random { public static float Range(float min, float max) => min; }
    public static class JsonUtility
    {
        public static string ToJson(object value) => "";
        public static T FromJson<T>(string json) => default;
    }
    public static class Screen { public static int height => 0; }
    public struct Rect { public Rect(float x, float y, float width, float height) { } }
    public enum TextAnchor { MiddleCenter }
    public enum FontStyle { Bold }
    public sealed class GUIStyleState { public Color textColor { get; set; } }
    public sealed class GUIStyle
    {
        public GUIStyle(GUIStyle other) { }
        public TextAnchor alignment { get; set; }
        public FontStyle fontStyle { get; set; }
        public bool richText { get; set; }
        public GUIStyleState normal => null;
    }
    public sealed class GUISkin { public GUIStyle label => null; }
    public static class GUI
    {
        public static GUISkin skin => null;
        public static void Label(Rect position, string text) { }
        public static void Label(Rect position, string text, GUIStyle style) { }
    }
    public enum KeyCode { None, W, A, S, D, UpArrow, DownArrow, LeftArrow, RightArrow }
    public enum EventType { KeyDown, KeyUp }
    public sealed class Event
    {
        public static Event current => null;
        public KeyCode keyCode => default;
        public EventType type => default;
    }
    public static class Input { public static float GetAxisRaw(string axis) => 0; }
    public class UnityException : Exception { }
    public sealed class SerializeField : Attribute { }
    public sealed class HeaderAttribute : Attribute { public HeaderAttribute(string header) { } }
    public sealed class DisallowMultipleComponent : Attribute { }
    public sealed class TooltipAttribute : Attribute { public TooltipAttribute(string text) { } }
    public sealed class TextAreaAttribute : Attribute { public TextAreaAttribute(int min, int max) { } }
    public sealed class ContextMenu : Attribute { public ContextMenu(string name) { } }
}

#if UNITY_EDITOR
namespace UnityEditor
{
    public sealed class InitializeOnLoadMethodAttribute : System.Attribute { }
    public enum PlayModeStateChange { EnteredEditMode }
    public static class AssemblyReloadEvents { public static event System.Action beforeAssemblyReload; }
    public static class EditorApplication
    {
        public static event System.Action<PlayModeStateChange> playModeStateChanged;
    }
}
#endif

namespace AOT
{
    [AttributeUsage(AttributeTargets.Method)]
    public sealed class MonoPInvokeCallbackAttribute : Attribute
    {
        public MonoPInvokeCallbackAttribute(Type type) { }
    }
}
