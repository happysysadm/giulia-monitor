// Protocollo ELM327, decodifica, regole di allarme e rapporto. Nessun accesso a DOM o Bluetooth: si prova con node.
(function (G) {
'use strict';
const w = (b, i) => b[i] * 256 + b[i + 1];
const pc = b => b[0] * 100 / 255, t40 = b => b[0] - 40, bit = (n, f) => b => (b[0] >> n) & 1 ? f(b) : null;
// PID standard: [byte di risposta, [[chiave, nome, unità, decodifica], ...]]
const PIDS = {
  '04': [1, [['load', 'Carico motore', '%', pc]]],
  '05': [1, [['cool', 'Liquido raffreddamento', '°C', t40]]],
  '0B': [1, [['map', 'Pressione collettore', 'kPa', b => b[0]]]],
  '0C': [2, [['rpm', 'Giri motore', 'rpm', b => w(b, 0) / 4]]],
  '0D': [1, [['spd', 'Velocità', 'km/h', b => b[0]]]],
  '0F': [1, [['iat', 'Aria aspirata', '°C', t40]]],
  '10': [2, [['maf', "Massa d'aria", 'g/s', b => w(b, 0) / 100]]],
  '11': [1, [['thr', 'Farfalla', '%', pc]]],
  '1F': [2, [['run', 'Tempo da avviamento', 's', b => w(b, 0)]]],
  '21': [2, [['kmMil', 'Km con spia accesa', 'km', b => w(b, 0)]]],
  '23': [2, [['rail', 'Pressione rail', 'bar', b => w(b, 0) / 10]]],
  '2C': [1, [['egr', 'EGR comandata', '%', pc]]],
  '2D': [1, [['egrErr', 'Errore EGR', '%', b => b[0] * 100 / 128 - 100]]],
  '2F': [1, [['fuel', 'Carburante', '%', pc]]],
  '30': [1, [['warm', 'Riscaldamenti da cancellazione', '', b => b[0]]]],
  '31': [2, [['kmClr', 'Km da cancellazione codici', 'km', b => w(b, 0)]]],
  '33': [1, [['baro', 'Pressione atmosferica', 'kPa', b => b[0]]]],
  '34': [4, [['lam', 'Lambda', '', b => w(b, 0) / 32768]]],
  '42': [2, [['volt', 'Tensione centralina', 'V', b => w(b, 0) / 1000]]],
  '46': [1, [['amb', 'Aria esterna', '°C', t40]]],
  '49': [1, [['ped', 'Pedale D', '%', pc]]],
  '4A': [1, [['pedE', 'Pedale E', '%', pc]]],
  '4C': [1, [['thrCmd', 'Farfalla comandata', '%', pc]]],
  '5C': [1, [['oil', 'Temperatura olio', '°C', t40]]],
  '75': [7, [['turIn', 'Ingresso turbina', '°C', bit(2, b => w(b, 3) / 10 - 40)], ['turOut', 'Uscita turbina', '°C', bit(3, b => w(b, 5) / 10 - 40)]]],
  '77': [5, [['cac', 'Aria dopo intercooler', '°C', bit(0, b => b[1] - 40)]]],
  '7C': [9, [['dpfIn', 'FAP ingresso', '°C', bit(0, b => w(b, 1) / 10 - 40)], ['dpfOut', 'FAP uscita', '°C', bit(1, b => w(b, 3) / 10 - 40)]]],
};
// Letture del costruttore (servizio 22) per il 2.2 diesel: giuliaforums 54260, dixtone/GiuliaAndStelvioDPFMonitor, Caruspex, danardi78/Alfaromeo-Giulia-Stelvio-PIDs (2.2 diesel MY2016). NON ancora verificate su quest'auto.
const s16 = b => (w(b, 0) << 16) >> 16;
const ALFA = {
  '18E4': ['aDpf', 'FAP intasamento', '%', b => w(b, 0) * 0.015259022, 0, 400],
  '3807': ['aKm', 'Km da ultima rigenerazione', 'km', b => (b[0] * 65536 + w(b, 1)) / 10, 0, 5000],
  '380B': ['aProg', 'Avanzamento rigenerazione', '%', b => w(b, 0) * 0.001525902, 0, 100],
  '18A4': ['aCnt', 'Rigenerazioni totali', '', b => w(b, 0), 0, 5000],
  '18DE': ['aDpfT', 'FAP temperatura gas', '°C', b => w(b, 0) * 0.02 - 40, -40, 1000],
  '18E2': ['aDp', 'FAP pressione differenziale', 'mbar', b => w(b, 0) - 32768, -100, 1000],
  '1935': ['aIat', 'Aria sovralimentata', '°C', b => w(b, 0) * 0.02 - 40, -40, 200],
  '1900': ['aFuelT', 'Temperatura gasolio', '°C', b => w(b, 0) * 0.02 - 40, -40, 150],
  '195A': ['aBoost', 'Pressione turbo assoluta', 'mbar', b => w(b, 0) - 32768, 500, 4500],
  '3813': ['aOil', 'Degrado olio', '%', b => w(b, 0) * 0.001525902, 0, 100],
  '19BD': ['aBat', 'Carica batteria', '%', b => b[0], 1, 100],
  '1959': ['aBoostR', 'Pressione turbo richiesta', 'mbar', b => w(b, 0) - 32768, 500, 4500],
  '189F': ['aTurR', 'Posizione turbo richiesta', '%', b => w(b, 0) / 655.35, 0, 100],
  '18A0': ['aTur', 'Posizione turbo misurata', '%', b => w(b, 0) / 655.35, 0, 100],
  '1946': ['aRailR', 'Pressione rail richiesta', 'bar', b => w(b, 0) / 20, 0, 2500],
  '1947': ['aRail', 'Pressione rail misurata', 'bar', b => w(b, 0) / 20, 0, 2500],
  '193D': ['aAirR', 'Aria richiesta', 'mg/colpo', b => w(b, 0) / 3, 0, 3000],
  '193C': ['aAir', 'Aria misurata', 'mg/colpo', b => w(b, 0) / 3, 0, 3000],
  '192D': ['aGear', 'Marcia (0 = N, 16 = R)', '', b => b[0], 0, 16],
  '3800': ['aInj1', 'Correzione iniettore 1', 'mm³/colpo', b => s16(b) / 100, -20, 20],
  '3801': ['aInj2', 'Correzione iniettore 2', 'mm³/colpo', b => s16(b) / 100, -20, 20],
  '3802': ['aInj3', 'Correzione iniettore 3', 'mm³/colpo', b => s16(b) / 100, -20, 20],
  '3803': ['aInj4', 'Correzione iniettore 4', 'mm³/colpo', b => s16(b) / 100, -20, 20],
  '194E': ['aOilL', 'Livello olio', 'mm', b => w(b, 0) / 10, 1, 200],
  '194D': ['aOilP', 'Stato pressione olio (codice grezzo)', '', b => b[0], 0, 255],
  '3809': ['aRegKm', 'Km medi tra rigenerazioni', 'km', b => w(b, 0), 0, 5000],
  '380A': ['aRegMin', 'Durata media rigenerazioni', 'min', b => w(b, 0) / 60, 0, 120],
  '18A5': ['aRegInt', 'Rigenerazioni interrotte', '', b => b[0], 0, 255],
  '18FF': ['aH2o', 'Acqua nel filtro gasolio (codice grezzo)', '', b => b[0], 0, 255],
  '3810': ['aOilKm', 'Km al cambio olio', 'km', b => w(b, 0) * 10, 0, 60000],
  '1003': ['aCool', 'Acqua (valore Alfa)', '°C', b => w(b, 0) * .02 - 40, -40, 150],
  '1955': ['aVolt', 'Tensione batteria (valore Alfa)', 'V', b => w(b, 0) / 2000, 6, 18],
  '3836': ['aExh', 'Gas di scarico in turbina (valore Alfa)', '°C', b => w(b, 0) * .02 - 40, -40, 1000],
  '193F': ['aMafT', 'Temperatura al debimetro', '°C', b => w(b, 0) * .02 - 40, -40, 150],
  '192F': ['aAcP', 'Pressione gas del clima', 'bar', b => w(b, 0) / 100, 0, 50],
  '195B': ['aBoostV', 'Tensione sensore turbo', 'V', b => w(b, 0) / 10000, 0, 6],
  '189A': ['aEgrS', 'Stato EGR', '%', b => b[0] * .1953125, 0, 100],
  '189B': ['aEgrR', 'EGR richiesta', '%', b => (w(b, 0) - 32767) * .00305185, -100, 100.1],
  '189C': ['aEgr', 'EGR misurata', '%', b => (w(b, 0) - 32767) * .00305185, -100, 100.1],
  '2002': ['aOdo', 'Contachilometri', 'km', b => (b[0] * 65536 + w(b, 1)) / 10, 0, 999999],
};
// Valori di altre centraline (servizio 22, sola lettura): gomme e tagliando da dixtone/GiuliaAndStelvioDPFMonitor e Caruspex, 1009 da serverkuznetsov-afk, 1004 da BACCAble. every = secondi tra due letture.
const TYRE = [['FL', 'ant. sinistra'], ['FR', 'ant. destra'], ['RL', 'post. sinistra'], ['RR', 'post. destra']];
const MODS = {
  C7: { name: 'gomme', every: 300, l: Object.fromEntries([...TYRE.map(([k, n], i) => ['31D' + i, ['t' + k, 'Gomma ' + n, 'bar', b => w(b, 0) / 1000, .5, 6]]), ...TYRE.map(([k, n], i) => ['40B' + (i + 1), ['h' + k, 'Temperatura gomma ' + n, '°C', b => b[4] - 50, -40, 120]])]) },
  60: { name: 'tagliando', every: 3600, l: { '0101': ['srvKm', 'Km al tagliando (quadro)', 'km', b => (b[0] * 65536 + w(b, 1)) / 10, 0, 999999], '2807': ['srvD', 'Giorni al tagliando (quadro)', 'giorni', b => w(b, 0), 0, 2000] } },
  18: { name: 'cambio', every: 120, l: { '1009': ['zf2', 'Temperatura cambio (secondo codice)', '°C', b => w(b, 0), -40, 200] } },
  40: { name: 'carrozzeria', every: 120, l: { '1004': ['bV', 'Tensione batteria (carrozzeria)', 'V', b => b[0] / 10, 6, 18] } },
};
const META = {};
for (const u in MODS) for (const d in MODS[u].l) META[MODS[u].l[d][0]] = [MODS[u].l[d][1], MODS[u].l[d][2], 2];
for (const p in PIDS) for (const [k, n, u] of PIDS[p][1]) META[k] = [n, u];
for (const d in ALFA) META[ALFA[d][0]] = [ALFA[d][1], ALFA[d][2], 1];
META.boost = ['Turbo', 'bar']; META.hp = ['Potenza stimata', 'CV'];
META.alt = ['Quota (GPS)', 'm s.l.m.']; META.gLon = ['g accelerazione/frenata', 'g']; META.gTot = ['g totale (telefono)', 'g']; META.gLat = ['g in curva (GPS, + a destra)', 'g']; META.hit = ['Colpo sentito dal telefono', 'g']; META.slope = ['Pendenza (GPS)', '%']; META.gear = ['Marcia stimata', '']; META.dna = ['Modalità DNA', ''];
// Dai messaggi che l'auto trasmette da sola e dal cambio: il 2 vuol dire "posizione letta in BACCAble, da verificare su quest'auto"
for (const [k, n, u] of [['oilP', 'Pressione olio', 'bar'], ['oilN', 'Livello olio (codice grezzo)', ''], ['oilMin', 'Olio al minimo', ''], ['oilLow', 'Spia pressione olio', ''], ['regM', 'Tipo di rigenerazione', ''], ['fapD', 'Spia FAP sporco', ''], ['soc', 'Carica batteria', '%'], ['amp', 'Corrente batteria', 'A'], ['acc', 'ACC', ''], ['wdw', 'Lunotto termico', ''], ['ac', 'Compressore clima', ''], ['doors', 'Porte e cofano', ''], ['zfT', 'Temperatura cambio', '°C'], ['brk', 'Pedale freno', ''], ['gearR', 'Marcia letta', ''], ['man', 'Cambio', ''], ['nm', 'Coppia motore', 'Nm'], ['bst', 'Turbo letto', 'bar'], ['pbr', 'Pressione freno (codice grezzo)', ''], ['accB', "Frenata chiesta dall'auto (bit da verificare)", ''], ['gx', 'g avanti/indietro (auto)', 'g'], ['gy', 'g laterale (auto)', 'g'], ['steer', 'Angolo sterzo', '°'], ['turb', 'Giri in ingresso al cambio', 'rpm'], ['epb', 'Freno a mano', '']]) META[k] = [n, u, 2];
const ACC = ['spento', 'pronto', 'in uso', 'in uso, frena', 'in uso, acceleri tu', 'annullato', 'in uso', 'in uso, acceleri tu'], DOORS = ['portiera guida', 'portiera passeggero', 'portiera dietro a sinistra', 'portiera dietro a destra', 'baule', 'cofano'], REG = ['nessuna', 'FAP, bassa', 'FAP, alta', 'NSC, ossidi di azoto', 'NSC, zolfo', 'SCR, riscaldamento', 'nessuna', 'non nota'];
const WORD = { acc: v => ACC[v], regM: v => REG[v], doors: v => DOORS.filter((_, i) => v >> i & 1).join(', ') || 'chiuse', brk: v => v ? 'premuto' : 'rilasciato', man: v => v ? 'manuale' : 'automatico', epb: v => v ? 'tirato' : 'rilasciato', gearR: v => v === -2 ? 'P' : v === -1 ? 'R' : v === 0 ? 'N' : String(v) }; for (const k of ['wdw', 'ac', 'fapD', 'oilLow', 'oilMin', 'accB']) WORD[k] = v => v ? 'sì' : 'no';
const DNA = ['n (Natural)', 'd (Dynamic)', 'a (Advanced Efficiency)', 'Race'];
const PHONE = ['hit', 'alt', 'gTot', 'gLat', 'slope'], DERIVED = ['boost', 'hp', 'gLon', 'slope', 'gear']; // non sono letture dell'auto
// Giri/min per ogni km/h dalla 1ª all'8ª: rapporti ZF 8HP, scala misurata su 10.000 letture di quest'auto (8ª 13,80, 7ª 17,72, 6ª 21,55)
const RATIO = [5, 3.2, 2.143, 1.72, 1.314, 1, .822, .64].map(x => x * 21.56);

// Letture Alfa che cambiano in fretta: tre turni su quattro, l'avanzamento della rigenerazione più spesso; le altre si dividono il quarto.
const QUICK = ['380B', '1959', '195A', '189F', '18A0', '380B', '1946', '1947', '193D', '193C', '380B', '192D'];
const FAST = ['0C', '0D', '10', '0B', '49', '04'];
const SLOW = ['1F', '21', '2F', '30', '31', '33', '46'];
const MED = Object.keys(PIDS).filter(p => !FAST.includes(p) && !SLOW.includes(p));
const ALARM = ['05', '5C', '42', '7C']; // liquido, olio, tensione, FAP

// Lista chiusa: tutto ciò che non legge viene rifiutato prima di arrivare all'auto.
const READ_ONLY = /^(ATZ|ATE0|ATL0|ATS0|ATH0|ATAT[01]|ATAR|ATSP[067]|ATDPN|ATCP18|ATSHDA10F1|ATSH18DA10F1|ATSHDB33F1|ATCRA18DAF110|ATST(?:32|FF)|ATSH7E0|ATSH7DF|ATCRA7E8|ATD|ATRV|01(?:[0-9A-F]{2}){1,6}[1-9A-F]?|02[0-9A-F]{2}00|03|07|0A|ATTP6|ATCSM1|ATCAF[01]|ATH1|ATCRA(?:0FA|0FB|101|0FE|0DE|107|1F7|256|192|2EF|384|4B2|5AE|73C|41A|4B1)|ATMA|ATSH18DA(?:01|18|1F|2A|40|60|C7)F1|ATCRA18DAF1(?:01|18|1F|2A|40|60|C7)|19020D|22(?:0518|0540|04FE|1004|1005|1009|0101|2807|31D[0-3]|40B[1-4]))$/;
const allowed = c => READ_ONLY.test(c) || (/^22[0-9A-F]{4}1?$/.test(c) && c.slice(2, 6) in ALFA); // la cifra in coda è il numero di risposte da attendere

// Altre centraline raggiungibili dai piedini 6 e 14: indirizzi letti nel codice di BACCAble e serverkuznetsov-afk/alfa-giulia-can-ids. ABS, airbag, clima e parcheggio sono su altri piedini.
const UNITS = { 40: 'Carrozzeria', 18: 'Cambio', 60: 'Quadro strumenti', '2A': 'Radar', '1F': 'Leva del cambio' };
const NAMES = { B1048: 'relè del lunotto termico', U1710: 'clima che non risponde', U1724: 'sensori di parcheggio che non rispondono', U1726: 'airbag che non risponde', U1706: 'freni che non rispondono', U1757: 'radar che non risponde' }; // dalla Fiat 500X: da confermare sulla Giulia
const KIND = { 11: 'corto a massa', 12: 'corto al positivo', 13: 'circuito aperto', 14: 'corto a massa o circuito aperto', 15: 'corto al positivo o circuito aperto', 64: 'segnale non plausibile', 86: 'segnale non valido', 87: 'messaggio mancante' };
const unitText = x => x.ok ? x.l.map(([c, s]) => { const n = NAMES[c.slice(0, 5)], k = KIND[c.slice(6)]; return `${c}${n ? `, ${n} (nome dalla Fiat 500X, da confermare)` : ''}${k ? ', ' + k : ''}: ${s & 1 ? 'presente ora' : s & 8 ? 'confermato, non presente ora' : 'in attesa'}`; }) : [`non risponde${x.raw ? ` (${x.raw})` : ''}`];
// Codici in parole, per la voce e per la pagina Errori. Vale la prima riga che combacia; per i codici non in elenco si dice solo la zona.
const HUMAN = [[/^P061A/, 'Il controllo interno della coppia motore ha trovato un valore anomalo.'], [/^P030[1-8]/, x => `Il cilindro ${x[4]} non brucia bene il gasolio: mancate accensioni.`], [/^P0300/, 'Il motore perde colpi: mancate accensioni in più cilindri.'], [/^P02(0[1-4]|6[1-9]|7[0-2])|^P0200/, x => /^P020[1-4]/.test(x) ? `Problema all'iniettore ${x[4]}.` : 'Problema a un iniettore.'],
  [/^P052[0-4]/, "Problema alla pressione dell'olio. Fermati appena puoi e controlla il livello."], [/^P019[5-9]/, "Problema al sensore di temperatura dell'olio."], [/^P0217/, 'Motore surriscaldato. Fermati appena puoi.'], [/^P008[78]|^P019[0-4]|^P109[0-9]/, 'Pressione del gasolio non regolare.'], [/^P010[0-4]/, "Problema al misuratore dell'aria aspirata."],
  [/^P0234/, 'Il turbo spinge troppo.'], [/^P0299/, 'Il turbo spinge troppo poco.'], [/^P004[5-9]|^P256[2-5]|^P2263|^P023[5-8]/, 'Problema al turbo o al suo comando.'], [/^P011[5-9]|^P012[58]/, 'Problema alla temperatura del liquido o al termostato.'], [/^P033[5-9]/, 'Problema al sensore dei giri motore.'], [/^P034[0-9]/, "Problema al sensore dell'albero a camme."],
  [/^P038[0-4]|^P067[0-9]/, 'Problema alle candelette: la partenza a freddo può essere difficile.'], [/^P040[0-9]/, 'Problema alla valvola EGR, che ricircola i gas di scarico.'], [/^P2002|^P244[AB]|^P245[2-9]|^P246[3]/, 'Problema al filtro antiparticolato: può essere intasato.'], [/^P054[4-6]|^P203[1-3]|^P208[0-4]/, 'Problema a un sensore di temperatura dello scarico.'], [/^P042[01]/, 'Il catalizzatore lavora male.'],
  [/^P056[0-3]/, 'Problema alla tensione della batteria o alla ricarica.'], [/^P212[0-9]|^P213[0-9]|^P2140/, "Problema al pedale dell'acceleratore."], [/^P060/, 'Problema interno alla centralina motore.'], [/^P07|^P08/, 'Problema al cambio automatico.'],
  [/^B1048/, 'Probabile guasto elettrico al lunotto termico.'], [/^U1710/, 'Il climatizzatore non comunica con il resto dell\'auto.'], [/^U1724/, 'I sensori di parcheggio non comunicano.'], [/^U1726/, "L'airbag non comunica con il resto dell'auto."], [/^U1706/, "I freni non comunicano con il resto dell'auto."], [/^U1757/, 'Il radar non comunica.'],
  [/^U/, 'Due centraline non comunicano bene tra loro.'], [/^B/, "Guasto nell'elettronica della carrozzeria. Il codice è nella pagina Errori."], [/^C/, 'Guasto nella parte freni, sterzo o radar. Il codice è nella pagina Errori.'], [/^P/, 'Guasto al motore o al cambio che non so tradurre. Il codice è nella pagina Errori.']]; // B1048 e U17xx: nomi dalla Fiat 500X
const human = x => { const q = HUMAN.find(y => y[0].test(x)); return !q ? 'Codice sconosciuto.' : typeof q[1] === 'function' ? q[1](x) : q[1]; };
// Una frase a fine viaggio: km, tempo, rigenerazioni, anomalie
function recap(s) {
  const min = Math.round((s.t1 - s.t0) / 60), h = Math.floor(min / 60), n = (x, a, b) => `${x === 1 ? a : x + ' ' + b}`, done = s.regens.filter(g => !g.cut && !g.lost).length, cut = s.regens.length - done, bad = s.ev.filter(e => e.sev === 2).length;
  return `Viaggio finito: ${n(Math.round(s.km), 'un chilometro', 'chilometri')} in ${[h && n(h, "un'ora", 'ore'), (min % 60 || !h) && n(min % 60, 'un minuto', 'minuti')].filter(Boolean).join(' e ')}. ${done ? n(done, 'Una rigenerazione completata', 'rigenerazioni completate') + '. ' : ''}${cut ? n(cut, 'Una rigenerazione non completata', 'rigenerazioni non completate') + '. ' : ''}${bad ? n(bad, 'Un avviso importante', 'avvisi importanti') + ': guarda la pagina Errori.' : 'Nessuna nuova anomalia.'}`;
}
// Meteo della zona: solo ciò che cambia la guida. Ogni avviso si dice una volta per viaggio.
const outside = ({ temp, gust, code }) => [temp <= 3 && ['freddo', `Fuori ci sono ${Math.round(temp)} gradi. Attenzione al ghiaccio, soprattutto su ponti e zone in ombra.`], temp >= 35 && ['caldo', `Fuori ci sono ${Math.round(temp)} gradi. In coda e in salita tieni d'occhio la temperatura del motore.`], gust >= 70 && ['vento', `Raffiche di vento fino a ${Math.round(gust)} chilometri orari. Attenzione sui viadotti e nei sorpassi.`],
  [56, 57, 66, 67].includes(code) && ['gelo', 'Pioggia che gela in zona. Strada molto scivolosa.'], [45, 48].includes(code) && ['nebbia', 'Nebbia in zona.'], [71, 73, 75, 77, 85, 86].includes(code) && ['neve', 'Neve in zona.'], code >= 95 && ['temporale', 'Temporale in zona.']].filter(Boolean);
// Prova elettrica: [spento, acceso, spento, acceso, spento]. Ogni fase accesa si confronta con le due vicine, così una deriva lenta non conta.
function loadTest({ unit, out }) {
  const a = out.map(l => l.length > 2 ? l.reduce((s, x) => s + x, 0) / l.length : NaN), d = [a[1] - (a[0] + a[2]) / 2, a[3] - (a[2] + a[4]) / 2], m = (d[0] + d[1]) / 2, noise = Math.abs(a[0] - 2 * a[2] + a[4]) / 2, min = unit === 'A' ? 3 : .05;
  return { unit, d: m, r: d.every(x => x <= -min) && -m >= 3 * noise ? 'si' : d.every(x => Math.abs(x) < min / 2) && noise < min ? 'no' : 'boh' };
}
function loadText(x) { // x = { lunotto, ventola }: la ventola serve da confronto
  const f = y => `${Math.abs(y.d) < .005 ? '' : y.d > 0 ? '+' : '−'}${Math.abs(y.d).toFixed(y.unit === 'A' ? 1 : 2).replace('.', ',')} ${y.unit}`, few = y => y && !Number.isFinite(y.d), l = x.lunotto, v = few(x.ventola) ? null : x.ventola; if (few(l) || (!l && few(x.ventola))) return `${l ? 'Lunotto' : 'Ventola'}: dati insufficienti, in una o più fasi l'auto ha risposto troppo poco. Ripeti la prova.`; if (!l) return v ? `Ventola: ${v.r === 'si' ? 'si vede' : v.r === 'no' ? 'non si vede' : 'esito incerto'} (${f(v)}). Ora ripeti con il lunotto.` : '';
  if (l.r === 'si') return `Il lunotto assorbe corrente (${f(l)}). Se non si spanna lo stesso, è probabile che siano interrotti alcuni filamenti: con il vetro appannato si vede quali righe restano opache.`;
  if (l.r === 'boh') return `Lunotto: esito incerto (${f(l)}). Riprova a motore caldo, senza toccare altro.`;
  if (!v) return `Accendendo il lunotto non si vede nessun calo (${f(l)}). Da solo non basta: ripeti con la ventola al massimo, per confronto.`;
  return v.r === 'si' ? `Il lunotto non sembra ricevere corrente: la ventola si vede (${f(v)}), il lunotto no (${f(l)}). Possibili cause: fusibile, relè, connettore del vetro.` : `Su quest'auto la prova non vede nemmeno la ventola (${f(v)}): non dice nulla sul lunotto.`;
}

// Testo ELM -> messaggi esadecimali (ricompone le risposte multi-frame "00A / 0:.. / 1:..")
function parse(raw) {
  const out = []; let len = 0, buf = null, nx = 0;
  const flush = () => { if (buf !== null && len && buf.length >= len * 2) out.push(buf.slice(0, len * 2)); buf = null; }; // manca un pezzo: meglio nessun dato
  for (let l of raw.toUpperCase().split(/[\r\n>]+/)) {
    l = l.replace(/[\s\0]/g, '');
    if (!l || /^SEARCHING/.test(l)) continue;
    if (/NODATA|UNABLE|ERROR|STOPPED|FULL|^\?$/.test(l)) return [];
    if (/^[0-9A-F]{3}$/.test(l)) { flush(); len = parseInt(l, 16); buf = ''; nx = 0; continue; }
    const m = /^([0-9A-F]):([0-9A-F]*)$/.exec(l);
    if (m) { if (buf !== null) buf = parseInt(m[1], 16) === nx++ % 16 ? buf + m[2] : null; continue; }
    if (/^([0-9A-F]{2})+$/.test(l)) { flush(); out.push(l); }
  }
  flush();
  return out;
}
const bytes = h => (h.match(/../g) || []).map(x => parseInt(x, 16));
// Modalità DNA dal messaggio 0x384 che l'auto trasmette quattro volte al secondo: byte 1, maschera 7C (codice di BACCAble e ludem-alfa-can). Il settimo byte è il controllo CRC-8 J1850: se non torna, non si usa.
const crc8 = b => { let c = 255; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c & 128 ? c << 1 ^ 0x1D : c << 1) & 255; } return c ^ 255; };
// Messaggi che l'auto trasmette da sola: posizioni lette in BACCAble (gaucho1978). min = byte necessari, ms = attesa massima.
// Se il valore è da allarme (calm falso) servono `need` messaggi concordi: uno solo storto non deve far parlare l'app.
const every = (l, f) => l.every(f) ? 1 : 0;
// Freno, marcia e leva: verificati sulle registrazioni OBD di serverkuznetsov-afk/alfa-giulia-can-ids (Giulia 2017, cambio ZF 8HP); da confermare sul 2.2 diesel. Anche lì a motore spento l'olio segna 1 bar: si toglie.
// Leva (192): 4 a riposo, 6 in avanti, 9 indietro, C in manuale; A e B sono i colpi + e -, che durano un attimo e si saltano.
const seal = b => [...b, crc8(b)].map(hx).join(''), signed = b => crc8(b.slice(0, -1)) === b[b.length - 1];
const torque = b => ((b[2] & 127) << 4 | b[3] >> 4) - 500;
const BUS = {
  '0FA': { min: 8, ms: 400, good: signed, f: l => ({ brk: l[0][0] >> 3 & 1 }) },
  '2EF': { min: 5, ms: 600, good: b => b[0] >> 4 < 11 || b[0] >> 4 === 15, f: l => ({ gearR: [0, 1, 2, 3, 4, 5, 6, -1, 7, 8, 8][l[0][0] >> 4] ?? -2, bst: ((l[0][3] & 127) << 1 | l[0][4] >> 7) * .015 }) },
  '0FB': { min: 8, ms: 400, good: b => signed(b) && torque(b) < 900, f: l => ({ nm: torque(l[0]) }) },
  '101': { min: 8, ms: 400, good: signed, f: l => ({ accB: l[0][0] >> 5 & 1 }) },
  '107': { min: 8, ms: 400, good: signed, f: l => ({ pbr: l[0][0] }) },
  '0FE': { min: 8, ms: 400, good: signed, f: l => ({ gx: ((l[0][0] << 4 | l[0][1] >> 4) - 2048) * .02 / 9.80665, gy: ((l[0][1] & 15) << 8 | l[0][2]) * .02 / 9.80665 - 2048 * .02 / 9.80665 }) }, // scala ricavata dalla velocità nelle registrazioni (r 0,97)
  '0DE': { min: 6, ms: 400, good: signed, f: l => ({ steer: w(l[0], 0) * .1 - 720 }) },
  '1F7': { min: 8, ms: 400, good: signed, f: l => ({ turb: w(l[0], 4) / 2 }) },
  '256': { min: 1, ms: 1200, f: l => ({ epb: l[0][0] >> 3 & 1 }) },
  '192': { min: 5, ms: 900, good: b => signed(b) && [4, 6, 9, 12].includes(b[0] >> 4), f: l => ({ man: l[0][0] >> 4 === 12 ? 1 : 0 }) },
  '4B2': { min: 4, ms: 1700, need: 3, good: b => { const x = ((b[2] & 63) << 2 | b[3] >> 6) - 40; return x > -40 && x <= 180; }, calm: v => v.oilP >= .8 && v.oil < 130 && !v.oilMin, f: l => ({ oil: Math.min(...l.map(b => ((b[2] & 63) << 2 | b[3] >> 6) - 40)), oilP: Math.max(0, Math.max(...l.map(b => (b[0] & 1) << 7 | b[1] >> 1)) - 10) / 10, oilN: l[0][0] >> 3, oilMin: every(l, b => b[0] & 2) }) },
  '5AE': { min: 6, ms: 2400, need: 2, calm: v => !v.regM && !v.fapD && !v.oilLow, f: l => { const m = l.map(b => b[5] >> 2 & 7), o = { fapD: every(l, b => b[4] & 4), oilLow: every(l, b => b[3] & 4) }; if (m.every(x => x === m[0])) o.regM = m[0]; return o; } },
  '73C': { min: 8, ms: 1200, f: l => ({ acc: l[0][7] >> 4 & 7 }) },
  '41A': { min: 6, ms: 1200, good: b => (b[1] & 127) > 0 && (b[1] & 127) <= 100, f: l => ({ soc: l[0][1] & 127, amp: (l[0][4] << 4 | l[0][5] >> 4) / 10 - 250 }) },
  '4B1': { min: 5, ms: 2400, need: 2, calm: v => !v.doors, f: l => ({ wdw: l[0][1] >> 3 & 1, ac: l[0][4] >> 5 & 1, doors: l.reduce((a, b) => a & (b[0] & 1 | (b[1] >> 7 & 1) << 1 | (b[1] >> 6 & 1) << 2 | (b[1] >> 5 & 1) << 3 | (b[1] >> 4 & 1) << 4 | (b[0] >> 4 & 1) << 5), 63) }) },
};
const FLASH = ['0FE', '107', '0DE', '1F7', '256', '101']; // a ogni giro anche uno di questi, brevi
const TURN = ['5AE', '73C', '41A', '5AE', '73C', '4B1']; // a ogni giro DNA, olio e uno di questi
// { ok: si può smettere di ascoltare, v: valori o null, n: messaggi interi sentiti }
function heard(id, raw) {
  const B = BUS[id], l = [...raw.replace(/ /g, '').matchAll(new RegExp('(?:^|[\\r\\n])' + id + '((?:[0-9A-F]{2}){' + B.min + ',8})(?=[\\r\\n])', 'g'))].map(m => bytes(m[1])).filter(b => b.some(x => x !== 255) && (!B.good || B.good(b)));
  if (!l.length) return { ok: false, v: null, n: 0 }; const v = B.f(l), ok = !B.need || l.length >= B.need || B.calm(v); return { ok, v: ok ? v : null, n: l.length };
}
// Lo stesso messaggio porta la temperatura esterna, in gradi Fahrenheit
function ext384(raw) {
  for (const m of raw.replace(/ /g, '').matchAll(/384([0-9A-F]{16})/g)) { const b = bytes(m[1]); if (crc8(b.slice(0, 7)) === b[7]) { const c = ((w(b, 1) >> 1 & 511) - 174) / 1.8; return c > -40 && c < 60 ? Math.round(c * 2) / 2 : null; } }
  return null;
}
function dna384(raw) {
  for (const m of raw.replace(/ /g, '').matchAll(/384([0-9A-F]{16})/g)) { const b = bytes(m[1]), i = [0, 8, 16, 48].indexOf(b[1] & 0x7C); if (crc8(b.slice(0, 7)) === b[7]) return i < 0 ? null : i; }
  return null;
}

