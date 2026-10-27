"""Synthetic-only durable broker candidate. No HTTP, production access, or owner authority."""
import hashlib
import hmac
import json
import re
import secrets
import sqlite3

class Denied(ValueError):
    pass

def canonical(value):
    return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False)

def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()

def exact(value,fields):
    if type(value)is not dict or set(value)!=set(fields):raise Denied('schema')

def token(value):
    if type(value)is not str or not re.fullmatch(r'syn_[a-z0-9_]{1,60}',value):raise Denied('synthetic_identity')

def packet_check(packet):
    exact(packet,['format','task_id','project_id','source_revision','handoff_revision','handoff_hash','execution_identity','executor','operation','material','limits','synthetic'])
    if packet['format']!='gptmax.lab.bridge-task.v1' or packet['synthetic']is not True:raise Denied('synthetic_only')
    for name in ['task_id','project_id']:token(packet[name])
    for name in ['source_revision','handoff_revision']:
        if type(packet[name])is not int or packet[name]!=1:raise Denied('revision')
    for name in ['handoff_hash','execution_identity']:
        if type(packet[name])is not str or not re.fullmatch('[a-f0-9]{64}',packet[name]):raise Denied('identity_hash')
    if packet['executor']!='openai-agents-scripted-lab' or packet['operation']!='sha256_text':raise Denied('operation')
    exact(packet['limits'],['max_input_bytes','provider_calls','network_calls','max_attempts'])
    if canonical(packet['limits'])!=canonical({'max_input_bytes':4096,'provider_calls':0,'network_calls':0,'max_attempts':1}):raise Denied('budget')
    material=packet['material'];exact(material,['material_id','text','sha256','untrusted_data']);token(material['material_id'])
    if type(material['text'])is not str or not 1<=len(material['text'].encode())<=4096 or material['untrusted_data']is not True:raise Denied('material')
    if hashlib.sha256(material['text'].encode()).hexdigest()!=material['sha256']:raise Denied('material_integrity')
    return packet

def fixture_grant(packet,key,*,expires_at=200,grant_id='syn_grant_one'):
    """Lab fixture issuer only; this is never evidence of a real owner's approval."""
    packet_check(packet);token(grant_id)
    body={'format':'gptmax.lab.synthetic-grant.v1','audience':'synthetic-broker-only','origin':'synthetic_fixture_not_owner_approval','grant_id':grant_id,'packet_digest':digest(packet),'project_id':packet['project_id'],'task_id':packet['task_id'],'epoch':1,'expires_at':expires_at}
    return {**body,'mac':hmac.new(key,canonical(body).encode(),hashlib.sha256).hexdigest()}

