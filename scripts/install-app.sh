#!/usr/bin/env bash
# Builds the app for this Mac and installs it into /Applications, replacing
# an older copy. Only the unpacked .app is built: no installers and no
# second architecture.
set -euo pipefail
cd "$(dirname "$0")/.."

name="EXIF on your photo"
target="/Applications/$name.app"

case "$(uname -m)" in
  arm64) arch="arm64" ;;
  *) arch="x64" ;;
esac

node scripts/build-info.js
npx electron-builder --mac dir "--$arch"

app=$(find dist -maxdepth 2 -name "$name.app" -type d | head -n 1)
if [[ -z "$app" ]]; then
  echo "Built app not found in dist/" >&2
  exit 1
fi

# A running copy would keep the old files open, so quit it first.
if pgrep -xq "$name"; then
  osascript -e "quit app \"$name\""
  for _ in {1..20}; do
    pgrep -xq "$name" || break
    sleep 0.5
  done
fi

rm -rf "$target"
ditto "$app" "$target"
echo "Installed: $target"
# A terminal inside VS Code passes ELECTRON_RUN_AS_NODE, which makes the app exit at once.
env -u ELECTRON_RUN_AS_NODE open "$target"
