use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    io::{Read, Seek},
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, AtomicUsize, Ordering::SeqCst},
    time::Duration,
};
use wait_timeout::ChildExt;
static DOWNLOAD: AtomicBool = AtomicBool::new(false);
static DOWNLOAD_GENERATION: AtomicUsize = AtomicUsize::new(0);
static SEARCH: AtomicUsize = AtomicUsize::new(0);
static STREAM: AtomicUsize = AtomicUsize::new(0);
pub fn valid(s: &str, len: usize) -> bool {
    s.len() == len
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
}
fn run(mut cmd: Command, limit: usize, cancel: Option<(&AtomicUsize, usize)>) -> Option<String> {
    let mut out = tempfile::tempfile().ok()?;
    let mut child = cmd
        .creation_flags(0x08000000)
        .stdout(out.try_clone().ok()?)
        .stderr(Stdio::null())
        .stdin(Stdio::null())
        .spawn()
        .ok()?;
    for _ in 0..limit * 5 {
        if cancel.is_some_and(|(n, id)| n.load(SeqCst) != id) {
            break;
        }
        match child.wait_timeout(Duration::from_millis(200)) {
            Ok(Some(status)) => {
                if !status.success() {
                    return None;
                }
                out.rewind().ok()?;
                let mut text = String::new();
                out.take(8_000_000).read_to_string(&mut text).ok()?;
                return Some(text);
            }
            Ok(None) => {}
            Err(_) => break,
        }
    }
    let _ = child.kill();
    let _ = child.wait();
    None
}
fn yt() -> Command {
    let mut c = Command::new(root().join("yt-dlp.exe"));
    c.args([
        "--ignore-config",
        "--no-js-runtimes",
        "--no-remote-components",
        "--encoding",
        "utf-8",
        "--socket-timeout",
        "10",
        "--retries",
        "1",
    ]);
    c
}
fn download(id: &str, p: &Proxy, generation: usize) -> Option<String> {
    let folder = tempfile::tempdir().ok()?;
    let mut c = yt();
    c.current_dir(folder.path()).args([
        "--no-playlist",
        "--no-progress",
        "--max-filesize",
        "250M",
        "--fixup",
        "never",
        "--match-filter",
        "!is_live",
        "-f",
        "bestaudio[ext=m4a]/bestaudio[ext=webm]",
        "-o",
        "track.%(ext)s",
        "--",
        &format!("https://www.youtube.com/watch?v={id}"),
    ]);
    run(c, 180, Some((&DOWNLOAD_GENERATION, generation)))?;
    for ext in ["m4a", "webm"] {
        if let Ok(mut f) = fs::File::open(folder.path().join(format!("track.{ext}"))) {
            if !(1..=250 * 1024 * 1024).contains(&f.metadata().ok()?.len()) {
                return None;
            }
            let mut buf = vec![0; 196608];
            loop {
                let n = f.read(&mut buf).ok()?;
                if n == 0 {
                    break;
                }
                send(p, format!("{id}:data:{}", STANDARD.encode(&buf[..n])));
            }
            return Some(ext.into());
        }
    }
    None
}
fn playlist(id: &str) -> Option<String> {
    let mut c =
        Command::new(PathBuf::from(std::env::var_os("SystemRoot")?).join("System32/curl.exe"));
    c.args([
        "-q",
        "-fsS",
        "--max-time",
        "16",
        "--max-filesize",
        "8000000",
        &format!("https://open.spotify.com/embed/playlist/{id}"),
    ]);
    let text = run(c, 18, None)?;
    Some(
        text.split_once("<script id=\"__NEXT_DATA__\"")?
            .1
            .split_once('>')?
            .1
            .split_once("</script>")?
            .0
            .into(),
    )
}
pub fn start(input: String, p: Proxy) {
    if input == "pauseDownload" {
        DOWNLOAD_GENERATION.fetch_add(1, SeqCst);
        return;
    }
    if valid(&input, 11) {
        if DOWNLOAD.swap(true, SeqCst) {
            send(&p, format!("{input}:error"));
            return;
        }
        let generation = DOWNLOAD_GENERATION.load(SeqCst);
        thread::spawn(move || {
            let result = download(&input, &p, generation);
            DOWNLOAD.store(false, SeqCst);
            send(
                &p,
                format!("{input}:{}", result.as_deref().unwrap_or("error")),
            );
        });
        return;
    }
    if let Some(id) = input.strip_prefix("playlist:") {
        if id.len() == 22 && id.bytes().all(|b| b.is_ascii_alphanumeric()) {
            let id = id.to_owned();
            thread::spawn(move || {
                send(
                    &p,
                    format!(
                        "playlist:{id}:{}",
                        playlist(&id).as_deref().unwrap_or("error")
                    ),
                )
            });
        }
        return;
    }
    let parts: Vec<_> = input.splitn(3, ':').collect();
    let [kind, serial, arg] = parts.as_slice() else {
        return;
    };
    if serial.is_empty() || serial.len() > 12 || !serial.bytes().all(|b| b.is_ascii_digit()) {
        return;
    }
    let mut c = yt();
    let (counter, prefix) = match *kind {
        "search"
            if !arg.trim().is_empty()
                && arg.chars().count() <= 200
                && !arg.chars().any(char::is_control) =>
        {
            c.args([
                "--flat-playlist",
                "--print",
                "%(.{id,title,channel,duration})j",
                "--",
                &format!("ytsearch15:{arg}"),
            ]);
            (&SEARCH, "results")
        }
        "stream" if valid(arg, 11) => {
            c.args([
                "--no-playlist",
                "--match-filter",
                "!is_live",
                "-f",
                "bestaudio[protocol=https][ext=m4a]/bestaudio[protocol=https][ext=webm]",
                "--print",
                "%(.{url,title,channel,duration})j",
                "--",
                &format!("https://www.youtube.com/watch?v={arg}"),
            ]);
            (&STREAM, "stream")
        }
        _ => return,
    };
    let version = counter.fetch_add(1, SeqCst) + 1;
    let key = format!("{prefix}:{serial}:");
    thread::spawn(move || {
        send(
            &p,
            key + run(c, 25, Some((counter, version)))
                .as_deref()
                .unwrap_or("error"),
        )
    });
}
