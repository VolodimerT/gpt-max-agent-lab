"""Shell orchestration regression; Docker/DB are test doubles, not stack QA."""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import unittest


class RestoreInput(unittest.TestCase):
    def test_restore_stops_when_process_preflight_fails(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            (work / 'database.dump').write_bytes(b'LAB')
            (work / 'images.json').write_text('{}')
            with tarfile.open(work / 'runtime.tar', 'w') as archive:
                archive.addfile(tarfile.TarInfo('tasks/fixture'))
            (work / 'SHA256.json').write_text(json.dumps({
                name: hashlib.sha256((work / name).read_bytes()).hexdigest()
                for name in ('database.dump', 'runtime.tar', 'images.json')
            }))
            fake = work / 'docker'
            fake.write_text("""#!/bin/sh
case " $* " in
  *' ps '*) exit 17 ;;
  *'SELECT count(*)'*) echo 0 ;;
  *'pg_restore'*) touch "$H25_RESTORE_MARKER" ;;
esac
""")
            fake.chmod(0o700)
            marker = work / 'restore-called'
            environment = dict(os.environ, PATH=str(work) + os.pathsep + os.environ['PATH'],
                               H25_RESTORE_MARKER=str(marker))
            result = subprocess.run(['sh', str(root / 'scripts/restore.sh'), str(work), '--empty-lab-target'],
                                    env=environment, capture_output=True, timeout=15)
            self.assertEqual(result.returncode, 17, result.stderr.decode())
            self.assertFalse(marker.exists())

    def test_restore_reads_verified_staging_dump_after_source_changes(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            backup = work / 'backup'
            backup.mkdir(mode=0o700)
            original = b'ORIGINAL-SYNTHETIC-DUMP'
            (backup / 'database.dump').write_bytes(original)
            (backup / 'images.json').write_text('{}')
            with tarfile.open(backup / 'runtime.tar', 'w') as archive:
                entry = tarfile.TarInfo('tasks/fixture')
                entry.size = 2
                archive.addfile(entry, io.BytesIO(b'ok'))
            (backup / 'SHA256.json').write_text(json.dumps({
                name: hashlib.sha256((backup / name).read_bytes()).hexdigest()
                for name in ('database.dump', 'runtime.tar', 'images.json')
            }))
            binary = work / 'bin'
            binary.mkdir()
            fake = binary / 'docker'
            fake.write_text('''#!/usr/bin/env python3
import os,sys
from pathlib import Path
args=sys.argv[1:]
if 'ps' in args:
 Path(os.environ['H25_BACKUP'],'database.dump').write_bytes(b'CHANGED-AFTER-VALIDATION')
elif any('SELECT count(*)' in item for item in args):
 print(0)
elif any('pg_restore' in item for item in args):
 Path(os.environ['H25_CAPTURE']).write_bytes(sys.stdin.buffer.read())
 Path(os.environ['H25_CAPTURE'] + '.argv').write_text(' '.join(args))
''')
            fake.chmod(0o700)
            capture = work / 'restored.bin'
            environment = os.environ.copy()
            environment.update(PATH=str(binary)+os.pathsep+environment['PATH'],
                               H25_BACKUP=str(backup), H25_CAPTURE=str(capture))
            result = subprocess.run(['sh', str(root/'scripts/restore.sh'), str(backup), '--empty-lab-target'],
                                    env=environment, capture_output=True, timeout=15)
            self.assertEqual(result.returncode, 0, result.stderr.decode())
            self.assertEqual(capture.read_bytes(), original,
                             'pg_restore must consume the validated staging copy')
            self.assertIn('--single-transaction', capture.with_suffix('.bin.argv').read_text(),
                          'a failed SQL restore must roll back objects it already restored')
            self.assertEqual((backup/'database.dump').read_bytes(), b'CHANGED-AFTER-VALIDATION')


if __name__ == '__main__':
    unittest.main()
