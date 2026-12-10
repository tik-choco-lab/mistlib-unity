#!/usr/bin/env bash
# Builds MistEvalPeer.dll with the SDK's C# compiler directly, without `dotnet build` and its NuGet
# restore. run.mjs uses it when `dotnet build` fails (for example in a sandbox that blocks the named
# mutexes NuGet needs). Output: csharp/bin/Release/net8.0/MistEvalPeer.dll and its runtimeconfig.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk_root="$here/../.cache/dotnet"
csc="$(ls -d "$sdk_root"/sdk/8.*/Roslyn/bincore/csc.dll | sort -V | tail -n 1)"
ref="$(ls -d "$sdk_root"/packs/Microsoft.NETCore.App.Ref/8.*/ref/net8.0 | sort -V | tail -n 1)"
runtime="$(basename "$(ls -d "$sdk_root"/shared/Microsoft.NETCore.App/8.* | sort -V | tail -n 1)")"
out="$here/bin/Release/net8.0"
mkdir -p "$out"
mapfile -t sources < <(find "$here/../../Packages/com.tik-choco.mistlib/Runtime" -name '*.cs' | sort)
mapfile -t refs < <(printf -- '-r:%s\n' "$ref"/*.dll)
"$sdk_root/dotnet" "$csc" -nologo -noconfig -nostdlib -target:exe -optimize -nowarn:CS0649,CS0067 \
  "${refs[@]}" -out:"$out/MistEvalPeer.dll" "$here/Program.cs" "$here/UnityStub.cs" "${sources[@]}"
cat > "$out/MistEvalPeer.runtimeconfig.json" <<JSON
{"runtimeOptions":{"tfm":"net8.0","rollForward":"Major","framework":{"name":"Microsoft.NETCore.App","version":"$runtime"}}}
JSON
