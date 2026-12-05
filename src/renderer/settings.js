(() => {
'use strict';
// Settings window — Liquid Glass, same building blocks as AttackShark Control Center:
// glass cards, toggles, segmented controls with a sliding thumb, sidebar with a
// spring indicator, autosave with a sync indicator instead of a Save button.
const { fmt } = window.FlickUI;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Build an element from TRUSTED markup (i18n strings, icons). User data goes in via textContent. */
function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

const STATE_KEYS = { starting: 'stStarting', running: 'stRunning', restarting: 'stRestarting', error: 'stError', stopped: 'stStopped' };
const WARN_ICON = '<svg viewBox="0 0 24 24"><path d="M12 4 2.5 20h19z" /><path d="M12 10v4.5M12 17.2v.1" /></svg>';
const ICON = {
  refresh: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6" /></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v12M6 11l6 6 6-6M5 20h14" /></svg>',
};

(async () => {
  const init = await window.flick.init();
  const T = init.strings;
  let S = init.settings;
  document.documentElement.lang = init.lang;
  document.documentElement.classList.toggle('glass', !!init.glass);
  document.documentElement.classList.toggle('own', ['E', 'F'].includes(S.winStyle));
  document.title = `Flick AirPlay — ${T.sTitle}`;

  for (const [id, key] of Object.entries({ navGeneral: 'sGeneral', navPlayer: 'sPlayer', navMedia: 'navMedia', navUpdates: 'sUpdates', sideLabel: 'sideLabel' })) $('#' + id).textContent = T[key];
  $('#winMin').title = T.winMin;
  $('#winClose').title = T.winClose;
  $('#winMin').onclick = () => window.flick.winMinimize();
  $('#winClose').onclick = () => window.flick.winClose();

  /* ---------------- controls ---------------- */
  const setters = {};   // settings key -> fn(value) that updates the control without saving

  function toggle(key) {
    const el = h(`<button class="toggle" role="switch"></button>`);
    const set = (v) => { el.classList.toggle('on', !!v); el.setAttribute('aria-checked', String(!!v)); };
    set(S[key]);
    el.addEventListener('click', () => { const v = !el.classList.contains('on'); set(v); save({ [key]: v }); });
    setters[key] = set;
    return el;
  }

  function seg(key, options) {
    const el = h(`<div class="seg"><i class="thumb"></i></div>`);
    const thumb = el.firstElementChild;
    const place = (animate = true) => {
      const b = $('button.active', el);
      if (!b || !b.offsetWidth) { thumb.style.opacity = 0; return; }
      thumb.style.opacity = 1;
      if (!animate) thumb.style.transition = 'none';
      thumb.style.width = b.offsetWidth + 'px';
      thumb.style.transform = `translateX(${b.offsetLeft - 4}px)`;
      if (!animate) requestAnimationFrame(() => { thumb.style.transition = ''; });
    };
    for (const o of options) {
      const b = h(`<button></button>`);
      b.textContent = o.label;
      b.dataset.v = o.v;
      b.addEventListener('click', () => {
        if (b.classList.contains('active')) return;
        $$('button', el).forEach((x) => x.classList.remove('active'));
        b.classList.add('active'); place(); save({ [key]: o.v });
      });
      el.appendChild(b);
    }
    const set = (v) => { $$('button', el).forEach((x) => x.classList.toggle('active', x.dataset.v === String(v))); place(); };
    set(S[key]);
    new ResizeObserver(() => place(false)).observe(el);
    setters[key] = set;
    return el;
  }

  function select(key, options) {
    const el = h(`<select class="textbox"></select>`);
    const fill = (opts) => { el.innerHTML = ''; for (const o of opts) el.add(new Option(o.label, o.v)); };
    fill(options);
    const set = (v) => { el.value = [...el.options].some((o) => o.value === String(v)) ? String(v) : (el.options[0] && el.options[0].value); };
    set(S[key]);
    el.addEventListener('change', () => save({ [key]: el.value }));
    setters[key] = set;
    el.refill = (opts) => { fill(opts); set(S[key]); };
    return el;
  }

  function card(cls = '') { return h(`<div class="glass lit card ${cls}"></div>`); }
  function title(c, text, sub) {
    const t = h('<h3></h3>'); t.textContent = text; c.appendChild(t);
    if (sub) { const p = h('<p class="sub"></p>'); p.textContent = sub; c.appendChild(p); }
  }
  function row(label, hint, control, stack = false) {
    const r = h(`<div class="card-row${stack ? ' stack' : ''}"><div><div class="label"></div><div class="hint"></div></div></div>`);
    $('.label', r).textContent = label;
    if (hint) $('.hint', r).textContent = hint; else $('.hint', r).remove();
    if (control) r.appendChild(control);
    return r;
  }

  /* ---------------- autosave ---------------- */
  let pending = 0;
  function sync(state) {
    $('#syncState').classList.toggle('busy', state !== 'saved');
    $('#syncText').textContent = state === 'saved' ? T.syncSaved : state === 'restart' ? T.syncRestart : T.syncSaving;
  }
  sync('saved');
  const ENGINE_KEYS = ['deviceName', 'taperVolume', 'allowTakeover', 'video', 'videoFullscreen', 'audioSink'];
  async function save(patch) {
    pending++;
    sync(Object.keys(patch).some((k) => ENGINE_KEYS.includes(k)) ? 'restart' : 'saving');
    try {
      S = await window.flick.saveSettings(patch);
    } finally {
      if (--pending === 0) setTimeout(() => { if (!pending) sync('saved'); }, 350);
    }
    applySettings(S);
  }
  function applySettings(s) {
    S = s;
    for (const [k, set] of Object.entries(setters)) set(s[k]);
    $('#sideName').textContent = s.deviceName;
  }

  /* ---------------- pages ---------------- */
  function head(page, h1, p) {
    page.innerHTML = '';
    const hd = h('<div class="page-head"><h1></h1><p></p></div>');
    $('h1', hd).textContent = h1; $('p', hd).textContent = p;
    page.appendChild(hd);
    const grid = h('<div class="stagger grid"></div>');
    page.appendChild(grid);
    return grid;
  }

  // ---- General
  const engineCard = card();
  {
    const g = head($('#page-general'), T.sGeneral, T.pgGeneralSub);
    const c = card();
    const name = h('<input class="textbox" maxlength="48" spellcheck="false">');
    name.value = S.deviceName;
    let timer = null;
    const commit = () => {
      clearTimeout(timer);
      const v = name.value.trim();
      if (!v) { name.value = S.deviceName; return; }
      if (v !== S.deviceName) save({ deviceName: v });
    };
    name.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(commit, 1200); });
    name.addEventListener('blur', commit);
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    setters.deviceName = (v) => { if (document.activeElement !== name) name.value = v; };
    c.appendChild(row(T.sDeviceName, T.sDeviceNameHint, name, true));
    c.appendChild(row(T.sLanguage, null, seg('language', [
      { v: 'auto', label: T.langAutoShort }, { v: 'uk', label: 'UA' }, { v: 'ru', label: 'RU' }, { v: 'en', label: 'EN' },
    ])));
    c.appendChild(row(T.sAutostart, null, toggle('autostart')));
    g.appendChild(c);

    title(engineCard, T.sStatus);
    engineCard.appendChild(h('<div class="card-row stack"><div class="state-line" id="stateLine"><span class="dot"></span><span id="stateText"></span></div><div id="notes" class="grid" style="gap:8px"></div></div>'));
    const btns = h(`<div class="card-row"><div class="hint" id="engineHint"></div><div class="btns"><button class="btn ghost sm" id="btnRestart">${ICON.refresh}<span></span></button><button class="btn ghost sm" id="btnLogs">${ICON.folder}<span></span></button></div></div>`);
    $('#btnRestart span', btns).textContent = T.sRestart;
    $('#btnLogs span', btns).textContent = T.sLogs;
    $('#engineHint', btns).textContent = T.engineHint;
    $('#btnRestart', btns).onclick = () => window.flick.restartEngine();
    $('#btnLogs', btns).onclick = () => window.flick.openLogs();
    engineCard.appendChild(btns);
    g.appendChild(engineCard);

    const look = card();
    title(look, T.cardLook);
    look.appendChild(row(T.sWinStyle, T.sWinStyleHint, seg('winStyle', ['A', 'B', 'C', 'D', 'E', 'F'].map((v) => ({ v, label: v })))));
    g.appendChild(look);
  }

  // ---- Player
  const displaySelect = select('fullscreenDisplay', displayOptions(init.displays));
  function displayOptions(list) { return [{ v: 'auto', label: T.sDisplayAuto }, ...list.map((d) => ({ v: d.id, label: d.label }))]; }
  {
    const g = head($('#page-player'), T.sPlayer, T.pgPlayerSub);
    const mini = card();
    title(mini, T.cardMini);
    mini.appendChild(row(T.sShowMini, null, toggle('showMiniOnPlay')));
    mini.appendChild(row(T.sPinned, T.sPinnedHint, toggle('miniPinned')));
    mini.appendChild(row(T.sOnTop, T.sOnTopHint, toggle('miniAlwaysOnTop')));
    mini.appendChild(row(T.sMediaKeys, T.sMediaKeysHint, toggle('mediaKeys')));
    g.appendChild(mini);
    const full = card();
    title(full, T.cardFull);
    full.appendChild(row(T.sAutoFull, null, toggle('autoFullscreen')));
    full.appendChild(row(T.sFullDisplay, null, displaySelect));
    g.appendChild(full);
  }

  // ---- Sound & video
  {
    const g = head($('#page-media'), T.navMedia, T.pgMediaSub);
    const snd = card();
    title(snd, T.sSound);
    snd.appendChild(row(T.sTaper, null, toggle('taperVolume')));
    snd.appendChild(row(T.sAudioSink, null, select('audioSink', [
      { v: 'auto', label: T.sAudioDefault }, { v: 'wasapi2sink', label: 'WASAPI 2' }, { v: 'wasapisink', label: 'WASAPI' }, { v: 'directsoundsink', label: 'DirectSound' },
    ])));
    g.appendChild(snd);
    const vid = card();
    title(vid, T.cardVideo, T.sVideoHint);
    vid.appendChild(row(T.sVideo, null, toggle('video')));
    vid.appendChild(row(T.sVideoFull, null, toggle('videoFullscreen')));
    g.appendChild(vid);
    const conn = card();
    title(conn, T.sConnection);
    conn.appendChild(row(T.sTakeover, null, toggle('allowTakeover')));
    g.appendChild(conn);
  }

  // ---- Updates
  const up = card();
  {
    const g = head($('#page-updates'), T.sUpdates, T.pgUpdatesSub);
    up.appendChild(h('<div class="kicker" id="upKicker"></div>'));
    up.appendChild(h('<div class="ver-big num" id="upVer"></div>'));
    up.appendChild(h('<div class="up-status" id="upStatus"></div>'));
    up.appendChild(h('<div class="bar-wrap" id="upBar" hidden><i id="upFill"></i></div>'));
    const btns = h(`<div class="btns" style="margin-top:16px"><button class="btn primary" id="upInstall" hidden>${ICON.down}<span></span></button><button class="btn ghost" id="upCheck">${ICON.refresh}<span></span></button></div>`);
    $('#upInstall span', btns).textContent = T.upInstall;
    $('#upCheck span', btns).textContent = T.upCheck;
    up.appendChild(btns);
    $('#upKicker', up).textContent = T.upCurrent;
    g.appendChild(up);
    const auto = card();
    auto.appendChild(row(T.sAutoUpdate, T.sAutoUpdateHint, toggle('autoUpdate')));
    g.appendChild(auto);
    $('#upCheck', up).onclick = () => window.flick.checkUpdate();
    $('#upInstall', up).onclick = (e) => { e.currentTarget.disabled = true; window.flick.installUpdate(); };
  }

  /* ---------------- live state ---------------- */
  let engine = init.engine;
  let player = init.state;
  function renderStatus() {
    const st = engine.state || 'stopped';
    const txt = fmt(T[STATE_KEYS[st]] || st, { error: engine.error || '?' });
    // title-bar pill: what's happening right now
    const pill = $('#pill');
    let pillState = st === 'running' ? 'running' : st;
    let pillText = txt;
    if (st === 'running' && player && player.status && player.status !== 'idle') {
      pillState = 'playing';
      const dev = player.device ? player.device.deviceName : 'iPhone';
      pillText = player.title ? `${player.title}${player.artist ? ' — ' + player.artist : ''}` : fmt(T.trayConnected, { device: dev });
    }
    pill.className = `status-pill glass-chip ${pillState}`;
    $('#pillText').textContent = pillText;
    // receiver card
    $('#stateLine').className = `state-line ${st}`;
    $('#stateText').textContent = txt;
    const notes = $('#notes');
    notes.innerHTML = '';
    for (const w of [engine.videoFallback ? T.videoFallback : '', engine.networkWarning || ''].filter(Boolean)) {
      const n = h(`<div class="note">${WARN_ICON}<span></span></div>`);
      $('span', n).textContent = w;
      notes.appendChild(n);
    }
    notes.hidden = !notes.children.length;
  }
  function renderUpdate(u) {
    $('#upVer').textContent = u.current || init.version;
    const text = {
      disabled: T.upDisabled, idle: T.upIdle, checking: T.upChecking, uptodate: T.upLatest,
      downloading: fmt(T.upDownloading, { v: u.version, p: u.percent || 0 }),
      downloaded: fmt(T.upReady, { v: u.version }),
      installing: fmt(T.upInstalling, { v: u.version }),
      error: fmt(T.upError, { error: u.error }),
    }[u.status] || '';
    const st = $('#upStatus');
    st.textContent = text;
    st.className = `up-status${u.status === 'error' ? ' err' : u.status === 'downloaded' ? ' ready' : ''}`;
    $('#upBar').hidden = u.status !== 'downloading';
    $('#upFill').style.width = `${u.percent || 0}%`;
    $('#upCheck').hidden = u.status === 'downloaded';
    $('#upCheck').disabled = ['disabled', 'checking', 'downloading', 'installing'].includes(u.status);
    $('#upInstall').hidden = u.status !== 'downloaded';
    $('#updBadge').hidden = u.status !== 'downloaded';
  }
  renderStatus();
  renderUpdate(init.update);
  applySettings(S);
  window.flick.onEngine((e) => { engine = e; renderStatus(); });
  window.flick.onState((s) => { const changed = !player || s.status !== player.status || s.title !== player.title; player = s; if (changed) renderStatus(); });
  window.flick.onUpdate(renderUpdate);
  window.flick.onSettings && window.flick.onSettings(applySettings);
  window.flick.onGlass && window.flick.onGlass((on) => document.documentElement.classList.toggle('glass', !!on));
  window.flick.onDisplaysChanged(async () => {
    const fresh = await window.flick.init();
    displaySelect.refill(displayOptions(fresh.displays));
  });

  /* ---------------- navigation: one long scroll, the sidebar is a table of contents ---------------- */
  const scroller = $('#page');
  const sections = $$('.section', scroller);
  function setActive(name) {
    const btn = $(`.nav-item[data-page="${name}"]`);
    if (!btn || btn.classList.contains('active')) return;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
    $('#navIndicator').style.transform = `translateY(${btn.offsetTop}px)`;
  }
  // scroll-spy: the section whose top passed the upper third of the view is the current one
  let lockUntil = 0;
  function spy() {
    if (Date.now() < lockUntil) return;
    const top = scroller.scrollTop;
    let current = sections[0];
    if (top + scroller.clientHeight >= scroller.scrollHeight - 4) current = sections[sections.length - 1];
    else for (const s of sections) if (s.offsetTop - top <= scroller.clientHeight * 0.33) current = s;
    setActive(current.id.replace('page-', ''));
  }
  scroller.addEventListener('scroll', () => requestAnimationFrame(spy), { passive: true });
  function go(name, smooth = true) {
    const s = $('#page-' + name) || sections[0];
    setActive(s.id.replace('page-', ''));
    lockUntil = smooth ? Date.now() + 700 : 0;     // don't let the spy fight the smooth scroll
    scroller.scrollTo({ top: s.offsetTop - 4, behavior: smooth ? 'smooth' : 'auto' });
  }
  $$('.nav-item').forEach((b) => b.addEventListener('click', () => go(b.dataset.page)));
  $('#navIndicator').style.transform = `translateY(${$('.nav-item.active').offsetTop}px)`;
  scroller.classList.add('enter');
  if (init.page) go(init.page, false);

  /* pointer-following light on glass */
  document.addEventListener('pointermove', (e) => {
    const g = e.target.closest && e.target.closest('.glass.lit');
    if (!g) return;
    const r = g.getBoundingClientRect();
    g.style.setProperty('--mx', e.clientX - r.left + 'px');
    g.style.setProperty('--my', e.clientY - r.top + 'px');
  });
})();
})();
