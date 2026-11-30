// Work injects the existing account-scoped connector functions. No endpoint or token lives in the APK.
export async function projectReview(tools, {link_id, project_id, revision}) {
    if (!link_id || !/^[a-f0-9]{32}$/.test(project_id) || !Number.isSafeInteger(revision) || revision < 1) {
        throw new Error('explicit_project_revision_required');
    }
    const args = {link_id, project_id, revision};
    const prefix = 'mcp__codex_apps__gpt_max___android_p1__gpt_max_android_p1_';
    const results = {};
    for (const operation of ['project_context', 'critic_review', 'agent_tasks']) {
        const response = await tools[prefix + operation](args);
        if (!response || response.isError || !Array.isArray(response.content) || !response.content.length) {
            throw new Error(operation + '_unavailable');
        }
        results[operation] = response.content;
    }
    return {requested_project:project_id, requested_revision:revision, results,
        trust:'UNVERIFIED_SOURCE_DATA', execution_authority:false};
}
