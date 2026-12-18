import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

/* ---------- config ---------- */
const SB_URL = 'https://qqzxfhaqyyktopgjtaco.supabase.co';
const SB_KEY = 'sb_publishable_ToCHGLDnl-aNqILfb9kjlw_N0trqN8N';
const EMAILS = { osama: 'osamamekky2026+osama@gmail.com', mayada: 'osamamekky2026+mayada@gmail.com' };
const LABELS = { osama: 'أسامة', mayada: 'ميادة' };

const sb = createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const state = {
  people: [], questions: [], asks: [], messages: [], me: null, partner: null,
  view: 'ask', cat: 'all', who: localStorage.getItem('who') || 'osama',
  session: null, celebrated: new Set(), loading: false
};

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

/* ---------- helpers ---------- */
function nameOf(id) {
  if (state.me && id === state.me.id) return state.me.name;
  if (state.partner && id === state.partner.id) return state.partner.name;
  return '';
}
function whoLabel() { return state.partner ? state.partner.name : ''; }

function timeAgo(iso) {
  const d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'الآن';
  const m = Math.floor(s / 60), h = Math.floor(s / 3600), days = Math.floor(s / 86400);
  if (m < 60) return m === 1 ? 'من دقيقة' : m === 2 ? 'من دقيقتين' : m <= 10 ? `من ${m} دقايق` : `من ${m} دقيقة`;
  if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : h <= 10 ? `من ${h} ساعات` : `من ${h} ساعة`;
  if (days === 1) return 'امبارح';
  if (days < 7) return `من ${days} أيام`;
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.innerHTML = '';
  t.appendChild(el('span', null, msg));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

function confetti() {
  const wrap = el('div', 'confetti');
  const chars = ['♥', '✦', '❋', '♡', '✧'];
  for (let i = 0; i < 26; i++) {
    const s = el('i', null, chars[i % chars.length]);
    s.style.left = Math.random() * 100 + 'vw';
    s.style.fontSize = 12 + Math.random() * 20 + 'px';
    s.style.animationDuration = 2.2 + Math.random() * 2 + 's';
    s.style.animationDelay = Math.random() * .8 + 's';
    wrap.appendChild(s);
  }
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 5200);
}

/* ---------- auth ---------- */
function setWho(who) {
  state.who = who;
  localStorage.setItem('who', who);
  $$('.pick').forEach(b => {
    const on = b.dataset.who === who;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
}

function showSignin() {
  $('#boot').hidden = true;
  $('#app').hidden = true;
  $('#signin').hidden = false;
  setWho(state.who);
}

async function doLogin() {
  const btn = $('#login'), err = $('#err'), pass = $('#pass');
  err.hidden = true;
  btn.disabled = true; btn.textContent = 'بندخل…';
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email: EMAILS[state.who], password: pass.value });
    if (error) throw error;
    state.session = data.session;
    pass.value = '';
    await boot();
  } catch (e) {
    err.textContent = 'كلمة السر مش مظبوطة… جرب تاني';
    err.hidden = false;
    pass.select();
  } finally {
    btn.disabled = false; btn.textContent = 'ادخل';
  }
}

async function logout() {
  closeChat();
  $('#chatFab').hidden = true;
  await sb.auth.signOut();
  state.session = null; state.me = null; state.partner = null; state.asks = [];
  showSignin();
}

/* ---------- data ---------- */
async function loadAll() {
  state.loading = true;
  const [people, questions, asks, messages] = await Promise.all([
    sb.from('people').select('*'),
    sb.from('questions').select('*').order('category_order').order('item_order'),
    sb.from('asks').select('*').order('created_at', { ascending: false }),
    sb.from('messages').select('*').order('created_at')
  ]);
  state.loading = false;
  if (people.error || questions.error || asks.error || messages.error) {
    console.error(people.error || questions.error || asks.error || messages.error);
    return false;
  }
  state.people = people.data || [];
  state.questions = questions.data || [];
  state.asks = asks.data || [];
  state.messages = messages.data || [];
  state.me = state.people.find(p => p.id === state.session.user.id) || null;
  state.partner = state.people.find(p => p.id !== state.session.user.id) || null;
  return true;
}

async function reload() {
  const ok = await loadAll();
  if (ok) render();
}

/* ---------- realtime ---------- */
let channel = null;
function startRealtime() {
  if (channel) return;
  channel = sb.channel('asks-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'asks' }, p => {
      const row = p.new;
      if (state.me && row.to_id === state.me.id && !row.answer_body) {
        toast(`وصلك سؤال من ${nameOf(row.from_id)} 💌`);
      }
      reload();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, p => {
      const row = p.new;
      const mine = state.me && row.from_id === state.me.id;
      if (!mine && state.me && row.to_id === state.me.id) {
        if (chatState.open) { sb.rpc('mark_chat_seen'); }
        else { toast(`رسالة جديدة من ${nameOf(row.from_id)} 💬`); }
      }
      loadMessages().then(() => {
        if (chatState.open) renderChat(true);
        updateChatBadge();
      });
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'asks' }, p => {
      const row = p.new, old = p.old || {};
      if (state.me && row.from_id === state.me.id && row.answer_body && !old.answer_body && !state.celebrated.has(row.id)) {
        state.celebrated.add(row.id);
        celebrate(row);
      }
      reload();
    })
    .subscribe();
}

/* ---------- celebration ---------- */
let partyAsk = null;
function celebrate(ask) {
  partyAsk = ask;
  $('#partyTitle').textContent = `وصل رد من ${nameOf(ask.to_id)}`;
  $('#partySub').textContent = 'سابلك كلام… افتحه واقراه براحتك.';
  $('#party').hidden = false;
  confetti();
}
$('#partyBtn').addEventListener('click', () => {
  $('#party').hidden = true;
  if (partyAsk) {
    state.view = 'answers';
    render();
    openReadSheet(partyAsk);
    partyAsk = null;
  }
});

