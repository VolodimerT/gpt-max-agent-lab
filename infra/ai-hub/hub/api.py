import json
import os
import re
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from a1.contracts import Denied, ensure_safe
from .db import connect
from .policy import authenticate, bounded_id
from .service import Hub

class Handler(BaseHTTPRequestHandler):
    server_version='GPTMAX-H1'
    def setup(self):
        super().setup();self.connection.settimeout(5)
    def log_message(self,*args):pass
    def send(self,status,data):
        body=json.dumps(data,separators=(',',':')).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers();self.wfile.write(body)
    def do_GET(self):self.handle_api(False)
    def do_POST(self):self.handle_api(True)
    def handle_api(self,mutation):
        try:
            if not mutation and self.path=='/healthz':return self.send(200,{'alive':True})
            if not mutation and self.path=='/readyz':
                with connect() as db:db.execute('SELECT 1 FROM hub.jobs LIMIT 1')
                return self.send(200,{'database':'ready','execution':'SECURITY_HOLD'})
            if not mutation and self.path=='/metrics':
                actor=authenticate(self.headers.get('Authorization'),os.environ['AUTH_FILE'],'lab')
                with connect() as db:
                    rows=db.execute('SELECT state,count(*) AS n FROM hub.jobs WHERE project=%s AND actor=%s GROUP BY state',('lab',actor)).fetchall()
                return self.send(200,{'jobs':{r['state']:r['n'] for r in rows},'provider_cost_microusd':0})
            match=re.fullmatch(r'/v1/projects/([a-zA-Z0-9_-]{1,64})/missions(?:/([0-9a-f]{32})(?:/(approve|run|cancel))?)?',self.path)
            memory = re.fullmatch(r'/v1/projects/([a-zA-Z0-9_-]{1,64})/memory/search', self.path) if mutation else None
            if memory:
                project, mid, action = memory[1], None, None
            elif match:
                project, mid, action = match.groups()
            else:
                raise Denied('route_not_allowed')
            actor=authenticate(self.headers.get('Authorization'),os.environ['AUTH_FILE'],project)
            if mutation:
                # Bearer-only; no ambient cookie auth, no CORS, no automatic sessions.
                if self.headers.get('X-Hub-Intent')!='1':raise Denied('csrf_intent_required')
                origin=self.headers.get('Origin')
                if origin and origin!=os.environ.get('ALLOWED_ORIGIN','https://localhost:8443'):raise Denied('origin_forbidden')
                lengths=self.headers.get_all('Content-Length') or []
                if len(lengths)!=1 or self.headers.get('Transfer-Encoding'):raise Denied('invalid_body')
                try:length=int(lengths[0])
                except ValueError:raise Denied('invalid_body') from None
                if not 0<length<=16384:raise Denied('body_limit')
                if self.headers.get('Content-Type')!='application/json':raise Denied('content_type')
                body=self.rfile.read(length)
                if len(body)!=length:raise Denied('invalid_body')
                try:data=json.loads(body)
                except (ValueError,RecursionError):raise Denied('invalid_json') from None
                ensure_safe(data)
                if memory:
                    return self.send(200, Hub().search_memory(project, actor, data))
                idem=bounded_id(self.headers.get('Idempotency-Key'))
                result=Hub().action(project,actor,mid,action,idem,data) if mid and action else Hub().create(project,actor,idem,data) if not mid else None
                if result is None:raise Denied('route_not_allowed')
            else:
                if not mid or action:raise Denied('route_not_allowed')
                result=Hub().get(project,actor,mid)
            self.send(200,result)
        except Denied as error:
            code=str(error)
            status=401 if code=='unauthorized' else 403 if code in {'mission_forbidden','project_forbidden','origin_forbidden','csrf_intent_required','security_hold'} else 409 if code in {'idempotency_conflict','revision_conflict','engine_source_drift','adapter_source_drift','plan_binding_changed','evidence_integrity','run_state'} else 400
            self.send(status,{'error':code})
        except Exception:
            self.send(503,{'error':'dependency_unavailable_or_quarantined'})

class Server(ThreadingHTTPServer):
    daemon_threads=True
    request_queue_size=16
    # Bound the number of idle/slow client threads.
    def __init__(self,*args):
        import threading
        self.slots=threading.BoundedSemaphore(32)
        super().__init__(*args)
    def process_request(self,request,address):
        if not self.slots.acquire(False):request.close();return
        try:super().process_request(request,address)
        except Exception:self.slots.release();raise
    def process_request_thread(self,request,address):
        try:super().process_request_thread(request,address)
        finally:self.slots.release()

if __name__=='__main__':Server(('0.0.0.0',8080),Handler).serve_forever()
