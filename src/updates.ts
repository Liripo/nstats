import { t, type Translations } from "nsh/i18n";
import { locale, appInfo, cleanup, computed, effect, openUrl, signal } from "nsh";
import { checkForUpdate, downloadUpdate, installAndRestart, installOnQuit, type UpdateProgress } from "nsh/updater";
import { UpdateSafety } from "nstats-native";
import { arch, platform } from "process";
import type { Settings, UpdateMode } from "./model";
import { releasePackages } from "./release-packages";
import { localTime } from "./ui";

const repo = "Liripo/nstats";
const releases = "https://github.com/" + repo + "/releases";
const manifestUrl = releases + "/latest/download/latest.json";
const latest = "https://api.github.com/repos/" + repo + "/releases/latest";
const day = 24 * 60 * 60 * 1000;
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

type Release = { version: string; installable: boolean; installer?: string };
type UpdateMessage = { [K in keyof Translations]: keyof Translations[K] extends never ? K : never }[keyof Translations];
class UpdateError extends Error {
  constructor(readonly key: UpdateMessage, readonly retryAt?: number) { super(key); }
}
type CheckResult = Release | null | "unpublished";
type Phase = "idle" | "checking" | "current" | "unpublished" | "available" | "downloading" | "ready" | "installing" | "scheduled" | "error";

// Only a stable release can be offered. A stable version supersedes its own RC.
export function isNewer(version: string, current: string) {
  const base = current.split("-")[0];
  if (!stable.test(version) || !stable.test(base)) return false;
  const next = version.split(".");
  const installed = base.split(".");
  for (let i = 0; i < 3; i++) {
    if (next[i].length !== installed[i].length) return next[i].length > installed[i].length;
    if (next[i] !== installed[i]) return next[i] > installed[i];
  }
  return current !== base;
}

function packageForDevice(version: string) {
  const files = releasePackages(version).find(file => file.target === platform + "-" + arch);
  if (!files) return;
  const base = releases + "/download/v" + version + "/";
  return { name: files.installer, installer: base + files.installer, archive: base + files.archive };
}

// The public manifest can inform a browser download. Only the native updater
// can authorize installation, even if the same file is reachable here.
async function browserManifest(current: string, nativeAttempted: boolean): Promise<Release | null | undefined> {
  let body: string | undefined;
  if (!nativeAttempted) {
    try {
      const response = await fetch(manifestUrl, {
        signal: AbortSignal.timeout(8000), credentials: "omit", cache: "no-store",
      });
      if (!response.ok) return;
      body = await response.text();
    } catch {
      // A terminal may still point to a proxy that the system no longer uses.
    }
  }
  if (body === undefined && platform === "windows") {
    body = await UpdateSafety.systemManifest() ?? undefined;
  }
  if (!body || body.length > 65536) return;
  let data;
  try { data = JSON.parse(body); } catch { return; }
  const version = data?.version;
  if (!data?.id || data.id !== appInfo().id || typeof version !== "string" || !stable.test(version)) return;
  const files = packageForDevice(version);
  const archive = data.platforms?.[platform + "-" + arch];
  if (!files || archive?.url !== files.archive || !Number.isSafeInteger(archive.size) || archive.size <= 0 ||
      !/^[a-f0-9]{64}$/i.test(archive.sha256)) return;
  if (!isNewer(version, current)) return null;
  return { version, installable: false, installer: files.installer };
}

async function browserRelease(current: string): Promise<CheckResult> {
  const response = await fetch(latest, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "NStats/" + current },
    signal: AbortSignal.timeout(8000), credentials: "omit", redirect: "error",
  }).catch(() => { throw new UpdateError("update.offline"); });
  if (response.status === 404) return "unpublished";
  if (response.status === 403 || response.status === 429) {
    const after = Number(response.headers.get("retry-after"));
    const now = Date.now();
    const reset = after > 0 ? now + after * 1000 : Number(response.headers.get("x-ratelimit-reset")) * 1000;
    throw new UpdateError("update.rateLimit", reset > now && reset < now + day ? reset : undefined);
  }
  if (!response.ok) throw new UpdateError("update.offline");
  const data = await response.json().catch(() => { throw new UpdateError("update.invalid"); });
  const version = typeof data?.tag_name === "string" && data.tag_name.startsWith("v") ? data.tag_name.slice(1) : "";
  if (data?.draft || data?.prerelease || !stable.test(version) || !Array.isArray(data.assets)) {
    throw new UpdateError("update.invalid");
  }
  if (!isNewer(version, current)) return null;
  const files = packageForDevice(version);
  const found = files && data.assets.some((file: { name?: string; size?: number }) =>
    file?.name === files.name && typeof file.size === "number" && file.size > 0);
  return { version, installable: false, installer: found ? files.installer : undefined };
}

async function findRelease(current: string, development: boolean): Promise<CheckResult> {
  const native = !development && UpdateSafety.canReplace();
  if (native) {
    const update = await checkForUpdate({ locale: locale() }).catch(() => undefined);
    if (update === null) return null;
    if (update) {
      const { version, canInstall, url } = update;
      if (!isNewer(version, current)) return null;
      const files = packageForDevice(version);
      if (files && files.archive === url) return { version, installable: canInstall, installer: files.installer };
    }
  }
  const manifest = await browserManifest(current, native).catch(() => undefined);
  return manifest === undefined ? browserRelease(current) : manifest;
}