/* ---------- render ---------- */
function render() {
  if (!state.me) return;
  $('#hello').textContent = state.me.name;
  const waitUnread = state.asks.filter(a => a.to_id === state.me.id && !a.answer_body && !a.seen_by_to).length;
  const ansUnread = state.asks.filter(a => a.from_id === state.me.id && a.answer_body && !a.seen_by_from).length;
  const bWait = $('#bWait'), bAns = $('#bAns'), pill = $('#unreadPill');
  bWait.hidden = !waitUnread; bWait.textContent = waitUnread || '';
  bAns.hidden = !ansUnread; bAns.textContent = ansUnread || '';
  const total = waitUnread + ansUnread;
  pill.hidden = !total;
  pill.textContent = waitUnread ? `${waitUnread} مستنياك` : `${ansUnread} رد جديد`;
  updateChatBadge();

  $$('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === state.view));

  const view = $('#view');
  view.innerHTML = '';
  if (state.view === 'ask') renderAsk(view);
  else if (state.view === 'waiting') renderWaiting(view);
  else renderAnswers(view);
}

function renderAsk(view) {
  const cats = [...new Set(state.questions.map(q => q.category))];
  const chips = el('div', 'chips');
  const mk = (key, label) => {
    const c = el('button', 'chip' + (state.cat === key ? ' on' : ''), label);
    c.addEventListener('click', () => { state.cat = key; render(); });
    chips.appendChild(c);
  };
  mk('all', 'الكل');
  cats.forEach(c => mk(c, c));
  view.appendChild(chips);

  const list = state.cat === 'all' ? state.questions : state.questions.filter(q => q.category === state.cat);
  let currentCat = null;
  list.forEach(q => {
    if (q.category !== currentCat) {
      currentCat = q.category;
      view.appendChild(el('div', 'group-title', currentCat));
    }
    const b = el('button', 'qcard');
    b.appendChild(el('span', 'qt', q.body));
    b.appendChild(el('span', 'arrow', '❯'));
    b.addEventListener('click', () => openSendSheet(q));
    view.appendChild(b);
  });
}

function renderWaiting(view) {
  const list = state.asks
    .filter(a => a.to_id === state.me.id && !a.answer_body)
    .sort((a, b) => (a.seen_by_to - b.seen_by_to) || (new Date(b.created_at) - new Date(a.created_at)));

  if (!list.length) {
    const e = el('div', 'empty');
    e.appendChild(el('span', 'big', '✉'));
    e.appendChild(el('p', null, `مفيش أسئلة مستنياك دلوقتي… ابدأ انت وابعت سؤال لـ ${whoLabel()}`));
    const b = el('button', 'btn ghost', `روح اسأل ${whoLabel()}`);
    b.addEventListener('click', () => { state.view = 'ask'; render(); });
    e.appendChild(b);
    view.appendChild(e);
    return;
  }

  view.appendChild(el('div', 'section-label', `${list.length} سؤال مستني ردك`));
  list.forEach(a => {
    const card = el('button', 'card tap' + (!a.seen_by_to ? ' unread' : ''));
    const from = el('div', 'from');
    if (!a.seen_by_to) from.appendChild(el('span', 'dot'));
    from.appendChild(el('span', null, `من ${nameOf(a.from_id)}`));
    from.appendChild(el('span', null, '·'));
    from.appendChild(el('span', null, timeAgo(a.created_at)));
    card.appendChild(from);
    card.appendChild(el('div', 'q', a.question_body));
    const m = el('div', 'meta', 'دوس عشان ترد ♥');
    card.appendChild(m);
    card.addEventListener('click', () => openAnswerSheet(a));
    view.appendChild(card);
  });
}

function renderAnswers(view) {
  const received = state.asks
    .filter(a => a.from_id === state.me.id && a.answer_body)
    .sort((a, b) => (a.seen_by_from - b.seen_by_from) || (new Date(b.answered_at) - new Date(a.answered_at)));
  const pending = state.asks.filter(a => a.from_id === state.me.id && !a.answer_body);

  if (!received.length && !pending.length) {
    const e = el('div', 'empty');
    e.appendChild(el('span', 'big', '♡'));
    e.appendChild(el('p', null, `لسه مفيش حاجة… ابعت أول سؤال لـ ${whoLabel()} واستنى الرد`));
    const b = el('button', 'btn ghost', 'يلا نسأل');
    b.addEventListener('click', () => { state.view = 'ask'; render(); });
    e.appendChild(b);
    view.appendChild(e);
    return;
  }

  if (received.length) {
    view.appendChild(el('div', 'section-label', 'ردود وصلتلك'));
    received.forEach(a => {
      const card = el('button', 'card tap' + (!a.seen_by_from ? ' unread' : ''));
      const from = el('div', 'from');
      if (!a.seen_by_from) { from.appendChild(el('span', 'dot')); }
      from.appendChild(el('span', null, `${nameOf(a.to_id)} رد على سؤالك`));
      from.appendChild(el('span', null, '·'));
      from.appendChild(el('span', null, timeAgo(a.answered_at)));
      if (!a.seen_by_from) from.appendChild(el('span', 'ribbon', 'رد جديد'));
      card.appendChild(from);
      card.appendChild(el('div', 'q', a.question_body));
      if (a.seen_by_from) card.appendChild(el('div', 'a', a.answer_body));
      else card.appendChild(el('div', 'meta', 'دوس تقرا الرد ♥'));
      card.addEventListener('click', () => openReadSheet(a));
      view.appendChild(card);
    });
  }

  if (pending.length) {
    view.appendChild(el('div', 'section-label', 'لسه مستنية'));
    pending.forEach(a => {
      const card = el('div', 'card');
      const from = el('div', 'from');
      from.appendChild(el('span', null, `بعتها لـ ${nameOf(a.to_id)}`));
      from.appendChild(el('span', null, '·'));
      from.appendChild(el('span', null, timeAgo(a.created_at)));
      card.appendChild(from);
      card.appendChild(el('div', 'q', a.question_body));
      card.appendChild(el('div', 'meta', 'الرد في السكة…'));
      view.appendChild(card);
    });
  }
}

/* ---------- sheets ---------- */
function openSheet(node) {
  const sheet = $('#sheet'), card = $('#sheetCard');
  card.innerHTML = '';
  card.appendChild(el('div', 'sheet-handle'));
  card.appendChild(node);
  sheet.hidden = false;
}
function closeSheet() { $('#sheet').hidden = true; }
$('#sheet').addEventListener('click', e => { if (e.target.classList.contains('sheet-bg')) closeSheet(); });

function openSendSheet(q) {
  const wrap = document.createDocumentFragment();
  wrap.appendChild(el('p', 'sheet-cat', q.category));
  wrap.appendChild(el('h3', 'sheet-q', q.body));
  wrap.appendChild(el('p', 'sheet-hint', `هتتبعت لـ ${whoLabel()}… والرد يرجعلك هنا.`));
  const btn = el('button', 'btn primary', `ابعتها لـ ${whoLabel()}`);
  wrap.appendChild(btn);
  const cancel = el('button', 'btn ghost', 'خلاص، بلاش');
  wrap.appendChild(cancel);
  openSheet(wrap);
  cancel.addEventListener('click', closeSheet);
  btn.addEventListener('click', async () => {
    btn.disabled = true; btn.textContent = 'بتبعت…';
    const { error } = await sb.rpc('send_ask', { qid: q.id });
    if (error) { btn.disabled = false; btn.textContent = 'حصلت مشكلة، جرب تاني'; return; }
    closeSheet();
    toast(`اتبعتت لـ ${whoLabel()} 💌`);
    await reload();
  });
}

async function openAnswerSheet(ask) {
  if (!ask.seen_by_to) { sb.rpc('mark_seen', { aid: ask.id }); }
  const wrap = document.createDocumentFragment();
  wrap.appendChild(el('p', 'sheet-cat', `${ask.category || ''} · من ${nameOf(ask.from_id)}`));
  wrap.appendChild(el('h3', 'sheet-q', ask.question_body));
  wrap.appendChild(el('p', 'sheet-hint', 'اكتب اللي جواك… خد وقتك.'));
  const ta = el('textarea', 'answer-box');
  ta.placeholder = 'ردك هنا…';
  wrap.appendChild(ta);
  const btn = el('button', 'btn primary', 'ابعت الرد');
  wrap.appendChild(btn);
  openSheet(wrap);
  setTimeout(() => ta.focus(), 120);
  btn.addEventListener('click', async () => {
    const body = ta.value.trim();
    if (!body) { toast('اكتب حاجة الأول 🙂'); return; }
    btn.disabled = true; btn.textContent = 'بيبعت…';
    const { error } = await sb.rpc('answer_ask', { aid: ask.id, body });
    if (error) { btn.disabled = false; btn.textContent = 'حصلت مشكلة، جرب تاني'; return; }
    closeSheet();
    toast(`ردك وصل لـ ${nameOf(ask.to_id)} ♥`);
    await reload();
  });
}

async function openReadSheet(ask) {
  if (!ask.seen_by_from) { sb.rpc('mark_seen', { aid: ask.id }); }
  const wrap = document.createDocumentFragment();
  wrap.appendChild(el('p', 'sheet-cat', `${ask.category || ''} · سؤالك`));
  wrap.appendChild(el('h3', 'sheet-q', ask.question_body));
  wrap.appendChild(el('div', 'a', ask.answer_body));
  const meta = el('p', 'sheet-hint', `${nameOf(ask.to_id)} · ${timeAgo(ask.answered_at)}`);
  wrap.appendChild(meta);
  const close = el('button', 'btn primary', 'تمام');
  wrap.appendChild(close);
  openSheet(wrap);
  close.addEventListener('click', closeSheet);
  if (!ask.seen_by_from) { setTimeout(() => reload(), 900); }
}

/* ---------- boot ---------- */
async function boot() {
  $('#boot').hidden = false;
  const ok = await loadAll();
  if (!ok || !state.me) {
    $('#boot').hidden = true;
    $('#signin').hidden = false;
    const err = $('#err');
    err.textContent = state.session ? 'الحساب مش جاهز على السيرفر… جرب تاني' : '';
    err.hidden = !state.session;
    return;
  }
  $('#boot').hidden = true;
  $('#signin').hidden = true;
  $('#app').hidden = false;
  $('#chatFab').hidden = false;
  startRealtime();
  render();
}

async function init() {
  $$('.pick').forEach(b => b.addEventListener('click', () => setWho(b.dataset.who)));
  $('#login').addEventListener('click', doLogin);
  $('#pass').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
  $$('.tab').forEach(t => t.addEventListener('click', () => {
    if (!t.dataset.view) return;
    state.view = t.dataset.view;
    render();
  }));

  const logoutBtn = el('button', 'tab', 'خروج');
  logoutBtn.style.cssText = 'position:fixed;top:6px;inset-inline-start:8px;font-size:11px;color:#8B7566;opacity:.55;z-index:40;padding:4px 8px;flex:0';
  logoutBtn.addEventListener('click', logout);
  document.body.appendChild(logoutBtn);

  initChat();
  initGame();

  const { data: { session } } = await sb.auth.getSession();
  if (session) { state.session = session; await boot(); }
  else showSignin();

  setInterval(() => { if (document.visibilityState === 'visible' && state.me) reload(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.me) reload(); });
}

init();

/* ---------- chat ---------- */
const chatState = { open: false, replyTo: null, lastCount: 0, timer: null };

function timeOf(d) {
  return d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}
function dayLabel(d) {
  const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'النهاردة';
  if (same(d, y)) return 'امبارح';
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
}

async function loadMessages() {
  const { data, error } = await sb.from('messages').select('*').order('created_at');
  if (!error) { state.messages = data || []; }
  return state.messages;
}

function updateChatBadge() {
  const badge = document.getElementById('chatCount');
  if (!badge) return;
  if (!state.me) { badge.hidden = true; return; }
  const n = state.messages.filter(m => m.to_id === state.me.id && !m.seen_by_to).length;
  badge.hidden = !n;
  badge.textContent = n > 9 ? '9+' : String(n);
}

function renderChat(scrollToEnd) {
  const list = document.getElementById('chatList');
  if (!list || !state.me) return;
  const msgs = state.messages.slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 120;
  list.innerHTML = '';
  if (!msgs.length) {
    const e = el('div', 'chat-empty');
    e.appendChild(el('span', 'big', '💬'));
    e.appendChild(el('p', null, `لسه مفيش رسايل… ابدأ انت واكتب حاجة لـ ${whoLabel()}`));
    list.appendChild(e);
    return;
  }
  let lastDay = '';
  msgs.forEach(m => {
    const d = new Date(m.created_at);
    if (d.toDateString() !== lastDay) {
      lastDay = d.toDateString();
      list.appendChild(el('div', 'day', dayLabel(d)));
    }
    const mine = m.from_id === state.me.id;
    const row = el('div', 'msg' + (mine ? ' me' : ''));
    const bubble = el('div', 'bubble');
    if (!mine) bubble.appendChild(el('div', 'who', nameOf(m.from_id)));
    if (m.reply_to_id) {
      const orig = msgs.find(x => x.id === m.reply_to_id);
      const q = el('div', 'quote');
      q.appendChild(el('span', 'q-who', orig ? nameOf(orig.from_id) : ''));
      q.appendChild(el('span', 'q-text', orig ? orig.body : 'رسالة قديمة'));
      bubble.appendChild(q);
    }
    bubble.appendChild(el('div', 'text', m.body));
    bubble.appendChild(el('div', 'time', timeOf(d)));
    bubble.addEventListener('click', () => startReply(m));
    row.appendChild(bubble);
    list.appendChild(row);
  });
  if (scrollToEnd || nearBottom) list.scrollTop = list.scrollHeight;
}

function startReply(m) {
  chatState.replyTo = m;
  document.getElementById('rpWho').textContent = nameOf(m.from_id);
  document.getElementById('rpText').textContent = m.body;
  document.getElementById('replyBar').hidden = false;
  document.getElementById('chatInput').focus();
}
function clearReply() {
  chatState.replyTo = null;
  document.getElementById('replyBar').hidden = true;
}

async function openChat() {
  chatState.open = true;
  document.getElementById('chat').hidden = false;
  document.getElementById('chatFab').hidden = true;
  document.getElementById('chatName').textContent = whoLabel();
  clearReply();
  await loadMessages();
  renderChat(true);
  sb.rpc('mark_chat_seen');
  state.messages.forEach(m => { if (m.to_id === state.me.id) m.seen_by_to = true; });
  updateChatBadge();
  clearInterval(chatState.timer);
  chatState.timer = setInterval(async () => {
    if (!chatState.open || document.visibilityState !== 'visible') return;
    const before = state.messages.length;
    await loadMessages();
    if (state.messages.length !== before) {
      renderChat(true);
      sb.rpc('mark_chat_seen');
      state.messages.forEach(m => { if (m.to_id === state.me.id) m.seen_by_to = true; });
    }
    updateChatBadge();
  }, 6000);
}

function closeChat() {
  chatState.open = false;
  clearInterval(chatState.timer);
  const panel = document.getElementById('chat');
  if (panel) panel.hidden = true;
  const fab = document.getElementById('chatFab');
  if (fab && state.me) fab.hidden = false;
}

async function sendChat() {
  const input = document.getElementById('chatInput');
  const body = (input.value || '').trim();
  if (!body) return;
  const reply_to = chatState.replyTo ? chatState.replyTo.id : null;
  input.value = '';
  input.style.height = 'auto';
  clearReply();
  const { error } = await sb.rpc('send_message', { body, reply_to });
  if (error) { toast('الرسالة مش اتبعتت، جرب تاني'); return; }
  await loadMessages();
  renderChat(true);
  updateChatBadge();
}

function initChat() {
  const fab = document.getElementById('chatFab');
  const close = document.getElementById('chatClose');
  const form = document.getElementById('chatForm');
  const input = document.getElementById('chatInput');
  const cancel = document.getElementById('replyCancel');
  if (!fab) return;
  fab.addEventListener('click', openChat);
  close.addEventListener('click', closeChat);
  cancel.addEventListener('click', clearReply);
  form.addEventListener('submit', e => { e.preventDefault(); sendChat(); });
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 720) { e.preventDefault(); sendChat(); }
  });
}

