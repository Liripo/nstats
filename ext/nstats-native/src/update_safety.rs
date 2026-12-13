use std::os::windows::fs::MetadataExt;
use std::path::Path;
use std::{env, fs, io};
use windows_sys::Win32::Storage::FileSystem::{
    FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT,
};

// A stale terminal proxy can break NSH networking. This fixed, read-only
// fallback cannot download or install an update on the caller's behalf.
pub async fn system_manifest() -> Option<String> {
    use std::time::Duration;
    use windows::Foundation::Uri;
    use windows::Web::Http::Filters::{
        HttpBaseProtocolFilter, HttpCacheReadBehavior, HttpCacheWriteBehavior,
        HttpCookieUsageBehavior,
    };
    use windows::Web::Http::HttpClient;

    const URL: &str = "https://github.com/Liripo/nstats/releases/latest/download/latest.json";
    let filter = HttpBaseProtocolFilter::new().ok()?;
    filter.SetAllowUI(false).ok()?;
    filter
        .SetCookieUsageBehavior(HttpCookieUsageBehavior::NoCookies)
        .ok()?;
    let cache = filter.CacheControl().ok()?;
    cache.SetReadBehavior(HttpCacheReadBehavior::NoCache).ok()?;
    cache
        .SetWriteBehavior(HttpCacheWriteBehavior::NoCache)
        .ok()?;
    let client = HttpClient::Create(&filter).ok()?;
    let request = client
        .GetStringAsync(&Uri::CreateUri(&URL.into()).ok()?)
        .ok()?;
    match tokio::time::timeout(Duration::from_secs(10), request.clone()).await {
        Ok(Ok(body)) if body.len() <= 65536 => Some(body.to_string_lossy()),
        Err(_) => {
            let _ = request.Cancel();
            None
        }
        _ => None,
    }
}

// NSH swaps everything beside the executable. Reject unrelated files and
// never descend into junctions.
pub fn can_replace() -> io::Result<bool> {
    let exe = env::current_exe()?;
    let Some(root) = exe.parent() else {
        return Ok(false);
    };
    Ok(root.parent().is_some()
        && exe
            .file_name()
            .is_some_and(|s| s.eq_ignore_ascii_case("NStats.exe"))
        && fs::symlink_metadata(root)?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
        && check_folder(root, Path::new(""))?
        && root.join("nsh/app.json").is_file())
}

fn check_folder(root: &Path, folder: &Path) -> io::Result<bool> {
    for entry in fs::read_dir(root.join(folder))? {
        let entry = entry?;
        let path = folder.join(entry.file_name());
        let attrs = entry.metadata()?.file_attributes();
        if !path.to_str().is_some_and(|name| allowed(name, attrs)) {
            return Ok(false);
        }
        if attrs & FILE_ATTRIBUTE_DIRECTORY != 0 && !check_folder(root, &path)? {
            return Ok(false);
        }
    }
    Ok(true)
}

fn allowed(name: &str, attrs: u32) -> bool {
    if attrs & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return false;
    }
    if attrs & FILE_ATTRIBUTE_DIRECTORY != 0 {
        return matches!(
            name,
            "nsh" | r"nsh\assets" | r"nsh\assets\assets" | "licenses" | r"licenses\shadcn-nsh"
        );
    }
    if let Some((number, ext)) = name.strip_prefix("unins").and_then(|s| s.split_once('.')) {
        return number.len() == 3
            && number.bytes().all(|c| c.is_ascii_digit())
            && matches!(ext, "exe" | "dat" | "msg");
    }
    // The running executable and DLL can stay locked until the next launch.
    if let Some((pid, file)) = name
        .strip_prefix(".nsh-updater-old-")
        .and_then(|s| s.split_once('-'))
    {
        return !pid.is_empty()
            && pid.bytes().all(|c| c.is_ascii_digit())
            && matches!(file, "NStats.exe" | "dxcompiler.dll");
    }
    matches!(
        name,
        "NStats.exe"
            | "dxcompiler.dll"
            | "dxcompiler.LICENSE-LLVM.txt"
            | "dxcompiler.LICENSE-MIT.txt"
            | "dxcompiler.LICENSE-MS.txt"
            | r"nsh\app.json"
            | r"nsh\bundle.nshc"
            | r"nsh\capabilities.json"
            | r"nsh\icon.ico"
            | r"nsh\assets\nsh-updater.json"
            | r"nsh\assets\assets\logo.svg"
            | r"nsh\assets\assets\tray.png"
            | r"nsh\assets\assets\tray@2x.png"
            | r"licenses\shadcn-nsh\Apache-2.0.txt"
            | r"licenses\shadcn-nsh\LICENSE"
            | r"licenses\shadcn-nsh\NOTICE"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permits_packaged_files_and_known_installer_leftovers() {
        for name in [
            "NStats.exe",
            r"nsh\assets\nsh-updater.json",
            "unins000.exe",
            "unins003.dat",
            "unins101.msg",
            ".nsh-updater-old-1234-NStats.exe",
        ] {
            assert!(allowed(name, 0), "{name}");
        }
        assert!(allowed(r"nsh\assets", FILE_ATTRIBUTE_DIRECTORY));
    }

    #[test]
    fn rejects_mixed_folders_and_links() {
        for name in [
            "notes.txt",
            "nsh",
            r"licenses\notes.txt",
            r"nsh\assets\backup",
            "uninsabc.exe",
            "unins000.bak",
            ".nsh-updater-old-1234-notes.txt",
        ] {
            assert!(!allowed(name, 0), "{name}");
        }
        assert!(!allowed("NStats.exe", FILE_ATTRIBUTE_REPARSE_POINT));
        assert!(!allowed(
            "licenses",
            FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT
        ));
        assert!(!allowed("unins000.exe", FILE_ATTRIBUTE_DIRECTORY));
    }
}
