#!/usr/bin/env bash
# Build Portal and package out/Portal.zip. See docs/RELEASING.md for the zip layout and for why this
# doesn't use Decky's Docker builder.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

PLUGIN_NAME=$(python3 -c "import json; print(json.load(open('plugin.json'))['name'])")
ZIP="$(pwd)/out/${PLUGIN_NAME}.zip"

pnpm build

STAGING=$(mktemp -d)
trap 'rm -rf "${STAGING}"' EXIT
mkdir -p out "${STAGING}/${PLUGIN_NAME}"
cp -r dist plugin.json package.json README.md LICENSE "${STAGING}/${PLUGIN_NAME}/"

# zip adds to an existing archive, so start fresh.
rm -f "${ZIP}"
(cd "${STAGING}" && zip -qr "${ZIP}" "${PLUGIN_NAME}")

echo "Built ${ZIP}"
