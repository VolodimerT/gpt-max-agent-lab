import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const targeted=['p06-immutability','p06-history','p06-owner-default'];
const original=['security-p0','source-write-outcome','authorization-evidence','execution-audit-evidence','protected-broker','protected-recovery','sdk-broker-v2','sdk-transport'];
const files=(process.argv.includes('--targeted')?targeted:[...targeted,...original]).map(n=>'test/'+n+'.test.mjs');
const result=spawnSync(process.execPath,['--test','--test-concurrency=2',...files],{cwd:fileURLToPath(new URL('../core/',import.meta.url)),stdio:'inherit'});
if(result.error)throw result.error;process.exit(result.status??1);
