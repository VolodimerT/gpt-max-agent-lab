// Schema-only inventory; temporary local fixtures only, no production connections.
import {authorityDB,hostDB,inventory,d1Tables} from '../core/test/p06/immutability-fixture.mjs';
const result={scope:'PK/UNIQUE/trigger inventory, current local candidate; not DDL-admin protection',engines:{}};
for(const engine of ['sqlite','d1']){
 const f=await authorityDB(engine);
 try{result.engines[engine]={version:engine==='sqlite'?await f.db.all('SELECT sqlite_version() version'):'Miniflare/D1 forbids sqlite_version(); no native SQLite version inferred',tables:[]};for(const table of d1Tables)result.engines[engine].tables.push(await inventory(f.db,table));}
 finally{await f.cleanup();}
}
for(const [kind,tables]of [['store',['events','entries']],['anchor',['spent','results','requests','events','state']],['owner',['decisions','owner_proofs','owner_starts']]]){
 const f=hostDB(kind);try{result.engines[kind]={recursive_triggers:f.host.db.prepare('PRAGMA recursive_triggers').get().recursive_triggers,tables:[]};for(const table of tables)result.engines[kind].tables.push(await inventory(f.db,table));}finally{f.cleanup();}
}
console.log(JSON.stringify(result,null,2));
