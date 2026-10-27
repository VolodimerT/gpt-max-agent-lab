// Module-only authority: never accepted from MCP/JSON or persisted.
export const managedPrepareAuthority=Symbol('managed-prepare');
import {isExecutionGrantBody} from './execution-grant-guard.mjs';
export const isManagedBody=body=>typeof body==='string'&&(body.startsWith('GPTMAX_TASK_V1\n')||body.startsWith('GPTMAX_AUTOMATION_V1\n')||isExecutionGrantBody(body));
