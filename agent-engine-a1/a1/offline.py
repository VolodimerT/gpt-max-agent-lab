"""Defense in depth for trusted laboratory code, not a hostile-code OS sandbox."""
from contextlib import contextmanager
from contextvars import ContextVar
import sys

_guard = ContextVar('a1_offline_guard', default=None)


def _audit(event, args):
    attempts = _guard.get()
    if attempts is None:
        return
    if (event in {'socket.connect', 'socket.connect_ex', 'socket.getaddrinfo',
                  'socket.gethostbyname', 'socket.gethostbyaddr', 'subprocess.Popen',
                  'os.system', 'os.posix_spawn'} or
            event == 'socket.__new__' and len(args) > 1 and args[1] in {2, 10}):
        attempts.append(event)
        raise PermissionError('a1_offline_boundary')


sys.addaudithook(_audit)


@contextmanager
def offline():
    attempts = []
    token = _guard.set(attempts)
    try:
        yield attempts
    finally:
        _guard.reset(token)
        if attempts:
            raise PermissionError('a1_offline_attempt_denied')
