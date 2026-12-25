#!/bin/sh
# Installs both packed packages into an empty project, and loads each with import and require.
# Usage: sh test/real/run.sh <package.tgz>...
set -eu
folder="$(mktemp -d)"
trap 'rm -r "$folder"' EXIT
cp test/real/load.mjs test/real/load.cjs "$@" "$folder"
cd "$folder"
npm init --yes >/dev/null
npm install --ignore-scripts --no-audit --no-fund ./*.tgz
node load.mjs
node load.cjs
