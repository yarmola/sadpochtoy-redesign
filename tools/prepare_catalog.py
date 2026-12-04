"""Собирает data/products.json из снимка страниц садпочтой.рф (research/prod/*.html, research/products_raw.json)
и скачивает фото товаров в public/img/p/. Запуск: python3 tools/prepare_catalog.py
Данные — снимок сайта на 4 декабря 2026; свойства (tags) выведены эвристически из описаний."""
import json,re,os,subprocess,io,glob
from bs4 import BeautifulSoup
from PIL import Image
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R=os.path.join(ROOT,'research'); B="https://xn--80aiptaelm8b.xn--p1ai"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
raw=json.load(open(os.path.join(R,'products_raw.json')))
GROUPS={'yagodnye-rasteniya':'Ягодные и плодовые','mnogoletniki':'Многолетники','kustarniki':'Древесные до 3–4 м','derevya':'Древесные выше 3–4 м','liany':'Вьющиеся','vodnye-rastenija':'Для водоёма','kadochnye':'Кадочные и комнатные','komnatnye':'Кадочные и комнатные'}
GROUP_SLUG={'Ягодные и плодовые':'berries','Многолетники':'perennials','Древесные до 3–4 м':'shrubs','Древесные выше 3–4 м':'trees','Вьющиеся':'climbers','Для водоёма':'water','Кадочные и комнатные':'tubs'}
NAME2GROUP={'Ягодные и плодовые':'Ягодные и плодовые','Многолетники':'Многолетники','Древесные до 3-4 м':'Древесные до 3–4 м','Древесные более 3-4 м':'Древесные выше 3–4 м','Вьющиеся':'Вьющиеся','Для водоема':'Для водоёма','Кадочные растения':'Кадочные и комнатные','Комнатные':'Кадочные и комнатные'}
COLL={'Новинки':'new','Мы рекомендуем':'recommended','Редкие у садоводов':'rare','Наборы со скидкой':'sets','Растения в больших контейнерах':'big','Распродажа':'sale'}
COLL_SLUG={'novinki':'new','nash-sadovnik-rekomenduet':'recommended','redkie-vidy':'rare','specperedlozhenija':'sets','rasteniya-v-bolshikh-konteynerakh':'big','rasprodazha':'sale'}
def tags_from(text):
    t=text.lower(); tags=[]
    if re.search(r'зимостойк|хорошо зиму|отлично зиму|без укрыти',t): tags.append('Зимостойкое')
    if re.search(r'ягод|плод[ыа]|съедоб|урожа|вкус',t): tags.append('Съедобные плоды')
    if re.search(r'вечнозел|хво[яи]',t): tags.append('Вечнозелёное')
    if re.search(r'\bтен[ьи]\b|притен|полутен|теневынос',t): tags.append('Для тени')
    if re.search(r'стрижк|живая изгородь|изгород',t): tags.append('Для изгороди')
    if re.search(r'цвет[её]т|цветки|цветы|цветени',t): tags.append('Красиво цветёт')
    if re.search(r'осенн\w* окраск|осенью|осенняя',t): tags.append('Осенняя окраска')
    if re.search(r'влажн|болот|водо[её]м|прибрежн',t): tags.append('Любит влагу')
    return tags
def parse_vol(l):
    m=re.search(r'(\d+(?:[,.]\d+)?)(?:\s*-\s*\d+(?:[,.]\d+)?)?\s*лит',l)
    return float(m.group(1).replace(',','.')) if m else None
def parse_h(l):
    m=re.search(r'(\d+)(?:\s*-\s*(\d+))?\s*см',l)
    return int(m.group(2) or m.group(1)) if m else None
