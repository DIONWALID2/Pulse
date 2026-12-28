const fs=require("node:fs"),crypto=require("node:crypto");
const key=crypto.createPrivateKey({key:Buffer.from(fs.readFileSync(0,"utf8").trim(),"base64"),format:"der",type:"pkcs8"});
if(!crypto.createPublicKey(key).export({type:"spki",format:"der"}).subarray(-32).equals(fs.readFileSync("src/update.pub"))) throw Error("Wrong signing key");
const version=require("./ui/package.json").version;
if(!fs.readFileSync("Pulse.iss","utf8").includes("AppVersion="+version+"\n")&&!fs.readFileSync("Pulse.iss","utf8").includes("AppVersion="+version+"\r\n")) throw Error("Version mismatch");
const hash=crypto.createHash("sha256").update(fs.readFileSync("target/Pulse-Setup.exe")).digest("base64");
const signature=crypto.sign(null,Buffer.from("Pulse-Windows-x64:"+version+":"+hash),key).toString("base64");
fs.writeFileSync("target/update.json",JSON.stringify({version,hash,signature}));
