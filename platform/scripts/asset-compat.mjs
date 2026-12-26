import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const IMMUTABLE=/^\/_next\/static\/chunks\/[a-zA-Z0-9_.-]+\.(?:js|css)$/;
const acceptedMime=/^(application\/javascript|text\/css)(?:;|$)/;
export function scriptHashes(html){
 // CSP hashes cover exact inline script text; HTML parsing normalizes CRLF/CR.
 const hashes=new Set();
 for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
  if(/\bsrc\s*=/.test(match[1])||!match[2])continue;
  hashes.add("'sha256-"+createHash('sha256').update(match[2].replace(/\r\n?/g,'\n'),'utf8').digest('base64')+"'");
 }
 const value=[...hashes].join(' ');
 if(value.length>6500)throw Error('Inline CSP hash header exceeds safe release budget.');
 return value;
}
export function primaryChunks(assets){return Object.keys(assets).filter(k=>IMMUTABLE.test(k));}
export function extractImmutableChunks(source){
 const marker='\nconst assets=',start=source.indexOf(marker),end=source.indexOf(';\nexport default',start+marker.length);
 if(start<0||end<0)throw Error('Previous archive has no supported asset map.');
 const map=JSON.parse(source.slice(start+marker.length,end));
 // Only the primary chunks of the preceding release; never recursively carry all old generations.
 const m=source.match(/\nconst primaryChunkPaths=(\[[^\n]*\]);\nconst assets=/);
 const paths=m?JSON.parse(m[1]):primaryChunks(map);
 if(!Array.isArray(paths)||paths.length>120)throw Error('Previous release chunk count exceeds the bound.');
 const entries={};let total=0;
 for(const key of paths){
  if(typeof key!=='string'||!IMMUTABLE.test(key)||!Object.hasOwn(map,key))throw Error('Invalid previous immutable chunk path.');
  const value=map[key];if(!Array.isArray(value)||!acceptedMime.test(String(value[0]))||typeof value[1]!=='string'||! /^[A-Za-z0-9+/]*={0,2}$/.test(value[1]))throw Error('Invalid previous chunk encoding.');
  const bytes=Buffer.from(value[1],'base64');total+=bytes.length;if(total>4*1024*1024)throw Error('Previous release chunk bytes exceed bound.');
  entries[key]=[value[0],value[1]];
 }
 return entries;
}
export function addCompatibilityChunks(current,previous){
 let carried=0;
 for(const [key,value] of Object.entries(previous)){
  if(!IMMUTABLE.test(key)||!acceptedMime.test(value[0]))throw Error('Unexpected non-chunk asset.');
  if(Object.hasOwn(current,key)){if(current[key][0]!==value[0]||current[key][1]!==value[1])throw Error('Immutable chunk filename collision: '+key);continue}
  current[key]=value;carried++;
 }
 return carried;
}
export function previousArchiveChunks(archive){
 if(typeof archive!=='string'||!/\.tar(?:\.gz)?$/.test(archive)||!archive.startsWith('/'))throw Error('Supply an absolute verified previous-release archive path.');
 const source=execFileSync('tar',['-xOf',archive,'dist/server/index.js'],{encoding:'utf8',maxBuffer:32*1024*1024});
 return extractImmutableChunks(source);
}