os.makedirs(os.path.join(ROOT,'public/img/p'),exist_ok=True)
out=[]
for o in raw:
    h=o['url'].replace(B,'')
    fn=os.path.join(R,'prod',re.sub(r'\W','_',h)+'.html')
    s=BeautifulSoup(open(fn,encoding='utf-8',errors='ignore'),'lxml')
    pid=s.select_one('input[name=product_id]'); pid=pid['value'] if pid else re.sub(r'\W','',h)[-8:]
    counts={}
    m=re.search(r'arrived_sku_count\s*=\s*(\{[^}]*\})',str(s))
    if m: counts=json.loads(m.group(1))
    sku_ids=[i.get('value') for i in s.select('.skus input[name=sku_id]')]
    # categories block
    cats=[]
    node=s.find(string=re.compile('Категории:'))
    if node:
        for a in node.find_all_next('a',href=True,limit=14):
            if '/category/' not in a['href']: break
            cats.append(a.get_text(strip=True))
    group=None
    for c in cats:
        if c in NAME2GROUP: group=NAME2GROUP[c]; break
    if not group:
        for c in o['cats']:
            if c.split('_')[0] in GROUPS: group=GROUPS[c.split('_')[0]]; break
    colls=sorted({COLL[c] for c in cats if c in COLL}|{COLL_SLUG[c] for c in o['cats'] if c in COLL_SLUG})
    name=re.sub(r'\s+',' ',o['name']).strip()
    HG=str.maketrans('АВЕКМНОРСТХаеорсух','ABEKMHOPCTXaeopcyx')
    def fixword(w):
        if re.search('[A-Za-z]',w) and re.search('[А-Яа-яЁё]',w): return w.translate(HG)
        return w
    name=' '.join(fixword(w) for w in name.split(' '))
    parts=[x.strip() for x in re.split(r',\s*',name)]
    latp=[x for x in parts if re.search('[A-Za-z]',x) and not re.search('[А-Яа-яЁё]',x)]
    rup=[x for x in parts if x not in latp]
    ru=rup[0]+(', '+', '.join(rup[1:]) if len(rup)>1 else '')
    lat=', '.join(latp)
    genus=next((c for c in cats if c not in NAME2GROUP and c not in COLL and ru.lower().startswith(c.lower()[:4])),None)
    desc=re.sub(r'\s*Наше видео.*$','',o['desc'],flags=re.S).strip()
    desc=re.sub(r'[ \t]+',' ',desc)
    variants=[]
    for i,v in enumerate(o['skus']):
        sid=sku_ids[i] if i<len(sku_ids) else str(i)
        lab=re.sub(r'\s+',' ',v['label']).strip(' ,')
        variants.append({'id':sid,'label':lab or 'Стандарт','price':v['price'],'stock':counts.get(sid,(1 if v['avail'] else 0)) if counts else (1 if v['avail'] else 0),
            'stockText':v['stock'],'volume':parse_vol(lab),'height':parse_h(lab),'spbOnly':'петербург' in lab.lower()})
    variants=[v for v in variants if v['price']>0]
    imgs=[]
    for j,u in enumerate(o['imgs'][:3]):
        dst=f'public/img/p/{pid}-{j}.jpg'; full=os.path.join(ROOT,dst)
        if not os.path.exists(full):
            data=subprocess.run(['curl','-s','-A',UA,'--max-time','40',B+u],capture_output=True).stdout
            try:
                im=Image.open(io.BytesIO(data)).convert('RGB'); im.thumbnail((900,900)); im.save(full,'JPEG',quality=78,optimize=True,progressive=True)
            except Exception as e: print('img fail',u,e); continue
        imgs.append('img/p/'+os.path.basename(dst))
    text=name+' '+desc
    out.append({'sku':pid,'slug':h.strip('/').split('/')[-1],'name':ru,'latin':lat,'fullName':name,'group':group or 'Прочее','groupSlug':GROUP_SLUG.get(group,'other'),
      'genus':genus,'collections':colls,'tags':(['Хвойное','Вечнозелёное'] if re.match(r'(Ель|Кедр|Сосна|Кипарисовик|Туя|Можжевельник|Пихта|Тис)',ru) else [])+[t for t in tags_from(text) if not (t=='Вечнозелёное' and re.match(r'(Ель|Кедр|Сосна|Кипарисовик|Туя|Можжевельник|Пихта|Тис)',ru))],'description':desc,'variants':variants,'images':imgs,'sourceUrl':o['url'],
      'priceFrom':min(v['price'] for v in variants),'inStock':any(v['stock']>0 for v in variants)})
# drop duplicates and two barberries to fit ~60
seen=set(); res=[]
barb=0
for p in out:
    if p['sku'] in seen: continue
    if p['name'].startswith('Барбарис Тунберга'):
        barb+=1
        if barb>2: continue
    seen.add(p['sku']); res.append(p)
os.makedirs(os.path.join(ROOT,'data'),exist_ok=True)
json.dump({'source':'садпочтой.рф, снимок 2026-12-04','products':res},open(os.path.join(ROOT,'data/products.json'),'w'),ensure_ascii=False,indent=1)
print(len(res))
import collections
print(collections.Counter(p['group'] for p in res)); print(collections.Counter(c for p in res for c in p['collections'])); print(collections.Counter(t for p in res for t in p['tags']))
print([ (p['name'],p['latin'],p['genus']) for p in res[:8]])
