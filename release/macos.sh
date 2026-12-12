#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
arch=${1:-$(uname -m)}
case "$arch" in
  arm64) platform=macos-arm64 ;;
  x86_64) platform=macos-x64 ;;
  *) exit 2 ;;
esac
version=$(plutil -extract version raw -o - nsh.json)
icon=$(plutil -extract icon raw -o - nsh.json)
nsh package --target macos --arch "$arch" --icon "$icon" --out .nsh/release
app=".nsh/release/NStats.app"
executable=$(plutil -extract CFBundleExecutable raw -o - "$app/Contents/Info.plist")
lipo "$app/Contents/MacOS/$executable" -verify_arch "$arch"
bundle_icon=$(plutil -extract CFBundleIconFile raw -o - "$app/Contents/Info.plist")
case "$bundle_icon" in
  *.icns) ;;
  *) bundle_icon="$bundle_icon.icns" ;;
esac
if [ ! -s "$app/Contents/Resources/$bundle_icon" ]; then
  echo "Missing macOS application icon: $bundle_icon" >&2
  exit 1
fi
ditto licenses "$app/Contents/Resources/licenses"
codesign --force --sign - --preserve-metadata=identifier,entitlements,flags "$app"
codesign --verify --deep --strict "$app"
stage=$(mktemp -d "${TMPDIR:-/tmp}/nstats-dmg.XXXXXX")
trap 'rm -rf "$stage"' EXIT
ditto "$app" "$stage/NStats.app"
ln -s /Applications "$stage/Applications"
mkdir -p dist
# The updater replaces the app bundle directly. Keep the Applications link in the DMG only.
COPYFILE_DISABLE=1 tar -czf "dist/nstats-$version-$platform.tar.gz" -C .nsh/release NStats.app
dmg="dist/nstats-$version-$platform.dmg"
hdiutil create -volname NStats -srcfolder "$stage" -ov -format UDZO "$dmg"
hdiutil verify "$dmg"
