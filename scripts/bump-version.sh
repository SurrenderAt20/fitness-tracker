#!/bin/sh
# Stamps index.html with a new version so phones load fresh files after an update.
# Run before committing a change: sh scripts/bump-version.sh
cd "$(dirname "$0")/.." || exit 1
V=$(date +%Y%m%d%H%M%S)
sed -i '' -E "s/\?v=[0-9]+\"/?v=$V\"/; s/const v = '[0-9]+'/const v = '$V'/" index.html
echo "Version $V"
