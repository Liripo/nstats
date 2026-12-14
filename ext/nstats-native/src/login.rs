use nsh_core::prelude::*;

#[cfg(any(windows, test))]
const LOGIN_ARG: &str = "--login";

#[cfg(target_os = "macos")]
unsafe extern "C" {
    fn nstats_observe_launch();
    fn nstats_login_launch() -> bool;
}

#[cfg(target_os = "macos")]
pub fn observe_launch() {
    // The runner calls this on the main thread before starting AppKit.
    unsafe { nstats_observe_launch() };
}

/// Distinguish a system login from an ordinary launch.
#[module]
pub struct Startup;

#[module]
impl Startup {
    /// True only for a login launch, independent of whether auto-start is enabled.
    pub fn was_login_launch() -> bool {
        #[cfg(windows)]
        {
            std::env::args_os().skip(1).any(|arg| arg == LOGIN_ARG)
        }
        #[cfg(target_os = "macos")]
        {
            // The notification callback stores the result in an atomic flag.
            unsafe { nstats_login_launch() }
        }
        #[cfg(not(any(windows, target_os = "macos")))]
        {
            false
        }
    }

    /// NSH manages registration and user approval. Only tag its own command.
    pub fn mark_login_item() -> bool {
        #[cfg(windows)]
        {
            mark_windows_item().is_ok()
        }
        #[cfg(not(windows))]
        {
            true
        }
    }
}

#[cfg(any(windows, test))]
fn marked_command(command: &str, exe: &str) -> Result<Option<Vec<u16>>, ()> {
    let original = format!("\"{exe}\"");
    let marked = format!("{original} {LOGIN_ARG}");
    if command == marked {
        return Ok(None);
    }
    // Never rewrite another installation, a custom command, or an oversized Run value.
    if command != original || marked.encode_utf16().count() > 260 {
        return Err(());
    }
    Ok(Some(marked.encode_utf16().chain([0]).collect()))
}

#[cfg(windows)]
fn mark_windows_item() -> Result<(), ()> {
    use windows_sys::{
        Win32::System::Registry::{
            HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegGetValueW, RegSetKeyValueW,
        },
        core::w,
    };

    let key = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let id = w!("com.liripo.nstats");
    let exe = nsh_core::restart::program_path().map_err(|_| ())?;
    let mut buffer = [0u16; 261];
    let mut size = size_of_val(&buffer) as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key,
            id,
            RRF_RT_REG_SZ,
            std::ptr::null_mut(),
            buffer.as_mut_ptr().cast(),
            &mut size,
        )
    };
    if status != 0 || size < 2 || !size.is_multiple_of(2) {
        return Err(());
    }
    let command = String::from_utf16(&buffer[..size as usize / 2 - 1]).map_err(|_| ())?;
    let Some(marked) = marked_command(&command, exe.to_str().ok_or(())?)? else {
        return Ok(());
    };
    let status = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            key,
            id,
            REG_SZ,
            marked.as_ptr().cast(),
            size_of_val(marked.as_slice()) as u32,
        )
    };
    (status == 0).then_some(()).ok_or(())
}

#[test]
fn only_tag_the_unmodified_nsh_login_item_once() {
    let exe = r"C:\Program Files\NStats\NStats.exe";
    let original = format!("\"{exe}\"");
    let tagged = format!("{original} --login");
    let updated = marked_command(&original, exe).unwrap().unwrap();
    assert_eq!(String::from_utf16(&updated).unwrap(), format!("{tagged}\0"));
    assert_eq!(marked_command(&tagged, exe), Ok(None));
    assert!(marked_command("", exe).is_err());
    assert!(marked_command(&original, r"D:\NStats.exe").is_err());
    assert!(marked_command(&format!("{original} --custom"), exe).is_err());
    let long = "a".repeat(251);
    assert!(marked_command(&format!("\"{long}\""), &long).is_err());
}
