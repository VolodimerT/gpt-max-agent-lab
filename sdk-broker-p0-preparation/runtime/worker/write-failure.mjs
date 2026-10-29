// Never include DB exception text: it can contain bound data or infrastructure details.
export function commitFailure(error){
 let text='';for(let e=error,n=0;e&&n++<4;e=e.cause)text+=' '+String(e.message||'');
 if(/source_head_changed/.test(text))return {code:'source_head_changed',status:409,retry_policy:'new_proposal_and_owner_approval'};
 if(/source_revision_changed/.test(text))return {code:'source_revision_changed',status:409,retry_policy:'new_proposal_and_owner_approval'};
 if(/commit_approval_or_stale_revision|approval_binding_or_expiry/.test(text))return {code:'approval_or_revision_denied',status:409,retry_policy:'new_proposal_and_owner_approval'};
 if(/immutable_|constraint|UNIQUE/i.test(text))return {code:'write_integrity_denied',status:409,retry_policy:'stop_and_review'};
 return {code:'commit_outcome_unknown',status:503,retry_policy:'status_readback_only_no_automatic_write_retry'};
}
