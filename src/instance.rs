use super::*;
use std::ffi::c_void;
#[link(name = "kernel32")]
extern "system" {
    fn CreateEventW(attrs: *mut c_void, manual: i32, initial: i32, name: *const u16)
        -> *mut c_void;
    fn GetLastError() -> u32;
    fn SetEvent(handle: *mut c_void) -> i32;
    fn WaitForSingleObject(handle: *mut c_void, ms: u32) -> u32;
}
// One player per Windows session and data profile. A second launch wakes the tray window.
pub fn primary(proxy: Proxy) -> bool {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").hash(&mut hash);
    let name: Vec<u16> = format!("Local\\Pulse.DIONWALID2.Restore.{}\0", hash.finish())
        .encode_utf16()
        .collect();
    // The process owns the event for its entire lifetime.
    unsafe {
        let event = CreateEventW(std::ptr::null_mut(), 0, 0, name.as_ptr());
        if event.is_null() {
            return true;
        }
        if GetLastError() == 183 {
            SetEvent(event);
            return false;
        }
        let handle = event as usize;
        thread::spawn(move || {
            while WaitForSingleObject(handle as *mut c_void, u32::MAX) == 0 {
                if proxy.send_event("app:restore".into()).is_err() {
                    break;
                }
            }
        });
    }
    true
}
