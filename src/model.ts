export const hardware = ["cpu", "memory", "gpu", "network", "disk"] as const;
export type Hardware = typeof hardware[number];

export interface NetworkReading {
  received: number;
  sent: number;
  name?: string;
  address?: string;
  source?: string;
  download?: number;
  upload?: number;
}

export interface ProcessReading {
  pid: number;
  parentPid?: number;
  name: string;
  cpu?: number;
  memory?: number;
  threads?: number;
  cpuSeconds?: number;
  startTicks?: string;
  sampledAt?: number;
}

export interface Reading {
  cpu?: number;
  cpuDetail?: {
    logicalCores?: number;
    model?: string;
    frequencyMHz?: number;
    uptimeSeconds?: number;
    system?: number;
    user?: number;
    idle?: number;
    cores?: number[];
    coreClasses?: number[];
  };
  memory?: {
    used: number;
    total: number;
    free?: number;
    swapUsed?: number;
    pressure?: string;
  };
  disks?: {
    name: string;
    mount: string;
    used: number;
    total: number;
    health?: string;
  }[];
  diskIO?: { read: number; write: number };
  network?: NetworkReading;
  gpu?: {
    name: string;
    usage?: number;
    memoryUsed?: number;
    memoryTotal?: number;
    dedicatedUsed?: number;
    sharedUsed?: number;
    engines?: Record<string, number>;
  };
  processes?: ProcessReading[];
  taskbar?: TaskbarBounds;
}

export interface TaskbarBounds {
  light?: boolean;
  covered?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  trayX: number;
  dpi: number;
  visible: boolean;
}

export interface HistoryPoint {
  at: number;
  cpu?: number;
  gpu?: number;
  memory?: number;
  diskRead?: number;
  diskWrite?: number;
  download?: number;
  upload?: number;
}

export type TaskbarMetric = "upload" | "download" | "cpu" | "memory" | "gpu";

export type Sampler = Exclude<keyof Reading, "cpuDetail">;
export type Metric = Exclude<Sampler, "taskbar">;
export type Interval = 1 | 2 | 5 | 10 | 15 | 30 | 60;
export type UpdateMode = "manual" | "notify" | "auto";

export interface Settings {
  interval: Interval;
  intervals: Partial<Record<Metric, Interval>>;
  trayMetric: Hardware | "combined" | "icon";
  paused: boolean;
  taskbarWidget: boolean;
  taskbarGpu: boolean;
  taskbarColors: Partial<Record<TaskbarMetric, string>>;
  taskbarPreviewBackground?: string;
  fontFamily: string;
  showMainAtLogin: boolean;
  sidebarCollapsed: boolean;
  appearance: "system" | "light" | "dark";
  language: "system" | "zh" | "en";
  updateMode: UpdateMode;
  skippedVersion?: string;
  lastUpdateCheck?: number;
}

export type Status = "loading" | "live" | "unavailable" | "paused";

export interface DashboardProps {
  reading: () => Reading | null;
  history: () => HistoryPoint[];
  settings: () => Settings;
  status: () => Status;
  updatedAt: () => number | null;
  platform: string;
  onSettingsChange: (patch: Partial<Settings>) => void;
  onProcessDemand?: (wanted: boolean) => void;
}
