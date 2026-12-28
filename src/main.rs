#![windows_subsystem = "windows"]
use tao::platform::windows::{IconExtWindows, WindowBuilderExtWindows};

include!(concat!(env!("OUT_DIR"), "/assets.rs"));
mod discord;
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
fn main() {
    let events = EventLoopBuilder::<String>::with_user_event().build();
    let logo = tao::window::Icon::from_resource(1, None).ok();
    let window = WindowBuilder::new()
        .with_window_icon(logo.clone())
        .with_taskbar_icon(logo)
        .with_title("Pulse")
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
                "mini:on" | "mini:off" | "app:quit" | "close:minimize" | "close:exit"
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
    let mut minimize = false;
    events.run(move |event, _, control| {
        *control = ControlFlow::Wait;
        match event {
            Event::LoopDestroyed => updates.install(),
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if minimize {
                    window.set_minimized(true);
                } else {
                    *control = ControlFlow::Exit;
                }
            }
            Event::UserEvent(s) => match s.as_str() {
                "app:quit" => *control = ControlFlow::Exit,
                "close:minimize" => minimize = true,
                "close:exit" => minimize = false,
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
