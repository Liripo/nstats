use crate::windows::{process_times, ticks};
use serde::Serialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    net::{Ipv4Addr, Ipv6Addr},
    ptr::null_mut,
    time::Instant,
};
use windows_sys::{
    Wdk::System::SystemInformation::{
        NtQuerySystemInformation, SystemProcessInformation, SystemProcessorPerformanceInformation,
    },
    Win32::{
        Foundation::{FILETIME, STATUS_INFO_LENGTH_MISMATCH},
        NetworkManagement::{IpHelper::*, Ndis::IfOperStatusUp},
        Networking::WinSock::{AF_INET, AF_INET6, AF_UNSPEC},
        Storage::FileSystem::*,
        System::{
            Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW},
            SystemInformation::*,
            Threading::{GetActiveProcessorCount, GetSystemTimes},
            WindowsProgramming::{
                DRIVE_FIXED, SYSTEM_PROCESS_INFORMATION, SYSTEM_PROCESSOR_PERFORMANCE_INFORMATION,
            },
        },
    },
    core::w,
};

pub fn wide(s: &[u16]) -> String {
    String::from_utf16_lossy(&s[..s.iter().position(|&c| c == 0).unwrap_or(s.len())])
}

fn logical_cores() -> usize {
    (unsafe { GetActiveProcessorCount(u16::MAX) } as usize).max(1)
}

fn cpu_name() -> Option<String> {
    let mut name = [0u16; 256];
    let mut size = size_of_val(&name) as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_LOCAL_MACHINE,
            w!("HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0"),
            w!("ProcessorNameString"),
            RRF_RT_REG_SZ,
            null_mut(),
            name.as_mut_ptr().cast(),
            &mut size,
        )
    };
    (status == 0).then(|| wide(&name).trim().to_owned())
}

fn core_classes(count: usize) -> Option<Vec<u8>> {
    if !(2..=64).contains(&count) {
        return None;
    }
    let mut length = 0;
    unsafe {
        GetSystemCpuSetInformation(null_mut(), 0, &mut length, null_mut(), 0);
    }
    if !(1..=1_048_576).contains(&length) {
        return None;
    }
    let mut buf = vec![0u64; (length as usize).div_ceil(8)];
    let data = buf.as_mut_ptr().cast::<SYSTEM_CPU_SET_INFORMATION>();
    if unsafe { GetSystemCpuSetInformation(data, length, &mut length, null_mut(), 0) } == 0 {
        return None;
    }
    let mut classes = vec![None; count];
    let mut offset = 0;
    while offset + size_of::<SYSTEM_CPU_SET_INFORMATION>() <= length as usize {
        // CPU set records are variable length. Read only complete known headers.
        let info = unsafe { data.byte_add(offset).read_unaligned() };
        if (info.Size as usize) < size_of_val(&info)
            || offset + info.Size as usize > length as usize
        {
            return None;
        }
        if info.Type == CpuSetInformation {
            let cpu = unsafe { info.Anonymous.CpuSet };
            let slot = classes.get_mut(cpu.LogicalProcessorIndex as usize)?;
            if cpu.Group != 0 || slot.replace(cpu.EfficiencyClass).is_some() {
                return None;
            }
        }
        offset += info.Size as usize;
    }
    let classes = classes.into_iter().collect::<Option<Vec<_>>>()?;
    let mut levels = classes.clone();
    levels.sort_unstable();
    levels.dedup();
    (levels.len() == 2).then_some(classes)
}

#[derive(Clone, Copy)]
struct Times {
    idle: u64,
    kernel: u64,
    user: u64,
}
impl Times {
    fn system() -> Option<Self> {
        let [mut idle, mut kernel, mut user] = [FILETIME::default(); 3];
        (unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) } != 0).then(|| Self {
            idle: ticks(idle),
            kernel: ticks(kernel),
            user: ticks(user),
        })
    }

    fn usage(self, before: Self) -> Option<[f64; 3]> {
        let kernel = self.kernel.checked_sub(before.kernel)?;
        let user = self.user.checked_sub(before.user)?;
        // Kernel time includes idle time.
        let idle = self.idle.checked_sub(before.idle)?.min(kernel);
        let total = kernel + user;
        (total != 0)
            .then(|| [kernel - idle, user, idle].map(|value| value as f64 * 100.0 / total as f64))
    }
}

