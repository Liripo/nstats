use super::system::wide;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    ptr::{null, null_mut},
    sync::OnceLock,
};
use windows_sys::{
    Win32::{Graphics::Gdi::*, System::Performance::*},
    core::{PCWSTR, w},
};

// Independent queries keep each rate's baseline on its own sampling interval.
struct Query<const N: usize> {
    handle: PDH_HQUERY,
    counters: [PDH_HCOUNTER; N],
}

impl<const N: usize> Query<N> {
    fn new(paths: [PCWSTR; N]) -> Self {
        let mut query = Self {
            handle: null_mut(),
            counters: [null_mut(); N],
        };
        if unsafe { PdhOpenQueryW(null(), 0, &mut query.handle) } == 0 {
            for (path, slot) in paths.into_iter().zip(&mut query.counters) {
                let mut counter = null_mut();
                if unsafe { PdhAddEnglishCounterW(query.handle, path, 0, &mut counter) } == 0 {
                    *slot = counter;
                }
            }
            query.collect();
        }
        query
    }

    fn collect(&self) -> bool {
        !self.handle.is_null() && unsafe { PdhCollectQueryData(self.handle) } == 0
    }
}

impl<const N: usize> Drop for Query<N> {
    fn drop(&mut self) {
        if !self.handle.is_null() {
            unsafe {
                PdhCloseQuery(self.handle);
            }
        }
    }
}

fn value(v: PDH_FMT_COUNTERVALUE) -> Option<f64> {
    if v.CStatus > 1 {
        return None;
    }
    // All calls below explicitly request PDH_FMT_DOUBLE.
    let n = unsafe { v.Anonymous.doubleValue };
    (n.is_finite() && n >= 0.).then_some(n)
}

fn single(handle: PDH_HCOUNTER) -> Option<f64> {
    let mut v = PDH_FMT_COUNTERVALUE::default();
    if handle.is_null()
        || unsafe { PdhGetFormattedCounterValue(handle, PDH_FMT_DOUBLE, null_mut(), &mut v) } != 0
    {
        return None;
    }
    value(v)
}

fn array(handle: PDH_HCOUNTER, mut add: impl FnMut(&[u16], f64)) {
    if handle.is_null() {
        return;
    }
    let (mut bytes, mut count) = (0, 0);
    if unsafe {
        PdhGetFormattedCounterArrayW(handle, PDH_FMT_DOUBLE, &mut bytes, &mut count, null_mut())
    } != PDH_MORE_DATA
        || !(1..=16 * 1024 * 1024).contains(&bytes)
    {
        return;
    }
    let mut buf = vec![0u64; (bytes as usize).div_ceil(8)];
    let items = buf.as_mut_ptr().cast::<PDH_FMT_COUNTERVALUE_ITEM_W>();
    if unsafe {
        PdhGetFormattedCounterArrayW(handle, PDH_FMT_DOUBLE, &mut bytes, &mut count, items)
    } != 0
    {
        return;
    }
    let capacity = size_of_val(buf.as_slice());
    if count as usize > capacity / size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>() {
        return;
    }
    // PDH places the name strings in the same aligned buffer, following the entries.
    for item in unsafe { std::slice::from_raw_parts(items, count as usize) } {
        let Some(number) = value(item.FmtValue) else {
            continue;
        };
        let offset = (item.szName as usize).wrapping_sub(items as usize);
        if offset >= capacity || !offset.is_multiple_of(2) {
            continue;
        }
        let tail = unsafe {
            std::slice::from_raw_parts(
                items.byte_add(offset).cast::<u16>(),
                (capacity - offset) / 2,
            )
        };
        add(tail, number);
    }
}

fn add_engine(engines: &mut HashMap<Vec<u16>, f64>, instance: &[u16], value: f64) {
    // PDH repeats the same engine for many PIDs. Keep one key per engine in UTF-16.
    let name = instance.split(|&c| c == 0).next().unwrap_or_default();
    let marker = (*b"_luid_").map(u16::from);
    if let Some(index) = name.windows(marker.len()).position(|part| part == marker) {
        let engine = &name[index + marker.len()..];
        if let Some(total) = engines.get_mut(engine) {
            *total += value;
        } else {
            engines.insert(engine.to_vec(), value);
        }
    }
}

