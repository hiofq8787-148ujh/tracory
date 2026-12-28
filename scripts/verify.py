"""Check local review builds on a Mac without installing either product."""
import argparse,hashlib,os,plistlib,platform,struct,subprocess,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from package import ROOT,CONFIG,VERSION,NAME,BIN,BOOT_NAME,BOOT_SHA,DLL_SHA,verify,call

def require(value,msg):
    if not value:raise RuntimeError(msg)

def pe(file,machine,subsystem=2):
    data=file.read_bytes()
    pos=struct.unpack_from('<I',data,0x3c)[0]
    require(data[:2]==b'MZ' and data[pos:pos+4]==b'PE\0\0','Bad PE file')
    require(struct.unpack_from('<H',data,pos+4)[0]==machine,'Wrong CPU')
    if subsystem:require(struct.unpack_from('<H',data,pos+24+68)[0]==subsystem,'Wrong subsystem')
    return data

def scan(root):
    paths=[p for p in root.rglob('*') if p.is_file() and not p.is_symlink()]
    markers=[str(Path.home()),'/.ssh/id_rsa','/Library/Application Support/Research Routes/workspace.json']
    for file in paths:
        require(file.name not in {'workspace.json','previous.json','connections.json','.env','.git','workspace.lock'},'Unexpected workspace file')
        data=file.read_bytes()
        for m in markers:
            if len(m)>2:
                require(all(m.encode(enc) not in data for enc in ('utf-8','utf-16le')),'Build environment in '+file.name)
    print('Inventory and local path checks passed:',len(paths),'files')

def check_mac(dmg,tmp):
    mount=tmp/'volume'
    mount.mkdir()
    call('hdiutil','verify','-quiet',dmg)
    call('hdiutil','attach','-quiet','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,dmg)
    try:
        app=mount/(NAME+'.app')
        exe=app/'Contents/MacOS'/BIN
        meta=plistlib.loads((app/'Contents/Info.plist').read_bytes())
        require(meta['CFBundleShortVersionString']==VERSION and meta['CFBundleIdentifier']==CONFIG['identifier'],'Wrong app identity')
        require((mount/'Applications').is_symlink() and os.readlink(mount/'Applications')=='/Applications','Broken install target')
        require((mount/'Read Me.txt').is_file(),'Missing guide')
        call('codesign','--verify','--strict','--deep','--all-architectures',app)
        call('lipo',exe,'-verify_arch','arm64','x86_64')
        for arch in ('arm64','x86_64'):
            libs=subprocess.check_output(['otool','-arch',arch,'-L',exe],text=True)
            require(all(row.strip().startswith(('/System/Library/','/usr/lib/')) for row in libs.splitlines() if row.startswith('\t')),'External dependency')
            versions=subprocess.check_output(['otool','-arch',arch,'-l',exe],text=True)
            require('minos 13.0' in versions,'Wrong deployment target')
        scan(app)
        result=subprocess.run([exe,'--self-check'],capture_output=True,timeout=50)
        require(result.returncode==0 and b'self-check: OK' in result.stdout,'Packaged app self-check failed: '+result.stderr.decode(errors='replace')[-300:])
        print('macOS startup, IPC, storage, graph and formula rendering passed on',platform.machine())
    finally:
        call('hdiutil','detach','-quiet',mount)

def check_windows(exe,tmp,args):
    pe(exe,0x14c)
    unpack=tmp/'unpack'
    call(args.seven,'x','-bd','-bso0','-y','-o'+str(unpack),exe)
    client=unpack/'Research Routes.exe'
    body=pe(client,0x8664)
    expect=args.target_dir/args.windows_target/'release/research-routes.exe'
    require(expect.read_bytes()==body,'Setup packed the wrong program')
    loader=unpack/'WebView2Loader.dll'
    pe(loader,0x8664,0)
    verify(loader,DLL_SHA)
    verify(unpack/'$PLUGINSDIR'/BOOT_NAME,BOOT_SHA)
    require((unpack/'Quick Start.txt').stat().st_size>200 and (unpack/'Third Party Notices.txt').stat().st_size>10000,'Missing notices')
    require((unpack/'Uninstall.exe').exists(),'Missing uninstaller')
    scan(unpack)
    print('Windows x64 archive and PE verification passed. Not an OS launch test.')

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('out',type=Path)
    parser.add_argument('--seven',default='7zz')
    parser.add_argument('--target-dir',type=Path,default=Path(os.environ.get('CARGO_TARGET_DIR',str(ROOT/'native/target'))))
    parser.add_argument('--windows-target',default='x86_64-pc-windows-gnullvm')
    args=parser.parse_args()
    folder=args.out.resolve()
    digests={k:v for v,k in (r.split('  ',1) for r in (folder/'SHA256SUMS.txt').read_text(encoding='ascii').splitlines())}
    images=[*folder.glob('Research-Routes-'+VERSION+'-*.dmg')]
    packs=[*folder.glob('Research-Routes-'+VERSION+'-*.exe')]
    require(len(images)==1 and len(packs)==1 and len(digests)==2,'Expected one installer per system')
    for f in images+packs:verify(f,digests[f.name])
    with tempfile.TemporaryDirectory(suffix='.noindex') as tmp:
        check_windows(packs[0],Path(tmp),args)
        check_mac(images[0],Path(tmp))
    print('Package checks passed for',VERSION)
if __name__=='__main__':main()
