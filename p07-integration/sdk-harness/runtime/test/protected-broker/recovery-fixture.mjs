import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {grantFixture,pid,actor} from '../fixtures/execution-grant-fixture.mjs';
import {unit,temp,cleanup,PEER} from './fixture.mjs';
import {Broker} from '../../experimental/protected-execution/broker.mjs';
import {installSyntheticAuthorityFence} from '../../experimental/protected-execution/authority-fence.mjs';
import {RecoveryAnchor,recoveryPolicyAuthority,createRecoveryBackup} from '../../experimental/protected-execution/recovery.mjs';
export async function emptyAuthority(fn){
 const m=new Miniflare({modules:true,scriptPath:fileURLToPath(new URL('../../worker/index.js',import.meta.url)),compatibilityDate:'2026-07-30',d1Databases:{DB:'synthetic-empty-recovery'},cf:false});
 try{const db=await m.getD1Database('DB');const schemas=await Promise.all(['0000_p2_native.sql','0001_controlled_memory.sql','0002_source_import.sql','0003_check_receipts.sql','0005_replace_guards.sql'].map(n=>readFile(new URL('../../drizzle/'+n,import.meta.url),'utf8')));
  const sql=schemas.flatMap(s=>s.split('--> statement-breakpoint').filter(s=>s.trim())).filter(s=>!/^\s*CREATE TRIGGER (?:p31|p33)_(?:commit_apply|approval_created|commit_gate|approval_gate)/.test(s));await db.batch(sql.map(s=>db.prepare(s)));await fn(db);
 }finally{await m.dispose();}
}
export async function recoveryFixture(fn){
 await grantFixture(async g=>{
  const root=temp(),anchor=new RecoveryAnchor(join(root,'outside-backups-anchor.sqlite'),actor,pid,{syntheticFixture:true}),backupKeys=generateKeyPairSync('ed25519');
  await installSyntheticAuthorityFence(g.db,actor,pid,{syntheticFixture:true});await anchor.initialise(g.db);const proposal=await g.prepare(g.issue());await g.approve(proposal);
  const authority=recoveryPolicyAuthority(g.db,actor,pid,g.env,anchor),f=unit({authority,leaseMs:5000});
  const broker=new Broker({path:join(f.root,'broker.sqlite'),enabled:true,project:pid,peer:PEER,capabilityKey:f.keys.publicKey,resultKey:f.result.privateKey,coreClient:(path,args)=>f.core.operation(path.slice(1),args,PEER)});
  const trust={coreKey:f.keys.publicKey,brokerKey:f.result.publicKey};
  try{await fn({g,root,anchor,backupKeys,authority,f,broker,proposal,trust,restoreOptions:{syntheticFixture:true,...trust},issue:()=>f.core.issue({project_id:pid,policy_id:proposal.grant_id,idempotency_key:'recovery_capability_fixture_key'}),backup:(extra={})=>createRecoveryBackup(g.db,anchor,f.core.store,broker.store,backupKeys.privateKey,{quiesced:true,...trust,...extra})});}
  finally{broker.close();f.dispose();anchor.close();cleanup(root);}
 });
}
