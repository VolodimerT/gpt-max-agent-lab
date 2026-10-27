export const GRANT_PREFIX='GPTMAX_EXECUTION_GRANT_POLICY_V1\n';
export const isExecutionGrantBody=body=>typeof body==='string'&&body.startsWith(GRANT_PREFIX);
