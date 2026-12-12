mod counters;
mod system;
mod taskbar;
#[cfg(test)]
mod tests;

use serde::Serialize;
use serde_json::{Value, json};
use std::{
    sync::{Mutex, mpsc},
    time::Duration,
};
use tokio::sync::oneshot;

struct Request {
    keys: Vec<String>,
    reset_processes: bool,
    reply: oneshot::Sender<String>,
}

// One thread owns all counter handles and baselines. No UI work waits on an OS counter.
fn submit(request: Request) -> Option<()> {
    static WORKER: Mutex<Option<mpsc::SyncSender<Request>>> = Mutex::new(None);
    let mut worker = WORKER.lock().ok()?;
    let request = if let Some(tx) = worker.as_ref() {
        match tx.try_send(request) {
            Ok(()) => return Some(()),
            Err(mpsc::TrySendError::Full(_)) => return None,
            Err(mpsc::TrySendError::Disconnected(request)) => request,
        }
    } else {
        request
    };
    let (tx, rx) = mpsc::sync_channel(1);
    tx.send(request).ok()?;
    std::thread::Builder::new()
        .name("nstats-sampler".into())
        .spawn(move || run(rx))
        .ok()?;
    *worker = Some(tx);
    Some(())
}

pub async fn sample(keys: Vec<String>, reset_processes: bool) -> Option<String> {
    let (reply, result) = oneshot::channel();
    submit(Request {
        keys,
        reset_processes,
        reply,
    })?;
    tokio::time::timeout(Duration::from_secs(12), result)
        .await
        .ok()?
        .ok()
}

fn run(rx: mpsc::Receiver<Request>) {
    let mut state = Sampler::default();
    let mut watch = taskbar::Watch::default();
    for request in rx {
        if request.reply.is_closed() {
            continue;
        }
        let result = state.read(&request.keys, request.reset_processes, &mut watch);
        if let Ok(encoded) = serde_json::to_string(&result) {
            let _ = request.reply.send(encoded);
        }
        // PDH provider initialization can be slow. Send the first snapshot before priming rates.
        if state.counters.is_none()
            && request
                .keys
                .iter()
                .any(|k| matches!(k.as_str(), "cpu" | "gpu" | "diskIO"))
        {
            state.counters = Some(counters::Counters::new());
        }
    }
}

#[derive(Default)]
struct Sampler {
    cpu: system::Cpu,
    processes: Option<system::Processes>,
    counters: Option<counters::Counters>,
}

// Serialize process rows directly, without a JSON object and owned keys per process.
#[derive(Serialize)]
struct Snapshot {
    #[serde(flatten)]
    metrics: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    processes: Option<Vec<system::ProcessReading>>,
}

impl Sampler {
    fn read(&mut self, keys: &[String], reset: bool, watch: &mut taskbar::Watch) -> Snapshot {
        let mut result = json!({});
        let mut processes = None;
        // Drop the snapshot buffer and CPU baselines on a demand change, never
        // just because a slower process interval skipped this tick.
        if reset {
            self.processes = None;
        }
        for key in keys {
            let value = match key.as_str() {
                "cpu" => {
                    self.cpu.read(&mut result);
                    if let Some(mhz) = self.counters.as_ref().and_then(|c| c.frequency()) {
                        result["cpuDetail"]["frequencyMHz"] = json!(mhz);
                    }
                    continue;
                }
                "memory" => system::memory(),
                "disks" => Some(system::volumes()),
                "network" => system::network(),
                "processes" => {
                    processes = self.processes.get_or_insert_default().read();
                    continue;
                }
                "taskbar" => watch.read(),
                "diskIO" => self.counters.as_ref().and_then(|c| c.disk()),
                "gpu" => counters::gpu(self.counters.as_ref()),
                _ => None,
            };
            if let Some(value) = value {
                result[key] = value;
            }
        }
        Snapshot {
            metrics: result,
            processes,
        }
    }
}
