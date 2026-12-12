import { mount, signal } from "nsh";
import { Window } from "nsh/desktop";
import { UpdateDialog } from "../../src/UpdateDialog";
import { createUpdates } from "../../src/updates";
import { validSettings } from "../../src/settings";

function App() {
  const settings = signal(validSettings({ updateMode: "manual" }));
  // The native module mocks cross a JSON boundary. Keep callbacks and AbortSignal in the app.
  let attempt = 0;
  const updates = createUpdates(settings, patch => settings.update(value => ({ ...value, ...patch })), () => true,
    async (progress, options) => {
      progress?.({ received: 512, total: 2048 });
      if (++attempt === 1) {
        await new Promise<void>((_, reject) => options?.signal?.addEventListener("abort", () => reject(new Error("cancelled"))));
      }
      if (attempt === 2) throw new Error("checksum mismatch");
    });
  updates.show();
  return <Window id="main"><UpdateDialog updates={updates} /></Window>;
}

mount(App);
