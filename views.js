// Экраны «Пути», «Прогресс», «Как» + фотодневник (IndexedDB, только на телефоне).
(function () {
  'use strict';
  const { PATHS, PATH_ORDER, TESTS, BODY, SHOTS, TIMELINE, MACHINES } = window.C;
  const A = window.App, esc = A.esc;
  const S = () => A.S();

  // ---------- фотодневник ----------
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('put-photos', 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore('p', { keyPath: 'id', autoIncrement: true }); s.createIndex('shot', 'shot'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  async function photos(shot) {
    const d = await db();
    return new Promise(res => { const q = d.transaction('p').objectStore('p').index('shot').getAll(shot); q.onsuccess = () => res(q.result.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id)); q.onerror = () => res([]); });
  }
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
  }
  async function addPhoto(shot, file) {
    const blob = await shrink(file), d = await db();
    await new Promise((res, rej) => { const t = d.transaction('p', 'readwrite'); t.objectStore('p').add({ shot, d: A.today(), blob }); t.oncomplete = res; t.onerror = () => rej(t.error); });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  }
  async function delPhoto(id) { const d = await db(); await new Promise(res => { const t = d.transaction('p', 'readwrite'); t.objectStore('p').delete(id); t.oncomplete = res; }); }
  const urls = [];
  async function hydrate() {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const boxes = document.querySelectorAll('[data-thumbs]');
    for (const box of boxes) {
      const list = await photos(box.dataset.thumbs).catch(() => []);
      if (!list.length) { box.innerHTML = ''; continue; }
      const pick = list.length === 1 ? [list[0]] : [list[0], list[list.length - 1]];
      box.innerHTML = pick.map((p, i) => { const u = URL.createObjectURL(p.blob); urls.push(u); return `<figure><img src="${u}" alt="" data-act="photo" data-id="${p.id}"><figcaption>${i === 0 && pick.length > 1 ? 'было' : 'сейчас'} · ${A.fmtD(p.d)}</figcaption></figure>`; }).join('');
    }
  }

  // ---------- сроки фото ----------
  function shotState(g) {
    const s = S(), last = (s.shots[g.id] || []).slice(-1)[0];
    let due = last ? A.addDays(last, g.every) : null;
    if (!last && g.id === 'body' && s.settings.nextBody) due = s.settings.nextBody;
    if (!last && g.id !== 'body') due = s.tests.length ? A.today() : null;
    return { last, due };
  }
  function dueShots() {
    return SHOTS.map(g => ({ g, ...shotState(g) })).filter(x => x.due && A.diff(x.due, A.today()) >= 0)
      .map(x => ({ title: x.g.title, due: x.last ? `Прошло ${A.diff(x.last, A.today())} дн. — ${x.g.when.split('.')[0].toLowerCase()}.` : x.g.when }));
  }

  // ---------- Пути ----------
  function renderPaths() {
    const s = S();
    let h = `<header class="head"><h1>Пути</h1><div class="sub">Ступень вверх — по правилу трёх точек: 60 с комфортно, 3 занятия «не тянет», видно на фото.</div></header>`;
    PATH_ORDER.forEach(id => {
      const P = PATHS[id], cur = Math.min(s.paths[id] || 0, P.steps.length - 1), st = P.steps[cur];
      h += `<div class="card path"><div class="ph">${Figures.svg(st.fig)}<div class="sp"><h3>${esc(P.title)}</h3><div class="small muted">${esc(P.goal)}</div>
        <div class="pips">${P.steps.map((_, i) => `<i class="${i < cur ? 'd' : i === cur ? 'c' : ''}"></i>`).join('')}</div></div></div>
        <p class="small" style="margin-top:10px"><b>Сейчас:</b> ${esc(st.name)} · ${esc(A.doseText(st.dose))}<br><span class="muted">Дальше, когда: ${esc(st.crit)}</span></p>
        <details><summary>Все ступени${P.refs ? ' · ' + esc(P.refs) : ''}</summary><div class="steps">
        ${P.steps.map((x, i) => `<div class="step ${i < cur ? 'done' : i === cur ? 'cur' : ''}">${Figures.svg(x.fig)}<div><div class="sn">${i + 1}. ${esc(x.name)}</div><div class="sc">${esc(x.cues.join(' · '))}</div><div class="sc">→ ${esc(x.crit)}</div></div></div>`).join('')}
        ${P.horizon ? `<p class="note">Горизонт: ${esc(P.horizon)}</p>` : ''}${P.note ? `<p class="note">${esc(P.note)}</p>` : ''}</div></details>
        <div class="row" style="margin-top:10px">${cur > 0 ? `<button class="link" data-act="pathDown" data-p="${id}">← ступень назад</button>` : ''}<span class="sp"></span>
        ${cur < P.steps.length - 1 ? `<button class="btn sm" data-act="pathUp" data-p="${id}">Ступень освоена →</button>` : '<span class="small muted">последняя ступень</span>'}</div></div>`;
    });
    return h;
  }

  // ---------- Прогресс ----------
  function spark(vals) {
    if (vals.length < 2) return '';
    const mn = Math.min(...vals), mx = Math.max(...vals), w = 80, hh = 24;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(hh - (mx === mn ? hh / 2 : (v - mn) / (mx - mn) * hh)).toFixed(1)}`).join(' ');
    return `<svg width="${w}" height="${hh + 4}" viewBox="-2 -2 ${w + 4} ${hh + 4}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function records(list, fields, emptyTxt) {
    if (!list.length) return `<p class="small muted">${emptyTxt}</p>`;
    const cols = list.slice(-4);
    return `<div class="tbl"><table><tr><th></th>${cols.map(c => `<th>${A.fmtD(c.d)}</th>`).join('')}</tr>
      ${fields.map(f => `<tr><td>${esc(f.name)}<div class="tiny muted">${esc(f.unit)}</div></td>${cols.map(c => `<td>${A.num(c.v[f.id])}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }
  // тесты: по каждой позе старт и последняя цифра; нажать на цифру — исправить или удалить
  function testTable() {
    const cell = (f, x) => x ? `<button class="val" data-act="fixTest" data-d="${x.d}" data-f="${f.id}">${A.num(x.v)}</button><div class="tiny muted">${A.fmtD(x.d)}</div>` : '<span class="muted">—</span>';
    return `<div class="tbl"><table><tr><th></th><th>старт</th><th>сейчас</th></tr>${TESTS.map(f => { const hs = A.testHist(f.id); return `<tr><td>${esc(f.name)}<div class="tiny muted">${esc(f.unit.split(/[ ,:;]/)[0])}</div></td><td>${cell(f, hs[0])}</td><td>${cell(f, hs.length > 1 ? hs[hs.length - 1] : null)}</td></tr>`; }).join('')}</table></div>
      <p class="tiny muted">Ошибка в цифре — нажми на неё.</p>`;
  }
  const nextTest = () => TESTS.map(f => A.testHist(f.id).pop()).filter(Boolean).map(x => A.addDays(x.d, 28)).sort()[0];

  function renderProgress() {
    const s = S(), t = A.today(), wk = A.weekStart(t);
    let h = `<header class="head"><h1>Прогресс</h1><div class="sub">Первые 8 недель главное число — занятия в неделю.</div></header>`;
    // регулярность
    const weeks = []; for (let i = 7; i >= 0; i--) { const w = A.addDays(wk, -7 * i); weeks.push({ w, n: s.log.filter(e => A.COUNTED.includes(e.type) && A.weekStart(e.d) === w).length }); }
    const ok = weeks.filter(x => x.n >= 5).length;
    h += `<section id="sec-reg"><div class="card" style="padding:16px"><div class="row"><div><div class="big">${A.weekCount()}<span class="muted" style="font-size:22px"> / 5</span></div><div class="small muted">на этой неделе</div></div><span class="sp"></span><div style="text-align:right"><div class="big" style="font-size:30px">${ok}</div><div class="small muted">недель с 5+ из 8</div></div></div>
      <div class="weeks">${weeks.map(x => `<div class="${x.n >= 5 ? 'ok' : ''}" style="height:${Math.max(6, Math.min(x.n, 7) / 7 * 84)}px"><span>${A.fmtD(x.w)}</span></div>`).join('')}</div>
      <div class="cal">${Array.from({ length: 28 }, (_, i) => { const d = A.addDays(wk, i - 21), e = s.log.find(x => x.d === d); const c = e ? { gym: 'g', home: 'h', min: 'm' }[e.type] || '' : ''; return `<i class="${c} ${d === t ? 't' : ''}">${+d.slice(8)}</i>`; }).join('')}</div>
      <div class="legend"><span><i style="background:var(--ink)"></i>зал</span><span><i style="background:#6d665f"></i>дом</span><span><i style="background:var(--far)"></i>минимум</span></div></div></section>`;
    // тесты
    h += `<section id="sec-tests"><h2>Тесты гибкости</h2><p class="small muted">Раз в 4 недели, после силовой, на тёплое тело. ${s.tests.length ? 'Следующий — ' + A.fmtD(nextTest()) : 'Первый — на этой неделе'}.</p>
      ${s.tests.length ? testTable() : '<p class="small muted">Пока пусто — запиши старт-тест.</p>'}<button class="btn ghost" data-act="form" data-f="tests">Записать тест</button></section>`;
    // силовая
    const ms = Object.keys(MACHINES).map(m => ({ m, h: s.log.filter(e => e.w && e.w[m] && e.w[m].w != null && !e.w[m].skip).map(e => ({ d: e.d, w: e.w[m].w })) })).filter(x => x.h.length);
    h += `<section><h2>Силовая</h2>${ms.length ? `<div class="tbl"><table><tr><th>Тренажёр</th><th>старт</th><th>сейчас</th><th></th></tr>${ms.map(x => `<tr><td>${esc(MACHINES[x.m].name)}</td><td>${A.num(x.h[0].w)}</td><td><b>${A.num(x.h[x.h.length - 1].w)}</b></td><td>${spark(x.h.map(y => y.w))}</td></tr>`).join('')}</table></div>` : '<p class="small muted">Появится после первой записанной силовой.</p>'}</section>`;
    // фото и видео
    h += `<section id="sec-shots"><h2>Фото и видео</h2><p class="small muted">Фото хранятся только на этом телефоне. Оригиналы остаются в галерее.</p>`;
    SHOTS.forEach(g => {
      const st = shotState(g);
      const when = st.due ? (A.diff(st.due, t) >= 0 ? '<b style="color:var(--acc)">пора</b>' : 'следующие — ' + A.fmtD(st.due)) : (g.id === 'body' ? 'дату задай ниже' : 'вместе со старт-тестом');
      h += `<div class="card shot"><div class="row"><div class="sp"><h3>${esc(g.title)}</h3><div class="small muted">раз в ${g.every} дн. · ${when}${st.last ? ' · последние ' + A.fmtD(st.last) : ''}</div></div>
        <button class="btn sm" data-act="shotDone" data-g="${g.id}">Снято</button></div>
        <details style="border:0;padding:6px 0 0;margin:0;background:none"><summary class="small">Как снимать</summary><p class="small">${esc(g.when)}</p><ul class="plain small">${g.how.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>
        ${g.list.map(([id, name, view]) => `<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:10px"><div class="row"><div class="sp"><b class="small">${esc(name)}</b>${view ? `<div class="tiny muted">${esc(view)}</div>` : ''}</div>
          <label class="btn sm ghost file">+ фото<input type="file" accept="image/*" data-photo="${id}"></label></div><div class="thumbs" data-thumbs="${id}"></div></div>`).join('')}
        ${g.id === 'body' ? `<div class="form" style="margin-top:12px"><label class="wide">Следующие замеры<input type="date" data-set="nextBody" value="${esc(s.settings.nextBody || '')}"></label></div>` : ''}</div>`;
    });
    h += `</section>`;
    // тело
    h += `<section id="sec-body"><h2>Замеры тела</h2><p class="small muted">Раз в 4 недели: утром, до еды, одна техника ленты.</p>${records(s.body, BODY, 'Пока пусто.')}<button class="btn ghost" data-act="form" data-f="body">Записать замеры</button></section>`;
    return h;
  }

  // ---------- Как ----------
  function renderGuide() {
    return `<header class="head"><h1>Как это работает</h1><div class="sub">Коротко и часто — вместо длинно и иногда.</div></header>
      <h2>Система</h2><div class="card" style="padding:14px"><div class="kv">
        <span>Силовая закончилась</span><span>растяжка А или Б · 15–20 мин</span>
        <span>День без зала, вакуум сделан</span><span>Дом · 15 мин</span>
        <span>Переезд, нет сил, поздно</span><span>Минимум · 5 мин — засчитывается</span>
        <span>Хочется позаниматься с кем-то</span><span>Дом → «сменить на парное» · 20 мин</span>
        <span>Один день в неделю</span><span>отдых</span></div></div>
      <ul class="plain">
        <li><b>Первые 8 недель считать занятия, не сантиметры.</b> Цель — 5+ в неделю.</li>
        <li><b>Глубоко, до 7/10 — только А и Б после зала.</b> Дом и минимум — на 5/10, приятно.</li>
        <li><b>Пропуск силовой — не долг.</b> Пропуск растяжки = минимум, а не ноль.</li>
        <li><b>Две недели подряд меньше 5 — укоротить сессии, а не делать реже.</b></li>
        <li>Эффект одного занятия уходит за день-два. Чаще, чем он уходит, — и прогресс копится.</li>
        <li>Глубоко — не сразу после сна: утром тело тугое.</li></ul>
      <h2>Безопасность</h2><ul class="plain">
        <li>Тянет в мышце — нормально. <b>Боль в суставе, прострел, онемение, щемит поясница — стоп и ступень ниже.</b></li>
        <li>Прогиб начинается с плеч и груди. Щемит поясница — не хватает плеч.</li>
        <li>Ноющая боль под ягодицей — сбавить шпагат и складку: сухожилие легко перегрузить.</li>
        <li>Без пружинящих рывков. Глубже — на выдохе.</li>
        <li>Стойки: сначала учиться выходить, потом стоять. Голова пола не касается.</li>
        <li>Берёзка: одеяло под плечи, голову не поворачивать. Давление, глаукома, шея — сначала врач.</li></ul>
      <h2>Сроки — ориентиры</h2><p class="small muted">При 5+ занятиях в неделю, без травм.</p>
      <div class="tbl"><table class="tl">${TIMELINE.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table></div>
      <h2>Цели с картинок</h2><ul class="plain small">
        <li><b>1</b> — стойки на предплечьях, скорпионы, тигр</li><li><b>2</b> — стойки и прогиб у косяка</li><li><b>3</b> — мост на одной ноге</li>
        <li><b>4</b> — нога за головой из наклона</li><li><b>5</b> — ящерица и голубь</li><li><b>6</b> — шпагат</li><li><b>7</b> — король голубей по шагам</li></ul>
      <h2>Слабая сторона</h2><p class="small">Таймер начинает с неё, а в полушпагате и шпагате добавляет на неё ещё один подход.</p>
      <div class="seg" style="grid-template-columns:repeat(3,1fr)">${[['left', 'левая'], ['right', 'правая'], ['', 'одинаково']].map(([v, l]) => `<button class="${(S().settings.weak || '') === v ? 'on' : ''}" data-act="weak" data-v="${v}">${l}</button>`).join('')}</div>
      <h2>Данные</h2><p class="small">Всё хранится только в этом браузере на телефоне — никуда не отправляется. Чтобы показать занятие, нажми «Скопировать для журнала» и перешли текст. Раз в месяц стоит сохранять копию.</p>
      <button class="btn ghost" data-act="export">Скачать копию</button>
      <label class="btn ghost file" style="display:grid;place-items:center">Загрузить копию<input type="file" accept="application/json,.json" data-import></label>
      <button class="btn ghost" data-act="link">Ссылка для переноса на другое устройство</button>
      <button class="link" data-act="reset" style="margin-top:14px">Стереть всё</button>
      <h2>На главный экран</h2><p class="small">Chrome: ⋮ → «Добавить на главный экран». Откроется как приложение и будет работать без интернета.</p>
      <p class="tiny muted" style="margin-top:24px">Версия сайта: ${A.fmtD(A.VERSION)}. С интернетом обновляется сама.</p>`;
  }

  // ---------- формы и действия ----------
  function form(kind) {
    const fields = kind === 'tests' ? TESTS : BODY;
    A.sheet(`<h3>${kind === 'tests' ? 'Тест гибкости' : 'Замеры'} · ${A.fmtD(A.today())}</h3><p class="small muted">Пустые поля можно пропустить.</p>
      <div class="form">${fields.map(f => `<label><span>${esc(f.name)}<small>${esc(f.unit)}</small></span><input inputmode="decimal" data-ff="${f.id}"></label>`).join('')}</div>
      <button class="btn" data-act="saveForm" data-f="${kind}">Сохранить</button><button class="btn ghost" data-act="sheetClose">Отмена</button>`);
  }
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function act(a, b) {
    const s = S();
    switch (a) {
      case 'pathUp': A.sheet(`<h3>${esc(PATHS[b.dataset.p].title)}: дальше?</h3><ul class="plain"><li>держится 60 с комфортно</li><li>3 занятия подряд «не тянет»</li><li>видно на фото</li></ul><button class="btn" data-act="pathGo" data-p="${b.dataset.p}" data-dir="1">Да, все три — дальше</button><button class="btn ghost" data-act="sheetClose">Пока нет</button>`); break;
      case 'pathDown': A.sheet(`<h3>Шаг назад — это нормально</h3><p class="small">Если больно или поясница щемит, ступень ниже быстрее вернёт вперёд.</p><button class="btn" data-act="pathGo" data-p="${b.dataset.p}" data-dir="-1">Вернуться на ступень</button><button class="btn ghost" data-act="sheetClose">Отмена</button>`); break;
      case 'pathGo': { const p = b.dataset.p, from = s.paths[p] || 0, to = Math.max(0, Math.min(PATHS[p].steps.length - 1, from + +b.dataset.dir)); s.paths[p] = to; s.pathHist.push({ d: A.today(), p, from, to }); A.save(); A.sheet(); A.render(); A.toast(to > from ? 'Новая ступень ✓' : 'Ступень ниже'); break; }
      case 'form': form(b.dataset.f); break;
      case 'weak': s.settings.weak = b.dataset.v; A.save(); A.render(); A.toast(b.dataset.v ? 'Слабая сторона: ' + b.textContent : 'Стороны поровну'); break;
      case 'saveForm': {
        const v = {}; document.querySelectorAll('[data-ff]').forEach(i => { const n = A.toNum(i.value); if (n != null) v[i.dataset.ff] = n; });
        if (!Object.keys(v).length) { A.sheet(); break; }
        const list = b.dataset.f === 'tests' ? s.tests : s.body, t = A.today();
        const ex = list.find(x => x.d === t); if (ex) Object.assign(ex.v, v); else list.push({ d: t, v });
        A.save(); A.sheet(); A.render(); A.toast('Записано'); break;
      }
      case 'fixTest': {
        const f = TESTS.find(x => x.id === b.dataset.f), rec = s.tests.find(x => x.d === b.dataset.d), at = `data-d="${b.dataset.d}" data-f="${b.dataset.f}"`;
        A.sheet(`<h3>${esc(f.name)} · ${A.fmtD(rec.d)}</h3><div class="form" style="margin-top:12px"><label><span>Цифра<small>${esc(f.unit)}</small></span><input id="fixV" inputmode="decimal" value="${esc(String(rec.v[f.id]).replace('.', ','))}"></label></div>
          <button class="btn" data-act="fixSave" ${at}>Исправить</button><button class="btn ghost" data-act="fixDel" ${at}>Удалить и измерить заново</button><button class="btn ghost" data-act="sheetClose">Отмена</button>`); break;
      }
      case 'fixSave': case 'fixDel': {
        const rec = s.tests.find(x => x.d === b.dataset.d), n = a === 'fixSave' ? A.toNum(document.getElementById('fixV').value) : null;
        if (a === 'fixSave' && n == null) { A.toast('Впиши цифру'); break; }
        if (n != null) rec.v[b.dataset.f] = n; else delete rec.v[b.dataset.f];
        if (!Object.keys(rec.v).length) s.tests = s.tests.filter(x => x !== rec);
        A.save(); A.sheet(); A.render(); A.toast(n != null ? 'Исправлено' : 'Удалено — строка «Замер» снова появится в упражнении'); break;
      }
      case 'shotDone': { const g = b.dataset.g, arr = s.shots[g] = s.shots[g] || []; if (arr[arr.length - 1] !== A.today()) arr.push(A.today()); A.save(); A.render(); A.toast('Отмечено'); break; }
      case 'photo': A.sheet(`<img src="${b.src}" alt="" style="width:100%;border-radius:12px"><button class="btn ghost" data-act="photoDel" data-id="${b.dataset.id}">Удалить это фото</button><button class="btn" data-act="sheetClose">Закрыть</button>`); break;
      case 'photoDel': delPhoto(+b.dataset.id).then(() => { A.sheet(); A.render(); }); break;
      case 'export': download(`put-${A.today()}.json`, JSON.stringify(s)); break;
      case 'link': A.copyText(location.origin + location.pathname + '#import=' + A.b64enc(JSON.stringify({ replace: true, state: { ...s, draft: null } }))); break;
      case 'reset': A.sheet(`<h3>Стереть все записи?</h3><p class="small">Журнал, тесты, ступени и замеры. Фото в дневнике останутся.</p><button class="btn" data-act="resetGo">Стереть</button><button class="btn ghost" data-act="sheetClose">Отмена</button>`); break;
      case 'resetGo': A.setS(A.DEF()); A.sheet(); location.reload(); break;
    }
  }
  function change(ev) {
    const el = ev.target;
    if (el.dataset.photo && el.files[0]) { addPhoto(el.dataset.photo, el.files[0]).then(() => { A.toast('Фото добавлено'); hydrate(); }).catch(() => A.toast('Не получилось сохранить фото')); }
    if (el.dataset.set) { A.S().settings[el.dataset.set] = el.value; A.save(); A.render(); }
    if (el.hasAttribute('data-import') && el.files[0]) {
      el.files[0].text().then(txt => { const d = JSON.parse(txt); if (!d.log) throw 0; A.setS(Object.assign(A.DEF(), d)); A.toast('Копия загружена'); A.render(); }).catch(() => A.toast('Файл не подошёл'));
    }
  }

  window.V = {
    render: tab => tab === 'paths' ? renderPaths() : tab === 'progress' ? renderProgress() : renderGuide(),
    after: tab => { if (tab === 'progress') hydrate(); },
    act, change, dueShots,
  };
})();