// Risposta 41 (anche con più PID insieme) o 42 (freeze frame) -> [[chiave, valore]]; null se non torna.
function decode(msg, asked) {
  const b = bytes(msg), out = [], fz = b[0] === 0x42;
  if (b[0] !== 0x41 && !fz) return null;
  for (let i = 1; i < b.length;) {
    const p = msg.substr(i * 2, 2), d = PIDS[p];
    if (!d || (asked && !asked.includes(p))) return out.length && b.slice(i).every(x => x === 0 || x === 0xAA || x === 0x55) ? out : null;
    i += fz ? 2 : 1;
    if (i + d[0] > b.length) return null;
    const v = b.slice(i, i + d[0]); i += d[0];
    for (const [k, , , f] of d[1]) { const x = f(v); if (x !== null) out.push([k, x]); }
  }
  return out;
}
function dtcs(msgs, sid) {
  const set = new Set();
  for (const m of msgs) {
    if (!m.startsWith(sid)) continue;
    const b = bytes(m);
    for (let i = 2; i + 1 < b.length && i < 2 + b[1] * 2; i += 2) if (b[i] || b[i + 1]) set.add(dtc(b[i], b[i + 1]));
  }
  return [...set];
}
const hx = n => n.toString(16).toUpperCase().padStart(2, '0');
const dtc = (a, b) => 'PCBU'[a >> 6] + ((a >> 4) & 3) + (a & 15).toString(16).toUpperCase() + hx(b);

