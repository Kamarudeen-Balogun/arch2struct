/* Arch2Struct v1 — js/store.js
   localStorage state under `arch2struct.v1.*`: session (demo auth),
   projects, preferences. All reads tolerate corrupt JSON (return
   defaults, never crash). Built-in examples come from A2S.data.EXAMPLES
   and are read-only templates — opening one creates a user copy. */
(function () {
  'use strict';

  var A2S = window.A2S = window.A2S || {};
  if (!A2S.routes) A2S.routes = {};

  var KEYS = {
    session: 'arch2struct.v1.session',
    projects: 'arch2struct.v1.projects',
    prefs: 'arch2struct.v1.preferences',
    // Project scoping (1 Jan 2027) — the ONE open project. Set ONLY
    // by an explicit open (a project/example card tap, a finished
    // upload/wizard, or a direct navigation to that project's route);
    // never by a nav tap, never by a default, never by "most
    // recently updated". Cleared ONLY by an explicit close. A stale
    // id (project deleted since) reads as no open project. The old
    // auto-open/leak never wrote this key, so the first load after
    // the fix has no record and shows the empty state once.
    openProject: 'arch2struct.v1.openProject'
  };

  /* Standards (BS 8110, Nigeria) — shown beside every editable setting;
     never invented. */
  var STANDARDS = {
    maxSpan: 6.0,
    minSpan: 2.5,
    colSize: [225, 225],
    beamSize: [225, 450],
    code: 'BS 8110',
    spanDepth: { cantilever: 7, simplySupported: 20, continuous: 26 },
    roomWeights: {
      'Sitting Room': 3,
      'Dining': 3,
      'Bedroom': 2,
      'Kitchen': 1,
      'Toilet': 1,
      'Corridor': 1,
      'Hall': 2,
      'Stairwell': 1,
      'Store': 1,
      'Unlabelled': 2
    }
  };

  function defaultPrefs() {
    return {
      maxSpan: STANDARDS.maxSpan,
      minSpan: STANDARDS.minSpan,
      colSize: STANDARDS.colSize.slice(),
      beamSize: STANDARDS.beamSize.slice(),
      code: STANDARDS.code,
      roomWeights: Object.assign({}, STANDARDS.roomWeights)
    };
  }

  /* --- safe storage helpers (corrupt JSON -> defaults, never crash) --- */
  function readJSON(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw === null || raw === undefined || raw === '') return fallback;
      var parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function removeKey(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function newId() {
    return 'p-' + Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2, 8);
  }

  /* --- session (demo auth) --- */
  function getSession() {
    var s = readJSON(KEYS.session, null);
    if (!s || typeof s !== 'object' || typeof s.email !== 'string') return null;
    return s;
  }

  function setSession(session) {
    if (!session || typeof session.email !== 'string') return false;
    return writeJSON(KEYS.session, {
      email: session.email,
      createdAt: session.createdAt || new Date().toISOString()
    });
  }

  function clearSession() {
    removeKey(KEYS.session);
  }

  /* --- built-in examples (read-only templates from A2S.data) --- */
  function getExamples() {
    if (!A2S.data || !Array.isArray(A2S.data.EXAMPLES)) return [];
    return A2S.data.EXAMPLES.map(function (ex) {
      var copy = clone(ex);
      copy.builtin = true;
      return copy;
    });
  }

  function findExample(id) {
    var list = getExamples();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  /* --- user projects --- */
  function readUserProjects() {
    var list = readJSON(KEYS.projects, []);
    if (!Array.isArray(list)) return [];
    return list.filter(function (p) { return p && typeof p.id === 'string'; });
  }

  function listProjects() {
    var user = readUserProjects().map(function (p) {
      var copy = clone(p);
      copy.builtin = false;
      return copy;
    });
    return user.concat(getExamples());
  }

  function getProject(id) {
    if (!id) return null;
    var user = readUserProjects();
    for (var i = 0; i < user.length; i++) {
      if (user[i].id === id) {
        var copy = clone(user[i]);
        copy.builtin = false;
        return copy;
      }
    }
    return findExample(id);
  }

  function saveProject(p) {
    if (!p || typeof p !== 'object') return null;
    var projects = readUserProjects();
    var now = new Date().toISOString();
    var copy = clone(p);
    delete copy.builtin;
    // Never overwrite a built-in template id: give it a fresh user id.
    if (findExample(copy.id)) copy.id = newId();
    if (!copy.id) copy.id = newId();
    if (!copy.createdAt) copy.createdAt = now;
    copy.updatedAt = now;
    if (!copy.status) copy.status = 'Draft';
    if (!copy.prefs) copy.prefs = defaultPrefs();
    if (!copy.overrides) copy.overrides = {};
    var found = false;
    for (var i = 0; i < projects.length; i++) {
      if (projects[i].id === copy.id) {
        projects[i] = copy;
        found = true;
        break;
      }
    }
    if (!found) projects.push(copy);
    writeJSON(KEYS.projects, projects);
    return copy;
  }

  function deleteProject(id) {
    if (!id) return false;
    if (findExample(id)) return false; // built-ins are read-only templates
    var projects = readUserProjects();
    var next = projects.filter(function (p) { return p.id !== id; });
    if (next.length === projects.length) return false;
    writeJSON(KEYS.projects, next);
    return true;
  }

  /* Open a built-in example: clone it into a user project, return new id. */
  function openExample(id) {
    var ex = findExample(id);
    if (!ex) return null;
    var now = new Date().toISOString();
    var copy = clone(ex);
    delete copy.builtin;
    copy.id = newId();
    copy.createdAt = now;
    copy.updatedAt = now;
    copy.status = 'Draft';
    if (!copy.prefs) copy.prefs = defaultPrefs();
    if (!copy.overrides) copy.overrides = {};
    var projects = readUserProjects();
    projects.push(copy);
    writeJSON(KEYS.projects, projects);
    return copy.id;
  }

  /* --- open project (project scoping, 1 Jan 2027) --- */
  function getOpenProjectId() {
    var id = readJSON(KEYS.openProject, null);
    return (typeof id === 'string' && id) ? id : null;
  }

  function setOpenProjectId(id) {
    if (typeof id !== 'string' || !id) return false;
    return writeJSON(KEYS.openProject, id);
  }

  function clearOpenProjectId() {
    removeKey(KEYS.openProject);
  }

  /* --- preferences (saved defaults) --- */
  function getPrefs() {
    var saved = readJSON(KEYS.prefs, null);
    var prefs = defaultPrefs();
    if (saved && typeof saved === 'object') {
      if (typeof saved.maxSpan === 'number') prefs.maxSpan = saved.maxSpan;
      if (typeof saved.minSpan === 'number') prefs.minSpan = saved.minSpan;
      if (Array.isArray(saved.colSize) && saved.colSize.length === 2) prefs.colSize = saved.colSize.slice();
      if (Array.isArray(saved.beamSize) && saved.beamSize.length === 2) prefs.beamSize = saved.beamSize.slice();
      if (typeof saved.code === 'string' && saved.code) prefs.code = saved.code;
      if (saved.roomWeights && typeof saved.roomWeights === 'object') {
        Object.keys(saved.roomWeights).forEach(function (k) {
          if (typeof saved.roomWeights[k] === 'number') prefs.roomWeights[k] = saved.roomWeights[k];
        });
      }
    }
    return prefs;
  }

  function savePrefs(prefs) {
    if (!prefs || typeof prefs !== 'object') return false;
    return writeJSON(KEYS.prefs, prefs);
  }

  A2S.store = {
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    listProjects: listProjects,
    getProject: getProject,
    saveProject: saveProject,
    deleteProject: deleteProject,
    openExample: openExample,
    getPrefs: getPrefs,
    savePrefs: savePrefs,
    getOpenProjectId: getOpenProjectId,
    setOpenProjectId: setOpenProjectId,
    clearOpenProjectId: clearOpenProjectId,
    defaultPrefs: defaultPrefs,
    STANDARDS: STANDARDS
  };
})();