/* ---------- ludo ---------- */
const LUDO = {
  TRACK: [[6,13],[6,12],[6,11],[6,10],[6,9],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],
          [0,7],[0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[6,5],[6,4],[6,3],[6,2],[6,1],[6,0],
          [7,0],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[9,6],[10,6],[11,6],[12,6],[13,6],[14,6],
          [14,7],[14,8],[13,8],[12,8],[11,8],[10,8],[9,8],[8,9],[8,10],[8,11],[8,12],[8,13],[8,14],
          [7,14],[6,14]],
  START: [0, 26],
  HOME: [[[7,13],[7,12],[7,11],[7,10],[7,9]], [[7,1],[7,2],[7,3],[7,4],[7,5]]],
  SAFE: [0, 8, 13, 21, 26, 34, 39, 47],
  BASE: [[[1.6,10.6],[3.4,10.6],[1.6,12.4],[3.4,12.4]], [[10.6,1.6],[12.6,1.6],[10.6,3.6],[12.6,3.6]]],
  COLORS: ['#8C1C2B', '#C6A15B'],
  LIGHT: ['#F7E3E6', '#F6ECD6']
};

let gameState = null;
let gameChannel = null;

function myLudoSeat() { return state.me && state.me.slug === 'osama' ? 0 : 1; }

