import {DatabaseSync} from 'node:sqlite';
import {canonical,sha,must} from './contract.mjs';
// All CAS transitions and their hash-linked events commit together, one SQLite file.
export class Store {
 constructor(path){
  this.db=new DatabaseSync(path,{timeout:5000});
  this.db.exec(`PRAGMA recursive_triggers=ON;PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
   CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY, identity TEXT UNIQUE NOT NULL, request_key TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, entry_id TEXT NOT NULL, body TEXT NOT NULL, previous TEXT NOT NULL, hash TEXT NOT NULL);
   CREATE TRIGGER IF NOT EXISTS immutable_event_update BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT,'immutable_event'); END;
   CREATE TRIGGER IF NOT EXISTS immutable_event_delete BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT,'immutable_event'); END;`);
  this.db.exec(`CREATE TRIGGER IF NOT EXISTS events_no_replace BEFORE INSERT ON events WHEN EXISTS(SELECT 1 FROM events WHERE seq=NEW.seq) BEGIN SELECT RAISE(ABORT,'immutable_event'); END;
   CREATE TRIGGER IF NOT EXISTS entries_no_replace BEFORE INSERT ON entries WHEN EXISTS(SELECT 1 FROM entries WHERE id=NEW.id OR identity=NEW.identity OR request_key=NEW.request_key) BEGIN SELECT RAISE(ABORT,'immutable_entry_identity'); END;
   CREATE TRIGGER IF NOT EXISTS entries_identity_update BEFORE UPDATE ON entries WHEN NEW.id IS NOT OLD.id OR NEW.identity IS NOT OLD.identity OR NEW.request_key IS NOT OLD.request_key BEGIN SELECT RAISE(ABORT,'immutable_entry_identity'); END;`);
  this.verifyJournal();
 }
 close(){this.db.close();}
 get(id){const r=this.db.prepare('SELECT data FROM entries WHERE id=?').get(id);return r?JSON.parse(r.data):null;}
 byRequest(key){const r=this.db.prepare('SELECT data FROM entries WHERE request_key=?').get(key);return r?JSON.parse(r.data):null;}
 all(){return this.db.prepare('SELECT data FROM entries').all().map(r=>JSON.parse(r.data));}
 transaction(fn){this.db.exec('BEGIN IMMEDIATE');try{const out=fn();this.db.exec('COMMIT');return out;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 insert(id,identity,key,data){this.db.prepare('INSERT INTO entries VALUES(?,?,?,?)').run(id,identity,key,canonical(data));}
 save(id,data){must(this.db.prepare('UPDATE entries SET data=? WHERE id=?').run(canonical(data),id).changes===1,'missing_entry');}
 event(id,event,details={}){
  const last=this.db.prepare('SELECT seq,hash FROM events ORDER BY seq DESC LIMIT 1').get();
  const body=canonical({sequence:(last?.seq??0)+1,entry_id:id,event,...details}),previous=last?.hash??'0'.repeat(64),hash=sha(previous+'\n'+body);
  this.db.prepare('INSERT INTO events VALUES(?,?,?,?,?)').run((last?.seq??0)+1,id,body,previous,hash);return hash;
 }
 journal(id){return this.db.prepare('SELECT * FROM events WHERE entry_id=? ORDER BY seq').all(id);}
 verifyJournal(){let previous='0'.repeat(64),sequence=0;for(const e of this.db.prepare('SELECT * FROM events ORDER BY seq').all()){must(e.seq===++sequence&&e.previous===previous&&e.hash===sha(previous+'\n'+e.body),'journal_integrity');previous=e.hash;}return previous;}
}
