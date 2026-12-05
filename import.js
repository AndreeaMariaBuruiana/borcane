/* Categorii + citirea extraselor PDF Banca Transilvania, totul in browser (nimic nu pleaca de pe telefon). */

export const CATEGORIES = [
  { id: 'mancare', name: 'Mancare in oras', short: 'M', color: 'var(--j5)' },
  { id: 'livrari', name: 'Livrari', short: 'L', color: '#D9776A' },
  { id: 'supermarket', name: 'Supermarket', short: 'S', color: 'var(--j1)' },
  { id: 'transport', name: 'Transport', short: 'T', color: 'var(--j2)' },
  { id: 'cumparaturi', name: 'Cumparaturi', short: 'C', color: 'var(--j4)' },
  { id: 'distractie', name: 'Distractie & calatorii', short: 'D', color: 'var(--j3)' },
  { id: 'locuinta', name: 'Chirie & facturi', short: 'F', color: '#8C7B6B' },
  { id: 'sanatate', name: 'Sanatate', short: '+', color: '#5FA8A0' },
  { id: 'altele', name: 'Altele', short: '·', color: 'var(--j6)' },
];

const RULES = [
  ['livrari', /GLOVO|Bolt Services|BOLT ?FOOD|TAZZ|FOODPANDA/i],
  ['distractie', /ELECTRICITY PROJECT|ENTERTIX|BILETERIA|IABILET|EVENTBOOK|CINEMA|BOOKING|AIRBNB|WIZZ|RYANAIR|TAROM|FLIX ?BUS|OBILET|BEER WALL|NETFLIX|SPOTIFY|STEAM/i],
  ['supermarket', /LIDL|PROFI|MEGA ?IMAGE|CARREFOUR|PENNY|KAUFLAND|AUCHAN|PANEMAR|ANNABELLA|MINI ?SHOP|MARKET/i],
  ['transport', /BOLT|UBER|UBR\*|CTP|AMPARCAT|PARCARE|\bMOL\b|OMV|ROMPETROL|PETROM|LUKOIL|CFR|METROREX|24PAY/i],
  ['sanatate', /FARMACI|CATENA|HELP NET|DONA|SENSIBLU|DR\.? MAX|VIAFARM|REGINA MARIA|MEDLIFE|SANADOR|OPTIC|NOAVIDET/i],
  ['mancare', /KFC|MCD|MC ?DONALD|TACO|RESTAURANT|BISTRO|BURGER|KEBAB|SHAORMA|PITA|PIZZ|COFFEE|CAFE|CAFEA|BAKE|PATISER|GELATO|STARBUCKS|5 ?TO ?GO|SUSHI|FOOD|LATTE|VENDING|TERASA|GOURMET/i],
  ['cumparaturi', /UNIQLO|ZALANDO|ZARA|BERSHKA|STRADIVARIUS|PULL ?BEAR|H ?& ?M|PEPCO|\bSET\b|ALTEX|EMAG|PAYU|DM ?FILIALA|\bDM\b|NOTINO|DOUGLAS|SEPHORA|IKEA|DEDEMAN|DECATHLON|TEMU|SHEIN|FLOR/i],
  ['locuinta', /E-BLOC|DIGI|ORANGE|VODAFONE|TELEKOM|ENEL|ELECTRICA|E\.ON|EON|HIDRO|GROUPAMA|PAYPOINT|ANTHROPIC|CHIRIE|CURENT|INTRETINERE/i],
];
// mesajul unui transfer catre o persoana
const P2P_RULES = [
  ['locuinta', /curent|chirie|intretinere|factur/i],
  ['mancare', /feeding|shaorma|sharom|sandwich|sendvis|cupcake|pizza|mancare|ceai|cafea|pranz|cina|bere/i],
  ['cumparaturi', /haine|brita|cadou/i],
  ['distractie', /zbor|bilet|film|concert|festival|cazare/i],
];

export function categorize(text) {
  if (!text) return null;
  for (const [c, rx] of RULES) if (rx.test(text)) return c;
  for (const [c, rx] of P2P_RULES) if (rx.test(text)) return c;
  return null;
}

/* ---------------- parser BT (port al scriptului folosit pentru analiza) ---------------- */
const TYPES = ['Plata la POS non-BT cu card VISA', 'Plata la POS non-BT cu card MASTERCARD', 'Plata la POS', 'P2P BTPay', 'Round Up', 'Incasare Instant',
  'Transfer intern - canal electronic', 'Schimb valutar - canal electronic', 'Retragere de numerar de la ATM BT', 'Retragere de numerar',
  'Plata OP intra - canal electronic', 'Plata OP inter - canal electronic', 'Incasare OP - canal electronic', 'Data entry carduri', 'Plata instant'];
