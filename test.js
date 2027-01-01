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
    assert(s.alfa.length === 4, s.alfa.length + ' DID assenti scartati');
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
    const s = new C.Session(car, { info(i) { info = i; }, value() { }, codes() { } }); await s.init(); assert.strictEqual(s.phys, phys, ok); assert(!car.log.includes('ATD')); assert.strictEqual(info.proto, dpn[1]); assert.strictEqual(info.why.length, phys ? 0 : 2); assert.strictEqual(s.alfa.length, phys || dpn === 'A7' ? Object.keys(C.ALFA).length : 0); assert(s.fast.length === 6);
  }
  { // come la Giulia vera: standard solo in generico, valori Alfa solo in diretto
    const car = new C.FakeCar(), rep = car.reply.bind(car), got = {}; let h = ''; car.send = async c => { assert(C.allowed(c), c); if (c.startsWith('ATSH')) h = c; const no = c.startsWith('22') ? h !== 'ATSHDA10F1' : h === 'ATSHDA10F1'; return (c === 'ATDPN' ? 'A7\r' : no && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const s = new C.Session(car, { info() { }, value(k, v) { got[k] = v; }, codes() { }, cycle(n) { if (n > 300) s.stop = true; } }); await s.init(); assert(!s.phys && s.mix); await s.loop(); assert(got.rpm > 0 && got.aKm === 290 && got.aDpf > 0, JSON.stringify(got));
  }
  for (const [ok, st] of [['ATSH18DA10F1', '32'], ['ATSH18DA10F1', 'FF']]) { // valori Alfa solo con l'indirizzo intero, anche con centralina lenta: dopo ogni lettura si torna al generico
    const car = new C.FakeCar(), rep = car.reply.bind(car), got = {}; let h = '', w = '32'; car.send = async c => { assert(C.allowed(c), c); if (c.startsWith('ATSH')) h = c; if (c.startsWith('ATST')) w = c.slice(4); const no = c.startsWith('22') ? h !== ok || w !== st : h.includes('DA10F1') || w !== '32'; return (c === 'ATDPN' ? 'A7\r' : no && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const s = new C.Session(car, { info() { }, value(k, v) { got[k] = v; }, codes() { }, cycle(n) { if (n > 300) s.stop = true; } }); await s.init(); assert(s.mix, s.why.join()); await s.loop(); assert(got.rpm > 0 && got.aKm === 290, JSON.stringify(got));
  }
  { // la prima richiesta dopo ogni cambio di indirizzo va persa, poi la centralina tace a lungo: nessun valore scartato, si riprende, risposte vere nel rapporto
    const car = new C.FakeCar(), rep = car.reply.bind(car), got = {}; let h = '', lose = 0, n = 0; car.send = async c => { if (c.startsWith('ATSH')) { h = c; lose = 2; } const al = c.startsWith('22'), no = al ? h !== 'ATSHDA10F1' || lose-- > 0 || (n > 40 && n < 200) : h === 'ATSHDA10F1'; return (c === 'ATDPN' ? 'A7\r' : no && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
    const go = async stop => { let i; const s = new C.Session(car, { info(x) { i = x; }, value(k, v) { got[k] = v; if (k === 'aKm') got.n = n; }, codes() { }, cycle(x) { n++; if (n > stop) s.stop = true; } }); await s.init(); await s.loop(); return [s, i]; };
    const [s] = await go(600); assert(got.aKm === 290 && got.n > 200 && ['18E4', '3807', '380B', '18A4'].every(d => s.alfa.includes(d)) && s.nak['3810'] === '7F2231', JSON.stringify(got) + s.alfa.length);
    const ok = car.send; car.send = async c => c.startsWith('22') ? 'NO DATA\r>' : ok(c); const [r, i] = await go(700); assert(r.mix && r.alfa.length === Object.keys(C.ALFA).length && r.nak['3810'] === '7F2231' && /prima risposta: .*6218E4/.test(i.why.join()), i.why.join()); // ricollegamento: la risposta di prima non si perde
  }
  { // veleggio: motore al minimo a 100 km/h; in 8ª, da fermo o per un attimo non conta
    const M = new C.Monitor(), go = (n, v, r) => { for (let i = 0; i < n; i++, T += .5) { M.feed('rpm', r, T); M.feed('spd', v, T); } }; let T = 0; M.feed('dna', 2, 0);
    go(20, 0, 820); go(20, 100, 1390); go(41, 100, 810); go(20, 100, 1390); go(3, 100, 810); go(20, 60, 830); go(20, 100, 1390); go(21, 90, 900); M.end();
    assert.deepStrictEqual(M.sails.map(q => [q.t, q.s, +q.km.toFixed(2), q.dna]), [[20, 20, .56, 2], [72, 10, .25, 2]], JSON.stringify(M.sails)); assert(C.drive(M.summary()).some(q => q[0] === 'Veleggio, DNA ' + C.DNA[2] && /^2 volte, 30 s, 0,8 km$/.test(q[1])), JSON.stringify(C.drive(M.summary())));
  }
  { // olio dal messaggio 4B2, turbina calda, FAP quasi pieno, riassunto
    const o = v => '4B2A028' + [(v + 40) >> 2, ((v + 40) & 3) << 6].map(x => x.toString(16).toUpperCase().padStart(2, '0')).join('') + '00\r'; for (const v of [-10, 0, 37, 90, 131]) assert.strictEqual(C.heard('4B2', o(v) + o(v) + o(v) + '>').v.oil, v);
    { const low = '4B218140BC0\r', H = x => C.heard('4B2', x + '>'); assert(!H(low).ok && H(low + low + low).v.oilP === 0 && H(low + low + low).v.oil === 7, '1 bar va confermato da tre messaggi'); }
    { const H = (id, x) => C.heard(id, x + '>'), q = H('4B2', '4B2A0285A80\r'); // 2 bar, 66 gradi: un bit di pressione sta nel primo byte
      assert(q.ok && q.v.oilP === 1 && q.v.oil === 66 && q.v.oilN === 20 && q.v.oilMin === 0, JSON.stringify(q)); assert.strictEqual(H('4B2', '4B2A1285A80\r').v.oilP, 13.8);
      const low = '4B2A0045A80\r'; assert(!H('4B2', low + low).ok && H('4B2', low + low).v === null && H('4B2', low + low + low).v.oilP === 0 && H('4B2', low + low + '4B2A0285A80\r').v.oilP === 1);
      for (const x of ['', 'NO DATA\r', '4B2FFFFFFFF\r4B2FFFFFFFF\r', '4B200000000\r', '4B2A028\r', '4B2A0285A80']) assert.deepStrictEqual(H('4B2', x), { ok: false, v: null, n: 0 }, x);
      assert.deepStrictEqual(H('5AE', '5AE0000000000000000\r').v, { fapD: 0, oilLow: 0, regM: 0 }); const r = '5AE0000000404080000\r'; assert(!H('5AE', r).ok); assert.deepStrictEqual(H('5AE', r + r).v, { fapD: 1, oilLow: 1, regM: 2 }); assert.strictEqual(H('5AE', r + '5AE0000000000000000\r').v.regM, undefined);
      assert.strictEqual(H('73C', '73C0000000000000020\r').v.acc, 2); assert.deepStrictEqual(H('41A', '41A00D200009CE00000\r').v, { soc: 82, amp: 1 }); assert.deepStrictEqual(H('4B1', '4B10008000020000000\r').v, { wdw: 1, ac: 1, doors: 0 }); assert.strictEqual(C.WORD.doors(H('4B1', '4B11180000000000000\r4B11180000000000000\r').v.doors), 'portiera guida, portiera passeggero, cofano'); }
    for (const c of ['ATCRA5AE', 'ATCRA73C', 'ATCRA41A', 'ATCRA4B1', '2204FE']) assert(C.allowed(c)); for (const c of ['ATCRA123', '2E04FE', '3101', '14FFFFFF', '5AE0000']) assert(!C.allowed(c), c);
    for (const [mute, lim] of [[0, 200], [1, 400]]) { const car = new C.FakeCar(21), got = [], L = car.listen.bind(car); let n = 0; if (mute) car.listen = async f => car.cra === 'ATCRA4B2' ? (n++, '>') : L(f); const sd = car.reply.bind(car); car.send = async function (c) { assert(C.allowed(c), c); this.t += .06; return (c === 'ATDPN' ? 'A7\r' : sd(c)) + '\r>'; };
      const s = new C.Session(car, { info() { }, codes() { }, value: (k, v) => k === 'oil' ? got.push(v) : k === 'dna' && (got.dna = v, got.n = (got.n || 0) + 1), still: () => true, cycle: () => { if (car.t > lim) s.stop = true; } }); await s.init(); s.sup.delete('5C'); for (const k of ['fast', 'med', 'slow']) s[k] = s[k].filter(x => x !== '5C'); await s.loop(() => car.t * 1000);
      if (mute) assert(n === 3 && !got.length && got.n > 10 && /messaggio 4B2: nessuno/.test(s.why.join()), 'olio muto ' + n + s.why.join()); else assert(got.length > 3 && got[got.length - 1] <= 95 && got[0] < got[got.length - 1] && got.dna !== undefined && /messaggio 4B2: 4B2/.test(s.why.join()), got.join()); }
    { // correzioni dopo i controlli di Gemini e DeepSeek
      const fix = (n, ok) => { if (process.env.SOLO) console.log((ok ? 'ok ' : 'KO ') + n); else assert(ok, n); };
      for (const how of ['ricollegamento', 'motore', 'dieci minuti', 'silenzio']) {
        const car = new C.FakeCar(21), L = car.listen.bind(car), base = car.state.bind(car), got = {}, sd = car.reply.bind(car); let T = 0, on = false, rpm = how === 'motore' ? 0 : 900, tries = 0, lim = 300;
        car.state = () => ({ ...base(), '0C': [rpm * 4], '0D': [0] }); car.listen = async f => { tries++; T += 1; return on ? L(f) : '>'; }; car.send = async function (c) { assert(C.allowed(c), c); T += .06; this.t += .001; return (c === 'ATDPN' ? 'A7\r' : sd(c)) + '\r>'; };
        const go = async () => { const s = new C.Session(car, { info() { }, codes() { }, value: (k, v) => { got[k] = T; }, still: () => true, cycle: () => { if (T > lim) s.stop = true; } }); await s.init(); await s.loop(() => T * 1000); return s; };
        if (how === 'ricollegamento') { await go(); const q = tries; lim = 400; await go(); fix(how + ': silenzio abbandonato ' + q, q < 54); on = true; lim = 500; await go(); }
        if (how === 'motore') { car.state = () => ({ ...base(), '0C': [(T > 300 ? 900 : 0) * 4], '0D': [0] }); const l2 = car.listen; car.listen = f => { on = T > 300; return l2(f); }; lim = 480; await go(); }
        if (how === 'dieci minuti') { const l2 = car.listen; car.listen = f => { on = T > 400; return l2(f); }; lim = 800; await go(); }
        if (how === 'silenzio') { lim = 1900; const s = await go(); fix('silenzio: pochi tentativi e niente ripetizioni nel rapporto ' + tries, tries < 200 && s.why.filter(x => /4B2: nessuno/.test(x)).length === 1 && s.why.filter(x => /^DNA/.test(x)).length === 1); continue; }
        fix(how + ': DNA, olio e gli altri tornano', ['dna', 'oilP', 'regM', 'acc', 'soc'].every(k => got[k]));
      }
      { const car = new C.FakeCar(200), s = new C.Session(car, {}); s.cmd = async c => { if (c === 'ATST32') throw new Error('secondo'); return 'OK'; }; let e; try { await s.at('40', async () => { throw new Error('primo'); }); } catch (x) { e = x.message; } let e2; try { await s.at('40', async () => 1); } catch (x) { e2 = x.message; } fix('errore originale', e === 'primo' && e2 === 'secondo'); }
      fix('risposta lunga zero', C.parse('000\r0:\r').length === 0 && C.parse('00A\r0:410C0C800D32\r1:05820B640000000\r').length <= 1);
      const few = C.loadTest({ unit: 'A', out: [[1, 1, 1], [1], [1, 1, 1], [1, 1, 1], [1, 1, 1]] }), no = { unit: 'A', d: 0, r: 'no' }; fix('prova lunotto incompleta', /^Lunotto: dati insufficienti/.test(C.loadText({ lunotto: few })) && /^Ventola: dati insufficienti/.test(C.loadText({ ventola: few })) && /ripeti con la ventola/.test(C.loadText({ lunotto: no, ventola: few })) && !/NaN/.test(JSON.stringify([few, no].map(l => C.loadText({ lunotto: l, ventola: few })))));
      fix('CSV con virgola', JSON.stringify(C.importCsv('a\n"10,5";"Giri motore";"800,5";"x"\n"11.5";"Giri motore";"900.25";"x"\n"x";"Giri motore";"1";"x"', 0)) === '[[0,"rpm",800.5],[1,"rpm",900.25]]');
      const Z = new C.Monitor(); Z.feed('aProg', 50, 1); Z.feed('aProg', 50, 2); Z.feed('regM', 2, 3); const z0 = Z.ev.length; Z.feed('rpm', 900, 4); Z.feed('aProg', 50, 5); Z.feed('aProg', 50, 6); fix('rigenerazione solo a motore acceso', z0 === 0 && Z.ev.length === 1 && Z.ev[0].type === 'regen'); if (process.env.SOLO) process.exit();
    }
    for (const [every, seed] of [[0, 1], [9, 7], [9, 23757], [9, 15838]]) { // come il 01/01/27: la centralina motore risponde una volta durante la prova e poi tace (0), oppure risponde in media a una richiesta su nove
      const car = new C.FakeCar(), rep = car.reply.bind(car), got = {}, asked = []; let n22 = 0, rnd = seed, info; car.send = async c => { const al = c.startsWith('22') && car.dir; if (al) { n22++; asked.push(c); } return (c === 'ATDPN' ? 'A7\r' : /DA10F1$/.test(c) && (car.dir = 1) || /^ATSH/.test(c) && !(car.dir = 0) ? 'OK\r' : al ? (every ? (rnd = rnd * 16807 % 2147483647) % every === 0 : n22 === 6) ? '62' + c.slice(2, 6) + (c.startsWith('223807') ? '000AFA' : '0BB8') + '\r' : 'NO DATA\r' : car.dir && !c.startsWith('AT') ? 'NO DATA\r' : rep(c)) + '\r>'; };
      const s = new C.Session(car, { info(x) { info = x; }, value(k, v) { (got[k] = got[k] || []).push(v); }, codes() { }, cycle(n) { if (n > 2500) s.stop = true; } }); await s.init(); const q = asked.length;
      if (every) { await s.loop(); assert(Object.keys(got).filter(k => /^a[A-Z]/.test(k)).length > 3 && s.alfa.length > 25, 'risposte rare ' + Object.keys(got) + s.alfa.length); continue; }
      assert.deepStrictEqual(got.aKm, [281]); await s.loop(); const t = ['3807', '18E4', '380B', '18A4'].map(d => asked.slice(q).filter(c => c.startsWith('22' + d)).length); assert(t.every(x => x >= 9) && s.alfa.length === Object.keys(C.ALFA).length && info.tries[0] === n22 && info.tries[1] === 1, 'insiste ' + [t, s.alfa.length, info.tries]);
      assert(C.report({ sum: { ...new C.Monitor().summary(), t0: 1, t1: 2, alfa: info }, id: 1 }, [], []).includes(`richieste al motore ${n22}, con risposta 1`));
    }
    { // messaggi dell'auto: regole
      const mk = () => { const o = [], M = new C.Monitor(e => o.push(e)); let T = 0; M.go = (n, x) => { for (let i = 0; i < n; i++, T++) for (const k in x) M.feed(k, x[k], T); }; M.o = o; M.says = ty => o.filter(e => e.type === ty); return M; }, run = { rpm: 1500, spd: 80 };
      let M = mk(); M.go(1, { oilP: 0 }); M.go(20, run); M.go(1, { oilP: .2 }); M.go(2, run); assert(!M.says('oilP').length, 'mai vista normale'); M.go(1, { oilP: 2.5 }); M.go(1, { rpm: 800, oilP: .1 }); M.go(1, { rpm: 0 }); M.go(20, run); assert(!M.says('oilP').length, 'Start&Stop'); M.go(1, { oilP: .3 }); M.go(2, run); assert.strictEqual(M.says('oilP')[0].text, 'Pressione olio bassa: 0,3 bar'); M.go(1, { oilP: .3 }); M.go(2, run); assert.strictEqual(M.says('oilP').length, 1);
      M = mk(); M.go(20, run); M.go(1, { oilP: 1.4 }); M.go(1, { oilP: .6 }); M.go(2, run); assert(!M.says('oilP').length, '0,6 bar al minimo è ancora accettabile');
      M = mk(); M.go(30, run); M.go(1, { oilLow: 1 }); M.go(2, run); assert(!M.says('oilP').length); M.go(1, { oilLow: 0 }); M.go(1, { oilLow: 1 }); M.go(2, run); assert.strictEqual(M.says('oilP').length, 1);
      M = mk(); M.go(5, { ...run, dpfIn: 300 }); M.go(1, { regM: 2 }); M.go(300, { ...run, dpfIn: 610 }); M.go(1, { regM: 2 }); M.go(100, { ...run, dpfIn: 610 }); M.go(1, { regM: 0 }); M.go(40, { ...run, dpfIn: 560 }); M.go(1, { regM: 0 }); M.go(60, { ...run, dpfIn: 520 }); M.go(60, { ...run, dpfIn: 300 }); assert(M.regens.length === 1 && M.says('regen').length === 1 && /lo dice l'auto/.test(M.says('regen')[0].text) && M.regens[0].peak === 610 && !M.regens[0].cut, JSON.stringify([M.regens, M.o]));
      M = mk(); M.go(5, run); M.go(1, { regM: 2 }); M.go(5, run); M.go(1, { rpm: 0 }); assert(M.regens[0].cut && !M.byB); M = mk(); M.go(30, { ...run, dpfIn: 610, regM: 0 }); assert.strictEqual(M.says('regen').length, 1, 'senza conferme la temperatura vale come prima');
      M = mk(); M.go(1, { ...run, soc: 38, zfT: 90, acc: 2, doors: 1, wdw: 0 }); assert(!M.says('doors').length && !M.says('soc').length); M.go(1, { soc: 38, doors: 0, wdw: 1, acc: 1 }); M.go(1, { doors: 16, zfT: 125 }); M.go(1, { zfT: 126 }); assert(M.says('soc').length === 1 && M.says('zfT').length === 1 && M.says('wdw').length === 1 && M.says('acc').length === 2 && M.says('doors')[0].say === 'Attenzione. Aperto: baule.', JSON.stringify(M.o));
      M.codes({ stored: [], pending: [], permanent: [], mil: false }, [], 5); M.codes({ stored: ['P061A'], pending: [], permanent: [], mil: true }, [], 30); assert(/P061A \(confermato\)\. ACC pronto, letto 29 s prima/.test(M.says('dtc')[0].text), M.says('dtc')[0].text); const R = C.report({ id: 1, sum: M.summary() }, [], []); assert(/Messaggi dell'auto[^]*ACC: ultimo pronto[^]*Lunotto termico: ultimo sì, sì nel 50%/.test(R) && !/undefined|NaN/.test(R), R); }
    const said = [], M = new C.Monitor(e => { if (e.say) said.push(e.say); }); let T = 0; const go = (n, x) => { for (let i = 0; i < n; i++, T++) for (const k in x) M.feed(k, x[k], T); };
    go(5, { rpm: 900, spd: 0, cool: 85, oil: 40 }); go(60, { rpm: 1800, spd: 120, cool: 85, oil: 75, turIn: 450 }); go(10, { oil: 82 }); go(5, { rpm: 800, spd: 0 }); go(20, { rpm: 3000, spd: 130, turIn: 640 }); for (const v of [110, 90, 70]) go(1, { spd: v }); go(40, { rpm: 1500, spd: 50, turIn: 300 }); for (const v of [35, 18]) go(1, { spd: v }); go(5, { rpm: 800, spd: 0 }); go(5, { spd: 50 }); go(5, { spd: 0 });
    M.feed('aDpf', 70, T); M.feed('aDpf', 90, T + 20); M.feed('aDpf', 91, T + 40); M.feed('aDpf', 92, T + 60); M.feed('oil', 133, T + 61);
    assert.deepStrictEqual(said, ['Motore caldo.', 'Turbina calda. Prima di spegnere, lascia girare il motore un minuto.', 'Filtro antiparticolato quasi pieno, 91 per cento. La rigenerazione è vicina.', 'Attenzione. Temperatura olio 133 gradi.'], said.join());
    const S = (km, s, regens, sev) => C.recap({ t0: 0, t1: s, km, regens, ev: sev.map(x => ({ sev: x })) }); assert.strictEqual(S(42.3, 2280, [{}], [1]), 'Viaggio finito: 42 chilometri in 38 minuti. Una rigenerazione completata. Nessuna nuova anomalia.'); assert.strictEqual(S(1, 3660, [{ cut: true }], [2, 2]), "Viaggio finito: un chilometro in un'ora e un minuto. Una rigenerazione non completata. 2 avvisi importanti: guarda la pagina Errori."); assert(/in 2 ore\. /.test(S(200, 7200, [], [])));
  }
  { // voce: poche frasi, niente codici, ognuna al momento giusto
    const said = [], M = new C.Monitor(e => { if (e.say) said.push(e.say); }), go = (n, o) => { for (let i = 0; i < n; i++, T++) for (const k in o) M.feed(k, o[k], T); }; let T = 0;
    go(5, { dna: 0, cool: 30, rpm: 900, spd: 0 }); assert.deepStrictEqual(said, [], 'all\'avvio tace'); go(5, { rpm: 3200 }); go(5, { rpm: 1000 }); go(5, { rpm: 3200 }); go(310, { cool: 85, rpm: 1390, spd: 100 }); go(3, { dna: 2 }); for (let i = 0; i < 4; i++) { go(10, { rpm: 810, spd: 100 }); go(10, { rpm: 1390, spd: 100 }); }
    assert.deepStrictEqual(said, ['Motore ancora freddo: meglio non tirare.', 'Motore caldo.', 'Modalità A, risparmio.', 'Sto veleggiando.'], said.join()); assert(!M.ev.some(e => e.type === 'voice'));
    M.codes({ stored: [], pending: [], permanent: [], mil: false }, [], T); M.codes({ stored: ['P0303'], pending: [], permanent: [], mil: false }, [], T + 1); assert.strictEqual(said.pop(), 'Attenzione, nuovo errore. Il cilindro 3 non brucia bene il gasolio: mancate accensioni.');
    for (const x of ['P061A', 'P0299', 'P0202', 'P0268', 'P2002', 'P1234', 'B1048-14', 'U1736-87', 'C141B-97']) assert(C.human(x).length > 12 && !/[PBCU]\d{3}/.test(C.human(x)), x); assert.strictEqual(C.human('P0202'), "Problema all'iniettore 2.");
    assert.deepStrictEqual(C.outside({ temp: 13, gust: 39, code: 3 }), []); assert.deepStrictEqual(C.outside({ temp: -2, gust: 90, code: 75 }).map(x => x[0]), ['freddo', 'vento', 'neve']);
  }
  { // rigenerazione dalla centralina: la temperatura non decide più; promemoria ogni 5 minuti; senza avanzamento torna la soglia
    const M = new C.Monitor(); for (let t = 0; t < 1200; t += 5) { M.feed('spd', 60, t); M.feed('dpfIn', t < 100 ? 560 : 450, t); M.feed('aProg', t >= 200 && t < 900 ? (t - 200) / 7 + 1 : 0, t); M.feed('aKm', t < 890 ? 300 + t / 60 : (t - 890) / 60, t); }
    assert.deepStrictEqual(M.ev.map(e => [e.type, e.t]), [['regen', 205], ['regenOn', 505], ['regenOn', 805], ['regenEnd', 900]]); assert(Math.abs(M.regens[0].min - 11.6) < .1 && M.regens[0].t === 200);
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
  // auto con tempi veri e risposte perse: at, letture multiple, singole, vuote
  const real = async (secs, { hook, spd = () => 90, over = {}, freeze } = {}) => {
    const car = new C.FakeCar(), base = car.state.bind(car), m = new C.Monitor(), known = [], rows = []; let s; car.listen = null; car.t = 1000; car.state = () => { const v = spd(car.t - 1000); return { ...base(), '0D': [v], '0C': [(v < 3 ? 830 : 1500 + v * 15) * 4], '05': [130], ...over }; };
    car.send = async c => { assert(C.allowed(c), c); let r = c.startsWith('AT') ? c === 'ATDPN' ? 'A7\r' : 'OK\r' : c.startsWith('22') ? 'NO DATA\r' : C.FakeCar.prototype.reply.call(car, c); r = hook && hook(c, r, car.t - 1000) || r; car.t += /^02/.test(c) ? .6 : c.startsWith('AT') ? .06 : r === 'NO DATA\r' ? .25 : c.length > 5 ? .24 : .13; return r + '\r>'; };
    s = new C.Session(car, { info: i => m.missing = i.missing, value: (k, v) => { m.feed(k, v, car.t); rows.push([car.t, k, v]); }, codes: async c => { known.push(...m.codes(c, known, car.t)); if (freeze) await s.freeze(); }, busy: () => m.busy(car.t), still: () => m.still(car.t), cycle: () => { if (car.t > 1000 + secs) s.stop = true; } }); let err = ''; try { await s.init(); await s.loop(() => car.t * 1000); } catch (e) { err = e.message; } m.end(); return { m, s, rows, err };
  };
  { // due risposte perse non rallentano il viaggio, un silenzio breve non toglie dati, uno lungo si dichiara
    let k = 0; const a = await real(200, { hook: (c, r, t) => t > 60 && !c.startsWith('AT') && k++ < 2 ? 'NO DATA\r' : 0, over: { '05': [158] } }); assert.strictEqual(a.s.batch, 6); assert(a.m.ev.some(e => e.type === 'cool') && a.s.fast.length === 6); assert(a.s.tm.hint[1] > 50 && !a.s.tm.off);
    const b = await real(200, { hook: (c, r, t) => t > 60 && t < 65 && !c.startsWith('AT') ? 'NO DATA\r' : 0 }); assert(!b.err && b.s.fast.length === 6 && b.rows[b.rows.length - 1][0] > 1190); assert(/non risponde/.test((await real(200, { hook: (c, r, t) => t > 60 ? 'NO DATA\r' : 0 })).err));
    let j = 0; const d = await real(60, { hook: c => c === '0120' && j++ < 3 ? 'NO DATA\r' : 0 }); assert(d.s.sup.has('7C') && !d.m.missing.includes('Pressione rail')); const e = await real(60, { hook: c => c === '0140' ? 'NO DATA\r' : 0 }); assert(e.s.part && !e.m.missing.length && /incompleto/.test(e.s.why.join()));
    const h = await real(60, { hook: c => c.length % 2 && !c.startsWith('AT') ? '?\r' : 0 }); assert(h.s.tm.off && h.s.batch === 6); // adattatore che non accetta la cifra in coda
  }
  { const f = await real(60, { freeze: true  }); assert(!f.err, f.err); } // istantanea lunga del guasto: l'auto risponde, il collegamento non è perso
  { // 0-150 e frenata ogni minuto con le letture vere: tutte viste e intere; 0-100 compreso
    const a = await real(302, { spd: t => { const x = t % 60; return x < 10 ? 0 : x < 23.5 ? (x - 10) * 100 / 9 : x < 30 ? 150 : Math.max(0, 150 - (x - 30) * 17.65); }, over: { '04': [250] } }), n = x => a.m.ev.filter(e => e.type === x).length;
    assert(n('pull') === 5 && a.m.pulls.every(p => p.to >= 148) && n('brake') === 5 && n('z100') === 5, a.m.ev.map(e => e.type).join()); const z = +/in ([\d,]+) s/.exec(a.m.ev.find(e => e.type === 'z100').text)[1].replace(',', '.'); assert(Math.abs(z - 9) < .5, z);
  }
  { // elenco codici perso: resta quello di prima; se manca alla prima lettura si dichiara; un codice sparito e tornato avvisa di nuovo
    const M = new C.Monitor(), got = []; let turn = 0, S = new C.Session({ send: async c => (c === '0101' ? (turn++, '4101816BA000') : c === '03' && (turn === 2) ? '4301061A' : c === '07' ? '4700' : 'NO DATA') + '\r>' }, { codes: c => { got.push(c); M.codes(c, [], turn); } });
    await S.codes(); assert(got[0].unread && !got[0].full && /non letti/.test(C.report({ src: 'auto', sum: (M.feed('spd', 1, 1), M.summary()) }, [], []))); await S.codes(); assert.deepStrictEqual(M.last.stored, ['P061A']); assert(/^Codice già/.test(M.ev[0].text) && got[1].full); await S.codes(); assert.deepStrictEqual(M.last.stored, ['P061A']); assert(!got[2].full);
    const s = M.summary(); s.t0 = -500; assert(/^già/.test(C.seen('P061A', [s])));
  }
  { // rigenerazione: letture isolate a zero, 100% bloccato, zero con FAP rovente, collegamento perso, contatore
    const go = (n, f) => { const M = new C.Monitor(); for (let t = 0; t < n; t += 10) f(M, t); return M; }, ty = M => M.ev.map(e => e.type).filter(x => x !== 'regenOn').join();
    assert.strictEqual(ty(go(900, (M, t) => { M.feed('rpm', 1500, t); M.feed('aProg', t >= 100 && t < 700 && t % 150 ? 30 : 0, t); })), 'regen,regenEnd'); assert.strictEqual(ty(go(3000, (M, t) => { M.feed('dpfIn', 250, t); M.feed('aProg', 100, t); })), '');
    assert.strictEqual(ty(go(900, (M, t) => { M.feed('dpfIn', t > 100 && t < 700 ? 620 : 300, t); M.feed('aProg', 0, t); })), 'regen,regenEnd'); const L = go(900, (M, t) => { if (t < 300 || t > 700) { M.feed('rpm', 1500, t); M.feed('aProg', t < 300 && t > 100 ? 40 : 0, t); } }); assert.strictEqual(ty(L), 'regen,regenLost'); assert(L.regens[0].lost);
    const K = new C.Monitor(); [300, 301, 0, 302, 303, 2, 3].forEach((v, i) => K.feed('aKm', v, i * 60)); assert.deepStrictEqual(K.dpf.gaps.map(g => g.km), [303]);
    const D = 86400, B = 1.798e9, X = C.fapLog([{ t0: B, km: 50, st: { aKm: { last: 290 } }, dpf: { first: 280, last: 290, gaps: [] }, regens: [{ t: B, min: 10, km: 30 }] }, { t0: B + D, km: 40, st: { aKm: { last: 60 } }, dpf: { first: 20, last: 60, gaps: [] }, regens: [] }, { t0: B + 2 * D, km: 100, st: {}, regens: [] }, { id: -1 }]);
    assert(X.length === 2 && /ultima 160 km fa/.test(X[0]) && /dopo circa 290 km$/.test(X[1]), X.join('|'));
  }
  { const M = new C.Monitor(); [[-7.6, 40], [-5.7, 32], [-3.9, 42], [-1.9, 67], [.1, 85], [1.9, 98], [4.1, 111], [5.7, 119], [8, 115], [9.7, 112], [11.7, 114]].forEach(([t, v]) => { M.feed('load', t > -1 && t < 6 ? 99 : 60, 99.9 + t); M.feed('spd', v, 100 + t); }); M.end(); assert(M.pulls.length === 1 && M.pulls[0].to === 119, JSON.stringify(M.pulls)); } // log radi: una velocità ogni 2 s
  for (const g of [.5, -.5]) assert.strictEqual(C.expand([[0, 'gLon', g], [1, 'spd', 50]]).sum.pulls.length, 0); // accelerazione prima di ogni velocità: nessun errore
  { const p = C.profile(Array.from({ length: 6000 }, (_, i) => [i, 'volt', i === 4001 ? 11.4 : i === 2001 ? 14.6 : 14.1]), 'volt').p.map(x => x[1]); assert(Math.min(...p) === 11.4 && Math.max(...p) === 14.6 && p.length < 700); }
  { // curve a S, salto isolato del GPS, avviamento dalla centralina, viaggio corto, accelerazione ancora aperta alla fine, mezzanotte, pezzo di risposta perso, marcia, DNA
    const M = new C.Monitor(); [.4, .4, -.4, -.4, .4, 0].forEach((g, t) => M.feed('gLat', g, t)); assert.deepStrictEqual(M.turns, { r: 2, l: 1 }); const T = new C.Turn(); let big = 0; for (let t = 0; t < 20; t++) big = Math.max(big, Math.abs(T.feed(t === 10 ? 130 : 90, 25, t) || 0)); assert(big < .01, big);
    const N = new C.Monitor(); for (let t = 0; t < 900; t += 5) { N.feed('rpm', 1500, t); if (t % 30 === 0) N.feed('run', t + 5, t); N.feed('volt', 13, t); N.feed('cool', 15 + t / 10, t); } assert(Math.abs(N.start.warm - 11) < .2 && N.start.volt === 13); const O = new C.Monitor(); O.feed('rpm', 1500, 0); O.feed('run', 1500, 0); O.feed('volt', 13, 1); assert.strictEqual(O.start.volt, undefined);
    const S = (i, km) => ({ t0: i, t1: i + 9, n: 1, km, ev: [], regens: [], st: { cool: { n: 1, sum: 95, min: 95, max: 95 } }, start: { volt: 13 } }); assert(!/Confronto/.test(C.report({ src: 'auto', sum: S(9, 1) }, [], [{ sum: S(1, 40) }, { id: -1, sum: {} }])) && /Confronto/.test(C.report({ src: 'auto', sum: S(9, 9) }, [], [{ sum: S(1, 40) }])));
    const P = new C.Monitor(); for (let t = 0; t < 30; t += .5) { P.feed('load', 98, t); P.feed('spd', 40 + t * 4, t); } P.end(); assert.strictEqual(P.pulls.length, 1); P.feed('alt', 50, 900); assert.strictEqual(P.summary().t1, 29.5);
    assert.deepStrictEqual(C.importCsv('h\n"86399";"Velocità veicolo";"50"\n"1";"Velocità veicolo";"51"', 0).map(x => [x[0], x[2]]), [[0, 50], [2, 51]]); assert.deepStrictEqual(C.parse('012\r0:410C1AF80D5A\r2:1048DC00000000\r>'), []); assert.deepStrictEqual(C.parse('014\r0:410C1AF80D5A\r1:1048DC00000000\r>'), []);
    const Gr = v => { const M = new C.Monitor(); M.feed('rpm', v[0], 1); M.feed('spd', v[1], 1); return M.v.gear; }; assert.deepStrictEqual([[1794, 130], [2304, 130], [1509, 70], [1150, 16.7], [2000, 100]].map(Gr), [8, 7, 6, 2, undefined]);
    assert.strictEqual(C.dna384('3840801768800040798\r'), 0); assert.strictEqual(C.dna384('3840809768800040798\r'), null);
    const car = new C.FakeCar(21), W = new C.Monitor(); let s; car.send = async function (c) { assert(C.allowed(c), c); this.t += .06; return (c === 'ATDPN' ? 'A7\r' : this.reply(c)) + '\r>'; }; s = new C.Session(car, { info() { }, codes() { }, value: (k, v) => W.feed(k, v, car.t), still: () => true, cycle: () => { if (car.t > 200) s.stop = true; } }); await s.init(); await s.loop(() => car.t * 1000); assert(/n \(Natural\),.*d \(Dynamic\)/.test(W.ev.filter(e => e.type === 'dna').map(e => e.text).join()), W.ev.map(e => e.text).join('|'));
    let muto = 0; const c2 = new C.FakeCar(200), s2 = new C.Session(c2, { info() { }, codes() { }, value() { }, note: x => muto = x, still: () => true, cycle: n => { if (c2.t > 200) s2.stop = true; } }); let hd = ''; c2.listen = async () => '>'; c2.send = async function (c) { assert(C.allowed(c), c); this.t += .06; if (c.startsWith('ATSH')) hd = c; return (c === 'ATDPN' ? 'A7\r' : hd === 'ATSH18DA18F1' && c === '220518' ? '6205180001\r' : this.reply(c)) + '\r>'; }; await s2.init(); await s2.loop(() => c2.t * 1000); assert.strictEqual(muto, 'DNA, valori grezzi del cambio: 0518 = 0001'); assert(/DNA: nessun messaggio/.test(s2.why.join()));
  }
  { // altre centraline: codici con tipo e stato, chi non risponde, ritorno al motore anche dopo un errore; "aspetta" seguito dalla risposta
    const car = new C.FakeCar(200); car.send = async function (c) { assert(C.allowed(c), c); this.log.push(c); this.t += .06; return (c === 'ATDPN' ? 'A7\r' : this.reply(c)) + '\r>'; }; const s = new C.Session(car, { info() { }, codes() { }, value() { } }); await s.init(); const u = await s.units(), g = k => u.find(x => x.u === k);
    assert.deepStrictEqual(g('40').l, [['B1048-13', 9], ['U1123-87', 1]]); assert(/lunotto termico.*500X.*circuito aperto: presente ora/.test(C.unitText(g('40'))[0]) && g('18').ok && !g('18').l.length && /non risponde \(NO DATA\)/.test(C.unitText(g('2A'))[0])); assert.deepStrictEqual(car.log.slice(-3), ['ATSHDB33F1', 'ATCRA18DAF110', '0100'].map((x, i) => i || !s.phys ? x : 'ATSHDA10F1'));
    await assert.rejects(s.at('40', async () => { throw new Error('x'); })); assert.strictEqual(car.log[car.log.length - 1], 'ATCRA18DAF110');
    for (const c of ['1902FF', '190A', '19020D01', 'ATSH18DA28F1', '220102', '2240A4', '220131', '2231D4', '2E31D0', '14', 'ATCSM0', 'ATMR']) assert(!C.allowed(c), c);
    const M = new C.Monitor(); M.feed('spd', 0, 1); M.units = { t: 1, l: u }; M.load = { lunotto: { unit: 'V', d: 0, r: 'no' }, ventola: { unit: 'V', d: -.2, r: 'si' } }; const R = C.report({ src: 'auto', sum: M.summary() }, [], []); assert(/Carrozzeria: B1048-13/.test(R) && /Cambio: nessun codice/.test(R) && /non sembra ricevere corrente/.test(R));
  }
  { // prova elettrica: con deriva lenta della tensione, carico visibile, invisibile, troppo rumore; e la lettura vera della corrente
    const P = (on, drift = 0, bump = 0) => C.loadTest({ unit: 'V', out: [0, 1, 0, 1, 0].map((x, i) => [1, 2, 3, 4].map(j => 13.6 + drift * i - (x ? on : 0) + (i === 2 ? bump : 0) + j % 2 * .01)) }).r;
    assert.deepStrictEqual([P(.15), P(.15, .1), P(0), P(0, .1), P(.15, 0, .2), P(.035)], ['si', 'si', 'no', 'no', 'boh', 'boh']); assert.strictEqual(C.loadTest({ unit: 'V', out: [[], [], [], [], []] }).r, 'boh'); assert(/ripeti con la ventola/.test(C.loadText({ lunotto: { unit: 'V', d: 0, r: 'no' } })) && /filamenti/.test(C.loadText({ lunotto: { unit: 'A', d: -12, r: 'si' } })) && /nemmeno la ventola/.test(C.loadText({ lunotto: { unit: 'V', d: 0, r: 'no' }, ventola: { unit: 'V', d: 0, r: 'no' } })));
    const car = new C.FakeCar(200); let now = 0, ph = 0; car.send = async function (c) { assert(C.allowed(c), c); now += 200; return (c === 'ATDPN' ? 'A7\r' : c === '221005' ? '010\r0:621005003F3A\r1:0000D02C00AD2C\r2:4F' + (ph % 2 ? '7D0C' : '8488') + '\r' : this.reply(c)) + '\r>'; };
    const s = new C.Session(car, { info() { }, codes() { }, value() { } }); await s.init(); const r = await s.load(i => ph = i, 25, () => now); assert(r.unit === 'A' && r.r === 'si' && Math.abs(r.d + 15.3) < .1, JSON.stringify(r)); // 9,28 A è la lettura registrata nel catalogo OBDb
  }
  // risposte registrate su una Giulia del 2019 (catalogo OBDb/Alfa-Romeo-Giulia, CC BY-SA 4.0), con i valori attesi dal catalogo
  for (const [d, h, x] of [['194E', '02EE', 75], ['3813', 'CCCC', 80], ['19BD', '3F', 63], ['195A', '821C', 540], ['1959', '839E', 926], ['3810', '0960', 24000], ['193C', '0356', 284.67], ['193D', '03E8', 333.33], ['194D', '02', 2], ['192D', '00', 0]]) assert(Math.abs(C.ALFA[d][3]([...Buffer.from(h, 'hex')]) - x) < .01, d);
const REAL = [['0FA', '802000013008006C', 'brk', 0], ['0FA', '8C200001700800B7', 'brk', 1], ['192', '4100000B9F', 'man', 0], ['192', '6500000FEF', 'man', 0], ['192', '9500000A48', 'man', 0], ['192', 'C100000178', 'man', 1], ['192', 'A1000001A6', 'man', null], ['2EF', 'FF07000000000000', 'gearR', -2], ['2EF', '7F07000000000000', 'gearR', -1], ['2EF', '0F07000000000000', 'gearR', 0], ['2EF', '2F07000000000000', 'gearR', 2], ['2EF', '8F00000000000000', 'gearR', 7], ['2EF', '9F00000000000000', 'gearR', 8]];
  { // freno, marcia, leva: messaggi veri dalle registrazioni di serverkuznetsov-afk/alfa-giulia-can-ids
    const H = (id, x) => C.heard(id, x + '\r>').v; for (const [id, x, k, v] of REAL) { const o = H(id, id + x); assert(v === null ? o === null : o && o[k] === v, id + ' ' + x + ' ' + JSON.stringify(o)); }
    for (const id of ['0FA', '192']) { const x = REAL.find(r => r[0] === id)[1]; assert.strictEqual(H(id, id + (x[0] === '4' ? 'C' : '4') + x.slice(1)), null, 'CRC ' + id); }
    for (const c of ['ATCRA0FA', 'ATCRA192', 'ATCRA2EF']) assert(C.allowed(c)); for (const c of ['ATCRA416', 'ATCRA1EF']) assert(!C.allowed(c));
    for (const [id, x, k, v] of [['0FB', '000539BC01000632', 'nm', 423], ['2EF', '5F07003E00000000', 'bst', 1.86], ['107', '4650000000000A91', 'pbr', 70], ['0FE', '8F58007F80320F08', 'gx', .4997], ['0DE', '2BF687DE04F9', 'steer', 405.4], ['1F7', '00DA60E82B220FA7', 'turb', 5521], ['256', '2802017FC4410000', 'epb', 1]]) { const o = H(id, id + x); assert(o && Math.abs(o[k] - v) < .001, id + ' ' + JSON.stringify(o)); }
    for (const x of ['0FB000539BC01000633', '0FE8F58007F80320F09', '0DE2BF687DE04F8']) assert.strictEqual(H(x.slice(0, 3), x), null, x);
    { const car = new C.FakeCar(200), got = {}; car.send = async function (c) { assert(C.allowed(c), c); this.log.push(c); return (c === 'ATDPN' ? 'A7\r' : c === '2231D2' ? '6231D2FFFF\r' : this.reply(c)) + '\r>'; }; // gomme: un sensore senza dato, poi si torna al motore
      const s = new C.Session(car, { info() { }, codes() { }, value: (k, v) => got[k] = v }); await s.init(); await s.module('C7'); assert(got.tFL === 2.4 && got.hRR === 24 && !('tRL' in got) && car.log[car.log.length - 1] === 'ATCRA18DAF110' && /gomme 31D2: 6231D2FFFF/.test(s.io.told.join()), JSON.stringify(got));
      const f = new C.FakeCar(200); f.send = async function (c) { return (/^22/.test(c) ? 'NO DATA\r' : c === 'ATDPN' ? 'A7\r' : this.reply(c)) + '\r>'; }; const z = new C.Session(f, { info() { }, codes() { }, value() { } }); await z.init(); for (let i = 0; i < 3; i++) await z.module('C7'); assert(!z.hears('gomme') && z.hears('tagliando')); }
    { const T = (...b) => { const M = new C.Monitor(); ['tFL', 'tFR', 'tRL', 'tRR'].forEach((k, i) => M.feed(k, b[i], 1 + i / 10)); return M.ev.filter(e => e.type === 'tyre').map(e => e.text).join(); }; assert.strictEqual(T(2.4, 2.4, 2.6, 2.5), ''); assert.strictEqual(T(2.4, 1.9, 2.6, 2.6), "Gomma davanti a destra più bassa dell'altra di 0,5 bar"); }
    { const rw = Array.from({ length: 500 }, (_, i) => [i, 'steer', i === 123 ? -400 : i === 321 ? 300 : i % 7]).concat([[5, 'tFL', 2.4], [9, 'tFL', 2.4], [12, 'tFL', 2.3], [20, 'epb', 1]]), M = new C.Monitor(); rw.forEach(([t, k, v]) => M.feed(k, v, t)); const q = C.report({ sum: { ...M.summary(), t0: 0, t1: 500 }, id: 1 }, rw, []).split('# Tutti gli altri valori nel tempo')[1];
      assert(/123:-400/.test(q) && /321:300/.test(q) && /Gomma ant. sinistra bar: 5:2.4 12:2.3\n/.test(q) && /Freno a mano: 20:tirato/.test(q) && /Angolo sterzo °: (\S+ ?){38,40}\n/.test(q), q.slice(0, 900)); }
    { // frenata d'emergenza, chi frena, urti
      const sim = (o) => { const M = new C.Monitor(), said = []; M.onEvent = e => e.say && said.push(e.say); let v = 90, t = 0, gone = false; M.feed('rpm', 1500, 0);
        for (; t < 40; t = Math.round((t + .3) * 10) / 10) { if (t > 10 && t <= 10 + (o.dur || 0)) v = Math.max(0, v - (o.g || 0) * .3 * 35.3); if (o.jump && Math.abs(t - 10.2) < .01) v = Math.max(0, v - o.jump); if (o.v !== undefined) v = o.v; if (o.dead && t > 10.2) gone = true;
          if (!gone) M.feed('spd', Math.round(v), t); M.feed('gTot', .1, t); if (o.hit && Math.abs(t - 10.2) < .01) M.feed('hit', o.hit, t + .01);
          if (o.pbr && M.hard(t)) { M.feed('brk', o.brk || 0, t); M.feed('pbr', o.pbr, t); } }
        M.end(); return { ev: M.ev.filter(e => /^(brake|crash|hit)$/.test(e.type)).map(e => e.type + e.sev + ' ' + e.text), said, M }; };
      const is = (o, ...re) => { const r = sim(o); assert(r.ev.length === re.length && re.every((x, i) => x.test(r.ev[i])), JSON.stringify([o, r.ev])); return r; };
      const auto = is({ g: .8, dur: 2, pbr: 50 }, /^brake1 Frenata d'emergenza.*Probabile frenata automatica.*senza pedale premuto \(ACC non risultava in uso\)/); assert(auto.said.join() === "L'auto ha frenato da sola. L'ho registrato." && auto.M.brakes[0].solo);
      is({ g: .8, dur: 2, pbr: 50, brk: 1 }, /^brake1 Frenata d'emergenza.*Pedale del freno premuto$/); is({ g: .5, dur: 2 }, /^brake0 Frenata forte: [^.]*$/); is({});
      is({ g: 1, dur: 2.4, hit: 5 }, /^hit0 .*durante una frenata/, /^brake1/); // telefono che vola in una frenata al limite: non è un urto
      is({ jump: 45, hit: 6 }, /^crash2 Possibile urto: colpo di 6,0 g e velocità da 90 a 45/, /^brake/); is({ jump: 60 }, /^crash2 .*più di quanto possano fare i freni$/, /^brake/); is({ jump: 17, hit: 4 }, /^crash2 .*colpo di 4,0 g e velocità da 90 a 73/, /^brake/); is({ hit: 6, dead: true }, /^crash2 .*non ha più risposto/);
      is({ hit: 5 }, /^hit0 .*buca/); is({ hit: 3 }); is({ hit: 3.5, v: 0 }, /^hit0 .*da fermo/); is({ hit: 2.6, v: 0 });
      const car = new C.FakeCar(200), cra = []; car.send = async function (c) { assert(C.allowed(c), c); if (c.startsWith('ATCRA')) cra.push(c.slice(5)); this.t += .06; return (c === 'ATDPN' ? 'A7\r' : this.reply(c)) + '\r>'; }; let T = 0;
      const z = new C.Session(car, { info() { }, codes() { }, value() { }, busy: () => true, hard: () => T > 5 && T < 7, cycle: () => { T += .3; if (T > 20) z.stop = true; } }); await z.init(); cra.length = 0; await z.loop(() => T * 1000); assert(['0FA', '107', '101'].every(x => cra.includes(x)) && cra.filter(x => x === '107').length <= 3, cra.join()); // ascolta anche se le altre letture aspettano
    }
    { // dati completi: si ricostruisce ogni cambiamento
      const rw = [[100, 'volt', 14.1], [100.5, 'volt', 14.1], [101.2, 'volt', 13.9], [103, 'pos', 45.00001, 7.5], [104, 'epb', 1], [105, 'volt', 13.9], [106.4, 'pos', 45.1, 7.6]], q = C.full(rw, 100);
      assert(q.includes('Tensione centralina (V): 0:14.1 12:13.9 fine 50') && q.includes('Freno a mano [1 = tirato]: 40:1 fine 40') && q.endsWith('(latitudine/longitudine): 30:45.00001/7.5 34:45.1/7.6'), q); }
    const go = (...x) => { const M = new C.Monitor(), ev = []; x.forEach(([k, v], i) => M.feed(k, v, i / 2)); M.ev.forEach(e => ev.push(e.type + ':' + e.text)); return ev; };
    assert.deepStrictEqual(go(['man', 0], ['man', 1], ['man', 1], ['man', 0]), ['man:Cambio in manuale', 'man:Cambio in automatico']);
    const r = n => ['rpm', n]; assert.deepStrictEqual(go(['oil', 19], ['cool', 22], r(900), r(3200), r(3500), r(3851), r(3900)), ['cold:Giri alti a motore freddo: 3851, olio a 19 °C']); assert(!go(['oil', 80], ['cool', 20], r(3500), r(3500), r(3500), r(3500)).length);
  }
  { // disegno e colonne di pedali e cambio
    const M = new C.Monitor(); M.feed('spd', 5, 1); const rows = [[1, 'ped', 20], [1, 'pos', 45, 7], [2, 'ped', 50], [2, 'gear', 3], [3, 'pos', 45.001, 7], [4, 'ped', 20], [4.5, 'gLon', -.3], [5, 'pos', 45.002, 7.001], [6, 'brk', 0], [6, 'gearR', -1], [6, 'man', 1], [7, 'ped', 20], [7, 'pos', 45.002, 7.002], [8, 'brk', 1], [8, 'brk', 0], [30, 'pos', 45.003, 7.002]];
    const x = C.report({ src: 'auto', sum: M.summary() }, rows, []).split('# Percorso GPS\n')[1].split('\n\n')[0].split('\n').slice(3).map(l => l.split(',').slice(7).join());
    assert.deepStrictEqual(x, ['20,,,', '50,,3~,', '20,probabile,,', '20,no,R,manuale', ',sì,,manuale']);
    const s = C.sketch(rows, 1); assert(/Partenza/.test(s) && /Arrivo/.test(s) && (s.match(/<polyline/g) || []).length === 4 && !/NaN|undefined/.test(s), s); assert.strictEqual(C.sketch(rows.slice(0, 2), 1), '');
    const same = C.sketch([[1, 'pos', 45, 7], [31, 'pos', 45, 7]], 1); assert(same && !/NaN|Infinity/.test(same));
  }
  { // percorso nel rapporto: quota e velocità di quel momento, partenza e arrivo sempre presenti, lunghezza limitata
    const M = new C.Monitor(); M.feed('spd', 5, 1); const tr = { src: 'auto', sum: M.summary() }, way = r => C.report(tr, r, []).split('# Percorso GPS\n')[1].split('\n\n')[0].split('\n').slice(3);
    assert.deepStrictEqual(way([[1, 'alt', 18.4], [1, 'spd', 5], [1, 'pos', 1.5, 2.25], [5, 'gLat', .1], [6, 'gLat', -.314], [7, 'gLat', .2], [9, 'alt', 23], [9, 'pos', 1.50012, 2.25]]), ['0,1.50000,2.25000,18,5,,,,,,', '8,1.50012,2.25000,23,5,,-0.31,,,,']);
    assert.strictEqual(way([[3, 'pos', 1, 2]]).length, 1); assert(C.report(tr, [[1, 'spd', 5]], []).includes('Nessuna posizione registrata'));
    const big = way(Array.from({ length: 5000 }, (_, i) => [1 + i, 'pos', 1 + i / 1e4, 2])); assert(big.length === 600 && big[0].startsWith('0,') && big[599].startsWith('4999,'));
  }
  // ogni allarme: scatta una volta sola oltre soglia, e mai appena sotto
  const al1 = (k, v, pre = {}) => { const M = new C.Monitor(); for (let t = 0; t < 90; t++) { M.feed('rpm', 900, t); for (const q in pre) M.feed(q, pre[q], t); M.feed(k, v, t); } return M.ev.map(e => e.type).join(); };
  for (const [k, si, no, tipo, pre] of [['cool', 108, 107, 'cool'], ['oil', 130, 129, 'oil'], ['volt', 12.1, 12.2, 'volt'], ['volt', 15.7, 15.6, 'volt'], ['dpfIn', 501, 500, 'regen'], ['load', 95, 94, 'full', { spd: 101 }], ['load', 100, 100, 'full', { spd: 100 }]]) {
    if (!(pre && pre.spd === 100)) assert.strictEqual(al1(k, si, pre), tipo, k + si); assert.strictEqual(al1(k, no, pre), '', k + no);
  }
  // letture Alfa: risposta grezza -> valore atteso calcolato a mano; e tutte devono essere chieste durante la lettura
  const AR = { '18E4': ['1800', 93.75], '3807': ['000B54', 290], '380B': ['8000', 50], '18A4': ['01F4', 500], '18DE': ['3A98', 260], '18E2': ['8014', 20], '1935': ['0DAC', 30], '1900': ['0FA0', 40], '195A': ['88B8', 2232], '3813': ['4000', 25], '19BD': ['50', 80],
    '1959': ['8898', 2200], '189F': ['8000', 50], '18A0': ['4000', 25], '1946': ['7D00', 1600], '1947': ['7CEC', 1599], '193D': ['0BB8', 1000], '193C': ['0B9A', 990], '192D': ['07', 7], '3800': ['FFCE', -.5], '3801': ['0032', .5], '3802': ['0000', 0], '3803': ['FF38', -2], '194E': ['0258', 60], '194D': ['02', 2], '3809': ['00FA', 250], '380A': ['0258', 10], '18A5': ['03', 3], '18FF': ['00', 0], '3810': ['03E8', 10000], '1003': ['0FA0', 40], '1955': ['6D60', 14], '3836': ['6590', 480], '193F': ['0BB8', 20], '192F': ['04B0', 12], '195B': ['61A8', 2.5], '189A': ['80', 25], '189B': ['BFFF', 50], '189C': ['7FFF', 0], '2002': ['0F4240', 100000] };
  assert.deepStrictEqual(Object.keys(AR).sort(), Object.keys(C.ALFA).sort());
  for (const d in AR) { let g; const s = new C.Session({ send: async () => '62' + d + AR[d][0] + '\r>' }, { value: (k, v) => g = v }); s.alfa = [d]; await s.alfaRead(d); assert(Math.abs(g - AR[d][1]) < .05, d + ' ' + g); }
  const asked = {}, sl = new C.Session({ send: async c => { asked[c.slice(2)] = (asked[c.slice(2)] || 0) + 1; return c.startsWith('22') ? '62' + c.slice(2) + AR[c.slice(2)][0] + '\r>' : '410C0C80\r>'; } }, { value() { }, cycle(n) { if (n >= 280) sl.stop = true; }, codes() { } });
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
  console.log('TUTTO OK');
})().catch(e => { console.error(e); process.exit(1); });
