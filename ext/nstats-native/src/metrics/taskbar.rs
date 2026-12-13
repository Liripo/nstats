use super::system::wide;
use serde_json::{Value, json};
use std::{
    ptr::{null, null_mut},
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    thread::{self, JoinHandle},
};
use windows_sys::{
    Win32::{
        Foundation::{HWND, LPARAM, RECT},
        Graphics::{Dwm::*, Gdi::*},
        System::{
            Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RegGetValueW},
            SystemInformation::GetTickCount64,
            Threading::GetCurrentThreadId,
        },
        UI::{
            Accessibility::{HWINEVENTHOOK, SetWinEventHook, UnhookWinEvent},
            HiDpi::*,
            WindowsAndMessaging::*,
        },
    },
    core::{BOOL, w},
};

fn class_name(window: HWND) -> String {
    let mut name = [0u16; 64];
    unsafe {
        GetClassNameW(window, name.as_mut_ptr(), name.len() as i32);
    }
    wide(&name)
}

fn notification_area(bar: HWND) -> HWND {
    unsafe extern "system" fn find(window: HWND, param: LPARAM) -> BOOL {
        if class_name(window) == "TrayNotifyWnd" {
            // EnumChildWindows invokes this synchronously with our stack slot.
            unsafe {
                *(param as *mut HWND) = window;
            }
            return 0;
        }
        1
    }
    let mut tray = unsafe { FindWindowExW(bar, null_mut(), w!("TrayNotifyWnd"), null()) };
    if tray.is_null() {
        unsafe {
            EnumChildWindows(bar, Some(find), (&raw mut tray) as LPARAM);
        }
    }
    tray
}

fn meter() -> HWND {
    let mut window = null_mut();
    for _ in 0..16 {
        window = unsafe { FindWindowExW(null_mut(), window, null(), w!("NStats.Taskbar")) };
        if window.is_null() || owned(window) {
            return window;
        }
    }
    null_mut()
}

fn process_id(window: HWND) -> u32 {
    let mut owner = 0;
    unsafe {
        GetWindowThreadProcessId(window, &mut owner);
    }
    owner
}

fn owned(window: HWND) -> bool {
    process_id(window) == std::process::id()
}

fn above(upper: HWND, mut lower: HWND) -> bool {
    for _ in 0..128 {
        if lower.is_null() {
            break;
        }
        lower = unsafe { GetWindow(lower, GW_HWNDPREV) };
        if lower == upper {
            return true;
        }
    }
    false
}

fn monitor(bar: HWND) -> Option<(HMONITOR, RECT)> {
    let monitor = unsafe { MonitorFromWindow(bar, MONITOR_DEFAULTTONEAREST) };
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    (unsafe { GetMonitorInfoW(monitor, &mut info) } != 0).then_some((monitor, info.rcMonitor))
}

fn shell_surface(class: &str, process: u32, explorer: u32) -> bool {
    match class {
        // Windows 11 hosts grouped taskbar thumbnails in a screen-sized XAML window.
        "XamlExplorerHostIslandWindow" => process != 0 && process == explorer,
        "WorkerW"
        | "Progman"
        | "TopLevelWindowForOverflowXamlIsland"
        | "NotifyIconOverflowWindow" => true,
        _ => false,
    }
}

fn fullscreen(bar: HWND, monitor: HMONITOR, screen: RECT) -> bool {
    let window = unsafe { GetForegroundWindow() };
    if window.is_null()
        || window == bar
        || unsafe {
            window == GetShellWindow()
                || IsWindowVisible(window) == 0
                || IsIconic(window) != 0
                || MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST) != monitor
        }
    {
        return false;
    }
    let mut bounds = RECT::default();
    let mut cloaked = 0u32;
    unsafe {
        if DwmGetWindowAttribute(
            window,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            (&raw mut bounds).cast(),
            size_of::<RECT>() as u32,
        ) != 0
            && GetWindowRect(window, &mut bounds) == 0
        {
            return false;
        }
        if bounds.left > screen.left
            || bounds.top > screen.top
            || bounds.right < screen.right
            || bounds.bottom < screen.bottom
        {
            return false;
        }
        DwmGetWindowAttribute(window, DWMWA_CLOAKED as u32, (&raw mut cloaked).cast(), 4);
    }
    cloaked == 0
        && !above(bar, window)
        && !shell_surface(&class_name(window), process_id(window), process_id(bar))
}

fn light_theme() -> bool {
    let mut value = 0u32;
    let mut size = 4;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            w!("SystemUsesLightTheme"),
            RRF_RT_REG_DWORD,
            null_mut(),
            (&raw mut value).cast(),
            &mut size,
        );
    }
    value == 1
}

fn use_physical_coordinates() {
    unsafe {
        if SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2).is_null() {
            SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE);
        }
    }
}

// Explorer raises Shell_TrayWnd when its overflow flyout takes or loses focus.
// Defer the check to our own message loop so the callback cannot re-enter window management.
unsafe extern "system" fn reordered(
    _: HWINEVENTHOOK,
    _: u32,
    window: HWND,
    object: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    if object == OBJID_CLIENT && window == unsafe { GetDesktopWindow() } {
        unsafe {
            PostThreadMessageW(GetCurrentThreadId(), WM_APP, 0, 0);
        }
    }
}

