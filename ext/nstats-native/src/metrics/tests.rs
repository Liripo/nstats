use super::*;
use std::time::Instant;

fn read(keys: &str, reset: bool) -> Value {
    let (reply, result) = oneshot::channel();
    submit(Request {
        keys: keys.split(',').map(String::from).collect(),
        reset_processes: reset,
        reply,
    })
    .unwrap();
    serde_json::from_str(&result.blocking_recv().unwrap()).unwrap()
}

#[test]
fn native_snapshots_keep_demand_and_cpu_baselines() {
    let first = read("memory", false);
    assert!(first["memory"]["total"].as_u64().unwrap() > 0);
    assert_eq!(first.as_object().unwrap().len(), 1);
    let ranks = read("processes,cpu", true);
    let own = |v: &Value| {
        v["processes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|row| row["pid"] == std::process::id())
            .unwrap()
            .clone()
    };
    let first_row = own(&ranks);
    let parent = first_row["parentPid"].as_u64().unwrap();
    assert!(parent > 0 && parent != std::process::id() as u64);
    assert!(first_row.get("cpu").is_none());
    assert!(first_row["startTicks"].as_str().unwrap().len() > 16);
    assert!(first_row["cpuSeconds"].is_number());
    assert!(first_row["memory"].is_u64());
    assert!(first_row["threads"].as_u64().unwrap() > 0);
    assert!(!first_row["name"].as_str().unwrap().ends_with(".exe"));
    assert!(read("memory", false).get("processes").is_none());
    std::thread::sleep(Duration::from_millis(100));
    let next = read("processes,cpu", false);
    assert_eq!(own(&next)["startTicks"], own(&ranks)["startTicks"]);
    for usage in [&next["cpu"], &own(&next)["cpu"]] {
        assert!((0.0..=100.000001).contains(&usage.as_f64().unwrap()));
    }
    assert!(own(&read("processes", true)).get("cpu").is_none());
}

#[test]
fn process_storage_follows_demand_not_individual_sample_deadlines() {
    let mut sampler = Sampler::default();
    let mut watch = taskbar::Watch::default();
    let ranks = [String::from("processes")];
    let other = [String::from("memory")];
    assert!(sampler.read(&ranks, true, &mut watch).processes.is_some());
    sampler.read(&other, false, &mut watch);
    assert!(sampler.processes.is_some());
    sampler.read(&other, true, &mut watch);
    assert!(sampler.processes.is_none());
    let reopened = serde_json::to_value(sampler.read(&ranks, true, &mut watch)).unwrap();
    assert!(
        reopened["processes"]
            .as_array()
            .unwrap()
            .iter()
            .all(|p| p.get("cpu").is_none())
    );
}

#[test]
#[ignore = "manual benchmark on an idle Windows desktop"]
fn sampling_latency() {
    let all = "cpu,memory,network,diskIO,gpu,taskbar,processes";
    let start = Instant::now();
    let first = read(&format!("{all},disks"), true);
    let rows = first["processes"].as_array().unwrap();
    println!(
        "first {:?}, {} processes, {} with times",
        start.elapsed(),
        rows.len(),
        rows.iter().filter(|p| p["startTicks"].is_string()).count()
    );
    std::thread::sleep(Duration::from_millis(500));
    let next = read(all, false);
    println!(
        "cores {}, GPU {}, disk IO {}, network {}, taskbar {}",
        next["cpuDetail"]["cores"].as_array().map_or(0, Vec::len),
        next["gpu"]["usage"].is_number(),
        next["diskIO"].is_object(),
        next["network"].is_object(),
        next["taskbar"].is_object()
    );
    for keys in [
        all,
        "cpu,memory,network,diskIO,gpu,taskbar",
        "processes",
        "network",
        "taskbar",
        "gpu",
        "cpu,memory",
        "diskIO",
        "disks",
    ] {
        read(keys, false);
        let mut times = Vec::new();
        for _ in 0..25 {
            let start = Instant::now();
            let _sample = read(keys, false);
            times.push(start.elapsed());
        }
        times.sort_unstable();
        println!("{keys} median {:?}, p95 {:?}", times[12], times[23]);
    }
}
