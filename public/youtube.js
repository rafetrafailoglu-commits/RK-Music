// YouTube integration uses the separately deployed Flask/yt-dlp service for
// public video metadata and the official YouTube embedded player for playback.
// It never extracts or downloads audio.
(() => {
  const input = document.querySelector('#search-input');
  const results = document.querySelector('#search-results');
  const caption = document.querySelector('#search-caption');
  if (!input || !results || !caption) return;

  const styles = document.createElement('style');
  styles.textContent = `
    .yt-result{display:flex;align-items:center;gap:12px;padding:9px 4px;min-height:78px;border-radius:10px}
    .yt-result:hover{background:#ffffff0b}.yt-result img{width:112px;aspect-ratio:16/9;object-fit:cover;border-radius:6px;background:#222}
    .yt-result-info{flex:1;min-width:0}.yt-result-info b,.yt-result-info small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .yt-result-info b{font-size:13px}.yt-result-info small{font-size:11px;color:#aaa;margin-top:5px}
    .yt-play{background:#ff3045;color:#fff;border-radius:20px;padding:9px 12px;font-size:11px;font-weight:700;white-space:nowrap}
    .yt-player-dialog{position:fixed;inset:0;z-index:35;background:#080808;display:none;flex-direction:column;padding:calc(12px + env(safe-area-inset-top,0px)) 18px calc(18px + env(safe-area-inset-bottom,0px))}
    .yt-player-dialog.open{display:flex}.yt-dialog-head{display:flex;align-items:center;gap:12px;min-height:54px}.yt-dialog-head button{width:42px;height:42px;border-radius:50%;background:#222;font-size:22px}
    .yt-dialog-title{font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}.yt-frame-wrap{width:100%;max-width:900px;margin:auto;aspect-ratio:16/9;background:#000;align-self:center}
    .yt-frame-wrap iframe{width:100%;height:100%;border:0}.yt-open-link{display:block;text-align:center;padding:15px;color:#ff8792;font-size:13px}
    @media(min-width:700px){.yt-player-dialog{padding-left:8vw;padding-right:8vw}.yt-frame-wrap{max-height:70vh}}
  `;
  document.head.append(styles);

  const dialog = document.createElement('section');
  dialog.className = 'yt-player-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'YouTube player');
  dialog.innerHTML = '<div class="yt-dialog-head"><button type="button" data-yt-close aria-label="Закрыть">⌄</button><div class="yt-dialog-title"></div></div><div class="yt-frame-wrap"></div><a class="yt-open-link" target="_blank" rel="noopener noreferrer">Если видео не воспроизводится — открыть на YouTube ↗</a>';
  document.body.append(dialog);

  let searchTimer;
  let requestController;
  let activeQuery = '';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  async function searchYouTube(query) {
    activeQuery = query;
    if (requestController) requestController.abort();
    requestController = new AbortController();
    caption.textContent = 'Ищем на YouTube через yt-dlp…';
    results.innerHTML = '<div class="empty-state">Загружаем результаты YouTube…</div>';
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: requestController.signal });
      const data = await response.json();
      if (activeQuery !== query) return;
      if (!response.ok) throw new Error(data.error || 'Не удалось выполнить поиск.');
      const items = Array.isArray(data.items) ? data.items : [];
      caption.textContent = `YouTube · ${items.length} результатов`;
      results.innerHTML = items.length ? items.map(item => {
        const id = String(item.id || '');
        const thumb = item.thumbnail || `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
        return `<article class="yt-result"><img src="${escape(thumb)}" alt="" loading="lazy"><div class="yt-result-info"><b>${escape(item.title)}</b><small>${escape(item.artist || 'YouTube')}</small></div><button class="yt-play" type="button" data-yt-id="${escape(id)}" data-yt-title="${escape(item.title)}" data-yt-artist="${escape(item.artist || 'YouTube')}">Слушать</button></article>`;
      }).join('') : '<div class="empty-state"><strong>Ничего не найдено</strong>Попробуй изменить запрос.</div>';
    } catch (error) {
      if (error.name === 'AbortError') return;
      caption.textContent = 'Поиск на YouTube недоступен';
      results.innerHTML = `<div class="empty-state"><strong>Не удалось подключиться к YouTube</strong>${escape(error.message)}<br><br>Демо-поиск доступен, когда поле поиска пустое.</div>`;
    }
  }

  input.addEventListener('input', () => {
    const query = input.value.trim();
    clearTimeout(searchTimer);
    if (!query) {
      activeQuery = '';
      if (requestController) requestController.abort();
      caption.textContent = 'Популярное сейчас';
      return;
    }
    searchTimer = setTimeout(() => searchYouTube(query), 450);
  });

  document.addEventListener('click', event => {
    const close = event.target.closest('[data-yt-close]');
    if (close) {
      dialog.classList.remove('open');
      dialog.querySelector('.yt-frame-wrap').replaceChildren();
      return;
    }
    const button = event.target.closest('[data-yt-id]');
    if (!button) return;
    const id = button.dataset.ytId;
    if (!/^[\w-]{11}$/.test(id)) return;
    dialog.querySelector('.yt-dialog-title').textContent = `${button.dataset.ytTitle} · ${button.dataset.ytArtist}`;
    dialog.querySelector('.yt-open-link').href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
    const frame = document.createElement('iframe');
    frame.title = `YouTube: ${button.dataset.ytTitle}`;
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&controls=1&rel=0`;
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allowFullscreen = true;
    dialog.querySelector('.yt-frame-wrap').replaceChildren(frame);
    dialog.classList.add('open');
  });

  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.querySelector('[data-yt-close]').click();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && dialog.classList.contains('open')) dialog.querySelector('[data-yt-close]').click();
  });
})();