function cellFor(seat, pos) {
  if (pos < 0) return null;
  if (pos <= 50) return LUDO.TRACK[(LUDO.START[seat] + pos) % 52];
  if (pos <= 55) return LUDO.HOME[seat][pos - 51];
  return [7, 7];
}

function legalTokens(st, seat, dice) {
  const out = [];
  st.tokens[seat].forEach((pos, i) => {
    if (pos === -1) { if (dice === 6) out.push(i); }
    else if (pos + dice <= 56) out.push(i);
  });
  return out;
}

function boardSVG(st, seat, legal) {
  const S = 20;
  let s = '<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">';
  s += '<rect x="0" y="0" width="300" height="300" rx="14" fill="#FFFCF5"/>';
  s += '<rect x="6" y="186" width="108" height="108" rx="12" fill="' + LUDO.LIGHT[0] + '" stroke="' + LUDO.COLORS[0] + '" stroke-opacity=".25"/>';
  s += '<rect x="186" y="6" width="108" height="108" rx="12" fill="' + LUDO.LIGHT[1] + '" stroke="' + LUDO.COLORS[1] + '" stroke-opacity=".45"/>';

  LUDO.TRACK.forEach((cell, i) => {
    const x = cell[0] * S, y = cell[1] * S;
    const safe = LUDO.SAFE.indexOf(i) >= 0;
    s += '<rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="18" height="18" rx="4" fill="' + (safe ? '#F3E7D2' : '#FFFCF5') + '" stroke="#E3D3BA" stroke-width="1"/>';
    if (safe) s += '<circle cx="' + (x + 10) + '" cy="' + (y + 10) + '" r="3" fill="#C6A15B" opacity=".55"/>';
  });

  [0, 1].forEach(p => {
    LUDO.HOME[p].forEach((cell, k) => {
      const x = cell[0] * S, y = cell[1] * S;
      s += '<rect x="' + (x + 1) + '" y="' + (y + 1) + '" width="18" height="18" rx="4" fill="' + LUDO.COLORS[p] + '" fill-opacity="' + (0.16 + k * 0.1) + '" stroke="' + LUDO.COLORS[p] + '" stroke-opacity=".3"/>';
    });
  });

  s += '<rect x="120" y="120" width="60" height="60" rx="10" fill="#F3E7D2" stroke="#C6A15B" stroke-opacity=".6"/>';
  s += '<path d="M150 132 l14 26 h-28 Z" fill="' + LUDO.COLORS[0] + '" opacity=".85"/>';
  s += '<path d="M150 168 l-14 -26 h28 Z" fill="' + LUDO.COLORS[1] + '" opacity=".85"/>';

  const used = {};
  const points = [];
  [0, 1].forEach(p => {
    st.tokens[p].forEach((pos, i) => {
      let x, y;
      if (pos === -1) {
        const b = LUDO.BASE[p][i];
        x = b[0] * S; y = b[1] * S;
      } else {
        const c = cellFor(p, pos);
        x = (c[0] + 0.5) * S; y = (c[1] + 0.5) * S;
      }
      const key = x + ',' + y;
      used[key] = (used[key] || 0) + 1;
      const shift = (used[key] - 1) * 4.5;
      points.push({ p: p, i: i, x: x + shift, y: y - shift });
    });
  });

  points.forEach(t => {
    const movable = t.p === seat && legal.indexOf(t.i) >= 0;
    const cls = 'tok' + (movable ? ' movable' : '');
    if (movable) {
      s += '<circle pointer-events="none" cx="' + t.x + '" cy="' + t.y + '" r="10" fill="none" stroke="' + LUDO.COLORS[t.p] + '" stroke-opacity=".55" stroke-width="2"/>';
    }
    s += '<circle class="' + cls + '"' + (movable ? ' data-token="' + t.i + '"' : '') + ' cx="' + t.x + '" cy="' + t.y + '" r="7" fill="' + LUDO.COLORS[t.p] + '" stroke="#FFFCF5" stroke-width="2"/>';
    s += '<text pointer-events="none" x="' + t.x + '" y="' + (t.y + 3) + '" text-anchor="middle" font-size="7" fill="#FFFCF5" font-family="sans-serif">' + (t.i + 1) + '</text>';
  });

  s += '</svg>';
  return s;
}

