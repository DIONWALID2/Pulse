import fs from 'node:fs';
import { PNG } from 'pngjs';
import { Resource, Data } from 'resedit';
import { NtExecutable, NtExecutableResource } from 'pe-library';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));

// Render the Pulse equalizer mark at each Windows shell size.
function render(size) {
  const image=new PNG({width:size,height:size});
  const heights=[.16,.39,.66,.46,.23];
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const rgba=[0,0,0,0];
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const u=(x+(i+.5)/4)/size,v=(y+(j+.5)/4)/size;
      const edge=Math.hypot(Math.max(0,Math.abs(u-.5)-.26),Math.max(0,Math.abs(v-.5)-.26));
      if(edge>.24) continue;
      const glow=Math.max(0,1-Math.hypot(u-.12,v-.02));
      const bar=heights.some((h,k)=>Math.hypot(u-.5-(k-2)*.143,Math.max(0,Math.abs(v-.5)-h/2+.049))<.049);
      const rgb=bar?[255,235-96*v,202-95*v]:[36+66*glow,25+39*glow,66+91*glow];
      rgb.forEach((n,k)=>rgba[k]+=n);rgba[3]++;
    }
    const n=rgba[3];
    image.data.set([...rgba.slice(0,3).map(v=>Math.round(v/(n||1))),Math.round(255*n/16)],4*(y*size+x));
  }
  return PNG.sync.write(image);
}
const sizes=[16,20,24,32,40,48,64,128,256];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
let offset=header.length;
const images=sizes.map((size,i)=>{
  const png=render(size),pos=6+16*i;
  header[pos]=header[pos+1]=size%256;
  header.writeUInt16LE(1,pos+4);header.writeUInt16LE(32,pos+6);
  header.writeUInt32LE(png.length,pos+8);header.writeUInt32LE(offset,pos+12);
  offset+=png.length;return png;
});
fs.writeFileSync('docs/pulse.png',images.at(-1));
const exe=NtExecutable.from(fs.readFileSync('target/release/pulse-rust.exe'));
const res=NtExecutableResource.from(exe);
fs.writeFileSync('target/Pulse.ico',Buffer.concat([header,...images]));
const ico=Data.IconFile.from(Buffer.concat([header,...images]));
Resource.IconGroupEntry.replaceIconsForResource(res.entries,1,1033,ico.icons.map(i=>i.data));
const info=Resource.VersionInfo.createEmpty();
info.setFileVersion(0,1,2,0,1033);
info.setProductVersion(0,1,2,0,1033);
info.setStringValues({lang:1033,codepage:1200},{ProductName:'Pulse',FileDescription:'Pulse',InternalName:'Pulse',OriginalFilename:'Pulse.exe'});
info.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync('preview/Pulse.exe',Buffer.from(exe.generate()));
