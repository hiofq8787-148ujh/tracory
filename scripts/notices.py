"""Collect redistributable notices from the exact locked target dependencies."""
import os, re, subprocess
from pathlib import Path
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[1]
VENDOR = ROOT/'docs'/'third-party'

def cargo_dir():
    return Path(os.environ.get('CARGO_HOME',Path.home()/'.cargo'))/'registry'/'src'

def crate_path(name):
    matches = list(cargo_dir().glob('*/'+name))
    if len(matches)!=1:
        raise RuntimeError('Expected one locked registry copy of '+name)
    return matches[0]

def dependency_list(targets):
    entries=set()
    for target in targets:
        output=subprocess.check_output(['cargo','tree','--locked','--offline','--target',target,
            '-e','normal','--prefix','none','--format','{p}|{l}'],cwd=ROOT/'native',text=True,encoding='utf-8')
        for line in output.splitlines():
            if line.startswith('research-routes '):
                continue
            info,license_id=line.replace(' (*)','').split('|')
            name,version=info.split()[:2]
            if not re.fullmatch(r'[\w-]+',name) or not re.fullmatch(r'v[\w.+-]+',version):
                raise RuntimeError('Unrecognized dependency')
            entries.add((name,version[1:],license_id))
    return sorted(entries)

def texts(name,version):
    root=crate_path(name+'-'+version)
    files=sorted(f for f in root.iterdir() if re.match(r'^(licen[cs]e|copying|notice|copyright)',f.name,re.I) and f.is_file())
    if not files:
        if name in ('block2','dispatch2') or name.startswith('objc2'):
            files=[VENDOR/'objc2-LICENSE.txt',VENDOR/'objc2-MIT.txt']
        elif name.startswith('webview2-com'):
            files=[VENDOR/'webview2-rs-LICENSE.txt']
        elif name=='selectors':
            files=[VENDOR/'MPL-2.0.txt']
        else:
            files=[VENDOR/(name+'-LICENSE.txt')]
    return [file.read_text(encoding='utf-8-sig').strip() for file in files]

def generate(targets,out):
    entries=dependency_list(targets)
    docs=defaultdict(list)
    parts=['Research Routes · Apache-2.0', (ROOT/'LICENSE').read_text(encoding='utf-8').strip(),
           'Research Routes · Third-party notices',
           'The following Rust components are used unmodified. Versioned source links are provided for each package. Feed data and user projects are not distributed here.']
    for name,v,lic in entries:
        ref=name+' '+v
        parts.append(f'{ref} · {lic}\nhttps://crates.io/crates/{name}/{v}')
        for body in texts(name,v):
            docs[body].append(ref)
    for file in sorted((ROOT/'ui'/'vendor').glob('*-LICENSE.txt')):
        docs[file.read_text(encoding='utf-8-sig').strip()].append(file.name.split('-LICENSE')[0])
    if any('windows' in t for t in targets):
        for name in ('LICENSE','NOTICE'):
            docs[(VENDOR/('WebView2-'+name+'.txt')).read_text(encoding='utf-8-sig').strip()].append('Microsoft WebView2 SDK 1.0.3800.47')
        parts.append('Microsoft Edge WebView2 Evergreen Bootstrapper · https://developer.microsoft.com/microsoft-edge/webview2/')
    for body,users in docs.items():
        if not body:
            raise RuntimeError('Empty notice for '+repr(users))
        parts.extend(['='*64+'\n'+', '.join(users),body])
    out.write_text('\n\n'.join(parts)+'\n',encoding='utf-8')
    print('Notices:',len(entries),'Rust packages and',len(docs),'notice texts.')
