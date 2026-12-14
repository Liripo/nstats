use nsh_core::prelude::*;

mod login;
#[cfg(windows)]
mod metrics;
#[cfg(windows)]
mod update_safety;
#[cfg(windows)]
mod windows;

#[native_module("nstats-native")]
fn native(registry: &mut Registry) {
    #[cfg(target_os = "macos")]
    login::observe_launch();
    registry.module::<login::Startup>();
    registry.module::<ProcessInfo>();
    registry.module::<UpdateSafety>();
    registry.module::<WindowsMetrics>();
}

/// Checks whether the installed app can be replaced without disturbing user files.
#[module]
pub struct UpdateSafety;

#[module]
impl UpdateSafety {
    /// Read only the public version manifest with the Windows system proxy.
    pub async fn system_manifest() -> Option<String> {
        #[cfg(windows)]
        {
            update_safety::system_manifest().await
        }
        #[cfg(not(windows))]
        {
            None
        }
    }

    /// Only let NSH replace a Windows folder dedicated to NStats.
    pub fn can_replace() -> bool {
        #[cfg(windows)]
        {
            update_safety::can_replace().unwrap_or(false)
        }
        #[cfg(not(windows))]
        {
            true
        }
    }
}

/// Asynchronous Windows system readings with independent counter baselines.
#[module]
pub struct WindowsMetrics;

#[module]
impl WindowsMetrics {
    /// Collect only the requested counters on the Windows sampling thread.
    pub async fn sample(keys: Vec<String>, reset_processes: bool) -> Option<String> {
        #[cfg(windows)]
        {
            metrics::sample(keys, reset_processes).await
        }
        #[cfg(not(windows))]
        {
            let _ = (keys, reset_processes);
            None
        }
    }
}

/// On-demand details for a single process in the current sample.
#[module]
pub struct ProcessInfo;

#[module]
impl ProcessInfo {
    /// Read the command only for the Windows process that supplied the sample.
    pub async fn command(pid: u32, start_ticks: String) -> Option<String> {
        #[cfg(windows)]
        {
            use std::time::Duration;
            let ticks = start_ticks.parse::<u64>().ok()?;
            let query = tokio::task::spawn_blocking(move || windows::command(pid, ticks));
            tokio::time::timeout(Duration::from_secs(2), query)
                .await
                .ok()?
                .ok()?
        }
        #[cfg(not(windows))]
        {
            let _ = (pid, start_ticks);
            None
        }
    }
}
