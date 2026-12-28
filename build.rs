use std::{env, fs, path::PathBuf};
fn main() {
    println!("cargo:rerun-if-changed=ui/dist");
    let dist = PathBuf::from("ui/dist");
    assert!(
        dist.join("index.html").is_file(),
        "Run npm --prefix ui run build first"
    );
    let mut code = String::from("fn asset(name:&str)->Option<&'static [u8]>{match name {\n");
    for dir in [dist.clone(), dist.join("assets")] {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if !path.is_file() {
                continue;
            }
            let name = path
                .strip_prefix(&dist)
                .unwrap()
                .to_str()
                .unwrap()
                .replace('\\', "/");
            if name != "index.html" && !name.starts_with("assets/") {
                continue;
            }
            code.push_str(&format!("{name:?}=>Some(include_bytes!(concat!(env!(\"CARGO_MANIFEST_DIR\"),\"/ui/dist/\",{name:?}))),\n"));
        }
    }
    code.push_str("_=>None,}}");
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("assets.rs"),
        code,
    )
    .unwrap();
}
