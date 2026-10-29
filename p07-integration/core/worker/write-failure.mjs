// Never include DB exception text: it can contain bound data or infrastructure details.
export function commitFailure(error){
 // Only exact known trigger diagnostics establish a denied write. Adapter text
 // mentioning constraints/UNIQUE may describe a lost acknowledgement after COMMIT.
 const immutable=new Set(['immutable_replace','immutable_approval_transition','immutable_audit','immutable_proposal','immutable_change','immutable_source_revision','immutable_memory_revision','immutable_source_proposal','immutable_source_change','immutable_source_event','check_receipt_immutable']);
 for(let e=error,n=0;e&&n++<4;e=e.cause){
  const match=/^(?:D1_ERROR: )?([a-z_]+)(?:: SQLITE_CONSTRAINT(?:_TRIGGER)?(?: \(extended: SQLITE_CONSTRAINT_TRIGGER\))?)?$/.exec(String(e.message||''));
  const reason=match?.[1];
  if(reason==='source_head_changed'||reason==='source_revision_changed')return {code:reason,status:409,retry_policy:'new_proposal_and_owner_approval'};
  if(['commit_approval_or_stale_revision','approval_binding_or_expiry','source_commit_approval_or_stale_revision','source_approval_binding_or_expiry'].includes(reason))return {code:'approval_or_revision_denied',status:409,retry_policy:'new_proposal_and_owner_approval'};
  if(immutable.has(reason))return {code:'write_integrity_denied',status:409,retry_policy:'stop_and_review'};
 }
 return {code:'commit_outcome_unknown',status:503,retry_policy:'status_readback_only_no_automatic_write_retry'};
}
