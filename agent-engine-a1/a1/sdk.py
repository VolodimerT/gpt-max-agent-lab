"""Exact checked SDK source import; no default model, provider or fallback."""
import hashlib
import importlib
import importlib.metadata
import json
import os
from pathlib import Path
import sys
from .contracts import Denied, SDK_COMMIT, digest

ROOT = Path(__file__).resolve().parents[1]


def source_hash():
    files = [p for p in (ROOT / 'a1').glob('*.py')] + [ROOT / 'requirements.lock', ROOT / 'sdk-source.json']
    return digest({str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(files)})


def load_sdk():
    if sys.version_info[:3] != (3, 12, 14) or sys.platform != 'linux':
        raise Denied('SDK BLOCKED: supported laboratory runtime is Linux/Python 3.12.14')
    root = Path(os.environ.get('A1_SDK_ROOT', '/nonexistent')).resolve()
    manifest = json.loads((ROOT / 'sdk-source.json').read_text())
    if manifest['commit'] != SDK_COMMIT:
        raise Denied('sdk_pin')
    src = root / 'src' / 'agents'
    if not src.is_dir():
        raise Denied('SDK BLOCKED: pinned SDK source unavailable')
    actual = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
              for p in src.rglob('*') if p.is_file() and p.suffix in {'.py', '.typed'}}
    if actual != manifest['files'] or any(p.is_symlink() for p in src.rglob('*')):
        raise Denied('SDK BLOCKED: source mismatch')
    # The lock deliberately excludes the source SDK itself; validate installed closure versions.
    import re
    for name, version in re.findall(r'^([a-zA-Z0-9_-]+)==([^ ;\\\n]+)', (ROOT / 'requirements.lock').read_text(), re.M):
        if name in {'colorama', 'exceptiongroup', 'httpx2-jsfetch', 'pywin32'}:
            continue  # inactive lock markers on pinned Linux/Python 3.12
        try:
            if importlib.metadata.version(name) != version:
                raise Denied('SDK BLOCKED: dependency version mismatch:' + name)
        except importlib.metadata.PackageNotFoundError as exc:
            raise Denied('SDK BLOCKED: dependency missing:' + name) from exc
    sys.path.insert(0, str(root / 'src'))
    agents = importlib.import_module('agents')
    if Path(agents.__file__).resolve() != src / '__init__.py':
        raise Denied('SDK BLOCKED: import origin')
    if importlib.import_module('agents.version').__version__ != '0.24.0':
        raise Denied('SDK BLOCKED: version')
    agents.set_tracing_disabled(True)
    return agents