// Autodiagnosi della centralina (PID 01, motore diesel): completate e non ancora completate
function ready(b) {
  const out = { ok: [], no: [] }; if (b.length < 6) return null;
  ['mancate accensioni', 'alimentazione', 'componenti'].forEach((n, i) => { if (b[3] >> i & 1) out[b[3] >> (i + 4) & 1 ? 'no' : 'ok'].push(n); });
  if (b[3] & 8) for (const [i, n] of [[0, 'catalizzatore'], [1, 'NOx'], [3, 'turbo'], [5, 'sonda gas di scarico'], [6, 'FAP'], [7, 'EGR']]) if (b[4] >> i & 1) out[b[5] >> i & 1 ? 'no' : 'ok'].push(n);
  return out;
}
// Quota GPS: scarta letture imprecise o impossibili, poi filtra pesando la precisione dichiarata dal telefono.
class Alt {
  feed(z, acc, t, still) {
    if (!Number.isFinite(z) || !Number.isFinite(acc) || acc <= 0 || acc > 25) return null;
    const dt = t - this.t;
    if (!(dt < 30)) { this.x = z; this.p = acc * acc; this.t = t; this.bad = 0; return z; } // primo punto, o uscita da una galleria
    if (Math.abs(z - this.x) > 4 * acc + 15 * dt && ++this.bad < 5) return null;
    if (this.bad >= 5) { this.x = z; this.p = acc * acc; }
    this.bad = 0; if (!still) this.p += 4 * Math.max(dt, 0); const k = this.p / (this.p + acc * acc);
    this.x += k * (z - this.x); this.p *= 1 - k; this.t = t; return this.x;
  }
}
// g orizzontali dal telefono, comunque sia montato: toglie la componente lungo la gravità e filtra le vibrazioni.
class Gforce {
  feed(a, ag, t) {
    if (!a || !ag || a.x == null || ag.x == null) return null;
    const g = [ag.x - a.x, ag.y - a.y, ag.z - a.z], n = Math.hypot(...g); if (n < 5) return null;
    const v = [a.x, a.y, a.z], d = v.reduce((s, x, i) => s + x * g[i], 0) / n, h = v.map((x, i) => x - d * g[i] / n), dt = t - this.t;
    const k = dt >= 0 && dt < 1 ? 1 - Math.exp(-dt / .3) : 1; this.t = t; this.f = this.f && k < 1 ? this.f.map((x, i) => x + k * (h[i] - x)) : [0, 0, 0];
    return Math.hypot(...this.f) / 9.80665;
  }
}

// g in curva dal GPS: velocità × rapidità con cui gira la direzione. Positivo a destra. Non chiede permessi e non dipende da come è fissato il telefono.
class Turn {
  constructor() { this.q = []; }
  feed(h, v, t) {
    const q = this.q, l = q[q.length - 1];
    if (!Number.isFinite(h) || h < 0 || !(v > 5.5)) { q.length = 0; return null; }
    if (l && t - l[0] < .5) return null; if (l && t - l[0] > 3) q.length = 0;
    if (q.length && v * Math.abs(((h - l[1]) % 360 + 540) % 360 - 180) * Math.PI / 180 / (t - l[0]) / 9.80665 > 1.1 && (this.odd = (this.odd || 0) + 1) < 3) return null; this.odd = 0; // un salto isolato della direzione è un errore del GPS
    q.push([t, q.length ? l[1] + ((h - l[1]) % 360 + 540) % 360 - 180 : h, v]); while (t - q[0][0] > 2.5) q.shift();
    const d = t - q[0][0]; if (d < .9) return null;
    const g = (v + q[0][2]) / 2 * (q[q.length - 1][1] - q[0][1]) * Math.PI / 180 / d / 9.80665; return Math.abs(g) < 1.2 ? g : null;
  }
}
const lean = g => Math.atan(Math.abs(g)) * 180 / Math.PI; // piega che avrebbe una moto nella stessa curva

