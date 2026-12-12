import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, verify } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { validateTag } from "../release/version.mjs";
import { prepareAssets } from "../release/assets.mjs";

test("English and Chinese translations use the same keys and placeholders", () => {
  const messages = lang => JSON.parse(readFileSync(new URL("../locales/" + lang + ".json", import.meta.url), "utf8"));
  const en = messages("en");
  const zh = messages("zh");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  const parameters = text => (text.match(/%\{\w+\}/g) ?? []).sort();
  for (const key of Object.keys(en)) {
    assert.ok(en[key].trim() && zh[key].trim(), key);
    assert.deepEqual(parameters(en[key]), parameters(zh[key]), key);
  }
});

test("release tags bind an exact app version and identify previews", () => {
  assert.equal(validateTag("v0.1.0", "0.1.0").prerelease, false);
  assert.equal(validateTag("v1.0.0-rc.1", "1.0.0-rc.1").prerelease, true);
  for (const tag of ["v1", "v1.0", "v0.1.0\n", "v01.2.3", "v1.0.0-01", "v2.0.0/extra"]) {
    assert.throws(() => validateTag(tag, tag.slice(1)));
  }
  assert.throws(() => validateTag("v0.1.0", "0.1.1"), /does not match/);
});

const app = { id: "com.liripo.nstats", version: "0.1.0", updater: { github: "Liripo/nstats" } };
const files = [
  "nstats-0.1.0-windows-x64-setup.exe", "nstats-0.1.0-windows-x64-update.zip",
  "nstats-0.1.0-macos-arm64.dmg", "nstats-0.1.0-macos-x64.dmg",
  "nstats-0.1.0-macos-arm64.tar.gz", "nstats-0.1.0-macos-x64.tar.gz",
];
const digest = data => createHash("sha256").update(data).digest("hex");

function packages(t) {
  const dir = mkdtempSync(join(tmpdir(), "nstats-assets-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of files) writeFileSync(join(dir, name), name);
  return dir;
}

test("a release needs all six nonempty packages and no extra files", t => {
  const dir = packages(t);
  const collect = () => prepareAssets(dir, app);
  const archive = join(dir, files.at(-1));
  rmSync(archive);
  assert.throws(collect, /Incorrect set/);
  writeFileSync(archive, "");
  assert.throws(collect, /Empty/);
  writeFileSync(archive, "archive");
  writeFileSync(join(dir, "latest.json.sig"), "stale");
  assert.throws(collect, /Incorrect set/);
});

test("the legacy Windows ZIP cannot accompany or replace the update archive", t => {
  const dir = packages(t);
  writeFileSync(join(dir, "nstats-0.1.0-windows-x64.zip"), "legacy");
  assert.throws(() => prepareAssets(dir, app), /Incorrect set/);
  rmSync(join(dir, "nstats-0.1.0-windows-x64-update.zip"));
  assert.throws(() => prepareAssets(dir, app), /Incorrect set/);
});

test("GitHub updates pin the three NSH archives to the release and checksum every asset", t => {
  const dir = packages(t);
  prepareAssets(dir, app, "");
  const manifest = readFileSync(join(dir, "latest.json"), "utf8");
  function asset(file) {
    return {
      url: "https://github.com/Liripo/nstats/releases/download/v0.1.0/" + file,
      sha256: digest(file), size: Buffer.byteLength(file),
    };
  }
  assert.deepEqual(JSON.parse(manifest), {
    id: app.id, version: app.version,
    platforms: {
      "windows-x86_64": asset("nstats-0.1.0-windows-x64-update.zip"),
      "macos-aarch64": asset("nstats-0.1.0-macos-arm64.tar.gz"),
      "macos-x86_64": asset("nstats-0.1.0-macos-x64.tar.gz"),
    },
  });
  const published = [...files, "latest.json"];
  assert.deepEqual(readdirSync(dir).sort(), [...published, "SHA256SUMS.txt"].sort());
  const sums = readFileSync(join(dir, "SHA256SUMS.txt"), "utf8");
  assert.deepEqual(sums.trim().split("\n").sort(),
    published.map(name => digest(readFileSync(join(dir, name))) + "  " + name).sort());
});

test("signed releases require matching keys and sign exactly the NSH-framed manifest", t => {
  const dir = packages(t);
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const raw = value => Buffer.from(value, "base64url").toString("base64");
  const seed = raw(privateKey.export({ format: "jwk" }).d);
  const config = { ...app, updater: { ...app.updater, publicKey: raw(publicKey.export({ format: "jwk" }).x) } };
  assert.throws(() => prepareAssets(dir, app, seed), /Set both/);
  assert.throws(() => prepareAssets(dir, config, ""), /Set both/);
  assert.throws(() => prepareAssets(dir, config, "invalid"), /32-byte/);
  // Node can reject the mismatched Ed25519 pair during JWK import or at verification.
  assert.throws(
    () => prepareAssets(dir, config, Buffer.alloc(32).toString("base64")),
    /^(?:TypeError: Invalid JWK OKP key|Error: NSTATS_UPDATE_PRIVATE_KEY does not match updater\.publicKey)$/,
  );
  assert.deepEqual(readdirSync(dir).sort(), [...files].sort());

  prepareAssets(dir, config, seed + "\n");
  const bytes = readFileSync(join(dir, "latest.json"));
  const text = readFileSync(join(dir, "latest.json.sig"), "utf8");
  const message = Buffer.concat([Buffer.from("nsh-updater-manifest\0"), bytes]);
  const signature = Buffer.from(text, "base64");
  assert.equal(signature.length, 64);
  assert.equal(signature.toString("base64"), text.trim());
  assert.ok(verify(null, message, publicKey, signature));
  assert.ok(!verify(null, bytes, publicKey, signature));
  const sums = readFileSync(join(dir, "SHA256SUMS.txt"), "utf8");
  assert.ok(sums.includes(digest(text) + "  latest.json.sig\n"));
});
