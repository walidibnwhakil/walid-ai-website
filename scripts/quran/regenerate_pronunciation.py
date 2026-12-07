import sys,json;sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parent))
from gen_pronunciation_lib import gen
from pathlib import Path
D=Path(__file__).resolve().parents[2]/'islam/quran/data'
def dump(path,d,raw):
    if raw.lstrip().startswith('{\n'):
        ind=2 if raw.startswith('{\n  ') else (4 if raw.startswith('{\n    ') else 2)
        out=json.dumps(d,ensure_ascii=False,indent=ind)
    else:
        out=json.dumps(d,ensure_ascii=False,separators=(',',':') if '": ' not in raw[:200] else None)
    path.write_text(out+('\n' if raw.endswith('\n') else ''),encoding='utf-8')
for n in range(2,115):
    if n==49: continue
    rows=gen(n)
    if n<49:
        f=D/f'pronunciation-{n:03d}.json'
    else:
        f=D/f'surah-{n:03d}.json'
    raw=f.read_text(encoding='utf-8'); d=json.loads(raw)
    assert len(d['verses'])==len(rows)
    for v,(num,a,t,_) in zip(d['verses'],rows):
        assert v['verse']==num; v['pronunciation']=t
    dump(f,d,raw)
print('ok')
