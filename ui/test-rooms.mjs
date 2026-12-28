import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const mqtt=pathToFileURL(require.resolve("mqtt")).href;
const src=readFileSync(new URL("rooms.js",import.meta.url),"utf8").replace('import("mqtt")', 'import("'+mqtt+'")');
const {rooms}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
let playing=true,phase=0;
const state={type:"pulse",id:"abcdefghijk",at:7};
const host=rooms({snapshot:()=>({...state,playing}),follow(){},changed(){}});
const guest=rooms({now:()=>Date.now()+3600000,snapshot(){},changed(){},follow(data){
  if(!data||data.id!==state.id)return;
  if(!phase&&data.playing){phase=1;playing=false;host.publish()}
  else if(phase===1&&!data.playing){phase=2}
}});
async function wait(test){
 for(let n=0;n<150;n++){if(test())return;await new Promise(r=>setTimeout(r,100))}
 assert.fail("Timed out at phase "+phase);
}
try{
 await host.connect();await wait(()=>host.info.id);
 await guest.connect(host.info.id);await wait(()=>phase===2);
 assert.equal(host.info.count,1);
 host.stop();await wait(()=>!guest.info.active);
 assert.equal(guest.info.status,"The host ended the session.");
 console.log("PASS live relay with one-hour clock skew, playback, pause and host exit");
}finally{guest.stop();host.stop()}
