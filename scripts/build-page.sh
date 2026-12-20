#!/usr/bin/env bash
# Builds a relocatable single-folder copy of the game into ./page:
# relative asset paths and no underscore-prefixed files, so it can be hosted under any path.
set -euo pipefail
cd "$(dirname "$0")/.."
npx next build
rm -rf page && cp -r out page && cd page
rm -rf 404.html _not-found* __next.*.txt
mv _next n
rm -rf n/static/*/_*Manifest.js
find n/static -mindepth 1 -maxdepth 1 -type d -empty -delete
find . -name '*.css' -exec sed -i 's#/_next/static/#../#g' {} +
find . \( -name '*.js' -o -name '*.html' -o -name '*.txt' \) -exec sed -i 's#"/_next/#"./n/#g; s#(/_next/#(./n/#g' {} +
echo "page ready in ./page"