const AMT = /^[\d,]+\.\d\d$/;
const num = s => parseFloat(s.replace(/,/g, ''));
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TYPE_RX = TYPES.map(t => [t, new RegExp('^' + reEsc(t) + '(?: ([\\d,]+\\.\\d\\d))?$')]);

function header(l) {
  const m = l.match(/^(\d{2}\/\d{2}\/\d{4}) (.*)$/);
  const d = m ? m[1] : null, rest = m ? m[2] : l;
  for (const [t, rx] of TYPE_RX) { const mm = rest.match(rx); if (mm) return [d, t, mm[1] ? num(mm[1]) : null]; }
  return [d, null, null];
}
const norm = s => s.replace(/- /g, '-').replace(/\s+/g, ' ').trim().toUpperCase();
function p2pParts(desc) {
  const m = desc.match(/card(?: \d+)? (.*?) catre (.*?) reprezentand\s*:?\s*([^;]*)/i);
  return m ? { from: norm(m[1]), to: norm(m[2]), msg: m[3].trim() } : null;
}
function priorDir(t, desc, owner) {
  if (t.startsWith('Plata') || t.startsWith('Retragere') || t === 'Round Up') return 'D';
  if (t.startsWith('Incasare')) return 'C';
  if (t === 'P2P BTPay' && owner) {
    const p = p2pParts(desc); if (!p) return null;
    if (p.from.includes(owner) && !p.to.includes(owner)) return 'D';
    if (p.to.includes(owner) && !p.from.includes(owner)) return 'C';
  }
  return null;
}
function* product(n) { for (let k = 0; k < (1 << n); k++) yield [...Array(n)].map((_, i) => (k >> i) & 1 ? 'C' : 'D'); }

export function parseLines(rawLines) {
  // scoate antetele de pagina
  const lines = []; let skip = true, owner = null;
  for (const l of rawLines) {
    if (!owner) { const o = l.match(/^(?:Titular|Client)\s*:?\s*(.+)$/i); if (o) owner = norm(o[1]).split(' ').slice(0, 2).join(' '); }
    if (l.includes('Data Descriere Debit Credit')) { skip = false; continue; }
    if (l.startsWith('BANCA TRANSILVANIA')) { skip = true; continue; }
    if (!skip) lines.push(l);
  }
  const days = {}, blocks = []; let day = null, cur = null;
  const push = () => { if (cur) blocks.push(cur); cur = null; };
  for (const l of lines) {
    const r = l.match(/^(\d{2}\/\d{2}\/\d{4}) RULAJ ZI ([\d,]+\.\d\d) ([\d,]+\.\d\d)/);
    if (r) { push(); (days[r[1]] ||= {}).rulaj = [num(r[2]), num(r[3])]; continue; }
    if (/^(Fonduri proprii|RULAJ|SOLD)/.test(l) || /^\d{2}\/\d{2}\/\d{4} (RULAJ|SOLD)/.test(l)) { push(); continue; }
    const [d, t, a0] = header(l);
    if (d) day = d;
    if (t) { push(); cur = { date: day, type: t, lines: [], amts: a0 != null ? [a0] : [] }; continue; }
    if (!cur) continue;
    if (AMT.test(l.trim())) cur.amts.push(num(l.trim())); else cur.lines.push(l);
  }
  push();
  // proprietarul: cel mai des nume care apare ca expeditor in P2P (daca nu e in antet)
  if (!owner) {
    const cnt = {};
    for (const b of blocks) if (b.type === 'P2P BTPay') { const p = p2pParts(b.lines.join(' ')); if (p) { cnt[p.from] = (cnt[p.from] || 0) + 1; cnt[p.to] = (cnt[p.to] || 0) + 1; } }
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (top) owner = top[0].split(' ').slice(0, 2).join(' ');
  }
  for (const b of blocks) {
    b.desc = b.lines.join(' ').replace(/\s+/g, ' ');
    b.amount = b.amts.length ? b.amts[b.amts.length - 1] : null;
    b.dir = priorDir(b.type, b.desc, owner);
    ((days[b.date] ||= {}).tx ||= []).push(b);
  }
  const out = [];
  for (const info of Object.values(days)) {
    const tx = info.tx || [], r = info.rulaj; if (!tx.length) continue;
    if (r && tx.every(t => t.amount != null)) {
      const ok = a => { let D = 0, C = 0; tx.forEach((t, i) => (a[i] === 'D' ? D += t.amount : C += t.amount)); return Math.abs(D - r[0]) < .015 && Math.abs(C - r[1]) < .015; };
      const unk = tx.map((t, i) => t.dir ? null : i).filter(i => i != null);
      let sol = null;
      if (unk.length <= 14) for (const c of product(unk.length)) { const a = tx.map(t => t.dir); unk.forEach((i, k) => a[i] = c[k]); if (ok(a)) { sol = a; break; } }
      if (!sol && tx.length <= 14) for (const c of product(tx.length)) if (ok(c)) { sol = c; break; }
      if (sol) tx.forEach((t, i) => t.dir = sol[i]);
    }
    for (const t of tx) if (t.amount != null) out.push({ date: t.date, type: t.type, desc: t.desc, amount: t.amount, dir: t.dir || 'D' });
  }
  return { owner, tx: out };
}

