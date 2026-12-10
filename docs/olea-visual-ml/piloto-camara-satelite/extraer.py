import io,re,tarfile,zipfile,os,hashlib,datetime as dt,json,concurrent.futures as cf
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import URLError
BASE='https://zenodo.org/records/19076110/files/LIV_LL_CAM2_2025_v100.zip?download=1'
OUT=Path(__file__).parent
ROOT=OUT/'frames';ROOT.mkdir(exist_ok=True)
class Remote(io.RawIOBase):
 def __init__(self):
  self.pos=0
  r=self.req('-65536')
  self.n=int(r.headers['content-range'].split('/')[-1]);self.tail=(self.n-len(r.content),r.content)
 def req(self,s):
  for k in range(2):
   try:
    with urlopen(Request(BASE+'&olea_range='+s,headers={'Range':'bytes='+s,'User-Agent':'OLEA-research/1.0'}),timeout=24) as resp:
     if resp.status!=206:raise IOError(f'Range response {resp.status}: {s}')
     return __import__('types').SimpleNamespace(headers=resp.headers,content=resp.read())
   except (URLError,IOError):
    if k:raise
 def seek(self,off,whence=0):
  self.pos={0:0,1:self.pos,2:self.n}[whence]+off; return self.pos
 def tell(self):return self.pos
 def read(self,n=-1):
  a=self.pos;b=min(self.n,a+n if n>=0 else self.n);self.pos=b
  if b<=a:return b''
  if a>=self.tail[0]:return self.tail[1][a-self.tail[0]:b-self.tail[0]]
  r=self.req(f'{a}-{b-1}')
  if not r.headers['content-range'].startswith(f'bytes {a}-{b-1}/'):raise IOError('unexpected range')
  return r.content
z=zipfile.ZipFile(Remote()); rec=[]
for inf in z.infolist():
 m=re.search(r'(2025|2026)[_-](\d{2})[_-](\d{2})[_-](\d{2})[_-](\d{2})[_-](\d{2})\.jpg$',inf.filename,re.I)
 if not m:continue
 t=dt.datetime(*map(int,m.groups()))
 if t.minute or t.hour!=15 or t.year!=2025:continue
 rec.append((t,inf))
rec.sort()
pick=rec[::6]
print('Eligible',len(rec),'selected',len(pick),flush=True)
def frame(row):
 t,inf=row; fn=ROOT/(t.strftime('%Y%m%d')+'.jpg')
 if fn.exists(): raw=fn.read_bytes()
 else:
  use=Remote.__new__(Remote);use.n=z.fp.n; use.tail=z.fp.tail;use.pos=0
  # One chunk covers the local header, payload and any data descriptor.
  use.seek(inf.header_offset);last=min(use.n,inf.header_offset+inf.compress_size+4096)
  rawpart=use.read(last-inf.header_offset)
  class Segment(io.BytesIO):
   def seek(self,off,whence=0): return super().seek(off-inf.header_offset if whence==0 else off,whence)+inf.header_offset
   def tell(self): return super().tell()+inf.header_offset
  import copy
  local=copy.copy(z);local.fp=Segment(rawpart); local._lock=__import__('threading').RLock();local._fileRefCnt=1
  with local.open(inf) as f:raw=f.read()
  fn.write_bytes(raw)
 return dict(utc=t.isoformat()+'Z',file=fn.name,source_name=inf.filename,sha256=hashlib.sha256(raw).hexdigest())
out=[]
with cf.ThreadPoolExecutor(max_workers=6) as pool:
 for job in cf.as_completed([pool.submit(frame,r) for r in pick]):
  try: out.append(job.result()); print('ok',len(out),out[-1]['file'],flush=True)
  except Exception as e:print('failed',e,flush=True)
if len(out)!=55 or len(pick)!=55: raise SystemExit('Incomplete sample: retained the previous manifest')
(OUT/'frames_manifest.json').write_text(json.dumps(sorted(out,key=lambda x:x['utc']),indent=2))