async function loadGame() {
  const res = await sb.from('ludo_games').select('*').eq('id', 1).maybeSingle();
  if (!res.error && res.data) gameState = res.data.state;
  return gameState;
}

function renderGame() {
  if (!gameState || !state.me) return;
  const seat = myLudoSeat();
  const st = gameState;
  const myTurn = st.turn === seat && st.winner === null;
  const legal = (myTurn && st.dice) ? legalTokens(st, seat, st.dice) : [];

  document.getElementById('board').innerHTML = boardSVG(st, seat, legal);
  document.querySelectorAll('.tok[data-token]').forEach(node => {
    node.addEventListener('click', () => doMove(parseInt(node.dataset.token, 10)));
  });

  const msg = document.getElementById('gameMsg');
  if (st.winner !== null) {
    msg.textContent = st.winner === seat ? 'كسبت! 🎉' : whoLabel() + ' كسب 🎉';
  } else if (st.msg) {
    msg.textContent = st.msg;
  } else {
    msg.textContent = myTurn ? 'دورك' : 'دور ' + whoLabel();
  }

  const rollBtn = document.getElementById('rollBtn');
  rollBtn.disabled = !myTurn || !!st.dice;
  rollBtn.textContent = myTurn ? (st.dice ? 'اختار قطعة' : 'ارمي الزهر') : 'مستني دورك';

  const box = document.getElementById('diceBox');
  box.hidden = !st.dice;
  if (st.dice) document.getElementById('diceVal').textContent = st.dice;

  document.getElementById('gameSub').textContent = st.winner !== null ? 'خلصت' : (myTurn ? 'دورك' : 'دور ' + whoLabel());
}

const LUDO_ERR = {
  'not your turn': 'مش دورك',
  'already rolled': 'الزهر اترمي خلاص — اختار قطعة',
  'roll first': 'ارمي الزهر الأول',
  'need a six': 'محتاج ٦ عشان تخرج القطعة',
  'needs exact roll': 'محتاج رقم مظبوط عشان توصل البيت',
  'game over': 'اللعبة خلصت — ابدأ لعبة جديدة'
};

async function doRoll() {
  const res = await sb.rpc('ludo_roll');
  if (res.error) { toast(LUDO_ERR[res.error.message] || 'مش عارف أرمي الزهر'); return; }
  gameState = res.data; renderGame();
}

async function doMove(i) {
  const res = await sb.rpc('ludo_move', { tidx: i });
  if (res.error) { toast(LUDO_ERR[res.error.message] || 'الحركة مش مسموحة'); return; }
  gameState = res.data; renderGame();
}

async function doReset() {
  const res = await sb.rpc('ludo_reset');
  if (res.error) { toast('مش عارف أبدأ لعبة جديدة'); return; }
  gameState = res.data; renderGame();
  toast('لعبة جديدة 🎲');
}

function startGameRealtime() {
  if (gameChannel) return;
  gameChannel = sb.channel('ludo-live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'ludo_games' }, p => {
      if (p.new && p.new.state) { gameState = p.new.state; renderGame(); }
    })
    .subscribe();
}
function stopGameRealtime() {
  if (gameChannel) { sb.removeChannel(gameChannel); gameChannel = null; }
}

async function openGame() {
  document.getElementById('game').hidden = false;
  await loadGame();
  renderGame();
  startGameRealtime();
}
function closeGame() {
  document.getElementById('game').hidden = true;
  stopGameRealtime();
}

/* ---------- backgammon (طاولة) ---------- */
const BG_COLORS = ['#8C1C2B', '#C6A15B'];
let bgState = null, bgChannel = null, bgSel = null;

function myBgSeat() { return state.me && state.me.slug === 'osama' ? 0 : 1; }

function bgPointX(i) {
  if (i <= 5) return { x0: i * 28, bottom: true };
  if (i <= 11) return { x0: (11 - i) * 28, bottom: false };
  if (i <= 17) return { x0: 192 + (i - 12) * 28, bottom: false };
  return { x0: 192 + (i - 18) * 28, bottom: true };
}

function bgCheck(seat, from, to) {
  const st = bgState;
  const dice = st.dice || [];
  if (!dice.length) return 0;
  const bar = st.bar[seat];
  const lo = seat === 0 ? 0 : 18, hi = seat === 0 ? 5 : 23;
  if (bar > 0 && from !== -1) return 0;
  if (bar === 0 && from === -1) return 0;
  let die = 0;
  if (from === -1) {
    if (seat === 0) { if (to < 18 || to > 23) return 0; die = 24 - to; }
    else { if (to < 0 || to > 5) return 0; die = to + 1; }
  } else {
    const c = st.board[from];
    if (seat === 0 ? c <= 0 : c >= 0) return 0;
    if (to === -1) {
      if (bar > 0) return 0;
      for (let i = 0; i < 24; i++) {
        if (i < lo || i > hi) {
          const b = st.board[i];
          if (seat === 0 ? b > 0 : b < 0) return 0;
        }
      }
      die = seat === 0 ? from + 1 : 24 - from;
      if (dice.indexOf(die) >= 0) return die;
      let far = seat === 0 ? -1 : 24;
      for (let i = lo; i <= hi; i++) {
        const b = st.board[i];
        const mine = seat === 0 ? b > 0 : b < 0;
        if (mine) { if (seat === 0) { if (i > far) far = i; } else { if (i < far) far = i; } }
      }
      if (from !== far) return 0;
      const bigger = dice.filter(d => d > die).sort((a, b) => a - b);
      return bigger.length ? bigger[0] : 0;
    }
    die = seat === 0 ? from - to : to - from;
    if (die <= 0) return 0;
  }
  if (dice.indexOf(die) < 0) return 0;
  if (to >= 0) {
    const b = st.board[to];
    if (seat === 0 && b <= -2) return 0;
    if (seat === 1 && b >= 2) return 0;
  }
  return die;
}

