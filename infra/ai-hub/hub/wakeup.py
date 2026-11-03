"""Optional Redis wakeup; PostgreSQL always remains queue authority."""
import os
import socket
from pathlib import Path

def notify():
    try:
        credential=Path(os.environ['REDIS_PASSWORD_FILE']).read_text().strip().encode()
        def frame(*args):
            return b'*'+str(len(args)).encode()+b'\r\n'+b''.join(b'$'+str(len(a)).encode()+b'\r\n'+a+b'\r\n' for a in args)
        with socket.create_connection(('redis',6379),timeout=.2) as s:
            s.sendall(frame(b'AUTH',credential))
            if s.recv(100)!=b'+OK\r\n':return False
            s.sendall(frame(b'PUBLISH',b'hub_wakeup',b'queued'))
            return s.recv(100).startswith(b':')
    except (OSError,KeyError):return False
