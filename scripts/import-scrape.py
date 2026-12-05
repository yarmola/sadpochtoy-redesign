#!/usr/bin/env python3
"""Импорт скрейпа садпочтой.рф (/workspace/sadpochtoy-data) в content/ и public/img/p/.

Папку скрейпа только читает — ничего в неё не пишет.

  python3 scripts/import-scrape.py                     # проверить готовность скрейпа и импортировать в этот репозиторий
  python3 scripts/import-scrape.py --dry-run           # только отчёт: что будет добавлено/обновлено, размеры фото
  python3 scripts/import-scrape.py --dest /tmp/try --allow-partial --limit 40   # проба на незаконченном скрейпе

Правила:
  • Существующие товары (по артикулу = id товара на старом сайте) не переписываются: обновляются только цены,
    старые цены и остатки вариантов (--no-update-existing — не трогать вовсе). Ручные описания и фото остаются.
  • Новые товары: раздел и подраздел — из дерева категорий, подборки — из «Новинки», «Мы рекомендуем», …,
    свойства — из служебной группы «Декоративные по группам», фото — из images/products/<id>/<n>.jpg.
  • Фото: если исходники новых товаров весят больше --max-mb (500 МБ), кладём веб-версии (≤1600 px, JPEG ~80 %),
    иначе — исходники как есть; превью 480 px — всегда (public/img/p/t/).
  • Скрейп считается готовым, когда в нём есть README.md и products.json и файлы не менялись --quiet-sec секунд.
"""
import argparse, json, os, re, shutil, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GROUP_BY_ROOT = {'yagodnye-rasteniya': 'berries', 'plodovye-rastenija': 'berries', 'mnogoletniki': 'perennials', 'kustarniki': 'shrubs',
                 'derevya': 'trees', 'liany': 'climbers', 'vodnye-rastenija': 'water', 'komnatnye': 'tubs', 'kadochnye': 'tubs'}
GROUP_BY_DECOR = {'derevya': 'trees', 'kustarniki': 'shrubs', 'mnogoletniki': 'perennials', 'liany': 'climbers', 'lukovichnye': 'perennials', 'zlaki-i-osoki': 'perennials'}
COLL_BY_CAT = {'novinki': 'new', 'novye-pozitsii': 'new', 'nash-sadovnik-rekomenduet': 'recommended', 'specperedlozhenija': 'sets',
               'rasprodazha': 'sale', 'rasteniya-v-bolshikh-konteynerakh': 'big', 'redkie-vidy': 'rare'}
COLL_BY_BADGE = {'New!': 'new', 'Скидка!': 'sale'}
TAG_BY_DECOR = {'hvojnye': 'Хвойное', 'rastenija-po-zimostojkosti-razdel-v-rabote': 'Зимостойкое', 'pryano-vkusovye': 'Съедобные плоды',
                'krasivocvetushie': 'Красиво цветёт', 'vechnozelenye-': 'Вечнозелёное', 'rastenija-dlja-zatenennyh-mest': 'Для тени',
                'dlya-syrykh-i-zabolochennykh-mest': 'Любит влагу', 'dlya-zelenykh-izgorodey': 'Для изгороди', 'horosho-strigushiesja': 'Для изгороди'}
HIDE_CATS = {'isklyucheny-iz-assortimenta'}
ORDER = ['sku', 'slug', 'name', 'latin', 'group', 'category', 'genus', 'collections', 'tags', 'description', 'variants', 'images', 'thumbs',
         'related', 'sourceUrl', 'published', 'sort', 'seo']


def product_json(p):
    o = {k: p[k] for k in ORDER if k in p and p[k] is not None or k in ('category', 'genus') and k in p}
    o.update({k: v for k, v in p.items() if k not in o})
    return json.dumps(o, ensure_ascii=False, indent=2) + '\n'


def num(x):
    return int(round(x)) if x is not None else None


def parse_volume(label):
    m = re.search(r'(\d+(?:[.,]\d+)?)\s*(?:л\b|литр)', label)
    if not m:
        return None
    v = float(m.group(1).replace(',', '.'))
    return int(v) if v.is_integer() else v  # 3, а не 3.0 — как пишет JSON.stringify


def parse_height(label):
    m = re.search(r'(\d+)(?:\s*[-–—]\s*(\d+))?\s*см', label)
    return int(m.group(2) or m.group(1)) if m else None


