#!/usr/bin/env bash
# Compiles the package Runtime and both samples against csharp/UnityStub.cs with the C# compiler of
# a .NET 8 SDK, targeting the netstandard2.1 reference assemblies. It checks C# syntax, types, and API
# use between the samples and the runtime. It is not a Unity compile (no Mono, IL2CPP, or real
# UnityEngine). The compiler is called directly, so no NuGet restore or network access is needed.
set -euo pipefail

eval_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
package="$eval_dir/../Packages/com.tik-choco.mistlib"
sdk_root="$eval_dir/.cache/dotnet"
dotnet="$sdk_root/dotnet"
work="$eval_dir/.cache/compile-check"

if [ ! -x "$dotnet" ]; then
  echo "no .NET 8 SDK at $sdk_root. Install it with:" >&2
  echo "  curl -fsSL https://builds.dotnet.microsoft.com/dotnet/scripts/v1/dotnet-install.sh |" >&2
  echo "    bash -s -- --channel 8.0 --install-dir '$sdk_root'" >&2
  exit 1
fi
csc="$(ls -d "$sdk_root"/sdk/8.*/Roslyn/bincore/csc.dll | sort -V | tail -n 1)"
netstandard="$sdk_root/packs/NETStandard.Library.Ref/2.1.0/ref/netstandard2.1/netstandard.dll"
[ -f "$csc" ] && [ -f "$netstandard" ] || { echo "csc.dll or netstandard.dll missing in $sdk_root" >&2; exit 1; }
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
rm -rf "$work"
mkdir -p "$work"

# compile <assembly> <defines> <references...> -- <sources...>
compile() {
  local name="$1" defines="$2"
  shift 2
  local refs=("-r:$netstandard")
  while [ "$1" != "--" ]; do refs+=("-r:$1"); shift; done
  shift
  echo "== $name"
  "$dotnet" "$csc" -nologo -noconfig -nostdlib -target:library -langversion:9.0 -warnaserror- \
    -nowarn:CS1701,CS1702,CS0649 -define:"$defines" -out:"$work/${name%% *}.dll" "${refs[@]}" "$@"
}

mapfile -t runtime < <(find "$package/Runtime" -name '*.cs' | sort)
stub="$eval_dir/csharp/UnityStub.cs"

# The stub is its own assembly so that samples, like in Unity, see UnityEngine from a reference.
compile UnityStub "UNITY_STUB" -- "$stub"
compile UnityStub.Editor "UNITY_STUB;UNITY_EDITOR" -- "$stub"
compile TikChoco.MistLib "UNITY_STUB" "$work/UnityStub.dll" -- "${runtime[@]}"
compile TikChoco.MistLib.Editor "UNITY_STUB;UNITY_EDITOR" "$work/UnityStub.Editor.dll" -- "${runtime[@]}"
# Samples are separate assemblies, as their asmdefs make them in Unity.
for sample in BasicRoom CapsuleSync; do
  mapfile -t sources < <(find "$package/Samples~/$sample" -name '*.cs' | sort)
  compile "$sample" "UNITY_STUB" "$work/UnityStub.dll" "$work/TikChoco.MistLib.dll" -- "${sources[@]}"
done
mapfile -t sources < <(find "$package/Samples~/CapsuleSync" -name '*.cs' | sort)
compile CapsuleSync.LegacyInput "UNITY_STUB;ENABLE_LEGACY_INPUT_MANAGER" \
  "$work/UnityStub.dll" "$work/TikChoco.MistLib.dll" -- "${sources[@]}"
# C# examples in the READMEs and the Agent Skill that declare a type, each as its own assembly.
mkdir -p "$work/snippets"
node -e '
const fs = require("fs"), crypto = require("crypto");
const [out, ...files] = process.argv.slice(1);
const seen = new Set();
for (const file of files) {
  for (const m of fs.readFileSync(file, "utf8").matchAll(/^```csharp\n([\s\S]*?)^```/gm)) {
    if (!/\b(class|struct)\s+\w+/.test(m[1])) continue;
    const hash = crypto.createHash("sha256").update(m[1]).digest("hex").slice(0, 12);
    if (seen.has(hash)) continue;
    seen.add(hash);
    fs.writeFileSync(`${out}/${hash}.cs`, `// from ${file.replace(/^.*\/eval\/\.\.\//, "")}\n${m[1]}`);
  }
}
if (!seen.size) { console.error("no C# snippets found"); process.exit(1); }
' "$work/snippets" "$eval_dir"/../README*.md "$eval_dir"/../skills/*/SKILL.md "$eval_dir"/../skills/*/references/*.md
for snippet in "$work"/snippets/*.cs; do
  compile "snippet-$(basename "$snippet" .cs) ($(head -n 1 "$snippet" | cut -c 9-))" "UNITY_STUB" \
    "$work/UnityStub.dll" "$work/TikChoco.MistLib.dll" -- "$snippet"
done
echo "compile check passed"
