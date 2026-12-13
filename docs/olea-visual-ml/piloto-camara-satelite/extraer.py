import io,zipfile,hashlib,datetime as dt,json,concurrent.futures as cf
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.error import URLError
BASE='https://zenodo.org/records/19076110/files/LIV_LL_CAM2_2025_v100.zip?download=1'
OUT=Path(__file__).parent
ROOT=OUT/'frames'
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
def verify_frame(raw, reference):
 if hashlib.sha256(raw).hexdigest()!=reference['sha256']:
  raise ValueError(f"SHA-256 incorrecto: {reference['file']}")

def frame(row):
 z,inf,reference=row
 fn=ROOT/reference['file']
 if fn.exists():
  verify_frame(fn.read_bytes(), reference)
  return fn.name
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
 verify_frame(raw, reference)
 fn.write_bytes(raw)
 return fn.name

def main():
 references=json.loads((OUT/'frames_manifest.json').read_text())
 if len(references)!=55 or len({r['file'] for r in references})!=55:
  raise ValueError('Incomplete or duplicate sample')
 ROOT.mkdir(exist_ok=True)
 with zipfile.ZipFile(Remote()) as z:
  jobs=[]
  for ref in references:
   inf=z.getinfo(ref['source_name'])
   stamp=dt.datetime.strptime(inf.filename[-23:], "%Y_%m_%d_%H_%M_%S.jpg")
   if ref['utc']!=stamp.isoformat()+'Z' or ref['file']!=stamp.strftime('%Y%m%d.jpg'):
    raise ValueError(f"Inconsistent date: {inf.filename}")
   jobs.append((z,inf,ref))
  with cf.ThreadPoolExecutor(max_workers=6) as pool:
   for count,name in enumerate(pool.map(frame,jobs),1):
    print('ok',count,name,flush=True)

if __name__=='__main__':
 main()
