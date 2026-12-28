#![windows_subsystem = "windows"]
use tao::platform::windows::{IconExtWindows, WindowBuilderExtWindows, WindowExtWindows};

include!(concat!(env!("OUT_DIR"), "/assets.rs"));
mod discord;
mod instance;
mod media;
mod update;
use std::{borrow::Cow, fs, path::PathBuf, sync::mpsc, thread};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::WindowBuilder,
};
use wry::{
    http::Response, NewWindowResponse, WebContext, WebViewBuilder, WebViewBuilderExtWindows,
};
type Proxy = EventLoopProxy<String>;
fn send(p: &Proxy, s: impl Into<String>) {
    let _ = p.send_event(s.into());
}
fn root() -> PathBuf {
    std::env::current_exe()
        .unwrap()
        .parent()
        .unwrap()
        .to_owned()
}
const ORIGIN: &str = "https://pulse.localhost/";
fn notification_icon(proxy: Proxy) -> Option<tray_icon::TrayIcon> {
    use tray_icon::{
        menu::{Menu, MenuEvent, MenuItem},
        MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent,
    };
    let menu = Menu::new();
    let open = MenuItem::with_id("restore", "Open Pulse", true, None);
    let quit = MenuItem::with_id("quit", "Quit Pulse", true, None);
    menu.append_items(&[&open, &quit]).ok()?;
    let icon = tray_icon::Icon::from_resource(1, Some((32, 32))).ok()?;
    let tray = TrayIconBuilder::new()
        .with_icon(icon)
        .with_tooltip("Pulse")
        .with_menu(Box::new(menu))
        .with_menu_on_left_click(false)
        .build()
        .ok()?;
    let clicks = proxy.clone();
    MenuEvent::set_event_handler(Some(move |event: MenuEvent| {
        if event.id == "quit" {
            send(&proxy, "app:quit")
        } else if event.id == "restore" {
            send(&proxy, "app:restore")
        }
    }));
    TrayIconEvent::set_event_handler(Some(move |event: TrayIconEvent| {
        if matches!(
            event,
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
        ) {
            send(&clicks, "app:restore")
        }
    }));
    Some(tray)
}
fn hide_to_tray(window: &tao::window::Window) {
    let _ = window.set_skip_taskbar(true);
    window.set_visible(false);
}
fn main() {
    // Set this only for Pulse, before creating any worker threads.
    let runtime = root().join("WebViewRuntime");
    if runtime.join("msedgewebview2.exe").is_file() {
        std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", runtime);
    }
    let events = EventLoopBuilder::<String>::with_user_event().build();
    if !instance::primary(events.create_proxy()) {
        return;
    }
    let logo = tao::window::Icon::from_resource(1, None).ok();
    let window = WindowBuilder::new()
        .with_window_icon(logo.clone())
        .with_taskbar_icon(logo)
        .with_title("Pulse")
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_inner_size(LogicalSize::new(1160, 760))
        .with_min_inner_size(LogicalSize::new(430, 200))
        .build(&events)
        .unwrap();
    let mut context = WebContext::new(Some(
        PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap()).join("PulseRust/WebView"),
    ));
    let updates = update::Updater::default();
    let check = updates.clone();
    let p = events.create_proxy();
    let (tx, rx) = mpsc::channel();
    let rpc = p.clone();
    thread::spawn(move || discord::run(rx, rpc));

    let view = WebViewBuilder::new_with_web_context(&mut context)
        .with_https_scheme(true)
        .with_custom_protocol("pulse".into(), move |_, req| {
            let name = req.uri().path().trim_start_matches('/');
            if let Some(bytes) = asset(name) {
                return Response::builder()
                    .header(
                        "Content-Type",
                        mime_guess::from_path(name).first_or_octet_stream().as_ref(),
                    )
                    .body(Cow::Borrowed(bytes))
                    .unwrap();
            }
            Response::builder()
                .status(404)
                .body(Cow::Owned(vec![]))
                .unwrap()
        })
        .with_navigation_handler(|url| url.starts_with(ORIGIN))
        .with_new_window_req_handler(|url, _| {
            if url.starts_with("https://www.youtube.com/")
                || url.starts_with("https://music.youtube.com/")
            {
                let _ = std::process::Command::new("explorer.exe").arg(url).spawn();
            }
            NewWindowResponse::Deny
        })
        .with_ipc_handler(move |req| {
            if !req.uri().to_string().starts_with(ORIGIN) || req.body().len() > 4096 {
                return;
            }
            let s = req.into_body();
            if matches!(s.as_str(), "updates:on" | "updates:off") {
                check.request(p.clone(), s == "updates:on");
                return;
            }
            if matches!(
                s.as_str(),
                "win:drag"
                    | "win:toggle"
                    | "win:min"
                    | "win:close"
                    | "mini:on"
                    | "mini:off"
                    | "app:quit"
                    | "close:minimize"
                    | "close:exit"
            ) {
                send(&p, s)
            } else if let Some(data) = s.strip_prefix("discord:") {
                let _ = tx.send(data.to_owned());
            } else {
                media::start(s, p.clone())
            }
        })
        .with_url("pulse://localhost/index.html")
        .build(&window)
        .unwrap();
    let mut old = None;

    let mut tray = None;
    let mut background = false;
    let tray_proxy = events.create_proxy();
    events.run(move |event, _, control| {
        *control = ControlFlow::Wait;
        match event {
            Event::LoopDestroyed => updates.install(),
            Event::MainEventsCleared => {
                let hidden = !window.is_visible() || window.is_minimized();
                if background != hidden {
                    background = hidden;
                    let _ = view.evaluate_script(&format!("window.pulseBackground?.({hidden})"));
                    use webview2_com::Microsoft::Web::WebView2::Win32::*;
                    use windows_core::Interface;
                    use wry::WebViewExtWindows;
                    // The WebView and controller belong to this UI thread.
                    unsafe {
                        let _ = view.controller().SetIsVisible(!hidden);
                        if let Ok(core) = view
                            .controller()
                            .CoreWebView2()
                            .and_then(|v| v.cast::<ICoreWebView2_19>())
                        {
                            let _ = core.SetMemoryUsageTargetLevel(if hidden {
                                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                            } else {
                                COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                            });
                        }
                    }
                }
            }

            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if tray.is_some() {
                    hide_to_tray(&window);
                } else {
                    *control = ControlFlow::Exit;
                }
            }
            Event::UserEvent(s) => match s.as_str() {
                "win:drag" => {
                    let _ = window.drag_window();
                }
                "win:toggle" => window.set_maximized(!window.is_maximized()),
                "win:min" => window.set_minimized(true),
                "win:close" if tray.is_some() => hide_to_tray(&window),
                "win:close" | "app:quit" => *control = ControlFlow::Exit,
                "app:restore" => {
                    window.set_visible(true);
                    let _ = window.set_skip_taskbar(false);
                    window.set_minimized(false);
                    window.set_focus();
                }
                "close:minimize" => {
                    if tray.is_none() {
                        tray = notification_icon(tray_proxy.clone())
                    }
                }
                "close:exit" => {
                    tray = None;
                }
                "mini:on" => {
                    old = Some(window.inner_size());
                    window.set_maximized(false);
                    window.set_inner_size(LogicalSize::new(480, 358));
                    window.set_always_on_top(true);
                }
                "mini:off" => {
                    window.set_always_on_top(false);
                    if let Some(size) = old.take() {
                        window.set_inner_size(size)
                    }
                }
                _ => {
                    let _ = view.evaluate_script(&format!(
                        "window.pulseReceive?.({})",
                        serde_json::to_string(&s).unwrap()
                    ));
                }
            },
            _ => {}
        }
    });
}
