set shell := ["bash", "-c"]
set positional-arguments

default:
    @just --list

# Validate the package with a disposable npm cache.
validate:
    @set -euo pipefail; cache="$(mktemp -d)"; trap 'rm -rf "$cache"' EXIT; npm_config_cache="$cache" ./scripts/validate-package.sh

# Scan current files and native binary strings for secrets.
scan:
    ./scripts/scan-secrets.sh

# Check that the READMEs (en/ja/zh), the Agent Skill, and llms.txt agree with each other and the package.
docs:
    node scripts/check-docs.mjs

# Run all release checks.
check: validate scan docs

# Show package, engine, tags, and the latest published engine release.
status:
    ./scripts/release-status.sh

# Update the bundled engine and release metadata; accepts --allow-dirty.
bump version *args:
    ./scripts/bump-engine.sh "$@"

# Check the release plan; pass --push to publish main and the tag.
release version *args:
    ./scripts/release.sh "$@"

# Run the isolated loopback connection evaluation (see eval/README.md); passes options to run.mjs.
eval *args:
    cd eval && npm ci --no-audit --no-fund && node run.mjs "$@"

# Check browser_peer.html against a replying native peer on loopback; accepts --chromium-mdns.
check-browser-page *args:
    cd eval && npm ci --no-audit --no-fund && node check-browser-page.mjs "$@"

# Compile the package runtime and samples against the UnityEngine stub (needs eval/.cache/dotnet).
compile-check:
    bash eval/compile-check.sh
