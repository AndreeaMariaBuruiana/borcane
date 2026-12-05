/* Borcane — buget pe saptamani, borcane si sedinte. Datele stau doar pe telefon (localStorage). */
import { CATEGORIES, categorize, importStatement } from './import.js';

const KEY = 'borcane-v1';
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- date ---------------- */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const weekStart = s => { const d = parse(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); };
const monthKey = s => s.slice(0, 7);
const daysInMonth = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
const ZILE = ['luni', 'marti', 'miercuri', 'joi', 'vineri', 'sambata', 'duminica'];
const ZS = ['L', 'Ma', 'Mi', 'J', 'V', 'S', 'D'];
const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const fmtDay = s => { const d = parse(s); return `${ZILE[(d.getDay() + 6) % 7]}, ${d.getDate()} ${LUNI[d.getMonth()]}`; };
const fmtShort = s => { const d = parse(s); return `${d.getDate()} ${LUNI[d.getMonth()].slice(0, 3)}`; };
const lei = (v, dec = 0) => `${(Math.round(v * 100) / 100).toLocaleString('ro-RO', { minimumFractionDigits: dec, maximumFractionDigits: dec })} lei`;
const sum = a => a.reduce((s, x) => s + (+x || 0), 0);

/* ---------------- stare ---------------- */
const DEFAULT = () => ({
  v: 1,
  settings: { theme: 'auto', name: '', allowance: { amount: 2500, day: 5 }, pluxee: { amount: 800, day: 1 } },
  jars: [
    { id: 'chelt', name: 'Cheltuieli saptamanale', weekly: 300, goal: 0, color: 'var(--j1)', kind: 'flex' },
    { id: 'invest', name: 'Investitii', weekly: 250, goal: 0, color: 'var(--j2)', kind: 'flex' },
    { id: 'urgenta', name: 'Fond de urgenta', weekly: 150, goal: 10000, color: 'var(--j3)', kind: 'flex' },
    { id: 'mari', name: 'Lucruri mari & calatorii', weekly: 100, goal: 0, color: 'var(--j4)', kind: 'flex' },
    { id: 'chirie', name: 'Chirie & facturi', weekly: 0, goal: 0, color: 'var(--j5)', kind: 'fixed' },
    { id: 'pluxee', name: 'Pluxee (supermarket)', weekly: 0, goal: 0, color: 'var(--j1)', kind: 'fixed' },
  ],
  students: [], series: [], sessions: [], incomes: [], expenses: [], moves: [], apSeen: [],
});
let S = load();
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v) return migrate(Object.assign(DEFAULT(), s)); } catch (e) { }
  return DEFAULT();
}
function migrate(s) {
  s.settings.pluxee ||= { amount: 800, day: 1 };
  s.apSeen ||= [];
  if (!s.jars.some(j => j.id === 'pluxee')) s.jars.push({ id: 'pluxee', name: 'Pluxee (supermarket)', weekly: 0, goal: 0, color: 'var(--j1)', kind: 'fixed' });
  for (const e of s.expenses) if (e.method === 'pluxee' && !e.history && !e.jar) e.jar = 'pluxee';
  return s;
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

/* ---------------- tema ---------------- */
function applyTheme() {
  const t = S.settings.theme, dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

/* ---------------- borcane ---------------- */
const flexJars = () => S.jars.filter(j => j.kind !== 'fixed');
const jarById = id => S.jars.find(j => j.id === id);
function jarBalance(id) {
  const inn = sum(S.incomes.map(i => (i.alloc || {})[id]));
  const out = sum(S.expenses.filter(e => e.jar === id).map(e => e.amount));
  const mv = sum(S.moves.map(m => (m.to === id ? m.amount : 0) - (m.from === id ? m.amount : 0)));
  return inn - out + mv;
}
const unallocated = () => jarBalance('liber');
function allocatedInWeek(id, ws) {
  return sum(S.incomes.filter(i => weekStart(i.date) === ws).map(i => (i.alloc || {})[id]))
    + sum(S.moves.filter(m => m.to === id && m.week === ws).map(m => m.amount));
}
/* impartire pe rand, dupa prioritate: umple tinta saptamanii fiecarui borcan, restul ramane "liber" */
function allocate(amount, date, skipId) {
  const ws = weekStart(date), alloc = {}; let rem = amount;
  for (const j of flexJars()) {
    if (rem <= 0) break;
    if (j.goal && jarBalance(j.id) >= j.goal) continue;
    const already = sum(S.incomes.filter(i => i.id !== skipId && weekStart(i.date) === ws).map(i => (i.alloc || {})[j.id]));
    let need = Math.max(0, (j.weekly || 0) - already);
    if (j.goal) need = Math.min(need, Math.max(0, j.goal - jarBalance(j.id)));
    const give = Math.min(rem, need);
    if (give > 0) { alloc[j.id] = give; rem -= give; }
  }
  if (rem > 0.004) alloc.liber = Math.round(rem * 100) / 100;
  return alloc;
}
const weeklyNeed = () => sum(flexJars().map(j => (j.goal && jarBalance(j.id) >= j.goal) ? 0 : j.weekly));

/* ---------------- sedinte ---------------- */
const studentById = id => S.students.find(s => s.id === id);
const COLORS = ['var(--j1)', 'var(--j2)', 'var(--j3)', 'var(--j4)', 'var(--j5)', 'var(--j6)'];
function materialize() {
  const horizon = addDays(today(), 70);
  for (const se of S.series) {
    if (se.paused) continue;
    let d = se.start;
    // prima aparitie in ziua din saptamana dorita
    while (((parse(d).getDay() + 6) % 7) !== se.weekday) d = addDays(d, 1);
    for (; d <= horizon && (!se.end || d <= se.end); d = addDays(d, 7)) {
      if (!S.sessions.some(x => x.seriesId === se.id && x.date === d))
        S.sessions.push({ id: uid(), studentId: se.studentId, date: d, time: se.time, price: se.price, method: se.method, status: 'planned', seriesId: se.id });
    }
  }
}
function payIncome(session, method, amount) {
  const date = session.date <= today() ? session.date : today();
  const inc = { id: uid(), date, amount, source: 'sedinta', sessionId: session.id, studentId: session.studentId, method };
  inc.alloc = allocate(amount, date);
  S.incomes.push(inc);
  session.status = 'paid'; session.method = method; session.paidAmount = amount;
  return inc;
}
function unpay(session) {
  S.incomes = S.incomes.filter(i => i.sessionId !== session.id);
}

/* ---------------- prognoza ---------------- */
const earnSources = i => i.source === 'sedinta' || (i.source === 'alt' && !i.history);
function forecast() {
  const t = today(), ws = weekStart(t), we = addDays(ws, 6), m = monthKey(t);
  const need = weeklyNeed();
  const wEarn = sum(S.incomes.filter(i => earnSources(i) && i.date >= ws && i.date <= we).map(i => i.amount));
  const wPlan = sum(S.sessions.filter(s => s.date >= ws && s.date <= we && (s.status === 'planned' || s.status === 'done')).map(s => s.price));
  const mNeed = need * daysInMonth(m) / 7;
  const mEarn = sum(S.incomes.filter(i => earnSources(i) && monthKey(i.date) === m).map(i => i.amount));
  const mPlan = sum(S.sessions.filter(s => monthKey(s.date) === m && (s.status === 'planned' || s.status === 'done')).map(s => s.price));
  const recent = S.sessions.filter(s => s.status === 'paid').slice(-20).map(s => s.paidAmount || s.price);
  const avg = recent.length ? sum(recent) / recent.length : (S.students.length ? sum(S.students.map(s => s.price)) / S.students.length : 150);
  return { ws, we, m, need, wEarn, wPlan, mNeed, mEarn, mPlan, avg };
}
function statusOf(earn, plan, need, avg, scope) {
  const gap = need - earn - plan, n = Math.max(1, Math.ceil(gap / Math.max(avg, 1)));
  if (need <= 0) return { cls: 'good', tag: 'Fara tinte', msg: 'Nu ai tinte setate la borcane.', sub: 'Pune sume pe saptamana in Setari ca sa-ti pot spune daca esti in grafic.' };
  if (earn >= need) return { cls: 'good', tag: 'Acoperit', msg: scope === 'luna' ? 'Luna asta ai facut deja suficienti bani pentru a acoperi borcanele.' : 'Saptamana asta ai acoperit deja toate borcanele.', sub: `Ai facut ${lei(earn)} din ${lei(need)}. Tot ce mai intra merge la "liber".` };
  if (earn + plan >= need) return { cls: 'good', tag: 'In grafic', msg: scope === 'luna' ? 'Luna asta faci suficienti bani pentru a acoperi borcanele.' : 'Esti in grafic saptamana asta.', sub: `Daca tii sedintele planificate (${lei(plan)}), acoperi ${lei(need)}. Ai deja ${lei(earn)}.` };
  return { cls: gap > need * .4 ? 'bad' : 'warn', tag: 'Sub tinta', msg: `${scope === 'luna' ? 'Luna asta' : 'Saptamana asta'} iti mai lipsesc ${lei(gap)}, adica cam ${n} ${n === 1 ? 'sedinta' : 'sedinte'}.`, sub: `Ai ${lei(earn)} incasat si ${lei(plan)} planificat, din ${lei(need)} cat cer borcanele.` };
}

/* ---------------- UI comun ---------------- */
let tab = 'acasa', calWeek = weekStart(today()), expMonth = monthKey(today()), homeScope = 'sapt';
const view = () => $('#view');
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Anuleaza</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('show'); };
  t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2600);
}
function openSheet(html, bind) {
  const w = $('#sheet-wrap'), s = $('#sheet');
  s.innerHTML = `<div class="grab"></div>${html}`; w.classList.add('show');
  w.onclick = e => { if (e.target === w) closeSheet(); };
  bind && bind(s);
}
function closeSheet() { $('#sheet-wrap').classList.remove('show'); }
const icon = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
};
function jarSVG(color, pct, id) {
  const lvl = 104 - Math.max(0, Math.min(1, pct)) * 80;
  return `<svg viewBox="0 0 80 110" aria-hidden="true">
    <defs><clipPath id="c-${id}"><path d="M18 26h44c4 0 6 3 6 7v62c0 6-4 10-10 10H22c-6 0-10-4-10-10V33c0-4 2-7 6-7z"/></clipPath></defs>
    <g clip-path="url(#c-${id})"><rect x="0" y="0" width="80" height="110" fill="color-mix(in srgb, ${color} 14%, transparent)"/>
      <path class="wave" d="M0 ${lvl} q12.5 -6 25 0 t25 0 t25 0 t25 0 t25 0 V110 H0z" fill="${color}"/></g>
    <path d="M18 26h44c4 0 6 3 6 7v62c0 6-4 10-10 10H22c-6 0-10-4-10-10V33c0-4 2-7 6-7z" fill="none" stroke="color-mix(in srgb, ${color} 70%, var(--text))" stroke-width="2.5"/>
    <rect x="20" y="13" width="40" height="11" rx="4" fill="color-mix(in srgb, ${color} 55%, var(--card))" stroke="color-mix(in srgb, ${color} 70%, var(--text))" stroke-width="2.5"/>
  </svg>`;
}
function render() {
  materialize(); applyTheme();
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ({ acasa: renderHome, calendar: renderCal, cheltuieli: renderExp, elevi: renderStudents, setari: renderSettings })[tab]();
  save();
}
document.querySelectorAll('#tabbar button').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); scrollTo(0, 0); });

