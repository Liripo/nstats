# Run on a Windows desktop with the taskbar visible.
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    @'
await app.setViewport(1140, 748);
await app.waitFor("id:taskbar-quick", { timeout: 15000 });
await app.waitFor("id:taskbar-cpu");
await app.waitFor("id:taskbar-memory");
// Windows can disable animations through its accessibility settings.
if (app.count("id:logo-highlight")) {
  await app.press("id:toggle-pause");
  await app.waitUntil(() => !app.count("id:logo-highlight"));
  await app.waitUntil(() => !app.windowIds().includes("taskbar-meter"));
  await app.press("id:toggle-pause");
  await app.waitFor("id:logo-highlight", { timeout: 15000 });
  await app.waitFor("id:taskbar-quick", { timeout: 15000 });
}
await app.press("id:taskbar-quick");
await app.waitFor("id:quick-gpu");
for (const id of ["quick-battery", "quick-sensors", "quick-bluetooth"]) {
  if (app.count("id:" + id)) throw new Error("Unexpected quick view tab: " + id);
}
if (!app.windowIds().includes("tray")) throw new Error("Quick view did not open");
await app.press("id:quick-gpu");
await app.press("id:open-main-gpu");
await app.waitFor("id:heading-gpu");
if (app.windowIds().includes("tray")) throw new Error("Quick view did not close");

await app.press("id:pick-settings");
await app.waitFor("id:settings-panel");
if (app.count("id:taskbar-gpu") || app.count("id:preview-gpu")) throw new Error("GPU should be hidden by default");
await app.press("id:taskbar-gpu-enabled");
await app.waitFor("id:taskbar-gpu-value");
await app.waitFor("id:preview-gpu-value");
await app.press("id:taskbar-gpu-enabled");
await app.waitUntil(() => !app.count("id:taskbar-gpu") && !app.count("id:preview-gpu"));
await app.press("id:taskbar-enabled");
await app.waitUntil(() => !app.windowIds().includes("taskbar-meter"));
await app.press("id:taskbar-enabled");
await app.waitFor("id:taskbar-quick");
await app.window("settings").pressClose();
await app.window("main").pressClose();
await app.waitUntil(() => !app.windowIds().includes("main"));
await app.wait(1200);
if (!app.window("taskbar-meter").state()?.visible) throw new Error("Meter hidden with the main window");
await app.rightClick("id:taskbar-cpu-value");
if (app.windowIds().includes("tray")) throw new Error("Right click opened the quick view");
if (app.menu()?.map(item => item.label).join("|") !== "打开主界面|设置|退出 NStats") throw new Error("Unexpected taskbar menu");
if (app.menu()?.some(item => item.disabled)) throw new Error("Disabled taskbar action");
await app.closeMenu();
await app.rightClick("id:taskbar-upload");
await app.chooseMenuItem("设置");
await app.waitFor("id:settings-panel");
await app.window("settings").pressClose();
await app.rightClick("id:taskbar-memory-value");
await app.chooseMenuItem("打开主界面");
await app.waitFor("id:heading-gpu");
await app.window("main").pressClose();
await app.waitUntil(() => !app.windowIds().includes("main"));
await app.press("id:taskbar-quick");
await app.waitFor("id:quick-memory");
await app.press("id:quick-memory");
await app.press("id:open-main-memory");
await app.waitFor("id:heading-memory");
if (app.windowIds().includes("tray")) throw new Error("Quick view did not close");
const sidebar = app.layout("id:pick-overview");
if (!sidebar || sidebar.width < 120) throw new Error("The reopened main window lost its wide sidebar");
await app.press("id:pick-processes");
await app.waitFor("id:process-row-2");
await app.press("id:toggle-process-pause");
for (const width of [1140, 540]) {
  if (width === 540) {
    await app.hover("id:process-header");
    await app.waitUntil(() => !app.count("id:process-details"));
    await app.setViewport(width, 520);
    await app.waitUntil(() => app.layout("id:pick-overview")?.width <= 60);
  }
  await app.hover("id:process-row-2");
  await app.waitFor("id:process-details");
  const details = app.layout("id:process-details");
  const size = app.window("main").state()?.contentBounds.size;
  if (!details || !size || details.width < 425 || details.clipped ||
      details.x < 0 || details.y < 0 || details.x + details.width > size.width ||
      details.y + details.height > size.height) {
    throw new Error("Process details do not fit the main window: " + JSON.stringify({ size, details }));
  }
}
'@ | nsh test --release --target windows App.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Windows taskbar test failed' }

    @'
await app.press("id:check");
await app.waitUntil(() => app.texts().some(t => t === "Restored" || t.includes("Error")), { timeout: 15000 });
if (!app.texts().includes("Restored")) throw new Error(app.texts().join(", "));
'@ | nsh test --release --target windows tests/fixtures/meter-order.tsx
    if ($LASTEXITCODE -ne 0) { throw 'Windows taskbar stacking order test failed' }
} finally {
    Pop-Location
}