function merchantOf(t, owner) {
  const d = t.desc;
  if (t.type.startsWith('Plata la POS')) {
    const m = d.match(/(?:TID[: ]\s*\S+|MID \S+) (.*?) (?:RO|NL|EE|IE|BE|LU|GB|DE|FR|US|IT|ES|CY|ROM)\b/);
    let n = (m ? m[1] : d.slice(0, 40)).replace(/\b(SRL|S\.R\.L\.|S R L|SA|CLUJ-? ?NAPOCA|CLUJNAPOCA|BUCURESTI)\b/g, '').replace(/\s+/g, ' ').trim();
    if (/Bolt Services/i.test(d)) n = 'Bolt Food'; else if (/BOLT/i.test(d)) n = 'Bolt';
    return n.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).slice(0, 40) || 'Plata card';
  }
  if (t.type.startsWith('Retragere')) return 'Retragere numerar';
  const p = p2pParts(d);
  if (p) { const who = t.dir === 'D' ? p.to : p.from; return who.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()) + (p.msg ? ` · ${p.msg}` : ''); }
  const m = d.match(/;([A-Z][A-Za-z .-]{3,40});/);
  return m ? m[1].trim() : t.type;
}
const isInternal = (t, owner) => {
  if (t.type === 'Round Up' || t.type.startsWith('Transfer intern') || t.type.startsWith('Schimb valutar')) return true;
  if (/Revolut|Tradeville|BVB/i.test(t.desc)) return true;
  const p = t.type === 'P2P BTPay' && p2pParts(t.desc);
  return !!(p && owner && p.from.includes(owner) && p.to.includes(owner));
};
async function hashOf(t) {
  const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(`${t.date}|${t.amount}|${t.dir}|${t.desc}`));
  return [...new Uint8Array(b)].slice(0, 10).map(x => x.toString(16).padStart(2, '0')).join('');
}
const iso = d => { const [dd, mm, yy] = d.split('/'); return `${yy}-${mm}-${dd}`; };

export async function toRecords(parsed) {
  const expenses = [], incomes = [];
  for (const t of parsed.tx) {
    if (isInternal(t, parsed.owner)) continue;
    const who = merchantOf(t, parsed.owner), hash = await hashOf(t), date = iso(t.date);
    if (t.dir === 'C') {
      if (t.type === 'Data entry carduri') { expenses.push({ date, amount: -t.amount, merchant: 'Rambursare', cat: 'altele', method: 'card', hash }); continue; }
      incomes.push({ date, amount: t.amount, who, hash });
    } else {
      const p = p2pParts(t.desc);
      const cat = t.type.startsWith('Retragere') ? 'altele' : (p ? (categorize(p.msg) || 'altele') : (categorize(t.desc) || 'altele'));
      expenses.push({ date, amount: t.amount, merchant: who, cat, method: t.type.startsWith('Retragere') ? 'cash' : 'card', hash });
    }
  }
  return { expenses, incomes };
}

/* ---------------- PDF -> randuri de text (pdf.js, incarcat doar cand e nevoie) ---------------- */
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
export async function pdfLines(buf) {
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
  const doc = await pdfjs.getDocument({ data: buf }).promise, out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    let line = '', y = null;
    for (const it of tc.items) {
      const iy = it.transform ? Math.round(it.transform[5]) : y;
      if (y != null && iy != null && Math.abs(iy - y) > 2 && line.trim()) { out.push(line.replace(/\s+/g, ' ').trim()); line = ''; }
      line += (line && it.str && !line.endsWith(' ') ? ' ' : '') + it.str; y = iy;
      if (it.hasEOL && line.trim()) { out.push(line.replace(/\s+/g, ' ').trim()); line = ''; }
    }
    if (line.trim()) out.push(line.replace(/\s+/g, ' ').trim());
  }
  return out;
}
export async function importStatement(file) {
  const lines = await pdfLines(new Uint8Array(await file.arrayBuffer()));
  const parsed = parseLines(lines);
  if (!parsed.tx.length) throw new Error('nu am gasit tranzactii (e un extras BT?)');
  return toRecords(parsed);
}
