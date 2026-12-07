import json,sys,random
sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parent))
from bengali_pronunciation import verse_text
D=str(__import__('pathlib').Path(__file__).resolve().parents[2]/'islam/quran/data')+'/'
OV={'الٓمٓ':'আলিফ-লাম-মীম','الٓمٓصٓ':'আলিফ-লাম-মীম-সাদ','الٓر':'আলিফ-লাম-রা','الٓمٓر':'আলিফ-লাম-মীম-রা',
 'كٓهيعٓصٓ':'কাফ-হা-ইয়া-আইন-সাদ','طه':'ত্বা-হা','طسٓمٓ':'ত্বা-সীন-মীম','طسٓ':'ত্বা-সীন','يسٓ':'ইয়া-সীন','صٓ':'সাদ',
 'حمٓ':'হা-মীম','عٓسٓقٓ':'আইন-সীন-ক্বাফ','قٓ':'ক্বাফ','نٓ':'নূন'}
def gen(n):
  s=json.load(open(f'{D}surah-{n:03d}.json'))
  return [(v['verse'],v['arabic'],verse_text(v['arabic'],OV),v.get('pronunciation')) for v in s['verses']]
if __name__=='__main__':
  random.seed(int(sys.argv[1]) if len(sys.argv)>1 else 1)
  for n in random.sample(range(50,115),8):
    rows=gen(n); r=random.choice(rows)
    print(n,r[0],'\n A',r[1],'\n N',r[2],'\n O',r[3])