/* ---------------- ACASA ---------------- */
function renderHome() {
  const f = forecast(), t = today();
  const sw = statusOf(f.wEarn, f.wPlan, f.need, f.avg, 'sapt');
  const sm = statusOf(f.mEarn, f.mPlan, f.mNeed, f.avg, 'luna');
  const st = homeScope === 'sapt' ? sw : sm;
  const [earn, plan, need] = homeScope === 'sapt' ? [f.wEarn, f.wPlan, f.need] : [f.mEarn, f.mPlan, f.mNeed];
  const sc = Math.max(need, earn + plan, 1);
  const upcoming = S.sessions.filter(s => s.date >= t && s.status === 'planned').sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 3);
  const chelt = jarById('chelt');
  const spentWeek = sum(S.expenses.filter(e => e.jar === 'chelt' && e.date >= f.ws && e.date <= f.we).map(e => e.amount));
  const allowDue = S.settings.allowance.amount > 0 && +t.slice(8) >= S.settings.allowance.day && !S.incomes.some(i => i.source === 'alocatie' && monthKey(i.date) === f.m);
  const plxDue = S.settings.pluxee.amount > 0 && +t.slice(8) >= S.settings.pluxee.day && !S.incomes.some(i => i.source === 'pluxee' && monthKey(i.date) === f.m);
  const hour = new Date().getHours();
  view().innerHTML = `
    <h1>${hour < 12 ? 'Buna dimineata' : hour < 18 ? 'Buna' : 'Buna seara'}${S.settings.name ? ', ' + esc(S.settings.name) : ''}</h1>
    <p class="hello">${fmtDay(t)} · saptamana ${fmtShort(f.ws)} – ${fmtShort(f.we)}</p>
    <div class="seg" id="scope"><button data-s="sapt" class="${homeScope === 'sapt' ? 'on' : ''}">Saptamana asta</button><button data-s="luna" class="${homeScope === 'luna' ? 'on' : ''}">Luna asta</button></div>
    <section class="hero ${st.cls}">
      <span class="tag"><i></i>${st.tag}</span>
      <div class="msg">${st.msg}</div>
      <div class="sub">${st.sub}</div>
      <div class="bar"><b style="width:${earn / sc * 100}%"></b><u style="left:${earn / sc * 100}%;width:${plan / sc * 100}%"></u></div>
      <div class="legend"><span><i style="background:var(--primary)"></i>Incasat ${lei(earn)}</span><span><i style="background:color-mix(in srgb,var(--primary) 35%,transparent)"></i>Planificat ${lei(plan)}</span><span>Tinta ${lei(need)}</span></div>
    </section>
    ${homeScope === 'sapt' && sm.cls === 'good' && sw.cls !== 'good' ? `<p class="note" style="margin:-4px 4px 12px">Pe luna insa esti in grafic: ${esc(sm.msg.toLowerCase())}</p>` : ''}
    ${allowDue ? `<div class="card flat row"><div class="grow"><b>A intrat alocatia?</b><div class="small muted">${lei(S.settings.allowance.amount)} de la tata, pentru chirie si facturi</div></div><button class="btn soft" style="width:auto" id="allow">Da, adauga</button></div>` : ''}
    ${plxDue ? `<div class="card flat row"><div class="grow"><b>Au intrat banii pe Pluxee?</b><div class="small muted">cam ${lei(S.settings.pluxee.amount)}, pentru supermarket</div></div><button class="btn soft" style="width:auto" id="plx">Da, adauga</button></div>` : ''}
    <div class="card row">
      <div class="grow"><div class="small muted">Poti cheltui saptamana asta</div><div class="num" style="font-size:28px;font-weight:700">${lei(Math.max(0, jarBalance('chelt')))}</div>
      <div class="small muted">Ai cheltuit ${lei(spentWeek)} din borcanul de cheltuieli${chelt ? ` · tinta ${lei(chelt.weekly)}/sapt` : ''}</div></div>
    </div>
    <h2>Borcane</h2>
    <div class="jars">${S.jars.map(j => {
    const bal = jarBalance(j.id), wk = allocatedInWeek(j.id, f.ws);
    const pct = j.goal ? bal / j.goal : j.weekly ? wk / j.weekly : Math.min(1, bal / ((j.id === 'pluxee' ? S.settings.pluxee.amount : S.settings.allowance.amount) || 1));
    const sub = j.goal ? `din ${lei(j.goal)}` : j.weekly ? `saptamana asta ${lei(wk)} / ${lei(j.weekly)}` : j.id === 'pluxee' ? 'de pe cardul Pluxee' : 'din alocatie';
    return `<button class="jar" data-jar="${j.id}">${jarSVG(j.color, pct, j.id)}<div class="name">${esc(j.name)}</div><div class="val">${lei(bal)}</div><div class="goal">${sub}</div></button>`;
  }).join('')}
      ${unallocated() > 0.5 ? `<button class="jar unalloc" data-jar="liber"><div class="grow"><div class="name">Liber, neimpartit</div><div class="val">${lei(unallocated())}</div><div class="goal">A intrat peste tintele saptamanii. Apasa ca sa-l muti intr-un borcan.</div></div></button>` : ''}
    </div>
    <h2>Urmatoarele sedinte</h2>
    <div class="list">${upcoming.length ? upcoming.map(sessionItem).join('') : '<div class="empty">Nicio sedinta planificata. Adauga una din Sedinte.</div>'}</div>
    <button class="fab" id="fab" aria-label="Adauga">${icon.plus}</button>`;
  $('#scope').onclick = e => { const b = e.target.closest('button'); if (b) { homeScope = b.dataset.s; render(); } };
  const px = $('#plx'); if (px) px.onclick = () => pluxeeSheet();
  const a = $('#allow'); if (a) a.onclick = () => { S.incomes.push({ id: uid(), date: today(), amount: S.settings.allowance.amount, source: 'alocatie', alloc: { chirie: S.settings.allowance.amount } }); render(); toast('Alocatia a intrat in borcanul Chirie & facturi'); };
  view().querySelectorAll('[data-jar]').forEach(b => b.onclick = () => jarSheet(b.dataset.jar));
  bindSessionItems();
  $('#fab').onclick = quickAdd;
}
function quickAdd() {
  openSheet(`<h3>Adauga</h3><div class="actions">
    <button class="btn" data-q="exp">Cheltuiala</button>
    <button class="btn soft" data-q="ses">Sedinta</button>
    <button class="btn soft" data-q="inc">Alt venit (cash, cadou...)</button></div>`, s => {
    s.querySelector('[data-q=exp]').onclick = () => expenseSheet();
    s.querySelector('[data-q=ses]').onclick = () => sessionSheet();
    s.querySelector('[data-q=inc]').onclick = () => incomeSheet();
  });
}
function jarSheet(id) {
  const j = jarById(id), bal = jarBalance(id);
  const targets = S.jars.filter(x => x.id !== id);
  openSheet(`<h3>${id === 'liber' ? 'Bani liberi' : esc(j.name)}</h3>
    <div class="num" style="font-size:34px;font-weight:700">${lei(bal)}</div>
    ${id === 'invest' ? '<p class="note">Cand muti banii in Tradeville, apasa "Am investit" ca borcanul sa se goleasca.</p>' : ''}
    <label class="f">Muta bani</label>
    <div class="two"><input class="in" id="mvamt" type="number" inputmode="decimal" placeholder="Suma" value="${bal > 0 ? Math.round(bal) : ''}">
    <select class="in" id="mvto">${(id === 'liber' ? S.jars : [...targets, { id: 'liber', name: 'Liber' }]).filter(x => x.id !== id).map(x => `<option value="${x.id}">in ${esc(x.name)}</option>`).join('')}</select></div>
    <div class="actions"><button class="btn" id="mv">Muta</button>
    ${id === 'invest' ? '<button class="btn soft" id="inv">Am investit (golesc borcanul)</button>' : ''}</div>`, s => {
    s.querySelector('#mv').onclick = () => {
      const a = +s.querySelector('#mvamt').value; if (!(a > 0)) return;
      S.moves.push({ id: uid(), date: today(), week: weekStart(today()), from: id, to: s.querySelector('#mvto').value, amount: a });
      closeSheet(); render(); toast('Mutat');
    };
    const inv = s.querySelector('#inv');
    if (inv) inv.onclick = () => { S.moves.push({ id: uid(), date: today(), week: weekStart(today()), from: 'invest', to: 'investit', amount: bal }); closeSheet(); render(); toast(`Bravo! ${lei(bal)} investiti`); };
  });
}

