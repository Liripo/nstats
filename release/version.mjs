import { appendFileSync, readFileSync } from "node:fs";

export function validateTag(tag, version) {
  const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(tag);
  if (!match || match[0] !== tag || match[4]?.split(".").some(id => /^0\d+$/.test(id))) {
    throw new Error("Expected a version tag like v0.1.0 or v0.1.0-rc.1");
  }
  if (tag !== "v" + version) throw new Error("nsh.json version " + version + " does not match " + tag);
  return { version, prerelease: Boolean(match[4]) };
}

if (import.meta.main) {
  const { version } = JSON.parse(readFileSync("nsh.json", "utf8"));
  const result = validateTag(process.env.GITHUB_REF_NAME ?? "", version);
  const output = "version=" + result.version + "\nprerelease=" + result.prerelease + "\n";
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  process.stdout.write(output);
}
