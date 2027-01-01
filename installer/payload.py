from pathlib import Path
import zipfile,hashlib,sys
root=Path(sys.argv[1]).resolve()
files=sorted(p for p in root.rglob('*') if p.is_file())
assert (root/'resources/backend/mytabs-server.exe').is_file()
assert (root/'Mytabs-lazer.exe').is_file()
collection=root/'resources/collection'
if collection.exists() and not any(collection.glob('*/tab.gp*')):
 raise ValueError('Bundled collection has no score files')
with zipfile.ZipFile('lazer.zip','w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
 for p in files:
  n=p.relative_to(root).as_posix()
  if n=='Mytabs-lazer.exe': n='Mytabs Lazer.exe'
  z.write(p,n)
print(len(files),sum(p.stat().st_size for p in files))
with open('lazer.zip','rb') as f:
 h=hashlib.sha256()
 for chunk in iter(lambda:f.read(2**20),b''):h.update(chunk)
Path('digest.txt').write_text(h.hexdigest())
