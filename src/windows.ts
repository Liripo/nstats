import { WindowsMetrics } from "nstats-native";
import type { Reading, Sampler } from "./model";

export async function sampleWindows(due: ReadonlySet<Sampler>, resetProcesses: boolean): Promise<Reading> {
  const sample = await WindowsMetrics.sample([...due], resetProcesses);
  if (!sample) throw new Error("Windows metrics unavailable");
  return JSON.parse(sample) as Reading;
}
