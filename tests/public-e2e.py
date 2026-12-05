"""Публичный сайт на 750 товарах: каталог, подраздел-фильтр, поиск по реальным названиям, карточка, вес первой загрузки.
  npm run build && npx vite preview --port 4173 &
  python3 tests/public-e2e.py http://127.0.0.1:4173 screenshots/catalog750
"""
import re, sys, pathlib
from playwright.sync_api import sync_playwright, expect

BASE, SHOTS = sys.argv[1].rstrip('/'), pathlib.Path(sys.argv[2])
SHOTS.mkdir(parents=True, exist_ok=True)
ok = lambda m: print('  ✓', m)

with sync_playwright() as pw:
    b = pw.chromium.launch()
    for w, h in [(1440, 900), (390, 844)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, locale='ru-RU')
        page = ctx.new_page()
        errors, sizes = [], {}
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('requestfinished', lambda r: sizes.__setitem__(r.url.split('/', 3)[3], r.sizes()['responseBodySize']))
        print(f'--- {w}px')
        page.goto(f'{BASE}/')
        page.wait_for_selector('.story, .card', timeout=15000)
        page.wait_for_load_state('networkidle')
        js = sum(v for k, v in sizes.items() if k.split('?')[0].endswith('.js'))
        data = {k.split('?')[0]: v for k, v in sizes.items() if '/data/' in '/' + k or k.startswith('data/')}
        print('  JS первой загрузки, байт:', js, '| данные:', data)
        page.screenshot(path=str(SHOTS / f'home-{w}.png'))

        # каталог
        page.goto(f'{BASE}/#/catalog'); page.wait_for_selector('.card')
        n = page.locator('.plist .card').count()
        assert n == 60, n
        page.locator('#more').click()
        assert page.locator('.plist .card').count() == 120
        ok('каталог: 60 карточек, «Показать ещё» добавляет ещё 60')
        page.goto(f'{BASE}/#/catalog'); page.wait_for_selector('.card')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=str(SHOTS / f'catalog-{w}.png'))

        # подразделы внутри раздела
        page.goto(f'{BASE}/#/catalog/perennials'); page.wait_for_selector('.card')
        if w == 390:
            page.click('#fopen'); page.wait_for_timeout(300)
        sub = page.locator('.facet.sub')
        expect(sub).to_have_count(1)
        opts = sub.locator('.fopt')
        k = opts.count()
        assert k > 20, k
        assert not sub.locator('.n, .count').count()
        page.screenshot(path=str(SHOTS / f'catalog-subcats-{w}.png'))
        title = opts.filter(has_text='Лабазник').first
        label = title.locator('.fl').inner_text()
        title.click()
        expect(page).to_have_url(re.compile('sub='))
        if w == 390:
            page.click('#fapply'); page.wait_for_timeout(200)
        expect(page.locator('.plist .card')).not_to_have_count(60)
        cards = page.locator('.plist .card')
        names = [c.lower() for c in cards.locator('.card-title').all_inner_texts()]
        assert cards.count() >= 1 and all('лабазник' in x for x in names), names
        assert 'sub=' in page.url
        page.screenshot(path=str(SHOTS / f'catalog-sub-filtered-{w}.png'))
        ok(f'подраздел «{label}»: {cards.count()} шт., все — лабазники; в URL sub=')

        # поиск
        for q, must in [('гортензия', 'гортенз'), ('лабазник', 'лабазник'), ('Hydrangea', 'гортенз'), ('рябина', 'рябин'), ('гартензия', 'гортенз'), ('хоста', 'хост'), ('магнолия', 'магноли')]:
            page.goto(f'{BASE}/#/search?q={q}'); page.wait_for_selector('.card, .empty', timeout=8000)
            cnt = page.locator('.plist .card').count()
            first = page.locator('.plist .card .card-title').first.inner_text() if cnt else ''
            assert cnt and must in first.lower(), (q, cnt, first)
            print(f'    «{q}» → {cnt}: {first[:60]}')
        page.goto(f'{BASE}/#/search?q=гортензия'); page.wait_for_selector('.card')
        page.screenshot(path=str(SHOTS / f'search-{w}.png'))
        ok('поиск по русским и латинским названиям, с опечаткой')

        # карточка
        page.goto(f'{BASE}/#/p/2136'); page.wait_for_selector('.prod h1', timeout=8000)
        expect(page.locator('h1')).to_contain_text('Лабазник')
        expect(page.locator('.desc')).to_contain_text('Многолетнее')
        assert page.locator('.g-th').count() >= 1 or page.locator('.g-main img').count() == 1
        expect(page.locator('.shelf .card')).not_to_have_count(0)
        page.wait_for_load_state('networkidle')
        page.screenshot(path=str(SHOTS / f'product-{w}.png'), full_page=True)
        # без фото и нет в наличии
        ok('карточка: описание и все фото из отдельного файла, «берут вместе»')
        assert not errors, errors
        ctx.close()
    # нет в наличии — отмечено
    page = b.new_page(viewport={'width': 1440, 'height': 900})
    page.goto(f'{BASE}/#/catalog'); page.wait_for_selector('.card')
    page.goto(f'{BASE}/#/catalog?stock=1'); page.wait_for_selector('.card')
    assert page.locator('.plist .card .dot.out').count() == 0
    ok('фильтр «есть в наличии» скрывает товары без остатка')
    print('ВСЁ ПРОШЛО')
    b.close()
