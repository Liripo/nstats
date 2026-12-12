import { mount, signal, Text, View } from "nsh";
import { Window } from "nsh/desktop";
import { TaskbarWidget } from "../../src/TaskbarWidget";
import { monitorMenu } from "../../src/desktop-menu";
import type { Reading } from "../../src/model";
import { validSettings } from "../../src/settings";

const bar = { visible: true, x: 0, y: 720, width: 1200, height: 48, dpi: 96, trayX: 950, light: true };

function App() {
  const reading = signal<Reading>({
    taskbar: bar, network: { sent: 0, received: 0, upload: 48.82 * 1024, download: 3.29 * 1024 },
    cpu: 8, memory: { used: 52, total: 100 }, gpu: { name: "GPU", usage: 8.7 },
  });
  const enabled = signal(true);
  const options = signal(validSettings(null));
  const menu = monitorMenu({ platform: "windows", openDashboard: () => {}, openSettings: () => {} });
  const samples: Record<string, Reading> = {
    wide: { taskbar: bar, network: { sent: 0, received: 0, upload: 2 * 1024, download: 1023.99 * 1024 ** 2 },
      cpu: 100, memory: { used: 1, total: 1 }, gpu: { name: "GPU", usage: 100 } },
    missing: { cpu: 20 }, missingAgain: { cpu: 30 }, hidden: { taskbar: { ...bar, visible: false } },
    recovered: { taskbar: { ...bar, trayX: 900 }, cpu: 40 },
  };
  return <>
    <Window id="main">
      {Object.entries(samples).map(([key, sample]) => (
        <View testID={key} role="button" onPress={() => reading.set(sample)}><Text>{key}</Text></View>
      ))}
      <View testID="disable" role="button" onPress={() => enabled.set(false)}><Text>Disable</Text></View>
      <View testID="gpu" role="button" onPress={() => options.update(s => ({ ...s, taskbarGpu: !s.taskbarGpu }))}><Text>GPU</Text></View>
    </Window>
    <TaskbarWidget settings={options} enabled={enabled} reading={reading} onPress={() => {}} menu={menu} />
  </>;
}

mount(App);
