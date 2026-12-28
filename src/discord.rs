use super::*;
use serde_json::{json, Value};
use std::{
    fs::{File, OpenOptions},
    io::{self, Read, Write},
    os::windows::io::AsRawHandle,
    time::{Duration, Instant},
};
#[link(name = "kernel32")]
extern "system" {
    fn PeekNamedPipe(
        pipe: *mut std::ffi::c_void,
        buf: *mut u8,
        size: u32,
        read: *mut u32,
        avail: *mut u32,
        left: *mut u32,
    ) -> i32;
}
fn packet(pipe: &mut File, op: u32, v: &Value) -> io::Result<()> {
    let body = v.to_string();
    pipe.write_all(&op.to_le_bytes())?;
    pipe.write_all(&(body.len() as u32).to_le_bytes())?;
    pipe.write_all(body.as_bytes())
}
fn activity(v: &Value) -> Value {
    let Some(title) = v["title"].as_str() else {
        return Value::Null;
    };
    let mut a =
        json!({"type":2,"details":title,"state":v["artist"],"timestamps":{"start":v["start"]}});
    if v["compat"] == true {
        a["type"] = json!(0);
    }
    if let Some(id) = v["video"].as_str().filter(|s| media::valid(s, 11)) {
        a["assets"] = json!({"large_image":format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"),"large_text":title});
    }
    if let (Some(secret), Some(party)) = (
        v["join"].as_str().filter(|s| media::valid(s, 43)),
        v["party"].as_str().filter(|s| media::valid(s, 36)),
    ) {
        let size = v["size"].as_u64().unwrap_or(1).clamp(1, 99);
        a["type"] = json!(0);
        a["party"] = json!({"id":party,"size":[size,100],"privacy":1});
        a["secrets"] = json!({"join":secret});
        a["instance"] = json!(false);
        a["supported_platforms"] = json!(1);
    }
    a
}
fn publish(pipe: &mut File, v: &Value, n: u64) -> io::Result<()> {
    packet(
        pipe,
        1,
        &json!({"cmd":"SET_ACTIVITY","args":{"pid":std::process::id(),"activity":activity(v)},"nonce":n.to_string()}),
    )
}
fn session(rx: &mpsc::Receiver<String>, p: &Proxy, first: String) -> io::Result<()> {
    let mut pipe = (0..10)
        .find_map(|n| {
            OpenOptions::new()
                .read(true)
                .write(true)
                .open(format!(r"\\.\pipe\discord-ipc-{n}"))
                .ok()
        })
        .ok_or(io::ErrorKind::NotConnected)?;
    packet(
        &mut pipe,
        0,
        &json!({"v":1,"client_id":"1587048136730218518"}),
    )?;
    let mut v: Value = serde_json::from_str(&first)?;
    let mut ready = false;
    let mut nonce = 1u64;
    let mut pending = Some(Instant::now());
    loop {
        match rx.recv_timeout(Duration::from_millis(250)) {
            Ok(s) if s == "off" => return Ok(()),
            Ok(s) => {
                v = serde_json::from_str(&s)?;
                nonce += 1;
                if ready {
                    publish(&mut pipe, &v, nonce)?;
                    pending = Some(Instant::now());
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(()),
            _ => {}
        }
        if pending.is_some_and(|t| t.elapsed().as_secs() > 8) {
            return Err(io::ErrorKind::TimedOut.into());
        }
        let mut available = 0;
        // Only the worker owns the pipe. Peek keeps the worker responsive to opt-out.
        if unsafe {
            PeekNamedPipe(
                pipe.as_raw_handle(),
                std::ptr::null_mut(),
                0,
                std::ptr::null_mut(),
                &mut available,
                std::ptr::null_mut(),
            )
        } == 0
        {
            return Err(io::Error::last_os_error());
        }
        if available < 8 {
            continue;
        }
        let mut word = [0; 4];
        pipe.read_exact(&mut word)?;
        let op = u32::from_le_bytes(word);
        pipe.read_exact(&mut word)?;
        let len = u32::from_le_bytes(word);
        if len > 65536 || op == 2 {
            return Err(io::ErrorKind::InvalidData.into());
        }
        let mut bytes = vec![0; len as usize];
        pipe.read_exact(&mut bytes)?;
        let event: Value = serde_json::from_slice(&bytes)?;
        if op == 3 {
            packet(&mut pipe, 4, &event)?;
            continue;
        }
        match event["evt"].as_str() {
            Some("READY") => {
                ready = true;
                packet(
                    &mut pipe,
                    1,
                    &json!({"cmd":"SUBSCRIBE","evt":"ACTIVITY_JOIN","nonce":"join"}),
                )?;
                publish(&mut pipe, &v, nonce)?;
            }
            Some("ACTIVITY_JOIN") if event["cmd"] == "DISPATCH" => {
                if let Some(code) = event["data"]["secret"]
                    .as_str()
                    .filter(|s| media::valid(s, 43))
                {
                    send(p, format!("join:{code}"))
                }
            }
            Some("ERROR") if event["nonce"] == "join" => send(p, "discord:nojoin"),
            _ if event["nonce"] == nonce.to_string() => {
                pending = None;
                send(
                    p,
                    if event["evt"] == "ERROR" {
                        "discord:rejected"
                    } else if v["title"].is_null() {
                        "discord:ready"
                    } else {
                        "discord:sharing"
                    },
                );
            }
            _ => {}
        }
    }
}
pub fn run(rx: mpsc::Receiver<String>, p: Proxy) {
    while let Ok(s) = rx.recv() {
        if s != "off" && session(&rx, &p, s).is_err() {
            send(&p, "discord:disconnected")
        }
    }
}
#[test]
fn private_by_default() {
    let mut v = json!({"title":"Test","party":"12345678-1234-1234-1234-123456789012"});
    assert!(activity(&v)["secrets"].is_null());
    v["join"] = json!("a".repeat(43));
    assert_eq!(activity(&v)["secrets"]["join"], v["join"]);
    v["title"] = Value::Null;
    assert!(activity(&v).is_null());
}

#[test]
fn compatibility_keeps_track_and_privacy() {
    let v = json!({"title":"Song","artist":"Artist","compat":true});
    assert_eq!(activity(&v)["type"], 0);
    assert_eq!(activity(&v)["details"], "Song");
    assert!(activity(&v)["secrets"].is_null());
    assert_eq!(activity(&json!({"title":"Song"}))["type"], 2);
}
