// Ядро: состояние, даты, экран «Сегодня», таймер.
(function () {
  'use strict';
  const { EX, MACHINES, STRENGTH, PATHS, PATH_ORDER, SESSIONS } = window.C;
  const KEY = 'put.v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- даты ----------
  const pad2 = n => String(n).padStart(2, '0');
  const ds = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => ds(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ds(d); };
  const diff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5); // b - a, дни
  const weekStart = s => { const d = parse(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ds(d); };
  const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const fmtD = s => { const d = parse(s); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}`; };
  const fmtLong = s => { const d = parse(s); return `${WD[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`; };
  const num = n => (n == null || n === '' || isNaN(n)) ? '—' : String(Math.round(n * 100) / 100).replace('.', ',');
  const toNum = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };

  // ---------- состояние ----------
  const DEF = () => ({ v: 1, log: [], draft: null, paths: {}, pathHist: [], tests: [], body: [], shots: { flex: [], skill: [], body: [] }, settings: {} });
  let S;
  function load() {
    try { S = Object.assign(DEF(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { S = DEF(); }
    PATH_ORDER.forEach(p => { if (S.paths[p] == null) S.paths[p] = 0; });
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
  const COUNTED = ['gym', 'home', 'min'];
  const TYPE_NAME = { gym: 'Зал', home: 'Дом', min: 'Минимум', rest: 'Отдых' };
  const weekCount = (s = today()) => { const w = weekStart(s); return S.log.filter(e => COUNTED.includes(e.type) && weekStart(e.d) === w).length; };
  const lastGym = () => [...S.log].reverse().find(e => e.type === 'gym');

  // ---------- сессии ----------
  function doseText(d) {
    if (!d) return '';
    if (d.text) return d.text;
    const p = [];
    if (d.hold) { const t = d.hold >= 60 && d.hold % 60 === 0 ? `${d.hold / 60} мин` : `${d.hold} с`; p.push((d.sets > 1 ? `${d.sets} × ` : '') + t); }
    if (d.reps) p.push(d.reps);
    if (d.sides === 2) p.push('на сторону');
    return p.join(' · ');
  }
  function resolve(item) {
    if (item.ex) { const e = EX[item.ex]; return { ...e, id: item.ex, dose: item.dose || e.dose }; }
    const P = PATHS[item.path], i = Math.min(S.paths[item.path] || 0, P.steps.length - 1), st = P.steps[i];
    return { ...st, id: item.path, path: item.path, dose: item.dose || st.dose, badge: `${P.title} · ступень ${i + 1} из ${P.steps.length}` };
  }
  const sessionItems = key => SESSIONS[key].items.map(resolve);

  function suggestType() {
    const t = today(), lg = lastGym();
    if (weekCount() >= 6) return 'rest';
    if (!lg) return 'gym';
    return diff(lg.d, t) >= 2 ? 'gym' : 'home';
  }
  function newDraft(type) {
    const lg = lastGym();
    return { d: today(), type, s: lg && lg.s === '1' ? '2' : '1', st: lg && lg.st === 'A' ? 'B' : 'A', done: {}, w: {}, extra: [], t0: null };
  }
  // время занятия: от первой отметки до последней
  const touch = dr => { if (dr) { if (!dr.t0) dr.t0 = Date.now(); dr.t1 = Date.now(); } };
  const weakLabel = () => S.settings.weak === 'left' ? 'левая' : S.settings.weak === 'right' ? 'правая' : '';
  function draft() {
    if (!S.draft || S.draft.d !== today()) { S.draft = newDraft(suggestType()); save(); }
    return S.draft;
  }
  // какая растяжка у занятия: А/Б после зала, дома обычная (D) или парная (V), минимум
  const stretchKey = x => x.type === 'gym' ? x.st : x.type === 'home' ? (x.hv || 'D') : x.type === 'min' ? 'M' : null;

  function lastW(mid) {
    for (let i = S.log.length - 1; i >= 0; i--) { const w = S.log[i].w && S.log[i].w[mid]; if (w && w.w != null) return { ...w, d: S.log[i].d }; }
    return null;
  }
  const stepOf = mid => (S.settings.step && S.settings.step[mid]) || 2.5;
  function hintW(last, mid) {
    if (!last) return '';
    const step = stepOf(mid), reps = last.reps || 15, full = (last.sets || []).filter(Boolean).length >= 3;
    if (last.feel === 'тяжело') return ' → держать вес';
    if (full && reps < 15) return ' → добавляй повторы до 15';
    if (full && last.feel === 'легко') return ` → можно <b>${num(last.w + step)}</b>${step / Math.max(last.w, 1) >= 0.2 ? ', сначала по 10–12 повторов' : ''}`;
    return '';
  }

  // ---------- рендер «Сегодня» ----------
  function poseCard(it, key, done) {
    const timer = it.dose && it.dose.hold ? `<button class="tm" data-act="timer" data-k="${key}" aria-label="Таймер">▶ ${it.dose.hold} с</button>` : '';
    return `<div class="card ${done ? 'done' : ''}" data-k="${key}">
      <div class="pose" data-act="open">
        ${Figures.svg(it.fig)}
        <div><div class="nm">${esc(it.name)}</div><div class="ds">${esc(doseText(it.dose))}${it.weakExtra && weakLabel() && it.dose && it.dose.sides === 2 ? ' · ' + weakLabel() + ' +1' : ''}</div>${it.badge ? `<span class="badge">${esc(it.badge)}</span>` : ''}</div>
        <div class="acts"><button class="ck ${done ? 'on' : ''}" data-act="check" data-k="${key}" aria-label="Сделано">${done ? '✓' : ''}</button>${timer}</div>
      </div>
      ${(() => { const tf = testDue(TEST_AT()[it.id] || []); return tf.length ? inlineTest(tf) : ''; })()}
      <div class="cues"><ul>${(it.cues || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul>${it.why ? `<p class="why">Зачем: ${esc(it.why)}</p>` : ''}</div>
    </div>`;
  }
  function exRow(mid, dr) {
    const m = MACHINES[mid], cur = dr.w[mid] || {}, last = lastW(mid);
    const val = cur.w ?? (last ? last.w : '');
    const sets = cur.sets || [0, 0, 0];
    const reps = cur.reps ?? (last && last.reps) ?? 15;
    const ln = last ? (last.sets || []).filter(Boolean).length : 0;
    const lastTxt = last ? `прошлый раз ${fmtD(last.d)}: ${num(last.w)} кг${ln ? ' · ' + ln + '×' + (last.reps || 15) : ''}${last.feel ? ' · ' + last.feel : ''}${hintW(last, mid)}` : 'первый раз — записать стартовый вес';
    return `<div class="card ex ${cur.skip ? 'off' : ''}" data-m="${mid}">
      <div class="top"><span class="nm">${esc(m.name)}</span><span class="sp"></span><button class="chip" data-act="step" data-m="${mid}" aria-label="Шаг веса">шаг ${num(stepOf(mid))}</button><button class="link" data-act="skip" data-m="${mid}">${cur.skip ? 'вернуть' : 'пропустить'}</button></div>
      <div class="last"><span class="en">${esc(m.en)}</span> · ${lastTxt}${m.note ? ' · ' + esc(m.note) : ''}</div>
      <div class="ctl">
        <div class="wt"><button data-act="wdec" data-m="${mid}" aria-label="Меньше">−</button><input inputmode="decimal" data-w="${mid}" value="${esc(val === '' ? '' : String(val).replace('.', ','))}" placeholder="вес" aria-label="Вес"><span>кг</span><button data-act="winc" data-m="${mid}" aria-label="Больше">+</button></div>
        <div class="sets">${sets.map((v, i) => `<button class="set ${v ? 'on' : ''}" data-act="set" data-m="${mid}" data-i="${i}" aria-label="Подход ${i + 1}">${reps}</button>`).join('')}</div>
      </div>
      <div class="feel">${['легко', 'норм', 'тяжело'].map(f => `<button class="${cur.feel === f ? 'on' : ''}" data-act="feel" data-m="${mid}" data-f="${f}">${f}</button>`).join('')}</div>
      <div class="reprow"><span>Повторов в подходе</span><div class="wt rp"><button data-act="rdec" data-m="${mid}" aria-label="Меньше повторов">−</button><span class="rv">${reps}</span><button data-act="rinc" data-m="${mid}" aria-label="Больше повторов">+</button></div></div>
    </div>`;
  }

  // ---------- замер внутри растяжки ----------
  // у каждого поля теста свой срок: ещё не мерили, прошло 28 дней или записано сегодня (можно поправить)
  const testHist = f => S.tests.filter(x => x.v[f] != null).map(x => ({ d: x.d, v: x.v[f] }));
  function testDue(group) {
    const t = today();
    return (group || []).filter(f => { const l = testHist(f).pop(); return !l || l.d === t || diff(l.d, t) >= 28; });
  }
  const TEST_AT = () => window.C.TEST_AT || {};
  function testFields(sk, gym) {
    const ids = SESSIONS[sk].items.map(i => i.ex || i.path).concat(gym ? ['plank'] : []);
    return testDue([].concat(...ids.map(id => TEST_AT()[id] || [])));
  }
  function inlineTest(fields) {
    const todayRec = S.tests.find(x => x.d === today());
    const F = window.C.TESTS.filter(f => fields.includes(f.id));
    const done = todayRec && F.every(f => todayRec.v[f.id] != null);
    return `<div class="tin"><b>Замер</b>${F.map(f => `<label>${esc(f.short)}<input inputmode="decimal" data-tf="${f.id}" value="${todayRec && todayRec.v[f.id] != null ? esc(String(todayRec.v[f.id]).replace('.', ',')) : ''}" aria-label="${esc(f.name)}"></label>`).join('')}
      <button class="btn sm ${done ? 'ghost' : ''}" data-act="saveTest">${done ? '✓' : 'записать'}</button><div class="tu">${esc(F[0].unit)} · раз в месяц</div></div>`;
  }
  function testCard(fields) {
    const todayRec = S.tests.find(x => x.d === today());
    const F = window.C.TESTS.filter(f => fields.includes(f.id));
    const saved = todayRec && F.every(f => todayRec.v[f.id] != null);
    const isStart = F.every(f => testHist(f.id).every(x => x.d === today()));
    return `<div class="card" style="padding:14px"><h3>Замер · ${isStart ? 'старт-тест' : 'раз в месяц'}</h3>
      <p class="small muted">Пока тело тёплое — пара минут. Пустое можно пропустить. Мерить рулеткой; нет её — положить рядом телефон как линейку (~15 см). Фото — зум 1×, не 0,5×.</p>
      <div class="form" style="margin-top:8px">${F.map(f => `<label><span>${esc(f.name)}<small>${esc(f.unit)}</small></span><input inputmode="decimal" data-tf="${f.id}" value="${todayRec && todayRec.v[f.id] != null ? esc(String(todayRec.v[f.id]).replace('.', ',')) : ''}"></label>`).join('')}</div>
      <button class="btn ${saved ? 'ghost' : ''}" data-act="saveTest">${saved ? 'Записано ✓ — обновить' : 'Записать замер'}</button></div>`;
  }

  function banners() {
    const out = [];
    window.V && window.V.dueShots().forEach(g => out.push(['▣', g.title, g.due, 'shots']));
    return out.slice(0, 2).map(b => `<button class="banner acc" data-act="goto" data-to="progress" data-sec="${b[3]}" style="width:100%;text-align:left"><span class="ic">${b[0]}</span><span><b>${esc(b[1])}</b>${esc(b[2])}</span></button>`).join('');
  }

  function renderToday() {
    const t = today(), done = S.log.find(e => e.d === t && e.type !== 'rest');
    const wc = weekCount();
    let html = `<header class="head"><h1>${fmtLong(t).replace(/^./, c => c.toUpperCase())}</h1>
      <div class="sub"><span class="dots">${[0, 1, 2, 3, 4].map(i => `<i class="${i < wc ? 'f' : ''}"></i>`).join('')}</span><span>неделя: ${wc} из 5</span></div></header>`;
    if (done) return html + doneView(done);
    const dr = draft(), sug = suggestType();
    html += `<div class="seg" role="tablist">${['gym', 'home', 'min', 'rest'].map(k => `<button class="${dr.type === k ? 'on' : ''}" data-act="type" data-t="${k}">${TYPE_NAME[k]}${sug === k && dr.type !== k ? '<span class="hint">совет</span>' : ''}</button>`).join('')}</div>`;
    html += banners();
    if (dr.type === 'rest') {
      return html + `<div class="calm">${Figures.svg('knees_chest')}<h2>Отдых</h2><p class="muted">Один день в неделю — без всего. Если тянет подвигаться — минимум на 5 минут.</p><button class="btn ghost" data-act="type" data-t="min">Сделать минимум</button></div>`;
    }
    if (dr.type === 'gym') {
      const tpl = STRENGTH[dr.s], list = [...tpl.items, ...dr.extra];
      const free = Object.keys(MACHINES).filter(m => !list.includes(m));
      html += `<section class="block"><div class="bh"><h2>Разминка</h2></div>${poseCard(resolve({ ex: 'walk' }), 'W:0', dr.done['W:0'])}</section>`;
      html += `<section class="block"><div class="bh"><h2>${tpl.title}</h2><button class="swap" data-act="swapS">сменить на ${dr.s === '1' ? '2' : '1'}</button></div><p class="meta">тренажёры · 3 × 15 · лёгкий вес</p>
        ${list.map(m => exRow(m, dr)).join('')}
        ${free.length ? `<select class="add" data-act="addEx" aria-label="Добавить упражнение"><option value="">+ добавить упражнение</option>${free.map(m => `<option value="${m}">${esc(MACHINES[m].name)}</option>`).join('')}</select>` : ''}
        ${poseCard({ id: 'plank', name: 'Планка + вакуум', fig: 'plank', dose: { hold: 45, sets: 1 }, cues: ['Планка на предплечьях — до 60 с', 'Вакуум — как обычно'] }, 'P:0', dr.done['P:0'])}
        <p class="tiny muted">Все подходы по 15 легко → в следующий раз +2,5. Тяжело → держать вес.</p></section>`;
    }
    const sk = stretchKey(dr), ses = SESSIONS[sk];
    html += `<section class="block"><div class="bh"><h2>${ses.title}</h2>${dr.type === 'gym' ? `<button class="swap" data-act="swapA">сменить на ${dr.st === 'A' ? 'Б' : 'А'}</button>` : dr.type === 'home' ? `<button class="swap" data-act="swapH">${sk === 'V' ? 'сменить на обычное' : 'сменить на парное'}</button>` : ''}</div><p class="meta">${ses.sub} · ${ses.min} мин · ${ses.depth}</p>
      ${sessionItems(sk).map((it, i) => poseCard(it, `${sk}:${i}`, dr.done[`${sk}:${i}`])).join('')}</section>`;
    const keys = (dr.type === 'gym' ? ['W:0', 'P:0'] : []).concat(ses.items.map((_, i) => `${sk}:${i}`));
    html += `<button class="btn" data-act="finish">Завершить · ${keys.filter(k => dr.done[k]).length} из ${keys.length}</button>
      <p class="tiny muted" style="text-align:center;margin-top:8px">Тянет в мышце — норм. Боль в суставе, прострел, щемит поясница — стоп и ступень ниже.</p>`;
    return html;
  }

  function summary(e) {
    const lines = [`**${fmtD(e.d)} · ${TYPE_NAME[e.type]}** — ${e.min || '?'} мин`];
    if (e.type === 'gym') {
      const ws = Object.entries(e.w || {}).filter(([, v]) => !v.skip && (v.w != null || (v.sets || []).some(Boolean)));
      lines.push(`${STRENGTH[e.s].title}: ` + (ws.map(([m, v]) => { const n = (v.sets || []).filter(Boolean).length; return `${MACHINES[m].name} ${num(v.w)} кг${n ? ' ' + n + '×' + (v.reps || 15) : ''}${v.feel ? ' (' + v.feel + ')' : ''}`; }).join(' · ') || '—'));
    }
    if (e.plank) lines.push('Планка + вакуум ✓');
    const sk = stretchKey(e);
    if (sk && e.items && e.items.length) {
      const items = (e.items || []);
      lines.push(`${SESSIONS[sk].title}: ${items.filter(x => x.ok).length}/${items.length} — ${items.map(x => x.ok ? x.n : `~~${x.n}~~`).join(', ')}`);
    }
    if (e.note) lines.push(`Заметка: ${e.note}`);
    const rec = (list, fields, title) => {
      const r = list.find(x => x.d === e.d); if (!r) return;
      lines.push(`${title}: ` + fields.filter(f => r.v[f.id] != null).map(f => `${f.name.toLowerCase()} ${num(r.v[f.id])} ${f.unit.split(/[ ,:]/)[0]}`).join(' · '));
    };
    rec(S.tests, window.C.TESTS, 'Тест');
    rec(S.body, window.C.BODY, 'Замеры');
    const steps = S.pathHist.filter(h => h.d === e.d);
    if (steps.length) lines.push('Ступени: ' + steps.map(h => `${PATHS[h.p].title} ${h.from + 1} → ${h.to + 1}`).join(' · '));
    return lines.join('\n');
  }
  function doneView(e) {
    return `<div class="donebox"><h2 style="margin-top:0">Сделано ✓</h2><p class="muted">${esc(TYPE_NAME[e.type])}${e.min ? ' · ' + e.min + ' мин' : ''}. До цели недели: ${Math.max(0, 5 - weekCount())}.</p>
      <pre class="small" style="white-space:pre-wrap;font-family:var(--sans);margin:10px 0 0">${esc(summary(e))}</pre>
      <button class="btn" data-act="copy" data-d="${e.d}">Скопировать для журнала</button>
      <button class="btn ghost" data-act="undo" data-d="${e.d}">Вернуть в работу</button></div>
      ${(() => { const sk = e.type === 'min' ? null : stretchKey(e); const f = sk ? testFields(sk, e.type === 'gym') : []; return f.length ? testCard(f) : ''; })()}`;
  }

  // ---------- таймер ----------
  let T = null, audio = null, wake = null;
  function beep(f = 880, ms = 120, vol = .15) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = f; g.gain.value = vol; o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + ms / 1000);
    } catch (e) { /* без звука */ }
  }
  const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } };
  function startTimer(key) {
    const it = itemByKey(key); if (!it || !it.dose || !it.dose.hold) return;
    const d = it.dose, seq = [], wl = weakLabel();
    const sides = d.sides === 2 ? (S.settings.weak === 'left' ? ['левая', 'правая'] : ['правая', 'левая']) : [''];
    for (let s = 1; s <= (d.sets || 1); s++) sides.forEach(sd => {
      seq.push({ ph: 'prep', sec: seq.length ? 8 : 5, s, sd });
      seq.push({ ph: 'hold', sec: d.hold, s, sd });
    });
    if (d.sides === 2 && wl && it.weakExtra) {
      seq.push({ ph: 'prep', sec: 8, s: d.sets || 1, sd: wl + ' · ещё раз' });
      seq.push({ ph: 'hold', sec: d.hold, s: d.sets || 1, sd: wl + ' · ещё раз' });
    }
    touch(draft()); save();
    T = { key, it, seq, i: 0, left: seq[0].sec, paused: false, tick: null, sets: d.sets || 1 };
    if ('wakeLock' in navigator) navigator.wakeLock.request('screen').then(w => wake = w).catch(() => { });
    beep(660, 60, .05);
    $('#timer').hidden = false; drawTimer();
    T.tick = setInterval(step, 1000);
  }
  function step() {
    if (!T || T.paused) return;
    T.left--;
    if (T.left <= 3 && T.left > 0) beep(T.seq[T.i].ph === 'prep' ? 660 : 520, 70, .08);
    if (T.left <= 0) {
      T.i++;
      if (T.i >= T.seq.length) { beep(990, 400); buzz([120, 80, 120]); finishTimer(true); return; }
      T.left = T.seq[T.i].sec;
      if (T.seq[T.i].ph === 'hold') { beep(880, 250); buzz(200); } else { beep(740, 200); buzz([80, 60, 80]); }
    }
    drawTimer();
  }
  function drawTimer() {
    const c = T.seq[T.i];
    $('#timer').innerHTML = `${Figures.svg(T.it.fig)}<div class="lbl">${esc(T.it.name)}</div>
      <div class="ph">${c.ph === 'prep' ? (T.i ? 'смена — приготовиться' : 'приготовиться') : 'держим'}</div>
      <div class="num">${T.left}</div>
      <div class="lbl">подход ${c.s} из ${T.sets}${c.sd ? ' · ' + c.sd : ''}</div>
      <div class="ctrl"><button data-act="tpause">${T.paused ? 'дальше' : 'пауза'}</button><button data-act="tskip">пропуск</button><button class="pri" data-act="tclose">закрыть</button></div>`;
  }
  function finishTimer(ok) {
    clearInterval(T.tick);
    if (ok) { const dr = draft(); dr.done[T.key] = true; touch(dr); save(); toast('Готово — отмечено'); }
    T = null; $('#timer').hidden = true; $('#timer').innerHTML = '';
    if (wake) { wake.release().catch(() => { }); wake = null; }
    render();
  }
  function itemByKey(key) {
    const [sk, i] = key.split(':');
    if (sk === 'W') return resolve({ ex: 'walk' });
    if (sk === 'P') return { name: 'Планка + вакуум', fig: 'plank', dose: { hold: 45, sets: 1 } };
    return sessionItems(sk)[+i];
  }

  // ---------- общие ----------
  let tab = 'today', toastT;
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2200); }
  function sheet(html) { const el = $('#sheet'); if (!html) { el.hidden = true; el.innerHTML = ''; return; } el.innerHTML = `<div class="in">${html}</div>`; el.hidden = false; }
  function render(keepScroll = true) {
    const y = window.scrollY;
    const v = $('#view');
    v.innerHTML = tab === 'today' ? renderToday() : window.V.render(tab);
    window.V && window.V.after && window.V.after(tab);
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    if (keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); toast('Скопировано'); }
    catch (e) { sheet(`<h3>Скопируй текст</h3><textarea readonly>${esc(txt)}</textarea><button class="btn" data-act="sheetClose">Готово</button>`); }
  }

  function finish() {
    const dr = draft(), sk = stretchKey(dr);
    const nominal = SESSIONS[sk].min + (dr.type === 'gym' ? 60 : 0);
    const mins = dr.t0 ? Math.round(((dr.t1 || Date.now()) - dr.t0) / 60000) + 3 : 0;
    const guess = mins >= 5 && mins <= nominal * 2.5 ? mins : nominal;
    sheet(`<h3>Записать занятие</h3><div class="form" style="margin-top:12px">
      <label>Минут<input id="fMin" inputmode="numeric" value="${guess}"></label>
      <label style="grid-template-columns:1fr">Заметка (по желанию)<input id="fNote" placeholder="например: левая сторона тянет сильнее"></label></div>
      <button class="btn" data-act="saveLog">Сохранить</button><button class="btn ghost" data-act="sheetClose">Ещё не всё</button>`);
  }
  function saveLog() {
    const dr = draft(), sk = stretchKey(dr);
    const items = sessionItems(sk).map((it, i) => ({ n: it.name.toLowerCase(), ok: !!dr.done[`${sk}:${i}`] }));
    const e = { d: dr.d, type: dr.type, s: dr.type === 'gym' ? dr.s : null, st: dr.type === 'gym' ? dr.st : null, hv: dr.type === 'home' ? sk : null, min: toNum($('#fMin').value), note: $('#fNote').value.trim(), w: dr.type === 'gym' ? dr.w : {}, plank: !!dr.done['P:0'], items, done: { ...dr.done }, extra: dr.extra || [], steps: { ...S.paths } };
    S.log = S.log.filter(x => x.d !== e.d); S.log.push(e); S.log.sort((a, b) => a.d < b.d ? -1 : 1);
    S.draft = null; save(); sheet(); render(false);
    toast(weekCount() >= 5 ? 'Неделя выполнена ✓' : `Записано · неделя ${weekCount()} из 5`);
  }

  // ---------- события ----------
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-act]'); if (!b) { if (ev.target.id === 'sheet') sheet(); return; }
    const a = b.dataset.act, dr = S.draft;
    const W = m => (dr.w[m] = dr.w[m] || {});
    switch (a) {
      case 'type': draft().type = b.dataset.t; save(); render(); break;
      case 'swapS': dr.s = dr.s === '1' ? '2' : '1'; dr.extra = []; save(); render(); break;
      case 'swapH': dr.hv = dr.hv === 'V' ? 'D' : 'V'; save(); render(); break;
      case 'swapA': dr.st = dr.st === 'A' ? 'B' : 'A'; save(); render(); break;
      case 'check': dr.done[b.dataset.k] = !dr.done[b.dataset.k]; touch(dr); save(); render(); ev.stopPropagation(); break;
      case 'open': if (!ev.target.closest('.acts')) b.closest('.card').classList.toggle('open'); break;
      case 'timer': ev.stopPropagation(); startTimer(b.dataset.k); break;
      case 'tpause': T.paused = !T.paused; drawTimer(); break;
      case 'tskip': T.left = 1; step(); break;
      case 'tclose': finishTimer(false); break;
      case 'set': { touch(dr); const w = W(b.dataset.m); w.sets = w.sets || [0, 0, 0]; w.sets[+b.dataset.i] = w.sets[+b.dataset.i] ? 0 : 1; if (w.w == null) { const l = lastW(b.dataset.m); if (l) w.w = l.w; } save(); render(); break; }
      case 'feel': { touch(dr); const w = W(b.dataset.m); w.feel = w.feel === b.dataset.f ? null : b.dataset.f; save(); render(); break; }
      case 'winc': case 'wdec': { touch(dr); const w = W(b.dataset.m), l = lastW(b.dataset.m), st = stepOf(b.dataset.m); const base = w.w ?? (l ? l.w : 0); w.w = Math.max(0, Math.round((base + (a === 'winc' ? st : -st)) * 100) / 100); save(); render(); break; }
      case 'rinc': case 'rdec': { touch(dr); const w = W(b.dataset.m), l = lastW(b.dataset.m); const base = w.reps ?? (l && l.reps) ?? 15; w.reps = Math.min(30, Math.max(1, base + (a === 'rinc' ? 1 : -1))); save(); render(); break; }
      case 'step': { const steps = [2.5, 5, 1, 1.25], cur = stepOf(b.dataset.m); S.settings.step = S.settings.step || {}; S.settings.step[b.dataset.m] = steps[(steps.indexOf(cur) + 1) % steps.length]; save(); render(); toast(`${MACHINES[b.dataset.m].name}: шаг ${num(S.settings.step[b.dataset.m])} кг`); break; }
      case 'skip': { const w = W(b.dataset.m); w.skip = !w.skip; save(); render(); break; }
      case 'finish': finish(); break;
      case 'saveTest': {
        const v = {}; document.querySelectorAll('[data-tf]').forEach(i => { const n = toNum(i.value); if (n != null) v[i.dataset.tf] = n; });
        if (!Object.keys(v).length) { toast('Пусто — нечего записать'); break; }
        const t = today(), ex = S.tests.find(x => x.d === t); if (ex) Object.assign(ex.v, v); else S.tests.push({ d: t, v });
        S.tests.sort((a, b) => a.d < b.d ? -1 : 1); save(); render(); toast('Замер записан'); break;
      }
      case 'saveLog': saveLog(); break;
      case 'sheetClose': sheet(); break;
      case 'copy': copyText(summary(S.log.find(e => e.d === b.dataset.d))); break;
      case 'undo': { const e = S.log.find(x => x.d === b.dataset.d); S.log = S.log.filter(x => x !== e); S.draft = { d: e.d, type: e.type, s: e.s || '1', st: e.st || 'A', hv: e.hv || 'D', done: { ...(e.done || {}) }, w: e.w || {}, extra: e.extra || [], t0: null }; save(); render(); break; }
      case 'goto': tab = b.dataset.to; render(false); if (b.dataset.sec) setTimeout(() => { const el = document.getElementById('sec-' + b.dataset.sec); el && el.scrollIntoView({ behavior: 'smooth' }); }, 50); break;
      default: window.V && window.V.act(a, b, ev);
    }
  });
  document.addEventListener('input', ev => {
    const m = ev.target.dataset.w; if (!m) return;
    const dr = draft(); dr.w[m] = dr.w[m] || {}; dr.w[m].w = toNum(ev.target.value); touch(dr); save();
  });
  document.addEventListener('change', ev => {
    if (ev.target.dataset.act === 'addEx' && ev.target.value) { draft().extra.push(ev.target.value); save(); render(); }
    window.V && window.V.change && window.V.change(ev);
  });
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; render(false); }));

  // ---------- импорт по ссылке ----------
  function b64dec(s) { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))); }
  function b64enc(s) { const bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b)); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function importHash() {
    const m = location.hash.match(/^#import=(.+)$/); if (!m) return;
    try {
      const data = JSON.parse(b64dec(m[1]));
      if (data.replace) S = Object.assign(DEF(), data.state);
      else {
        (data.log || []).forEach(e => { if (!S.log.find(x => x.d === e.d)) S.log.push(e); });
        S.log.sort((a, b) => a.d < b.d ? -1 : 1);
        Object.assign(S.paths, data.paths || {}); Object.assign(S.settings, data.settings || {});
      }
      save(); toast('Данные загружены');
    } catch (e) { toast('Ссылка повреждена'); }
    history.replaceState(null, '', location.pathname + location.search);
  }

  // ---------- обновления: сайт сам перезагружается, когда вышла новая версия ----------
  const VERSION = '2027-01-02';
  function checkUpdate() {
    fetch('version.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => {
      if (!j || !j.v || j.v === VERSION || T) return;
      if (sessionStorage.getItem('put.reloaded') === j.v) return;
      sessionStorage.setItem('put.reloaded', j.v);
      location.reload();
    }).catch(() => { });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setTimeout(checkUpdate, 1500);

  window.App = { VERSION, testHist, S: () => S, setS: x => { S = x; save(); }, save, render, toast, sheet, copyText, esc, today, addDays, diff, fmtD, fmtLong, num, toNum, weekStart, weekCount, doseText, b64enc, DEF, COUNTED, setTab: t => { tab = t; render(false); } };

  load(); importHash();
  document.addEventListener('DOMContentLoaded', () => render(false));
  if (document.readyState !== 'loading') setTimeout(() => render(false));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
