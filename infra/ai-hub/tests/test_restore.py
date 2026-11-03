import hashlib
import io
import json
import tarfile
import tempfile
import unittest
from pathlib import Path
from hub.restore import validate_archive, extract

class RestoreSafety(unittest.TestCase):
    def fixture(self,root,name='tasks/ok.txt',kind=tarfile.REGTYPE):
        with tarfile.open(root/'runtime.tar','w') as t:
            entry=tarfile.TarInfo(name);entry.type=kind
            if kind==tarfile.REGTYPE:
                entry.size=2;t.addfile(entry,io.BytesIO(b'ok'))
            else:entry.linkname='/outside';t.addfile(entry)
        (root/'database.dump').write_bytes(b'synthetic-not-a-real-dump')
        (root/'images.json').write_text('{}')
        self.manifest(root)
    def manifest(self,root):
        (root/'SHA256.json').write_text(json.dumps({n:hashlib.sha256((root/n).read_bytes()).hexdigest() for n in ['runtime.tar','database.dump','images.json']}))
    def test_valid_and_nonempty_target_denial(self):
        with tempfile.TemporaryDirectory() as p:
            root=Path(p);self.fixture(root);validate_archive(root)
            state=root/'state';state.mkdir();extract(root,state)
            self.assertEqual((state/'tasks/ok.txt').read_text(),'ok')
            with self.assertRaisesRegex(ValueError,'not_empty'):extract(root,state)
    def test_modified_backup_rejected(self):
        with tempfile.TemporaryDirectory() as p:
            root=Path(p);self.fixture(root);(root/'database.dump').write_bytes(b'modified')
            with self.assertRaisesRegex(ValueError,'checksum'):validate_archive(root)
    def test_path_escape_and_links_rejected(self):
        for path,kind in [('tasks/../../escape',tarfile.REGTYPE),('/absolute',tarfile.REGTYPE),('tasks/link',tarfile.SYMTYPE),('tasks/link',tarfile.LNKTYPE)]:
            with self.subTest(path=path,kind=kind),tempfile.TemporaryDirectory() as p:
                root=Path(p);self.fixture(root,path,kind)
                with self.assertRaisesRegex(ValueError,'unsafe_archive'):validate_archive(root)

if __name__=='__main__':unittest.main()
