#![cfg(windows)]
//! 顶部 1px 黑线修正 —— 宿主 `src-tauri/src/main.rs::top_line` 的逐字拷贝
//! （2026-10-26 实锤：tao 给 undecorated 窗口算 WM_NCCALCSIZE 时把客户区上沿
//! 少算 1px，T+0 整行横贯 `31,31,31`）。子类化 wndproc，客户区上多吃 1 物理像素。

    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};

    type WndProc = unsafe extern "system" fn(isize, u32, usize, isize) -> isize;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[repr(C)]
    struct NcCalcSizeParams {
        rgrc: [Rect; 3],
        lppos: *mut std::ffi::c_void,
    }

    #[link(name = "user32")]
    extern "system" {
        fn SetWindowLongPtrW(hwnd: isize, index: i32, value: isize) -> isize;
        fn GetWindowLongPtrW(hwnd: isize, index: i32) -> isize;
        fn CallWindowProcW(prev: isize, hwnd: isize, msg: u32, wparam: usize, lparam: isize)
            -> isize;
        fn IsZoomed(hwnd: isize) -> i32;
    }

    const GWLP_WNDPROC: i32 = -4;
    const WM_NCCALCSIZE: u32 = 0x0083;

    /// 每个窗口的原始 wndproc（**按 hwnd 存**，多窗口共用一个槽会互相踩）。
    static ORIGINALS: OnceLock<Mutex<HashMap<isize, isize>>> = OnceLock::new();

    fn originals() -> &'static Mutex<HashMap<isize, isize>> {
        ORIGINALS.get_or_init(|| Mutex::new(HashMap::new()))
    }

    fn original_of(hwnd: isize) -> isize {
        match originals().lock() {
            Ok(g) => g.get(&hwnd).copied().unwrap_or(0),
            Err(e) => {
                eprintln!("[top_line] wndproc 表锁中毒：{e}——本窗口按未安装处理");
                0
            }
        }
    }

    unsafe extern "system" fn hook(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize {
        if msg == WM_NCCALCSIZE && wparam != 0 {
            // 先让 tao 算完（它负责最大化时的任务栏让位）
            let prev = original_of(hwnd);
            let result = if prev == 0 {
                0
            } else {
                CallWindowProcW(prev, hwnd, msg, wparam, lparam)
            };
            // 客户区上沿多吃 1px，盖掉 DWM 顶部那条框架线。
            if IsZoomed(hwnd) == 0 {
                let params = &mut *(lparam as *mut NcCalcSizeParams);
                params.rgrc[0].top -= 1;
            }
            return result;
        }
        let prev = original_of(hwnd);
        if prev == 0 {
            return 0;
        }
        CallWindowProcW(prev, hwnd, msg, wparam, lparam)
    }

    /// 安装（按窗口幂等）。
    pub fn install(hwnd: isize) {
        if original_of(hwnd) != 0 {
            return;
        }
        let hook_ptr: WndProc = hook;
        let prev = unsafe { SetWindowLongPtrW(hwnd, GWLP_WNDPROC, hook_ptr as isize) };
        if prev == 0 {
            eprintln!("[top_line] SetWindowLongPtrW 失败——顶部 1px 线会残留");
            return;
        }
        match originals().lock() {
            Ok(mut g) => {
                g.insert(hwnd, prev);
            }
            Err(e) => {
                eprintln!("[top_line] wndproc 表锁中毒：{e}——已装但无法记录原过程");
            }
        }
        let now = unsafe { GetWindowLongPtrW(hwnd, GWLP_WNDPROC) };
        if now != hook_ptr as isize {
            eprintln!("[top_line] 子类化未生效（wndproc=0x{now:X}）——顶部 1px 线会残留");
        }
    }
