import os
import signal
import time
import uuid
from pathlib import Path
from .service import Hub

def main():
    stop=False
    def halt(*_):
        nonlocal stop
        stop=True
    signal.signal(signal.SIGTERM,halt)
    signal.signal(signal.SIGINT,halt)
    hub=Hub();worker=uuid.uuid4().hex
    while not stop:
        Path('/tmp/worker-heartbeat').touch()
        try:
            job=hub.claim(worker)
            if job:hub.execute(job)
            else:time.sleep(.3)
        except Exception:
            # No raw error, SQL, provider body, goal, token or exception traceback.
            print('{"event":"worker_dependency_failure"}',flush=True)
            time.sleep(1)

if __name__=='__main__':main()