// Sessione: io.send(cmd) -> testo fino a '>'. Ogni comando passa da allowed().
class Session {
  constructor(io, on) { this.io = io; this.on = on; this.sup = new Set(); this.alfa = []; this.batch = 6; this.fail = 0; this.miss = {}; this.bad = {}; this.nak = io.nak = io.nak || {}; this.n = 0; this.hush = 0; this.next = 0; this.stop = false; this.rest = 0; this.again = 10; this.alive = 0; this.fr = {}; this.tm = { off: true, miss: 0, n: 0, plain: [0, 0], hint: [0, 0] }; this.tail = ''; this.now = () => Date.now(); }
  async cmd(c) { if (!allowed(c)) throw new Error('Comando bloccato, non è di sola lettura: ' + c); const x = await this.io.send(c); if (!c.startsWith('AT') && parse(x).length) this.ta = this.now(); return x; } // qualunque risposta dell'auto vale come segno di vita
  async init() {
    for (const c of ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATSP0']) await this.cmd(c);
    if (!parse(await this.cmd('0100')).some(m => m.startsWith('4100'))) throw new Error("L'auto non risponde: quadro acceso?");
    // Indirizza solo la centralina motore, secondo il protocollo che l'adattatore ha trovato (6 = CAN 11 bit, altrimenti 29 bit).
    // Se non accetta l'indirizzo diretto: richiesta generica, ma ascoltando solo il motore; se tace anche così, OBD generico.
    this.proto = (await this.cmd('ATDPN')).replace(/[^0-9A-F]/gi, '').slice(-1); const b11 = this.proto === '6'; this.why = [...(this.io.told || [])]; this.again0();
    this.phys = false; let only = false;
    for (const direct of [true, false]) {
      for (const c of b11 ? ['ATSP6', direct ? 'ATSH7E0' : 'ATSH7DF', 'ATCRA7E8'] : ['ATSP7', 'ATCP18', direct ? 'ATSHDA10F1' : 'ATSHDB33F1', 'ATCRA18DAF110']) { const x = await this.cmd(c); if (!/OK/.test(x)) this.why.push(c + ': ' + x.replace(/[\s>]+/g, ' ').trim()); }
      let x; for (let i = 0; i < 5 && !only; i++) { x = await this.cmd('0100'); only = parse(x).some(m => m.startsWith('4100')); } // appena cambiato indirizzo la centralina può ignorare le prime richieste
      if (only) { this.phys = direct; break; }
      this.why.push((direct ? 'diretto' : 'generico') + ': ' + x.replace(/[\s>]+/g, ' ').trim().slice(0, 40));
    }
    // La centralina può ignorare le richieste standard sull'indirizzo diretto e accettare lì solo quelle del costruttore: si prova, e si cambia indirizzo a ogni lettura Alfa.
    this.mix = null; this.tm.off = this.tm.gen = !only; // senza filtro possono rispondere più centraline: niente numero di risposte
    if (only && !this.phys && (this.io.no || 0) < 2) {
      // Quest'auto risponde: il 28/12/26 Car Scanner ha letto carica batteria, iniezione e clima, che non sono standard. Un proprietario di Giulia 2.2 (danardi78) segnala che la centralina motore risponde lentamente: prima si prova con l'attesa fissa di un secondo, che l'adattatore non può accorciare. La cifra in coda gli fa restituire subito la risposta.
      const G = b11 ? 'ATSH7DF' : 'ATSHDB33F1', A = b11 ? ['ATSH7E0'] : ['ATSHDA10F1', 'ATSH18DA10F1'], W = ['ATAT0', 'ATSTFF'], U = ['ATST32', 'ATAT1'], said = [];
      const forms = [...A.flatMap(h => [[[...W, h], [...U, G], '1'], [[...W, h], [...U, G], '']]), [['ATAR', ...W, A[A.length - 1]], [...U, G, b11 ? 'ATCRA7E8' : 'ATCRA18DAF110'], ''], ...A.map(h => [[h], [G], ''])]; // la penultima toglie anche il filtro in ricezione
      for (const [on, off, tail] of this.io.alfa ? [this.io.alfa] : forms) {
        let x = ''; for (const a of on) { x = await this.cmd(a); if (!/OK/.test(x)) break; }
        if (/OK/.test(x)) for (const d of on === forms[0][0] || this.io.alfa ? ['18E4', '3807', '18E4', '3807'] : ['18E4', '3807']) { x = await this.ask22(d + tail); if (parse(x).some(m => /^(62|7F22)/.test(m))) { this.mix = [on, off]; this.tail = tail; this.keep(d, x); this.io.hit = `${on.join(' ')}${tail && ' +1'} ha risposto ${x.replace(/[\s>]+/g, ' ').trim().slice(0, 24)} a 22${d}`; break; } }
        for (const a of off) await this.cmd(a);
        said.push(on.join(' ') + (tail && ' +1') + ' ' + x.replace(/[\s>]+/g, ' ').trim().slice(0, 24)); if (this.mix) break;
      }
      if (!this.mix && this.io.alfa) { const [on, off, tail] = this.io.alfa; this.mix = [on, off]; this.tail = tail; } // aveva già risposto: si continua a provare durante il viaggio
      if (this.mix) this.io.alfa = [...this.mix, this.tail]; else this.io.no = (this.io.no || 0) + 1; // ai ricollegamenti dello stesso viaggio si usa la forma che ha funzionato; dopo due giri a vuoto si rinuncia
      this.why.push('Alfa diretto: ' + said.join(', ')); if (this.io.hit) this.why.push('prima risposta: ' + this.io.hit);
    }
    // Nessuna risposta alla prova: può rispondere di rado. Si insiste nel viaggio con la forma che ha funzionato il 01/01/27.
    const guess = only && !this.phys && !this.mix && !b11; if (guess) { this.mix = [['ATAT0', 'ATSTFF', 'ATSHDA10F1'], ['ATST32', 'ATAT1', 'ATSHDB33F1']]; this.tail = ''; }
    if (!only) { await this.cmd('ATD'); for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATSP0']) await this.cmd(c); }
    for (let base = 0; base < 0xC0; base += 32) {
      let ms = [], more = false; for (let i = 0; i < 5 && !ms.length; i++) ms = parse(await this.cmd('01' + hx(base))).filter(m => m.startsWith('41' + hx(base)));
      if (!ms.length) { if (!base) throw new Error("L'auto non risponde: quadro acceso?"); this.part = true; this.why.push('elenco dei dati incompleto da ' + hx(base)); break; }
      for (const m of ms) { const b = bytes(m).slice(2, 6); for (let i = 0; i < 32; i++) if ((b[i >> 3] >> (7 - (i & 7))) & 1) { if (i === 31) more = true; else this.sup.add(hx(base + i + 1)); } }
      if (!more) break;
    }
    const has = l => l.filter(p => this.sup.has(p));
    this.fast = has(FAST); this.med = has(MED); this.slow = has(SLOW);
    this.alfa = this.phys || this.mix ? Object.keys(ALFA) : [];
    this.on.info({ pid: this.sup.size, decoded: this.fast.length + this.med.length + this.slow.length, phys: this.phys, mix: !!this.mix && !guess, proto: this.proto, why: this.why, nak: this.nak, tm: this.tm, tries: this.io.tries, missing: this.part ? [] : Object.keys(PIDS).filter(p => !this.sup.has(p)).flatMap(p => PIDS[p][1].map(x => x[1])) });
    await this.codes();
  }
  // Richiesta con in coda il numero di risposte attese, imparato da una risposta normale: l'adattatore non aspetta a vuoto. Se due volte va meglio senza, si smette.
  async ask(c) {
    const m = this.tm, n = !m.off && this.fr[c] && ++m.n % 32 ? this.fr[c] : 0, t = Date.now(), x = await this.cmd(c + (n ? n.toString(16).toUpperCase() : '')), ok = parse(x).length;
    if (n && !ok) { delete this.fr[c]; const y = await this.ask(c); if (parse(y).length && ++m.miss > 1) m.off = true; return y; }
    if (ok) { const s = n ? m.hint : m.plain; s[0] += Date.now() - t; s[1]++; if (!n) this.fr[c] = Math.min(15, (x.match(/^\s*[0-9A-F]:/gm) || [1]).length); }
    return x;
  }
  async read(list) {
    for (let i = 0; i < list.length;) {
      const g = list.slice(i, i + this.batch), ms = parse(await this.ask('01' + g.join('')));
      const r = ms.map(m => decode(m, g)).filter(x => x && x.length).sort((a, b) => b.length - a.length)[0]; // se risponde anche il cambio vince il motore, che fornisce più valori
      if (!r && g.length > 1) { if (++this.fail > 1) { this.batch = 1; this.rest = this.again; this.again = Math.min(640, this.again * 2); } continue; } // due rifiuti di fila: una alla volta, poi si riprova
      const on = this.alive >= this.n - 1; // l'auto rispondeva fino a un attimo fa: è muto il dato, non la centralina
      if (r) { this.fail = 0; this.alive = this.n; if (g.length > 1) this.again = 10; for (const [k, v] of r) { if (k === 'rpm') { if (v > 500 && this.rpm <= 500) this.cranked = true; this.rpm = v; } if (k === 'load') this.load = v; this.on.value(k, v); } }
      if (g.length === 1) { const p = g[0]; this.miss[p] = r ? 0 : (this.miss[p] || 0) + (on ? 1 : 0); if (this.miss[p] >= 3) for (const n of ['fast', 'med', 'slow']) this[n] = this[n].filter(x => x !== p); } // dichiarato ma muto: non chiederlo più
      i += g.length;
    }
  }
  // Una risposta persa non vuol dire "nessun codice": si ripete, poi si tiene l'elenco di prima o si dichiara non letto.
  async codes() {
    const p = this.last, q = async (c, s, n) => { while (n--) { const m = parse(await this.cmd(c)).filter(x => x.startsWith(s)); if (m.length) return dtcs(m, s); } return null; };
    const st = parse(await this.cmd('0101')).find(m => m.startsWith('4101')), b = st && bytes(st), zero = b && !(b[2] & 127);
    const l = [await q('03', '43', 2), await q('07', '47', 2), await q('0A', '4A', 1)], c = { stored: l[0] || (zero || !p ? [] : p.stored), pending: l[1] || (p ? p.pending : []), permanent: l[2] || (p ? p.permanent : []) };
    if (b) { c.mil = !!(b[2] & 128); c.count = b[2] & 127; c.ready = ready(b); }
    if (!l[0] && !zero && !p) c.unread = true; else c.full = !!((l[0] || zero) && l[1]);
    if (!b && !l[0] && !l[1]) return; if (!c.unread) this.last = c; await this.on.codes(c);
  }
  async freeze() {
    const out = {}, m = parse(await this.cmd('020200')).find(x => x.startsWith('420200'));
    if (!m) return null;
    const b = bytes(m); if (b.length < 5 || !(b[3] || b[4])) return null;
    out.dtc = dtc(b[3], b[4]);
    for (const p of [...FAST, ...MED, '1F', '21', '31']) {
      const r = parse(await this.cmd('02' + p + '00')).map(x => decode(x, [p])).find(x => x && x.length);
      if (r) for (const [k, v] of r) out[k] = v;
    }
    return out;
  }
  // Richieste al motore e risposte avute: nel rapporto dicono quanto spesso risponde
  async ask22(d) { const n = this.io.tries = this.io.tries || [0, 0], x = await this.cmd('22' + d); n[0]++; if (parse(x).length) n[1]++; return x; }
  // Tiene il valore se è presente e plausibile
  keep(d, x) {
    const m = parse(x).find(y => y.startsWith('62' + d)), A = ALFA[d]; let v = null;
    if (m) { try { v = A[3](bytes(m).slice(3)); } catch (e) { } }
    if (v === null || !(v >= A[4] && v <= A[5])) return false;
    this.bad[d] = 0; delete this.nak[d]; this.on.value && this.on.value(A[0], v); return true;
  }
  async alfaRead(...ds) {
    const F = ['3807', '18E4', '380B', '18A4'].filter(d => this.alfa.includes(d)); if (this.hush && F.length) ds = [...new Set([F[(this.io.fq = (this.io.fq || 0) + 1) % F.length], ...ds])]; // dopo un silenzio si comincia a turno dai valori del FAP, i più utili
    const raw = {}; for (const a of this.mix ? this.mix[0] : []) await this.cmd(a);
    for (const d of ds) { let x = await this.ask22(d + this.tail); for (let i = 0; i < 2 && d === ds[0] && !parse(x).length; i++) x = await this.ask22(d + this.tail); // dopo il cambio di indirizzo le prime richieste possono andare perse
      if (this.tail && /7F2278/.test(x) && !x.includes('62' + d)) { this.tail = ''; x = await this.ask22(d); } raw[d] = x; if (d === ds[0] && !parse(x).length) break; } // "aspetta": la risposta vera arriva dopo, non va contata
    for (const a of this.mix ? this.mix[1] : []) await this.cmd(a);
    if (this.mix) await this.wake();
    if (!ds.some(d => parse(raw[d] || '').length)) { this.nak[ds[0]] = this.nak[ds[0]] || (raw[ds[0]] || '').replace(/[\s>]+/g, ' ').trim().slice(0, 24); this.next = this.n + (this.hush = Math.min(this.io.tries[1] ? 128 : 512, this.hush * 2 || 16)); return; } // tace tutta la centralina: nessun valore si scarta, si riprova più tardi
    this.hush = 0;
    for (const d of ds) {
      if (raw[d] === undefined || this.keep(d, raw[d])) continue;
      if (!parse(raw[d]).length && this.io.tries[1] * 2 < this.io.tries[0]) { this.nak[d] = this.nak[d] || raw[d].replace(/[\s>]+/g, ' ').trim().slice(0, 24); continue; } // centralina che risponde di rado: un silenzio non vuol dire che il dato manca
      if ((this.nak[d] = raw[d].replace(/[\s>]+/g, ' ').trim().slice(0, 24), this.bad[d] = (this.bad[d] || 0) + (/7F2231/.test(raw[d]) ? 3 : 1)) >= 3) this.alfa = this.alfa.filter(x => x !== d); // assente o non plausibile: meglio nessun numero
    }
  }
  // Ascolto: nulla viene trasmesso all'auto. Ogni giro DNA, olio e un altro messaggio; chi tace tre volte di fila viene lasciato perdere.
  hears(id) { const no = this.io.miss = this.io.miss || {}; return (no[id] || 0) < 3; }
  // Un silenzio non vale per tutto il viaggio: si riprova a ogni ricollegamento, quando parte il motore e ogni 10 minuti
  again0() { this.io.miss = {}; this.io.dnaNo = 0; this.cranked = false; this.earT = this.now ? this.now() : 0; }
  tell(x) { if (!this.why.includes(x)) this.why.push(x); }
  get ears() { return !(this.io.dnaNo >= 4) || this.hears('zf') || [...Object.keys(BUS), ...Object.values(MODS).map(m => m.name)].some(id => this.hears(id)); }
  async dna(only) {
    const io = this.io, r = TURN.filter(id => this.hears(id)), e = FLASH.filter(id => this.hears(id)), ids = [], txt = x => x.replace(/[\s>]+/g, ' ').trim().slice(0, 40); io.dnaNo = io.dnaNo || 0; io.raw = io.raw || {}; io.told = io.told || [];
    ids.push(...(only || ['0FA', '0FB', '2EF', '192']).filter(id => this.hears(id)));
    if (!only) { if (io.dnaNo < 2) ids.push('384'); if (this.hears('4B2')) ids.push('4B2'); io.turn = (io.turn || 0) + 1; if (r.length) ids.push(r[io.turn % r.length]); if (e.length) ids.push(e[io.turn % e.length]); }
    if (ids.length) {
      let bad = ''; const out = []; for (const c of ['ATTP6', 'ATCSM1', 'ATCAF0', 'ATH1']) { const x = await this.cmd(c); if (!/OK/.test(x)) { bad = c + ' ' + x; break; } }
      for (const id of ids) { let x = bad; if (!x) { const c = 'ATCRA' + id; x = await this.cmd(c); x = /OK/.test(x) ? await io.listen(b => id === '384' ? dna384(b) !== null : heard(id, b).ok, id === '384' ? 900 : BUS[id].ms) : c + ' ' + x; } out.push([id, x]); }
      for (const c of ['ATSP7', 'ATCAF1', 'ATH0', 'ATCP18', this.phys ? 'ATSHDA10F1' : 'ATSHDB33F1', 'ATCRA18DAF110']) await this.cmd(c);
      for (const [id, x] of out) {
        if (id === '384') { const v = dna384(x); if (v !== null) { io.dnaNo = 0; this.on.value('dna', v); const c = ext384(x); if (c !== null && !this.sup.has('46')) this.on.value('amb', c); } else { io.dnaNo++; this.tell('DNA: ' + (txt(x) || 'nessun messaggio')); } continue; }
        const q = heard(id, x); if (!q.n) { if ((io.miss[id] = (io.miss[id] || 0) + 1) === 3) this.tell('messaggio ' + id + ': ' + (txt(x) || 'nessuno')); continue; }
        io.miss[id] = 0; if (!q.v) continue; const s = JSON.stringify(q.v), w = io.raw[id] = io.raw[id] || []; if (w.length < 3 && !w.includes(s)) { w.push(s); const m = 'messaggio ' + id + ': ' + txt(x); io.told.push(m); this.why.push(m); } // i primi tre diversi restano nel rapporto: servono a verificare le posizioni
        for (const k in q.v) if (k !== 'oil' || !this.sup.has('5C')) this.on.value(k, q.v[k]);
      }
    }
    if (only) { await this.wake(); return; }
    if (io.dnaNo >= 2 && io.dnaNo < 4 && !ids.includes('384')) { // il DNA non arriva alla presa OBD: due valori grezzi del cambio potrebbero contenerlo
      const o = await this.at('18', async () => { const l = []; for (const d of ['0518', '0540']) { const m = parse(await this.cmd('22' + d)).find(y => y.startsWith('62' + d)); if (m) l.push(d + ' = ' + m.slice(6)); } return l; });
      io.dnaNo = o.length ? 2 : io.dnaNo + 1; if (o.length && this.on.note) this.on.note('DNA, valori grezzi del cambio: ' + o.join(', '));
    }
    if (this.hears('zf') && !(this.now() - io.zf < 120000)) {
      io.zf = this.now(); const x = await this.at('18', () => this.cmd('2204FE')), m = parse(x).find(y => y.startsWith('6204FE')), b = m ? bytes(m)[3] : undefined;
      if (b > 0 && b < 255) { io.miss.zf = 0; this.on.value('zfT', b - 40); } else if ((io.miss.zf = (io.miss.zf || 0) + 1) === 3) this.tell('temperatura cambio: ' + (txt(x) || 'nessuna risposta'));
    }
    const now = this.now(), at = io.mod = io.mod || {}, u = Object.keys(MODS).find(u => this.hears(MODS[u].name) && !(now - at[u] < MODS[u].every * 1000)); // una centralina per giro
    if (u) { at[u] = now; await this.module(u); }
    await this.wake();
  }
  async module(u) {
    const { name, l } = MODS[u], io = this.io, raw = {}; let any = false;
    await this.at(u, async () => { for (const d in l) { let x = await this.cmd('22' + d); if (!any && !parse(x).length) x = await this.cmd('22' + d); raw[d] = x; if (parse(x).length) { if (!any) await this.cmd('ATST32'); any = true; } else if (!any) break; } });
    for (const d in raw) {
      const m = parse(raw[d]).find(x => x.startsWith('62' + d)), A = l[d]; let v = null; if (m) try { v = A[3](bytes(m).slice(3)); } catch (e) { }
      if (v !== null && v >= A[4] && v <= A[5]) this.on.value(A[0], v);
      const s = name + ' ' + d + ': ' + (raw[d].replace(/[\s>]+/g, ' ').trim().slice(0, 40) || 'nessuna risposta'); io.seen = io.seen || {}; if (!io.seen[u + d]) { io.seen[u + d] = 1; (io.told = io.told || []).push(s); this.why.push(s); }
    }
    io.miss[name] = any ? 0 : (io.miss[name] || 0) + 1;
  }
  async wake() { for (let i = 0; i < 3 && !parse(await this.cmd('0100')).length; i++); } // dopo un cambio di indirizzo la prima richiesta può andare persa
  get wide() { return this.proto === '7' && !this.tm.gen; } // solo qui si sa come tornare al motore
  // Parla con un'altra centralina e torna sempre al motore, anche dopo un errore
  async at(u, f) {
    const back = async () => { for (const c of ['ATST32', 'ATAT1', this.phys ? 'ATSHDA10F1' : 'ATSHDB33F1', 'ATCRA18DAF110']) await this.cmd(c); };
    try { for (const c of ['ATAT0', 'ATSTFF', 'ATSH18DA' + u + 'F1', 'ATCRA18DAF1' + u]) await this.cmd(c); const r = await f(); await back(); return r; }
    catch (e) { await back().catch(() => { }); throw e; } // conta il primo errore, non quello del ritorno
  }
  // Codici delle altre centraline: servizio 19 (sola lettura), solo quelli presenti, in attesa o confermati. A richiesta e da fermi.
  async units() {
    const out = []; if (!this.wide) return out;
    for (const u in UNITS) out.push(await this.at(u, async () => {
      let x = await this.cmd('19020D'); if (/7F1978/.test(x) && !/5902/.test(x)) { await new Promise(r => setTimeout(r, 1000)); x = await this.cmd('19020D'); }
      const m = parse(x).find(y => y.startsWith('5902')), b = m ? bytes(m).slice(3) : [], l = []; for (let i = 0; i + 3 < b.length; i += 4) if (b[i + 3] & 13) l.push([dtc(b[i], b[i + 1]) + '-' + hx(b[i + 2]), b[i + 3]]);
      return { u, ok: !!m, l, raw: m ? '' : x.replace(/[\s>]+/g, ' ').trim().slice(0, 24) };
    }));
    await this.wake(); return out;
  }
  // Cinque fasi spento/acceso: corrente di batteria se la carrozzeria la dà, altrimenti tensione. tell(fase) dice cosa fare.
  async load(tell, secs = 25, now = () => Date.now()) {
    const amp = async () => { const m = parse(await this.cmd('221005')).find(x => x.startsWith('621005')), b = m && bytes(m).slice(3); return b && b.length > 12 ? (w(b, 11) - 32768) / 125 : null; };
    const vol = async () => { const r = decode(parse(await this.cmd('0142'))[0] || '', ['42']); return r && r.length ? r[0][1] : null; };
    const run = async (read, unit) => { const out = []; for (let i = 0; i < 5; i++) { tell(i); const t = now(), l = []; while (now() - t < secs * 1000) { const x = await read(); if (x !== null && now() - t > secs * 320) l.push(x); } out.push(l); } return loadTest({ unit, out }); };
    const x = this.wide ? await this.at('40', async () => await amp() === null ? null : run(amp, 'A')) : null; if (x) { await this.wake(); return x; } await this.wake(); return run(vol, 'V');
  }
  async loop(now = () => Date.now()) {
    let tDna = 0, mi = 0, ai = 0, ri = 0, aq = 0, as = 0, tSlow = 0, tCodes = now(); this.now = now; this.ta = this.earT = now(); this.alive = this.n;
    while (!this.stop) {
      if (this.batch === 1 && this.rest-- <= 0) { this.batch = 6; this.fail = 1; } // riprova le richieste multiple: una sola risposta persa basta a tornare indietro
      await this.read(this.fast);
      if (this.med.length) {
        const al = this.med.filter(p => ALARM.includes(p)), re = this.med.filter(p => !ALARM.includes(p));
        if (this.batch > 1) { const g = this.med.slice(mi, mi + this.batch); mi = mi + this.batch >= this.med.length ? 0 : mi + this.batch; await this.read(g); }
        else await this.read([al.length && (this.n % 2 || !re.length) ? al[ai++ % al.length] : re[ri++ % re.length]]); // una alla volta il giro è lungo: metà dei turni ai valori con allarme
      }
      const busy = !!(this.on.busy && this.on.busy()); // durante un'accelerazione o una frenata conta la velocità: il resto aspetta
      const many = this.mix && this.tail ? 6 : 2; // se ogni volta si cambia indirizzo, conviene chiederne di più di seguito
      if (this.alfa.length && !busy && this.n >= this.next && this.n % (many * 2) === 0) {
        const q = QUICK.filter(d => this.alfa.includes(d)), s = this.alfa.filter(d => !QUICK.includes(d)), slow = s.length && (this.n % (many * 8) === 0 || !q.length);
        await this.alfaRead(...new Set(Array.from({ length: many }, () => slow ? s[as++ % s.length] : q[aq++ % q.length])));
      }
      if (now() - tSlow > 30000) { tSlow = now(); await this.read(this.slow); }
      if (!busy && now() - tCodes > 15000) { tCodes = now(); await this.codes(); }
      // DNA: da fermi ogni 10 s, in marcia ogni 20 s, per annunciarla a voce; ogni giro ferma le altre letture per due o tre secondi
      if (this.job) { const j = this.job; this.job = null; await j(this); this.ta = now(); } // controllo chiesto dal guidatore, da fermo
      if (now() - this.earT > (this.cranked ? 6e4 : 6e5)) this.again0();
      if (this.load >= 90 && this.rpm > 1800 && this.io.listen && this.wide && this.hears('0FB') && !(now() - this.tFull < 60000)) { this.tFull = now(); await this.dna(['0FB', '2EF']); this.ta = now(); } // coppia e turbo contano sotto sforzo: due messaggi al volo, al massimo uno scatto al minuto
      if (this.on.hard && this.on.hard() && this.io.listen && this.wide && this.hears('107') && this.hears('0FA') && !(now() - this.tHard < 1000)) { await this.dna(['0FA', '107', '101']); this.tHard = this.ta = now(); } // frenata forte: chi frena, il piede o l'auto?
      if (!busy && this.n > 2 && this.io.listen && this.wide && this.ears && now() - tDna > (this.on.still && this.on.still() ? 1e4 : 2e4)) { tDna = now(); await this.dna(); this.ta = now(); }
      this.n++; this.on.cycle && this.on.cycle(this.n);
      if (!this.fast.length || now() - this.ta > 6000) throw new Error("L'auto non risponde");
    }
  }
}

// Regole. t in secondi. Stesso motore per l'auto e per i vecchi log.
class Monitor {
  constructor(onEvent) { this.onEvent = onEvent || (() => { }); this.st = {}; this.c = {}; this.v = {}; this.at = {}; this.ev = []; this.km = 0; this.regens = []; this.t0 = null; this.t1 = null; this.n = 0; this.engT = -1e9; this.sp = []; this.up = 0; this.meteo = []; this.pulls = []; this.brakes = []; this.turns = { r: 0, l: 0 }; this.zs = []; this.start = {}; this.sails = []; }
  event(t, type, sev, text, say) { const e = { t, type, sev, text, say }; this.ev.push(e); this.onEvent(e); return e; }
  voice(t, say) { this.onEvent({ t, type: 'voice', sev: 0, say }); } // solo a voce: non entra negli eventi
  hold(name, active, clear, t, secs) {
    const s = this.c[name] || (this.c[name] = { on: false });
    if (active) {
      if (!s.on && (s.since == null || t - s.last > 20)) s.since = t; // un buco nei dati non vale come durata
      s.last = t;
      if (!s.on && t - s.since >= secs) { s.on = true; return 'on'; }
    } else if (!s.on) s.since = null;
    else if (clear) { s.on = false; const r = s.since; s.since = null; s.from = r; return 'off'; }
    return null;
  }
  feed(k, v, t) {
    if (!Number.isFinite(v)) return;
    if (this.t0 === null) this.t0 = t;
    if (k === 'spd') { const dt = t - this.at.spd; if (dt > 0 && dt < 10) this.km += (v + this.v.spd) / 2 * dt / 3600; }
    if (!PHONE.includes(k)) { // il telefono continua anche ad auto spenta: durata e buchi si contano sui dati dell'auto
      if (t - this.car > 60) { this.hole = t; if (t - this.car > 300) this.cut(t, `collegamento perso per ${Math.round((t - this.car) / 60)} minuti`); }
      this.car = this.t1 = t; if (!DERIVED.includes(k)) this.n++;
    } else if (this.car === undefined) this.t1 = t;
    this.v[k] = v; this.at[k] = t;
    const s = this.st[k] || (this.st[k] = { n: 0, sum: 0, min: v, max: v });
    s.n++; s.sum += v; s.last = v; if (v < s.min) s.min = v; if (v > s.max) { s.max = v; s.tMax = t; }
    if (k === 'rpm' && v > 500) this.engT = t;
    if (k === 'map') this.feed('boost', (v - (this.v.baro || 100)) / 100, t);
    if (k === 'spd') {
      this.speed(v, t); this.sail(v, t);
      if (v >= 8 && t - this.at.rpm < .3) { const q = this.v.rpm / v, i = RATIO.findIndex(x => Math.abs(q / x - 1) < .05); if (i >= 0) this.feed('gear', i + 1, t); } // in cambiata o con il convertitore che slitta: nessun numero
    }
    if (k === 'alt') { if (this.zr === undefined || v < this.zr || !(this.v.spd > 0 && t - this.at.spd < 10)) this.zr = v; else if (v - this.zr >= 5) { this.up += v - this.zr; this.zr = v; } } // salita: solo gradini da 5 m, non il rumore
    if (k === 'dna' && v !== this.dn) { const first = this.dn === undefined; this.dn = v; this.event(t, 'dna', 0, 'Modalità DNA: ' + DNA[v], first ? '' : 'Modalità ' + ['N, normale', 'D, sportiva', 'A, risparmio', 'Race'][v] + '.'); }
    if (k === 'maf') this.feed('hp', v * 1.2, t); // stessa stima di "Power from MAF": indicativa
    const f = (x, d = 0) => x.toFixed(d).replace('.', ',');
    // Rigenerazione: decide l'avanzamento dichiarato dalla centralina (> 0,1%, a 100% è conclusa) dopo due letture uguali. La temperatura vale se quel dato manca,
    // o se dice zero mentre il FAP resta oltre 550 °C per due minuti: la formula non è ancora verificata su quest'auto.
    const off = this.v.rpm === 0; if (k === 'rpm' && off) this.cut(t);
    const runs = this.v.rpm > 0 || this.v.spd > 0;
    if (k === 'aProg' && !off) {
      const a = runs && v > .1 && v < 99.9, two = a === this.pa; if (!two) { this.pa = a; this.pt = t; }
      if (two && (a || (this.c.regen && this.c.regen.on && !this.byT))) { if (a) this.byT = false; const x = this.hold('regen', a, !a, t, 0); if (x === 'on') this.c.regen.since = this.pt; this.regen(x, t); }
    }
    // Lo dice l'auto (messaggio 5AE): inizio con due messaggi concordi, fine con due letture. Se l'avanzamento della centralina o la temperatura l'hanno già vista, decidono loro.
    if (k === 'regM' && !off) {
      const g = this.c.regen, on = g && g.on, a = runs && (v === 1 || v === 2);
      if (on ? this.byB : a && !(t - this.at.aProg < 60)) { if (a) this.endB = 0; if (a || ++this.endB >= 2) { if (!on) this.byB = this.busOk = true; this.regen(this.hold('regen', a, !a, t, 0), t); } }
    }
    if (k === 'dpfIn' && this.byB && this.c.regen.on) { this.peak = Math.max(this.peak || 0, v); if (t - this.at.regM > 300) this.cut(t, "l'auto non trasmette più lo stato"); }
    else if (k === 'dpfIn') {
      const on = this.c.regen && this.c.regen.on, quiet = this.busOk && !on && this.v.regM === 0 && t - this.at.regM < 150, ecu = t - this.at.aProg < 60; if (on) this.peak = Math.max(this.peak || 0, v);
      if (!off && (!ecu || (on ? this.byT : this.pa === false))) { const x = (ecu || quiet) && !on ? this.hold('regen', v > 550, v < 400, t, 120) : this.hold('regen', v > 500, v < 400, t, 20); if (x === 'on') this.byT = true; this.regen(x, t); }
    }
    if (k === 'aKm') { // il contatore riparte da zero: il valore di prima è la distanza tra due rigenerazioni
      const d = this.dpf; // un calo vale solo se la lettura dopo lo conferma
      if (!d) this.dpf = { first: v, last: v, gaps: [] };
      else if (d.first === d.last && v > d.last + 20) d.first = d.last = v; // primo valore a quadro appena acceso: non era vero
      else if (v < d.last - 1) { if (this.low !== undefined) { d.gaps.push({ t, km: d.last, at: this.km }); d.last = v; this.low = undefined; } else this.low = v; } else { this.low = undefined; d.last = v; }
    }
    if (k === 'gLon' && this.sp.length) { this.pull(v, t); this.brake(v, t); }
    if (k === 'alt') this.grade(v, t);
    if (k === 'gLat') { const a = Math.abs(v), d = a >= .2 ? v > 0 ? 'r' : 'l' : null, i = this.inTurn; if (i && (a < .12 || (d && d !== i))) { this.turns[i]++; this.inTurn = null; } if (d) this.inTurn = d; } // da destra a sinistra senza raddrizzare: sono due curve
    this.begin(k, v, t);
    if (k === 'cool') { // l'olio si scalda dopo l'acqua: si aspettano 5 minuti a 80 °C
      if (v < 60) this.cold = true; if (this.cold && !(t - this.at.oil < 120) && this.hold('warm', v >= 80, v < 60, t, 300) === 'on') { this.cold = false; this.voice(t, 'Motore caldo.'); }
    }
    if (k === 'oil') { if (v < 60) this.cold = true; else if (this.cold && v >= 80) { this.cold = false; this.voice(t, 'Motore caldo.'); } }
    if (k === 'turIn' && v > 550) this.hotT = t;
    if (k === 'spd' && this.v.rpm > 500 && this.hold('stop', v === 0, v > 0, t, 3) === 'on' && t - this.hotT < 180 && !(t - this.coolT < 600)) { this.coolT = t; this.voice(t, 'Turbina calda. Prima di spegnere, lascia girare il motore un minuto.'); } // 550 °C: nei log veri a 130 km/h costanti il gas resta quasi sempre sotto
    if (k === 'aDpf') { // quasi pieno: due letture di fila; soglia provvisoria, la scala va ancora confrontata con una rigenerazione vera
      if (v < 60) this.fullT = this.full1 = undefined; else if (v >= 85 && v <= 400 && !(this.c.regen && this.c.regen.on)) { if (this.full1 && !this.fullT) { this.fullT = t; this.event(t, 'fap', 1, `FAP quasi pieno: ${f(v)}%`, `Filtro antiparticolato quasi pieno, ${f(v)} per cento. La rigenerazione è vicina.`); } this.full1 = true; } else this.full1 = undefined;
    }
    if (k === 'rpm' && (t - this.at.oil < 120 ? this.v.oil : this.v.cool) < 60 && t - this.at.cool < 60 && this.hold('rush', v > 3000, v < 2000, t, 1) === 'on' && !(t - this.rushed < 600)) { this.rushed = t; this.event(t, 'cold', 0, `Giri alti a motore freddo: ${f(v)}, ${t - this.at.oil < 120 ? 'olio' : 'acqua'} a ${f(t - this.at.oil < 120 ? this.v.oil : this.v.cool)} °C`, 'Motore ancora freddo: meglio non tirare.'); }
    if (k === 'cool' && this.hold('hot', v >= 108, v <= 103, t, 5) === 'on') this.event(t, 'cool', 2, `Liquido motore a ${f(v)} °C`, `Attenzione. Temperatura motore ${f(v)} gradi.`);
    if (k === 'oil' && this.hold('oil', v >= 130, v <= 122, t, 0) === 'on') this.event(t, 'oil', 2, `Olio motore a ${f(v)} °C`, `Attenzione. Temperatura olio ${f(v)} gradi.`);
    if (k === 'volt') {
      const on = t - this.engT < 10;
      if (this.hold('lowV', on && v < 12.2, v > 12.8, t, 60) === 'on') this.event(t, 'volt', 2, `Tensione bassa a motore acceso: ${f(v, 1)} V`, 'Attenzione. La batteria non si sta caricando.');
      if (this.hold('highV', v > 15.6, v < 15.2, t, 10) === 'on') this.event(t, 'volt', 2, `Tensione alta: ${f(v, 1)} V`, 'Attenzione. Tensione troppo alta.');
    }
    this.car2(k, v, t, f); this.bang(k, v, t, f);
    if (k === 'load' && this.hold('full', v >= 95 && (this.v.spd || 0) > 100, v < 70, t, 15) === 'on') this.event(t, 'full', 0, `Pieno carico prolungato a ${f(this.v.spd)} km/h`);
  }
  // Frenata forte in corso, dalla velocità o dal telefono
  hard(t) { return t - this.at.gLon < 1.5 && (this.v.gLon <= -.4 || (this.v.gLon <= -.2 && this.v.gTot >= .5 && t - this.at.gTot < 1 && this.v.spd > 10)); }
  // Possibile urto: un colpo sentito dal telefono più una perdita di velocità che i freni non possono dare, oppure il collegamento che muore subito dopo. Il colpo da solo può essere una buca o il telefono che cade.
  bang(k, v, t, f) {
    const q = this.bg = this.bg || {}, hit = (text) => { q.b = q.j = null; if (t - q.t < 30) return; q.t = t; this.event(t, 'crash', 2, 'Possibile urto: ' + text, 'Possibile urto registrato.'); };
    if (k === 'hit' && q.l && t - q.l[0] < 4 && !(q.b && q.b.g >= v)) { const p = this.sp.filter(x => t - x[0] < 1).reduce((a, x) => x[1] >= a[1] ? x : a, q.l); q.b = { t, g: v, t0: p[0], v0: p[1] }; } // il colpo arriva 0,3 s dopo: conta la velocità di prima
    if (k === 'spd') {
      const l = q.l, j = q.j; q.l = [t, v]; q.j = null;
      if (j) { if (v <= j.to + 5) return hit(`da ${f(j.from)} a ${f(j.to)} km/h in ${f(j.s, 1)} s, più di quanto possano fare i freni${q.b ? `, con un colpo di ${f(q.b.g, 1)} g` : ''}`); }
      else if (l && t - l[0] < 2 && l[1] - v >= 20 && (l[1] - v) / (t - l[0]) / 35.3 >= 1.5) q.j = { from: l[1], to: v, s: t - l[0] };
    }
    const c = q.b, [lt, lv] = q.l || []; if (c && c.v0 > 10 && lt > c.t0 && lt - c.t <= 3 && c.v0 - lv >= 10 && (c.v0 - lv) / Math.max(.4, lt - c.t0) / 35.3 >= 1.1) return hit(`colpo di ${f(c.g, 1)} g e velocità da ${f(c.v0)} a ${f(lv)} km/h`);
    const b = q.b; if (!b || t - b.t <= 3) return;
    if (b.v0 > 10 && b.g >= 4 && q.l[0] <= b.t + 1) { if (t - b.t > 8) hit(`colpo di ${f(b.g, 1)} g a ${f(b.v0)} km/h, poi l'auto non ha più risposto`); return; }
    q.b = null; if (b.g < (b.v0 ? 4 : 3) || t - q.h < 60) return; q.h = t;
    this.event(b.t, 'hit', 0, b.v0 ? `Colpo di ${f(b.g, 1)} g a ${f(b.v0)} km/h, ${this.stop ? 'durante una frenata: telefono spostato, buca o urto lieve' : 'senza rallentamento brusco: buca, dosso o telefono urtato'}` : `Colpo di ${f(b.g, 1)} g da fermo: telefono mosso, portiera o urto`);
  }
  // Valori dai messaggi dell'auto. Gli allarmi valgono solo dopo aver visto almeno una volta il valore normale: se la posizione fosse sbagliata, meglio zitti.
  car2(k, v, t, f) {
    const q = this.q = this.q || {}, twice = (n, x) => { q[n] = x ? (q[n] || 0) + 1 : 0; return q[n] === 2; };
    if (k === 'bst' && t - this.at.nm < 2 && this.v.load >= 90 && this.v.rpm > 1800) this.event(t, 'nm', 0, `Sotto sforzo a circa ${f(this.v.rpm)} giri: ${f(this.v.nm)} Nm dichiarati dal motore, turbo ${f(v, 2)} bar`);
    if (k === 'tRR' && !q.tyre) for (const [a, b, n] of [['tFL', 'tFR', 'davanti'], ['tRL', 'tRR', 'dietro']]) if (t - this.at[a] < 60 && t - this.at[b] < 60 && Math.abs(this.v[a] - this.v[b]) >= .4) { // confronto sullo stesso asse: vale anche se lo zero dei sensori fosse diverso
      q.tyre = true; const s = this.v[a] < this.v[b] ? 'sinistra' : 'destra'; this.event(t, 'tyre', 1, `Gomma ${n} a ${s} più bassa dell'altra di ${f(Math.abs(this.v[a] - this.v[b]), 1)} bar`, `Attenzione. La gomma ${n} a ${s} è più sgonfia dell'altra.`);
    }
    if (k === 'pbr' && this.stop && t - this.at.brk < 2) this.stop.look.push([this.v.brk, v]);
    if (k === 'man' && v !== q.man) { if (q.man !== undefined || v) this.event(t, 'man', 0, 'Cambio in ' + WORD.man(v)); q.man = v; }
    if (k === 'oilP' && v >= .8) q.okP = true; if (k === 'oilLow' && !v) q.okL = true;
    if ((k === 'oilP' && v < .5 && q.okP) || (k === 'oilLow' && v && q.okL)) q.low = { t, car: k === 'oilLow' };
    if (k === 'rpm') { // con lo Start&Stop la pressione va a zero: conta solo se il motore girava prima e gira ancora dopo
      if (q.low) { const l = q.low; q.low = null; if (v > 500 && q.run && l.t - q.run > 10 && t - l.t < 8 && !(t - q.said < 300)) { q.said = t; this.event(t, 'oilP', 2, l.car ? "L'auto segnala pressione olio bassa" : `Pressione olio bassa: ${f(this.v.oilP, 1)} bar`, 'Attenzione. Pressione olio bassa. Appena puoi fermati in sicurezza e spegni il motore.'); } }
      if (v > 500) q.run = q.run || t; else q.run = null;
    }
    if (k === 'oilMin' && v && !q.min) { q.min = true; this.event(t, 'oilMin', 1, "L'auto segnala olio al minimo (dato da verificare)"); }
    if (k === 'fapD' && v && !q.fapD) { q.fapD = true; this.event(t, 'fapD', 1, "L'auto segnala il filtro antiparticolato sporco", "L'auto segnala il filtro antiparticolato sporco."); }
    if (k === 'soc' && twice('socN', v <= 40) && !q.soc) { q.soc = true; this.event(t, 'soc', 1, `Batteria al ${f(v)}%`, `Batteria quasi scarica: ${f(v)} per cento.`); }
    if (k === 'zfT' && twice('zfN', v >= 120)) this.event(t, 'zfT', 2, `Cambio a ${f(v)} °C`, `Attenzione. Cambio molto caldo: ${f(v)} gradi.`); // soglia provvisoria
    if (k === 'wdw' && v !== q.wdw) { if (v || q.wdw !== undefined) this.event(t, 'wdw', 0, 'Lunotto termico ' + (v ? 'acceso' : 'spento')); q.wdw = v; }
    if (k === 'acc') { const on = /^in uso/.test(ACC[v]); if (on !== q.acc && (on || q.acc !== undefined)) this.event(t, 'acc', 0, 'ACC ' + (on ? 'in uso' : 'non in uso')); q.acc = on; }
    if (k === 'doors') { if (v && q.shut && v !== q.doors && this.v.spd > 10) this.event(t, 'doors', 2, 'Aperto in marcia: ' + WORD.doors(v), 'Attenzione. Aperto: ' + WORD.doors(v) + '.'); if (!v) q.shut = true; q.doors = v; }
  }
  // Partenza a freddo: tensione media nei primi 4 minuti di motore e minuti per arrivare a 80 °C. L'avviamento lo dice la centralina: se l'app si collega dopo, niente numeri.
  begin(k, v, t) {
    const s = this.start; if (k === 'run' && v > 0) { if (s.t === undefined) { s.t = t - v; s.ok = v < 60; } else if (t - v - s.t > 30) s.ok = false; } if (!s.ok) return;
    if (k === 'volt' && t - s.t < 240 && this.v.rpm > 500) { s.n = (s.n || 0) + 1; s.sum = (s.sum || 0) + v; s.volt = s.sum / s.n; }
    if (k === 'cool') { if (s.cool === undefined) s.cool = v; if (s.cool < 40 && v >= 80 && s.warm === undefined) s.warm = (t - s.t) / 60; }
  }
  // Pendenza sugli ultimi 300 m circa: il GPS sbaglia di qualche metro, su meno strada sarebbe rumore
  grade(z, t) {
    const q = this.zs, d = this.km * 1000; if (!(t - this.at.spd < 4)) { q.length = 0; return; } q.push([d, z, t]); while (q.length > 2 && (d - q[1][0] >= 300 || t - q[0][2] > 60)) q.shift();
    const m = d - q[0][0], p = (z - q[0][1]) / m * 100; if (m >= 200 && t - q[0][2] <= 60 && Math.abs(p) < 25) this.feed('slope', p, t);
  }
  busy(t) { return (t - this.at.gLon < 3 && Math.abs(this.v.gLon) > .15) || (this.z0 !== undefined && this.z1 !== undefined && t - this.z0 < 25); }
  end() { if (this.t1 !== null) { this.pull(-1, this.t1); this.brake(0, this.t1); this.sail(0, this.t1); } } // chiude ciò che era ancora in corso a fine viaggio
  // Accelerazione forte: almeno 30 km/h in più, a pieno carico per almeno 2 s o con almeno 0,3 g. Un cambio marcia non la spezza.
  pull(g, t) {
    const f = (x, d = 0) => x.toFixed(d).replace('.', ','), v = this.v, z = t - this.at.alt < 6 ? v.alt : undefined; let p = this.run; // quota vecchia: meglio nessuna pendenza
    const go = g >= .05 || (g >= .02 && v.load >= 90); // ad alta velocità il pieno carico dà pochi centesimi di g
    if (p && (t - p.last > 4 || g < -.1 || (!go && t - p.up > 2.5))) {
      this.run = null; const m = (p.km1 - p.km) * 1000, o = { t: p.t, from: p.v0, to: p.v1, s: p.t1 - p.t, g: p.g, hp: p.hp, rpm: p.rpm, load: p.load, slope: m >= 200 && p.z !== undefined && p.z1 !== undefined ? (p.z1 - p.z) / m * 100 : null };
      if (o.to - o.from >= 30 && (o.g >= .3 || p.full >= 2)) { this.pulls.push(o); this.event(p.t, 'pull', 0, `Accelerazione forte: da ${f(o.from)} a ${f(o.to)} km/h in ${f(o.s)} s, ${f(o.g, 2)} g${o.hp ? `, ${f(o.hp)} CV stimati` : ''}${o.slope === null ? '' : `, pendenza ${f(o.slope, 1)}%`}`); }
      p = null;
    }
    if (!p) { if (g < .08) return; const q = this.sp[0]; p = this.run = { t: q[0], v0: q[1], v1: q[1], t1: t, g: 0, hp: 0, rpm: 0, load: 0, full: 0, last: t, km: this.km, km1: this.km, z, z1: z }; }
    if (v.load >= 90 && t - this.at.load < 5) p.full += t - p.last; p.last = t; if (go) p.up = t; p.g = Math.max(p.g, g); for (const k of ['hp', 'rpm', 'load']) if (t - this.at[k] < 5) p[k] = Math.max(p[k], v[k]);
    if (go && v.spd > p.v1) { p.v1 = v.spd; p.t1 = t; p.km1 = this.km; p.z1 = z; }
  }
  // Veleggio: il motore gira più piano di quanto permetta anche la marcia più lunga, quindi il cambio lo ha staccato dalle ruote. Al minimo si riconosce solo sopra i 65 km/h circa.
  sail(v, t) {
    const r = t - this.at.rpm < 1.5 ? this.v.rpm : 0, on = r > 500 && r / v < RATIO[7] * .9; let p = this.glide;
    if (p && (!on || t - p.last > 6)) { this.glide = null; if (p.last - p.t >= 2) this.sails.push({ t: p.t, s: p.last - p.t, km: p.km1 - p.km, from: p.v0, to: p.v1, dna: p.dna }); p = null; }
    if (!on) return; if (!p) p = this.glide = { t, km: this.km, v0: v, dna: t - this.at.dna < 400 ? this.v.dna : null };
    p.last = t; p.v1 = v; p.km1 = this.km; if (t - p.t >= 3 && !(t - this.sailed < 180)) { this.sailed = t; this.voice(t, 'Sto veleggiando.'); }
  }
  brake(g, t) {
    const f = (x, d = 0) => x.toFixed(d).replace('.', ','); let p = this.stop;
    if (p && (t - p.last > 4 || g > -.1)) { this.stop = null; if (p.g <= -.4) { const o = { t: p.t, from: p.v0, to: p.v1, g: -p.g }; this.brakes.push(o); // Se i freni hanno pressione e il pedale è libero, frena l'auto: ACC o frenata automatica d'emergenza. Nelle registrazioni succede anche per meno di un secondo quando si lascia il pedale: resta "probabile".
        o.solo = p.look.some(x => !x[0] && x[1] >= 15); o.foot = p.look.some(x => x[0]); const sos = o.g >= .6, acc = p.acc ? 'ACC in uso' : 'ACC non risultava in uso';
        this.event(p.t, 'brake', sos || o.solo ? 1 : 0, `${sos ? "Frenata d'emergenza" : 'Frenata forte'}: da ${f(o.from)} a ${f(o.to)} km/h, ${f(o.g, 2)} g` + (o.solo ? `. Probabile frenata automatica: freni in pressione ${o.foot ? 'anche ' : ''}senza pedale premuto (${acc})` : o.foot ? '. Pedale del freno premuto' : ''), o.solo ? "L'auto ha frenato da sola. L'ho registrato." : undefined); } p = null; }
    if (!p) { if (g > -.25) return; p = this.stop = { t: this.sp[0][0], v0: this.sp[0][1], g: 0, look: [], acc: this.q && this.q.acc }; }
    p.last = t; p.v1 = this.v.spd; p.g = Math.min(p.g, g);
  }
  // Rigenerazione senza la fine: motore spento, oppure fine non vista dall'app (lost dice perché)
  cut(t, lost) {
    const c = this.c.regen; if (!c || !c.on) return; c.on = false; this.regens.push({ t: c.since, min: (c.last - c.since) / 60, peak: this.peak, km: this.km, [lost ? 'lost' : 'cut']: true }); c.since = null; this.peak = 0; this.byT = this.byB = false; this.pa = undefined;
    if (lost) this.event(t, 'regenLost', 0, 'Rigenerazione FAP: fine non vista, ' + lost);
    else this.event(t, 'regenCut', 1, 'Rigenerazione FAP interrotta: motore spento prima della fine', 'Rigenerazione interrotta. Appena puoi, guida ancora qualche minuto.');
  }
  regen(r, t) {
    const f = (x, d = 0) => x.toFixed(d).replace('.', ','), c = this.c.regen, ecu = !this.byT && !this.byB, p = this.v.aProg;
    if (r === 'on') { this.peak = this.v.dpfIn || 0; this.nag = t; this.nags = 0; this.event(t, 'regen', 1, `Rigenerazione FAP in corso (${this.byB ? "lo dice l'auto" : ecu ? f(p) + '%, dalla centralina' : f(this.v.dpfIn) + ' °C'})`, 'Rigenerazione in corso. Se puoi, non spegnere il motore.'); }
    else if (r === 'off') {
      if (this.hole > c.last) { c.on = true; c.since = c.from; this.cut(t, 'collegamento perso nel frattempo'); return; }
      const g = { t: c.from, min: (c.last - c.from) / 60, peak: this.peak, km: this.km }; this.regens.push(g); const bus = this.byB; this.peak = 0; this.byT = this.byB = false; this.event(t, 'regenEnd', 0, `Rigenerazione finita: ${f(g.min, 1)} min${ecu || bus ? '' : ' oltre 500 °C'}${g.peak ? `, picco ${f(g.peak)} °C` : ''}`, 'Rigenerazione finita.');
    }
    else if (c && c.on && t - this.nag >= 300 && this.nags < 6) { this.nag = t; this.nags++; const q = ecu ? `, ${f(p)}%` : ''; this.event(t, 'regenOn', 0, `Rigenerazione ancora in corso${q}`); } // al massimo mezz'ora di promemoria
  }
  still(t) { return this.v.spd === 0 && t - this.at.spd < 10; }
  // g dalla pendenza della velocità su 1,5 s, o su tre letture se arrivano più rade (la centralina dà 1 km/h di risoluzione), e tempo 0-100
  speed(v, t) {
    const q = this.sp, l = q[q.length - 1]; if (l && t <= l[0]) return; if (l && t - l[0] > 2.5) q.length = 0;
    q.push([t, v]); while (t - q[0][0] > (q.length > 3 ? 1.5 : 3.2)) q.shift();
    if (q.length > 1 && t - q[0][0] >= (q.length > 2 ? .6 : 1.5)) { // nei log di Car Scanner la velocità arriva anche ogni 2 s: bastano due letture
      const n = q.length, mt = q.reduce((s, x) => s + x[0], 0) / n, mv = q.reduce((s, x) => s + x[1], 0) / n;
      const g = q.reduce((s, x) => s + (x[0] - mt) * (x[1] - mv), 0) / q.reduce((s, x) => s + (x[0] - mt) ** 2, 0) / 3.6 / 9.80665;
      if (Math.abs(g) < 1.2) this.feed('gLon', g, t);
    }
    if (v === 0) { this.z0 = t; this.z1 = undefined; }
    else if (l && this.z0 !== undefined) {
      if (this.z1 === undefined) this.z1 = t; // la partenza è tra l'ultimo zero e la prima lettura diversa: vale la metà
      if (t - l[0] > (l[1] ? 1.2 : 2.5) || t - this.z0 > 25) this.z0 = undefined;
      else if (v >= 100) { const s = l[0] + (t - l[0]) * (100 - l[1]) / (v - l[1]) - (this.z0 + this.z1) / 2, e = Math.max(.3, (this.z1 - this.z0) / 2 + .1); this.z0 = undefined; this.event(t, 'z100', 0, `0–100 km/h in ${s.toFixed(1).replace('.', ',')} s (dalla centralina, ±${e.toFixed(1).replace('.', ',')} s)`); }
    }
  }
  codes(c, known, t) {
    if (c.unread && this.last) c = { ...this.last, mil: c.mil, count: c.count, ready: c.ready }; // elenco non arrivato: resta quello di prima
    const all = [...new Set([...c.stored, ...c.pending, ...c.permanent])], fresh = all.filter(x => !known.includes(x));
    if (this.mil !== undefined && c.mil !== undefined && this.mil !== c.mil) this.event(t, 'mil', c.mil ? 2 : 1, c.mil ? 'Spia motore ACCESA' : 'Spia motore spenta', c.mil ? 'Attenzione. Si è accesa la spia motore.' : 'La spia motore si è spenta.');
    const old = !this.last || this.last.unread; // alla prima lettura il codice c'era già: non è successo adesso
    for (const x of fresh) this.event(t, 'dtc', old && !c.mil ? 1 : 2, `${old ? 'Codice già in memoria' : 'Nuovo codice'} ${x}${c.stored.includes(x) ? ' (confermato)' : c.pending.includes(x) ? ' (in attesa)' : ' (permanente)'}${t - this.at.acc < 180 ? `. ACC ${ACC[this.v.acc]}, letto ${Math.round(t - this.at.acc)} s prima` : ''}`, (old ? 'Errore già in memoria. ' : 'Attenzione, nuovo errore. ') + human(x));
    if (c.mil !== undefined) this.mil = c.mil;
    this.last = c;
    return fresh;
  }
  summary() { return { t0: this.t0, t1: this.t1, n: this.n, km: this.km, st: this.st, ev: [...this.ev].sort((a, b) => a.t - b.t), regens: this.regens, pulls: this.pulls, brakes: this.brakes, turns: this.turns, sails: this.sails, start: this.start, dpf: this.dpf || null, codes: this.last || null, freeze: this.fz || null, up: this.up, meteo: this.meteo, missing: this.missing || [], alfa: this.alfa || null, units: this.units || null, load: this.load || null }; }
}

const RULES = 3; // aumentare quando cambiano le regole di guida: i viaggi salvati si ricalcolano da soli
// Rilegge le misure salvate: aggiunge i valori ricavati (turbo, CV, g, pendenza), che non occupano memoria, e rifà il riassunto con le regole di oggi.
function expand(rows) {
  const out = []; class Tap extends Monitor { feed(k, v, t) { if (Number.isFinite(v)) out.push([t, k, v]); super.feed(k, v, t); } }
  const m = new Tap(); for (const r of rows) if (r[1] === 'pos') out.push(r); else m.feed(r[1], r[2], r[0]); m.end(); return { rows: out, sum: m.summary() };
}
// Confronto dell'ultimo viaggio con i tuoi precedenti: il riferimento è la tua auto, non un valore di libretto.
const HEALTH = [['Tensione nei primi 4 minuti', 'V', 1, s => s.start && s.start.volt, (x, m) => x < m - .4], ['Minuti per arrivare a 80 °C', 'min', 0, s => s.start && s.start.warm, (x, m) => x > m * 1.5 + 1], ['Liquido, massimo', '°C', 0, s => s.st.cool && s.st.cool.max, (x, m) => x > m + 8], ['Tensione media del viaggio', 'V', 1, s => s.st.volt && s.st.volt.sum / s.st.volt.n, (x, m) => Math.abs(x - m) > .5]];
function health(sums) {
  const l = sums.filter(s => s.st && s.km > 3).sort((a, b) => a.t0 - b.t0), last = l[l.length - 1], out = []; if (!last) return out;
  for (const [n, u, d, get, bad] of HEALTH) {
    const x = get(last), h = l.slice(0, -1).map(get).filter(Number.isFinite).slice(-20).sort((a, b) => a - b); if (!Number.isFinite(x)) continue;
    const m = h.length ? (h[h.length - 1 >> 1] + h[h.length >> 1]) / 2 : null, f = y => y.toFixed(d).replace('.', ',') + ' ' + u, ok = h.length >= 4;
    out.push({ bad: ok && bad(x, m), text: `${n}: ${f(x)}, ${ok ? `di solito ${f(m)}${bad(x, m) ? '. Diverso dal solito: da controllare' : ''}` : `sto imparando (${h.length} viaggi su 4)`}` });
  }
  return out;
}
function gpx(rows, name) {
  let z = null, o = ''; for (const r of rows) { if (r[1] === 'alt') z = r[2]; if (r[1] === 'pos') o += `<trkpt lat="${r[2]}" lon="${r[3]}">${z === null ? '' : `<ele>${z.toFixed(1)}</ele>`}<time>${new Date(r[0] * 1000).toISOString()}</time></trkpt>\n`; }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Giulia Monitor" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>\n${o}</trkseg></trk></gpx>\n`;
}
// Numeri della guida, per la pagina del viaggio e per il rapporto
function drive(s) {
  const x = s.st, f = (y, d = 0) => y.toFixed(d).replace('.', ','), o = [], a = x.gLat && Math.max(Math.abs(x.gLat.min), Math.abs(x.gLat.max));
  if (x.spd) o.push(['Velocità massima', f(x.spd.max) + ' km/h']); if (x.hp) o.push(['Potenza massima stimata', f(x.hp.max) + ' CV']);
  if (x.gLon) o.push(['Accelerazione massima', f(Math.max(0, x.gLon.max), 2) + ' g'], ['Frenata massima', f(Math.max(0, -x.gLon.min), 2) + ' g']);
  if (a) o.push(['In curva, massimo', `${f(a, 2)} g, come una piega di ${f(lean(a))}°`]); if (a && s.turns) o.push(['Curve decise', `${s.turns.r} a destra, ${s.turns.l} a sinistra`]);
  if (x.slope) o.push(['Pendenza', `da ${f(x.slope.min, 1)} a ${f(x.slope.max, 1)}%`]); if (s.pulls) o.push(['Accelerazioni forti', '' + s.pulls.length], ['Frenate forti', '' + s.brakes.length], ["Frenate d'emergenza (oltre 0,6 g)", '' + s.brakes.filter(b => b.g >= .6).length], ["Frenate probabilmente fatte dall'auto", '' + s.brakes.filter(b => b.solo).length]);
  if (s.ev) o.push(['Possibili urti', '' + s.ev.filter(e => e.type === 'crash').length]);
  if (s.sails && x.spd && x.spd.max > 65) for (const d of s.sails.length ? [...new Set(s.sails.map(q => q.dna))] : [undefined]) { // uno per modalità DNA
    const l = s.sails.filter(q => q.dna === d), n = k => l.reduce((a, q) => a + q[k], 0), w = n('s'); o.push(['Veleggio' + (d === undefined ? '' : d === null ? ', DNA non letto' : ', DNA ' + DNA[d]), l.length ? `${l.length} volt${l.length > 1 ? 'e' : 'a'}, ${w < 90 ? f(w) + ' s' : f(w / 60, 1) + ' min'}, ${f(n('km'), 1)} km` : 'mai, sopra i 65 km/h']);
  }
  return o;
}
const num = (x, d) => x == null || !Number.isFinite(x) ? '' : (+x.toFixed(d === undefined ? (Math.abs(x) < 20 ? 2 : 0) : d)).toString();
const when = t => new Date(t * 1000).toLocaleString('it-IT', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'medium' });
// La centralina non registra data e ora di un guasto: si usa la prima volta che l'app ha visto il codice, e il tempo dall'avviamento.
function seen(x, sums) {
  const q = sums.flatMap(s => (s.ev || []).filter(e => e.type === 'dtc' && e.text.includes(x)).map(e => ({ t: e.t, old: /^Codice già/.test(e.text) || s.t0 == null || e.t - s.t0 < 30 }))).sort((a, b) => a.t - b.t)[0];
  return q ? `${q.old ? 'già presente' : 'comparso'} il ${when(q.t)}` : 'data non nota';
}
const PAST = { 'P061A/9660': '27/12/26 verso le 19:39, ricostruito dal log di Car Scanner di quel viaggio' }; // guasti precedenti all'app
const faultAt = (f, sums = []) => {
  const at = seen(f.dtc, sums), d = PAST[f.dtc + '/' + f.run] || (at.startsWith('comparso') && at.slice(12)), run = f.run == null ? '' : `${f.run >= 3600 ? Math.floor(f.run / 3600) + ' h ' : ''}${Math.floor(f.run % 3600 / 60)} min dopo l'avviamento`;
  return `Quando: ${d || 'data non registrata dalla centralina'}${run && ', ' + run}.`;
};
// Storico delle rigenerazioni in tutti i viaggi, in righe di testo: quelle viste dall'app, con i km del contatore della centralina quando c'è, e quelle che solo il contatore ha registrato.
function fapLog(sums) {
  const l = sums.filter(s => s.st).sort((a, b) => a.t0 - b.t0), out = [], add = (t, x) => out.push([t, `${when(t).split(',')[0]}: ${x}`]), n0 = x => num(x, 0); let last = null, cum = 0, at = null, read = null;
  for (const s of l) {
    const d = s.dpf, gaps = d ? [...d.gaps] : []; let blind = false;
    if (d && last !== null && d.first < last - 1) { add(s.t0, `avvenuta tra due letture, dopo almeno ${n0(last)} km`); at = cum; }
    for (const g of s.regens || []) {
      const p = cum + (g.km || 0), i = gaps.findIndex(q => Math.abs(q.t - g.t - (g.min || 0) * 60) < 900), q = i < 0 ? null : gaps.splice(i, 1)[0], half = g.cut ? ', interrotta' : g.lost ? ', fine non vista' : '';
      add(g.t, (q ? `dopo ${n0(q.km)} km` : d ? `dopo circa ${n0(d.last)} km` : at === null ? "la prima vista dall'app" : `dopo ${n0(p - at)} km registrati dall'app`) + half);
      if (!half) { at = p; blind = !q; }
    }
    for (const g of gaps) { add(g.t, `dopo ${n0(g.km)} km`); at = cum + g.at; }
    cum += s.km || 0; if (d) { last = d.last; read = { v: d.last, cum }; } if (blind) last = read = null; // il contatore non è stato riletto dopo la fine
  }
  const z = k => { for (let i = l.length - 1; i >= 0; i--) if (l[i].st[k]) return l[i].st[k].last; return null; }, a = z('aCnt'), b = z('aRegInt'), m = z('aRegKm'), k = read ? read.v + cum - read.cum : null;
  const e = [a !== null && `${n0(a)} in totale`, b !== null && `${n0(b)} interrotte`, m && `in media ogni ${n0(m)} km`, k !== null && `ultima ${n0(k)} km fa`].filter(Boolean);
  return [...(e.length ? ['Dalla centralina: ' + e.join(', ')] : []), ...out.sort((x, y) => y[0] - x[0]).slice(0, 15).map(x => x[1])];
}
function table(rows, from, to, step, keys) {
  const bins = new Map();
  for (const [t, k, v] of rows) {
    if (t < from || t > to || !keys.includes(k)) continue;
    const i = Math.floor((t - from) / step), b = bins.get(i) || bins.set(i, {}).get(i), c = b[k] || (b[k] = [0, 0, -Infinity]);
    c[3] = v; c[0]++; c[1] += v; if (v > c[2]) c[2] = v;
  }
  return ['s,' + keys.join(','), ...[...bins].sort((a, b) => a[0] - b[0]).map(([i, b]) => [Math.round(i * step), ...keys.map(k => b[k] ? WORD[k] ? WORD[k](k === 'brk' ? b[k][2] : b[k][3]) : k === 'gear' ? b[k][3] : num(k === 'maf' || k === 'boost' ? b[k][2] : b[k][1] / b[k][0]) : '')].join(','))].join('\n');
}
// Tutte le letture, per le domande fatte dopo: una riga per valore, solo i cambiamenti, tempi come decimi di secondo dalla voce precedente
function full(rows, t0) {
  const by = {}, pos = []; let p = 0;
  for (const [t, k, v, o] of expand(rows).rows) {
    const at = Math.round((t - t0) * 10); if (k === 'pos') { pos.push(at - p + ':' + v + '/' + o); p = at; continue; }
    if (!META[k]) continue; const b = by[k] = by[k] || { at: 0, l: [], see: new Set() }, x = +v.toFixed(Math.abs(v) < 100 ? 2 : 1); b.end = at; if (x === b.v) continue;
    b.l.push(at - b.at + ':' + x); b.at = at; b.v = x; if (WORD[k]) b.see.add(x);
  }
  return `\n\n# Dati completi del viaggio\nPer rispondere a domande su qualunque momento: se il file è lungo, leggi queste righe con un programma. Ogni riga è un valore: nome (unità), poi voci decimi:valore. I decimi di secondo si sommano: il primo parte da ${when(t0)}, ogni altro dalla voce precedente. Fra due voci il valore letto è rimasto uguale; "fine" è l'ultima lettura, in decimi dall'inizio.\n`
    + Object.keys(by).map(k => `${META[k][0]}${META[k][1] ? ' (' + META[k][1] + ')' : ''}${by[k].see.size ? ' [' + [...by[k].see].map(x => x + ' = ' + WORD[k](x)).join('; ') + ']' : ''}: ${by[k].l.join(' ')} fine ${by[k].end}`).join('\n') + (pos.length ? '\nPosizione (latitudine/longitudine): ' + pos.join(' ') : '');
}
// Una riga per ogni valore che non sta nell'andamento
function tracks(rows, t0, not) {
  const by = {}; for (const [t, k, v] of rows) if (META[k] && typeof v === 'number' && !not.includes(k)) { const l = by[k] = by[k] || [], e = l[l.length - 1]; if (!e || num(e[1]) !== num(v)) l.push([t, v]); }
  return Object.entries(by).map(([k, l]) => {
    const n = l.length, keep = new Set(Array.from({ length: Math.min(38, n) }, (_, i) => n > 38 ? Math.round(i * (n - 1) / 37) : i)); let a = 0, b = 0; l.forEach((x, i) => { if (x[1] < l[a][1]) a = i; if (x[1] > l[b][1]) b = i; }); keep.add(a).add(b);
    return META[k][0] + (META[k][1] ? ' ' + META[k][1] : '') + ': ' + [...keep].sort((x, y) => x - y).map(i => num(l[i][0] - t0, 0) + ':' + (WORD[k] ? WORD[k](l[i][1]) : num(l[i][1]))).join(' ');
  }).join('\n');
}
// Testo compatto per Claude: numeri già riassunti, mai valori inventati al posto dei mancanti.
// Pedale dell'acceleratore a riposo: il minimo del viaggio (circa 20%)
const rest = rows => rows.reduce((a, r) => r[1] === 'ped' ? Math.min(a, r[2]) : a, 25);
// Percorso per il rapporto: al massimo 600 punti, partenza e arrivo sempre compresi. Quota, velocità, pedale e cambio sono gli ultimi letti; g è il valore più forte dal punto precedente.
function route(rows, t0) {
  const tot = rows.filter(r => r[1] === 'pos').length, n = Math.min(600, tot), keep = new Set(Array.from({ length: n }, (_, i) => n > 1 ? Math.round(i * (tot - 1) / (n - 1)) : 0)), out = [], v = {}, at = {}, up = rest(rows) + 2; let i = 0;
  for (const [t, k, x, y] of rows) {
    if (k === 'gLon' || k === 'gLat') { if (v[k] === undefined || Math.abs(x) > Math.abs(v[k])) v[k] = x; if (k === 'gLon' && x < -.15 && v.ped <= up && t - at.ped < 3) v.slow = 1; }
    else if (k === 'brk') v.brk = Math.max(x, v.brk || 0);
    else if (k !== 'pos') { v[k] = x; at[k] = t; }
    else if (keep.has(i++)) {
      const f = (k, d) => v[k] === undefined ? '' : v[k].toFixed(d), brk = v.brk ? 'sì' : v.slow ? 'probabile' : v.brk === 0 ? 'no' : '', gear = t - at.gearR < 2 ? WORD.gearR(v.gearR) : t - at.gear < 2 ? v.gear + '~' : '';
      out.push([Math.round(t - t0), x.toFixed(5), y.toFixed(5), f('alt', 0), f('spd', 0), f('gLon', 2), f('gLat', 2), t - at.ped < 3 ? f('ped', 0) : '', brk, gear, v.man === undefined ? '' : WORD.man(v.man)].join(',')); for (const k of ['gLon', 'gLat', 'brk', 'slow']) delete v[k];
    }
  }
  return out;
}
// Disegno del percorso senza mappe né rete: nord in alto, verde = acceleratore premuto, rosso = freno o rallentamento forte, grigio = il resto
function sketch(rows, t0) {
  const p = route(rows, t0).map(x => x.split(',')), up = rest(rows) + 2; if (p.length < 2) return '';
  const la = p.map(x => +x[1]), lo = p.map(x => +x[2]), c = Math.cos(la[0] * Math.PI / 180), a = Math.max(...la), o = Math.min(...lo), w = (Math.max(...lo) - o) * c, h = a - Math.min(...la), k = 300 / Math.max(w, h, 2e-4), X = i => (20 + (lo[i] - o) * c * k).toFixed(1), Y = i => (20 + (a - la[i]) * k).toFixed(1);
  const col = x => /sì|prob/.test(x[8]) ? '--red' : x[7] !== '' && +x[7] > up ? '--ok' : '--dim'; let g = '', from = 0;
  for (let i = 1; i < p.length; i++) if (i === p.length - 1 || col(p[i + 1]) !== col(p[i])) { g += `<polyline points="${p.slice(from, i + 1).map((_, j) => X(from + j) + ',' + Y(from + j)).join(' ')}" fill="none" style="stroke:var(${col(p[i])})" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`; from = i; }
  const W = Math.max(150, w * k + 40), H = h * k + 40, e = p.length - 1, dot = (i, t, d) => `<circle cx="${X(i)}" cy="${Y(i)}" r="6" style="fill:var(--txt)"/><text x="${+X(i) > W / 2 ? +X(i) - 11 : +X(i) + 11}" y="${+Y(i) + d}" text-anchor="${+X(i) > W / 2 ? 'end' : 'start'}">${t}</text>`;
  return `<svg viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" style="max-height:60vh" role="img" aria-label="Percorso, nord in alto">${g}${dot(0, 'Partenza', -6)}${dot(e, 'Arrivo', 16)}</svg>`;
}
function report(trip, rows, others) {
  others = (others || []).filter(o => o.sum && o.sum.st);   rows = expand(rows).rows; const s = trip.sum, dur = s.t1 - s.t0, L = [];
  L.push("Sei il mio meccanico di fiducia. Analizza questo viaggio della mia Alfa Giulia 2.2 diesel 150 CV automatica del 2017 con mappa Stage 1 (al banco 215,8 CV e 556,9 Nm). Rispondi in italiano: 1) stato in una riga; 2) errori e anomalie, distinguendo fatti e ipotesi; 3) rigenerazioni FAP; 4) differenze dai viaggi precedenti; 5) cosa controllare. Se un dato manca, dillo e non stimarlo.");
  L.push(`\n# Viaggio ${when(s.t0 === null ? (trip.id || 0) / 1000 : s.t0)}${trip.src === 'demo' ? ' — SIMULAZIONE, dati inventati' : ''}\nDurata ${num(dur / 60, 0)} min, ${num(s.km, 1)} km, ${s.n} letture`);
  const c = s.codes;
  L.push('\n# Codici\n' + (c ? `Spia: ${c.mil === undefined ? 'non letta' : c.mil ? 'ACCESA' : 'spenta'}. Confermati: ${c.unread ? 'non letti' : c.stored.join(' ') || 'nessuno'}. In attesa: ${c.pending.join(' ') || 'nessuno'}. Permanenti: ${c.permanent.join(' ') || 'nessuno o non letti'}` : 'Non letti in questo viaggio'));
  if (c) for (const x of new Set([...c.stored, ...c.pending, ...c.permanent])) L.push(`${x}, visto dall'app: ${seen(x, [...(others || []).map(o => o.sum), s])}`);
  if (c && c.ready) L.push(`Autodiagnosi completate: ${c.ready.ok.join(', ') || 'nessuna'}. Non completate: ${c.ready.no.join(', ') || 'nessuna'}`);
  if (s.missing && s.missing.length) L.push('Non forniti dalla centralina (non dedurli): ' + s.missing.filter(x => !(x === 'Temperatura olio' && s.st.oil) && !(x === 'Aria esterna' && s.st.amb)).join(', '));
  if (s.alfa) { // risposte grezze raggruppate: servono a capire se la centralina rifiuta o non sente
    const by = {}; for (const d in s.alfa.nak) (by[s.alfa.nak[d] || 'vuota'] = by[s.alfa.nak[d] || 'vuota'] || []).push(d);
    L.push(`Valori Alfa: indirizzo diretto alla centralina ${s.alfa.phys ? 'accettato' : s.alfa.mix || (s.alfa.tries && s.alfa.tries[1]) ? 'accettato solo per i valori Alfa' : 'NON accettato'}, protocollo ${s.alfa.proto || 'non noto'}${(s.alfa.why || []).length ? ' (' + s.alfa.why.join('; ') + ')' : ''}, letti ${Object.keys(s.st).filter(k => META[k][2] === 1).length} su ${Object.keys(ALFA).length}${s.alfa.tries ? `; richieste al motore ${s.alfa.tries[0]}, con risposta ${s.alfa.tries[1]}` : ''}` + (s.alfa.tm && s.alfa.tm.hint[1] ? `\nRichieste con numero di risposte: ${num(s.alfa.tm.hint[0] / s.alfa.tm.hint[1], 0)} ms, normali ${num(s.alfa.tm.plain[0] / s.alfa.tm.plain[1], 0)} ms${s.alfa.tm.off ? '; disattivate dopo due vuoti' : ''}` : '') + Object.keys(by).map(a => `\nRisposta "${a}" a: ${by[a].join(' ')}`).join(''));
  }
  if (s.units) L.push(`\n# Altre centraline (servizio 19), lette il ${when(s.units.t)}\n` + s.units.l.filter(x => UNITS[x.u]).map(x => `${UNITS[x.u]}: ${x.ok && !x.l.length ? 'nessun codice' : unitText(x).join('; ')}`).join('\n') + '\nNessun codice non vuol dire che un componente funzioni: un fusibile o un filamento interrotto può non essere segnalato.');
  if (s.load) L.push('\n# Prova elettrica da fermo\n' + loadText(s.load));
  if (s.meteo && s.meteo.length) L.push('\n# Meteo (Open-Meteo, zona)\n' + s.meteo.map(x => `+${num((x.t - s.t0) / 60, 0)} min: ${x.text}`).join('\n'));
  if (s.st.alt) L.push(`\n# Quota GPS\nDa ${num(s.st.alt.min, 0)} a ${num(s.st.alt.max, 0)} m s.l.m., salita totale circa ${num(s.up, 0)} m`);
  if (s.freeze) L.push('\n# Freeze frame ' + s.freeze.dtc + '\n' + faultAt(s.freeze, [...(others || []).map(o => o.sum), s]) + '\n' + Object.keys(s.freeze).filter(k => META[k]).map(k => `${META[k][0]}: ${num(s.freeze[k])} ${META[k][1]}`).join('\n'));
  const fl = fapLog(trip.src === 'demo' ? [s] : [...(others || []).map(o => o.sum), s]); if (fl.length) L.push('\n# Storico rigenerazioni FAP\n' + fl.join('\n'));
  L.push('\n# Guida\nPendenza e g in curva: stime dal GPS.\n' + drive(s).map(x => x.join(': ')).join('\n'));
  if (trip.src !== 'demo' && s.km > 3) { const h = health([...(others || []).map(o => o.sum), s]); if (h.length) L.push('\n# Confronto con i viaggi precedenti\n' + h.map(x => x.text).join('\n')); }
  L.push('\n# Eventi\n' + (s.ev.map(e => `${when(e.t)} (+${num((e.t - s.t0) / 60, 1)} min): ${e.text}`).join('\n') || 'Nessuno'));
  const wk = Object.keys(WORD).filter(k => s.st[k]); if (wk.length) L.push("\n# Messaggi dell'auto (posizioni trovate su GitHub, da verificare)\n" + wk.map(k => `${META[k][0]}: ultimo ${WORD[k](s.st[k].last)}${k === 'wdw' || k === 'ac' || k === 'brk' || k === 'man' ? `, ${WORD[k](1)} nel ${num(s.st[k].sum / s.st[k].n * 100, 0)}% delle letture` : ''} (${s.st[k].n})`).join('\n'));
  L.push('\n# Valori: minimo / media / massimo (n letture)\nPotenza = massa aria × 1,2, stima. Turbo da PID standard: satura a circa 1,55 bar. Valori Alfa richiesti e misurati: letti a qualche secondo di distanza, confrontabili solo a regime stabile.' + '\n' + Object.keys(s.st).filter(k => k !== 'dna' && k !== 'gear' && !WORD[k]).map(k => { const x = s.st[k]; return `${META[k][0]}${META[k][2] ? ' [formula non verificata]' : ''}: ${num(x.min)} / ${num(x.sum / x.n)} / ${num(x.max)} ${META[k][1]} (${x.n})`; }).join('\n'));
  if (others && others.length) L.push('\n# Viaggi precedenti\ndata, km, aria max g/s, liquido max, rail max, FAP max, rigenerazioni, codici\n' + others.slice(0, 10).map(o => { const q = o.sum, m = k => q.st[k] ? num(q.st[k].max, 0) : ''; return [when(q.t0).replace(',', ''), num(q.km, 0), m('maf'), m('cool'), m('rail'), m('dpfIn'), q.regens.length, q.codes ? [...q.codes.stored, ...q.codes.pending].join(' ') || 'nessuno' : 'non letti'].join(', '); }).join('\n'));
  if (trip.lean) { L.push('\n# Andamento\nCancellato: viaggio di oltre 30 giorni fa, resta il riassunto.'); return L.join('\n'); }
  const keys = ['rpm', 'spd', 'maf', 'boost', 'load', 'rail', 'cool', 'dpfIn', 'volt', 'alt', 'slope', 'gLon', 'ped', 'brk', 'gear', 'gearR', 'man', 'nm', 'bst'].filter(k => s.st[k]), step = Math.max(5, Math.ceil(dur / 200));
  const pd = rows.filter(r => r[1] === 'ped'), r0 = rest(rows); if (pd.length) L.push(`\n# Pedali e cambio\nAcceleratore premuto nel ${num(pd.filter(r => r[2] > r0 + 2).length / pd.length * 100, 0)}% delle letture (a riposo segna ${num(r0, 0)}%). Nell'andamento: ped = acceleratore %, brk = pedale freno, gear = marcia stimata da giri e velocità, gearR = marcia letta, man = cambio automatico o manuale. nm = coppia dichiarata dal motore e bst = turbo letto dall'auto, senza il limite di 1,55 bar (con una mappa la coppia dichiarata può non essere quella vera). Freno, gearR, man, nm e bst sono letti ogni 10-20 s: negli intervalli non si sa.`);
  L.push(`\n# Andamento, un punto ogni ${step} s (aria e turbo: massimo; freno: premuto almeno una volta; marcia e cambio: ultimo valore; altri: media)\n` + table(rows, s.t0, s.t1, step, keys));
  const more = tracks(rows, s.t0, keys); if (more) L.push('\n# Tutti gli altri valori nel tempo (secondi:valore, solo i cambiamenti, al massimo 40 punti ciascuno con minimo e massimo compresi)\n' + more);
  const way = route(rows, s.t0); L.push('\n# Percorso GPS\n' + (way.length ? `Da usare se chiedo una mappa o il profilo di quota: la prima riga è la partenza, l'ultima l'arrivo. I secondi sono gli stessi dell'andamento.\ng: il valore più forte dal punto precedente; g lungo + accelera, - frena; g curva + a destra, stima dal GPS. Acceleratore in %, a riposo ${num(rest(rows), 0)}. Freno: sì/no letto dall'auto (un controllo ogni 10-20 s); probabile = rallentamento oltre 0,15 g senza acceleratore, pedale o ACC; vuoto = non controllato. Marcia: con ~ è stimata da giri e velocità. Cambio: ultimo valore letto.\ns,lat,lon,quota m,km/h,g lungo,g curva,acceleratore,freno,marcia,cambio\n` + way.join('\n') : 'Nessuna posizione registrata.'));
  for (const e of s.ev.filter(e => e.sev === 2).slice(0, 3)) L.push(`\n# Scatola nera: 2 min prima e 1 dopo "${e.text}" (evento a 120 s)\n` + table(rows, e.t - 120, e.t + 60, 2, [...keys, ...['aGear', 'aBoostR', 'aBoost', 'aTurR', 'aTur', 'aRailR', 'aRail'].filter(k => s.st[k])]));
  return L.join('\n');
}

// Log CSV di Car Scanner -> righe [t, chiave, valore]
const CS = [['Giri motore x1000', null], ['Giri motore', 'rpm'], ['Velocità veicolo', 'spd'], ['Velocit� veicolo', 'spd'], ['Carico del motore calcolato', 'load'], ["Flusso di massa d'aria", 'maf'], ["Pressione assoluta del collettore d'immissione", 'map'], ['Pressione barometrica', 'baro'], ['Press. rampa carb.', 'rail', .01], ['Temperatura liquido raffreddamento motore', 'cool'], ["Temperatura d'aria aspirata", 'iat'], ['Filtro particolato bancata 1 sensore di temperatura in ingresso', 'dpfIn'], ['Filtro particolato bancata 1 sensore di temperatura in uscita', 'dpfOut'], ['Voltaggio del modulo di controllo', 'volt'], ['Ciclo EGR comandato', 'egr'], ['Errore EGR', 'egrErr'], ['Sonda ossigeno 1 (a banda larga) Rapporto equivalente aria/carburante', 'lam'], ['Posizione D pedale acceleratore', 'ped'], ['Turbocompressore A Temperatura di ingresso della turbina', 'turIn'], ['Livello carburante (%)', 'fuel'], ['Distanza percorsa con spia avaria motore', 'kmMil'], ['Distanza percorsa dalla pulizia dei codici errore', 'kmClr'], ['Altitudine (GPS)', 'alt']];
function importCsv(text, startMs) {
  const rows = []; let t0 = null, day = 0, pt = 0;
  for (const l of text.split(/\r?\n/).slice(1)) {
    const p = l.split(';').map(x => x.replace(/^"|"$/g, '').replace(/^(-?\d+),(\d+)$/, '$1.$2')); if (p.length < 3 || p[2] === '') continue;
    const m = CS.find(x => p[1].startsWith(x[0])); if (!m || !m[1]) continue;
    let t = +p[0], v = +p[2] * (m[2] || 1); if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    if (t + 43200 < pt) day += 86400; pt = t; t += day; // passata la mezzanotte
    if (t0 === null) t0 = t; rows.push([startMs / 1000 + t - t0, m[1], v]);
  }
  return rows.sort((a, b) => a[0] - b[0]);
}

// Auto simulata: risponde come un ELM327 vero, multi-frame compreso.
class FakeCar {
  constructor(speed = 1) { this.speed = speed; this.t = 0; this.log = []; this.single = false; }
  state() {
    const t = this.t, s = Math.sin, go = Math.min(1, Math.max(0, (t - 8) / 25)), push = Math.max(0, Math.min(1, (t - 95) / 7, (131 - t) / 7)), spd = go * (95 + 12 * s(t / 9)) + push * 60;
    const rpm = spd < 3 ? 830 : 1250 + spd * 9 + push * 1300, load = spd < 3 ? 22 : 45 + 15 * s(t / 5) + push * 55, re = t > 40 && t < 85;
    const dpf = re ? Math.min(628, 280 + (t - 40) * 40) : t >= 85 ? Math.max(290, 628 - (t - 85) * 30) : 150 + go * 130;
    return { '04': [Math.min(255, load * 2.55)], '05': [Math.min(92, 60 + t) + 40], '0B': [Math.min(255, 100 + go * 60 + push * 150)], '0C': [rpm * 4], '0D': [spd], '0F': [58], '10': [(rpm / 95 * (1 + push * 3.4)) * 100], '11': [200], '1F': [t], '21': [t > 118 ? 1 : 0], '23': [(400 + load * 14) * 10], '2C': [60], '2D': [128], '2F': [150], '30': [255], '31': [21300], '33': [100], '34': [(1.3 - push * .1) * 32768, 32768], '42': [14100 + 200 * s(t / 7)], '46': [52], '49': [50 + load], '4A': [50 + load], '4C': [200], '5C': [Math.min(100, 50 + t) + 40], '75': [12, 60, 60, (dpf + 90) * 10, (dpf + 40) * 10], '7C': [3, dpf * 10 + 400, (dpf - 25) * 10 + 400, 0, 0], '77': [1, 80, 0, 0, 0] };
  }
  nm() { return Math.round(this.state()['04'][0] * 1.8); }
  enc(p) { // i valori a due byte sono quelli che completano la lunghezza del PID
    const v = this.state()[p], len = PIDS[p][0]; let wide = len - v.length;
    return v.map((x, i) => { x = Math.max(0, Math.round(x)); const two = p === '34' ? true : p === '75' ? i > 2 : p === '7C' ? i > 0 : wide > 0; return two ? hx(x >> 8 & 255) + hx(x & 255) : hx(Math.min(255, x)); }).join('');
  }
  wrap(h) { if (h.length <= 14) return h + '\r'; let o = hx(h.length / 2).padStart(3, '0') + '\r0:' + h.slice(0, 12) + '\r'; for (let i = 12, n = 1; i < h.length; i += 14, n++) o += (n % 16).toString(16).toUpperCase() + ':' + h.slice(i, i + 14).padEnd(14, '0') + '\r'; return o; }
  async send(c) {
    this.log.push(c); this.t += .06 * this.speed; await new Promise(r => setTimeout(r, this.speed > 20 ? 0 : 60 / this.speed * Math.min(this.speed, 4)));
    return this.reply(c) + '\r>';
  }
  async listen(ok) { const b = [8, 1 | (this.t % 120 > 60 ? 8 : 0), 0x76, 0x88, 0, 4, 7]; const id = (this.cra || '').slice(5), w = ['0FA', '0FB', '101', '107', '0FE', '0DE', '1F7', '2EF', '192'].includes(id) ? .05 : .5; this.t += w * this.speed; await new Promise(r => setTimeout(r, this.speed > 20 ? 0 : w * 1000 / this.speed)); if (BUS[id]) { const v = Math.round(Math.min(95, 20 + this.t)) + 40, m = id + { '4B2': 'A048' + hx(v >> 2) + hx((v & 3) << 6) + '00', '5AE': '00000000' + '00' + (this.t > 40 && this.t < 85 ? '08' : '00') + '0000', '73C': '00000000000000' + (this.t > 30 && this.t < 90 ? '20' : '10'), '41A': '00D200009CE00000', '101': seal([0, 0, 0, 0, 0, 0, 0]), '0FB': seal([0, 0, (500 + this.nm()) >> 4 & 127, (500 + this.nm() & 15) << 4, 0, 0, 0]), '107': seal([0, 0, 0, 0, 0, 0, 0]), '0FE': seal([0x80, 0x08, 0, 0x80, 0, 0, 0]), '0DE': seal([0x1C, 0x20, 0, 0, 0]), '1F7': seal([0, 0, 0, 0, 6, 0, 0]), '256': '2000000000000000', '0FA': seal([this.t % 60 > 40 ? 0x8C : 0x80, 0, 0, 0, 0, 0, 0]), '2EF': (this.t > 20 ? '4F' : 'FF') + '0000' + hx(this.nm() >> 3 & 127) + '00000000', '192': seal([this.t > 60 && this.t < 120 ? 0xC1 : 0x41, 0, 0, 0]), '4B1': '00' + (this.t < 60 ? '08' : '00') + '000020000000' }[id] + '\r'; return m + m + m + '>'; } const x = '384' + [...b, crc8(b)].map(hx).join('') + '\r'; return ok(x) ? x + '>' : '>'; }
  reply(c) {
    if (c === '19020D') return /40F1$/.test(this.head) ? '00B\r0:59027F904813\r1:09D12387010000\r' : /(18|60)F1$/.test(this.head) ? '59027F\r' : 'NO DATA\r'; if (c === '2204FE') return '6204FE7D\r'; if (/^22.*C7F1$/.test(c + this.head)) { const i = +c.slice(5) || 0; return c.startsWith('2231D') ? '62' + c.slice(2) + '09' + hx(0x60 + i * 8) + '\r' : '62' + c.slice(2) + '01020304' + hx(70 + i) + '\r'; } if (c === '220101') return '620101030D40\r'; if (c === '222807') return '62280700C8\r'; if (c === '221009') return '6210090050\r'; if (c === '221004') return '6210048D\r'; if (c === '221005') return 'NO DATA\r'; if (c.startsWith('ATSH')) this.head = c; if (c.startsWith('ATCRA')) this.cra = c;
    if (/^(01|22)/.test(c) && c.length % 2) c = c.slice(0, -1); // cifra in coda: numero di risposte
    const bad = this.t > 118;
    if (c === 'ATZ') return '\r\rELM327 v2.2\r'; if (c.startsWith('AT')) return 'OK\r';
    if (c === '03') return bad ? '4301061A\r' : '4300\r'; if (c === '07') return '4700\r'; if (c === '0A') return 'NO DATA\r';
    if (c === '020200') return bad ? '420200061A\r' : '4202000000\r';
    if (c.startsWith('22')) { const r = { '18E4': '0BB8', '3807': this.t > 85 ? '00000A' : '000B54', '380B': this.t > 40 && this.t < 85 ? '8000' : '0000', '18A4': '01F4' }[c.slice(2)]; return r ? '62' + c.slice(2) + r + '\r' : '7F2231\r'; }
    if (c.startsWith('02')) { const p = c.slice(2, 4); return PIDS[p] && p !== '75' ? this.wrap('42' + p + '00' + this.enc(p)) : 'NO DATA\r'; }
    const ps = c.slice(2).match(/../g);
    if (ps[0] === '01') return '4101' + (bad ? '81' : '00') + '6BA000\r';
    if (parseInt(ps[0], 16) % 32 === 0) { const base = parseInt(ps[0], 16), b = [0, 0, 0, 0]; for (const p in PIDS) { const n = parseInt(p, 16) - base - 1; if (n >= 0 && n < 32) b[n >> 3] |= 128 >> (n & 7); } if (base < 0x60) b[3] |= 1; return '41' + ps[0] + b.map(hx).join('') + '\r'; }
    if (this.single && ps.length > 1) return 'NO DATA\r';
    return this.wrap('41' + ps.map(p => p + this.enc(p)).join(''));
  }
}
// Punti [km o minuti, quota] per il grafico
function profile(rows, key = 'alt', max = 300) {
  let km = 0, ls = null; const p = [], useKm = rows.some(r => r[1] === 'spd'), t0 = rows.length ? rows[0][0] : 0;
  for (const [t, k, v] of rows) {
    if (k === 'spd') { if (ls && t - ls[0] < 10) km += (v + ls[1]) / 2 * (t - ls[0]) / 3600; ls = [t, v]; }
    if (k === key) p.push([useKm ? km : (t - t0) / 60, v]);
  }
  const n = Math.ceil(p.length / max) || 1; return { unit: useKm ? 'km' : 'min', p: key === 'alt' ? p.filter((_, i) => i % n === 0 || i === p.length - 1) : Array.from({ length: Math.ceil(p.length / n) }, (_, i) => { const q = p.slice(i * n, i * n + n), f = g => q.reduce((a, b) => g(b[1], a[1]) ? b : a), a = f((x, y) => x < y), b = f((x, y) => x > y); return a === b ? [a] : q.indexOf(a) < q.indexOf(b) ? [a, b] : [b, a]; }).flat() }; // restano i picchi, in alto e in basso
}
const WMO = c => c === 0 ? 'sereno' : c <= 2 ? 'poco nuvoloso' : c === 3 ? 'coperto' : c <= 48 ? 'nebbia' : c <= 57 ? 'pioviggine' : c <= 67 ? 'pioggia' : c <= 77 ? 'neve' : c <= 82 ? 'rovesci' : c <= 86 ? 'rovesci di neve' : 'temporale';
G.Core = { full, sketch, Alt, Gforce, Turn, lean, expand, health, drive, gpx, profile, WMO, recap, heard, WORD, human, outside, ready, PIDS, ALFA, META, allowed, parse, decode, dtcs, dna384, DNA, RULES, UNITS, unitText, loadTest, loadText, Session, Monitor, report, fapLog, seen, faultAt, importCsv, FakeCar, when, num };
})(typeof window === 'undefined' ? module.exports : window);
