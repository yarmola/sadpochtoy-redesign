"""Сквозной тест админки в локальном режиме + скриншоты всех разделов.

  npx vite --port 5180 &            # в КОПИИ проекта: тест пишет в content/
  python3 tests/admin-e2e.py http://localhost:5180 /path/to/copy screenshots/admin

Проверяет: создать/изменить/удалить товар (с фото), правка цены в строке, отмена удаления,
объявление, правка авто-слайда, контакты, публикация (запись на диск) и пересборка данных сайта.
"""
import json, re, sys, datetime, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright, expect

BASE, ROOT, SHOTS = sys.argv[1].rstrip('/'), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
SHOTS.mkdir(parents=True, exist_ok=True)
today = datetime.date.today()
ok = lambda m: print('  ✓', m)

def jpeg(path, color):
    Image.new('RGB', (2400, 1800), color).save(path, quality=90)
    return path

def publish(page):
    page.goto(f'{BASE}/admin/#/publish')
    page.click('#publish')
    expect(page.locator('.alert.ok')).to_be_visible(timeout=15000)
    expect(page.locator('.badge')).to_be_hidden()

with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, locale='ru-RU')
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.accept())  # beforeunload

    print('вход')
    page.goto(f'{BASE}/admin/')
    page.wait_for_selector('#go-local')
    page.screenshot(path=str(SHOTS / 'login-1440.png'))
    page.click('#go-local')
    page.wait_for_selector('.pt-row[data-sku]')
    ok('локальный режим, список товаров')

    print('цена в строке')
    row = page.locator('.pt-row[data-sku]').first
    sku0 = row.get_attribute('data-sku')
    price = row.locator('input[data-k=price]').first
    price.fill('4321'); price.press('Tab')
    expect(page.locator('.badge')).to_have_text('1')
    assert json.loads(page.evaluate("(s) => document.querySelector('.pt-row[data-sku=\"'+s+'\"] input[data-k=price]').value", sku0)) == 4321
    ok(f'цена товара {sku0} → 4321 в черновике')

    print('новый товар')
    page.click('a[href="#/products/new"]')
    page.fill('[name=name]', 'Ель тестовая')
    page.fill('[name=latin]', 'Picea testii')
    page.fill('[name="v0.label"]', 'C2, 30–40 см')
    page.fill('[name="v0.price"]', '1250')
    page.fill('[name="v0.stock"]', '3')
    sku = page.input_value('[name=sku]')
    slug = page.input_value('[name=slug]')
    assert slug.startswith('el-testovaya'), slug
    # проверка валидации: пустая цена второго варианта
    page.click('#addvar')
    page.click('button[type=submit]')
    expect(page.locator('[name="v1.price"][aria-invalid=true]')).to_be_visible()
    page.locator('[data-delvar="1"]').click()
    page.set_input_files('#files', [jpeg('/tmp/e2e-a.jpg', (90, 140, 80)), jpeg('/tmp/e2e-b.jpg', (180, 120, 60))])
    expect(page.locator('.ph')).to_have_count(2, timeout=15000)
    page.locator('.ph').nth(1).locator('[data-mv="-1"]').click()  # вторая фото становится главной
    page.screenshot(path=str(SHOTS / 'product-new-1440.png'), full_page=True)
    page.click('button[type=submit]')
    expect(page).to_have_url(re.compile(f'#/products/{sku}$'))
    ok(f'товар {sku} в черновике, валидация сработала, фото переставлены')
    publish(page)
    f = ROOT / f'content/products/{sku}.json'
    doc = json.loads(f.read_text())
    assert doc['name'] == 'Ель тестовая' and doc['variants'][0]['price'] == 1250 and len(doc['images']) == 2
    imgs = [ROOT / 'public' / p for p in doc['images']]
    assert all(p.exists() for p in imgs)
    w, h = Image.open(imgs[0]).size
    assert max(w, h) == 1600, (w, h)
    assert Image.open(imgs[0]).getpixel((5, 5))[0] > 150, 'порядок фото'
    assert Image.open(ROOT / 'public' / doc['thumbs'][0]).size[0] == 480
    assert json.loads((ROOT / f'content/products/{sku0}.json').read_text())['variants'][0]['price'] == 4321
    gen = json.loads((ROOT / 'public/data/catalog.json').read_text())
    assert any(p['sku'] == sku for p in gen) and len(gen) > 700
    det = json.loads((ROOT / f'public/data/p/{sku}.json').read_text())
    assert len(det['images']) == 2
    idx = {r['sku']: r for r in json.loads((ROOT / 'content/index/products.json').read_text())['rows']}
    assert sku in idx and idx[sku]['photos'] == 2 and len(idx[sku]['images']) == 1 and idx[sku]['variants'][0]['price'] == 1250
    assert idx[sku0]['variants'][0]['price'] == 4321
    ok(f'опубликовано: {f.name}, фото 1600 px + превью 480 px, индекс товаров и данные сайта пересобраны')

    print('правка товара')
    page.goto(f'{BASE}/admin/#/products/{sku}')
    page.fill('[name=description]', 'Компактная ель для **маленького** сада.\n- Растёт медленно\n- Зимостойкая')
    expect(page.locator('#desc-prev b')).to_have_text('маленького')
    page.check('[name=collections][value=new]')
    page.screenshot(path=str(SHOTS / 'product-edit-1440.png'), full_page=True)
    page.click('button[type=submit]')
    publish(page)
    doc = json.loads(f.read_text())
    assert '**маленького**' in doc['description'] and 'new' in doc['collections']
    ok('описание (Markdown) и подборка сохранены')

    print('предупреждение о несохранённом')
    page.goto(f'{BASE}/admin/#/products/{sku}')
    page.fill('[name=name]', 'Ель тестовая 2')
    page.click('a[data-nav=slides]')
    expect(page.locator('dialog.modal')).to_be_visible()
    page.click('dialog button[value=cancel]')
    expect(page.locator('[name=name]')).to_have_value('Ель тестовая 2')
    ok('уход с несохранённой формы спрашивает подтверждение')

    print('удаление и отмена')
    page.click('#del')
    page.click('dialog button[value=ok]')
    expect(page).to_have_url(re.compile('#/products$'))
    page.get_by_role('button', name='Отменить').click()
    page.fill('#f-q', sku)
    expect(page.locator(f'.pt-row[data-sku="{sku}"]')).to_be_visible()
    ok('удаление отменено')
    page.locator(f'.pt-row[data-sku="{sku}"] [data-act=del]').click()
    page.click('dialog button[value=ok]')
    expect(page.locator(f'.pt-row[data-sku="{sku}"]')).to_have_count(0)
    publish(page)
    assert not f.exists()
    assert sku not in {r['sku'] for r in json.loads((ROOT / 'content/index/products.json').read_text())['rows']}
    ok('товар удалён и удаление опубликовано')

    print('объявление')
    page.goto(f'{BASE}/admin/#/slides')
    page.click('#ann-add')
    d = page.locator('dialog.modal')
    d.locator('[name=title]').fill('Отправки возобновятся 20 апреля')
    d.locator('[name=text]').fill('До весны принимаем заказы с отправкой. [[cat:new|Новинки]] уже на сайте.')
    d.locator('[name=start]').fill(today.isoformat())
    d.locator('[name=end]').fill((today + datetime.timedelta(days=14)).isoformat())
    page.screenshot(path=str(SHOTS / 'slides-announcement-1440.png'))
    d.locator('button[value=ok]').click()
    first = page.locator('#sl-list .slide:not(.is-pin)').first
    expect(first.locator('h3')).to_have_text('Отправки возобновятся 20 апреля')
    ok('объявление с высоким приоритетом встало первым после закреплённых')

    print('правка авто-слайда')
    story = page.locator('#sl-list .slide', has=page.locator('.chip', has_text='заметка')).first
    sid = story.get_attribute('data-id')
    story.locator('[data-a=edit]').click()
    page.locator('dialog [name=title]').fill('Заказы на весну — уже сейчас')
    page.screenshot(path=str(SHOTS / 'slides-edit-1440.png'))
    page.click('dialog button[value=ok]')
    edited = page.locator(f'#sl-list .slide[data-id="{sid}"]')
    expect(edited.locator('h3')).to_have_text('Заказы на весну — уже сейчас')
    expect(edited.locator('.chip', has_text='изменён')).to_be_visible()
    auto = page.locator('#sl-list .slide', has=page.locator('.chip', has_text='авто')).first
    aid = auto.get_attribute('data-id')
    auto.locator('[data-a=pin]').click()
    expect(page.locator(f'#sl-list .slide[data-id="{aid}"]')).to_have_class('slide is-pin')
    ids = page.eval_on_selector_all('#sl-list .slide', 'els => els.map(e => [e.dataset.id, e.classList.contains("is-pin")])')
    assert all(pin for _, pin in ids[:[i for i, x in enumerate(ids) if x[0] == aid][0] + 1]), ids
    page.locator('#sl-list .slide').nth(3).locator('[data-a=hide]').click()
    expect(page.locator('#sl-list .slide.is-hidden')).to_have_count(1)
    page.locator('#sl-list .slide').nth(2).locator('[data-a=up]').click()
    # предпросмотр на другую дату: объявление за пределами окна исчезает
    page.fill('#sl-date', (today + datetime.timedelta(days=40)).isoformat()); page.dispatch_event('#sl-date', 'change')
    expect(page.locator('#sl-list h3', has_text='Отправки возобновятся')).to_have_count(0)
    page.click('#sl-today')
    page.screenshot(path=str(SHOTS / 'slides-1440.png'), full_page=True)
    ok('правка, закрепление, скрытие, перестановка, предпросмотр на дату')

    print('контакты')
    page.goto(f'{BASE}/admin/#/pages/contacts')
    page.fill('[name=hours]', 'Ежедневно 10:00–19:00, по договорённости')
    page.fill('[name=email]', 'не почта')
    page.click('.pgform .actbar button')
    expect(page.locator('[name=email][aria-invalid=true]')).to_be_visible()
    page.fill('[name=email]', 'pitomnik@sadpochtoy.ru')
    page.click('.pgform .actbar button')
    expect(page.locator('.badge')).to_be_visible()
    ok('контакты: валидация почты, часы работы')

    page.goto(f'{BASE}/admin/#/publish')
    page.screenshot(path=str(SHOTS / 'publish-1440.png'), full_page=True)
    publish(page)
    manual = json.loads((ROOT / 'content/slides/manual.json').read_text())['announcements']
    assert manual[0]['title'] == 'Отправки возобновятся 20 апреля' and manual[0]['priority'] == 'high'
    ov = json.loads((ROOT / 'content/slides/overrides.json').read_text())
    assert ov[sid]['title'] == 'Заказы на весну — уже сейчас' and ov[aid]['pin'] is True
    assert 'Ежедневно 10:00–19:00' in (ROOT / 'content/pages/contacts.md').read_text()
    site = json.loads((ROOT / 'src/generated/site.json').read_text())
    assert site['shop']['hours'].startswith('Ежедневно')
    slides = json.loads((ROOT / 'src/generated/slides.json').read_text())
    assert slides['manual'][0]['title'].startswith('Отправки')
    ok('опубликовано: manual.json, overrides.json, contacts.md; данные сайта пересобраны')

    print('быстрый уход после диалога (регрессия)')
    page.goto(f'{BASE}/admin/#/slides')
    page.click('#ann-add')
    d = page.locator('dialog.modal')
    d.locator('[name=title]').fill('Скрытое объявление с картинкой')
    d.locator('[name=text]').fill('Проверка.')
    d.locator('[name=start]').fill(today.isoformat()); d.locator('[name=end]').fill(today.isoformat())
    d.locator('#ann-file').set_input_files(jpeg('/tmp/e2e-c.jpg', (60, 90, 160)))
    expect(d.locator('[name=image]')).to_have_value(re.compile(r'^img/slides/.+\.jpg$'), timeout=10000)
    img = d.locator('[name=image]').input_value()
    d.locator('[name=hidden]').check()
    d.locator('button[value=ok]').click()
    page.goto(f'{BASE}/admin/#/publish')   # сразу, не дожидаясь закрытия диалога
    page.click('#publish')
    expect(page.locator('.alert.ok')).to_be_visible(timeout=15000)
    assert (ROOT / 'public' / img).exists(), 'картинка объявления не опубликована'
    assert any(a['image'] == img for a in json.loads((ROOT / 'content/slides/manual.json').read_text())['announcements'])
    ok('картинка объявления опубликована вместе с ним, ошибок перерисовки нет')

    print('публичный сайт видит изменения')
    pub = ctx.new_page()
    pub.goto(f'{BASE}/')
    expect(pub.locator('.story h3', has_text='Отправки возобновятся')).to_have_count(1, timeout=15000)
    expect(pub.locator('.story h3', has_text='Заказы на весну — уже сейчас')).to_have_count(1)
    ok('лента на главной: объявление и правка авто-слайда видны')
    pub.close()

    print('скриншоты разделов')
    # немного черновых правок, чтобы публикация показывала список
    page.goto(f'{BASE}/admin/#/products')
    page.fill('#f-q', '')
    p2 = page.locator('.pt-row[data-sku] input[data-k=stock]').nth(1); p2.fill('7'); p2.press('Tab')
    sections = [('products', '#/products'), ('product-edit', f'#/products/{sku0}'), ('slides', '#/slides'), ('pages-about', '#/pages/about'),
                ('pages-contacts', '#/pages/contacts'), ('pages-delivery', '#/pages/delivery'), ('pages-payment', '#/pages/payment'),
                ('pages-settings', '#/pages/settings'), ('categories', '#/categories'), ('publish', '#/publish')]
    for w, hgt in [(1440, 900), (390, 844)]:
        page.set_viewport_size({'width': w, 'height': hgt})
        for name, h in sections:
            page.goto(f'{BASE}/admin/{h}')
            page.wait_for_timeout(500)
            page.evaluate("document.getElementById('toasts')?.remove()")
            # для снимка во всю высоту «липкие» панели ставим на место, иначе они оказываются посреди картинки
            page.add_style_tag(content='.actbar{position:static!important}.side{position:static!important;height:auto!important}')
            page.screenshot(path=str(SHOTS / f'{name}-{w}.png'), full_page=(name not in ('products',)))
        if w == 390:
            page.goto(f'{BASE}/admin/#/slides')
            page.locator('#sl-list .slide [data-a=edit]').first.click()
            page.wait_for_timeout(300)
            page.screenshot(path=str(SHOTS / 'slides-edit-390.png'))
            page.click('dialog button[value=cancel]')
    lp = b.new_page(viewport={'width': 390, 'height': 844})
    lp.goto(f'{BASE}/admin/'); lp.evaluate("localStorage.clear()"); lp.reload(); lp.wait_for_selector('#go-local')
    lp.screenshot(path=str(SHOTS / 'login-390.png'), full_page=True)
    assert not errors, errors
    print('ВСЁ ПРОШЛО; ошибок JS нет')
    b.close()
