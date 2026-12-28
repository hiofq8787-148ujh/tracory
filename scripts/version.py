"""Update source version and configuration together. Run cargo check to refresh the lock file."""
from pathlib import Path
import sys,re,json
version=sys.argv[1]
assert re.fullmatch(r'\d+\.\d+\.\d+',version)
for name in ('package.json','native/tauri.conf.json'):
    p=Path(name)
    obj=json.loads(p.read_text())
    obj['version']=version
    p.write_text(json.dumps(obj,indent=2,ensure_ascii=False)+'\n')
for name,pattern,new in [('ui/core.js',r"const VERSION\s*=\s*'[0-9.]+'","const VERSION = '"+version+"'"),('native/Cargo.toml','version = "[0-9.]+"','version = "'+version+'"')]:
    p=Path(name)
    body,n=re.subn(pattern,new,p.read_text(),count=1)
    assert n==1
    p.write_text(body)

