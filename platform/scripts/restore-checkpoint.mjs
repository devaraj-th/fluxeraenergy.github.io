// Offline isolated restore ONLY. Set recovery key through a secure process environment.
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createDecipheriv,createHash} from 'node:crypto';
import {recoveryTablesForVersion} from '../worker/index.mjs';
export function restoreCheckpoint(encoded,id,keyHex,expectedChecksum,destination){
 if(!/^rec-[a-f0-9]{64}$/.test(id)||!/^[a-f0-9]{64}$/i.test(keyHex)||!/^[a-f0-9]{64}$/i.test(expectedChecksum))throw Error('Invalid checkpoint metadata or key.');
 if(encoded.length<29||encoded.length>6*1024*1024+1024||createHash('sha256').update(encoded).digest('hex')!==expectedChecksum)throw Error('Checkpoint checksum or size mismatch.');
 const dec=createDecipheriv('aes-256-gcm',Buffer.from(keyHex,'hex'),encoded.subarray(0,12));dec.setAAD(Buffer.from(id));dec.setAuthTag(encoded.subarray(-16));
 const snapshot=JSON.parse(Buffer.concat([dec.update(encoded.subarray(12,-16)),dec.final()]).toString('utf8'));
 const RECOVERY_TABLES=recoveryTablesForVersion(snapshot.version);if(!RECOVERY_TABLES||snapshot.id!==id||Object.keys(snapshot.tables).length!==RECOVERY_TABLES.length||RECOVERY_TABLES.some(t=>!Array.isArray(snapshot.tables[t]))||RECOVERY_TABLES.reduce((n,t)=>n+snapshot.tables[t].length,0)>4000)throw Error('Invalid checkpoint schema.');
 if(fs.existsSync(destination))throw Error('Destination exists; never overwrite a database.');
 fs.closeSync(fs.openSync(destination,'wx',0o600));
 const sql=new DatabaseSync(destination);let success=false;try{
  sql.exec('PRAGMA foreign_keys=ON');
  for(const f of fs.readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
  sql.exec('BEGIN');
  const counts={};for(const table of RECOVERY_TABLES){const columns=sql.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);for(const row of snapshot.tables[table]){if(columns.some(c=>!Object.hasOwn(row,c)))throw Error('Missing column in '+table);sql.prepare('INSERT INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')').run(...columns.map(c=>row[c]));}counts[table]=sql.prepare('SELECT count(*) AS n FROM '+table).get().n;if(counts[table]!==snapshot.tables[table].length)throw Error('Row count mismatch');}
  if(sql.prepare('PRAGMA foreign_key_check').all().length||sql.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Restored database integrity failed.');
  sql.exec('COMMIT');success=true;return {integrity:'verified',counts};
 }finally{sql.close();if(!success)fs.rmSync(destination,{force:true})}
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){const [, ,file,id,checksum,destination]=process.argv;if(!file||!destination)throw Error('Usage: restore-checkpoint.mjs encrypted-file checkpoint-id checksum new-local-file');console.log(JSON.stringify(restoreCheckpoint(fs.readFileSync(file),id,process.env.FLUXERA_RECOVERY_KEY||'',checksum,destination),null,2))}
