"""Package already built binaries. Never install, sign with personal IDs or upload."""
import argparse, hashlib, json, os, plistlib, re, shutil, subprocess, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from notices import ROOT, generate, crate_path

CONFIG=json.loads((ROOT/'native/tauri.conf.json').read_text(encoding='utf-8'))
VERSION=CONFIG['version']
NAME=CONFIG['productName']
MAC_TARGETS=['aarch64-apple-darwin','x86_64-apple-darwin']
ICON=ROOT/'native/icons'
GUIDE=ROOT/'docs/Quick-Start.txt'
BIN='research-routes'
BOOT_NAME='MicrosoftEdgeWebview2Setup.exe'
BOOT_SHA='63e5bf691a7ef836950a28ab98dca63a0572bdadabe15a69588e61cf7f1812a1'
DLL_SHA='86545b66cdb0603bc26b626fb9ad610cb6e71f28d468f5ea66df23b03dda96d5'

def verify(file,digest):
    if hashlib.sha256(file.read_bytes()).hexdigest()!=digest:
        raise RuntimeError('Digest mismatch: '+file.name)

def call(*cmd,cwd=None,timeout=180):
    print('Running',Path(cmd[0]).name,flush=True)
    return subprocess.run([str(x) for x in cmd],check=True,cwd=cwd,timeout=timeout)

def binary(target_dir,target):
    exe=target_dir/target/'release'/(BIN+('.exe' if 'windows' in target else ''))
    if not exe.is_file():
        raise RuntimeError('Build the release for '+target+' first.')
    sources=[ROOT/'native/Cargo.toml',ROOT/'native/Cargo.lock',ROOT/'native/tauri.conf.json',
             ROOT/'native/build.rs',*(ROOT/'ui').rglob('*'),*(ROOT/'native/src').rglob('*.rs')]
    if any(f.is_file() and f.stat().st_mtime>exe.stat().st_mtime+1 for f in sources):
        raise RuntimeError('At least one source is newer than '+target+'. Rebuild before packaging.')
    return exe

def mac(args,work):
    app_dir=work/'disk'
    app=app_dir/(NAME+'.app')
    resources=app/'Contents/Resources'
    resources.mkdir(parents=True)
    exe=app/'Contents/MacOS'/BIN
    exe.parent.mkdir()
    call('lipo','-create',*[binary(args.target_dir,t) for t in MAC_TARGETS],'-output',exe)
    exe.chmod(0o755)
    call('lipo',exe,'-verify_arch','arm64','x86_64')
    meta={
        'CFBundleName':NAME,'CFBundleDisplayName':NAME,'CFBundleExecutable':BIN,
        'CFBundleIdentifier':CONFIG['identifier'],'CFBundleIconFile':'icon.icns',
        'CFBundleInfoDictionaryVersion':'6.0','CFBundlePackageType':'APPL',
        'CFBundleVersion':VERSION,'CFBundleShortVersionString':VERSION,
        'CFBundleDevelopmentRegion':'en','CFBundleLocalizations':['en','zh-Hans'],
        'LSMinimumSystemVersion':CONFIG['bundle']['macOS']['minimumSystemVersion'],
        'LSApplicationCategoryType':'public.app-category.productivity',
        'NSHighResolutionCapable':True,'NSSupportsAutomaticGraphicsSwitching':True,
        'NSPrincipalClass':'NSApplication',
    }
    (app/'Contents/Info.plist').write_bytes(plistlib.dumps(meta))
    shutil.copyfile(ICON/'icon.icns',resources/'icon.icns')
    generate(MAC_TARGETS,resources/'Third Party Notices.txt')
    shutil.copyfile(GUIDE,resources/'Quick Start.txt')
    call('plutil','-lint',app/'Contents/Info.plist')
    call('codesign','--force','--timestamp=none','--sign','-',app)
    call('codesign','--verify','--strict','--deep','--all-architectures',app)
    (app_dir/'Applications').symlink_to('/Applications',target_is_directory=True)
    guide='将 Research Routes 拖入「应用程序」，或在磁盘映像中直接试用。\nDrag Research Routes to Applications, or try it from this disk image.\n\n'
    (app_dir/'Read Me.txt').write_text(guide+GUIDE.read_text(encoding='utf-8'),encoding='utf-8')
    image=work/'app.dmg'
    call('hdiutil','create','-quiet','-fs','HFS+','-volname',NAME,'-srcfolder',app_dir,
         '-format','UDZO','-nospotlight',image)
    call('hdiutil','verify','-quiet',image)
    image.rename(args.out/f'Research-Routes-{VERSION}-macOS-universal.dmg')

def windows(args,work):
    target=args.windows_target
    exe=binary(args.target_dir,target)
    if not args.bootstrapper:
        raise RuntimeError('Provide the pinned Microsoft WebView2 bootstrapper with --bootstrapper.')
    verify(args.bootstrapper,BOOT_SHA)
    loader=crate_path('webview2-com-sys-0.39.1')/'x64/WebView2Loader.dll'
    verify(loader,DLL_SHA)
    shutil.copyfile(exe,work/(NAME+'.exe'))
    shutil.copyfile(loader,work/loader.name)
    shutil.copyfile(args.bootstrapper,work/BOOT_NAME)
    shutil.copyfile(ICON/'icon.ico',work/'icon.ico')
    shutil.copyfile(ROOT/'scripts/windows.nsi',work/'windows.nsi')
    (work/'Quick Start.txt').write_text(GUIDE.read_text(encoding='utf-8'),encoding='utf-8-sig')
    generate([target],work/'Third Party Notices.txt')
    flag='/' if os.name=='nt' else '-'
    call(args.makensis,flag+'INPUTCHARSET', 'UTF8',flag+'V3',flag+'DVERSION='+VERSION,'windows.nsi',cwd=work)
    (work/'ResearchRoutes-x64.exe').rename(args.out/f'Research-Routes-{VERSION}-Windows-x64.exe')

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('platform',choices=['windows','mac','all'])
    parser.add_argument('--target-dir',type=Path,default=Path(os.environ.get('CARGO_TARGET_DIR',str(ROOT/'native/target'))))
    parser.add_argument('--out',type=Path,default=ROOT/'out'/VERSION)
    parser.add_argument('--bootstrapper',type=Path)
    parser.add_argument('--windows-target',choices=['x86_64-pc-windows-gnullvm','x86_64-pc-windows-msvc'],default='x86_64-pc-windows-gnullvm')
    parser.add_argument('--makensis',default='makensis')
    args=parser.parse_args()
    args.out=args.out.resolve()
    args.out.mkdir(parents=True,exist_ok=True)
    if not re.fullmatch(r'\d+\.\d+\.\d+',VERSION) or VERSION!=json.loads((ROOT/'package.json').read_text(encoding='utf-8'))['version']:
        raise RuntimeError('Version mismatch')
    if args.platform in ('mac','all'):
        with tempfile.TemporaryDirectory(dir=args.out,suffix='.noindex') as tmp:
            mac(args,Path(tmp))
    if args.platform in ('windows','all'):
        with tempfile.TemporaryDirectory(dir=args.out,suffix='.noindex') as tmp:
            windows(args,Path(tmp))
    outputs=sorted(p for p in args.out.glob('Research-Routes-'+VERSION+'-*') if p.suffix in ('.dmg','.exe'))
    lines=[hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name for p in outputs]
    (args.out/'SHA256SUMS.txt').write_bytes(('\n'.join(lines)+'\n').encode('ascii'))
    print('\n'.join(lines))
if __name__=='__main__':
    main()
