import { BY_SKU, SHOP } from '../data';
import { cart } from '../cart';
import { img } from '../components';
import { icon } from '../icons';
import { esc, rub, plural } from '../util';

const DELIVERY = [
  { id: 'spb', title: 'Самовывоз в Петербурге', sub: 'ул. Боровая, день выдачи согласуем с вами', icon: 'pin' },
  { id: 'cdek', title: 'СДЭК', sub: 'Оплата пересылки при получении', icon: 'truck' },
  { id: 'post', title: 'Почта России', sub: 'Тариф почты плюс коробка', icon: 'mail' },
  { id: 'ems', title: 'EMS', sub: 'Для дальних регионов и только весной', icon: 'truck' },
];

export function renderCart(main: HTMLElement) {
  const lines = cart.lines();
  if (!lines.length) {
    main.innerHTML = `<div class="wrap empty cart-empty">${icon('cart')}<h1>В корзине пока ничего нет</h1><p>Начать можно с главной: там заметки о том, что сейчас в саду.</p><a class="btn primary" href="#/">На главную</a> <a class="btn ghost" href="#/catalog">Каталог</a></div>`;
    return;
  }
  const delivery = sessionStorage.getItem('delivery') || 'cdek';
  const total = cart.total();
  const spbOnly = lines.filter((l) => BY_SKU.get(l.sku)!.variants.find((v) => v.id === l.variant)?.spbOnly);
  const needMin = delivery !== 'spb' && total < SHOP.minOrderPost;
  const n = cart.count();
  main.innerHTML = `
  <div class="wrap cartp">
    <h1>Корзина <span class="count">${n}</span></h1>
    <div class="cart-grid">
      <section aria-label="Товары">
        <ul class="lines">${lines.map((l) => {
          const p = BY_SKU.get(l.sku)!; const v = p.variants.find((x) => x.id === l.variant)!;
          return `<li class="line">
            <a class="line-img" href="#/p/${p.sku}" tabindex="-1">${img(p)}</a>
            <div class="line-main"><a href="#/p/${p.sku}" class="line-name">${esc(p.name)}</a><div class="muted">${esc(v.label)}${v.spbOnly ? ` · ${icon('pin')} самовывоз в Петербурге` : ''}</div></div>
            <div class="qty" role="group" aria-label="Количество"><button class="btn-icon" data-set="${l.sku}:${l.variant}:${l.qty - 1}" aria-label="Меньше">${icon('minus')}</button><output>${l.qty}</output><button class="btn-icon" data-set="${l.sku}:${l.variant}:${Math.min(l.qty + 1, Math.max(v.stock, 1))}" aria-label="Больше" ${l.qty >= v.stock ? 'disabled' : ''}>${icon('plus')}</button></div>
            <div class="line-sum">${rub(v.price * l.qty)}</div>
            <button class="btn-icon line-del" data-set="${l.sku}:${l.variant}:0" aria-label="Удалить ${esc(p.name)}">${icon('close')}</button>
          </li>`;
        }).join('')}</ul>
      </section>
      <aside class="checkout" aria-label="Оформление">
        <fieldset class="deliv"><legend>Получение</legend>
          ${DELIVERY.map((d) => `<label class="opt"><input type="radio" name="dl" value="${d.id}" ${d.id === delivery ? 'checked' : ''}>${icon(d.icon)}<span><b>${d.title}</b><small>${d.sub}</small></span></label>`).join('')}
        </fieldset>
        ${delivery !== 'spb' && spbOnly.length ? `<p class="warn">${icon('info')} В корзине есть растения, которые выдаём только в Петербурге (${spbOnly.length}). По почте их не отправим.</p>` : ''}
        ${needMin ? `<div class="minbar"><div class="bar"><span style="width:${Math.min(100, (total / SHOP.minOrderPost) * 100)}%"></span></div><p>Для отправки не хватает ${rub(SHOP.minOrderPost - total)}</p></div>` : ''}
        <div class="total"><span>Итого</span><b>${rub(total)}</b></div>
        <form id="order" class="order">
          <label class="field"><span>Имя</span><input name="name" required autocomplete="name"></label>
          <label class="field"><span>Мобильный телефон</span><input name="tel" type="tel" required autocomplete="tel" placeholder="+7"></label>
          <label class="field"><span>Эл. почта</span><input name="email" type="email" required autocomplete="email"></label>
          ${delivery !== 'spb' ? `<label class="field"><span>Город и пункт выдачи</span><input name="city" required autocomplete="address-level2"></label>` : ''}
          <label class="field"><span>Комментарий</span><textarea name="comment" rows="2" placeholder="Например, когда удобнее получить"></textarea></label>
          <button class="btn primary wide" ${needMin ? 'disabled' : ''}>Оформить резерв</button>
          <p class="muted small">Платить сейчас не нужно. В течение 3–7 дней пришлём письмо с реквизитами. Отправляем только по предоплате, наложенным платежом не работаем.</p>
        </form>
      </aside>
    </div>
  </div>`;
  main.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((b) => (b.onclick = () => { const [s, v, q] = b.dataset.set!.split(':'); cart.set(s, v, Number(q)); renderCart(main); }));
  main.querySelectorAll<HTMLInputElement>('input[name=dl]').forEach((r) => (r.onchange = () => { sessionStorage.setItem('delivery', r.value); renderCart(main); }));
  main.querySelector<HTMLFormElement>('#order')!.onsubmit = (e) => {
    e.preventDefault();
    const num = 'М-' + String(Date.now()).slice(-5);
    cart.clear();
    main.innerHTML = `<div class="wrap empty done">${icon('check')}<h1>Резерв оформлен</h1><p>Заказ ${num}. Письмо с подтверждением придёт сразу, реквизиты для оплаты следом, в течение 3–7 дней. Если писем нет, загляните в «Спам».</p><p class="muted small">Это макет, заказ никуда не ушёл.</p><a class="btn primary" href="#/">На главную</a></div>`;
    window.scrollTo(0, 0);
  };
}
