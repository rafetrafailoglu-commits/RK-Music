// Official Yandex Music handoff/embed integration. Search happens on Yandex Music;
// the app accepts only official Yandex Music iframe embed URLs supplied by the user.
(() => {
  const input = document.querySelector('#search-input');
  const results = document.querySelector('#search-results');
  const caption = document.querySelector('#search-caption');
  const page = document.querySelector('#page-search');
  if (!input || !results || !caption || !page) return;

  const KEY = 'rkm-yandex-music-v1';
  const state = { saved: [], history: [], current: null };
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}');
    state.saved = Array.isArray(parsed.saved) ? parsed.saved : [];
    state.history = Array.isArray(parsed.history) ? parsed.history : [];
  } catch { /* use empty local library */ }

  const css = document.createElement('style');
  css.textContent = `
    .ym-panel{margin:12px 0 20px;padding:15px;background:#141414;border:1px solid #252525;border-radius:14px}
    .ym-panel h2{font-size:16px;margin:0 0 7px}.ym-panel p{font-size:12px;line-height:1.55;color:#aaa;margin:0 0 12px}
    .ym-actions{display:flex;gap:8px;flex-wrap:wrap}.ym-button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:10px 14px;border:0;border-radius:24px;background:#ff3045;color:#fff;text-decoration:none;font-size:12px;font-weight:700;cursor:pointer}
    .ym-button.secondary{background:#272727;color:#eee}.ym-form{display:grid;gap:9px;margin-top:14px}.ym-form input{width:100%;min-height:46px;padding:0 12px;border-radius:9px;border:1px solid #333;background:#090909;color:#fff;font:inherit;font-size:12px}
    .ym-state{padding:10px 0;color:#aaa;font-size:12px}.ym-list{display:grid;gap:9px}.ym-item{display:flex;align-items:center;gap:10px;background:#151515;padding:10px;border-radius:10px}.ym-item-main{flex:1;min-width:0}.ym-item-main b,.ym-item-main small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ym-item-main b{font-size:12px}.ym-item-main small{font-size:10px;color:#999;margin-top:4px}.ym-icon{width:40px;height:40px;border:0;border-radius:50%;background:#272727;color:#fff;font-size:18px;cursor:pointer}.ym-player{position:fixed;inset:0;z-index:36;display:none;align-items:center;justify-content:center;background:#030303;padding:calc(18px + env(safe-area-inset-top,0px)) 15px calc(18px + env(safe-area-inset-bottom,0px))}.ym-player.open{display:flex}.ym-player-card{width:min(100%,600px);background:#121212;border-radius:16px;padding:12px;box-shadow:0 20px 70px #000b}.ym-player-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}.ym-player-head b{font-size:12px}.ym-frame{width:100%;height:min(68vh,440px);border:0;border-radius:8px;background:#000}.ym-close{width:40px;height:40px;border:0;border-radius:50%;background:#292929;color:white;font-size:22px}.ym-foot{font-size:10px;color:#999;line-height:1.5;padding:9px 3px 0}
  `;
  document.head.append(css);

  const panel = document.createElement('section');
  panel.className = 'ym-panel';
  panel.innerHTML = `<h2>Яндекс Музыка</h2><p>Поиск откроется на music.yandex.ru. Чтобы добавить трек сюда, на странице Яндекс Музыки выбери «Поделиться» → «Код для вставки» и вставь сюда iframe-код. Мы используем только официальный виджет — без извлечения аудио.</p><div class="ym-actions"><a class="ym-button" id="ym-search-link" href="https://music.yandex.ru" target="_blank" rel="noopener noreferrer">Искать в Яндекс Музыке ↗</a><button type="button" class="ym-button secondary" data-ym-tab="saved">Избранное</button><button type="button" class="ym-button secondary" data-ym-tab="history">История</button></div><form class="ym-form" id="ym-add-form"><input id="ym-embed-input" type="text" autocomplete="off" placeholder="Вставь код iframe Яндекс Музыки" aria-label="Код вставки Яндекс Музыки"><input id="ym-title-input" type="text" maxlength="120" autocomplete="off" placeholder="Название трека или плейлиста (необязательно)" aria-label="Название"><button class="ym-button" type="submit">Добавить в мою музыку</button></form><div class="ym-state" id="ym-message" aria-live="polite"></div></section>`;
  results.before(panel);

  const player = document.createElement('div');
  player.className = 'ym-player';
  player.setAttribute('role', 'dialog');
  player.setAttribute('aria-modal', 'true');
  player.setAttribute('aria-label', 'Плеер Яндекс Музыки');
  player.innerHTML = '<div class="ym-player-card"><div class="ym-player-head"><b id="ym-player-title">Яндекс Музыка</b><button type="button" class="ym-close" aria-label="Закрыть">×</button></div><iframe class="ym-frame" title="Встроенный плеер Яндекс Музыки" allow="autoplay; encrypted-media; fullscreen; clipboard-write" frameborder="0"></iframe><div class="ym-foot">Официальный виджет Яндекс Музыки. Доступность полного воспроизведения зависит от региона, аккаунта, подписки и правил Яндекса.</div></div>';
  document.body.append(player);

  const searchLink = panel.querySelector('#ym-search-link');
  const message = panel.querySelector('#ym-message');
  const list = document.createElement('div');
  list.className = 'ym-list';
  results.append(list);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const save = () => localStorage.setItem(KEY, JSON.stringify({ saved: state.saved.slice(0,100), history: state.history.slice(0,100) }));

  function officialEmbedSrc(raw) {
    const text = raw.trim();
    let src = text;
    if (text.startsWith('<')) {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      src = doc.querySelector('iframe')?.getAttribute('src') || '';
    }
    let url;
    try { url = new URL(src); } catch { return null; }
    if (url.protocol !== 'https:' || !['music.yandex.ru','music.yandex.com','music.yandex.kz','music.yandex.com.tr'].includes(url.hostname)) return null;
    if (!url.pathname.startsWith('/iframe/')) return null;
    return url.href;
  }
  function renderItems(items, kind) {
    if (!items.length) {
      list.innerHTML = `<div class="ym-state">${kind === 'saved' ? 'Пока ничего не добавлено. Найди музыку на Яндекс Музыке и вставь её официальный код сюда.' : 'История пока пуста.'}</div>`;
      return;
    }
    list.innerHTML = items.map((item, index) => `<article class="ym-item"><div class="ym-item-main"><b>${escape(item.title || 'Яндекс Музыка')}</b><small>Официальный виджет</small></div><button class="ym-icon" data-ym-play="${kind}:${index}" aria-label="Воспроизвести">▶</button>${kind === 'saved' ? `<button class="ym-icon" data-ym-remove="${index}" aria-label="Удалить">×</button>` : ''}</article>`).join('');
  }
  function openEmbed(item) {
    const iframe = player.querySelector('iframe');
    iframe.src = item.src;
    player.querySelector('#ym-player-title').textContent = item.title || 'Яндекс Музыка';
    player.classList.add('open');
    state.current = item;
    state.history = [item, ...state.history.filter(entry => entry.src !== item.src)].slice(0,100);
    save();
  }
  input.addEventListener('input', () => {
    const q = input.value.trim();
    searchLink.href = q ? `https://music.yandex.ru/search?text=${encodeURIComponent(q)}` : 'https://music.yandex.ru';
    // Do not display local demo matches as if they were Yandex search results.
    if (q) {
      caption.textContent = 'Поиск Яндекс Музыки';
      results.querySelector('.track-list')?.replaceChildren();
      message.textContent = 'Нажми «Искать в Яндекс Музыке». Затем через меню «Поделиться» скопируй код вставки трека и добавь его сюда.';
    } else {
      caption.textContent = 'Открой Яндекс Музыку, чтобы найти трек';
      message.textContent = '';
    }
  });
  panel.querySelector('#ym-add-form').addEventListener('submit', event => {
    event.preventDefault();
    const src = officialEmbedSrc(panel.querySelector('#ym-embed-input').value);
    if (!src) {
      message.textContent = 'Не распознан официальный iframe-код. Скопируй именно «Код для вставки» с music.yandex.ru.';
      return;
    }
    const title = panel.querySelector('#ym-title-input').value.trim() || 'Яндекс Музыка';
    if (!state.saved.some(item => item.src === src)) state.saved.unshift({ src, title });
    state.saved = state.saved.slice(0,100);
    save();
    panel.querySelector('#ym-embed-input').value = '';
    panel.querySelector('#ym-title-input').value = '';
    message.textContent = 'Добавлено в твою коллекцию на этом устройстве.';
    renderItems(state.saved, 'saved');
  });
  panel.addEventListener('click', event => {
    const tab = event.target.closest('[data-ym-tab]');
    if (tab) {
      caption.textContent = tab.dataset.ymTab === 'saved' ? 'Твоя музыка в Яндекс Музыке' : 'Недавно открытые виджеты';
      renderItems(tab.dataset.ymTab === 'saved' ? state.saved : state.history, tab.dataset.ymTab);
    }
  });
  results.addEventListener('click', event => {
    const playButton = event.target.closest('[data-ym-play]');
    if (playButton) {
      const [kind, index] = playButton.dataset.ymPlay.split(':');
      const item = (kind === 'saved' ? state.saved : state.history)[Number(index)];
      if (item) openEmbed(item);
      return;
    }
    const removeButton = event.target.closest('[data-ym-remove]');
    if (removeButton) {
      state.saved.splice(Number(removeButton.dataset.ymRemove), 1);
      save();
      renderItems(state.saved, 'saved');
    }
  });
  player.querySelector('.ym-close').addEventListener('click', () => {
    player.classList.remove('open');
    player.querySelector('iframe').src = 'about:blank';
  });
  player.addEventListener('click', event => {
    if (event.target === player) player.querySelector('.ym-close').click();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && player.classList.contains('open')) player.querySelector('.ym-close').click();
  });

  caption.textContent = 'Открой Яндекс Музыку, чтобы найти трек';
  renderItems(state.saved, 'saved');
})();