class Broker:
    def __init__(self,path,key,*,enabled=False,clock=lambda:100):
        if type(key)is not bytes or len(key)<32:raise Denied('fixture_key')
        self.key=key;self.enabled=enabled;self.clock=clock
        self.db=sqlite3.connect(path,isolation_level=None,timeout=2)
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript('''CREATE TABLE IF NOT EXISTS runs(
          run_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT NOT NULL,
          identity TEXT NOT NULL UNIQUE, idem TEXT NOT NULL, packet_digest TEXT NOT NULL,
          grant_digest TEXT NOT NULL, packet TEXT NOT NULL, state TEXT NOT NULL,
          sequence INTEGER NOT NULL, result TEXT, UNIQUE(project_id,idem));
        CREATE TABLE IF NOT EXISTS events(run_id TEXT NOT NULL REFERENCES runs(run_id),
          sequence INTEGER NOT NULL, event TEXT NOT NULL, previous_hash TEXT NOT NULL,
          event_hash TEXT NOT NULL, PRIMARY KEY(run_id,sequence));''')
        self.db.row_factory=sqlite3.Row

    def close(self):self.db.close()

    def authority(self,packet,grant,current):
        if self.enabled is not True:raise Denied('feature_disabled')
        packet_check(packet)
        exact(current,['project_id','task_id','state','source_revision','handoff_revision','handoff_hash','execution_identity','external_grant_epoch','synthetic'])
        if current['synthetic']is not True or current['state']!='in_progress':raise Denied('task_not_started')
        if any(current[n]!=packet[n] for n in ['project_id','task_id','source_revision','handoff_revision','handoff_hash','execution_identity']):raise Denied('task_changed')
        exact(grant,['format','audience','origin','grant_id','packet_digest','project_id','task_id','epoch','expires_at','mac'])
        body={k:v for k,v in grant.items()if k!='mac'}
        expected=hmac.new(self.key,canonical(body).encode(),hashlib.sha256).hexdigest()
        if type(grant['mac'])is not str or not hmac.compare_digest(grant['mac'],expected):raise Denied('grant_mac')
        if grant['format']!='gptmax.lab.synthetic-grant.v1' or grant['audience']!='synthetic-broker-only' or grant['origin']!='synthetic_fixture_not_owner_approval':raise Denied('grant_origin')
        token(grant['grant_id'])
        if grant['packet_digest']!=digest(packet) or grant['project_id']!=packet['project_id'] or grant['task_id']!=packet['task_id']:raise Denied('grant_scope')
        if type(grant['expires_at'])is not int or grant['expires_at']<=self.clock():raise Denied('grant_expired')
        if type(grant['epoch'])is not int or type(current['external_grant_epoch'])is not int or grant['epoch']!=current['external_grant_epoch']:raise Denied('grant_revoked')

    def _row(self,run_id,project_id):
        token(project_id)
        row=self.db.execute('SELECT * FROM runs WHERE run_id=? AND project_id=?',(run_id,project_id)).fetchone()
        if row is None:raise Denied('run_denied')
        return dict(row)

    def _event(self,row,name,state,result=None):
        previous=self.db.execute('SELECT event_hash FROM events WHERE run_id=? ORDER BY sequence DESC LIMIT 1',(row['run_id'],)).fetchone()
        seq=row['sequence']+1;prior=previous[0]if previous else '0'*64
        event={'run_id':row['run_id'],'sequence':seq,'event':name,'previous_hash':prior}
        self.db.execute('INSERT INTO events VALUES(?,?,?,?,?)',(row['run_id'],seq,name,prior,digest(event)))
        self.db.execute('UPDATE runs SET state=?,sequence=?,result=? WHERE run_id=?',(state,seq,canonical(result)if result is not None else row['result'],row['run_id']))

    def _atomic(self,action):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            value=action();self.db.execute('COMMIT');return value
        except BaseException:
            self.db.execute('ROLLBACK');raise

    def submit(self,packet,grant,current,idem):
        # Validate all authority before allocating a run or invoking any executor.
        self.authority(packet,grant,current)
        if type(idem)is not str or not re.fullmatch('[A-Za-z0-9_-]{16,80}',idem):raise Denied('idempotency_key')
        def action():
            row=self.db.execute('SELECT * FROM runs WHERE project_id=? AND idem=?',(packet['project_id'],idem)).fetchone()
            if row:
                if row['packet_digest']!=digest(packet)or row['grant_digest']!=digest(grant):raise Denied('idempotency_conflict')
                return dict(row)
            if self.db.execute('SELECT 1 FROM runs WHERE identity=?',(packet['execution_identity'],)).fetchone():raise Denied('execution_identity_replay')
            run_id='syn_run_'+secrets.token_hex(12)
            self.db.execute('INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?,?,?)',(run_id,packet['project_id'],packet['task_id'],packet['execution_identity'],idem,digest(packet),digest(grant),canonical(packet),'queued',0,None))
            row=self._row(run_id,packet['project_id']);self._event(row,'accepted','queued')
            return self._row(run_id,packet['project_id'])
        return self._atomic(action)

    def read(self,run_id,project_id):return self._row(run_id,project_id)

    def checkpoint(self,run_id,project_id):
        def action():
            row=self._row(run_id,project_id)
            if row['state']!='queued':raise Denied('checkpoint_transition')
            self._event(row,'checkpointed','checkpointed');row=self._row(run_id,project_id)
            body={k:row[k]for k in ['run_id','project_id','task_id','identity','packet_digest','grant_digest','sequence']}
            body['format']='gptmax.lab.broker-checkpoint.v1'
            return {**body,'mac':hmac.new(self.key,canonical(body).encode(),hashlib.sha256).hexdigest()}
        return self._atomic(action)

    def begin(self,packet,grant,current,checkpoint):
        self.authority(packet,grant,current)
        exact(checkpoint,['format','run_id','project_id','task_id','identity','packet_digest','grant_digest','sequence','mac'])
        body={k:v for k,v in checkpoint.items()if k!='mac'}
        if type(checkpoint['mac'])is not str or not hmac.compare_digest(checkpoint['mac'],hmac.new(self.key,canonical(body).encode(),hashlib.sha256).hexdigest()):raise Denied('checkpoint_mac')
        if checkpoint['format']!='gptmax.lab.broker-checkpoint.v1':raise Denied('checkpoint_format')
        def action():
            row=self._row(checkpoint['run_id'],packet['project_id'])
            if row['state']!='checkpointed' or any(checkpoint[n]!=row[n]for n in ['run_id','project_id','task_id','identity','packet_digest','grant_digest','sequence']):raise Denied('checkpoint_replay_or_scope')
            if row['packet_digest']!=digest(packet)or row['grant_digest']!=digest(grant):raise Denied('checkpoint_input_changed')
            self._event(row,'executor_started','running');return self._row(row['run_id'],packet['project_id'])
        return self._atomic(action)

    def cancel(self,run_id,project_id):
        # A host must still be able to stop an existing run after disabling new execution.
        def action():
            row=self._row(run_id,project_id)
            if row['state']=='cancelled':return row
            if row['state']in['succeeded','failed','timed_out']:raise Denied('terminal_run')
            self._event(row,'cancelled','cancelled');return self._row(run_id,project_id)
        return self._atomic(action)

    def fail(self,run_id,project_id,code):
        if code not in ['failed','timed_out']:raise Denied('error_code')
        def action():
            row=self._row(run_id,project_id)
            if row['state']!='running':raise Denied('terminal_run')
            self._event(row,code,code);return self._row(run_id,project_id)
        return self._atomic(action)

    def finish(self,packet,grant,current,run_id,candidate):
        self.authority(packet,grant,current)
        exact(candidate,['format','project_id','task_id','execution_identity','material_id','output_sha256','input_bytes','sdk_runtime_executed','provider_calls'])
        if candidate['format']!='gptmax.lab.bridge-candidate.v1' or any(candidate[n]!=packet[n]for n in ['project_id','task_id','execution_identity']):raise Denied('result_scope')
        if candidate['material_id']!=packet['material']['material_id']or candidate['output_sha256']!=packet['material']['sha256']or type(candidate['input_bytes'])is not int or candidate['input_bytes']!=len(packet['material']['text'].encode()):raise Denied('result_integrity')
        if candidate['sdk_runtime_executed']is not True or type(candidate['provider_calls'])is not int or candidate['provider_calls']!=0:raise Denied('result_profile')
        # Labels alone do not prove SDK execution; a real CI run with source identity is also required.
        def action():
            row=self._row(run_id,packet['project_id'])
            if row['state']!='running' or row['packet_digest']!=digest(packet)or row['grant_digest']!=digest(grant):raise Denied('late_or_foreign_result')
            result={'format':'gptmax.lab.bridge-receipt.v1','run_id':run_id,'project_id':packet['project_id'],'task_id':packet['task_id'],'source_revision':packet['source_revision'],'handoff_revision':packet['handoff_revision'],'handoff_hash':packet['handoff_hash'],'execution_identity':packet['execution_identity'],'candidate_hash':digest(candidate),'execution_claim':'requires_matching_real_SDK_CI_proof','production_task_transition':False}
            result['record_hash']=digest(result);self._event(row,'candidate_checked','succeeded',result);return result
        return self._atomic(action)

    def journal(self,run_id,project_id):
        self._row(run_id,project_id)
        return [dict(x)for x in self.db.execute('SELECT * FROM events WHERE run_id=? ORDER BY sequence',(run_id,))]