function bgDests(seat, from) {
  const out = { points: [], off: false };
  if (from === null || from === undefined) return out;
  for (let t = 0; t < 24; t++) if (bgCheck(seat, from, t) > 0) out.points.push(t);
  if (from >= 0 && bgCheck(seat, from, -1) > 0) out.off = true;
  return out;
}

function bgTri(i) {
  const g = bgPointX(i);
  const x0 = g.x0;
  const pts = g.bottom
    ? x0 + ',290 ' + (x0 + 28) + ',290 ' + (x0 + 14) + ',170'
    : x0 + ',30 ' + (x0 + 28) + ',30 ' + (x0 + 14) + ',150';
  return { pts: pts, x0: x0, bottom: g.bottom };
}

function bgSVG(seat, sel) {
  const st = bgState;
  const dests = bgDests(seat, sel);
  let s = '<svg viewBox="0 0 360 300" xmlns="http://www.w3.org/2000/svg" class="bgsvg">';
  s += '<rect x="0" y="0" width="360" height="300" rx="14" fill="#FFFCF5" stroke="#E3D3BA"/>';

  s += '<rect x="10" y="7" width="96" height="18" rx="9" fill="#F7E3E6"/>';
  s += '<text x="58" y="20" text-anchor="middle" font-size="11" fill="' + BG_COLORS[0] + '" font-family="inherit">خرج ' + st.off[0] + '/15</text>';
  s += '<rect x="254" y="7" width="96" height="18" rx="9" fill="#F6ECD6"/>';
  s += '<text x="302" y="20" text-anchor="middle" font-size="11" fill="' + BG_COLORS[1] + '" font-family="inherit">خرج ' + st.off[1] + '/15</text>';

  s += '<rect x="168" y="30" width="24" height="260" fill="#EFE0C8" stroke="#E3D3BA"/>';

  for (let i = 0; i < 24; i++) {
    const t = bgTri(i);
    const light = (i % 2 === 0);
    const isDest = dests.points.indexOf(i) >= 0;
    const isSel = sel === i;
    const fill = light ? '#F0D9B4' : '#FBF1DF';
    s += '<polygon points="' + t.pts + '" fill="' + fill + '" stroke="#DCC5A2" stroke-width="1"/>';
    if (isDest) s += '<polygon points="' + t.pts + '" fill="#C6A15B" fill-opacity=".4" stroke="#B08A3E" stroke-width="2.5"/>';
    if (isSel) s += '<polygon points="' + t.pts + '" fill="' + BG_COLORS[seat] + '" fill-opacity=".16" stroke="' + BG_COLORS[seat] + '" stroke-width="2"/>';
  }

  const mine = (i) => (seat === 0 ? st.board[i] > 0 : st.board[i] < 0);
  const clickable = (i) => st.turn === seat && st.dice.length > 0 && (bgCheck(seat, i, 0) >= 0) && mine(i);

  for (let i = 0; i < 24; i++) {
    const n = st.board[i];
    if (!n) continue;
    const cnt = Math.abs(n);
    const col = n > 0 ? BG_COLORS[0] : BG_COLORS[1];
    const t = bgTri(i);
    const cx = t.x0 + 14;
    const maxShow = 5;
    for (let k = 0; k < Math.min(cnt, maxShow); k++) {
      const cy = t.bottom ? 279 - k * 17 : 41 + k * 17;
      s += '<circle cx="' + cx + '" cy="' + cy + '" r="8.5" fill="' + col + '" stroke="#FFFCF5" stroke-width="1.5"/>';
    }
    if (cnt > maxShow) {
      const cy = t.bottom ? 279 - maxShow * 17 : 41 + maxShow * 17;
      s += '<text x="' + cx + '" y="' + (cy + 4) + '" text-anchor="middle" font-size="10" fill="' + col + '" font-family="inherit">+' + (cnt - maxShow) + '</text>';
    }
  }

  // bar checkers
  [1, 0].forEach(p => {
    const n = st.bar[p];
    for (let k = 0; k < Math.min(n, 6); k++) {
      const cy = p === 0 ? 279 - k * 17 : 41 + k * 17;
      s += '<circle cx="180" cy="' + cy + '" r="8.5" fill="' + BG_COLORS[p] + '" stroke="#FFFCF5" stroke-width="1.5"/>';
    }
    if (n > 6) s += '<text x="180" y="' + (p === 0 ? 279 - 6 * 17 + 4 : 41 + 6 * 17 + 4) + '" text-anchor="middle" font-size="10" fill="' + BG_COLORS[p] + '" font-family="inherit">+' + (n - 6) + '</text>';
  });

  // click zones
  for (let i = 0; i < 24; i++) {
    const t = bgTri(i);
    const y = t.bottom ? 170 : 30;
    const canSel = st.turn === seat && st.dice.length > 0 && mine(i);
    s += '<rect class="bgzone' + (canSel ? ' bgtap' : '') + '" data-pt="' + i + '" x="' + t.x0 + '" y="' + y + '" width="28" height="120" fill="transparent" style="cursor:' + (canSel ? 'pointer' : 'default') + '"/>';
  }
  if (st.bar[seat] > 0 && st.turn === seat && st.dice.length > 0) {
    s += '<rect class="bgzone bgtap" data-pt="-1" x="168" y="30" width="24" height="260" fill="transparent" style="cursor:pointer"/>';
  }

  s += '</svg>';
  return s;
}

function renderBg() {
  if (!bgState || !state.me) return;
  const seat = myBgSeat();
  const st = bgState;
  const myTurn = st.turn === seat && st.winner === null;
  const mustRoll = myTurn && (st.dice || []).length === 0;

  document.getElementById('bgBoard').innerHTML = bgSVG(seat, bgSel);
  document.querySelectorAll('#bgBoard .bgzone').forEach(node => {
    node.addEventListener('click', () => bgTap(parseInt(node.dataset.pt, 10)));
  });

  const msg = document.getElementById('bgMsg');
  if (st.winner !== null) msg.textContent = st.winner === seat ? 'كسبت! 🎉' : whoLabel() + ' كسب 🎉';
  else if (st.msg) msg.textContent = st.msg;
  else msg.textContent = myTurn ? (mustRoll ? 'ارمي الزهر' : 'اختار قطعة') : 'دور ' + whoLabel();

  const roll = document.getElementById('bgRoll');
  roll.disabled = !mustRoll;
  roll.textContent = myTurn ? (mustRoll ? 'ارمي الزهر' : 'الدور عليك') : 'مستني دورك';

  const diceBox = document.getElementById('bgDice');
  const dice = st.dice || [];
  diceBox.hidden = dice.length === 0;
  diceBox.innerHTML = dice.map(d => '<span class="bgdie">' + d + '</span>').join('');

  const offBtn = document.getElementById('bgOff');
  const d = bgSel === null ? { off: false } : bgDests(seat, bgSel);
  offBtn.hidden = !(myTurn && d.off);
  offBtn.disabled = !(myTurn && d.off);

  document.getElementById('gameSub').textContent = st.winner !== null ? 'خلصت' : (myTurn ? 'دورك' : 'دور ' + whoLabel());
}