/* ---------------- SEDINTE ---------------- */
function sessionItem(s) {
  const st = studentById(s.studentId) || { name: 'Elev sters', color: 'var(--j6)' };
  const pill = { planned: '<span class="pill">planificata</span>', done: '<span class="pill done">neplatita</span>', paid: `<span class="pill paid">platita ${s.method === 'cash' ? 'cash' : 'card'}</span>`, cancelled: '<span class="pill cancel">anulata</span>' }[s.status];
  return `<button class="item" data-ses="${s.id}"><div class="dot" style="background:${st.color}">${esc(st.name.slice(0, 1))}</div>
    <div class="grow"><div style="font-weight:600">${esc(st.name)}</div><div class="small muted">${fmtShort(s.date)}${s.time ? ' · ' + s.time : ''}</div></div>
    <div style="text-align:right"><div class="amount">${lei(s.status === 'paid' ? (s.paidAmount || s.price) : s.price)}</div>${pill}</div></button>`;
}
function bindSessionItems() { view().querySelectorAll('[data-ses]').forEach(b => b.onclick = () => sessionActions(b.dataset.ses)); }
function renderCal() {
  const ws = calWeek, days = [...Array(7)].map((_, i) => addDays(ws, i)), t = today();
  const wk = S.sessions.filter(s => s.date >= ws && s.date <= days[6]);
  const paid = sum(wk.filter(s => s.status === 'paid').map(s => s.paidAmount || s.price));
  const plan = sum(wk.filter(s => s.status === 'planned' || s.status === 'done').map(s => s.price));
  view().innerHTML = `
    <h1>Sedinte</h1>
    <div class="weeknav"><button class="iconbtn" id="prev">${icon.left}</button>
      <div style="text-align:center"><b>${fmtShort(ws)} – ${fmtShort(days[6])}</b><div class="small muted">${ws === weekStart(t) ? 'saptamana asta' : ''}</div></div>
      <button class="iconbtn" id="next">${icon.right}</button></div>
    <div class="card stat3" style="margin-top:12px"><div><div class="v">${wk.filter(s => s.status !== 'cancelled').length}</div><div class="l">sedinte</div></div>
      <div><div class="v" style="color:var(--good)">${lei(paid)}</div><div class="l">incasat</div></div><div><div class="v">${lei(plan)}</div><div class="l">de incasat</div></div></div>
    ${days.map(d => { const list = wk.filter(s => s.date === d).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    return `<div class="dayhead ${d === t ? 'today' : ''}"><span>${fmtDay(d)}</span><span>${list.length ? lei(sum(list.filter(s => s.status !== 'cancelled').map(s => s.price))) : ''}</span></div>
      ${list.length ? `<div class="list">${list.map(sessionItem).join('')}</div>` : ''}`; }).join('')}
    <button class="fab" id="fab" aria-label="Adauga sedinta">${icon.plus}</button>`;
  $('#prev').onclick = () => { calWeek = addDays(calWeek, -7); render(); };
  $('#next').onclick = () => { calWeek = addDays(calWeek, 7); render(); };
  $('#fab').onclick = () => sessionSheet();
  bindSessionItems();
}
function sessionSheet(prefDate) {
  if (!S.students.length) { studentSheet(null, () => sessionSheet(prefDate)); toast('Adauga intai un elev'); return; }
  const d0 = prefDate || (calWeek > today() ? calWeek : today());
  openSheet(`<h3>Sedinta noua</h3>
    <label class="f">Elev</label><select class="in" id="st">${S.students.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select>
    <div class="two"><div><label class="f">Data</label><input class="in" type="date" id="dt" value="${d0}"></div><div><label class="f">Ora</label><input class="in" type="time" id="tm" value="17:00"></div></div>
    <div class="two"><div><label class="f">Pret</label><input class="in" type="number" inputmode="decimal" id="pr"></div>
    <div><label class="f">Plata</label><select class="in" id="me"><option value="card">pe card</option><option value="cash">cash</option></select></div></div>
    <label class="f">Se repeta</label><div class="chips" id="rep"><button class="chip on" data-r="0">O data</button><button class="chip" data-r="1">In fiecare saptamana</button></div>
    <div class="actions"><button class="btn" id="ok">Salveaza</button></div>`, s => {
    const st = s.querySelector('#st'), pr = s.querySelector('#pr'), me = s.querySelector('#me');
    const fill = () => { const x = studentById(st.value); pr.value = x.price; me.value = x.method; };
    st.onchange = fill; fill();
    let rep = 0; s.querySelector('#rep').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; rep = +b.dataset.r; s.querySelectorAll('#rep .chip').forEach(c => c.classList.toggle('on', c === b)); };
    s.querySelector('#ok').onclick = () => {
      const date = s.querySelector('#dt').value, time = s.querySelector('#tm').value, price = +pr.value || 0;
      if (rep) { S.series.push({ id: uid(), studentId: st.value, weekday: (parse(date).getDay() + 6) % 7, time, price, method: me.value, start: date }); }
      else S.sessions.push({ id: uid(), studentId: st.value, date, time, price, method: me.value, status: 'planned' });
      closeSheet(); calWeek = weekStart(date); render(); toast(rep ? `Sedinta saptamanala, in fiecare ${ZILE[(parse(date).getDay() + 6) % 7]}` : 'Sedinta adaugata');
    };
  });
}
function sessionActions(id) {
  const s = S.sessions.find(x => x.id === id), st = studentById(s.studentId) || { name: '?' };
  const series = s.seriesId && S.series.find(x => x.id === s.seriesId);
  openSheet(`<h3>${esc(st.name)} · ${fmtShort(s.date)}${s.time ? ', ' + s.time : ''}</h3>
    <label class="f">Suma</label><input class="in" type="number" inputmode="decimal" id="am" value="${s.paidAmount || s.price}">
    <div class="actions">
      ${s.status !== 'paid' ? `<div class="two"><button class="btn" data-a="card">Platita pe card</button><button class="btn" data-a="cash">Platita cash</button></div>
      <button class="btn soft" data-a="done">Tinuta, dar neplatita inca</button>` : `<button class="btn soft" data-a="unpay">Nu e platita (anuleaza plata)</button>`}
      ${s.status !== 'cancelled' ? '<button class="btn soft" data-a="cancel">Anulata</button>' : '<button class="btn soft" data-a="restore">Reactiveaza</button>'}
      ${series ? '<button class="btn danger" data-a="stopseries">Opreste seria saptamanala de aici incolo</button>' : ''}
      <button class="btn danger" data-a="del">Sterge sedinta</button>
    </div>`, sh => sh.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
    const a = b.dataset.a, amt = +sh.querySelector('#am').value || s.price;
    if (a === 'card' || a === 'cash') {
      const inc = payIncome(s, a, amt);
      const parts = Object.entries(inc.alloc).map(([k, v]) => `${k === 'liber' ? 'liber' : jarById(k).name.split(' ')[0]} ${lei(v)}`).join(', ');
      closeSheet(); render(); toast(`+${lei(amt)} · ${parts}`, () => { unpay(s); s.status = 'planned'; render(); });
      return;
    }
    if (a === 'unpay') { unpay(s); s.status = 'done'; }
    if (a === 'done') s.status = 'done';
    if (a === 'cancel') { unpay(s); s.status = 'cancelled'; }
    if (a === 'restore') s.status = 'planned';
    if (a === 'stopseries') { series.end = addDays(s.date, -1); S.sessions = S.sessions.filter(x => !(x.seriesId === series.id && x.date >= s.date && x.status === 'planned')); }
    if (a === 'del') { unpay(s); S.sessions = S.sessions.filter(x => x.id !== s.id); if (series) series.skip = [...(series.skip || []), s.date]; }
    closeSheet(); render();
  }));
}
function incomeSheet() {
  openSheet(`<h3>Alt venit</h3>
    <input class="in bigamount" id="am" type="number" inputmode="decimal" placeholder="0">
    <label class="f">De la / pentru ce</label><input class="in" id="nt" placeholder="ex. cadou, sedinta cash">
    <label class="f">Unde merge</label><div class="chips" id="dst"><button class="chip on" data-d="auto">Imparte in borcane</button><button class="chip" data-d="alocatie">Alocatie (chirie)</button><button class="chip" data-d="pluxee">Pluxee</button></div>
    <label class="f">Data</label><input class="in" type="date" id="dt" value="${today()}">
    <div class="actions"><button class="btn" id="ok">Adauga</button></div>`, s => {
    let dst = 'auto'; s.querySelector('#dst').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; dst = b.dataset.d; s.querySelectorAll('#dst .chip').forEach(c => c.classList.toggle('on', c === b)); };
    setTimeout(() => s.querySelector('#am').focus(), 250);
    s.querySelector('#ok').onclick = () => {
      const amount = +s.querySelector('#am').value; if (!(amount > 0)) return; const date = s.querySelector('#dt').value;
      const inc = { id: uid(), date, amount, note: s.querySelector('#nt').value, source: dst === 'auto' ? 'alt' : dst };
      inc.alloc = dst === 'alocatie' ? { chirie: amount } : dst === 'pluxee' ? { pluxee: amount } : allocate(amount, date);
      S.incomes.push(inc); closeSheet(); render(); toast(`+${lei(amount)}`);
    };
  });
}

