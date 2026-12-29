/* Strumenti realistici su canvas: usati dal quadro dell'app e dalla copertina CarPlay */
'use strict';
const Gauge = (() => {
  const R = Math.PI / 180, A0 = -130, SW = 260, NUM = '"DIN Condensed","Avenir Next Condensed","Bahnschrift","Roboto Condensed",sans-serif', TXT = '-apple-system,"Segoe UI",Roboto,sans-serif';
  // min, max, tacca grande, tacca piccola, un numero ogni n tacche grandi, zona [da, colore], divisore dei numeri, etichetta. Le soglie sono quelle degli avvisi in core.js
  const RED = '#ff2d2a', AMB = '#ffab2e', G = {
    rpm: [0, 6000, 1000, 200, 1, null, 1000, 'giri/min'], spd: [0, 260, 20, 10, 2, null, 1, 'km/h'], hp: [0, 250, 50, 10, 1, null, 1, 'CV stimati'], boost: [0, 2.5, .5, .1, 1, null, 1, 'turbo bar'],
    cool: [40, 130, 10, 5, 3, [108, RED], 1, 'acqua °C'], oil: [40, 160, 20, 10, 2, [130, RED], 1, 'olio °C'], dpfIn: [0, 700, 100, 50, 1, [500, AMB], 1, 'FAP °C'],
    aDpf: [0, 100, 25, 5, 1, null, 1, 'pieno % (?)'], aKm: [0, 1000, 250, 50, 1, null, 1, 'km rig. (?)'], alt: [0, 3000, 500, 100, 1, null, 1000, 'quota m'], volt: [11, 16, 1, .5, 1, [15.6, RED], 1, 'volt']
  };
  const frac = (k, v) => v == null ? 0 : Math.max(0, Math.min(1, (v - G[k][0]) / (G[k][1] - G[k][0]))), ang = f => (A0 + SW * f - 90) * R;
  const disc = (x, cx, cy, r, fill) => { x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fillStyle = fill; x.fill(); };
  const lin = (x, x0, y0, x1, y1, s) => { const g = x.createLinearGradient(x0, y0, x1, y1); s.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  const rad = (x, x0, y0, r0, x1, y1, r1, s) => { const g = x.createRadialGradient(x0, y0, r0, x1, y1, r1); s.forEach(([o, c]) => g.addColorStop(o, c)); return g; };
  function metal(x, cx, cy) { // riflessi di una ghiera tornita
    const s = [[0, '#8d9196'], [.07, '#f6f8fa'], [.14, '#7a7e83'], [.27, '#2b2d30'], [.38, '#a9adb2'], [.46, '#3a3c40'], [.56, '#17181a'], [.66, '#74787d'], [.74, '#dfe3e7'], [.82, '#5b5e63'], [.92, '#303236'], [1, '#8d9196']];
    if (!x.createConicGradient) return lin(x, cx, cy - 100, cx, cy + 100, [[0, '#e8ebee'], [.5, '#3a3c40'], [1, '#9a9ea3']]);
    const g = x.createConicGradient(-1.2, cx, cy); s.forEach(([o, c]) => g.addColorStop(o, c)); return g;
  }
  // parte ferma: ghiera, cannocchiale, fondo, tacche, numeri. glow = colore dello stato attorno alla ghiera
  function face(x, cx, cy, r, k, mini, glow) {
    const [mn, mx, st, sub, every, hot, div, name] = G[k];
    x.save(); x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = r * .16; x.shadowOffsetY = r * .06; disc(x, cx, cy, r, '#000'); x.restore();
    if (glow) { x.save(); x.shadowColor = glow; x.shadowBlur = r * .22; disc(x, cx, cy, r * .99, glow); x.restore(); }
    disc(x, cx, cy, r, metal(x, cx, cy)); disc(x, cx, cy, r * .968, '#050506');
    disc(x, cx, cy, r * .955, lin(x, cx, cy - r, cx, cy + r, [[0, '#020203'], [.45, '#111215'], [.8, '#34363b'], [1, '#5c5f66']])); // parete interna: in ombra sopra, luce sotto
    disc(x, cx, cy, r * .895, '#000');
    disc(x, cx, cy, r * .885, rad(x, cx, cy + r * .25, 0, cx, cy, r * .89, [[0, '#212327'], [.55, '#101114'], [1, '#050506']]));
    x.lineWidth = Math.max(.4, r * .003); for (let i = 1; i < 26; i++) { x.beginPath(); x.arc(cx, cy, r * .885 * i / 26, 0, 7); x.strokeStyle = i % 2 ? 'rgba(255,255,255,.018)' : 'rgba(0,0,0,.22)'; x.stroke(); }
    const ro = r * .85;
    if (hot) { x.save(); x.beginPath(); x.arc(cx, cy, ro - r * .012, ang(frac(k, hot[0])), ang(1)); x.lineWidth = r * .035; x.strokeStyle = hot[1]; x.shadowColor = hot[1]; x.shadowBlur = r * .05; x.stroke(); x.restore(); }
    x.save(); x.shadowColor = 'rgba(255,255,255,.35)'; x.shadowBlur = r * .025; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0, n = Math.round((mx - mn) / sub), q = Math.round(st / sub); i <= n; i++) {
      const big = i % q === 0; if (mini && !big) continue; const v = mn + i * sub, a = ang(i / n), c = Math.cos(a), s = Math.sin(a), isHot = hot && v >= hot[0];
      x.beginPath(); x.moveTo(cx + ro * c, cy + ro * s); x.lineTo(cx + (ro - r * (big ? .13 : .065)) * c, cy + (ro - r * (big ? .13 : .065)) * s); x.lineWidth = r * (big ? mini ? .034 : .02 : .009); x.strokeStyle = isHot ? hot[1] : big ? '#fff' : '#9b9ea4'; x.stroke();
      if (!mini && big && (i / q) % every === 0) { x.fillStyle = isHot ? hot[1] : '#f6f4ef'; const n3 = (v / div).toLocaleString('it-IT'), d = r * (n3.length > 2 ? .555 : .595); x.font = `600 ${r * (n3.length > 2 ? .14 : .16)}px ${NUM}`; x.fillText(n3, cx + d * c, cy + d * s); }
    }
    x.shadowBlur = 0; x.fillStyle = '#b4b1ab'; x.font = `500 ${r * (mini ? .2 : .095)}px ${TXT}`; x.fillText(name, cx, cy + r * (mini ? .52 : .74), r * (mini ? 1.02 : .8)); x.restore();
  }
  // parte mobile: lancetta con ombra, cifra, vetro
  function hand(x, cx, cy, r, k, f, txt, mini) {
    const hot = G[k][5], isHot = hot && f >= frac(k, hot[0]);
    x.save(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = isHot ? hot[1] : '#fff'; x.shadowColor = isHot ? hot[1] : 'rgba(255,255,255,.45)'; x.shadowBlur = r * .05;
    x.font = `600 ${r * (mini ? .56 : .3)}px ${NUM}`; x.fillText(txt, cx, cy + r * (mini ? .06 : .5), r * (mini ? 1.05 : .8)); x.restore();
    const a = ang(f) + Math.PI / 2, tip = -r * .83, tail = mini ? -r * .56 : r * .2, w = r * (mini ? .055 : .036), blade = () => { x.beginPath(); x.moveTo(-w, tail); x.lineTo(-w * .28, tip); x.lineTo(w * .28, tip); x.lineTo(w, tail); x.closePath(); };
    x.save(); x.translate(cx + r * .02, cy + r * .05); x.rotate(a); x.shadowColor = '#000'; x.shadowBlur = r * .05; blade(); x.fillStyle = 'rgba(0,0,0,.55)'; x.fill(); x.restore();
    x.save(); x.translate(cx, cy); x.rotate(a); x.shadowColor = 'rgba(255,40,36,.75)'; x.shadowBlur = r * .06; blade(); x.fillStyle = lin(x, -w, 0, w, 0, [[0, '#ff6a5c'], [.48, '#ff2b26'], [.52, '#c70f12'], [1, '#7d0508']]); x.fill(); x.restore();
    if (!mini) { // mozzo tornito
      x.save(); x.shadowColor = '#000'; x.shadowBlur = r * .09; x.shadowOffsetY = r * .035; disc(x, cx, cy, r * .135, '#0b0b0d'); x.restore();
      disc(x, cx, cy, r * .135, metal(x, cx, cy)); disc(x, cx, cy, r * .122, rad(x, cx - r * .04, cy - r * .06, 0, cx, cy, r * .13, [[0, '#4b4e54'], [.5, '#1c1d20'], [1, '#08080a']]));
    }
    x.save(); x.beginPath(); x.arc(cx, cy, r * .885, 0, 7); x.clip(); // vetro: ombra della palpebra e riflesso curvo
    x.fillStyle = lin(x, cx, cy - r * .89, cx, cy - r * .3, [[0, 'rgba(0,0,0,.6)'], [1, 'rgba(0,0,0,0)']]); x.fillRect(cx - r, cy - r, 2 * r, r);
    x.beginPath(); x.arc(cx, cy, r * .86, Math.PI * 1.04, Math.PI * 1.72); x.arc(cx + r * .2, cy + r * .3, r * .98, Math.PI * 1.62, Math.PI * 1.13, true); x.closePath(); x.fillStyle = lin(x, cx - r * .6, cy - r * .8, cx + r * .1, cy, [[0, 'rgba(255,255,255,.17)'], [1, 'rgba(255,255,255,.015)']]); x.fill(); x.restore();
  }
  // spie: motore e filtro, spente si intravedono appena come in un quadro vero
  function lamp(x, cx, cy, s, kind, on) {
    x.save(); x.translate(cx, cy); x.scale(s / 24, s / 24); x.strokeStyle = x.fillStyle = on ? AMB : '#33343a'; x.lineWidth = 1.9; x.lineJoin = 'round'; if (on) { x.shadowColor = AMB; x.shadowBlur = s * .5; } x.beginPath();
    if (kind === 'mil') { [[-7, -4], [-3, -4], [-1, -6], [4, -6], [6, -3], [8, -3], [8, -5], [11, -5], [11, 5], [8, 5], [8, 3], [6, 3], [4, 6], [-3, 6], [-5, 4], [-7, 4]].forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.moveTo(-10, -4); x.lineTo(-10, 4); x.moveTo(-10, 0); x.lineTo(-7, 0); x.moveTo(1, -6); x.lineTo(1, -9); x.moveTo(-3, -9); x.lineTo(5, -9); x.stroke(); }
    else { x.moveTo(-11, 0); x.lineTo(-7, 0); x.lineTo(-7, -6); x.lineTo(7, -6); x.lineTo(7, 6); x.lineTo(-7, 6); x.lineTo(-7, 0); x.moveTo(7, 0); x.lineTo(11, 0); x.stroke(); for (const p of [-3.6, 0, 3.6]) for (const q of [-2.6, 2.6]) { x.beginPath(); x.arc(p, q, 1.15, 0, 7); x.fill(); } }
    x.restore();
  }
  function shell(x, w, h, rr) { // plancia in carbonio sotto una palpebra
    x.save(); x.beginPath(); x.roundRect ? x.roundRect(0, 0, w, h, rr) : x.rect(0, 0, w, h); x.clip(); x.fillStyle = '#0d0e10'; x.fillRect(0, 0, w, h);
    const u = Math.max(3, w / 130), p = document.createElement('canvas'); p.width = p.height = Math.round(u * 2); const q = p.getContext('2d'), n = p.width / 2;
    [[0, 0, 0], [n, n, 0], [n, 0, 1], [0, n, 1]].forEach(([a, b, v]) => { q.fillStyle = v ? lin(q, a, b, a, b + n, [[0, '#1f2125'], [1, '#101113']]) : lin(q, a, b, a + n, b, [[0, '#0b0c0d'], [1, '#191b1e']]); q.fillRect(a, b, n, n); });
    x.fillStyle = x.createPattern(p, 'repeat'); x.fillRect(0, 0, w, h);
    x.fillStyle = lin(x, 0, 0, 0, h, [[0, 'rgba(0,0,0,.88)'], [.3, 'rgba(0,0,0,.35)'], [.62, 'rgba(255,255,255,.035)'], [1, 'rgba(0,0,0,.6)']]); x.fillRect(0, 0, w, h); x.restore();
  }
  return { G, frac, face, hand, lamp, shell };
})();
