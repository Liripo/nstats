import { expect, test } from "nsh/test";
import { mergeReadings, NetworkRate, processDemand, recordSample, Schedule, secondsFor, validTiming } from "../src/sampling";
import type { HistoryPoint, Sampler } from "../src/model";

test("defaults and legacy settings keep slow readers independent", () => {
  const timing = validTiming(null);
  expect(timing.interval).toBe(1);
  expect(secondsFor(timing, "network")).toBe(1);
  expect(secondsFor(timing, "disks")).toBe(10);
  expect(secondsFor(timing, "diskIO")).toBe(1);
  expect(validTiming(JSON.parse('{"intervals":{"bluetooth":30,"battery":5,"sensors":5,"gpu":10}}')).intervals)
    .toEqual({ gpu: 10 });
  expect(validTiming({ interval: 2 }).interval).toBe(1);
  expect(validTiming({ interval: 5 }).interval).toBe(5);
  expect(validTiming({ interval: 2, intervals: {} }).interval).toBe(2);
  expect(validTiming(JSON.parse('{"interval":99,"intervals":{"gpu":15,"network":0,"other":10}}')))
    .toEqual({ interval: 1, intervals: { gpu: 15 } });
});

test("disk I/O follows the default interval while capacity updates every ten seconds on both platforms", () => {
  for (const windows of [false, true]) {
    const plan = new Schedule(["disks", "diskIO"], windows);
    const settings = { ...validTiming(null), taskbarWidget: true, paused: false };
    plan.configure(settings, false);
    expect([...plan.take(100)]).toEqual(["disks", "diskIO"]);
    for (let second = 1; second < 10; second++) {
      expect([...plan.take(100 + second * 1000)]).toEqual(["diskIO"]);
    }
    expect([...plan.take(10_100)]).toEqual(["disks", "diskIO"]);

    plan.configure({ ...settings, interval: 5, intervals: { disks: 60 } }, false);
    expect([...plan.take(11_100)]).toEqual(["disks", "diskIO"]);
    expect(plan.delay(11_100)).toBe(5000);
    expect([...plan.take(16_100)]).toEqual(["diskIO"]);
    plan.configure({ ...settings, intervals: { disks: 60, diskIO: 60 } }, false);
    expect([...plan.take(17_100)]).toEqual(["diskIO"]);
    expect(plan.delay(17_100)).toBe(54_000);
  }
});

test("the schedule coalesces readers without polling hidden rankings or disabled overlays", () => {
  const plan = new Schedule(["cpu", "memory", "disks", "taskbar", "processes"]);
  const settings = { ...validTiming({ intervals: { memory: 5 } }), taskbarWidget: true, paused: false };
  plan.configure(settings, false);
  expect([...plan.take(100)]).toEqual(["cpu", "memory", "disks", "taskbar"]);
  expect(plan.delay(250)).toBe(850);
  expect([...plan.take(1100)]).toEqual(["cpu", "taskbar"]);
  plan.configure(settings, true);
  expect([...plan.take(1250)]).toEqual(["processes"]);
  plan.configure({ ...settings, taskbarWidget: false }, false);
  expect([...plan.take(5100)]).toEqual(["cpu", "memory"]);
  expect([...plan.take(10100)]).toEqual(["cpu", "memory", "disks"]);
  plan.configure({ ...settings, paused: true }, true);
  expect(plan.delay(10200)).toBe(Infinity);
  expect(plan.take(20000).size).toBe(0);
  plan.configure(settings, true);
  expect(plan.take(20100).size).toBe(5);
});

test("only the overview, process list, CPU and memory ask for rankings", () => {
  for (const page of ["overview", "processes", "cpu", "memory"]) expect(processDemand(page)).toBe(true);
  for (const page of ["gpu", "disk", "network", "settings", "combined"]) expect(processDemand(page)).toBe(false);
});

test("Windows takes an early delta once, preserving cadence and cancelling hidden or paused work", () => {
  const settings = { ...validTiming({ intervals: { network: 60 } }), taskbarWidget: true, paused: false };
  const plan = new Schedule(["cpu", "network", "memory", "disks", "taskbar", "processes"], true);
  plan.configure(settings, true);
  expect(plan.take(100).size).toBe(6);
  expect(plan.delay(100)).toBe(400);
  plan.configure(settings, false);
  expect([...plan.take(500)]).toEqual(["cpu", "network"]);
  expect(plan.delay(500)).toBe(600);
  expect([...plan.take(1100)]).toEqual(["cpu", "memory", "taskbar"]);
  plan.configure(settings, true);
  expect([...plan.take(1300)]).toEqual(["processes"]);
  expect([...plan.take(1700)]).toEqual(["processes"]);
  expect([...plan.take(2100)]).toEqual(["cpu", "memory", "taskbar"]);
  plan.configure({ ...settings, paused: true }, true);
  plan.configure(settings, true);
  expect(plan.take(2200).size).toBe(6);
  plan.configure({ ...settings, paused: true }, true);
  expect(plan.delay(2300)).toBe(Infinity);
  expect(plan.take(2600).size).toBe(0);
});

test("the history stays ordered across clock corrections without changing existing samples", () => {
  const points = [{ at: 1 }, { at: 5 }, { at: 10 }, { at: 15 }];
  expect(recordSample(points, { cpu: 3 }, new Set(["cpu"]), 8)).toEqual([{ at: 1 }, { at: 5 }, { at: 8, cpu: 3 }]);
  expect(points.length).toBe(4);
});

test("staggered updates keep other readings and never insert missing samples into their charts", () => {
  const gpu = { name: "GPU", usage: 0 };
  const due = new Set<Sampler>(["gpu"]);
  expect(mergeReadings({ cpu: 8 }, { gpu }, due)).toEqual({ cpu: 8, gpu });
  expect(mergeReadings({ cpu: 8, gpu }, {}, due)).toEqual({ cpu: 8 });
  const points: HistoryPoint[] = recordSample([], { gpu }, due, 1000);
  const next = recordSample(points, { cpu: 20 }, new Set(["cpu"]), 2000);
  expect(next).toEqual([{ at: 1000, gpu: 0 }, { at: 2000, cpu: 20 }]);
  expect("gpu" in next[1]).toBe(false);
  expect(recordSample(next, {}, new Set(["taskbar"]), 2500)).toBe(next);
  const missing = recordSample(next, {}, due, 3000);
  expect("gpu" in missing[2]).toBe(true);
  expect(recordSample(missing, { gpu }, due, 303000)).toEqual([{ at: 303000, gpu: 0 }]);
});

test("network rates follow actual elapsed time and reset on interface or counter changes", () => {
  const rate = new NetworkRate();
  const one = { name: "LAN", received: 10, sent: 1 };
  const two = { ...one, received: 12210, sent: 611 };
  expect(rate.read(one, 1000, 60)).toEqual(one);
  expect(rate.read(two, 62000, 60)).toEqual({ ...two, download: 200, upload: 10 });
  expect(rate.read(one, 63000, 1)).toEqual(one);
  expect(rate.read({ ...two, name: "WiFi" }, 64000, 1)?.download).toBe(undefined);
  rate.reset();
  expect(rate.read(two, 65000, 1)?.upload).toBe(undefined);
});