/* ---------------- CHELTUIELI ---------------- */
const catOf = k => CATEGORIES.find(c => c.id === k) || CATEGORIES[CATEGORIES.length - 1];
function expenseSheet(e) {
  const isNew = !e; e = e || { date: today(), amount: '', merchant: '', cat: 'mancare', jar: 'chelt', method: 'card' };
  openSheet(`<h3>${isNew ? 'Cheltuiala noua' : 'Cheltuiala'}</h3>
    <input class="in bigamount" id="am" type="number" inputmode="decimal" placeholder="0" value="${e.amount}">
    <label class="f">Unde / ce</label><input class="in" id="mr" placeholder="ex. Lidl, Bolt, cafea" value="${esc(e.merchant)}">
    <label class="f">Categorie</label><div class="chips" id="cat">${CATEGORIES.map(c => `<button class="chip ${c.id === e.cat ? 'on' : ''}" data-c="${c.id}">${c.name}</button>`).join('')}</div>
    <label class="f">Platit cu</label><div class="chips" id="pm">${[['card', 'Card'], ['cash', 'Cash'], ['pluxee', 'Pluxee']].map(([k, n]) => `<button class="chip ${e.method === k ? 'on' : ''}" data-m="${k}">${n}</button>`).join('')}</div>
    <label class="f">Din borcanul</label><select class="in" id="jar">${S.jars.map(j => `<option value="${j.id}" ${e.jar === j.id ? 'selected' : ''}>${esc(j.name)}</option>`).join('')}<option value="" ${!e.jar ? 'selected' : ''}>Niciunul (nu scade din borcane)</option></select>
    <label class="f">Data</label><input class="in" type="date" id="dt" value="${e.date}">
    <div class="actions"><button class="btn" id="ok">${isNew ? 'Adauga' : 'Salveaza'}</button>${isNew ? '' : '<button class="btn danger" id="del">Sterge</button>'}</div>`, s => {
    let cat = e.cat, method = e.method;
    const mr = s.querySelector('#mr'), jar = s.querySelector('#jar');
    s.querySelector('#cat').onclick = ev => { const b = ev.target.closest('.chip'); if (!b) return; cat = b.dataset.c; s.querySelectorAll('#cat .chip').forEach(c => c.classList.toggle('on', c === b)); if (cat === 'distractie' && isNew) jar.value = 'mari'; if (cat === 'locuinta' && isNew) jar.value = 'chirie'; };
    s.querySelector('#pm').onclick = ev => { const b = ev.target.closest('.chip'); if (!b) return; method = b.dataset.m; s.querySelectorAll('#pm .chip').forEach(c => c.classList.toggle('on', c === b)); if (method === 'pluxee') { jar.value = 'pluxee'; cat = 'supermarket'; s.querySelectorAll('#cat .chip').forEach(x => x.classList.toggle('on', x.dataset.c === cat)); } };
    mr.onchange = () => { if (!isNew) return; const c = categorize(mr.value); if (c) { cat = c; s.querySelectorAll('#cat .chip').forEach(x => x.classList.toggle('on', x.dataset.c === c)); } };
    if (isNew) setTimeout(() => s.querySelector('#am').focus(), 250);
    s.querySelector('#ok').onclick = () => {
      const amount = +s.querySelector('#am').value; if (!(amount > 0)) return;
      Object.assign(e, { amount, merchant: mr.value.trim(), cat, method, jar: jar.value || null, date: s.querySelector('#dt').value });
      if (isNew) { e.id = uid(); e.source = 'manual'; S.expenses.push(e); }
      closeSheet(); render(); toast(isNew ? `−${lei(amount)} · ${catOf(cat).name}` : 'Salvat');
    };
    const d = s.querySelector('#del'); if (d) d.onclick = () => { S.expenses = S.expenses.filter(x => x.id !== e.id); closeSheet(); render(); };
  });
}
function renderExp() {
  const m = expMonth, list = S.expenses.filter(e => monthKey(e.date) === m).sort((a, b) => b.date.localeCompare(a.date));
  const own = list.filter(e => e.method !== 'pluxee'), total = sum(own.map(e => e.amount)), plx = sum(list.filter(e => e.method === 'pluxee').map(e => e.amount));
  const byCat = CATEGORIES.map(c => ({ c, v: sum(own.filter(e => e.cat === c.id).map(e => e.amount)) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...byCat.map(x => x.v));
  const [y, mo] = m.split('-').map(Number);
  const prevM = ymd(new Date(y, mo - 2, 1)).slice(0, 7), nextM = ymd(new Date(y, mo, 1)).slice(0, 7);
  view().innerHTML = `
    <h1>Cheltuieli</h1>
    <div class="weeknav"><button class="iconbtn" id="prev">${icon.left}</button><b>${LUNI[mo - 1]} ${y}</b><button class="iconbtn" id="next">${icon.right}</button></div>
    <div class="card" style="margin-top:12px"><div class="small muted">Cheltuit din banii tai</div><div class="num" style="font-size:30px;font-weight:700">${lei(total)}</div>
      ${plx ? `<div class="small muted">plus ${lei(plx)} cu Pluxee</div>` : ''}
      ${byCat.map(x => `<div class="hbar"><span>${x.c.name}</span><div class="t"><b style="width:${x.v / max * 100}%;background:${x.c.color}"></b></div><span class="num">${lei(x.v)}</span></div>`).join('')}
    </div>
    <div class="list">${list.length ? list.map(e => { const c = catOf(e.cat); return `<button class="item" data-exp="${e.id}"><div class="dot" style="background:${c.color}">${c.short}</div>
      <div class="grow"><div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(e.merchant || c.name)}</div><div class="small muted">${fmtShort(e.date)} · ${c.name}${e.method === 'pluxee' ? ' · Pluxee' : e.method === 'cash' ? ' · cash' : ''}${e.source === 'applepay' ? ' · Apple Pay' : e.source === 'import' ? ' · din extras' : ''}</div></div>
      <div class="amount">−${lei(e.amount, e.amount % 1 ? 2 : 0)}</div></button>`; }).join('') : '<div class="empty">Nicio cheltuiala luna asta</div>'}</div>
    <button class="fab" id="fab" aria-label="Adauga cheltuiala">${icon.plus}</button>`;
  $('#prev').onclick = () => { expMonth = prevM; render(); };
  $('#next').onclick = () => { expMonth = nextM; render(); };
  $('#fab').onclick = () => expenseSheet();
  view().querySelectorAll('[data-exp]').forEach(b => b.onclick = () => expenseSheet(S.expenses.find(x => x.id === b.dataset.exp)));
}

/* ---------------- ELEVI ---------------- */
function studentStats(id) {
  const ses = S.sessions.filter(s => s.studentId === id);
  const inc = S.incomes.filter(i => i.studentId === id && i.source === 'sedinta');
  const paid = sum(inc.map(i => i.amount)), n = inc.length;
  const canc = ses.filter(s => s.status === 'cancelled').length, owed = ses.filter(s => s.status === 'done');
  return { paid, n, avg: n ? paid / n : 0, canc, owed: sum(owed.map(s => s.price)), next: ses.filter(s => s.status === 'planned' && s.date >= today()).sort((a, b) => a.date.localeCompare(b.date))[0], inc };
}
function renderStudents() {
  const months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return ymd(d).slice(0, 7); });
  const perM = months.map(m => sum(S.incomes.filter(i => i.source === 'sedinta' && monthKey(i.date) === m).map(i => i.amount)));
  const max = Math.max(1, ...perM);
  const rows = S.students.map(s => ({ s, st: studentStats(s.id) })).sort((a, b) => b.st.paid - a.st.paid);
  view().innerHTML = `
    <h1>Elevi</h1>
    <div class="card"><div class="small muted">Castigat din sedinte, ultimele 6 luni</div>
      <div class="num" style="font-size:28px;font-weight:700">${lei(sum(perM))}</div>
      <div class="cols">${perM.map((v, i) => `<div><span class="num">${v ? Math.round(v / 100) / 10 + 'k' : ''}</span><b style="height:${v / max * 80}%"></b>${LUNI[+months[i].slice(5) - 1].slice(0, 3)}</div>`).join('')}</div></div>
    <div class="list">${rows.length ? rows.map(({ s, st }) => `<button class="item" data-st="${s.id}"><div class="dot" style="background:${s.color}">${esc(s.name.slice(0, 1))}</div>
      <div class="grow"><div style="font-weight:600">${esc(s.name)}</div><div class="small muted">${st.n} sedinte platite · ${lei(s.price)}/sedinta${st.owed ? ` · <span style="color:var(--warn)">neplatit ${lei(st.owed)}</span>` : ''}</div></div>
      <div class="amount">${lei(st.paid)}</div></button>`).join('') : '<div class="empty">Niciun elev inca</div>'}</div>
    <button class="fab" id="fab" aria-label="Adauga elev">${icon.plus}</button>`;
  $('#fab').onclick = () => studentSheet();
  view().querySelectorAll('[data-st]').forEach(b => b.onclick = () => studentDetail(b.dataset.st));
}
function studentDetail(id) {
  const s = studentById(id), st = studentStats(id);
  const months = [...new Set(st.inc.map(i => monthKey(i.date)))].sort().slice(-6);
  const perM = months.map(m => sum(st.inc.filter(i => monthKey(i.date) === m).map(i => i.amount))), max = Math.max(1, ...perM);
  const mins = s.minutes || 60;
  openSheet(`<h3>${esc(s.name)}</h3>
    <div class="stat3 card flat"><div><div class="v">${lei(st.paid)}</div><div class="l">total</div></div><div><div class="v">${st.n}</div><div class="l">sedinte platite</div></div><div><div class="v">${lei(st.avg * 60 / mins)}</div><div class="l">pe ora</div></div></div>
    <div class="stat3 card flat"><div><div class="v">${lei(s.price)}</div><div class="l">pret acum</div></div><div><div class="v">${st.canc}</div><div class="l">anulari</div></div><div><div class="v">${st.next ? fmtShort(st.next.date) : '—'}</div><div class="l">urmatoarea</div></div></div>
    ${months.length ? `<div class="cols" style="height:90px">${perM.map((v, i) => `<div><b style="height:${v / max * 75}%;background:${s.color}"></b>${LUNI[+months[i].slice(5) - 1].slice(0, 3)}</div>`).join('')}</div>` : ''}
    <div class="actions"><button class="btn soft" id="ses">Programeaza o sedinta</button><button class="btn ghost" id="ed">Editeaza</button></div>`, sh => {
    sh.querySelector('#ses').onclick = () => sessionSheet();
    sh.querySelector('#ed').onclick = () => studentSheet(s);
  });
}
function studentSheet(s, then) {
  const isNew = !s; s = s || { name: '', price: 150, method: 'card', minutes: 60, color: COLORS[S.students.length % COLORS.length] };
  openSheet(`<h3>${isNew ? 'Elev nou' : 'Editeaza elevul'}</h3>
    <label class="f">Nume</label><input class="in" id="nm" value="${esc(s.name)}" placeholder="ex. Matei">
    <div class="two"><div><label class="f">Pret / sedinta</label><input class="in" id="pr" type="number" inputmode="decimal" value="${s.price}"></div>
    <div><label class="f">Durata (min)</label><input class="in" id="mi" type="number" inputmode="numeric" value="${s.minutes || 60}"></div></div>
    <label class="f">Plateste de obicei</label><select class="in" id="me"><option value="card" ${s.method === 'card' ? 'selected' : ''}>pe card</option><option value="cash" ${s.method === 'cash' ? 'selected' : ''}>cash</option></select>
    <label class="f">Nume in extras (optional)</label><input class="in" id="al" value="${esc((s.aliases || []).join(', '))}" placeholder="ex. POPESCU, ION POPESCU">
    <div class="actions"><button class="btn" id="ok">Salveaza</button>${isNew ? '' : '<button class="btn danger" id="del">Sterge elevul</button>'}</div>`, sh => {
    sh.querySelector('#ok').onclick = () => {
      const name = sh.querySelector('#nm').value.trim(); if (!name) return;
      Object.assign(s, { name, price: +sh.querySelector('#pr').value || 0, minutes: +sh.querySelector('#mi').value || 60, method: sh.querySelector('#me').value, aliases: sh.querySelector('#al').value.split(',').map(x => x.trim()).filter(Boolean) });
      if (isNew) { s.id = uid(); S.students.push(s); }
      closeSheet(); render(); then && then();
    };
    const d = sh.querySelector('#del'); if (d) d.onclick = () => { if (!confirm(`Stergi elevul ${s.name}? Sedintele planificate dispar, cele platite raman in istoric.`)) return; S.students = S.students.filter(x => x.id !== s.id); S.series = S.series.filter(x => x.studentId !== s.id); S.sessions = S.sessions.filter(x => !(x.studentId === s.id && x.status === 'planned')); closeSheet(); render(); };
  });
}

