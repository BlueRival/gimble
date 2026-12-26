#!/bin/sh
# Installs both packed packages as a user gets them, with the packages they need and no development package, and loads
# each with import and require. Nothing is built, and no script of a package runs.
# Usage: sh test/real/run.sh <gimble-server.tgz and gimble.tgz, in any order>
#
# npm ci installs the versions in the lock file of the repository and checks each against its hash.
set -eu
folder="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -r "$folder"' EXIT
mkdir "$folder/packed"
for package in "$@"; do
  mkdir "$folder/unpacked"
  tar -xzf "$package" -C "$folder/unpacked" --strip-components=1
  name="$(node -p "require('$folder/unpacked/package.json').name")"
  mkdir -p "$(dirname "$folder/packed/$name")"
  mv "$folder/unpacked" "$folder/packed/$name"
done
cp "$folder/packed/@gimble/server/package.json" package-lock.json test/real/load.mjs test/real/load.cjs "$folder"
cd "$folder"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
# Without a name of its own, the folder would answer for the package in place of the unpacked one.
printf '{ "private": true }\n' >package.json
mv packed/* node_modules
node load.mjs
node load.cjs