fn core_times(count: usize) -> Option<Vec<Times>> {
    if count > 4096 {
        return None;
    }
    let mut times = vec![SYSTEM_PROCESSOR_PERFORMANCE_INFORMATION::default(); count];
    let size = size_of_val(times.as_slice()) as u32;
    let mut len = 0;
    let status = unsafe {
        NtQuerySystemInformation(
            SystemProcessorPerformanceInformation,
            times.as_mut_ptr().cast(),
            size,
            &mut len,
        )
    };
    if status != 0 || len != size {
        return None;
    }
    Some(
        times
            .iter()
            .map(|v| Times {
                idle: v.IdleTime as u64,
                kernel: v.KernelTime as u64,
                user: v.UserTime as u64,
            })
            .collect(),
    )
}

#[derive(Default)]
pub struct Cpu {
    info: Option<Value>,
    system: Option<Times>,
    cores: Option<Vec<Times>>,
}
impl Cpu {
    pub fn read(&mut self, result: &mut Value) {
        let count = logical_cores();
        let mut info = self
            .info
            .get_or_insert_with(|| {
                let mut fields = json!({"logicalCores": count});
                if let Some(name) = cpu_name() {
                    fields["model"] = json!(name);
                }
                if let Some(classes) = core_classes(count) {
                    fields["coreClasses"] = json!(classes);
                }
                fields
            })
            .clone();
        info["uptimeSeconds"] = json!(unsafe { GetTickCount64() } / 1000);
        let system = Times::system();
        if let Some([kernel, user, idle]) = system.zip(self.system).and_then(|(a, b)| a.usage(b)) {
            info["system"] = json!(kernel);
            info["user"] = json!(user);
            info["idle"] = json!(idle);
            result["cpu"] = json!(kernel + user);
        }
        self.system = system;
        let current = core_times(count);
        if let (Some(now), Some(prev)) = (&current, &self.cores) {
            let values: Option<Vec<_>> = now
                .iter()
                .zip(prev)
                .map(|(a, b)| a.usage(*b).map(|v| v[0] + v[1]))
                .collect();
            if let Some(values) = values.filter(|v| v.len() == count) {
                info["cores"] = json!(values);
            }
        }
        self.cores = current;
        result["cpuDetail"] = info;
    }
}