function bgTap(pt) {
  const seat = myBgSeat();
  const st = bgState;
  if (!st || st.winner !== null || st.turn !== seat || (st.dice || []).length === 0) return;
  if (bgSel !== null && pt === bgSel) { bgSel = null; renderBg(); return; }
  if (bgSel !== null && pt >= 0 && bgCheck(seat, bgSel, pt) > 0) { doBgMove(bgSel, pt); return; }
  const has = pt === -1 ? st.bar[seat] > 0 : (seat === 0 ? st.board[pt] > 0 : st.board[pt] < 0);
  if (has && (st.bar[seat] === 0 || pt === -1)) { bgSel = pt; renderBg(); return; }
  bgSel = null;
  renderBg();
}

const BG_ERR = {
  'not your turn': 'مش دورك',
  'already rolled': 'الزهر اترمي خلاص',
  'roll first': 'ارمي الزهر الأول',
  'illegal move': 'الحركة دي مش مسموحة',
  'game over': 'اللعبة خلصت — ابدأ لعبة جديدة'
};

async function doBgRoll() {
  const res = await sb.rpc('bg_roll');
  if (res.error) { toast(BG_ERR[res.error.message] || 'مش عارف أرمي الزهر'); return; }
  bgState = res.data; bgSel = null; renderBg();
}

async function doBgMove(from, to) {
  const res = await sb.rpc('bg_move', { p_from: from, p_to: to });
  if (res.error) { toast(BG_ERR[res.error.message] || 'الحركة مش مسموحة'); return; }
  bgState = res.data; bgSel = null; renderBg();
}

async function doBgReset() {
  const res = await sb.rpc('bg_reset');
  if (res.error) { toast('مش عارف أبدأ لعبة جديدة'); return; }
  bgState = res.data; bgSel = null; renderBg();
  toast('طاولة جديدة 🎲');
}

async function loadBg() {
  const res = await sb.from('bg_games').select('*').eq('id', 1).maybeSingle();
  if (!res.error && res.data) bgState = res.data.state;
  return bgState;
}

function startBgRealtime() {
  if (bgChannel) return;
  bgChannel = sb.channel('bg-live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bg_games' }, p => {
      if (p.new && p.new.state) { bgState = p.new.state; bgSel = null; renderBg(); }
    })
    .subscribe();
}
function stopBgRealtime() {
  if (bgChannel) { sb.removeChannel(bgChannel); bgChannel = null; }
}


/* ---------- dominoes (دومينو) ---------- */
let domState = null, domChannel = null, domSel = null;

function myDomSeat() { return state.me && state.me.slug === 'osama' ? 0 : 1; }

function domEnds(st) {
  if (!st.chain.length) return [-1, -1];
  return [Math.floor(st.chain[0] / 10), st.chain[st.chain.length - 1] % 10];
}
function domFitsTile(t, end) { return Math.floor(t / 10) === end || t % 10 === end; }
function domCanPlay(st, seat) {
  const hand = st.hands[seat] || [];
  if (!st.chain.length) return hand.length > 0;
  const e = domEnds(st);
  return hand.some(t => domFitsTile(t, e[0]) || domFitsTile(t, e[1]));
}
function domSides(st, tile) {
  const e = domEnds(st);
  if (!st.chain.length) return [1];
  const out = [];
  if (domFitsTile(tile, e[0])) out.push(-1);
  if (domFitsTile(tile, e[1])) out.push(1);
  return out;
}

const DOM_DOTS = {
  0: [],
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]]
};

function domHalfSVG(x, y, w, h, v, color) {
  let s = '';
  const dots = DOM_DOTS[v] || [];
  const dx = w / 4, dy = h / 4;
  dots.forEach(d => {
    s += '<circle cx="' + (x + dx * (d[0] + 1)) + '" cy="' + (y + dy * (d[1] + 1)) + '" r="' + Math.min(w, h) / 9 + '" fill="' + color + '"/>';
  });
  return s;
}

function domTileSVG(a, b, horizontal, color) {
  color = color || '#8C1C2B';
  const w = horizontal ? 64 : 34, h = horizontal ? 34 : 64;
  let s = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="domtile">';
  s += '<rect x="1" y="1" width="' + (w - 2) + '" height="' + (h - 2) + '" rx="7" fill="#FFFCF5" stroke="' + color + '" stroke-width="1.6"/>';
  if (horizontal) {
    s += '<line x1="' + (w / 2) + '" y1="6" x2="' + (w / 2) + '" y2="' + (h - 6) + '" stroke="' + color + '" stroke-opacity=".35"/>';
    s += domHalfSVG(2, 2, w / 2 - 3, h - 4, a, color);
    s += domHalfSVG(w / 2 + 1, 2, w / 2 - 3, h - 4, b, color);
  } else {
    s += '<line x1="6" y1="' + (h / 2) + '" x2="' + (w - 6) + '" y2="' + (h / 2) + '" stroke="' + color + '" stroke-opacity=".35"/>';
    s += domHalfSVG(2, 2, w - 4, h / 2 - 3, a, color);
    s += domHalfSVG(2, h / 2 + 1, w - 4, h / 2 - 3, b, color);
  }
  s += '</svg>';
  return s;
}

