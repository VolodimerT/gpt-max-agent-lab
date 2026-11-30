"""Run with the compiled Recovery.kt jar and org.json jar as the two arguments."""
import http.server
import json
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import threading


class Fixture(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        record = (self.path, self.headers['Idempotency-Key'],
                  self.rfile.read(int(self.headers['Content-Length'])))
        self.server.requests.append(record)
        if len(self.server.requests) == 1:
            self.connection.shutdown(socket.SHUT_RDWR)
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"revision":4}')


with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
                    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
                    '-days', '1', '-keyout', root/'key', '-out', root/'cert'],
                   check=True, stderr=subprocess.DEVNULL)
    subprocess.run(['keytool', '-importcert', '-noprompt', '-alias', 'local',
                    '-keystore', root/'trust', '-storepass', 'changeit', '-file', root/'cert'], check=True)
    with http.server.HTTPServer(('127.0.0.1', 0), Fixture) as server:
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        tls.load_cert_chain(root/'cert', root/'key')
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        server.requests = []
        threading.Thread(target=server.serve_forever, daemon=True).start()
        cmd = ['java', '-Djavax.net.ssl.trustStore='+str(root/'trust'),
               '-Djavax.net.ssl.trustStorePassword=changeit', '-cp', ':'.join(sys.argv[1:]),
               'lab.h3.RecoveryKt', str(server.server_port), str(root/'pending')]
        first = subprocess.run(cmd, capture_output=True)
        assert first.returncode and len(server.requests) == 1, 'first ACK must be lost'
        subprocess.run(cmd, check=True)
        assert len(server.requests) == 2 and server.requests[0] == server.requests[1]
        path, key, payload = server.requests[0]
        assert path.endswith('/test-mission/cancel') and json.loads(payload) == {'revision': 3}
        assert json.loads((root/'pending').read_text())['key'] == key
        server.shutdown()
        print('PASS lost HTTPS response, new JVM, identical path, receipt key and body')