fn restore_order(bar: HWND, window: HWND) {
    if window.is_null()
        || !owned(window)
        || unsafe { IsWindowVisible(window) == 0 || IsWindowVisible(bar) == 0 }
        || !above(bar, window)
    {
        return;
    }
    let Some((display, screen)) = monitor(bar) else {
        return;
    };
    if fullscreen(bar, display, screen) {
        return;
    }
    let flags = SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS;
    unsafe {
        // Move within the topmost group in one operation, without changing focus or geometry.
        let topmost = GetWindowLongW(window, GWL_EXSTYLE) as u32 & WS_EX_TOPMOST != 0;
        SetWindowPos(
            window,
            if topmost { HWND_TOP } else { HWND_TOPMOST },
            0,
            0,
            0,
            0,
            flags,
        );
    }
}

fn watch_order(bar: HWND, until: Arc<AtomicU64>) {
    use_physical_coordinates();
    let explorer = process_id(bar);
    if explorer == 0 {
        return;
    }
    // The timer covers missed events, other programs changing the order, and expiry on pause.
    let timer = unsafe { SetTimer(null_mut(), 0, 200, None) };
    if timer == 0 {
        return;
    }
    let hook = unsafe {
        SetWinEventHook(
            EVENT_OBJECT_REORDER,
            EVENT_OBJECT_REORDER,
            null_mut(),
            Some(reordered),
            explorer,
            0,
            WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
        )
    };
    let mut msg = MSG::default();
    let mut window = meter();
    loop {
        if unsafe { GetTickCount64() } >= until.load(Ordering::Relaxed)
            || unsafe { IsWindow(bar) } == 0
        {
            break;
        }
        if window.is_null() || !owned(window) {
            window = meter();
        }
        restore_order(bar, window);
        if unsafe { GetMessageW(&mut msg, null_mut(), 0, 0) } <= 0 {
            break;
        }
        if msg.message != WM_TIMER && msg.message != WM_APP {
            unsafe {
                DispatchMessageW(&msg);
            }
        }
    }
    unsafe {
        if !hook.is_null() {
            UnhookWinEvent(hook);
        }
        KillTimer(null_mut(), timer);
    }
}

#[derive(Default)]
pub struct Watch {
    bar: HWND,
    until: Arc<AtomicU64>,
    thread: Option<JoinHandle<()>>,
}

impl Watch {
    fn track(&mut self, bar: HWND) {
        let deadline = unsafe { GetTickCount64() } + 2500;
        if !bar.is_null()
            && self.bar == bar
            && self.thread.as_ref().is_some_and(|t| !t.is_finished())
        {
            self.until.store(deadline, Ordering::Relaxed);
            return;
        }
        self.until.store(0, Ordering::Relaxed);
        self.bar = bar;
        if bar.is_null() {
            return;
        }
        self.until = Arc::new(AtomicU64::new(deadline));
        let until = self.until.clone();
        // HWND is an opaque system identifier. The watcher never dereferences it.
        let id = bar as usize;
        self.thread = thread::Builder::new()
            .name("nstats-taskbar".into())
            .spawn(move || watch_order(id as HWND, until))
            .ok();
    }

    pub fn read(&mut self) -> Option<Value> {
        use_physical_coordinates();
        let bar = unsafe { FindWindowW(w!("Shell_TrayWnd"), null()) };
        if bar.is_null() {
            return None;
        }
        let tray = notification_area(bar);
        let (mut bounds, mut area) = (RECT::default(), RECT::default());
        if tray.is_null()
            || unsafe {
                GetWindowRect(bar, &mut bounds) == 0 || GetWindowRect(tray, &mut area) == 0
            }
        {
            return None;
        }
        let (display, screen) = monitor(bar)?;
        let width = bounds.right - bounds.left;
        let height = bounds.bottom - bounds.top;
        let visible = width > height
            && height > 0
            && bounds.top >= screen.top
            && bounds.bottom <= screen.bottom
            && unsafe { IsWindowVisible(bar) != 0 }
            && !fullscreen(bar, display, screen);
        if visible
            && (unsafe { IsWindowVisible(tray) == 0 }
                || area.right <= area.left
                || area.left <= bounds.left
                || area.left >= bounds.right
                || area.bottom <= bounds.top
                || area.top >= bounds.bottom)
        {
            return None;
        }
        let window = if visible { meter() } else { null_mut() };
        let covered = !window.is_null() && above(bar, window);
        self.track(if visible { bar } else { null_mut() });
        let dpi = unsafe { GetDpiForWindow(bar) };
        Some(
            json!({"x": bounds.left, "y": bounds.top, "width": width, "height": height,
            "trayX": area.left, "dpi": if dpi == 0 {96} else {dpi}, "visible": visible,
            "covered": covered, "light": light_theme()}),
        )
    }
}

#[test]
fn grouped_taskbar_previews_are_not_fullscreen_apps() {
    let preview = "XamlExplorerHostIslandWindow";
    assert!(shell_surface(preview, 42, 42));
    assert!(!shell_surface(preview, 77, 42));
    assert!(!shell_surface(preview, 0, 0));
    assert!(!shell_surface("CabinetWClass", 42, 42));
    assert!(!shell_surface("Chrome_WidgetWin_1", 77, 42));
}