/* ---------------- SETARI ---------------- */
function renderSettings() {
  const url = location.origin + location.pathname;
  view().innerHTML = `
    <h1>Setari</h1>
    <h2>Borcane</h2>
    <p class="note" style="margin:-4px 4px 10px">Banii din sedinte umplu borcanele in ordinea de mai jos, pana la tinta saptamanii. Ce ramane peste merge la "liber".</p>
    <div class="list">${S.jars.map((j, i) => `<div class="item"><div class="dot" style="background:${j.color}">${i + 1}</div>
      <div class="grow"><div style="font-weight:600">${esc(j.name)}</div><div class="small muted">${j.kind === 'fixed' ? (j.id === 'pluxee' ? 'se umple de pe cardul Pluxee' : 'se umple din alocatie') : `${lei(j.weekly)} / saptamana${j.goal ? ` · pana la ${lei(j.goal)}` : ''}`}</div></div>
      ${j.kind !== 'fixed' ? `<button class="iconbtn" data-up="${j.id}" aria-label="Mai sus" ${i === 0 ? 'disabled style="opacity:.3"' : ''}><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button>` : ''}
      <button class="iconbtn" data-ej="${j.id}" aria-label="Editeaza"><svg viewBox="0 0 24 24"><path d="M5 19h4L19 9l-4-4L5 15z"/></svg></button></div>`).join('')}
      <button class="item" id="addjar" style="color:var(--primary);font-weight:600">+ Borcan nou</button></div>
    <div class="card flat small muted">Tinta pe saptamana: <b class="num" style="color:var(--text)">${lei(weeklyNeed())}</b> · pe luna cam <b class="num" style="color:var(--text)">${lei(weeklyNeed() * 30.4 / 7)}</b></div>

    <h2>Alocatia de la tata</h2>
    <div class="card"><div class="two"><div><label class="f" style="margin-top:0">Suma pe luna</label><input class="in" id="alA" type="number" value="${S.settings.allowance.amount}"></div>
      <div><label class="f" style="margin-top:0">Vine in ziua</label><input class="in" id="alD" type="number" value="${S.settings.allowance.day}"></div></div>
      <p class="note">Merge direct in borcanul Chirie & facturi si nu se numara la "esti in grafic", care urmareste doar banii castigati de tine.</p></div>

    <h2>Pluxee</h2>
    <div class="card"><div class="two"><div><label class="f" style="margin-top:0">Suma pe luna</label><input class="in" id="pxA" type="number" value="${S.settings.pluxee.amount}"></div>
      <div><label class="f" style="margin-top:0">Vine in ziua</label><input class="in" id="pxD" type="number" value="${S.settings.pluxee.day}"></div></div>
      <p class="note">Merge in borcanul Pluxee. Platile cu Pluxee scad de acolo, nu din banii tai.</p></div>

    <h2>Apple Pay automat</h2>
    <div class="card"><p class="note" style="margin-top:0">Fiecare plata cu Apple Pay (BT si Pluxee) se scrie intr-un fisier din iCloud. Il incarci aici cand vrei, iar platile noi intra fara dubluri.</p>
      <input type="file" id="apf" accept=".txt,text/plain" style="display:none"><button class="btn" id="apb">Importa platile Apple Pay</button>
      <p class="note">${S.apSeen.length ? `Ai importat pana acum ${S.apSeen.length} plati.` : 'Fisierul se numeste borcane-applepay.txt, in iCloud Drive → Shortcuts.'}</p></div>

    <h2>Import extras BT</h2>
    <div class="card"><p class="note" style="margin-top:0">O data pe luna, descarca extrasul PDF din BT Pay si incarca-l aici. Intra cheltuielile pe care nu le-a prins Apple Pay, iar dublurile sunt sarite.</p>
      <input type="file" id="pdf" accept="application/pdf" multiple style="display:none"><button class="btn soft" id="pdfb">Alege extras PDF</button></div>

    <h2>Aspect</h2>
    <div class="seg" id="theme">${[['auto', 'Automat'], ['light', 'Luminos'], ['dark', 'Intunecat']].map(([k, n]) => `<button data-t="${k}" class="${S.settings.theme === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label class="f">Cum sa-ti spun</label><input class="in" id="nm" value="${esc(S.settings.name)}" placeholder="Numele tau">

    <h2>Backup</h2>
    <div class="card"><p class="note" style="margin-top:0">Datele stau doar pe telefonul asta. Fa un backup din cand in cand, in Fisiere / iCloud.</p>
      <div class="two"><button class="btn soft" id="exp">Salveaza backup</button><button class="btn soft" id="imp">Incarca backup</button></div>
      <input type="file" id="impf" accept="application/json,.json" style="display:none">
      <button class="btn danger" id="reset" style="margin-top:8px">Sterge toate datele</button></div>
    <p class="note" style="text-align:center;margin:18px 0">Borcane · datele raman pe dispozitivul tau</p>`;
  view().querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = S.jars.findIndex(j => j.id === b.dataset.up); if (i > 0) { [S.jars[i - 1], S.jars[i]] = [S.jars[i], S.jars[i - 1]]; render(); } });
  view().querySelectorAll('[data-ej]').forEach(b => b.onclick = () => jarEdit(jarById(b.dataset.ej)));
  $('#addjar').onclick = () => jarEdit();
  $('#alA').onchange = e => { S.settings.allowance.amount = +e.target.value || 0; save(); };
  $('#alD').onchange = e => { S.settings.allowance.day = Math.min(28, Math.max(1, +e.target.value || 1)); save(); };
  $('#theme').onclick = e => { const b = e.target.closest('button'); if (b) { S.settings.theme = b.dataset.t; render(); } };
  $('#nm').onchange = e => { S.settings.name = e.target.value.trim(); save(); };
  $('#exp').onclick = exportBackup;
  $('#imp').onclick = () => $('#impf').click();
  $('#impf').onchange = e => importBackup(e.target.files[0]);
  $('#reset').onclick = () => { if (confirm('Sigur stergi toate datele? Nu se pot recupera fara backup.')) { S = DEFAULT(); render(); } };
  $('#pxA').onchange = e => { S.settings.pluxee.amount = +e.target.value || 0; save(); };
  $('#pxD').onchange = e => { S.settings.pluxee.day = Math.min(28, Math.max(1, +e.target.value || 1)); save(); };
  $('#apb').onclick = () => $('#apf').click();
  $('#apf').onchange = e => importApplePay(e.target.files[0]);
  $('#pdfb').onclick = () => $('#pdf').click();
  $('#pdf').onchange = e => runImport([...e.target.files]);
}
function jarEdit(j) {
  const isNew = !j; j = j || { id: uid(), name: '', weekly: 100, goal: 0, color: COLORS[S.jars.length % COLORS.length], kind: 'flex' };
  openSheet(`<h3>${isNew ? 'Borcan nou' : esc(j.name)}</h3>
    <label class="f">Nume</label><input class="in" id="nm" value="${esc(j.name)}">
    ${j.kind === 'fixed' ? '' : `<div class="two"><div><label class="f">Pe saptamana</label><input class="in" id="wk" type="number" inputmode="decimal" value="${j.weekly}"></div>
    <div><label class="f">Tinta totala (optional)</label><input class="in" id="gl" type="number" inputmode="decimal" value="${j.goal || ''}" placeholder="fara"></div></div>
    <p class="note">Cu tinta totala, borcanul nu mai primeste bani dupa ce o atinge.</p>`}
    <label class="f">Culoare</label><div class="chips" id="col">${COLORS.map(c => `<button class="chip ${c === j.color ? 'on' : ''}" data-c="${c}" style="width:38px;height:38px;padding:0;background:${c};border:${c === j.color ? '3px solid var(--text)' : '0'}"></button>`).join('')}</div>
    <div class="actions"><button class="btn" id="ok">Salveaza</button>${!isNew && j.kind !== 'fixed' && j.id !== 'chelt' ? '<button class="btn danger" id="del">Sterge borcanul</button>' : ''}</div>`, s => {
    let color = j.color;
    s.querySelector('#col').onclick = e => { const b = e.target.closest('.chip'); if (!b) return; color = b.dataset.c; s.querySelectorAll('#col .chip').forEach(c => c.style.border = c === b ? '3px solid var(--text)' : '0'); };
    s.querySelector('#ok').onclick = () => {
      j.name = s.querySelector('#nm').value.trim() || 'Borcan'; j.color = color;
      if (j.kind !== 'fixed') { j.weekly = +s.querySelector('#wk').value || 0; j.goal = +s.querySelector('#gl').value || 0; }
      if (isNew) S.jars.splice(S.jars.findIndex(x => x.kind === 'fixed'), 0, j);
      closeSheet(); render();
    };
    const d = s.querySelector('#del'); if (d) d.onclick = () => { const bal = jarBalance(j.id); if (bal > 0) S.moves.push({ id: uid(), date: today(), from: j.id, to: 'liber', amount: bal }); S.jars = S.jars.filter(x => x.id !== j.id); closeSheet(); render(); };
  });
}
function exportBackup() {
  const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
  const f = new File([blob], `borcane-backup-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], title: 'Backup Borcane' }).catch(() => { });
  else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = f.name; a.click(); }
}
async function importBackup(file) {
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (d.kind === 'borcane-start') { mergeStart(d); render(); toast('Datele de pornire au fost incarcate'); return; }
    if (!d.v) throw 0;
    if (!confirm('Inlocuiesti datele de acum cu cele din backup?')) return;
    S = Object.assign(DEFAULT(), d); render(); toast('Backup incarcat');
  } catch (e) { toast('Fisierul nu e un backup valid'); }
}
/* fisier de pornire (elevi + istoric), generat din extrase; istoricul nu se imparte in borcane */
function mergeStart(d) {
  if (d.settings && d.settings.allowanceFrom) S.settings.allowanceFrom = d.settings.allowanceFrom;
  for (const st of d.students || []) if (!S.students.some(x => x.name === st.name)) S.students.push({ ...st, id: st.id || uid() });
  const has = new Set([...S.incomes, ...S.expenses].map(x => x.hash).filter(Boolean));
  const ws = weekStart(today());
  for (const i of (d.incomes || []).sort((a, b) => a.date.localeCompare(b.date))) if (!has.has(i.hash)) {
    const rec = { ...i, id: uid(), alloc: {}, history: true };
    // ce a intrat saptamana asta umple deja borcanele
    if (i.date >= ws) rec.alloc = i.source === 'alocatie' ? { chirie: i.amount } : i.source === 'sedinta' ? allocate(i.amount, i.date) : {};
    S.incomes.push(rec);
  }
  for (const e of d.expenses || []) if (!has.has(e.hash)) S.expenses.push({ ...e, id: uid(), jar: null, history: true });
  for (const s of d.sessions || []) S.sessions.push({ ...s, id: uid() });
}
async function runImport(files) {
  if (!files.length) return;
  toast('Citesc extrasul...');
  try {
    let added = 0, dup = 0, inc = [];
    for (const f of files) {
      const r = await importStatement(f);
      for (const t of r.expenses) {
        const isDup = S.expenses.some(e => e.hash === t.hash || (e.source === 'import' && e.date === t.date && Math.abs(e.amount - t.amount) < 0.01)) ||
          S.expenses.some(e => e.source === 'applepay' && !e.matched && Math.abs(e.amount - t.amount) < 0.01 && Math.abs(parse(e.date) - parse(t.date)) <= 4 * 864e5 && (e.matched = true));
        if (isDup) { dup++; continue; }
        S.expenses.push({ ...t, id: uid(), source: 'import', jar: t.date >= weekStart(today()) ? 'chelt' : null }); added++;
      }
      for (const i of r.incomes) {
        const W = i.who.toUpperCase();
        i.st = S.students.find(x => (x.aliases || []).concat(x.name).some(a => a && a.length > 2 && W.includes(a.toUpperCase())));
        i.kind = i.st || /pregatire|meditatii/i.test(i.who) ? 'pregatiri' : (S.settings.allowanceFrom && W.includes(S.settings.allowanceFrom.toUpperCase()) ? 'alocatie' : 'alt');
        inc.push(i);
      }
    }
    render();
    const newInc = inc.filter(i => !S.incomes.some(x => x.hash === i.hash || (x.date === i.date && Math.abs(x.amount - i.amount) < 0.01)));
    openSheet(`<h3>Extras importat</h3><p>${added} cheltuieli noi, ${dup} sarite pentru ca existau deja.</p>
      ${newInc.length ? `<p class="note">Am gasit si ${newInc.length} intrari de bani. Bifeaza-le pe cele pe care vrei sa le adaugi. Nu le bifa pe cele pe care le-ai marcat deja ca sedinte platite.</p>
      <div class="list">${newInc.map((i, k) => `<label class="item"><input type="checkbox" data-k="${k}" ${i.kind === 'alt' ? '' : 'checked'}><div class="grow"><div style="font-weight:600">${esc(i.who)}</div><div class="small muted">${fmtShort(i.date)} · ${i.kind === 'alocatie' ? 'alocatie' : i.kind === 'pregatiri' ? 'pregatiri' : 'alt venit'}</div></div><div class="amount in">+${lei(i.amount)}</div></label>`).join('')}</div>
      <button class="btn" id="addinc">Adauga selectate</button>` : ''}
      <div class="actions"><button class="btn soft" id="cl">Gata</button></div>`, s => {
      s.querySelector('#cl').onclick = closeSheet;
      const b = s.querySelector('#addinc'); if (b) b.onclick = () => {
        s.querySelectorAll('input[data-k]:checked').forEach(c => { const i = newInc[+c.dataset.k];
          const st = i.st;
          const rec = { id: uid(), date: i.date, amount: i.amount, hash: i.hash, note: i.who, source: i.kind === 'alocatie' ? 'alocatie' : i.kind === 'pregatiri' ? 'sedinta' : 'alt', studentId: st ? st.id : undefined };
          rec.alloc = rec.source === 'alocatie' ? { chirie: i.amount } : allocate(i.amount, i.date); S.incomes.push(rec); });
        closeSheet(); render(); toast('Venituri adaugate');
      };
    });
  } catch (e) { console.error(e); toast('N-am putut citi extrasul: ' + e.message); }
}

