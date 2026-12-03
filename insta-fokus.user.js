// ==UserScript==
// @name         Insta-Fokus
// @namespace    insta-fokus
// @version      1.1.0
// @description  Instagram im Browser ohne Doomscrolling: blendet den Reels-Feed, Explore, vorgeschlagene Beiträge und Werbung aus. Reels von abonnierten Konten und zugeschickte Reels bleiben einzeln ansehbar.
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/Florian-Huber2005/insta-fokus/main/insta-fokus.user.js
// @downloadURL  https://raw.githubusercontent.com/Florian-Huber2005/insta-fokus/main/insta-fokus.user.js
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;
  if (window.__instaFokus) return;
  window.__instaFokus = true;

  // ---------------------------------------------------------------------------
  // Einstellungen: hier anpassen
  // ---------------------------------------------------------------------------
  const CONFIG = {
    // Startseite auf den Feed „Abonniert“ umleiten (nur Konten, denen du folgst,
    // chronologisch). Unterstützt Instagram das nicht, passiert einfach nichts.
    followingFeed: true,

    // Suche erlauben (ohne das Explore-Raster darunter).
    allowSearch: true,

    // Einzelne Reels öffnen erlauben, z. B. aus Nachrichten oder dem Feed.
    // Das Weiterwischen zum nächsten Reel wird trotzdem gesperrt.
    allowSingleReels: true,

    hideSuggestedPosts: true, // „Vorgeschlagen für dich“-Beiträge und -Reels im Feed
    hideSuggestedAccounts: true, // Kästen mit vorgeschlagenen Konten
    hideAds: true, // „Gesponsert“-Beiträge
    stopFeedWhenCaughtUp: true, // nach „Du bist auf dem neuesten Stand“ ist Schluss
    hideAppPrompts: true, // „In App öffnen“-Banner und -Hinweise ausblenden

    // Notausgang: so schwer soll das Umgehen sein
    bypass: {
      waitSeconds: 60, // Wartezeit; läuft nur, solange die Seite sichtbar ist
      minutes: 15, // so lange ist danach alles freigeschaltet
      maxPerDay: 2, // Entsperrungen pro Tag (null = unbegrenzt)
      sentence: 'Ich entscheide mich bewusst dafür, jetzt Zeit mit Reels zu verbringen.',
    },
  };

  // Texte, an denen Instagram-Elemente erkannt werden (Deutsch + Englisch).
  // Verglichen wird klein geschrieben und ohne überflüssige Leerzeichen.
  const LABELS = {
    suggested: [
      'vorgeschlagen für dich',
      'vorschläge für dich',
      'für dich vorgeschlagen',
      'vorgeschlagene beiträge',
      'vorgeschlagene reels',
      'suggested for you',
      'suggested posts',
      'suggested reels',
    ],
    ads: ['gesponsert', 'sponsored'],
    // Präfixe: der Text muss damit beginnen
    caughtUp: ['du bist auf dem neuesten stand', 'du bist jetzt auf dem neuesten stand', "you're all caught up"],
    // Knöpfe/Hinweise, die zur App schicken wollen (exakter Text)
    appPrompt: [
      'in app öffnen',
      'in der app öffnen',
      'app öffnen',
      'instagram öffnen',
      'instagram-app öffnen',
      'in der app ansehen',
      'app verwenden',
      'app nutzen',
      'app herunterladen',
      'app laden',
      'open app',
      'open in app',
      'open instagram',
      'use the app',
      'use app',
      'get the app',
      'download app',
      'see this in the app',
    ],
    // Knöpfe, mit denen sich „Nutze die App“-Dialoge schließen lassen
    dismiss: [
      'jetzt nicht',
      'nicht jetzt',
      'weiter im browser',
      'im browser fortfahren',
      'im browser weiter',
      'abbrechen',
      'schließen',
      'not now',
      'continue in browser',
      'continue on web',
      'cancel',
      'close',
    ],
  };

  // ---------------------------------------------------------------------------
  // Hilfsfunktionen
  // ---------------------------------------------------------------------------
  const norm = (s) =>
    String(s)
      .replace(/[‘’ʼ]/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const SUGGESTED = new Set(LABELS.suggested.map(norm));
  const ADS = new Set(LABELS.ads.map(norm));
  const CAUGHT_UP = LABELS.caughtUp.map(norm);
  const APP_PROMPT = new Set(LABELS.appPrompt.map(norm));
  const DISMISS = new Set(LABELS.dismiss.map(norm));

  function classify(path) {
    if (/^\/reels\/?$/.test(path)) return 'reels-feed';
    if (/^\/reels\/audio\//.test(path)) return 'explore';
    if (/^\/reels?\/[^/]+/.test(path)) return 'reel';
    if (/^\/explore\/search\/keyword(\/|$)/.test(path)) return 'explore';
    if (/^\/explore\/search(\/|$)/.test(path)) return CONFIG.allowSearch ? 'search' : 'explore';
    if (/^\/explore(\/|$)/.test(path)) return 'explore';
    return 'ok';
  }

  const reelId = (path) => (path.split('/')[2] || '').toLowerCase();
  const isHome = (path) => path === '/' || path === '';

  // ---------------------------------------------------------------------------
  // Gespeicherter Zustand (Pause und Entsperrungen pro Tag)
  // ---------------------------------------------------------------------------
  const STORE_KEY = 'insta-fokus:v1';

  function load() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY)) || {};
    } catch (_) {
      return {};
    }
  }

  function save(state) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (_) {
      /* privater Modus o. Ä. */
    }
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  // Im Speicher zwischengespeichert, damit nicht ständig localStorage gelesen wird.
  let cachedPausedUntil = load().pausedUntil || 0;
  const refreshPause = () => (cachedPausedUntil = load().pausedUntil || 0);
  const pausedUntil = () => cachedPausedUntil;
  const isPaused = () => Date.now() < cachedPausedUntil;
  window.addEventListener('storage', (e) => e.key === STORE_KEY && refreshPause());
  document.addEventListener('visibilitychange', refreshPause);

  function unlocksLeft() {
    if (CONFIG.bypass.maxPerDay == null) return Infinity;
    const s = load();
    const used = s.day === today() ? s.count || 0 : 0;
    return Math.max(0, CONFIG.bypass.maxPerDay - used);
  }

  function startPause() {
    const s = load();
    const day = today();
    const count = (s.day === day ? s.count || 0 : 0) + 1;
    save({ ...s, day, count, pausedUntil: Date.now() + CONFIG.bypass.minutes * 60000 });
    refreshPause();
  }

  function endPause() {
    save({ ...load(), pausedUntil: 0 });
    refreshPause();
  }

  // ---------------------------------------------------------------------------
  // Startseite -> Feed „Abonniert“ (nur beim Laden der Seite, damit keine Schleife entsteht)
  // ---------------------------------------------------------------------------
  const FOLLOWING_URL = '/?variant=following';

  if (
    CONFIG.followingFeed &&
    !isPaused() &&
    isHome(location.pathname) &&
    !new URLSearchParams(location.search).has('variant')
  ) {
    location.replace(FOLLOWING_URL);
    return;
  }

  // ---------------------------------------------------------------------------
  // Ausblenden / Einblenden
  // ---------------------------------------------------------------------------
  function hide(el, reason) {
    if (!el || el.dataset.instaFokus) return;
    el.dataset.instaFokus = reason;
    el.dataset.instaFokusPrev = el.style.getPropertyValue('display') || '';
    el.style.setProperty('display', 'none', 'important');
  }

  function unhideAll() {
    document.querySelectorAll('[data-insta-fokus]').forEach((el) => {
      const prev = el.dataset.instaFokusPrev;
      if (prev) el.style.setProperty('display', prev);
      else el.style.removeProperty('display');
      delete el.dataset.instaFokus;
      delete el.dataset.instaFokusPrev;
    });
  }

  // Schnelles Ausblenden der Navigation per CSS (der JS-Teil unten ist die Absicherung).
  function installStyle() {
    const rules = [
      'html.insta-fokus-on a[href="/reels/"]',
      'html.insta-fokus-on a[href="/reels"]',
      CONFIG.allowSearch ? null : 'html.insta-fokus-on a[href="/explore/"]',
      'html.insta-fokus-on.insta-fokus-search main a[href^="/p/"]',
      'html.insta-fokus-on.insta-fokus-search main a[href^="/reel"]',
    ].filter(Boolean);
    const style = document.createElement('style');
    style.textContent = rules.join(',\n') + ' { display: none !important; }';
    (document.head || document.documentElement).appendChild(style);
  }

  // Das kleinste Element, das ein ganzer Feed-Eintrag ist: ein <article> oder ein
  // Geschwister-Element der Beiträge (z. B. ein Kasten mit vorgeschlagenen Konten).
  function feedItemFor(el) {
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      if (cur.tagName === 'ARTICLE') return cur;
      const parent = cur.parentElement;
      if (parent && parent.querySelectorAll('article').length > cur.querySelectorAll('article').length) {
        return cur;
      }
      cur = parent;
    }
    return null;
  }

  // --- Texte finden --------------------------------------------------------
  function checkText(node, found) {
    const v = node.nodeValue;
    if (!v || v.length > 80) return;
    const t = norm(v);
    if (!t) return;
    if (SUGGESTED.has(t)) found.suggested.push(node);
    else if (ADS.has(t)) found.ads.push(node);
    else if (APP_PROMPT.has(t)) found.appPrompt.push(node);
    else if (CAUGHT_UP.some((c) => t.startsWith(c))) found.caughtUp.push(node);
  }

  function scanText(root, found) {
    if (root.nodeType === Node.TEXT_NODE) return checkText(root, found);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) checkText(node, found);
  }

  // Alle Elemente im Teilbaum (inklusive Wurzel), die auf den Selektor passen.
  function within(root, selector) {
    const list = Array.from(root.querySelectorAll(selector));
    if (root.matches(selector)) list.unshift(root);
    return list;
  }

  // --- Feed --------------------------------------------------------------------
  function hideFeedItem(textNode, reason) {
    const item = feedItemFor(textNode.parentElement);
    if (!item) return;
    const isArticle = item.tagName === 'ARTICLE';
    // Sicherheitsnetz: niemals einen Container verstecken, der normale Beiträge enthält.
    if (!isArticle && item.querySelector('article')) return;
    if (reason === 'vorgeschlagen') {
      if (isArticle && !CONFIG.hideSuggestedPosts) return;
      if (!isArticle && !CONFIG.hideSuggestedAccounts) return;
    }
    hide(item, reason);
  }

  function stopFeedAfter(textNode) {
    const marker = textNode.parentElement;
    if (!marker) return;
    document.querySelectorAll('article').forEach((a) => {
      if (!a.contains(marker) && marker.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) {
        hide(a, 'feed-ende');
      }
    });
    const item = feedItemFor(marker);
    if (item && item.tagName !== 'ARTICLE') {
      for (let s = item.nextElementSibling; s; s = s.nextElementSibling) hide(s, 'feed-ende');
    }
  }

  function hideNavLinks(root) {
    within(root, 'a[href^="/reels"], a[href^="/explore"]').forEach((a) => {
      const href = a.getAttribute('href');
      if (href === '/reels/' || href === '/reels') hide(a, 'navigation');
      else if (!CONFIG.allowSearch && href === '/explore/') hide(a, 'navigation');
    });
  }

  function hideSearchGrid(root) {
    within(root, 'a[href^="/p/"], a[href^="/reel"]').forEach((a) => {
      if (a.closest('main')) hide(a, 'explore-raster');
    });
  }

  // --- „In App öffnen“ -----------------------------------------------------------
  // Safaris eigenes App-Banner oben („Instagram – Öffnen“) kommt aus diesem Meta-Tag.
  function removeSmartBanner(root) {
    if (!CONFIG.hideAppPrompts || !root || root.nodeType !== 1) return;
    within(root, 'meta[name="apple-itunes-app"]').forEach((m) => m.remove());
  }

  const dismissedDialogs = new WeakSet();

  function dismissDialog(dialog) {
    if (dismissedDialogs.has(dialog)) return;
    dismissedDialogs.add(dialog);
    for (const b of dialog.querySelectorAll('button, [role="button"], a, [aria-label]')) {
      if (DISMISS.has(norm(b.getAttribute('aria-label') || b.textContent || ''))) {
        b.click();
        return;
      }
    }
    hide(dialog, 'app-hinweis');
  }

  // Ein kleiner fixierter Balken um den Knopf herum, der sonst keine Navigation enthält?
  function bannerFor(el) {
    let cur = el;
    for (let i = 0; i < 6 && cur && cur !== document.body; i++) {
      const pos = getComputedStyle(cur).position;
      if (pos === 'fixed' || pos === 'sticky') {
        const otherLinks = Array.from(cur.querySelectorAll('a[href^="/"]')).filter((a) => !el.contains(a) && a !== el);
        return cur.getBoundingClientRect().height < 160 && otherLinks.length === 0 ? cur : null;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function hideAppPrompt(el, inChat) {
    if (!el) return;
    const dialog = el.closest('[role="dialog"], [role="alertdialog"]');
    if (dialog) return dismissDialog(dialog);
    const clickable = el.closest('a, button, [role="button"]');
    if (!clickable && inChat) return; // in Chats keine Nachrichten verstecken
    const target = clickable || el;
    hide(bannerFor(target) || target, 'app-hinweis');
  }

  // --- Verarbeitung: nur neu hinzugekommene Teile der Seite --------------------
  const pending = new Set();
  let fullScan = true;
  let feedEnd = null; // Text „Du bist auf dem neuesten Stand“

  function processPending() {
    const path = location.pathname;
    const kind = classify(path);
    const inChat = path.startsWith('/direct');
    document.documentElement.classList.toggle('insta-fokus-search', kind === 'search');

    const roots = fullScan ? [document.body] : Array.from(pending);
    pending.clear();
    fullScan = false;

    const found = { suggested: [], ads: [], caughtUp: [], appPrompt: [] };
    let newArticles = false;

    for (const root of roots) {
      if (!root || !root.isConnected) continue;
      const el = root.nodeType === 1 ? root : root.parentElement;
      if (!el || el.closest('[data-insta-fokus]')) continue;
      if (root.nodeType === 1) {
        hideNavLinks(root);
        if (kind === 'search') hideSearchGrid(root);
        if (CONFIG.hideAppPrompts) {
          within(root, 'a[href*="apps.apple.com"], a[href*="itunes.apple.com"], a[href^="instagram://"]').forEach((a) =>
            hideAppPrompt(a, inChat)
          );
        }
        if (!newArticles && (root.tagName === 'ARTICLE' || root.querySelector('article'))) newArticles = true;
      }
      scanText(root, found);
    }

    if (CONFIG.hideAppPrompts) found.appPrompt.forEach((n) => hideAppPrompt(n.parentElement, inChat));

    // In Chats nichts anhand von Text ausblenden (dort schreiben Menschen).
    if (inChat) return;

    found.suggested.forEach((n) => hideFeedItem(n, 'vorgeschlagen'));
    if (CONFIG.hideAds) found.ads.forEach((n) => hideFeedItem(n, 'werbung'));
    if (CONFIG.stopFeedWhenCaughtUp && isHome(path)) {
      if (found.caughtUp.length) feedEnd = found.caughtUp[0];
      if (feedEnd && feedEnd.isConnected && (found.caughtUp.length || newArticles)) stopFeedAfter(feedEnd);
    }
  }

  // ---------------------------------------------------------------------------
  // Oberfläche (Sperrbildschirm + Pausen-Hinweis), isoliert im Shadow DOM
  // ---------------------------------------------------------------------------
  const UI_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .overlay {
      position: fixed; inset: 0; pointer-events: auto;
      background: rgba(12, 12, 14, 0.97); color: #f5f5f7;
      display: flex; align-items: center; justify-content: center;
      padding: 24px; -webkit-user-select: none; user-select: none;
    }
    .card { width: 100%; max-width: 380px; text-align: center; }
    .icon { font-size: 44px; margin-bottom: 12px; }
    h1 { font-size: 22px; font-weight: 700; margin: 0 0 10px; }
    p { font-size: 15px; line-height: 1.45; color: #c7c7cc; margin: 0 0 18px; }
    .big { font-size: 56px; font-weight: 700; font-variant-numeric: tabular-nums; margin: 8px 0 6px; color: #fff; }
    .sentence {
      font-size: 16px; line-height: 1.4; color: #fff; background: #1c1c1e;
      border-radius: 12px; padding: 14px; margin: 0 0 14px;
    }
    input {
      width: 100%; font-size: 16px; padding: 12px 14px; border-radius: 12px;
      border: 1px solid #3a3a3c; background: #000; color: #fff; margin-bottom: 14px;
      -webkit-user-select: text; user-select: text;
    }
    button {
      display: block; width: 100%; font-size: 16px; font-weight: 600;
      padding: 14px; border-radius: 12px; border: 0; margin: 0 0 10px; cursor: pointer;
    }
    .primary { background: #0a84ff; color: #fff; }
    .primary[disabled] { background: #2c2c2e; color: #8e8e93; }
    .secondary { background: #2c2c2e; color: #fff; }
    .link { background: none; color: #8e8e93; font-weight: 400; font-size: 14px; margin-top: 8px; }
    .pill {
      position: fixed; left: 50%; transform: translateX(-50%); bottom: 72px;
      pointer-events: auto; display: flex; align-items: center; gap: 10px;
      background: rgba(28, 28, 30, 0.92); color: #fff; font-size: 13px;
      padding: 8px 8px 8px 14px; border-radius: 999px; white-space: nowrap;
      box-shadow: 0 4px 16px rgba(0,0,0,0.3);
    }
    .pill button { display: inline-block; width: auto; margin: 0; padding: 6px 12px; font-size: 13px; border-radius: 999px; }
  `;

  let host = null;
  let shadow = null;

  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'insta-fokus-host';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    shadow = host.attachShadow({ mode: 'open' });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(UI_CSS);
      shadow.adoptedStyleSheets = [sheet];
    } catch (_) {
      const style = document.createElement('style');
      style.textContent = UI_CSS;
      shadow.appendChild(style);
    }
    // Tastatureingaben nicht an Instagram weiterreichen.
    ['keydown', 'keyup', 'keypress'].forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));
    document.documentElement.appendChild(host);
  }

  function h(tag, props, children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'text') el.textContent = v;
        else if (v === true) el.setAttribute(k, '');
        else if (v !== false && v != null) el.setAttribute(k, v);
      }
    }
    (children || []).forEach((c) => c && el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
    return el;
  }

  // --- Sperrbildschirm --------------------------------------------------------
  // overlay = { kind, source: 'route' | 'click', target, el, timer }
  let overlay = null;

  const TITLES = {
    'reels-feed': 'Reels sind aus.',
    explore: 'Explore ist aus.',
    reel: 'Hier ist Schluss mit Wischen.',
  };

  function showOverlay(kind, source, target) {
    if (overlay && overlay.kind === kind && overlay.source === source) return;
    closeOverlay();
    ensureHost();
    overlay = { kind, source, target, el: h('div', { class: 'overlay' }), timer: null };
    shadow.appendChild(overlay.el);
    renderBlocked();
  }

  function closeOverlay() {
    if (!overlay) return;
    clearInterval(overlay.timer);
    overlay.el.remove();
    overlay = null;
  }

  function setCard(children) {
    overlay.el.replaceChildren(h('div', { class: 'card' }, children));
  }

  function goBack() {
    if (!overlay) return;
    if (overlay.source === 'click') {
      closeOverlay();
    } else if (history.length > 1) {
      history.back();
    } else {
      location.assign(CONFIG.followingFeed ? FOLLOWING_URL : '/');
    }
  }

  function goHome() {
    closeOverlay();
    location.assign(CONFIG.followingFeed ? FOLLOWING_URL : '/');
  }

  function renderBlocked() {
    const left = unlocksLeft();
    setCard([
      h('div', { class: 'icon', text: '🧘' }),
      h('h1', { text: TITLES[overlay.kind] || 'Gesperrt.' }),
      h('p', {
        text:
          'Reels von Konten, denen du folgst, und Reels, die dir jemand schickt, kannst du weiterhin einzeln ansehen. Der Endlos-Feed bleibt zu.',
      }),
      h('button', { class: 'primary', text: 'Zurück', onclick: goBack }),
      h('button', { class: 'secondary', text: 'Zum Feed', onclick: goHome }),
      h('button', {
        class: 'link',
        text:
          left === Infinity
            ? 'Trotzdem öffnen …'
            : left > 0
              ? `Trotzdem öffnen … (heute noch ${left}×)`
              : 'Für heute keine Entsperrung mehr übrig',
        disabled: left <= 0,
        onclick: left > 0 ? renderWait : null,
      }),
    ]);
  }

  function renderWait() {
    let remaining = CONFIG.bypass.waitSeconds;
    const counter = h('div', { class: 'big', text: String(remaining) });
    setCard([
      h('div', { class: 'icon', text: '⏳' }),
      h('h1', { text: 'Kurz innehalten.' }),
      h('p', { text: 'Willst du das gerade wirklich? Der Timer läuft nur, solange diese Seite offen und sichtbar ist.' }),
      counter,
      h('p', { text: 'Sekunden' }),
      h('button', { class: 'secondary', text: 'Lass mal, zurück', onclick: goBack }),
    ]);
    if (remaining <= 0) return renderType();
    overlay.timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      remaining -= 1;
      counter.textContent = String(remaining);
      if (remaining <= 0) {
        clearInterval(overlay.timer);
        renderType();
      }
    }, 1000);
  }

  function renderType() {
    const sentence = CONFIG.bypass.sentence;
    const unlock = h('button', { class: 'primary', text: `${CONFIG.bypass.minutes} Minuten freischalten`, disabled: true });
    const input = h('input', {
      type: 'text',
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      placeholder: 'Satz hier abtippen',
    });
    const matches = () => norm(input.value) === norm(sentence);
    const block = (e) => e.preventDefault();
    input.addEventListener('paste', block);
    input.addEventListener('drop', block);
    input.addEventListener('input', () => (unlock.disabled = !matches()));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && matches()) doUnlock();
    });
    unlock.addEventListener('click', () => matches() && doUnlock());

    setCard([
      h('div', { class: 'icon', text: '✍️' }),
      h('h1', { text: 'Tippe diesen Satz ab:' }),
      h('div', { class: 'sentence', text: sentence }),
      input,
      unlock,
      h('button', { class: 'secondary', text: 'Lass mal, zurück', onclick: goBack }),
    ]);
    setTimeout(() => input.focus(), 50);
  }

  function doUnlock() {
    if (!overlay) return;
    const { source, target } = overlay;
    startPause();
    closeOverlay();
    onPauseChange();
    if (source === 'click' && target) location.assign(target);
  }

  // --- Pausen-Hinweis --------------------------------------------------------
  let pill = null;
  let pillText = null;

  function updatePill() {
    const until = pausedUntil();
    const ms = until - Date.now();
    if (ms <= 0) {
      if (pill) {
        pill.remove();
        pill = null;
      }
      return;
    }
    ensureHost();
    if (!pill || !pill.isConnected) {
      pillText = h('span');
      pill = h('div', { class: 'pill' }, [
        pillText,
        h('button', {
          class: 'secondary',
          text: 'Wieder an',
          onclick: () => {
            endPause();
            onPauseChange();
          },
        }),
      ]);
      shadow.appendChild(pill);
    }
    const sec = Math.ceil(ms / 1000);
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    pillText.textContent = `Insta-Fokus pausiert · noch ${mm}:${ss}`;
  }

  // ---------------------------------------------------------------------------
  // Navigation überwachen
  // ---------------------------------------------------------------------------
  let lastPath = null;
  let lastAllowedPath = null;

  function checkRoute() {
    const path = location.pathname;
    if (path === lastPath) return;
    lastPath = path;
    fullScan = true;
    feedEnd = null;
    scheduleFilter();

    const kind = classify(path);
    if (isPaused()) {
      lastAllowedPath = path;
      return;
    }

    let blocked = false;
    if (kind === 'reels-feed' || kind === 'explore') {
      blocked = true;
    } else if (kind === 'reel') {
      if (!CONFIG.allowSingleReels) blocked = true;
      else if (lastAllowedPath && classify(lastAllowedPath) === 'reel' && reelId(lastAllowedPath) !== reelId(path)) {
        blocked = true; // von einem Reel zum nächsten gewischt
      }
    }

    if (blocked) {
      showOverlay(kind, 'route');
    } else {
      lastAllowedPath = path;
      if (overlay && overlay.source === 'route') closeOverlay();
    }
  }

  // Klicks auf gesperrte Links abfangen, bevor Instagram navigiert.
  function stopEvent(e) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  document.addEventListener(
    'click',
    (e) => {
      if (isPaused()) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      let url;
      try {
        url = new URL(a.getAttribute('href'), location.href);
      } catch (_) {
        return;
      }
      if (url.origin !== location.origin) return;
      const kind = classify(url.pathname);

      if (CONFIG.allowSearch && /^\/explore\/?$/.test(url.pathname)) {
        stopEvent(e);
        location.assign('/explore/search/');
      } else if (kind === 'reels-feed' || kind === 'explore') {
        stopEvent(e);
        showOverlay(kind, 'click', url.href);
      } else if (CONFIG.followingFeed && isHome(url.pathname) && !url.searchParams.has('variant')) {
        stopEvent(e);
        location.assign(FOLLOWING_URL);
      }
    },
    true
  );

  // Pause beginnt oder endet
  let wasPaused = isPaused();

  function onPauseChange() {
    wasPaused = isPaused();
    const root = document.documentElement;
    root.classList.toggle('insta-fokus-on', !wasPaused);
    if (wasPaused) {
      unhideAll();
      if (overlay && overlay.source === 'route') closeOverlay();
    } else {
      lastPath = null; // aktuelle Seite neu prüfen
      checkRoute();
    }
    updatePill();
  }

  function tick() {
    if (isPaused() !== wasPaused) onPauseChange();
    checkRoute();
    updatePill();
    if (overlay && overlay.source === 'route') {
      document.querySelectorAll('video').forEach((v) => {
        if (!v.paused) v.pause();
      });
    }
  }

  let filterScheduled = false;

  function scheduleFilter() {
    if (filterScheduled) return;
    filterScheduled = true;
    // Kurze Bündelung, damit viele kleine Änderungen nur eine Prüfung auslösen.
    setTimeout(() => {
      filterScheduled = false;
      if (isPaused()) {
        pending.clear();
        return;
      }
      if (!document.body) return;
      try {
        processPending();
      } catch (err) {
        console.warn('[Insta-Fokus]', err);
      }
    }, 30);
  }

  function onMutations(mutations) {
    for (const m of mutations) {
      for (const n of m.addedNodes) {
        if (n.nodeType === 1) {
          if (n.tagName === 'META' || n.tagName === 'HEAD') removeSmartBanner(n);
          pending.add(n);
        } else if (n.nodeType === 3) {
          pending.add(n);
        }
      }
    }
    if (pending.size) scheduleFilter();
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------
  function init() {
    // Bei „document-start“ kann <html> noch fehlen: kurz warten.
    if (!document.documentElement) return setTimeout(init, 10);
    document.documentElement.classList.toggle('insta-fokus-on', !wasPaused);
    installStyle();
    removeSmartBanner(document.documentElement);
    new MutationObserver(onMutations).observe(document.documentElement, { childList: true, subtree: true });
    setInterval(tick, 400);
    tick();
    scheduleFilter();
  }

  init();
})();