def clean_name(name, latin):
    if latin and name.endswith(latin):
        name = name[: -len(latin)].rstrip(' .,;')
    return name.strip()


def clean_text(t):
    lines = [l.strip() for l in (t or '').replace('\r', '').split('\n')]
    out, blank = [], False
    for l in lines:
        if not l:
            blank = True
            continue
        out.append(l)
    return '\n'.join(out)


def scrape_state(src, quiet):
    newest = 0
    for dp, _, fs in os.walk(src):
        for f in fs:
            try:
                newest = max(newest, os.path.getmtime(os.path.join(dp, f)))
            except OSError:
                pass
    age = time.time() - newest
    ready = (src / 'README.md').exists() and (src / 'products.json').exists() and age > quiet
    return ready, age


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--src', default='/workspace/sadpochtoy-data')
    ap.add_argument('--dest', default=str(ROOT), help='корень проекта, куда писать content/ и public/img/')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--allow-partial', action='store_true', help='не ждать окончания скрейпа (для пробы)')
    ap.add_argument('--limit', type=int, default=0, help='не больше N новых товаров')
    ap.add_argument('--max-mb', type=float, default=0, help='порог суммарного веса исходников; по умолчанию 0 — всегда веб-версии')
    ap.add_argument('--web', action='store_true')
    ap.add_argument('--originals', action='store_true', help='класть исходники как есть')
    ap.add_argument('--quiet-sec', type=int, default=300)
    ap.add_argument('--no-update-existing', action='store_true')
    a = ap.parse_args()
    src, dest = Path(a.src).resolve(), Path(a.dest).resolve()
    if dest == src or src in dest.parents:
        sys.exit('dest не может быть внутри папки скрейпа')

    ready, age = scrape_state(src, a.quiet_sec)
    if not ready:
        msg = f'скрейп не закончен (README.md: {"есть" if (src / "README.md").exists() else "нет"}, последняя запись {int(age)} с назад)'
        if not a.allow_partial:
            sys.exit(msg + ' — запустите позже или с --allow-partial для пробы')
        print('! ' + msg + ' — проба на частичных данных')

    items = json.loads((src / 'products.json').read_text())
    content = dest / 'content'
    cats_doc = json.loads((content / 'categories.json').read_text())
    known_cats = {c['slug']: c for c in cats_doc['categories']}
    existing = {}
    for f in (content / 'products').glob('*.json'):
        p = json.loads(f.read_text())
        existing[p['sku']] = p
    max_sort = max([p.get('sort') or 0 for p in existing.values()] + [0])
    ids = {str(x['id']) for x in items}

    report = {'source_products': len(items), 'existing_updated': 0, 'existing_variants_changed': 0, 'new': 0, 'hidden': 0,
              'no_group': [], 'no_images': [], 'new_subcats': 0, 'images_src_mb': 0.0, 'images_out_mb': 0.0, 'thumbs_mb': 0.0, 'image_mode': ''}
    new_products, image_jobs = [], []

    # --- существующие: только цены и остатки ---
    by_id = {str(x['id']): x for x in items}
    if not a.no_update_existing:
        for sku, p in existing.items():
            x = by_id.get(sku)
            if not x:
                continue
            sv = {str(v['sku_id']): v for v in x['variants']}
            changed = False
            for v in p['variants']:
                s = sv.get(str(v['id']))
                if not s:
                    continue
                upd = {'price': num(s['price']), 'oldPrice': num(s.get('compare_price')) or None, 'stock': int(s.get('stock_qty') or (1 if s.get('available') else 0))}
                if upd['oldPrice'] is not None and upd['oldPrice'] <= upd['price']:
                    upd['oldPrice'] = None
                for k, val in upd.items():
                    if v.get(k) != val:
                        v[k] = val
                        changed = True
                        report['existing_variants_changed'] += 1
            if changed:
                report['existing_updated'] += 1
                if not a.dry_run:
                    (content / 'products' / f'{sku}.json').write_text(product_json(p))

    # --- подраздел у старых товаров, где его не было: берём из выгрузки, если раздел совпадает ---
    for sku, p in existing.items():
        x = by_id.get(sku)
        if not x or p.get('category'):
            continue
        cats = x.get('categories') or []
        main = x.get('main_category') or ''
        for u in ([main] if main else []) + [c['full_url'] for c in cats if c['full_url'] != main]:
            parts = u.split('/')
            if GROUP_BY_ROOT.get(parts[0]) != p['group'] or len(parts) < 2:
                continue
            slug = parts[1]
            title = next((c['name'] for c in cats if c['full_url'] == '/'.join(parts[:2])), slug)
            if slug in known_cats and known_cats[slug].get('parent') != p['group']:
                slug = f"{p['group']}-{slug}"
            if slug not in known_cats:
                known_cats[slug] = {'slug': slug, 'title': title, 'icon': next((c['icon'] for c in cats_doc['categories'] if c['slug'] == p['group']), 'sprout'), 'type': 'group', 'parent': p['group']}
                report['new_subcats'] += 1
            p['category'] = slug
            report['existing_category_set'] = report.get('existing_category_set', 0) + 1
            if not a.dry_run:
                (content / 'products' / f'{sku}.json').write_text(product_json(p))
            break

    # --- новые товары ---
    slugs = {p['slug'] for p in existing.values()}
    for x in items:
        sku = str(x['id'])
        if sku in existing:
            continue
        if a.limit and len(new_products) >= a.limit:
            break
        cats = x.get('categories') or []
        urls = [c['full_url'] for c in cats]
        main = x.get('main_category') or ''
        ordered = ([main] if main else []) + [u for u in urls if u != main]
        group, sub = None, None
        for u in ordered:
            r = u.split('/')[0]
            if r in GROUP_BY_ROOT:
                group = GROUP_BY_ROOT[r]
                parts = u.split('/')
                if len(parts) > 1:
                    sub = (parts[1], next((c['name'] for c in cats if c['full_url'] == '/'.join(parts[:2])), parts[1]))
                break
        if not group:
            for u in urls:
                if u.startswith('dekorativnye-po-gruppam/') and u.split('/')[1] in GROUP_BY_DECOR:
                    group = GROUP_BY_DECOR[u.split('/')[1]]
                    break
        published = not any(u.split('/')[0] in HIDE_CATS for u in urls)
        if not group:
            group, published = 'perennials', False
            report['no_group'].append(sku)
        category = None
        if sub:
            slug = sub[0]
            if slug in known_cats and known_cats[slug].get('parent') != group:
                slug = f'{group}-{slug}'
            if slug not in known_cats:
                known_cats[slug] = {'slug': slug, 'title': sub[1], 'icon': next((c['icon'] for c in cats_doc['categories'] if c['slug'] == group), 'sprout'), 'type': 'group', 'parent': group}
                report['new_subcats'] += 1
            category = slug
        colls = sorted({COLL_BY_CAT[u.split('/')[0]] for u in urls if u.split('/')[0] in COLL_BY_CAT} | {COLL_BY_BADGE[b] for b in x.get('badges') or [] if b in COLL_BY_BADGE})
        tags = [t for t in cats_doc['tags'] if t in {TAG_BY_DECOR[u.split('/')[1]] for u in urls if u.startswith('dekorativnye-po-gruppam/') and u.split('/')[1] in TAG_BY_DECOR}
                or (t == 'Съедобные плоды' and group == 'berries')]
        variants = []
        for v in x['variants']:
            price = num(v['price']) or 0
            old = num(v.get('compare_price'))
            variants.append({'id': str(v['sku_id']), 'label': v['label'] or '', 'price': price, 'oldPrice': old if old and old > price else None,
                             'stock': int(v.get('stock_qty') or (1 if v.get('available') else 0)), 'volume': parse_volume(v['label'] or ''),
                             'height': parse_height(v['label'] or ''), 'spbOnly': bool(v.get('spb_only'))})
        if not variants or not any(v['price'] for v in variants):
            published = False
        slug = x.get('slug') or sku
        if slug in slugs:
            slug = f'{slug}-{sku}'
        slugs.add(slug)
        # фото: images/products/<id>/<n>.jpg в порядке карточки
        files = []
        for im in x.get('images') or []:
            f = src / im['local_path'] if im.get('local_path') else None
            if f and f.exists():
                files.append(f)
        if not files:
            report['no_images'].append(sku)
        images, thumbs = [], []
        for i, f in enumerate(files):
            name = f'{sku}-{i}.jpg'
            images.append(f'img/p/{name}')
            thumbs.append(f'img/p/t/{name}')
            image_jobs.append((f, name))
        latin = (x.get('latin_name') or '').strip()
        p = {'sku': sku, 'slug': slug, 'name': clean_name(x['name'], latin), 'latin': latin, 'group': group, 'category': category,
             'genus': sub[1] if sub else None, 'collections': colls, 'tags': tags, 'description': clean_text(x.get('description_text') or x.get('summary_text')),
             'variants': variants, 'images': images, 'thumbs': thumbs if thumbs else None,
             'related': [str(r) for r in x.get('related_ids') or [] if str(r) in ids or str(r) in existing] or None,
             'sourceUrl': x.get('url'), 'published': published, 'sort': max_sort + 10 * (len(new_products) + 1)}
        seo = {}
        if x.get('meta_title') and x['meta_title'].strip() != x['name'].strip():
            seo['title'] = x['meta_title'].strip()
        if x.get('meta_description'):
            seo['description'] = re.sub(r'\s+', ' ', x['meta_description']).strip()[:300]
        if seo:
            p['seo'] = seo
        for k in ('thumbs', 'related'):
            if p[k] is None:
                del p[k]
        new_products.append(p)
        report['new'] += 1
        report['hidden'] += 0 if published else 1

    # --- фото ---
    src_bytes = sum(f.stat().st_size for f, _ in image_jobs)
    report['images_src_mb'] = round(src_bytes / 1e6, 1)
    web = not a.originals and (a.web or src_bytes / 1e6 > a.max_mb)
    report['image_mode'] = 'веб-версии ≤1600 px, JPEG 76 %' if web else 'исходники как есть'
    if not a.dry_run and image_jobs:
        from PIL import Image, ImageOps
        out_dir, th_dir = dest / 'public/img/p', dest / 'public/img/p/t'
        out_dir.mkdir(parents=True, exist_ok=True)
        th_dir.mkdir(parents=True, exist_ok=True)
        for i, (f, name) in enumerate(image_jobs):
            with Image.open(f) as im:
                im = ImageOps.exif_transpose(im).convert('RGB')
                if web or f.suffix.lower() not in ('.jpg', '.jpeg'):
                    big = im.copy()
                    big.thumbnail((1600, 1600))
                    big.save(out_dir / name, 'JPEG', quality=76, optimize=True, progressive=True)
                    # маленький исходник, который перекодирование только раздуло, оставляем как есть
                    if f.suffix.lower() in ('.jpg', '.jpeg') and f.stat().st_size < (out_dir / name).stat().st_size and max(im.size) <= 1600:
                        shutil.copyfile(f, out_dir / name)
                else:
                    shutil.copyfile(f, out_dir / name)
                im.thumbnail((480, 480))
                im.save(th_dir / name, 'JPEG', quality=70, optimize=True, progressive=True)
            report['images_out_mb'] += (out_dir / name).stat().st_size / 1e6
            report['thumbs_mb'] += (th_dir / name).stat().st_size / 1e6
            if (i + 1) % 200 == 0:
                print(f'  фото {i + 1}/{len(image_jobs)}')
        report['images_out_mb'] = round(report['images_out_mb'], 1)
        report['thumbs_mb'] = round(report['thumbs_mb'], 1)
    report['images'] = len(image_jobs)

    if not a.dry_run:
        for p in new_products:
            (content / 'products' / f"{p['sku']}.json").write_text(product_json(p))
        # подразделы — сразу после своего раздела
        groups = [c for c in cats_doc['categories'] if c['type'] == 'group' and not c.get('parent')]
        rest = [c for c in cats_doc['categories'] if c['type'] != 'group']
        subs = [c for c in known_cats.values() if c.get('parent')]
        cats_doc['categories'] = [y for g in groups for y in [g] + sorted([s for s in subs if s['parent'] == g['slug']], key=lambda s: s['title'])] + rest
        (content / 'categories.json').write_text(json.dumps(cats_doc, ensure_ascii=False, indent=2) + '\n')

    report['no_group'] = report['no_group'][:20]
    report['no_images_count'] = len(report.pop('no_images'))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if a.dry_run:
        print('dry run: ничего не записано')
    else:
        print('готово; дальше: npm run build (проверка ссылок и сборка)')


if __name__ == '__main__':
    main()
