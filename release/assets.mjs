import { createHash, sign, verify } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateTag } from "./version.mjs";
import { releasePackages } from "../src/release-packages.ts";

function metadata(bytes) {
  return { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

function keyBytes(text) {
  const bytes = Buffer.from(text.trim(), "base64");
  if (bytes.length !== 32 || bytes.toString("base64") !== text.trim()) {
    throw new Error("Expected a base64-encoded 32-byte NSH key");
  }
  return bytes.toString("base64url");
}

function manifestSignature(bytes, publicKey, privateKey) {
  if (publicKey == null && !privateKey) return;
  if (!publicKey || !privateKey) throw new Error("Set both updater.publicKey and NSTATS_UPDATE_PRIVATE_KEY");
  const key = { kty: "OKP", crv: "Ed25519", x: keyBytes(publicKey) };
  // nsh-updater signs a domain separator followed by the exact manifest bytes.
  const message = Buffer.concat([Buffer.from("nsh-updater-manifest\0"), bytes]);
  const signature = sign(null, message, { format: "jwk", key: { ...key, d: keyBytes(privateKey) } });
  if (!verify(null, message, { format: "jwk", key }, signature)) {
    throw new Error("NSTATS_UPDATE_PRIVATE_KEY does not match updater.publicKey");
  }
  return Buffer.from(signature.toString("base64") + "\n");
}

export function prepareAssets(folder, { id, version, updater }, privateKey) {
  const packages = releasePackages(version);
  const files = packages.flatMap(({ installer, archive }) => [installer, archive]);
  const actual = readdirSync(folder);
  if (actual.length !== files.length || actual.some(file => !files.includes(file))) {
    throw new Error("Incorrect set of release assets. Expected " + files.join(", "));
  }
  const assets = new Map();
  for (const file of files) {
    const path = join(folder, file);
    if (!statSync(path).isFile()) throw new Error("Invalid package " + file);
    const data = metadata(readFileSync(path));
    if (!data.size) throw new Error("Empty package " + file);
    assets.set(file, data);
  }
  const base = `https://github.com/${updater.github}/releases/download/v${version}/`;
  const platforms = {};
  for (const { target, archive } of packages) {
    platforms[target] = { url: base + archive, ...assets.get(archive) };
  }
  const manifest = Buffer.from(JSON.stringify({ id, version, platforms }, null, 2) + "\n");
  const signature = manifestSignature(manifest, updater.publicKey, privateKey);
  function write(name, bytes) {
    writeFileSync(join(folder, name), bytes);
    assets.set(name, metadata(bytes));
  }
  write("latest.json", manifest);
  if (signature) write("latest.json.sig", signature);
  const lines = Array.from(assets, ([file, data]) => data.sha256 + "  " + file);
  writeFileSync(join(folder, "SHA256SUMS.txt"), lines.join("\n") + "\n");
}

if (import.meta.main) {
  const app = JSON.parse(readFileSync("nsh.json", "utf8"));
  validateTag(process.env.GITHUB_REF_NAME ?? "", app.version);
  if (!app.updater?.github || app.updater.github.toLowerCase() !== process.env.GITHUB_REPOSITORY?.toLowerCase()) {
    throw new Error("updater.github must match the release repository");
  }
  prepareAssets("dist", app, process.env.NSTATS_UPDATE_PRIVATE_KEY);
}
