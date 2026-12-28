'use strict';
const zlib=require('node:zlib');
// Read central-directory entries only. Limit expansion before parsing XML.
function entries(buffer, wanted) {
  const end=buffer.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));
  if(end<0 || end+22>buffer.length)throw new Error('Invalid Office document.');
  const count=buffer.readUInt16LE(end+10), start=buffer.readUInt32LE(end+16), size=buffer.readUInt32LE(end+12);
  if(count>5000||start+size>end)throw new Error('Unsupported Office archive.');
  let cursor=start, total=0;const out=[];
  for(let i=0;i<count;i++){
    if(cursor+46>buffer.length||buffer.readUInt32LE(cursor)!==0x02014b50)throw new Error('Invalid Office directory.');
    const flags=buffer.readUInt16LE(cursor+8),method=buffer.readUInt16LE(cursor+10),compressed=buffer.readUInt32LE(cursor+20),expanded=buffer.readUInt32LE(cursor+24),n=buffer.readUInt16LE(cursor+28),extra=buffer.readUInt16LE(cursor+30),comment=buffer.readUInt16LE(cursor+32),offset=buffer.readUInt32LE(cursor+42);
    const name=buffer.subarray(cursor+46,cursor+46+n).toString('utf8');cursor+=46+n+extra+comment;
    if(!wanted(name))continue;
    if(flags&1||expanded>2*1024*1024||total+expanded>8*1024*1024||offset+30>buffer.length||buffer.readUInt32LE(offset)!==0x04034b50)throw new Error('Office document is encrypted, invalid or too large.');
    const pos=offset+30+buffer.readUInt16LE(offset+26)+buffer.readUInt16LE(offset+28);
    if(pos+compressed>buffer.length)throw new Error('Invalid Office entry.');
    const bytes=buffer.subarray(pos,pos+compressed);
    const data=method===0?bytes:method===8?zlib.inflateRawSync(bytes,{maxOutputLength:2*1024*1024}):null;
    if(!data||data.length!==expanded)throw new Error('Invalid Office entry compression.');
    total+=data.length;out.push([name,data.toString('utf8')]);
  }
  return out;
}
function decode(s){return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(_,v)=>{const key=v.toLowerCase();if(key[0]==='#'){const n=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return n>=0&&n<=0x10ffff?String.fromCodePoint(n):'\uFFFD';}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[key]||'';});}
function xmlText(xml,ns){
  // Keep text runs in order without treating XML markup as text or executing it.
  const tokens=xml.matchAll(/<(?:w|a):t(?:\s[^>]*)?>([\s\S]*?)<\/(?:w|a):t>|<\/(?:w|a):(?:p|tr)>|<\/(?:w|a):tc>|<(?:w|a):(?:tab|br)\b[^>]*\/>/g);
  let out='';for(const m of tokens){if(m[1]!==undefined)out+=decode(m[1]);else if(/:tc>/.test(m[0]))out+=' | ';else if(/:tab\b/.test(m[0]))out+='\t';else out+='\n';}
  return out.trim();
}
function extractOffice(buffer,kind){
 const isWord=kind==='docx';
 const parts=entries(buffer,n=>isWord?n==='word/document.xml':/^ppt\/slides\/slide\d+\.xml$/.test(n));
 if(!parts.length)throw new Error('No readable document or slides found.');
 parts.sort((a,b)=>Number(a[0].match(/(\d+)\.xml$/)?.[1]||0)-Number(b[0].match(/(\d+)\.xml$/)?.[1]||0));
 const text=parts.map(([n,xml],i)=>(isWord?'':'# Slide '+(i+1)+'\n')+xmlText(xml)).join('\n\n').trim();
 if(!text||Buffer.byteLength(text)>300*1024)throw new Error('No extractable text, or text exceeds 300 KB. Export to PDF or split the file.');
 return text;
}
module.exports={extractOffice,xmlText};
