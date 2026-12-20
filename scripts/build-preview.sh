#!/usr/bin/env bash
# Builds a static, relocatable copy of the prototype into ./preview
# (relative asset paths, no underscore-prefixed files) for hosting as a single-folder preview.
set -euo pipefail
cd "$(dirname "$0")/.."
PREVIEW_EXPORT=1 npx next build
rm -rf preview && cp -r out preview && cd preview
rm -rf 404.html _not-found* __next.*.txt
mv _next n
rm -rf n/static/*/_*Manifest.js
find n/static -mindepth 1 -maxdepth 1 -type d -empty -delete
find . -name '*.css' -exec sed -i 's#/_next/static/#../#g' {} +
find . \( -name '*.js' -o -name '*.html' -o -name '*.txt' \) -exec sed -i 's#"/_next/#"./n/#g; s#(/_next/#(./n/#g' {} +
echo "preview ready in ./preview"
