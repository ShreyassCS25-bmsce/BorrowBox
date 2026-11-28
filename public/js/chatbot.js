/* BorrowBot — floating AI assistant widget.
   Loaded on every page (see the <script> tag in each HTML file). It builds its own
   markup, so nothing has to be duplicated in the page templates.
   Talks to POST /api/chat; the AI key never reaches the browser. */
(function () {
  'use strict';
  if (window.__borrowBot) return;
  window.__borrowBot = true;

  var WELCOME = "Hey! 👋 Welcome to BorrowBox. I'm BorrowBot, your personal rental assistant. How can I help you today?";
  var QUICK = [
    { label: '🔍 Find Items', text: 'Help me find items to borrow' },
    { label: '📦 How to Rent', text: 'How do I rent an item?' },
    { label: '🏷️ List My Product', text: 'How do I list my product?' },
    { label: '📋 My Rental Requests', text: 'Show my rental requests' },
    { label: '💰 Pricing Help', text: 'How does pricing and security deposit work?' },
    { label: '❓ Frequently Asked Questions', text: 'What are the frequently asked questions about BorrowBox?' }
  ];
  // Used only if the server itself can't be reached at all.
  var OFFLINE_FAQ = [
    [/register|sign ?up|account|log ?in|password/i, 'Use the login page: "Create account" to register with your name, a 10-digit phone number and a password, or log in with your phone number and password.'],
    [/list|upload|lend/i, 'Providers can open "List an Item", add a title, category, price per day, location, an image and a description, then publish.'],
    [/rent|borrow|request/i, 'Open Explore Items, click an item, choose pick-up and return times and press "Send request". Track the answer on the Notifications tab.'],
    [/price|deposit|pay/i, 'Each listing shows a price per day set by the provider. BorrowBox does not process payments or deposits; agree on those with the provider.']
  ];
  var STORE = 'bb_chat_v1';
  var MAX_LEN = 500;

  var state = { open: false, busy: false, messages: [] };

  // ---------- storage (best effort) ----------
  function load() {
    try { var s = JSON.parse(sessionStorage.getItem(STORE) || 'null'); if (s && Array.isArray(s.messages)) { state.messages = s.messages; state.open = !!s.open; } } catch (e) {}
  }
  function save() {
    try { sessionStorage.setItem(STORE, JSON.stringify({ messages: state.messages.slice(-60), open: state.open })); } catch (e) {}
  }

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function time(t) { try { return new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } }
  function rich(text) {
    // escape first, then allow only **bold** and "- " bullets
    var lines = esc(text).split(/\r?\n/), html = '', inList = false;
    lines.forEach(function (ln) {
      var m = /^\s*(?:[-•*]\s+)(.*)$/.exec(ln);
      if (m) { if (!inList) { html += '<ul>'; inList = true; } html += '<li>' + bold(m[1]) + '</li>'; }
      else { if (inList) { html += '</ul>'; inList = false; } if (ln.trim()) html += '<p>' + bold(ln) + '</p>'; }
    });
    if (inList) html += '</ul>';
    return html || '<p></p>';
  }
  function bold(s) { return s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }

  var BOT_SVG = '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><line x1="24" y1="5" x2="24" y2="11" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="4.5" r="2.6" fill="currentColor"/><rect x="8" y="11" width="32" height="27" rx="11" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="2.6"/><rect x="3.5" y="21" width="4" height="9" rx="2" fill="currentColor"/><rect x="40.5" y="21" width="4" height="9" rx="2" fill="currentColor"/><circle cx="17.5" cy="23" r="3.4" fill="currentColor"/><circle cx="30.5" cy="23" r="3.4" fill="currentColor"/><path d="M17 31c2 2.2 4.2 3.2 7 3.2s5-1 7-3.2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
  var X_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var SEND_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>';

  // ---------- DOM ----------
  var root, win, body, input, sendBtn, launch;

  function build() {
    root = document.createElement('div');
    root.className = 'bb-chat';
    root.innerHTML =
      '<div class="bb-chat-win" id="bbChatWin" role="dialog" aria-label="BorrowBot chat" aria-hidden="true">' +
        '<div class="bb-chat-head">' +
          '<div class="bb-chat-avatar">' + BOT_SVG + '</div>' +
          '<div class="bb-chat-title"><strong>BorrowBot</strong><span>Rental assistant</span></div>' +
          '<button type="button" class="bb-clear" title="Clear chat" aria-label="Clear chat">🗑 Clear</button>' +
          '<button type="button" class="bb-x" title="Close" aria-label="Close chat">' + '✕' + '</button>' +
        '</div>' +
        '<div class="bb-chat-body" id="bbChatBody" aria-live="polite"></div>' +
        '<div class="bb-chat-foot">' +
          '<form class="bb-form" autocomplete="off">' +
            '<textarea rows="1" maxlength="' + MAX_LEN + '" placeholder="Ask BorrowBot anything…" aria-label="Message BorrowBot"></textarea>' +
            '<button type="submit" class="bb-send" aria-label="Send message" disabled>' + SEND_SVG + '</button>' +
          '</form>' +
          '<div class="bb-foot-note">AI can make mistakes. Never share card details, PINs or OTPs.</div>' +
        '</div>' +
      '</div>' +
      '<span class="bb-chat-tip">Need help? Ask BorrowBot 👋</span>' +
      '<button type="button" class="bb-chat-launch" aria-label="Open BorrowBot chat" aria-expanded="false" aria-controls="bbChatWin">' +
        '<span class="ic-bot">' + BOT_SVG + '</span><span class="ic-close">' + X_SVG + '</span>' +
      '</button>';
    document.body.appendChild(root);

    win = root.querySelector('.bb-chat-win');
    body = root.querySelector('.bb-chat-body');
    input = root.querySelector('textarea');
    sendBtn = root.querySelector('.bb-send');
    launch = root.querySelector('.bb-chat-launch');

    launch.addEventListener('click', function () { toggle(); });
    root.querySelector('.bb-x').addEventListener('click', function () { toggle(false); });
    root.querySelector('.bb-clear').addEventListener('click', clearChat);
    root.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); submit(); });
    input.addEventListener('input', function () { autosize(); sendBtn.disabled = state.busy || !input.value.trim(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
    win.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); launch.focus(); } });
    body.addEventListener('click', function (e) {
      var q = e.target.closest('[data-quick]');
      if (q) { send(QUICK[+q.getAttribute('data-quick')].text); return; }
      if (e.target.closest('.bb-retry')) retry();
    });
  }

  function autosize() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 96) + 'px'; }

  function toggle(force) {
    state.open = typeof force === 'boolean' ? force : !state.open;
    root.classList.toggle('is-open', state.open);
    root.classList.add('tip-seen');
    win.setAttribute('aria-hidden', String(!state.open));
    launch.setAttribute('aria-expanded', String(state.open));
    launch.setAttribute('aria-label', state.open ? 'Close BorrowBot chat' : 'Open BorrowBot chat');
    if (state.open) { setTimeout(function () { input.focus({ preventScroll: true }); scrollDown(); }, 180); }
    save();
  }

  // ---------- rendering ----------
  function msgHTML(m, i) {
    var cls = m.role === 'user' ? 'user' : 'bot';
    if (m.error) cls += ' err';
    var inner = '<div class="bb-bubble">' + rich(m.content) + '</div>';
    if (m.items && m.items.length) {
      inner += '<div class="bb-cards">' + m.items.map(cardHTML).join('') + '</div>';
    }
    if (m.retry) inner += '<button type="button" class="bb-retry">↻ Try again</button>';
    return '<div class="bb-msg ' + cls + '">' + inner + '<span class="bb-time">' + time(m.time) + '</span></div>';
  }
  function cardHTML(it) {
    var pic = it.image ? '<img src="' + esc(it.image) + '" alt="" loading="lazy" onerror="this.outerHTML=\'<span class=&quot;bb-ph&quot;>📦</span>\'">' : '<span class="bb-ph">📦</span>';
    return '<a class="bb-card" href="/explore.html?item=' + encodeURIComponent(it.id) + '">' + pic +
      '<div class="bb-card-info"><b>' + esc(it.title) + '</b>' +
      '<span class="bb-price">₹' + Number(it.price || 0) + ' / day</span>' +
      '<small>' + esc(it.category) + ' · ⌖ ' + esc(it.location) + '</small>' +
      '<span class="bb-pill ' + esc(it.state) + '">' + esc(it.availability) + '</span></div></a>';
  }
  function quickHTML() {
    return '<div class="bb-quick">' + QUICK.map(function (q, i) { return '<button type="button" data-quick="' + i + '">' + esc(q.label) + '</button>'; }).join('') + '</div>';
  }
  function render() {
    var html = '';
    state.messages.forEach(function (m, i) { html += msgHTML(m, i); if (m.welcome) html += state.messages.length === 1 ? quickHTML() : ''; });
    if (state.busy) html += '<div class="bb-msg bot bb-typing" aria-label="BorrowBot is typing"><div class="bb-bubble"><i></i><i></i><i></i></div></div>';
    body.innerHTML = html;
    scrollDown();
  }
  function scrollDown() { body.scrollTop = body.scrollHeight; }

  // ---------- chat logic ----------
  function addWelcome() { state.messages = [{ role: 'assistant', content: WELCOME, time: Date.now(), welcome: true }]; }
  function clearChat() { state.busy = false; addWelcome(); sendBtn.disabled = true; input.value = ''; autosize(); render(); save(); }

  function submit() {
    var text = input.value.trim();
    if (!text || state.busy) return;       // empty messages are never sent
    input.value = ''; autosize(); sendBtn.disabled = true;
    send(text);
  }

  function history() {
    return state.messages.filter(function (m) { return !m.welcome && !m.error; })
      .map(function (m) { return { role: m.role, content: m.content }; }).slice(-20);
  }

  function send(text, isRetry) {
    if (state.busy) return;
    text = String(text).trim().slice(0, MAX_LEN);
    if (!text) return;
    if (!isRetry) state.messages.push({ role: 'user', content: text, time: Date.now() });
    state.busy = true; sendBtn.disabled = true; render(); save();

    fetch('/api/chat', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history() })
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, d: d }; });
    }).then(function (res) {
      state.busy = false;
      if (res.ok && res.d.reply) {
        state.messages.push({ role: 'assistant', content: res.d.reply, items: res.d.items || [], fallback: !!res.d.fallback, retry: !!res.d.fallback && res.d.aiConfigured !== false, time: Date.now() });
      } else {
        state.messages.push({ role: 'assistant', error: true, retry: res.status !== 400, time: Date.now(),
          content: (res.d && res.d.error) || 'Sorry, something went wrong. Please try again.' });
      }
    }).catch(function () {
      state.busy = false;
      var faq = OFFLINE_FAQ.filter(function (f) { return f[0].test(text); })[0];
      state.messages.push({ role: 'assistant', error: true, retry: true, time: Date.now(),
        content: "I can't reach BorrowBox right now. " + (faq ? faq[1] : 'Please check your connection and try again.') });
    }).then(function () { sendBtn.disabled = !input.value.trim(); render(); save(); if (state.open) input.focus({ preventScroll: true }); });
  }

  function retry() {
    // drop the failed/fallback answer and ask again with the same question
    var last = state.messages[state.messages.length - 1];
    if (!last || last.role !== 'assistant' || !(last.error || last.fallback)) return;
    state.messages.pop();
    var u = state.messages[state.messages.length - 1];
    if (u && u.role === 'user') send(u.content, true);
  }

  // ---------- start ----------
  function start() {
    load();
    build();
    if (!state.messages.length) addWelcome();
    // A reload mid-request would leave a user message with no answer: offer a retry.
    var l = state.messages[state.messages.length - 1];
    if (l && l.role === 'user') state.messages.push({ role: 'assistant', error: true, retry: true, time: Date.now(), content: 'That message was interrupted. Want me to try again?' });
    render();
    if (state.open) { root.classList.add('is-open', 'tip-seen'); win.setAttribute('aria-hidden', 'false'); launch.setAttribute('aria-expanded', 'true'); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
