# Notes for AI coding agents

## Using MistLib in a Unity project

Read [`skills/mistlib-unity/SKILL.md`](skills/mistlib-unity/SKILL.md). It is an Agent Skill: copy the
`skills/mistlib-unity` directory into your agent's skills directory, or read it directly. It covers
choosing between this package (`MistClient`, engine 0.7.1) and the mistlib-examples Unity wrapper
(`MistEngine`, engine 0.8.0-beta.6), integrating from the samples, and the two separate checks: a
clean project's first exchange with a browser, and repeated Play Mode sessions.

[`llms.txt`](llms.txt) is the short entry point for agents that have not cloned the repository. The
public C# API is listed in the README's [API reference](README.md#api-reference).

## Changing this repository

- The UPM package is `Packages/com.tik-choco.mistlib`. Files inside it need Unity `.meta` files.
- Keep `README.md`, `README.ja.md`, `README.zh.md`, the skill, and `llms.txt` in agreement. Code blocks
  must be identical across the READMEs. When you add or rename a public member under `Runtime/API`,
  add it to the API reference in all three READMEs. `node scripts/check-docs.mjs` checks all of this,
  and `just bump` updates the version mentions in the READMEs and `llms.txt`.
- Record only what was actually run in `COMPATIBILITY.md`, with date, platform, and versions. Unity
  Editor behaviour stays "not verified" until a run in Unity is recorded.
- Checks: `just check` (package, secrets, docs), `just compile-check` (needs a .NET 8 SDK in
  `eval/.cache/dotnet`), `just check-browser-page`, and `just eval` (see `eval/README.md`).
- Do not commit invite codes, TURN credentials, keys, or `eval/results/`.