function pluxeeSheet() {
  openSheet(`<h3>Bani pe Pluxee</h3>
    <input class="in bigamount" id="am" type="number" inputmode="decimal" value="${S.settings.pluxee.amount}">
    <p class="note" style="text-align:center">Pune suma exacta care a intrat luna asta.</p>
    <div class="actions"><button class="btn" id="ok">Adauga in borcanul Pluxee</button></div>`, s => {
    s.querySelector('#ok').onclick = () => {
      const amount = +s.querySelector('#am').value; if (!(amount > 0)) return;
      S.incomes.push({ id: uid(), date: today(), amount, source: 'pluxee', alloc: { pluxee: amount } });
      closeSheet(); render(); toast(`+${lei(amount)} in Pluxee`);
    };
  });
}
/* fisierul scris de automatizarea din Scurtaturi: un rand pe plata, "data;suma;comerciant;card" */
function parseAmount(v) {
  let raw = String(v || '').replace(/[^\d,.\-]/g, '');
  if (/,\d{1,2}$/.test(raw)) raw = raw.replace(/\./g, '').replace(',', '.'); else raw = raw.replace(/,/g, '');
  return Math.abs(parseFloat(raw));
}
function parseApDate(v) {
  const s = String(v || '').trim();
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/); if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return today();
}
async function importApplePay(file) {
  if (!file) return;
  const lines = (await file.text()).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const seen = new Set(S.apSeen); let added = 0, plx = 0, bad = 0;
  for (const l of lines) {
    if (seen.has(l)) continue;
    const parts = l.split(';').map(x => x.trim());
    if (parts.length < 3) { bad++; continue; }
    const date = parseApDate(parts[0]), amount = parseAmount(parts[1]);
    const card = parts.length > 3 ? parts[parts.length - 1] : '';
    const merchant = parts.slice(2, parts.length > 3 ? -1 : undefined).join(';');
    if (!(amount > 0)) { bad++; continue; }
    const isPlx = /pluxee|edenred|sodexo|tichet/i.test(card);
    S.expenses.push({ id: uid(), date, amount, merchant, cat: isPlx ? 'supermarket' : (categorize(merchant) || 'altele'),
      method: isPlx ? 'pluxee' : 'card', jar: isPlx ? 'pluxee' : (date >= weekStart(today()) ? 'chelt' : null), source: 'applepay' });
    seen.add(l); added++; if (isPlx) plx++;
  }
  S.apSeen = [...seen]; render();
  toast(added ? `${added} plati noi${plx ? `, din care ${plx} cu Pluxee` : ''}` : 'Nicio plata noua' + (bad ? ` (${bad} randuri necitite)` : ''));
}

/* ---------------- Apple Pay: #add?amount=..&merchant=.. ---------------- */
function handleHash() {
  const h = location.hash; if (!h.startsWith('#add')) return;
  const q = new URLSearchParams(h.split('?')[1] || '');
  history.replaceState(null, '', location.pathname);
  let raw = (q.get('amount') || '').replace(/[^\d,.\-]/g, '');
  if (/,\d{1,2}$/.test(raw)) raw = raw.replace(/\./g, '').replace(',', '.'); else raw = raw.replace(/,/g, '');
  const amount = Math.abs(parseFloat(raw)); if (!(amount > 0)) return;
  const merchant = (q.get('merchant') || '').trim();
  const e = { id: uid(), date: today(), amount, merchant, cat: categorize(merchant) || 'altele', method: 'card', jar: 'chelt', source: 'applepay' };
  S.expenses.push(e); save(); tab = 'cheltuieli'; render();
  toast(`−${lei(amount, 2)} · ${merchant || 'Apple Pay'} · ${catOf(e.cat).name}`, () => { S.expenses = S.expenses.filter(x => x.id !== e.id); render(); });
}
addEventListener('hashchange', handleHash);

/* ---------------- start ---------------- */
render(); handleHash();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
