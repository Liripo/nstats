use serde::Deserialize;
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use windows_sys::Win32::Foundation::{FILETIME, WAIT_TIMEOUT};
use windows_sys::Win32::System::Threading::{
    GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE,
    WaitForSingleObject,
};
use wmi::WMIConnection;

// Windows FILETIME counts 100 ns intervals since 1601, .NET ticks since year 1.
const EPOCH_TICKS: u64 = 504_911_232_000_000_000;

#[derive(Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Process {
    command_line: Option<String>,
}

fn open_process(pid: u32, access: u32) -> Option<OwnedHandle> {
    // SAFETY: OpenProcess returns a new owned handle on success, null on error.
    let raw = unsafe { OpenProcess(access, 0, pid) };
    (!raw.is_null()).then(|| unsafe { OwnedHandle::from_raw_handle(raw) })
}

pub fn ticks(time: FILETIME) -> u64 {
    (u64::from(time.dwHighDateTime) << 32) | u64::from(time.dwLowDateTime)
}

fn times(process: &OwnedHandle) -> Option<(u64, u64)> {
    let [mut created, mut exited, mut kernel, mut user] = [FILETIME::default(); 4];
    // SAFETY: the process handle stays open and all four outputs are writable.
    let ok = unsafe {
        GetProcessTimes(
            process.as_raw_handle(),
            &mut created,
            &mut exited,
            &mut kernel,
            &mut user,
        )
    };
    if ok == 0 {
        return None;
    }
    Some((
        ticks(created).checked_add(EPOCH_TICKS)?,
        ticks(kernel) + ticks(user),
    ))
}

pub fn process_times(pid: u32) -> Option<(u64, u64)> {
    times(&open_process(pid, PROCESS_QUERY_LIMITED_INFORMATION)?)
}

pub fn command(pid: u32, expected: u64) -> Option<String> {
    let process = open_process(pid, PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE)?;
    if times(&process)?.0 != expected {
        return None;
    }
    let rows: Vec<Process> = WMIConnection::new()
        .ok()?
        .raw_query(format!(
            "SELECT CommandLine FROM Win32_Process WHERE ProcessId = {pid}"
        ))
        .ok()?;
    // SAFETY: this is the original process handle. A signaled handle means it exited
    // during the query and the PID might already belong to a different process.
    if unsafe { WaitForSingleObject(process.as_raw_handle(), 0) } != WAIT_TIMEOUT {
        return None;
    }
    rows.into_iter()
        .next()?
        .command_line
        .filter(|s| !s.trim().is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_own_process_but_rejects_a_one_tick_mismatch() {
        let pid = std::process::id();
        let (ticks, _) = process_times(pid).unwrap();
        assert!(ticks > (1 << 53));
        assert!(command(pid, ticks).is_some());
        assert!(command(pid, ticks - 1).is_none());
    }

    #[test]
    fn unavailable_process_does_not_return_a_command() {
        assert!(command(0, 0).is_none());
    }
}