export type Updates = ReturnType<typeof createUpdates>;

export function createUpdates(
  settings: () => Settings, save: (patch: Partial<Settings>) => void, initialized: () => boolean,
  transferUpdate = downloadUpdate,
) {
  const info = appInfo();
  const current = info.version;
  const visible = signal(false);
  const phase = signal<Phase>("idle");
  const release = signal<Release | null>(null);
  const progress = signal<UpdateProgress>({ received: 0 });
  const message = signal<UpdateMessage | "">("");
  const retryAt = signal<number>();
  const mode = computed(() => settings().updateMode);
  let transfer: AbortController | undefined;
  let disposed = false;

  const notice = computed(() => {
    switch (phase()) {
      case "available": return t("update.notice");
      case "downloading": return t("update.active");
      case "ready": case "scheduled": return t("update.restartNotice");
    }
  });

  const canRetry = computed(() => ["current", "unpublished", "error"].includes(phase()));
  const canCheck = computed(() => phase() === "idle" || phase() === "available" || canRetry());
  async function check(source: "manual" | "background" = "manual") {
    if (!canCheck()) return;
    phase.set("checking");
    message.set("");
    release.set(null);
    try {
      if (!current) throw new UpdateError("update.unknown");
      const found = await findRelease(current, info.development);
      if (disposed) return;
      if (found === "unpublished") {
        phase.set("unpublished");
        return;
      }
      if (source === "background" && (mode() === "manual" || found && settings().skippedVersion === found.version)) {
        phase.set("idle");
        return;
      }
      release.set(found);
      phase.set(found ? "available" : "current");
      if (found) void download("auto");
    } catch (error) {
      if (disposed) return;
      retryAt.set(error instanceof UpdateError ? error.retryAt : undefined);
      message.set(error instanceof UpdateError ? error.key : "update.checkError");
      phase.set("error");
    } finally {
      if (!disposed) save({ lastUpdateCheck: Date.now() });
    }
  }

  async function download(source: "manual" | "auto" = "manual") {
    const update = release();
    if (phase() !== "available" || !update?.installable) return;
    if (source === "auto" && (mode() !== "auto" || update.version === settings().skippedVersion)) return;
    const controller = new AbortController();
    transfer = controller;
    progress.set({ received: 0 });
    message.set("");
    phase.set("downloading");
    try {
      await transferUpdate(progress.set, { signal: controller.signal });
      if (disposed) return;
      if (controller.signal.aborted) return phase.set("available");
      phase.set("ready");
      if (source === "auto" && mode() === "auto") await install("quit");
    } catch {
      if (disposed) return;
      if (!controller.signal.aborted) message.set("update.transferError");
      phase.set("available");
    } finally {
      transfer = undefined;
    }
  }

  async function install(when: "restart" | "quit") {
    const previous = phase();
    if (previous !== "ready" && !(when === "restart" && previous === "scheduled")) return;
    if (!UpdateSafety.canReplace()) {
      message.set("update.mixed");
      return;
    }
    message.set("");
    phase.set("installing");
    try {
      if (when === "restart") await installAndRestart();
      else await installOnQuit();
      phase.set("scheduled");
    } catch {
      message.set("update.installError");
      phase.set(previous);
    }
  }

  function dismiss(action: "skip" | "later") {
    if (phase() !== "available") return;
    save({ skippedVersion: action === "skip" ? release()?.version : undefined, lastUpdateCheck: Date.now() });
    release.set(null);
    phase.set("idle");
    visible.set(false);
  }

  async function browse(target: "release" | "installer" = "release") {
    const version = release()?.version;
    const url = target === "installer" ? release()?.installer : version ? releases + "/tag/v" + version : releases;
    if (!url) return;
    try {
      if ((await openUrl(url)).opened) {
        message.set(target === "installer" ? "update.browser" : "");
        return;
      }
    } catch {}
    message.set("update.browserError");
  }

  function show() {
    visible.set(true);
    if (phase() !== "available") void check();
  }

  const lastCheck = computed(() => settings().lastUpdateCheck ?? 0);
  effect(() => {
    if (!initialized() || info.development || mode() === "manual" || !canCheck()) return;
    const elapsed = Date.now() - lastCheck();
    const delay = elapsed < 0 ? 10000 : Math.max(10000, day - elapsed);
    const timer = setTimeout(() => void check("background"), delay);
    return () => clearTimeout(timer);
  });
  cleanup(() => { disposed = true; transfer?.abort(); });

  return {
    current, visible, phase, mode, release, progress, notice, canRetry, show, check, download, install, dismiss, browse,
    message: () => {
      const key = message();
      const time = retryAt();
      if (key === "update.rateLimit" && time) return t("update.rateLimitAt", { time: localTime(new Date(time)) });
      return key ? t(key) : "";
    },
    cancel: () => transfer?.abort(),
    setMode(value: UpdateMode) {
      if (mode() === value) return;
      save({ updateMode: value });
      if (value === "auto") void download("auto");
    },
  };
}
