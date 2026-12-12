// The app and the release job must agree on both the NSH target and the exact file names.
export function releasePackages(version: string) {
  const prefix = "nstats-" + version + "-";
  return [
    { target: "windows-x86_64", installer: prefix + "windows-x64-setup.exe", archive: prefix + "windows-x64-update.zip" },
    { target: "macos-aarch64", installer: prefix + "macos-arm64.dmg", archive: prefix + "macos-arm64.tar.gz" },
    { target: "macos-x86_64", installer: prefix + "macos-x64.dmg", archive: prefix + "macos-x64.tar.gz" },
  ];
}
