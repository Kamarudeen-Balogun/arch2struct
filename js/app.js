/* Arch2Struct v1 — js/app.js
   Hash router + shell wiring + boot. Owns: A2S.navigate, A2S.toast,
   A2S.confirm (in-app modal, never window.confirm), nav active states,
   scroll-to-top on route change.
   No sign-in: the app is open. Anyone with the link can open a project.
   Guard: if a view module failed to load, the view shows a plain error
   naming the missing module. */
(function () {
  'use strict';

  var A2S = window.A2S = window.A2S || {};
  if (!A2S.routes) A2S.routes = {};

  var viewEl = null;
  var toastsEl = null;
  var modalRoot = null;
  var navToggle = null;
  var topnav = null;
  var dashboardLink = null;

  /* ---------------- navigation ---------------- */
  function navigate(hash) {
    if (!hash) hash = '#/';
    if (hash.charAt(0) !== '#') hash = '#' + hash;
    if (window.location.hash === hash) {
      route(); // same hash: re-render
    } else {
      window.location.hash = hash;
    }
  }

  /* ---------------- toasts ---------------- */
  var TOAST_ICONS = { success: '✓', error: '✕', warn: '⚠', info: 'ℹ' };

  function toast(msg, type) {
    type = type || 'info';
    if (!toastsEl) return;
    var el = document.createElement('div');
    el.className = 'toast toast-' + type;
    el.setAttribute('role', 'status');
    var icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = TOAST_ICONS[type] || TOAST_ICONS.info;
    var text = document.createElement('span');
    text.textContent = msg;
    var close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.textContent = '✕';
    close.addEventListener('click', function () { removeToast(el); });
    el.appendChild(icon);
    el.appendChild(text);
    el.appendChild(close);
    toastsEl.appendChild(el);
    var timer = setTimeout(function () { removeToast(el); }, 4500);
    el._toastTimer = timer;
  }

  function removeToast(el) {
    if (el._toastTimer) clearTimeout(el._toastTimer);
    if (el.parentNode) el.parentNode.removeChild(el);
  }

  /* ---------------- confirm modal (never window.confirm) ---------------- */
  function confirmDialog(title, message) {
    return new Promise(function (resolve) {
      if (!modalRoot) { resolve(false); return; }
      var overlay = document.createElement('div');
      overlay.className = 'modal-overlay';
      var modal = document.createElement('div');
      modal.className = 'modal';
      modal.setAttribute('role', 'alertdialog');
      modal.setAttribute('aria-modal', 'true');
      var h = document.createElement('h2');
      h.textContent = title;
      var p = document.createElement('p');
      p.textContent = message;
      var actions = document.createElement('div');
      actions.className = 'modal-actions';
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost';
      cancelBtn.textContent = 'Cancel';
      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn btn-danger';
      okBtn.textContent = 'Confirm';
      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      modal.appendChild(h);
      modal.appendChild(p);
      modal.appendChild(actions);
      overlay.appendChild(modal);
      modalRoot.appendChild(overlay);

      var done = false;
      function finish(value) {
        if (done) return;
        done = true;
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.removeEventListener('keydown', onKey, true);
        resolve(value);
      }
      function onKey(ev) {
        if (ev.key === 'Escape') { ev.stopPropagation(); finish(false); }
      }
      document.addEventListener('keydown', onKey, true);
      cancelBtn.addEventListener('click', function () { finish(false); });
      okBtn.addEventListener('click', function () { finish(true); });
      okBtn.focus();
    });
  }

  /* ---------------- routing ---------------- */
  function parseHash() {
    var raw = (window.location.hash || '').replace(/^#\/?/, '');
    raw = raw.split('?')[0];
    if (!raw) return { segments: [], path: '' };
    return { segments: raw.split('/').filter(function (s) { return s !== ''; }), path: raw };
  }

  function matchRoute(segments) {
    var best = null;
    Object.keys(A2S.routes).forEach(function (pattern) {
      var parts = pattern === '' ? [] : pattern.split('/');
      if (parts.length !== segments.length) return;
      var params = {};
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].charAt(0) === ':') {
          params[parts[i].slice(1)] = decodeURIComponent(segments[i]);
        } else if (parts[i] !== segments[i]) {
          return;
        }
      }
      best = { pattern: pattern, handler: A2S.routes[pattern], params: params };
    });
    return best;
  }

  function missingModuleMessage(routePath) {
    var isInternal = routePath === 'app' || routePath.indexOf('app/') === 0;
    var moduleName, expected;
    if (isInternal) {
      moduleName = 'js/views-app.js';
      expected = 'internal routes (#/app…)';
    } else {
      moduleName = 'js/views-public.js';
      expected = 'public routes';
    }
    var loaded = isInternal
      ? Object.keys(A2S.routes).some(function (k) { return k === 'app' || k.indexOf('app/') === 0; })
      : !!A2S._publicLoaded;
    if (loaded) return null;
    return { module: moduleName, expected: expected };
  }

  function showError(title, message) {
    if (!viewEl) return;
    viewEl.innerHTML = '';
    var box = document.createElement('div');
    box.className = 'error-box';
    var h = document.createElement('h2');
    h.textContent = title;
    var p = document.createElement('p');
    p.textContent = message;
    var link = document.createElement('a');
    link.className = 'btn btn-secondary';
    link.href = '#/';
    link.textContent = 'Back to home';
    box.appendChild(h);
    box.appendChild(p);
    box.appendChild(link);
    viewEl.appendChild(box);
  }

  function makeCtx(params) {
    return {
      params: params || {},
      store: A2S.store || null,
      navigate: navigate,
      toast: toast,
      confirm: confirmDialog
    };
  }

  function route() {
    if (!viewEl) return;
    closeMobileNav();
    var parsed = parseHash();
    var segments = parsed.segments;
    var path = parsed.path;

    // Store must exist for any route that needs a session or projects.
    if (!A2S.store) {
      updateShell(path, false);
      showError('Arch2Struct could not start',
        'The store module (js/store.js) did not load. Check that the file exists and that no earlier script failed.');
      window.scrollTo(0, 0);
      return;
    }

    // No sign-in: the app is open. Anyone with the link can open a project.
    updateShell(path);

    var match = matchRoute(segments);
    if (!match) {
      var missing = missingModuleMessage(path);
      if (missing) {
        showError('This page could not load',
          'The ' + missing.expected + ' are provided by ' + missing.module + ', which did not load. ' +
          'Check that the file exists and that no earlier script failed, then reload the page.');
      } else {
        showError('Page not found',
          'There is no page at "#/' + path + '". Use the navigation above to find what you need.');
      }
      window.scrollTo(0, 0);
      return;
    }

    // Worker 2b (deep-link fix, 1 Jan 2027): run the flagship
    // migration on ANY app route, before the matched handler
    // renders — a direct deep-link into the Editor, Frame or
    // Report bypasses the dashboard route, so the dashboard-only
    // wiring never ran and the Editor showed the un-migrated copy
    // (rooms 'Unlabelled', stray C40, 87 beams). Guarded: app
    // routes only, only when the runner is exposed (index.html
    // loads views-app.js before app.js, so it is set by the time
    // route() first runs), and never throws — a migration failure
    // must never break a route, same rule as the dashboard call.
    // The migration is idempotent (alreadyCurrent guard), so
    // running it here AND on the dashboard load is safe: the
    // second run is a no-op and writes nothing.
    try {
      if ((path === 'app' || path.indexOf('app/') === 0) &&
          A2S.runFlagshipMigration && typeof A2S.runFlagshipMigration === 'function') {
        A2S.runFlagshipMigration();
      }
    } catch (e) { /* migration failure never breaks a route */ }

    try {
      viewEl.innerHTML = '';
      match.handler(viewEl, makeCtx(match.params));
    } catch (err) {
      showError('Something went wrong on this page',
        'The view for "#/' + path + '" failed to render (' + (err && err.message ? err.message : err) + '). ' +
        'Reload the page; if it keeps happening, the route’s module may have failed to load.');
    }
    // Stage 3 Item 3 (React Bits landing effects): wire scroll
    // reveals + dashboard card spotlights after every render. The
    // runner is scoped to public surfaces only (.a2s-reveal,
    // article.a2s-card[data-project]) and never runs on project
    // pages — the CAD workspace carries no landing effects.
    try {
      if (path.indexOf('app/project/') !== 0 && A2S.publicEffects && typeof A2S.publicEffects.run === 'function') {
        A2S.publicEffects.run(viewEl);
      }
    } catch (e) { /* landing effects never break a route */ }
    window.scrollTo(0, 0);
  }

  /* ---------------- shell wiring ---------------- */
  function setActiveLinks(container, path) {
    if (!container) return;
    var links = container.querySelectorAll('[data-route]');
    links.forEach(function (a) {
      var r = a.getAttribute('data-route');
      var active = false;
      if (r === '') active = (path === '');
      else active = (path === r || path.indexOf(r + '/') === 0);
      if (active) a.classList.add('active');
      else a.classList.remove('active');
    });
  }

  function updateShell(path) {
    var isInternal = path === 'app' || path.indexOf('app/') === 0;
    // Removal Worker A (1 Jan 2027, §3.1) — the unconditional
    // 'signed-in' class is gone (a sign-in remnant; there is no
    // sign-in — the app is open). 'internal' still marks app
    // routes for the shell CSS.
    document.body.classList.toggle('internal', isInternal);
    // Worker 7 (landing retouch, 1 Jan 2027, D2) — the landing
    // page stretches to the Stitch 1280px page width instead of
    // the app's 1120px #view (css/main.css body.landing-page).
    document.body.classList.toggle('landing-page', path === '');
    // Worker 8 (all-pages retouch, 1 Jan 2027, D2) — the Stitch
    // PUBLIC headers (landing / how / faq, desktop) are h-16
    // (64px); the Stitch APP headers (dashboard / wizard /
    // settings, desktop) are h-14 (56px), and every Stitch MOBILE
    // header is h-14. The site topbar is 56px by default; public
    // pages get 64px at desktop width only (main.css
    // body.public-page). The workbench top bar (48px) is untouched
    // — Stitch's CAD editor header is h-12.
    document.body.classList.toggle('public-page', path === '' || path === 'how' || path === 'faq');
    // Stage 1 (Stitch shell): project pages carry their own top bar
    // (wordmark + breadcrumb + nav + role toggle + Export) inside
    // the workbench, so the site top bar and footer stay off them.
    document.body.classList.toggle('project-page', path.indexOf('app/project/') === 0);
    if (dashboardLink) {
      dashboardLink.textContent = 'Dashboard';
      dashboardLink.setAttribute('href', '#/app');
      dashboardLink.setAttribute('data-route', 'app');
    }
    setActiveLinks(topnav, path);
    setActiveLinks(document.getElementById('sidebar'), path);
    // Removal Worker A (1 Jan 2027, §3.1) — the bottombar wiring
    // is gone with the bottom bar markup (dead, display:none).
  }

  function closeMobileNav() {
    if (topnav) topnav.classList.remove('open');
    if (navToggle) navToggle.setAttribute('aria-expanded', 'false');
  }

  function boot() {
    viewEl = document.getElementById('view');
    toastsEl = document.getElementById('toasts');
    modalRoot = document.getElementById('modal-root');
    navToggle = document.getElementById('nav-toggle');
    topnav = document.getElementById('topnav');
    dashboardLink = document.getElementById('dashboard-link');

    // Worker 7 (landing retouch, 1 Jan 2027, C4) — the old
    // html.a2s-js boot is gone: the landing effects' hidden states
    // are gated on .a2s-anim in css/main.css, added by
    // A2S.publicEffects.run() 60 ms after render. Without that
    // class every effect degrades to fully-visible content.

    if (navToggle && topnav) {
      navToggle.addEventListener('click', function () {
        var open = topnav.classList.toggle('open');
        navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      topnav.addEventListener('click', function (ev) {
        if (ev.target && ev.target.tagName === 'A') closeMobileNav();
      });
    }
    window.addEventListener('hashchange', route);
    route();
  }

  A2S.navigate = navigate;
  A2S.toast = toast;
  A2S.confirm = confirmDialog;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
