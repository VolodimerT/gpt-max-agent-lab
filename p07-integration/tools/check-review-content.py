#!/usr/bin/env python3
"""Reject serialized private PEMs/runtime data in a source review payload, including nested ZIPs."""
import io, json, pathlib, re, subprocess, zipfile
root=pathlib.Path(__file__).resolve().parent.parent
repo=root.parent
paths=subprocess.check_output(['git','ls-files','--cached','p07-integration','p06-security-fixes'],cwd=repo,text=True).splitlines()
count=0
def inspect(name,data):
    global count
    count+=1
    # Source code may mention PEM delimiters; actual PEM blocks start on their own line.
    if re.search(rb'(?m)^-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----\r?$',data):
        raise SystemExit('serialized private PEM:'+name)
    if re.search(r'(?:^|/)(?:\.env(?:\..*)?|[^/]+\.(?:sqlite|sqlite3|db|key))$',name):
        raise SystemExit('runtime data or credential file:'+name)
    if data.startswith(b'PK\x03\x04'):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for info in z.infolist():
                if not info.is_dir():inspect(name+'!'+info.filename,z.read(info))
for name in paths:
    if name.startswith('p07-integration/review/'):continue
    p=repo/name
    if p.is_symlink():raise SystemExit('tracked symlink:'+name)
    if p.is_file():inspect(name,p.read_bytes())
print(json.dumps({'status':'PASS_REVIEW_CONTENT_SCREEN','source_and_nested_archive_entries':count,
 'serialized_private_PEMs':0,'runtime_db_or_credential_files':0,
 'scope':'bounded source/artifact screen; synthetic credential strings and public test roots are intentional; not proof against arbitrary unknown sensitive text'}))
