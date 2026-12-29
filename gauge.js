/* Quadro strumenti: le immagini sono render 3D fatti una volta (tall, wide, mono, duo, cover*), qui si muovono lancette e cifre.
   Le misure sono quelle della scena 3D: stesse unità, stessa camera, altrimenti lancette e perni non combaciano. */
'use strict';
const Gauge = (() => {
  const R = Math.PI / 180, NUM = '"DIN Condensed","Bahnschrift","Avenir Next Condensed","Roboto Condensed",sans-serif', RED = '#ff3a30', AMB = '#ff9d1e';
  // min, max, zona [da, colore]: devono restare uguali alle scale stampate nel render; le soglie sono quelle degli avvisi in core.js
  const G = { rpm: [0, 6000], spd: [0, 260], hp: [0, 250], cool: [40, 130, [108, RED]], oil: [40, 160, [130, RED]], dpfIn: [0, 700, [500, AMB]], aDpf: [0, 100], aKm: [0, 1000], alt: [0, 3000], volt: [11, 16, [15.6, RED]] };
  // Inquadrature: verticale e orizzontale; con le mappe (m) una colonna o una fascia con un solo strumento. T: display [cx, cy, mezza larghezza, mezza altezza]
  const DASH = {
    tall: { W: 44, H: 80, D: 78, cy: 23, T: [22, 49.2, 17.2, 8.4], L: [['rpm', 13.2, 20.1, 8.35], ['spd', 30.8, 20.1, 8.35], ['hp', 10.45, 34.2, 5.2, 1], ['cool', 22, 34.2, 5.2, 1], ['dpfIn', 33.55, 34.2, 5.2, 1]], lamps: [['mil', 20.3, 13.4], ['fap', 23.7, 13.4]] },
    wide: { W: 80, H: 52, D: 92, cy: 25, T: [40, 24.5, 8.2, 8], L: [['rpm', 22.55, 24.5, 8.35], ['spd', 57.45, 24.5, 8.35], ['hp', 9.1, 19.6, 4.6, 1], ['oil', 9.1, 29.4, 4.6, 1], ['cool', 70.9, 19.6, 4.6, 1], ['dpfIn', 70.9, 29.4, 4.6, 1]], lamps: [['mil', 38.2, 14.9], ['fap', 41.8, 14.9]] },
    mono: { m: 1, W: 34, H: 76, D: 66, cy: 33, T: [17, 45.2, 9.3, 6.6], L: [['spd', 17, 29.2, 8.35]], lamps: [['mil', 9.1, 36.4], ['fap', 24.9, 36.4]] },
    duo: { m: 1, W: 44, H: 32, D: 66, cy: 16, T: [31.2, 16, 8.7, 7.9], L: [['spd', 13, 16, 8.35]], lamps: [['mil', 6, 9.2], ['fap', 6, 22.8]] }
  };
  for (const n in DASH) { // box: ingombro di strumenti e display, la vista si centra su questo
    const S = DASH[n], [tx, ty, tw, th] = S.T, e = [[tx, ty, tw, th], ...S.L.map(([, x, y, r]) => [x, y, r, r])], m = (i, d) => Math[d < 0 ? 'min' : 'max'](...e.map(q => q[i] + d * q[i + 2]));
    Object.assign(S, { n, img: n, gl: n + 'g', box: [m(0, -1), m(1, -1), m(0, 1), m(1, 1)] });
  }
  const cover = (n, a, b, c) => ({ W: 24, H: 24, D: 46, cy: 10.56, img: 'cover' + n, gl: 'coverg', L: [[a, 12, 7.95, 7.6], [b, 5.35, 18.75, 5, 1], [c, 18.65, 18.75, 5, 1]], lamps: [['mil', 12, 20.6]] });
  const COVERS = [cover(0, 'hp', 'cool', 'oil'), cover(1, 'dpfIn', 'aDpf', 'aKm'), cover(2, 'spd', 'alt', 'volt')], API = { onload: null };
  const img = n => { const i = new Image(); i.onload = () => API.onload && API.onload(); i.src = n + '.webp?4'; return i; }; // si scarica solo l'inquadratura che serve
  const ready = S => { S.base = S.base || img(S.img); S.glass = S.glass || img(S.gl); return S.base.complete && S.base.naturalWidth > 0; };
  const frac = (k, v) => v == null ? 0 : Math.max(0, Math.min(1, (v - G[k][0]) / (G[k][1] - G[k][0])));
  const see = (S, x, y, z) => { const k = S.D / (S.D - z), a = S.W / 2, b = S.cy; return [a + (x - a) * k, b + (y - b) * k, k]; }; // proiezione della camera del render

  function needle(x, S, [, gx, gy, r, mini], f) {
    const zf = -(mini ? .32 : .34) * r, [cx, cy, k] = see(S, gx, gy, zf + .07 * r), q = r * k, a = (-130 + 260 * f) * R, ux = Math.sin(a), uy = -Math.cos(a), vx = -uy, vy = ux;
    const P = (l, s) => [cx + ux * l * q + vx * s * q, cy + uy * l * q + vy * s * q], w0 = mini ? .034 : .025, w1 = .0065, tip = .755, tail = -.2;
    const half = s => { x.beginPath(); x.moveTo(...P(tail, 0)); x.lineTo(...P(tail, s * w0 * 1.15)); x.lineTo(...P(tip, s * w1)); x.lineTo(...P(tip + .008, 0)); x.closePath(); };
    x.save(); x.beginPath(); x.arc(...see(S, gx, gy, zf).slice(0, 2), .8 * q, 0, 7); x.clip(); // ombra sul fondo
    x.translate(.022 * q, .06 * q); x.filter = 'none'; x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = .035 * q * x.getTransform().a; x.fillStyle = 'rgba(0,0,0,.5)'; x.beginPath(); x.moveTo(...P(tail, -w0)); x.lineTo(...P(tail, w0)); x.lineTo(...P(tip, w1)); x.lineTo(...P(tip, -w1)); x.closePath(); x.fill(); x.restore();
    for (const s of [-1, 1]) { // due facce: ognuna prende luce secondo l'angolo, come una lama vera
      const l = Math.max(0, (vx * s * -.36 + vy * s * -.8) * .72 + .5 * .69), c = (a0, b0) => Math.round(Math.min(255, a0 * (.42 + 1.0 * l) + b0 * l ** 4));
      x.save(); x.shadowColor = 'rgba(255,34,24,.55)'; x.shadowBlur = .05 * q * x.getTransform().a; half(s); x.fillStyle = `rgb(${c(226, 40)},${c(20, 62)},${c(15, 52)})`; x.fill(); x.restore();
    }
  }
  function hub(x, S, [, gx, gy, r, mini]) { // il perno sta sopra la lancetta: si ricopia dal render
    const zf = -(mini ? .32 : .34) * r, [cx, cy, k] = see(S, gx, gy, zf + .125 * r), q = .134 * r * k, s = S.base.naturalWidth / S.W;
    x.save(); x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = .3 * q * x.getTransform().a; x.beginPath(); x.arc(cx, cy, q * .97, 0, 7); x.fillStyle = '#0a0a0b'; x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(cx, cy, q, 0, 7); x.clip(); x.drawImage(S.base, (cx - q) * s, (cy - q) * s, 2 * q * s, 2 * q * s, cx - q, cy - q, 2 * q, 2 * q); x.restore();
  }
  function digits(x, S, [k, gx, gy, r, mini], f, txt) {
    const [cx, cy, z] = see(S, gx, gy + (mini ? .47 : .44) * r, -(mini ? .355 : .375) * r), q = r * z, h = G[k][2], c = h && f >= frac(k, h[0]) ? h[1] : '#eef4f8';
    const { a: t, e: ox, f: oy } = x.getTransform(), p = q * t; x.save(); x.setTransform(1, 0, 0, 1, ox, oy); // in pixel veri: con corpi di 1-2 unità le misure del testo si arrotondano
    x.textAlign = 'center'; x.font = `${(mini ? .26 : .2) * p}px ${NUM}`; x.fillStyle = c; x.shadowColor = c; x.shadowBlur = .035 * p; const m = x.measureText('0'); x.fillText(txt, cx * t, cy * t + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, (mini ? .54 : .48) * p); x.restore();
  }
  // spie: incise e spente, oppure accese con il loro alone
  function lamp(x, kind, cx, cy, s, on) {
    x.save(); x.translate(cx, cy); x.scale(s / 24, s / 24); const t = x.getTransform().a; x.lineWidth = 1.7; x.lineJoin = 'round';
    const go = () => { x.beginPath();
      if (kind === 'mil') { [[-7, -4], [-3, -4], [-1, -6], [4, -6], [6, -3], [8, -3], [8, -5], [11, -5], [11, 5], [8, 5], [8, 3], [6, 3], [4, 6], [-3, 6], [-5, 4], [-7, 4]].forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.moveTo(-10, -4); x.lineTo(-10, 4); x.moveTo(-10, 0); x.lineTo(-7, 0); x.moveTo(1, -6); x.lineTo(1, -9); x.moveTo(-3, -9); x.lineTo(5, -9); x.stroke(); }
      else { x.moveTo(-11, 0); x.lineTo(-7, 0); x.lineTo(-7, -6); x.lineTo(7, -6); x.lineTo(7, 6); x.lineTo(-7, 6); x.lineTo(-7, 0); x.moveTo(7, 0); x.lineTo(11, 0); x.stroke(); for (const p of [-3.6, 0, 3.6]) for (const q of [-2.6, 2.6]) { x.beginPath(); x.arc(p, q, 1.1, 0, 7); x.fill(); } } };
    if (on) { x.strokeStyle = x.fillStyle = AMB; x.shadowColor = '#ff8a00'; x.shadowBlur = 11 * t; go(); x.shadowBlur = 3 * t; go(); }
    else { x.save(); x.translate(0, .7); x.strokeStyle = x.fillStyle = 'rgba(255,255,255,.07)'; go(); x.restore(); x.strokeStyle = x.fillStyle = 'rgba(0,0,0,.75)'; go(); }
    x.restore();
  }
  // scala e posizione in un riquadro w × h: vince l'inquadratura con i quadranti più grandi, centrata finché il render copre tutto
  function view(w, h, m) {
    const at = (space, size, mid) => Math.max(space - size, Math.min(0, space / 2 - mid));
    return Object.values(DASH).filter(S => !S.m === !m).map(S => { const [a, b, c, d] = S.box, s = Math.min(w / (c - a + 1.4), h / (d - b + 1.4)); return { S, s, ox: at(w, s * S.W, s * (a + c) / 2), oy: at(h, s * S.H, s * (b + d) / 2) }; }).sort((p, q) => q.s * q.S.L[0][3] - p.s * p.S.L[0][3])[0];
  }
  const tft = ({ S, s, ox, oy }) => { const [a, b, c, d] = S.T, [x0, y0] = see(S, a - c + .5, b - d + .5, -.5), [x1, y1] = see(S, a + c - .5, b + d - .5, -.5); return [ox + s * x0, oy + s * y0, s * (x1 - x0), s * (y1 - y0)]; };
  // vals: [{ f, txt }] nell'ordine di S.L; on: spie accese; glow: colore dell'allarme attorno al quadrante grande
  function paint(x, { S, s, ox = 0, oy = 0 }, vals, on, glow) {
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height); if (!ready(S)) return; x.imageSmoothingQuality = 'high'; x.drawImage(S.base, ox, oy, S.W * s, S.H * s); x.setTransform(s, 0, 0, s, ox, oy);
    if (glow) { const [, a, b, r] = S.L[0]; x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = .6; x.strokeStyle = glow; x.shadowColor = glow; x.lineWidth = .05 * r; for (const w of [.5, .16]) { x.shadowBlur = w * r * s; x.beginPath(); x.arc(a, b, r * .985, 0, 7); x.stroke(); } x.restore(); }
    S.lamps.forEach(([k, a, b]) => lamp(x, k, a, b, 1.9, on[k]));
    S.L.forEach((g, i) => { needle(x, S, g, vals[i].f); hub(x, S, g); digits(x, S, g, vals[i].f, vals[i].txt); });
    x.setTransform(1, 0, 0, 1, 0, 0); if (S.glass.complete && S.glass.naturalWidth) { x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(S.glass, ox, oy, S.W * s, S.H * s); x.restore(); }
  }
  return Object.assign(API, { COVERS, frac, paint, ready, view, tft });
})();
