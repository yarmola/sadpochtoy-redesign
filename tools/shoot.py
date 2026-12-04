"""Скриншоты и проверки макета: python3 tools/shoot.py [base_url]. Нужен запущенный `npm run preview`."""
import sys, json
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173/'
OUT = 'screenshots/'
external, errors = set(), []
def watch(page):
    page.on('request', lambda r: (not r.url.startswith(('http://localhost', 'data:', 'blob:', 'file:'))) and external.add(r.url))
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
def go(page, h, wait=600):
    page.goto(BASE + '?today=2026-12-04' + h); page.wait_for_timeout(wait)
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, vp, mobile in [('desktop', {'width': 1440, 'height': 900}, False), ('mobile', {'width': 390, 'height': 844}, True)]:
        ctx = b.new_context(viewport=vp, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile, locale='ru-RU')
        page = ctx.new_page(); watch(page)
        go(page, '#/'); page.screenshot(path=f'{OUT}{name}-01-home.png')
        page.screenshot(path=f'{OUT}{name}-01-home-full.png', full_page=True)
        # превью товара из истории
        link = page.locator('a.plink').first
        if mobile: link.tap()
        else: link.hover()
        page.wait_for_timeout(400); page.screenshot(path=f'{OUT}{name}-02-story-peek.png')
        page.keyboard.press('Escape')
        go(page, '#/catalog'); page.screenshot(path=f'{OUT}{name}-03-catalog.png')
        go(page, '#/catalog/berries?stock=1&tags=Зимостойкое'); 
        page.evaluate("localStorage.setItem('view','list')"); go(page, '#/'); go(page, '#/catalog/berries?stock=1&tags=Зимостойкое')
        page.screenshot(path=f'{OUT}{name}-04-catalog-list.png'); page.evaluate("localStorage.setItem('view','grid')")
        if mobile:
            go(page, '#/catalog'); page.locator('#fopen').tap(); page.wait_for_timeout(300); page.screenshot(path=f'{OUT}{name}-05-filters.png')
        go(page, '#/')
        q = page.locator('#q'); q.click(); q.fill('октинидия'); page.wait_for_timeout(400)
        page.screenshot(path=f'{OUT}{name}-06-suggest-typo.png')
        q.fill('ujke,brf'); page.wait_for_timeout(400); page.screenshot(path=f'{OUT}{name}-07-suggest-layout.png')
        q.fill('хвойн'); page.wait_for_timeout(400); page.screenshot(path=f'{OUT}{name}-08-suggest-synonym.png')
        q.press('Enter'); page.wait_for_timeout(600); page.screenshot(path=f'{OUT}{name}-09-search-results.png')
        go(page, '#/p/2679'); page.screenshot(path=f'{OUT}{name}-10-product.png'); page.screenshot(path=f'{OUT}{name}-10-product-full.png', full_page=True)
        page.locator('#addBtn').click(); page.wait_for_timeout(300)
        go(page, '#/p/6279'); page.locator('#addBtn').click(); go(page, '#/p/3455'); page.locator('#addBtn').click()
        go(page, '#/cart'); page.evaluate("document.getElementById('toast')?.remove()"); page.screenshot(path=f'{OUT}{name}-11-cart.png', full_page=True)
        page.evaluate('localStorage.clear()')
        ctx.close()
    # проверка поиска
    ctx = b.new_context(); page = ctx.new_page(); watch(page); go(page, '#/')
    tests = ['октинидия', 'ujke,brf', 'кедр', 'сосна', 'водосбор', 'киви', 'ёлка', 'ели', 'калины красной', 'зимостойкие ягоды', 'Viburnum', 'кипарисовика', 'папоротник', 'для тени', 'голубки', 'жимолость амфора', 'xyzzy']
    res = page.evaluate("""async (tests) => { const m = await import('/src/search/engine.ts').catch(()=>null); return null }""", tests) if False else None
    for t in tests:
        page.goto(BASE + '#/search?q=' + t); page.wait_for_timeout(250)
        h = page.locator('.cat-head').inner_text().replace('\n', ' | ')
        names = page.locator('.card-title').all_inner_texts()[:4]
        print(f'{t!r:24} → {h[:80]!r} {names}')
    b.close()
print('external requests:', sorted(external) or 'нет')
print('errors:', errors or 'нет')
