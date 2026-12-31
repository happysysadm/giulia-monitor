const assert = require('assert'), fs = require('fs'), { Core: C } = require('./core.js');
const run = async (single) => {
  const car = new C.FakeCar(200); car.single = single; const m = new C.Monitor(), known = []; let s, rows = [];
  s = new C.Session(car, { info: i => m.info = i, value: (k, v) => { m.feed(k, v, car.t); rows.push([car.t, k, v]); if (car.t > 260) s.stop = true; },
    codes: async c => { const f = m.codes(c, known, car.t); known.push(...f); if (f.length) m.fz = await s.freeze(); } });
  car.speed = 5; car.send = async function (c) { this.log.push(c); this.t += .06; return this.reply(c) + '\r>'; };
  await s.init(); await s.loop(() => car.t * 1000); return { m, car, rows, s };
};
(async () => {
  // decodifica, contro valori calcolati a mano
  assert.deepStrictEqual(C.decode('410C1AF8', ['0C']), [['rpm', 1726]]);
  assert.deepStrictEqual(C.decode(C.parse('00A\r0:410C1AF80D5A\r1:1048DC00000000\r>')[0].slice(0, 20), ['0C', '0D', '10']).map(x => x[1]), [1726, 90, 186.52]);
  assert.strictEqual(C.decode('410C1A', ['0C']), null); assert.deepStrictEqual(C.parse('NO DATA\r>'), []);
  assert.deepStrictEqual(C.dtcs(C.parse('4302061AC123\r>'), '43'), ['P061A', 'U0123']); assert.deepStrictEqual(C.dtcs(['4300'], '43'), []);
  // solo lettura
  for (const c of ['04', '14FFFFFF', '2EF190', '1003', '3101FF00', '2F1234', '2701', '11 01', '0104;04', '22F190', 'ATPP', '08', '0902', '01\r04']) assert(!C.allowed(c), c);
  for (const single of [false, true]) {
    const { m, car, rows, s } = await run(single), types = m.ev.map(e => e.type);
    assert(car.log.every(C.allowed)); assert.strictEqual(s.batch, single ? 1 : 6);
    for (const t of ['regen', 'regenEnd', 'dtc', 'mil']) assert.strictEqual(types.filter(x => x === t).length, 1, t + ' ' + types);
    assert.strictEqual(m.fz.dtc, 'P061A'); assert.strictEqual(m.last.stored[0], 'P061A'); assert(m.fz.rpm > 500);
    assert(s.alfa.length === 4, 'DID assenti scartati');
    const r = C.report({ src: 'demo', sum: m.summary() }, rows, []); assert(s.nak['3810'] === '7F2231' && !s.nak['18E4'] && /P061A/.test(r) && /Scatola nera/.test(r) && !/NaN|undefined|Infinity/.test(r));
    const l = C.report({ src: 'auto', lean: true, sum: m.summary() }, [], []); assert(/resta il riassunto/.test(l) && /P061A/.test(l) && !/Scatola nera/.test(l));
    console.log(single ? 'singole' : 'multiple', 'letture', m.n, 'in', car.t.toFixed(0), 's; rapporto', r.length, 'caratteri');
  }
  const m = new C.Monitor(); m.feed('rpm', 900, 0); for (let t = 0; t < 90; t++) { m.feed('rpm', 900, t); m.feed('volt', 11.9, t); m.feed('cool', 110, t); } assert.deepStrictEqual(m.ev.map(e => e.type), ['cool', 'volt']);
  // autodiagnosi, quota, g, 0-100
  assert.deepStrictEqual(C.ready([0x41, 1, 0x81, 0x2B, 0xC1, 0x40]), { ok: ['mancate accensioni', 'catalizzatore', 'EGR'], no: ['alimentazione', 'FAP'] });
  const al = new C.Alt(); let z; for (let t = 0; t < 60; t++) z = al.feed(100 + (t % 2 ? 4 : -4), 5, t); assert(Math.abs(z - 100) < 3, 'filtra ' + z);
  assert.strictEqual(al.feed(900, 5, 61), null); assert.strictEqual(al.feed(100, 80, 62), null); assert.strictEqual(al.feed(100, null, 62), null);
  { const f = new C.Alt(), M = new C.Monitor(); let lo = 1e9, hi = 0; for (let t = 0; t < 300; t++) { M.feed('spd', 0, t); const z = f.feed(60 + 12 * Math.sin(t / 20), 5, t, M.still(t)); M.feed('alt', z, t); if (t > 120) { lo = Math.min(lo, z); hi = Math.max(hi, z); } } // auto ferma: niente salita inventata
    assert.strictEqual(M.up, 0); assert(hi - lo < 4, 'quota da fermo ' + (hi - lo)); for (let t = 300; t < 330; t++) { M.feed('spd', 50, t); M.feed('alt', 60 + (t - 300) * 2, t); } assert(M.up > 45, 'salita ' + M.up); }
  { const M = new C.Monitor(), k = { stored: ['P061A'], pending: [], permanent: [], mil: false }; M.codes(k, [], 1); M.codes({ ...k, stored: ['P061A', 'P2002'] }, ['P061A'], 20); assert.deepStrictEqual(M.ev.map(e => [e.sev, e.text]), [[1, 'Codice già in memoria P061A (confermato)'], [2, 'Nuovo codice P2002 (confermato)']]); }
  { const e = (t, x) => ({ t, type: 'dtc', text: 'Nuovo codice ' + x }), S = [{ t0: 5000, ev: [e(5400, 'P061A'), e(5400, 'P2002')] }, { t0: 1000, ev: [e(1006, 'P061A')] }]; // data del codice: la più vecchia vista
    assert.strictEqual(C.seen('P061A', S), 'già presente il ' + C.when(1006)); assert.strictEqual(C.seen('P2002', S), 'comparso il ' + C.when(5400)); assert.strictEqual(C.seen('P0001', S), 'data non nota');
    assert(/27\/12\/26.*2 h 41 min/.test(C.faultAt({ dtc: 'P061A', run: 9660 })) && /non registrata/.test(C.faultAt({ dtc: 'P1' })) && C.faultAt({ dtc: 'P2002', run: 60 }, S).includes(C.when(5400))); }
  for (let t = 63; t < 68; t++) z = al.feed(300, 5, t); assert(Math.abs(z - 300) < 1, 'si riaggancia ' + z); assert.strictEqual(al.feed(50, 5, 200), 50);
  for (const R of [[0, 0, 1], [0, 1, 0], [.6, 0, .8]]) { // tre montaggi diversi del telefono: stesso risultato, 0,4 g in orizzontale e buche in verticale
    const G = new C.Gforce(), H = [R[2], 0, -R[0]], hl = Math.hypot(...H) || 1, h = R[1] ? [1, 0, 0] : H.map(x => x / hl); let g;
    for (let i = 0; i < 300; i++) { const b = 3 * Math.sin(i), a = h.map((x, j) => x * .4 * 9.80665 + R[j] * b), o = l => ({ x: l[0], y: l[1], z: l[2] }); g = G.feed(o(a), o(a.map((x, j) => x + R[j] * 9.80665)), i / 60); }
    assert(Math.abs(g - .4) < .01, 'g ' + g);
  }
  const q = new C.Monitor(); for (let t = 0; t < 12; t += .2) q.feed('spd', Math.min(130, Math.max(0, Math.floor((t - 2) * 12.5))), t); // 100 km/h in 8 s, 0,354 g
  assert(/in (7,[89]|8,[0-3]) s/.test(q.ev[0].text), q.ev[0].text); assert(Math.abs(q.st.gLon.max - .354) < .03, q.st.gLon.max);
  assert.deepStrictEqual(['18E4', '18DE', '18E2', '380B', '3807', '1935'].map(d => +C.ALFA[d][3]([0x80, 0, 0]).toFixed(1)), [500, 615.4, 0, 50, 838860.8, 615.4]);
  for (const mute of [3, 99]) { // centralina lenta dopo il cambio di indirizzo, o che non lo accetta mai
    const car = new C.FakeCar(), rep = car.reply.bind(car); let left = 0; car.send = async c => { if (c === 'ATCRA18DAF110') left = left || mute; if (c === 'ATD') left = 0; return (left && !c.startsWith('AT') && left-- ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const s = new C.Session(car, { info() { }, value() { }, codes() { } }); await s.init(); assert.strictEqual(s.phys, mute === 3); assert(s.fast.length === 6); assert.strictEqual(s.alfa.length > 0, mute === 3);
  }
  for (const [dpn, ok, phys] of [['A6', 'ATSH7E0', true], ['A6', 'ATSH7DF', false], ['A7', 'ATSHDB33F1', false], ['A7', 'ATSHDA10F1', true]]) { // protocollo e indirizzo scelti in base alla risposta dell'auto
    const car = new C.FakeCar(), rep = car.reply.bind(car); let h = '', info; car.send = async c => { car.log.push(c); if (c.startsWith('ATSH')) h = c; return (c === 'ATDPN' ? dpn + '\r' : h && h !== ok && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const s = new C.Session(car, { info(i) { info = i; }, value() { }, codes() { } }); await s.init(); assert.strictEqual(s.phys, phys, ok); assert(!car.log.includes('ATD')); assert.strictEqual(info.proto, dpn[1]); assert.strictEqual(info.why.length, phys ? 0 : 2); assert.strictEqual(s.alfa.length, phys ? Object.keys(C.ALFA).length : 0); assert(s.fast.length === 6);
  }
  { // come la Giulia vera: standard solo in generico, valori Alfa solo in diretto
    const car = new C.FakeCar(), rep = car.reply.bind(car), got = {}; let h = ''; car.send = async c => { assert(C.allowed(c), c); if (c.startsWith('ATSH')) h = c; const no = c.startsWith('22') ? h !== 'ATSHDA10F1' : h === 'ATSHDA10F1'; return (c === 'ATDPN' ? 'A7\r' : no && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const s = new C.Session(car, { info() { }, value(k, v) { got[k] = v; }, codes() { }, cycle(n) { if (n > 300) s.stop = true; } }); await s.init(); assert(!s.phys && s.mix); await s.loop(); assert(got.rpm > 0 && got.aKm === 290 && got.aDpf > 0, JSON.stringify(got));
  }
  for (const [ok, st] of [['ATSH18DA10F1', '32'], ['ATSH18DA10F1', 'FF']]) { // valori Alfa solo con l'indirizzo intero, anche con centralina lenta: dopo ogni lettura si torna al generico
    const car = new C.FakeCar(), rep = car.reply.bind(car), got = {}; let h = '', w = '32'; car.send = async c => { assert(C.allowed(c), c); if (c.startsWith('ATSH')) h = c; if (c.startsWith('ATST')) w = c.slice(4); const no = c.startsWith('22') ? h !== ok || w !== st : h.includes('DA10F1') || w !== '32'; return (c === 'ATDPN' ? 'A7\r' : no && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const s = new C.Session(car, { info() { }, value(k, v) { got[k] = v; }, codes() { }, cycle(n) { if (n > 300) s.stop = true; } }); await s.init(); assert(s.mix, s.why.join()); await s.loop(); assert(got.rpm > 0 && got.aKm === 290, JSON.stringify(got));
  }
  { // rigenerazione dalla centralina: la temperatura non decide più; promemoria ogni 5 minuti; senza avanzamento torna la soglia
    const M = new C.Monitor(); for (let t = 0; t < 1200; t += 5) { M.feed('spd', 60, t); M.feed('dpfIn', t < 100 ? 560 : 450, t); M.feed('aProg', t >= 200 && t < 900 ? (t - 200) / 7 + 1 : 0, t); M.feed('aKm', t < 890 ? 300 + t / 60 : (t - 890) / 60, t); }
    assert.deepStrictEqual(M.ev.map(e => [e.type, e.t]), [['regen', 200], ['regenOn', 500], ['regenOn', 800], ['regenEnd', 900]]); assert(Math.abs(M.regens[0].min - 11.6) < .1);
    for (let t = 1300; t < 1340; t += 5) M.feed('dpfIn', 560, t); assert.strictEqual(M.ev[4].type, 'regen');
    const S = (t0, km, o) => ({ t0, km, st: {}, regens: [], ...o }), D = 86400, B = 1.798e9;
    const L = C.fapLog([S(B + 3 * D, 40, { dpf: { first: 20, last: 60, gaps: [] }, st: { aCnt: { last: 412 } } }), S(B, 50, { regens: [{ t: B, km: 10 }] }), S(B + D, 100, { regens: [{ t: B + D, km: 30 }] }), S(B + 2 * D, 40, { dpf: { first: 100, last: 140, gaps: [] } }), S(B + 4 * D, 40, { dpf: { first: 60, last: 5, gaps: [{ t: B + 4 * D, km: 95, at: 35 }] } })]);
    assert(L.length === 5 && /412 in totale/.test(L[0]) && /dopo 95 km$/.test(L[1]) && /almeno 140 km/.test(L[2]) && /dopo 70 km registrati/.test(L[3]) && /la prima/.test(L[4]), L.join('|'));
  }
  { // guida automatica: 20 -> 155 km/h in 30 s su una salita del 3%, poi frenata a 0,5 g; e rilettura delle misure salvate con lo stesso esito
    const M = new C.Monitor(), raw = []; let v = 20, z = 100; const put = (k, x, t) => { M.feed(k, x, t); raw.push([t, k, x]); };
    for (let i = 0; i < 160; i++) { const t = i / 2; if (t > 20 && t <= 50) v = 20 + (t - 20) * 4.5; if (t > 60 && t <= 65) v = 155 - (t - 60) * 17.65; z += v / 3.6 / 2 * .03; put('rpm', 3000, t); put('load', 98, t); put('maf', 190, t); put('spd', Math.round(v), t); if (i % 4 === 0) put('alt', z, t); }
    const s = M.summary(), p = s.pulls[0]; assert.strictEqual(s.pulls.length, 1); assert(p.from <= 22 && p.to === 155 && Math.abs(p.s - 30) < 2 && Math.abs(p.g - .127) < .03 && Math.round(p.hp) === 228 && Math.abs(p.slope - 3) < .4, JSON.stringify(p));
    assert.strictEqual(s.brakes.length, 1); assert(Math.abs(s.brakes[0].g - .5) < .05 && s.brakes[0].from === 155, JSON.stringify(s.brakes)); assert(Math.abs(M.v.slope - 3) < .3, M.v.slope);
    const X = C.expand(raw); assert.deepStrictEqual(X.sum.pulls, s.pulls); assert(X.rows.some(r => r[1] === 'gLon') && X.rows.some(r => r[1] === 'hp') && /Accelerazione forte: da 2\d a 155/.test(C.report({ src: 'auto', sum: s }, raw, [])));
    const W = new C.Monitor(); for (let t = 0; t < 60; t += .5) { W.feed('load', 40, t); W.feed('spd', Math.min(50, Math.round(t * 2)), t); } assert.strictEqual(W.pulls.length, 0); // partenza tranquilla
  }
  { // curva: 72 km/h, 10°/s = 0,356 g, passando da 350° a 10°; a sinistra negativo; da fermi niente
    const T = new C.Turn(); let g; for (let t = 0; t < 6; t++) g = T.feed((340 + t * 10) % 360, 20, t); assert(Math.abs(g - .356) < .01, g); assert(Math.abs(C.lean(g) - 19.6) < .3);
    const U = new C.Turn(); for (let t = 0; t < 6; t++) g = U.feed((380 - t * 10) % 360, 20, t); assert(Math.abs(g + .356) < .01, g); assert.strictEqual(U.feed(90, 1, 9), null); assert.strictEqual(U.feed(null, 20, 10), null);
  }
  { // motore spento a metà rigenerazione: un solo avviso, anche se il quadro resta acceso; e riparte se riprende
    const M = new C.Monitor(); for (let t = 0; t < 200; t += 5) { M.feed('rpm', t < 100 || t > 150 ? 1500 : 0, t); M.feed('aProg', 40, t); } assert.deepStrictEqual(M.ev.map(e => e.type), ['regen', 'regenCut', 'regen']); assert(M.regens[0].cut);
    const S = (i, volt) => ({ t0: i, km: 40, st: { cool: { max: 95 } }, regens: [], start: { volt, warm: 12 } }), h = C.health([S(1, 13.6), S(2, 13.5), S(3, 13.7), S(4, 13.6), S(5, 12.5)]); assert(h[0].bad && /12,5 V, di solito 13,6/.test(h[0].text) && !h[1].bad && !h[2].bad); assert(/sto imparando/.test(C.health([S(1, 13), S(2, 12)])[0].text));
    assert(/<trkpt lat="43.1" lon="5.2"><ele>12.0<\/ele>/.test(C.gpx([[1, 'alt', 12], [2, 'pos', 43.1, 5.2]], 'x')));
  }
  { const T = C.track([[0, 'spd', 20], [1, 'pos', 43, 5], [4, 'pos', 43.001, 5], [5, 'spd', 100], [7, 'pos', 43.002, 5], [200, 'pos', 43.1, 5], [203, 'pos', 43.101, 5]], 'spd', [50, 90, 130]);
    assert.deepStrictEqual(T, [{ i: 0, c: [[5, 43], [5, 43.001]] }, { i: 2, c: [[5, 43.001], [5, 43.002]] }, { i: null, c: [[5, 43.1], [5, 43.101]] }]); }
  { const M = new C.Monitor(); M.feed('spd', 5, 1); assert(!/43\.21/.test(C.report({ src: 'auto', sum: M.summary() }, [[1, 'spd', 5], [1, 'pos', 43.2155, 5.5452]], []))); } // la posizione non entra nel rapporto
  // ogni allarme: scatta una volta sola oltre soglia, e mai appena sotto
  const al1 = (k, v, pre = {}) => { const M = new C.Monitor(); for (let t = 0; t < 90; t++) { M.feed('rpm', 900, t); for (const q in pre) M.feed(q, pre[q], t); M.feed(k, v, t); } return M.ev.map(e => e.type).join(); };
  for (const [k, si, no, tipo, pre] of [['cool', 108, 107, 'cool'], ['oil', 130, 129, 'oil'], ['volt', 12.1, 12.2, 'volt'], ['volt', 15.7, 15.6, 'volt'], ['dpfIn', 501, 500, 'regen'], ['load', 95, 94, 'full', { spd: 101 }], ['load', 100, 100, 'full', { spd: 100 }]]) {
    if (!(pre && pre.spd === 100)) assert.strictEqual(al1(k, si, pre), tipo, k + si); assert.strictEqual(al1(k, no, pre), '', k + no);
  }
  // letture Alfa: risposta grezza -> valore atteso calcolato a mano; e tutte devono essere chieste durante la lettura
  const AR = { '18E4': ['1800', 93.75], '3807': ['000B54', 290], '380B': ['8000', 50], '18A4': ['01F4', 500], '18DE': ['3A98', 260], '18E2': ['8014', 20], '1935': ['0DAC', 30], '1900': ['0FA0', 40], '195A': ['88B8', 2232], '3813': ['4000', 25], '19BD': ['50', 80],
    '1959': ['8898', 2200], '189F': ['8000', 50], '18A0': ['4000', 25], '1946': ['7D00', 1600], '1947': ['7CEC', 1599], '193D': ['0BB8', 1000], '193C': ['0B9A', 990], '192D': ['07', 7], '3800': ['FFCE', -.5], '3801': ['0032', .5], '3802': ['0000', 0], '3803': ['FF38', -2], '194E': ['0258', 60], '194D': ['02', 2], '3809': ['00FA', 250], '380A': ['0258', 10], '18A5': ['03', 3], '18FF': ['00', 0], '3810': ['03E8', 10000] };
  assert.deepStrictEqual(Object.keys(AR).sort(), Object.keys(C.ALFA).sort());
  for (const d in AR) { let g; const s = new C.Session({ send: async () => '62' + d + AR[d][0] + '\r>' }, { value: (k, v) => g = v }); s.alfa = [d]; await s.alfaRead(d); assert(Math.abs(g - AR[d][1]) < .05, d + ' ' + g); }
  const asked = {}, sl = new C.Session({ send: async c => { asked[c.slice(2)] = (asked[c.slice(2)] || 0) + 1; return c.startsWith('22') ? '62' + c.slice(2) + AR[c.slice(2)][0] + '\r>' : '410C0C80\r>'; } }, { value() { }, cycle(n) { if (n >= 200) sl.stop = true; }, codes() { } });
  Object.assign(sl, { fast: ['0C'], med: [], slow: [], alfa: Object.keys(C.ALFA) }); await sl.loop();
  assert(Object.keys(AR).every(d => asked[d] >= 1) && asked['380B'] >= 7, JSON.stringify(asked));
  // log veri passati come argomento
  for (const f of process.argv.slice(2)) {
    const b = fs.readFileSync(f); let x = b.toString('utf8'); if (x.includes('\ufffd')) x = new TextDecoder('windows-1252').decode(b);
    const d = /(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)-(\d\d)/.exec(f), rows = C.importCsv(x, Date.parse(`${d[1]}T${d[2]}:${d[3]}:${d[4]}`)), M = new C.Monitor(); for (const [t, k, v] of rows) M.feed(k, v, t);
    if (!rows.length) { console.log(d[0], 'vuoto'); continue; } const S = M.summary();
    const cs = x.split(/\r?\n/).filter(l => l.includes('Accelerazione del veicolo')).map(l => +l.split(';')[2].replace(/"/g, '')), pr = C.profile(rows);
    console.log('   g calcolati', S.st.gLon && [S.st.gLon.min, S.st.gLon.max].map(v => v.toFixed(2)), 'Car Scanner', cs.length && [Math.min(...cs), Math.max(...cs)].map(v => v.toFixed(2)), 'quota', S.st.alt && [S.st.alt.min, S.st.alt.max].map(v => v.toFixed(0)), 'salita', S.up.toFixed(0), 'punti', pr.p.length, pr.unit);
    console.log(d[0], 'km', S.km.toFixed(0), 'maf', S.st.maf?.max, 'cool', S.st.cool?.max, 'FAP', S.st.dpfIn?.max, 'rapporto', C.report({ src: 'csv', sum: S }, rows, []).length, S.ev.map(e => C.when(e.t).slice(-8) + ' ' + e.text));
  }
  { const L = [[5, 43], [5.01, 43], [5.02, 43]], q = C.along(L, 43.001, 5.005), z = C.along(L, 43, 5.03); // a un quarto della strada, 111 m di lato; oltre l'arrivo non resta nulla
    if (Math.abs(q.off - 111) > 1 || Math.abs(q.left - .75) > .001 || z.left !== 0 || z.off < 700) throw new Error('along ' + JSON.stringify([q, z])); }
  console.log('TUTTO OK');
})().catch(e => { console.error(e); process.exit(1); });