function renderDom() {
  if (!domState || !state.me) return;
  const seat = myDomSeat();
  const st = domState;
  const myTurn = st.turn === seat && st.winner === null;
  const e = domEnds(st);

  let chainHtml = '';
  if (!st.chain.length) chainHtml = '<span class="dom-empty">الطاولة فاضية — ابدأ بأي قطعة</span>';
  else {
    st.chain.forEach((v, i) => {
      const a = Math.floor(v / 10), b = v % 10;
      const canL = domSel !== null && i === 0 && domSides(st, domSel).indexOf(-1) >= 0;
      const canR = domSel !== null && i === st.chain.length - 1 && domSides(st, domSel).indexOf(1) >= 0;
      chainHtml += '<span class="dom-cell' + (canL ? ' dom-drop' : '') + '"' + (canL ? ' data-side="-1"' : '') + '>' + domTileSVG(a, b, true) + '</span>';
      if (canR) chainHtml += '<span class="dom-cell dom-drop" data-side="1"><span class="dom-arrow">▶</span></span>';
    });
  }
  const wrap = document.getElementById('domChain');
  wrap.innerHTML = '<div class="dom-chain-inner">' + chainHtml + '</div>';
  wrap.querySelectorAll('[data-side]').forEach(node => {
    node.addEventListener('click', () => domPlace(parseInt(node.dataset.side, 10)));
  });

  const hand = st.hands[seat] || [];
  const handEl = document.getElementById('domHand');
  handEl.innerHTML = hand.map(t => {
    const a = Math.floor(t / 10), b = t % 10;
    const playable = myTurn && (st.chain.length ? domSides(st, t).length > 0 : true);
    return '<button class="dom-hand' + (domSel === t ? ' sel' : '') + (playable ? ' playable' : '') + '" data-tile="' + t + '">' + domTileSVG(a, b, false) + '</button>';
  }).join('');
  handEl.querySelectorAll('[data-tile]').forEach(node => {
    node.addEventListener('click', () => domTap(parseInt(node.dataset.tile, 10)));
  });

  const msg = document.getElementById('domMsg');
  if (st.winner !== null) {
    if (st.winner === 2) msg.textContent = 'اتقفلت — تعادل';
    else msg.textContent = st.winner === seat ? 'كسبت الجولة! 🎉' : whoLabel() + ' كسب الجولة 🎉';
  } else if (st.msg) msg.textContent = st.msg;
  else msg.textContent = myTurn ? (st.chain.length ? 'اختار قطعة' : 'ابدأ بأي قطعة') : 'دور ' + whoLabel();

  const canP = domCanPlay(st, seat);
  const drawBtn = document.getElementById('domDraw');
  const passBtn = document.getElementById('domPass');
  const showDraw = myTurn && !canP && (st.stock || []).length > 0;
  const showPass = myTurn && !canP && (st.stock || []).length === 0;
  drawBtn.hidden = !showDraw;
  passBtn.hidden = !showPass;
  document.getElementById('domStock').textContent = 'في السحبة: ' + (st.stock || []).length;

  document.getElementById('gameSub').textContent = st.winner !== null ? 'خلصت' : (myTurn ? 'دورك' : 'دور ' + whoLabel());
}

function domTap(tile) {
  const seat = myDomSeat();
  const st = domState;
  if (!st || st.winner !== null || st.turn !== seat) return;
  if (domSel === tile) { domSel = null; renderDom(); return; }
  domSel = tile;
  const sides = domSides(st, tile);
  if (sides.length === 1) { doDomPlay(sides[0], tile); return; }
  renderDom();
}

const DOM_ERR = {
  'not your turn': 'مش دورك',
  'not in hand': 'القطعة دي مش في إيدك',
  'does not match': 'القطعة مش مظبوطة على الطرف ده',
  'draw first': 'اسحب الأول',
  'you can play': 'عندك حركة',
  'stock empty': 'مفيش قطع في السحبة',
  'game over': 'الجولة خلصت — ابدأ جديدة'
};

async function doDomPlay(side, tile) {
  const res = await sb.rpc('dom_play', { side: side, tile: tile });
  if (res.error) { toast(DOM_ERR[res.error.message] || 'الحركة مش مسموحة'); return; }
  domState = res.data; domSel = null; renderDom();
}
async function doDomDraw() {
  const res = await sb.rpc('dom_draw');
  if (res.error) { toast(DOM_ERR[res.error.message] || 'مش عارف أسحب'); return; }
  domState = res.data; domSel = null; renderDom();
}
async function doDomPass() {
  const res = await sb.rpc('dom_pass');
  if (res.error) { toast(DOM_ERR[res.error.message] || 'مش عارف أعدي'); return; }
  domState = res.data; domSel = null; renderDom();
}
async function doDomReset() {
  const res = await sb.rpc('dom_reset');
  if (res.error) { toast('مش عارف أبدأ جولة جديدة'); return; }
  domState = res.data; domSel = null; renderDom();
  toast('جولة دومينو جديدة 🁡');
}
async function loadDom() {
  const res = await sb.from('dom_games').select('*').eq('id', 1).maybeSingle();
  if (!res.error && res.data) domState = res.data.state;
  return domState;
}
function startDomRealtime() {
  if (domChannel) return;
  domChannel = sb.channel('dom-live')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dom_games' }, p => {
      if (p.new && p.new.state) { domState = p.new.state; domSel = null; renderDom(); }
    })
    .subscribe();
}
function stopDomRealtime() {
  if (domChannel) { sb.removeChannel(domChannel); domChannel = null; }
}

/* ---------- games shell ---------- */
let gameMode = 'ludo';

async function openGameMode(mode) {
  gameMode = mode;
  document.querySelectorAll('.gsw').forEach(b => b.classList.toggle('on', b.dataset.game === mode));
  document.getElementById('paneLudo').hidden = mode !== 'ludo';
  document.getElementById('paneBg').hidden = mode !== 'bg';
  document.getElementById('paneDom').hidden = mode !== 'dom';
  document.getElementById('gameTitle').textContent = mode === 'ludo' ? 'لودو' : (mode === 'bg' ? 'طاولة' : 'دومينو');
  stopGameRealtime(); stopBgRealtime(); stopDomRealtime();
  if (mode === 'ludo') { await loadGame(); renderGame(); startGameRealtime(); }
  else if (mode === 'bg') { await loadBg(); bgSel = null; renderBg(); startBgRealtime(); }
  else { await loadDom(); domSel = null; renderDom(); startDomRealtime(); }
}

async function openGameAll() {
  document.getElementById('game').hidden = false;
  await openGameMode(gameMode);
}

function closeGameAll() {
  document.getElementById('game').hidden = true;
  stopGameRealtime();
  stopBgRealtime();
  stopDomRealtime();
}

function initGame() {
  const tab = document.getElementById('gameTab');
  if (!tab) return;
  tab.addEventListener('click', openGameAll);
  document.getElementById('gameClose').addEventListener('click', closeGameAll);
  document.getElementById('rollBtn').addEventListener('click', doRoll);
  document.getElementById('bgRoll').addEventListener('click', doBgRoll);
  document.getElementById('bgOff').addEventListener('click', () => { if (bgSel !== null) doBgMove(bgSel, -1); });
  document.getElementById('domDraw').addEventListener('click', doDomDraw);
  document.getElementById('domPass').addEventListener('click', doDomPass);
  document.querySelectorAll('.gsw').forEach(b => {
    b.addEventListener('click', () => openGameMode(b.dataset.game));
  });
  document.getElementById('gameReset').addEventListener('click', () => {
    const q = gameMode === 'ludo' ? 'نبدأ لعبة لودو جديدة من الأول؟' : (gameMode === 'bg' ? 'نبدأ طاولة جديدة من الأول؟' : 'نبدأ جولة دومينو جديدة؟');
    if (!confirm(q)) return;
    if (gameMode === 'ludo') doReset(); else if (gameMode === 'bg') doBgReset(); else doDomReset();
  });
}
