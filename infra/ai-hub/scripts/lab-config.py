"""Create fresh DISPOSABLE local LAB credentials. Not owner authority/production setup."""
import hashlib
import json
import os
import secrets
import sys
from pathlib import Path

root=Path(sys.argv[1]).resolve()
root.mkdir(mode=0o700,parents=True,exist_ok=False)
def private(name,value):
    p=root/name;p.write_text(value);p.chmod(0o444)
    return str(p)
owner=secrets.token_hex(32);other=secrets.token_hex(32)
auth=private('auth.json',json.dumps({'principals':[
    {'actor':'lab-owner','projects':['lab'],'token_sha256':hashlib.sha256(owner.encode()).hexdigest()},
    {'actor':'lab-other','projects':['other'],'token_sha256':hashlib.sha256(other.encode()).hexdigest()}]}))
private('owner-token',owner);private('other-token',other)
variables={'COMPOSE_PROJECT_NAME':'gptmax-h1-lab','HUB_PORT':'8443','HUB_AUTH_FILE':auth,
           'HUB_DB_PASSWORD_FILE':private('db-app',secrets.token_hex(32)),
           'HUB_DB_ADMIN_PASSWORD_FILE':private('db-admin',secrets.token_hex(32)),
           'HUB_REDIS_PASSWORD_FILE':private('redis',secrets.token_hex(32))}
(root/'compose.env').write_text(''.join(k+'='+v+'\n' for k,v in variables.items()))
(root/'compose.env').chmod(0o600)
print('Created isolated LAB config; no owner grants, provider keys or production authority.')
