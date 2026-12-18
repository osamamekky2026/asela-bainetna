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
  $$('.tab').forEach(t => t.addEventListener('click', () => { state.view = t.dataset.view; render(); }));

  const logoutBtn = el('button', 'tab', 'خروج');
  logoutBtn.style.cssText = 'position:fixed;top:6px;inset-inline-start:8px;font-size:11px;color:#8B7566;opacity:.55;z-index:40;padding:4px 8px;flex:0';
  logoutBtn.addEventListener('click', logout);
  document.body.appendChild(logoutBtn);

  initChat();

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
