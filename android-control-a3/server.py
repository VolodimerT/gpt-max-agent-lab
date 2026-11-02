"""Loopback-only lab host for the existing /agent and /max route overlay."""
import argparse,json,secrets,subprocess,threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from control import Control,Refused
ROOT=Path(__file__).parent

def serve(database,port,synthetic_executor=False):
 from lab_executor import LabExecutor
 monitor=LabExecutor(str(database)+'.lab')
 executor=monitor if synthetic_executor else None
 control=Control(database,lab_executor=executor,lab_monitor=monitor);session=secrets.token_urlsafe(32);csrf=secrets.token_urlsafe(32);lock=threading.Lock()
 class Handler(BaseHTTPRequestHandler):
  def log_message(self,*args):pass
  def send(self,status,body,kind='application/json',cookie=False):
   self.send_response(status);self.send_header('Content-Type',kind);self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
   if cookie:self.send_header('Set-Cookie','lab_session='+session+'; HttpOnly; SameSite=Strict; Path=/')
   self.end_headers();self.wfile.write(body.encode())
  def valid_host(self):return self.headers.get('Host')=='127.0.0.1:'+str(self.server.server_port)
  def authenticated(self):return 'lab_session='+session in self.headers.get('Cookie','').split('; ')
  def do_GET(self):
   if not self.valid_host():return self.send(403,'{"error":"host"}')
   if self.path in ('/agent','/max'):
    html=subprocess.check_output(['node',str(ROOT/'panel.mjs')],text=True,timeout=5);return self.send(200,html,'text/html; charset=utf-8',True)
   if not self.authenticated():return self.send(403,'{"error":"session"}')
   if self.path=='/session':return self.send(200,json.dumps({'csrf':csrf,'mode':'LAB / SIMULATED'}))
   if self.path=='/control.js':return self.send(200,(ROOT/'control.js').read_text(),'text/javascript')
   self.send(404,'{}')
  def do_POST(self):
   if not self.valid_host() or not self.authenticated():return self.send(403,'{"error":"session"}')
   origin=self.headers.get('Origin');valid=origin=='http://127.0.0.1:'+str(self.server.server_port) and secrets.compare_digest(self.headers.get('X-CSRF',''),csrf)
   try:
    size=int(self.headers.get('Content-Length','0'))
    if not 0<size<=8192:raise Refused('body_limit',413)
    if not valid:raise Refused('csrf',403)
    args=json.loads(self.rfile.read(size));operation=self.path.removeprefix('/api/')
    with lock:result=control.call(operation,args,csrf_valid=valid)
    self.send(200,json.dumps(result))
   except Refused as e:self.send(e.status,json.dumps({'error':e.code}))
   except (ValueError,TypeError,KeyError):self.send(400,'{"error":"invalid_request"}')
 server=ThreadingHTTPServer(('127.0.0.1',port),Handler);print('LAB http://127.0.0.1:'+str(server.server_port)+'/agent',flush=True);server.serve_forever()
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--database',type=Path,required=True);p.add_argument('--port',type=int,default=8765);p.add_argument('--synthetic-executor',action='store_true');a=p.parse_args();serve(a.database,a.port,a.synthetic_executor)
