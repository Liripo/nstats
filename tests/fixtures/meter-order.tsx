import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { sampleWindows } from "../../src/windows";

// Exercise the native worker independently of the dashboard's once-a-second render.
function App() {
  const result = signal("Starting");
  async function check() {
    const read = async () => (await sampleWindows(new Set(["taskbar"]), false)).taskbar;
    const meter = Window.get("taskbar-meter")!;
    // Simulate Explorer raising the taskbar without moving or changing the shell.
    meter.set({ level: "normal" });
    const before = await read();
    if (!before?.visible) throw new Error("Windows taskbar must be visible");
    if (!before?.covered) throw new Error("Test overlay did not move behind the taskbar");
    const initialBounds = JSON.stringify(meter.state()?.bounds);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) {
        meter.set({ level: "aboveDock" });
        await new Promise(resolve => setTimeout(resolve, 40));
        meter.set({ level: "normal" });
      }
      await new Promise(resolve => setTimeout(resolve, 350));
      const after = await read();
      const state = meter.state();
      if (after?.covered !== false || !after.visible || !state?.visible) throw new Error("Readings stayed behind the taskbar");
      if (state.focused || JSON.stringify(state.bounds) !== initialBounds) throw new Error("Readings moved or took focus");
    }
    result.set("Restored");
  }
  return <>
    <Window id="main">
      <View testID="check" role="button" onPress={() => void check().catch(error => result.set(String(error)))}>
        <Text>{result()}</Text>
      </View>
    </Window>
    <Window id="taskbar-meter" title="NStats.Taskbar" kind="overlay" level="aboveDock"
      frame="none" activate={false} focusable={false} taskbar={false} transparent shadow={false}
      pointerEvents="none" minSize={null} defaultSize={{ width: 48, height: 24 }}>
      <View style={{ flex: 1 }} />
    </Window>
  </>;
}

mount(App);
