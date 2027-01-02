// Пиктограммы поз: скелет из углов + IK для точек опоры. Мир: y вверх, пол y=0.
(function (g) {
  'use strict';
  const L = { spine: 30, neck: 4, head: 5.5, ua: 15, fa: 15, th: 23, sh: 22, ft: 7 };
  const W = { spine: 11, neck: 5, ua: 6, fa: 5, th: 8.5, sh: 6.5, ft: 4.5 };
  const VW = 120, VH = 100, FLOOR = 94;
  const rad = d => d * Math.PI / 180;
  const add = (p, len, a) => [p[0] + len * Math.cos(rad(a)), p[1] + len * Math.sin(rad(a))];

  function ik(root, a, b, target, s) {
    const dx = target[0] - root[0], dy = target[1] - root[1];
    const base = Math.atan2(dy, dx) * 180 / Math.PI;
    const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(a - b) + 0.01), a + b - 0.01);
    const off = Math.acos((a * a + d * d - b * b) / (2 * a * d)) * 180 / Math.PI;
    return [add(root, a, base + s * off), add(root, d, base)];
  }
  function limb(root, sp, a, b, defS) {
    if (Array.isArray(sp)) { const j = add(root, a, sp[0]); return [j, add(j, b, sp[1]), sp[2]]; }
    const [j, e] = ik(root, a, b, sp.to, sp.s || defS);
    return [j, e, sp.f];
  }

  function build(d) {
    const P = d.p, t = d.t ?? 90, k = d.k || 0, h = d.h || 0, n = 8, seg = L.spine / n;
    const spine = [P]; let c = P;
    for (let i = 0; i < n; i++) { c = add(c, seg, t + k * (i + 0.5) / n); spine.push(c); }
    const C = spine[n], S = spine[n - 1], end = t + k;
    const neck = add(C, L.neck, end + h * 0.5);
    const head = add(neck, L.head, end + h);
    const arm = sp => sp ? limb(S, sp, L.ua, L.fa, -1) : null;
    const leg = sp => {
      if (!sp) return null;
      const [kn, an, f] = limb(P, sp, L.th, L.sh, 1);
      return [kn, an, add(an, L.ft, f ?? 0)];
    };
    return { P, spine, C, S, neck, head, a: [arm(d.a1), arm(d.a2)], l: [leg(d.l1), leg(d.l2)] };
  }

  // Набор штрихов в мировых координатах: {pts, w, far}
  function strokes(d, b) {
    const out = [];
    const L2 = (pts, w, far) => out.push({ pts, w, far });
    const armS = (a, far) => { if (a) { L2([b.S, a[0]], W.ua, far); L2([a[0], a[1]], W.fa, far); } };
    const legS = (l, far) => { if (l) { L2([b.P, l[0]], W.th, far); L2([l[0], l[1]], W.sh, far); L2([l[1], l[2]], W.ft, far); } };
    armS(b.a[1], true); legS(b.l[1], true);
    L2(b.spine, W.spine, false); L2([b.C, b.neck], W.neck, false);
    legS(b.l[0], false); armS(b.a[0], false);
    return out;
  }

  const f1 = v => Math.round(v * 10) / 10;
  const line = (pts, w, cls) => `<path class="${cls}" stroke-width="${w}" d="M${pts.map(p => f1(p[0]) + ' ' + f1(p[1])).join(' L')}"/>`;

  function renderFK(d) {
    const b = build(d);
    const st = strokes(d, b);
    const pt = q => [d.mirror ? -q[0] : q[0], q[1]];
    // точки тела + реквизит для рамки
    const props = [];
    const named = { a1j: b.a[0] && b.a[0][0], a1e: b.a[0] && b.a[0][1], a2e: b.a[1] && b.a[1][1], P: b.P };
    (d.boxes || []).forEach(bx => {
      const q = named[bx.at]; if (!q) return;
      const top = Math.max(0, q[1] - (bx.r ?? 2.8)), cx = q[0] + (bx.dx || 0), w = bx.w || 10;
      props.push({ kind: 'box', x1: cx - w / 2, x2: cx + w / 2, y1: 0, y2: top });
    });
    if (d.pad) props.push({ kind: 'box', x1: d.pad[0], x2: d.pad[1], y1: 0, y2: d.pad[2], soft: true });
    if (d.wall != null) props.push({ kind: 'wall', x: d.wall, h: d.wallH || 82 });

    let minX = Infinity, maxX = -Infinity, maxY = -Infinity;
    const grow = (x, y, r) => { minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r); maxY = Math.max(maxY, y + r); };
    st.forEach(s => s.pts.forEach(q => { const m = pt(q); grow(m[0], m[1], s.w / 2); }));
    const hd = pt(b.head); grow(hd[0], hd[1], L.head);
    props.forEach(p => {
      if (p.kind === 'wall') { const x = d.mirror ? -p.x : p.x; grow(x, p.h, 1); }
      else { const xa = d.mirror ? -p.x2 : p.x1, xb = d.mirror ? -p.x1 : p.x2; grow(xa, p.y2, 0); grow(xb, p.y2, 0); }
    });
    const pad = 4;
    const s = Math.min(1.15, (VW - 2 * pad) / (maxX - minX), (FLOOR - pad) / Math.max(maxY, 1));
    const cx = (minX + maxX) / 2;
    const T = q => { const m = pt(q); return [VW / 2 + (m[0] - cx) * s, FLOOR - m[1] * s]; };

    let svg = '';
    if (d.floor !== false) svg += `<line class="fl" x1="4" x2="116" y1="${FLOOR}" y2="${FLOOR}"/>`;
    props.forEach(p => {
      if (p.kind === 'wall') {
        const x = T([p.x, 0])[0];
        svg += `<line class="wl" x1="${f1(x)}" x2="${f1(x)}" y1="${FLOOR}" y2="${f1(FLOOR - p.h * s)}"/>`;
      } else {
        const a = T([p.x1, p.y2]), c = T([p.x2, 0]);
        const x = Math.min(a[0], c[0]), w = Math.abs(c[0] - a[0]);
        svg += `<rect class="${p.soft ? 'pd' : 'bx'}" x="${f1(x)}" y="${f1(a[1])}" width="${f1(w)}" height="${f1(FLOOR - a[1])}" rx="${p.soft ? 3 : 1.5}"/>`;
      }
    });
    st.forEach(x => { svg += line(x.pts.map(T), x.w * s, x.far ? 'fr' : 'nr'); });
    const H = T(b.head);
    svg += `<circle class="hd" cx="${f1(H[0])}" cy="${f1(H[1])}" r="${f1(L.head * s)}"/>`;
    return svg;
  }

  function renderRaw(d) {
    let svg = '';
    if (d.mat) svg += `<rect class="mt" x="${d.mat[0]}" y="${d.mat[1]}" width="${d.mat[2]}" height="${d.mat[3]}" rx="4"/>`;
    if (d.floor) svg += `<line class="fl" x1="4" x2="116" y1="${FLOOR}" y2="${FLOOR}"/>`;
    const cls = { b: 'nb', c: 'fb' };
    (d.segs || []).forEach(([pts, w, far]) => { svg += line(pts, w, cls[far] || (far ? 'fr' : 'nr')); });
    (d.heads || []).forEach(([x, y, r, who]) => { svg += `<circle class="${who ? 'hb' : 'hd'}" cx="${x}" cy="${y}" r="${r}"/>`; });
    return svg;
  }

  // Двое: у каждого свой скелет, dx — сдвиг, mirror — лицом влево. Второй в списке — цветной
  function renderPair(d) {
    const people = d.pair.map((q, i) => {
      const b = build(q), at = v => [(q.mirror ? -v[0] : v[0]) + (q.dx || 0), v[1]];
      return { tint: i === 1, st: strokes(q, b).map(x => ({ ...x, pts: x.pts.map(at) })), head: at(b.head) };
    });
    let minX = Infinity, maxX = -Infinity, maxY = 1;
    const grow = (x, y, r) => { minX = Math.min(minX, x - r); maxX = Math.max(maxX, x + r); maxY = Math.max(maxY, y + r); };
    people.forEach(h => { h.st.forEach(x => x.pts.forEach(v => grow(v[0], v[1], x.w / 2))); grow(h.head[0], h.head[1], L.head); });
    const pad = 4, s = Math.min(1.15, (VW - 2 * pad) / (maxX - minX), (FLOOR - pad) / maxY), cx = (minX + maxX) / 2;
    const T = v => [VW / 2 + (v[0] - cx) * s, FLOOR - v[1] * s];
    let svg = `<line class="fl" x1="4" x2="116" y1="${FLOOR}" y2="${FLOOR}"/>`;
    people.forEach(h => {
      h.st.forEach(x => { svg += line(x.pts.map(T), x.w * s, h.tint ? (x.far ? 'fb' : 'nb') : (x.far ? 'fr' : 'nr')); });
      const H = T(h.head);
      svg += `<circle class="${h.tint ? 'hb' : 'hd'}" cx="${f1(H[0])}" cy="${f1(H[1])}" r="${f1(L.head * s)}"/>`;
    });
    return svg;
  }

  // ---------- Позы ----------
  const KNEEL = { l1: { to: [-22, 3], s: 1, f: 180 }, l2: { to: [-21, 3.3], s: 1, f: 180 } };
  const twin = segs => segs.map(([pts, w, far]) => [pts.map(([x, y]) => [120 - x, y]), w, far ? 'c' : 'b']);
  const two = q => [{ ...q }, { ...q, dx: -q.dx, mirror: true }];
  const TREE = [
    [[[38, 26], [28, 16], [31, 4]], 5.5], [[[46, 23], [46, 49]], 13], [[[39, 26], [53, 26]], 6.5], [[[41, 52], [51, 52]], 9],
    [[[51, 53], [51, 91]], 7.5], [[[41, 53], [25, 64]], 7.5], [[[25, 64], [46, 75]], 6], [[[53, 27], [61, 37], [69, 44]], 5.5]];
  const LIE = [
    [[[40, 24], [40, 52]], 13], [[[33, 27], [47, 27]], 6.5], [[[33, 27], [29, 42], [27, 56]], 5.5], [[[47, 27], [54, 41], [59, 55]], 5.5],
    [[[36, 54], [44, 54]], 9], [[[36, 55], [34, 74]], 8], [[[34, 74], [33, 91]], 6.5], [[[44, 55], [46, 74]], 8], [[[46, 74], [47, 91]], 6.5]];
  const PRONE_LEGS = { l1: [184, 182, 180], l2: [183, 181, 180] };
  const P = {
    stand: { p: [0, 48], a1: [266, 274], a2: [274, 266], l1: { to: [1.5, 3.2], f: 0 }, l2: { to: [-1.5, 3.4], f: 0 } },
    warmup: { p: [0, 48], a1: [125, 105], a2: [55, 75], l1: { to: [3, 3.2], f: 0 }, l2: { to: [-3, 3.4], f: 0 } },
    walk: { p: [0, 46], t: 92, a1: [245, 275], a2: [295, 305], l1: { to: [13, 3.2], s: 1, f: 0 }, l2: { to: [-13, 5], s: 1, f: 330 } },
    puppy: { p: [0, 26.5], t: -50, k: 22, h: 28, a1: { to: [50, 2.6] }, a2: { to: [49, 3] }, ...KNEEL },
    bench: { p: [-3, 25], t: -16, k: 14, h: -35, a1: [10, 98], a2: [12, 100], l1: { to: [-24, 3], s: 1, f: 180 }, l2: { to: [-23, 3.3], s: 1, f: 180 }, boxes: [{ at: 'a1j', w: 24, dx: 7 }] },
    lunge: { p: [0, 18], t: 62, k: 6, h: -10, a1: { to: [28, 2.6] }, a2: { to: [27, 3] }, l1: { to: [23, 3], s: 1, f: 0 }, l2: { to: [-40, 3.2], s: 1, f: 180 } },
    lunge_back: { p: [1, 18], t: 96, k: 28, h: 20, a1: [122, 128], a2: [118, 124], l1: { to: [25, 3], s: 1, f: 0 }, l2: { to: [-40, 3.2], s: 1, f: 180 } },
    couch: { p: [-3, 20], t: 88, k: 6, a1: { to: [15, 25] }, a2: { to: [14, 25.5] }, l1: { to: [21, 3], s: 1, f: 0 }, l2: [224, 90, 100], wall: -24 },
    sphinx: { p: [0, 5.5], t: 8, k: 38, h: -30, a1: { to: [38, 3] }, a2: { to: [37, 3.3] }, ...PRONE_LEGS },
    cobra: { p: [0, 5.5], t: 15, k: 72, h: -10, a1: { to: [31, 2.6] }, a2: { to: [30, 3] }, ...PRONE_LEGS },
    bridge: { p: [0, 40], t: 165, k: 85, h: 22, a1: { to: [-23, 2.6], s: 1 }, a2: { to: [-22, 3], s: 1 }, l1: { to: [20, 3], s: 1, f: 0 }, l2: { to: [19, 3.3], s: 1, f: 0 } },
    bridge1: { p: [0, 40], t: 165, k: 85, h: 22, a1: { to: [-23, 2.6], s: 1 }, a2: { to: [-22, 3], s: 1 }, l1: [70, 78, 78], l2: { to: [16, 3], s: 1, f: 0 } },
    wall_walk: { p: [6, 43], t: 100, k: 105, h: 30, a1: { to: [-27.5, 40], s: 1 }, a2: { to: [-27.5, 43], s: 1 }, l1: { to: [10, 3], s: 1, f: 0 }, l2: { to: [9, 3.3], s: 1, f: 0 }, wall: -30.5 },
    pigeon: { p: [0, 11], t: 88, a1: { to: [7, 2.6] }, a2: { to: [6, 3] }, l1: [-17, 180, 180], l2: { to: [-44, 3.2], s: 1, f: 180 } },
    pigeon_catch: { p: [0, 12], t: 94, k: 30, h: 20, a1: { to: [-17, 30], s: -1 }, a2: [100, 115], l1: [-17, 180, 180], l2: [200, 80, 100] },
    king_pigeon: { p: [0, 12], t: 98, k: 55, h: 40, a1: { to: [-17, 31], s: -1 }, a2: { to: [-16, 32], s: -1 }, l1: [-17, 180, 180], l2: [200, 85, 110] },
    rybka_prep: { p: [0, 5.5], t: 15, k: 75, h: -5, a1: { to: [30, 2.6] }, a2: { to: [29, 3] }, l1: [183, 80, 60], l2: [182, 82, 62] },
    rybka: { p: [0, 5.5], t: 20, k: 120, h: 40, a1: { to: [14, 2.6] }, a2: { to: [13, 3] }, l1: [183, 70, 30], l2: [182, 72, 32] },
    bow: { p: [0, 6], t: 20, k: 50, h: 10, a1: { to: [-8.5, 31.5], s: 1 }, a2: { to: [-7.5, 32], s: 1 }, l1: [160, 55, 30], l2: [161, 57, 32] },
    locust: { p: [0, 5.5], t: 6, k: 24, h: -10, a1: [22, 22], a2: [20, 20], l1: [172, 176, 176], l2: [174, 178, 178] },
    half_split: { p: [0, 26.5], t: -28, k: -8, h: -12, a1: { to: [30, 2.6] }, a2: { to: [29, 3] }, l1: { to: [38.4, 3], s: 1, f: 80 }, l2: { to: [-22, 3], s: 1, f: 180 } },
    split_blocks: { p: [0, 12], a1: { to: [7, 15] }, a2: { to: [-6, 15] }, l1: { to: [44, 3], f: 80 }, l2: { to: [-44, 3], f: 180 }, boxes: [{ at: 'a1e', w: 9 }], pad: [-9, 9, 6.5] },
    split: { p: [0, 5.5], a1: [80, 85], a2: [100, 95], l1: [-3, -3, 80], l2: [183, 183, 180] },
    lizard: { p: [0, 15], t: -8, k: 4, h: -10, a1: { to: [40, 2.6] }, a2: { to: [39, 3] }, l1: { to: [-42, 3.2], s: 1, f: 180 }, l2: { to: [22, 3], s: 1, f: 0 } },
    cat: { p: [0, 26.5], t: 30, k: -50, h: -30, a1: { to: [31, 2.6] }, a2: { to: [30, 3] }, ...KNEEL },
    thread: { p: [0, 26.5], t: 0, h: 20, a1: [92, 90], a2: { to: [28, 2.6] }, ...KNEEL },
    child: { p: [-6, 17], t: -12, k: -12, h: -25, a1: { to: [50, 2.6] }, a2: { to: [49, 3] }, l1: { to: [-9, 4], s: 1, f: 180 }, l2: { to: [-8, 4.3], s: 1, f: 180 } },
    knees_chest: { p: [0, 5.5], t: 180, h: -10, a1: { to: [-6, 22], s: 1 }, a2: { to: [-5, 22.5], s: 1 }, l1: [130, 0, 0], l2: [132, 2, 2], mirror: true },
    dolphin: { p: [2, 42], t: -53, h: -30, a1: { to: [33, 2.6] }, a2: { to: [32, 3] }, l1: { to: [-22, 3.5], s: 1, f: -8 }, l2: { to: [-21, 3.8], s: 1, f: -8 } },
    plank: { p: [0, 15.5], t: 5, a1: { to: [40, 2.6] }, a2: { to: [39, 3] }, l1: { to: [-43.5, 8], f: 280 }, l2: { to: [-43, 8.3], f: 280 } },
    hollow: { p: [0, 5.5], t: 180, k: -22, h: -12, a1: [168, 168], a2: [170, 170], l1: [14, 14, 14], l2: [16, 16, 16] },
    l_stand: { p: [0, 60], t: 270, h: -20, a1: [270, 270], a2: [271, 271], l1: [0, 0, 270], l2: [1.5, 1.5, 270], wall: 48.5, wallH: 90 },
    wall_hs: { p: [5, 60], t: 263, h: -10, a1: { to: [0, 3] }, a2: { to: [-1, 3.3] }, l1: [85, 85, 80], l2: [86, 86, 82], wall: 15, wallH: 120 },
    split_hs: { p: [5, 60], t: 263, h: -10, a1: { to: [0, 3] }, a2: { to: [-1, 3.3] }, l1: [85, 85, 80], l2: [128, 128, 128], wall: 15, wallH: 120 },
    pincha_wall: { p: [6, 46], t: 254, k: 10, h: 45, a1: { to: [12, 3], s: -1 }, a2: { to: [11, 3.3], s: -1 }, l1: [81, 81, 81], l2: [82, 82, 82], wall: 17, wallH: 105 },
    pincha: { p: [1, 46], t: 268, k: 4, h: 45, a1: { to: [14, 3], s: -1 }, a2: { to: [13, 3.3], s: -1 }, l1: [90, 90, 90], l2: [91, 91, 91] },
    scorpion_wall: { p: [14, 45], t: 235, k: 35, h: 40, a1: { to: [19, 3], s: -1 }, a2: { to: [18, 3.3], s: -1 }, l1: [60, 280, 250], l2: [62, 282, 252], wall: 32, wallH: 80 },
    scorpion: { p: [10, 44], t: 240, k: 40, h: 45, a1: { to: [17, 3], s: -1 }, a2: { to: [16, 3.3], s: -1 }, l1: [55, 250, 230], l2: [57, 252, 232] },
    berezka_half: { p: [15, 32], t: 240, h: -60, a1: [-22, 92], a2: [-20, 94], l1: [100, 100, 100], l2: [101, 101, 101] },
    berezka: { p: [1, 38], t: 268, h: -88, a1: [-38, 104], a2: [-36, 106], l1: [90, 90, 90], l2: [91, 91, 91] },
    berezka_split: { p: [1, 38], t: 268, h: -88, a1: [-38, 104], a2: [-36, 106], l1: [62, 62, 62], l2: [118, 118, 118] },
    fold: { p: [-5, 47], t: 302, k: -12, h: -20, a1: { to: [17, 2.6] }, a2: { to: [16, 3] }, l1: { to: [0, 3.2], f: 0 }, l2: { to: [-1, 3.4], f: 0 } },

    // Вдвоём: тёмный — нижний, цветной — верхний
    pair_back: { pair: two({ p: [0, 7], dx: 6, a1: { to: [19, 12] }, a2: { to: [18, 12.5] }, l1: [-6, 186, 0], l2: [-4, 184, 0] }) },
    pair_chair: { pair: [
      { p: [0, 6.5], dx: 6, t: 38, k: -30, h: -15, a1: { to: [44, 2.6] }, a2: { to: [43, 3] }, l1: [-2, -2, 75], l2: [-1, -1, 75] },
      { p: [0, 7], dx: -6, mirror: true, t: 130, k: 18, h: 15, a1: [150, 160], a2: [153, 163], l1: { to: [30, 3], s: 1, f: 0 }, l2: { to: [29, 3.3], s: 1, f: 0 } }] },
    pair_lift: { pair: two({ p: [0, 28], dx: 6, a1: [245, 10], a2: [247, 12], l1: { to: [19, 3], s: 1, f: 0 }, l2: { to: [18, 3.3], s: 1, f: 0 } }) },
    pair_boat: { pair: two({ p: [0, 6.5], dx: -22, t: 102, k: -8, h: -5, a1: { to: [22, 29] }, a2: { to: [21, 29.5] }, l1: { to: [20.5, 46.4], s: 1, f: 88 }, l2: { to: [20, 46.7], s: 1, f: 88 } }) },
    pair_dog: { pair: [
      { p: [0, 45], t: -48, h: -20, a1: { to: [36, 2.6] }, a2: { to: [35, 3] }, l1: { to: [-17, 3.5], s: 1, f: -8 }, l2: { to: [-16, 3.8], s: 1, f: -8 } },
      { p: [0, 60], dx: 51, mirror: true, t: 270, h: -20, a1: [270, 270], a2: [271, 271], l1: { to: [44.3, 53], s: 1, f: -80 }, l2: { to: [43.8, 53.4], s: 1, f: -80 } }] },
    pair_plane: { pair: [
      { p: [0, 5.5], t: 180, a1: [92, 92], a2: [90, 90], l1: [88, 90, 180], l2: [86, 89, 180] },
      { p: [0, 58.5], dx: 2, mirror: true, t: 0, k: 14, h: -5, a1: { to: [28, 35.5] }, a2: { to: [27, 35.8] }, l1: [178, 176, 176], l2: [176, 174, 176] }] },
    pair_mirror: { pair: two({ p: [0, 48], dx: -30, t: 84, k: -4, a1: [55, 110], a2: [150, 70], l1: { to: [1, 3.2], f: 0 }, l2: [215, 120, 110] }) },
    pair_trees: { raw: true, floor: true, heads: [[46, 13, 5.6], [74, 13, 5.6, 'b']], segs: [...TREE, ...twin(TREE)] },
    pair_rest: { raw: true, mat: [16, 3, 88, 94], heads: [[40, 15, 5.6], [80, 15, 5.6, 'b']], segs: [...LIE, ...twin(LIE)] },

    // Вид спереди / сверху — координаты SVG напрямую
    butterfly: { raw: true, floor: true, heads: [[60, 22, 5.6]], segs: [
      [[[60, 31], [60, 62]], 15], [[[50, 35], [70, 35]], 7], [[[52, 66], [68, 66]], 10],
      [[[52, 68], [31, 81]], 8.5], [[[31, 81], [56, 88]], 6.5], [[[68, 68], [89, 81]], 8.5], [[[89, 81], [64, 88]], 6.5],
      [[[56, 88], [60, 85]], 4.5], [[[64, 88], [60, 85]], 4.5],
      [[[50, 36], [45, 57], [55, 82]], 5.5], [[[70, 36], [75, 57], [65, 82]], 5.5]] },
    butterfly_lying: { raw: true, mat: [22, 3, 76, 94], heads: [[60, 13, 5.6]], segs: [
      [[[60, 22], [60, 50]], 15], [[[50, 25], [70, 25]], 7], [[[50, 26], [40, 40], [37, 54]], 5.5], [[[70, 26], [80, 40], [83, 54]], 5.5],
      [[[53, 54], [67, 54]], 10], [[[53, 56], [29, 70]], 8.5], [[[67, 56], [91, 70]], 8.5],
      [[[29, 70], [57, 82]], 6.5], [[[91, 70], [63, 82]], 6.5], [[[57, 82], [59, 89]], 4.5], [[[63, 82], [61, 89]], 4.5]] },
    frog: { raw: true, mat: [18, 3, 84, 94], heads: [[60, 15, 5.6]], segs: [
      [[[50, 27], [43, 17], [56, 9]], 5.5], [[[70, 27], [77, 17], [64, 9]], 5.5],
      [[[60, 24], [60, 52]], 15], [[[50, 27], [70, 27]], 7], [[[53, 56], [67, 56]], 10],
      [[[53, 58], [26, 62]], 8.5], [[[67, 58], [94, 62]], 8.5], [[[26, 62], [56, 80]], 6.5], [[[94, 62], [64, 80]], 6.5],
      [[[56, 80], [59, 87]], 4.5], [[[64, 80], [61, 87]], 4.5]] },
    ninety: { raw: true, mat: [16, 10, 88, 82], heads: [[60, 41, 6.2]], segs: [
      [[[47, 46], [43, 35], [45, 24]], 5.5, true], [[[73, 46], [77, 35], [75, 24]], 5.5, true],
      [[[52, 52], [68, 52]], 10], [[[47, 46], [73, 46]], 7],
      [[[54, 53], [32, 56]], 8.5], [[[32, 56], [33, 34]], 6.5], [[[33, 34], [33, 28]], 4.5],
      [[[66, 53], [70, 75]], 8.5], [[[70, 75], [46, 77]], 6.5], [[[46, 77], [40, 76]], 4.5]] },
    gym: { raw: true, segs: [[[[34, 50], [86, 50]], 4], [[[38, 36], [38, 64]], 9], [[[82, 36], [82, 64]], 9], [[[30, 42], [30, 58]], 6], [[[90, 42], [90, 58]], 6]] },
  };

  function svg(id, cls) {
    const d = P[id];
    if (!d) return '';
    const body = d.raw ? renderRaw(d) : d.pair ? renderPair(d) : renderFK(d);
    return `<svg class="fig ${cls || ''}" viewBox="0 0 ${VW} ${VH}" role="img" aria-hidden="true">${body}</svg>`;
  }

  g.Figures = { svg, ids: () => Object.keys(P) };
})(window);
