import { t } from "nsh/i18n";
import { View, cleanup, computed, reduceMotion } from "nsh";
import { Button, Dialog } from "nsh/base";
import { currentWindow } from "nsh/desktop";
import { Icon, X } from "../lib/ui/icons";
import { Logo } from "./Logo";
import { Action } from "./PreferenceControls";
import { Text, UsageBar, between, bytes, caption, colors, focusRing, heading, panel, row } from "./ui";
import type { Updates } from "./updates";

const modes = [
  ["manual", "update.manual", "update.manualHint"],
  ["notify", "update.notify", "update.notifyHint"],
  ["auto", "update.auto", "update.autoHint"],
] as const;

function updateStatus(u: Updates) {
  const release = u.release();
  const version = "v" + release?.version;
  const { subtle, green, red, clay } = colors();
  switch (u.phase()) {
    case "idle": return { title: t("update.title"), detail: "", color: subtle };
    case "checking": return { title: t("update.checking"), detail: t("update.fetching"), color: subtle };
    case "unpublished": return { title: t("update.unpublished"), detail: t("update.none"), color: subtle };
    case "current": return { title: t("update.current"), detail: t("update.noNewer"), color: green };
    case "available": {
      const detail = release?.installable ? t("update.choose")
        : release?.installer ? t("update.manualInstall") : t("update.missing");
      return { title: t("update.version", { version }), detail, color: clay };
    }
    case "downloading": {
      const { received, total } = u.progress();
      const detail = total ? bytes(received) + " / " + bytes(total) : t("update.received", { amount: bytes(received) });
      return { title: t("update.downloading", { version }), detail, color: green };
    }
    case "ready": return { title: t("update.verified", { version }), detail: t("update.interrupt"), color: green };
    case "installing": return { title: t("update.preparing"), detail: "", color: green };
    case "scheduled": return { title: t("update.scheduled", { version }), detail: t("update.quitHint"), color: green };
    case "error": return { title: t("update.failed"), detail: "", color: red };
  }
}

export function UpdateDialog(props: { updates: Updates }) {
  const u = props.updates;
  const window = currentWindow();
  const size = () => window.state()?.contentBounds.size ?? { width: 420, height: 380 };
  const close = () => u.visible.set(false);
  cleanup(close);
  const status = computed(() => updateStatus(u));
  return (
    <Dialog testID="update-dialog" open={u.visible()} animation={reduceMotion() ? "none" : "fade"} accessibilityLabel={t("update.title")}
      onOpenChange={close} backdropStyle={{ backgroundColor: "#14141352" }}
      style={{ ...panel(), position: "absolute", width: 384, height: 304, padding: 20, gap: 8,
        justifyContent: "space-between", borderRadius: 21, boxShadow: [{ x: 0, y: 10, blur: 30, color: "#00000024" }],
        left: (size().width - 384) / 2, top: (size().height - 304) / 2 }}>
      <View style={between}>
        <View style={{ ...row, gap: 11 }}>
          <Logo live={false} size={38} />
          <View style={{ gap: 1 }}>
            <Text style={{ ...heading(), fontSize: 17 }}>{t("update.title")}</Text>
            <Text style={caption()}>NStats{u.current ? "  v" + u.current : ""}</Text>
          </View>
        </View>
        <Button testID="update-close" accessibilityLabel={t("update.close")} onPress={close}
          style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", cursor: "pointer",
            borderRadius: 14, backgroundColor: colors().inset }}
          hoverStyle={{ backgroundColor: colors().border }} activeStyle={{ backgroundColor: colors().track }}
          focusVisibleStyle={focusRing()}>
          <Icon icon={X} size={15} tint={colors().secondary} />
        </Button>
      </View>
      <View style={{ gap: 8 }}>
        <View style={{ ...row, padding: 3, gap: 3, borderRadius: 12, backgroundColor: colors().inset }}>
          {modes.map(([mode, label]) => {
            const selected = () => u.mode() === mode;
            return (
              <Button testID={"update-mode-" + mode} accessibilityLabel={t(label)} selected={selected()} onPress={() => u.setMode(mode)}
                style={{ flex: 1, height: 30, alignItems: "center", justifyContent: "center", cursor: "pointer", borderRadius: 9,
                  backgroundColor: selected() ? colors().panel : "transparent",
                  boxShadow: selected() ? [{ x: 0, y: 1, blur: 3, color: "#0000001C" }] : "none" }}
                hoverStyle={{ backgroundColor: selected() ? colors().panel : colors().panel + "78" }}
                activeStyle={{ backgroundColor: colors().panel }} focusVisibleStyle={focusRing()}>
                <Text style={{ color: selected() ? colors().text : colors().secondary, fontSize: 13,
                  fontWeight: selected() ? "600" : "400" }}>{t(label)}</Text>
              </Button>
            );
          })}
        </View>
        <Text style={caption()}>{t(modes.find(item => item[0] === u.mode())![2])}</Text>
      </View>
      <View style={{ height: 1, backgroundColor: colors().border }} />
      <View style={{ gap: 4 }}>
        <View style={{ ...row, gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: status().color }} />
          <Text testID="update-status" style={{ ...heading(), flex: 1, numberOfLines: 1 }}>{status().title}</Text>
          <Action testID="update-releases" title={t("update.releases")} icon="expand" onPress={() => void u.browse()} />
        </View>
        <Text style={caption()}>{u.message() || status().detail}</Text>
        {u.phase() === "downloading" && !!u.progress().total &&
          <UsageBar used={u.progress().received} total={u.progress().total!} tint={colors().green} />}
      </View>
      <View style={{ ...row, height: 36, justifyContent: "flex-end", gap: 8 }}>
        {u.phase() === "available" && <>
          <Action testID="update-skip" title={t("update.skip")} onPress={() => u.dismiss("skip")} />
          <View style={{ flex: 1 }} />
          {u.release()?.installable ? <>
            <Action testID="update-later" outline title={u.mode() === "manual" ? t("update.later") : t("update.remind")} onPress={() => u.dismiss("later")} />
            <Action testID="update-download" primary icon="download" title={t("update.download")} onPress={() => void u.download()} />
          </> : !!u.release()?.installer &&
            <Action testID="update-installer" primary icon="download" title={t("update.installer")} onPress={() => void u.browse("installer")} />}
        </>}
        {u.phase() === "downloading" && <Action testID="update-cancel" outline title={t("update.cancel")} onPress={u.cancel} />}
        {u.phase() === "ready" && <Action testID="update-install-on-quit" outline title={t("update.onQuit")} onPress={() => void u.install("quit")} />}
        {(u.phase() === "ready" || u.phase() === "scheduled") &&
          <Action testID="update-restart" primary icon="refresh" title={t("update.restart")} onPress={() => void u.install("restart")} />}
        {u.canRetry() &&
          <Action testID="update-retry" outline icon="refresh" title={t("update.retry")} onPress={() => void u.check()} />}
      </View>
    </Dialog>
  );
}
