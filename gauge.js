/* Quadro strumenti: le immagini sono render 3D fatti una volta (dash, cover*), qui si muovono lancette e cifre.
   Le misure sono quelle della scena 3D: stesse unità, stessa camera, altrimenti lancette e perni non combaciano. */
'use strict';
const Gauge = (() => {
  const R = Math.PI / 180, NUM = '"DIN Condensed","Bahnschrift","Avenir Next Condensed","Roboto Condensed",sans-serif', RED = '#ff3a30', AMB = '#ff9d1e';
  // min, max, zona [da, colore]: devono restare uguali alle scale stampate nel render; le soglie sono quelle degli avvisi in core.js
  const G = { rpm: [0, 6000], spd: [0, 260], hp: [0, 250], cool: [40, 130, [108, RED]], oil: [40, 160, [130, RED]], dpfIn: [0, 700, [500, AMB]], aDpf: [0, 100], aKm: [0, 1000], alt: [0, 3000], volt: [11, 16, [15.6, RED]] };
  const img = n => { const i = new Image(); i.src = n + '.webp'; return i; };
  const DASH = { W: 36, H: 32, D: 62, base: img('dash'), glass: img('glass'), L: [['rpm', 9.2, 12.1, 8.35], ['spd', 26.8, 12.1, 8.35], ['hp', 6.45, 26.2, 5.2, 1], ['cool', 18, 26.2, 5.2, 1], ['dpfIn', 29.55, 26.2, 5.2, 1]], lamps: [['mil', 16.4, 5.2], ['fap', 19.6, 5.2]] };
  const cover = (n, a, b, c) => ({ W: 24, H: 24, D: 46, base: img('cover' + n), glass: img('coverg'), L: [[a, 12, 7.95, 7.6], [b, 5.35, 18.75, 5, 1], [c, 18.65, 18.75, 5, 1]], lamps: [['mil', 12, 20.6]] });
  const COVERS = [cover(0, 'hp', 'cool', 'oil'), cover(1, 'dpfIn', 'aDpf', 'aKm'), cover(2, 'spd', 'alt', 'volt')];
  const ready = S => S.base.complete && S.base.naturalWidth > 0;
  const frac = (k, v) => v == null ? 0 : Math.max(0, Math.min(1, (v - G[k][0]) / (G[k][1] - G[k][0])));
  const see = (S, x, y, z) => { const k = S.D / (S.D - z), a = S.W / 2, b = S.H * .44; return [a + (x - a) * k, b + (y - b) * k, k]; }; // proiezione della camera del render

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
    const t = x.getTransform().a, p = q * t; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); // in pixel veri: con corpi di 1-2 unità le misure del testo si arrotondano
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
  // vals: [{ f, txt }] nell'ordine di S.L; on: spie accese; glow: colore dell'allarme attorno al quadrante grande
  function paint(x, S, px, vals, on, glow) {
    const s = px / S.W; x.setTransform(1, 0, 0, 1, 0, 0); if (!ready(S)) return; x.imageSmoothingQuality = 'high'; x.drawImage(S.base, 0, 0, S.W * s, S.H * s); x.setTransform(s, 0, 0, s, 0, 0);
    if (glow) { const [, a, b, r] = S.L[0]; x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = .6; x.strokeStyle = glow; x.shadowColor = glow; x.lineWidth = .05 * r; for (const w of [.5, .16]) { x.shadowBlur = w * r * s; x.beginPath(); x.arc(a, b, r * .985, 0, 7); x.stroke(); } x.restore(); }
    S.lamps.forEach(([k, a, b]) => lamp(x, k, a, b, 1.9, on[k]));
    S.L.forEach((g, i) => { needle(x, S, g, vals[i].f); hub(x, S, g); digits(x, S, g, vals[i].f, vals[i].txt); });
    x.setTransform(1, 0, 0, 1, 0, 0); if (S.glass.complete && S.glass.naturalWidth) { x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(S.glass, 0, 0, S.W * s, S.H * s); x.restore(); }
  }
  return { DASH, COVERS, frac, paint, ready };
})();
