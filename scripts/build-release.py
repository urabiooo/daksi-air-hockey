#!/usr/bin/env python3
"""Build a complete source ZIP with a verification manifest. Private .env inclusion is opt-in."""
from pathlib import Path
import argparse,hashlib,json,zipfile,subprocess
root=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--configured',action='store_true');parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
subprocess.run(['python3',str(root/'build-standalone.py')],check=True)
version=json.loads((root/'package.json').read_text())['version']
excluded={'node_modules','data','.git','__pycache__','.cache','test-results','playwright-report'}
def include(p):
 r=p.relative_to(root)
 return p.is_file() and not any(part in excluded for part in r.parts) and p.name!='FILE_MANIFEST.json' and (not p.name.startswith('.env') or p.name=='.env.example' or (p.name=='.env' and args.configured)) and p.suffix not in {'.zip','.log','.tmp','.sqlite','.pyc'}
files=sorted(p for p in root.rglob('*') if include(p))
for p in files:
 with p.open('rb') as stream: signature=stream.read(4)
 if p.suffix.lower() in {'.exe','.dll','.msi','.com','.scr','.node','.so','.dylib'} or signature.startswith((b'MZ',b'\x7fELF',b'\xcf\xfa\xed\xfe',b'\xce\xfa\xed\xfe')):
  raise SystemExit('Native executable is not allowed in this source release: '+p.relative_to(root).as_posix())
manifest={'version':version,'configured':args.configured,'source_version':'0.12.7','source_archive_sha256':'61b5c3e1f002fbc1d1dd397ed05fc4019850fb71e1f3d818dac40c6bd7881792','native_executables':'not_included','files':[{'path':p.relative_to(root).as_posix(),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in files]}
(root/'FILE_MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
files.append(root/'FILE_MANIFEST.json');args.output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(args.output,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for p in files:z.write(p,'LEURA_'+version.replace('.','_')+'/'+p.relative_to(root).as_posix())
with zipfile.ZipFile(args.output) as z:
 assert z.testzip() is None
print(json.dumps({'file':str(args.output.resolve()),'files':len(files),'bytes':args.output.stat().st_size,'sha256':hashlib.sha256(args.output.read_bytes()).hexdigest()}))
