import type { ProcessReading } from "./model";

export interface ProcessEntry {
  item: ProcessReading;
  rank: number;
  parent?: ProcessReading;
  count: number;
  depth: number;
  expanded: boolean;
}

export function processKey(item: ProcessReading) {
  return item.pid + "/" + (item.startTicks ?? item.name);
}

// Keep every displayed PID in the ranking exactly once. Only move children of open rows.
export function processRows(ranked: ProcessReading[], expanded: ReadonlySet<string>, matches?: ReadonlySet<ProcessReading>) {
  const rows = ranked.map((item, i): ProcessEntry => ({
    item, rank: i + 1, count: 0, depth: 0, expanded: false,
  }));
  const byPid = new Map<number, ProcessEntry>();
  for (const row of rows) byPid.set(row.item.pid, row);
  const groups = new Map<ProcessReading, ProcessEntry[]>();
  for (const row of rows) {
    const { parentPid, startTicks } = row.item;
    if (!parentPid) continue;
    const parent = byPid.get(parentPid);
    if (!parent || parent === row) continue;
    // Windows keeps the original parent PID after exit. Its new owner may be younger.
    const start = parent.item.startTicks;
    if (start && startTicks && (start.length > startTicks.length ||
      (start.length === startTicks.length && start > startTicks))) continue;
    row.parent = parent.item;
    parent.count++;
    if (parent.count === 1 && expanded.size && expanded.has(processKey(parent.item))) {
      parent.expanded = true;
      groups.set(parent.item, []);
    }
    groups.get(parent.item)?.push(row);
  }
  const visible = matches && new Set(matches);
  if (visible && groups.size) {
    // An expanded result can show children that do not match the search.
    const pending = [...visible];
    while (pending.length) {
      for (const child of groups.get(pending.pop()!) ?? []) {
        if (visible.has(child.item)) continue;
        visible.add(child.item);
        pending.push(child.item);
      }
    }
  }
  const displayed = visible ? rows.filter(row => visible.has(row.item)) : rows;
  if (!groups.size) return displayed;

  const stack = displayed.filter(row => !row.parent || !groups.has(row.parent) || (visible && !visible.has(row.parent))).reverse();
  const result: ProcessEntry[] = [];
  while (stack.length) {
    const row = stack.pop()!;
    result.push(row);
    const children = groups.get(row.item);
    if (!children) continue;
    for (let i = children.length - 1; i >= 0; i--) {
      children[i].depth = row.depth + 1;
      stack.push(children[i]);
    }
  }
  // A stale parent chain can form a cycle. Keep its rows accessible.
  if (result.length !== displayed.length) {
    const placed = new Set(result);
    for (const row of displayed) if (!placed.has(row)) result.push(row);
  }
  return result;
}