pub fn memory() -> Option<Value> {
    let mut m = MEMORYSTATUSEX {
        dwLength: size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    (unsafe { GlobalMemoryStatusEx(&mut m) } != 0 && m.ullTotalPhys > 0)
        .then(|| json!({"total": m.ullTotalPhys, "used": m.ullTotalPhys - m.ullAvailPhys}))
}

pub fn volumes() -> Value {
    let drives = unsafe { GetLogicalDrives() };
    let mut rows = Vec::new();
    for i in 0..26 {
        if drives & (1 << i) == 0 {
            continue;
        }
        let path = [(b'A' + i) as u16, b':' as u16, b'\\' as u16, 0];
        let mount = wide(&path);
        let (mut total, mut free) = (0, 0);
        let mut label = [0u16; 261];
        unsafe {
            if GetDriveTypeW(path.as_ptr()) != DRIVE_FIXED
                || GetDiskFreeSpaceExW(path.as_ptr(), null_mut(), &mut total, &mut free) == 0
                || total == 0
            {
                continue;
            }
            GetVolumeInformationW(
                path.as_ptr(),
                label.as_mut_ptr(),
                label.len() as u32,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
                0,
            );
        }
        let name = if label[0] == 0 {
            mount.clone()
        } else {
            wide(&label)
        };
        rows.push(json!({"name": name, "mount": mount, "total": total, "used": total.saturating_sub(free)}));
    }
    Value::Array(rows)
}

pub fn network() -> Option<Value> {
    let mut route = 0;
    let mut table = null_mut();
    // GetBestInterface only looks up the local route. No packets are sent.
    unsafe {
        GetBestInterface(0x01010101, &mut route);
        if GetUnicastIpAddressTable(AF_UNSPEC, &mut table) != 0 {
            return None;
        }
    }
    // The OS owns a contiguous table with NumEntries records until FreeMibTable.
    let addresses = unsafe {
        std::slice::from_raw_parts((*table).Table.as_ptr(), (*table).NumEntries as usize)
    };
    let mut best = None;
    let mut score = 0;
    for addr in addresses {
        let family = unsafe { addr.Address.si_family };
        let priority = 1 + 2 * u8::from(route == addr.InterfaceIndex) + u8::from(family == AF_INET);
        if priority <= score || addr.ValidLifetime == 0 {
            continue;
        }
        let mut row = MIB_IF_ROW2 {
            InterfaceLuid: addr.InterfaceLuid,
            ..Default::default()
        };
        if unsafe { GetIfEntry2(&mut row) } != 0
            || row.OperStatus != IfOperStatusUp
            || row.Type == IF_TYPE_SOFTWARE_LOOPBACK
        {
            continue;
        }
        let ip = match family {
            AF_INET => {
                Ipv4Addr::from(unsafe { addr.Address.Ipv4.sin_addr.S_un.S_addr }.to_ne_bytes())
                    .to_string()
            }
            AF_INET6 => Ipv6Addr::from(unsafe { addr.Address.Ipv6.sin6_addr.u.Byte }).to_string(),
            _ => continue,
        };
        score = priority;
        best = Some(
            json!({"name": wide(&row.Alias), "source": unsafe { row.InterfaceLuid.Value }.to_string(),
            "address": ip, "received": row.InOctets, "sent": row.OutOctets}),
        );
        if score == 4 {
            break;
        }
    }
    unsafe {
        FreeMibTable(table.cast());
    }
    best
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessReading {
    pid: u32,
    parent_pid: u32,
    name: String,
    memory: usize,
    threads: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    start_ticks: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cpu_seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cpu: Option<f64>,
}

#[derive(Default)]
pub struct Processes {
    buffer: Vec<u64>,
    stamp: Option<Instant>,
    previous: HashMap<u32, (u64, u64)>,
}

impl Processes {
    fn snapshot(&mut self) -> Option<usize> {
        let mut length = 0;
        loop {
            let capacity = size_of_val(self.buffer.as_slice());
            let status = unsafe {
                NtQuerySystemInformation(
                    SystemProcessInformation,
                    self.buffer.as_mut_ptr().cast(),
                    capacity as u32,
                    &mut length,
                )
            };
            if status == 0 && length as usize <= capacity {
                return Some(length as usize);
            }
            if status != STATUS_INFO_LENGTH_MISMATCH
                || length as usize <= capacity
                || length > 64 * 1024 * 1024
            {
                return None;
            }
            self.buffer.resize((length as usize + 65536).div_ceil(8), 0);
        }
    }

    pub fn read(&mut self) -> Option<Vec<ProcessReading>> {
        let length = self.snapshot()?;
        let base = self.buffer.as_ptr().cast::<u8>();
        let now = Instant::now();
        let elapsed = self.stamp.map_or(0., |t| {
            now.duration_since(t).as_secs_f64() * logical_cores() as f64 * 10_000_000.
        });
        let mut offset = 0;
        let mut rows = Vec::with_capacity(self.previous.len());
        let mut next = HashMap::with_capacity(self.previous.len());
        loop {
            // Check the size of each variable-length record and its UTF-16 range before reading.
            if offset + size_of::<SYSTEM_PROCESS_INFORMATION>() > length {
                return None;
            }
            let p = unsafe {
                base.add(offset)
                    .cast::<SYSTEM_PROCESS_INFORMATION>()
                    .read_unaligned()
            };
            let pid = p.UniqueProcessId as usize as u32;
            let len = p.ImageName.Length as usize;
            let start = (p.ImageName.Buffer as usize).wrapping_sub(base as usize);
            if pid != 0
                && len > 0
                && len <= length
                && start <= length - len
                && start.is_multiple_of(2)
            {
                let chars =
                    unsafe { std::slice::from_raw_parts(base.add(start).cast::<u16>(), len / 2) };
                let mut name = String::from_utf16_lossy(chars);
                if let Some((stem, extension)) = name.rsplit_once('.')
                    && extension.eq_ignore_ascii_case("exe")
                {
                    name.truncate(stem.len());
                }
                let mut row = ProcessReading {
                    pid,
                    // windows-sys names InheritedFromUniqueProcessId (after UniqueProcessId) Reserved2.
                    parent_pid: p.Reserved2 as usize as u32,
                    name,
                    memory: p.WorkingSetSize,
                    threads: p.NumberOfThreads,
                    start_ticks: None,
                    cpu_seconds: None,
                    cpu: None,
                };
                if let Some((identity, ticks)) = process_times(pid) {
                    row.start_ticks = Some(identity.to_string());
                    row.cpu_seconds = Some(ticks as f64 / 10_000_000.);
                    if let Some(&(old, previous)) = self.previous.get(&pid)
                        && old == identity
                        && ticks >= previous
                        && elapsed > 0.
                    {
                        row.cpu = Some((100. * (ticks - previous) as f64 / elapsed).min(100.));
                    }
                    next.insert(pid, (identity, ticks));
                }
                rows.push(row);
            }
            if p.NextEntryOffset == 0 {
                break;
            }
            offset += p.NextEntryOffset as usize;
        }
        self.previous = next;
        self.stamp = Some(now);
        Some(rows)
    }
}
