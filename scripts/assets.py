"""Fetch the pinned offline UI dependencies. No post-install code is run."""
from pathlib import Path
import base64, hashlib, io, json, re, subprocess, tarfile

root=Path(__file__).resolve().parents[1]
out=root/'ui/vendor'
lock=root/'scripts/assets.lock.json'
integrities=json.loads(lock.read_text()) if lock.exists() else {}
def fetch(url):
    return subprocess.check_output(['curl','--proto','=https','-fsSL','--retry','3','--max-time','80',url])
def load(name,v):
    key=f'{name}@{v}'
    meta=json.loads(fetch(f'https://registry.npmjs.org/{name}/{v}'))['dist']
    assert meta['tarball'].startswith('https://registry.npmjs.org/')
    data=fetch(meta['tarball'])
    h="sha512-"+base64.b64encode(hashlib.sha512(data).digest()).decode()
    assert h==meta['integrity']==integrities.setdefault(key,h)
    z=tarfile.open(fileobj=io.BytesIO(data),mode='r:gz')
    files={m.name[8:]:m for m in z.getmembers() if m.isfile() and m.name.startswith('package/')}
    def read(path): return z.extractfile(files[path]).read()
    license=next(s for s in files if re.fullmatch(r'licen[cs]e(\.[a-z]+)?',s,re.I))
    (out/(name.split('/')[-1]+'-LICENSE.txt')).write_bytes(read(license))
    print(key)
    return read, files

out.mkdir(exist_ok=True)
read,_=load('@dagrejs/dagre','1.1.5')
(out/'dagre.js').write_bytes(read('dist/dagre.min.js'))
load('@dagrejs/graphlib','2.2.4')
read,_=load('pptxgenjs','4.0.1')
(out/'slides.js').write_bytes(read('dist/pptxgen.bundle.js'))
load('jszip','3.10.1')
read,files=load('katex','0.19.4')
(out/'math.js').write_bytes(read('dist/katex.min.js'))
(out/'fonts').mkdir(exist_ok=True)
css=read('dist/katex.min.css').decode()
css=re.sub(r',url\([^)]*\.(?:woff|ttf)\) format\([^)]+\)','',css)
(out/'math.css').write_text(css)
for path in files:
    if re.fullmatch(r'dist/fonts/[a-zA-Z0-9._-]+\.woff2',path):
        (out/'fonts'/Path(path).name).write_bytes(read(path))
read,files=load('lucide-static','0.468.0')
icons={}
for name in """layout-grid workflow activity list-checks settings star panel-left panel-right chevron-left chevron-right chevron-down chevron-up chevrons-up-down check git-branch git-merge git-pull-request git-commit-horizontal git-fork github network square-stack blocks book-open book-marked map layers folder-kanban folder folder-open folder-plus file file-text files file-json file-plus-2 files database database-backup hard-drive library library-big cloud cloud-off circle-check circle-dashed circle-dot circle-alert circle-help circle-x circle-plus clock clock-3 history search x filter list-filter funnel ellipsis ellipsis-vertical arrow-right arrow-left arrow-up arrow-down arrow-up-right arrow-down-to-line corner-down-right plus minus zoom-in zoom-out maximize maximize-2 minimize scan scan-line crosshair focus locate locate-fixed move hand mouse-pointer-2 grip-vertical grip-horizontal panel-top-open panel-top-close pencil pen-line square-pen trash trash-2 archive copy clipboard clipboard-copy link link-2 unlink external-link box package puzzle plug plug-zap power refresh-cw rotate-cw rotate-ccw loader-circle play pause square square-check square-dashed check-check calculator flask-conical microscope beaker atom sigma chart-no-axes-combined chart-line chart-column chart-pie book notebook-text list list-tree list-todo align-left flag goal route milestone thermometer sun moon monitor laptop globe languages type paintbrush palette command keyboard undo-2 redo-2 lock lock-keyhole key-round shield shield-check eye eye-off info import save download upload share-2 file-down file-up presentation image pdf table-2 message-square-text messages-square tag tags timer calendar-days calendar-range bell circle user round-chevron-right panels-top-left git-compare-arrows file-clock clipboard-check alarm-clock folder-sync lightbulb pin bookmark arrow-up-down badge-check sliders-horizontal compass map-pin waypoints wand-sparkles code-xml code download-cloud leaf test-tube-diagonal ruler scale link-2-off square-arrow-out-up-right between-horizontal-end stamp grip vertical-align-center move-left move-right check-circle-2 scroll-text file-key shield-alert arrow-left-right sticky-note circle-off hands-helping file-search telescope align-start-horizontal rows-3 columns-3 grid-3x3 bring-to-front""".split():
    k='icons/'+name+'.svg'
    if k in files:
        icons[name]=read(k).decode().split('<svg',1)[1].split('>',1)[1].split('</svg>')[0].strip()
    else: print('not included:',name)
(out/'icons.js').write_text('window.icons='+json.dumps(icons,separators=(',',':'))+';')
lock.write_text(json.dumps(integrities,indent=2)+'\n')