#[test]
fn engine_totals_share_pids_but_keep_adapters_and_instances_separate() {
    let mut engines = HashMap::new();
    for (instance, value) in [
        ("pid_1_luid_a_eng_0_engtype_3D\0_luid_b", 12.0),
        ("pid_2_luid_a_eng_0_engtype_3D\0", 23.0),
        ("pid_1_luid_b_eng_0_engtype_3D\0", 9.0),
        ("pid_1_luid_a_eng_1_engtype_3D\0", 7.0),
        ("_Total\0pid_1_luid_b_eng_0_engtype_3D", 100.0),
    ] {
        add_engine(
            &mut engines,
            &instance.encode_utf16().collect::<Vec<_>>(),
            value,
        );
    }
    assert_eq!(engines.len(), 3);
    for (key, value) in [
        ("a_eng_0_engtype_3D", 35.0),
        ("b_eng_0_engtype_3D", 9.0),
        ("a_eng_1_engtype_3D", 7.0),
    ] {
        assert_eq!(engines[&key.encode_utf16().collect::<Vec<_>>()], value);
    }
}

pub struct Counters {
    cpu: Query<1>,
    disk: Query<2>,
    gpu: Query<3>,
}

impl Counters {
    pub fn new() -> Self {
        Self {
            cpu: Query::new([w!("\\Processor Information(_Total)\\Processor Frequency")]),
            disk: Query::new([
                w!("\\PhysicalDisk(_Total)\\Disk Read Bytes/sec"),
                w!("\\PhysicalDisk(_Total)\\Disk Write Bytes/sec"),
            ]),
            gpu: Query::new([
                w!("\\GPU Engine(*)\\Utilization Percentage"),
                w!("\\GPU Adapter Memory(*)\\Dedicated Usage"),
                w!("\\GPU Adapter Memory(*)\\Shared Usage"),
            ]),
        }
    }
    pub fn frequency(&self) -> Option<f64> {
        if !self.cpu.collect() {
            return None;
        }
        single(self.cpu.counters[0]).filter(|v| *v > 0.)
    }
    pub fn disk(&self) -> Option<Value> {
        if !self.disk.collect() {
            return None;
        }
        let [read, write] = self.disk.counters;
        Some(json!({"read":single(read)?, "write":single(write)?}))
    }
}

fn display_names() -> String {
    let mut names = Vec::new();
    for index in 0..64 {
        let mut device = DISPLAY_DEVICEW {
            cb: size_of::<DISPLAY_DEVICEW>() as u32,
            ..Default::default()
        };
        if unsafe { EnumDisplayDevicesW(null(), index, &mut device, 0) } == 0 {
            break;
        }
        if device.StateFlags & DISPLAY_DEVICE_MIRRORING_DRIVER != 0 {
            continue;
        }
        let name = wide(&device.DeviceString);
        if !name.is_empty() && name != "Microsoft Basic Display Adapter" && !names.contains(&name) {
            names.push(name);
        }
    }
    names.join(" / ")
}

pub fn gpu(counters: Option<&Counters>) -> Option<Value> {
    static NAME: OnceLock<String> = OnceLock::new();
    let name = NAME.get_or_init(display_names);
    let mut result = json!({});
    if let Some(c) = counters.filter(|c| c.gpu.collect()) {
        let [usage, dedicated, shared] = c.gpu.counters;
        for (counter, key) in [(dedicated, "dedicatedUsed"), (shared, "sharedUsed")] {
            let mut sum = None;
            array(counter, |_, v| *sum.get_or_insert(0.) += v);
            if let Some(total) = sum {
                result[key] = json!(total);
            }
        }
        // Sum processes per physical engine, then report the busiest engine per type.
        let mut engines = HashMap::new();
        array(usage, |instance, number| {
            add_engine(&mut engines, instance, number);
        });
        if !engines.is_empty() {
            let mut types = HashMap::<String, f64>::new();
            let mut peak = 0f64;
            for (engine, total) in engines {
                let load = total.min(100.);
                peak = peak.max(load);
                if let Some((_, kind)) = wide(&engine).split_once("_engtype_") {
                    let entry = types.entry(kind.to_owned()).or_default();
                    *entry = entry.max(load);
                }
            }
            result["usage"] = json!(peak);
            result["engines"] = json!(types);
        }
    }
    if name.is_empty() && result.as_object()?.is_empty() {
        return None;
    }
    result["name"] = json!(if name.is_empty() {
        "GPU"
    } else {
        name.as_str()
    });
    Some(result)
}
