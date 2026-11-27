/* Ish PDF Markup — main application. */
(function () {
  'use strict';
  const PE = window.PE;
  const G = PE.geo;
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const SVGNS = 'http://www.w3.org/2000/svg';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  const store = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v == null ? d : JSON.parse(v);
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
        return true;
      } catch (e) {
        return false;
      }
    },
    del(k) {
      try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
    },
  };

  /* ---------------- tools & defaults ---------------- */
  const DEFAULT_STYLES = {
    pen: { stroke: '#e53935', width: 2, opacity: 1 },
    highlight: { stroke: '#ffd600', width: 14, opacity: 0.5 },
    line: { stroke: '#e53935', width: 2, opacity: 1 },
    arrow: { stroke: '#e53935', width: 2, opacity: 1 },
    rect: { stroke: '#e53935', width: 2, opacity: 1, fill: null, fillOpacity: 0.3 },
    ellipse: { stroke: '#e53935', width: 2, opacity: 1, fill: null, fillOpacity: 0.3 },
    cloud: { stroke: '#e53935', width: 2, opacity: 1, fill: null, fillOpacity: 0.2 },
    polycloud: { stroke: '#e53935', width: 2, opacity: 1, fill: null, fillOpacity: 0.2 },
    polyline: { stroke: '#1e88e5', width: 2, opacity: 1 },
    polygon: { stroke: '#1e88e5', width: 2, opacity: 1, fill: null, fillOpacity: 0.3 },
    text: { stroke: '#111111', width: 0, opacity: 1, fill: null, fillOpacity: 1, fontSize: 12 },
    callout: { stroke: '#e53935', width: 1, opacity: 1, fill: '#ffffff', fillOpacity: 1, fontSize: 11 },
    stamp: { stroke: '#2e7d32', width: 2, opacity: 0.9, fill: null, fillOpacity: 0.1, fontSize: 20 },
    calibrate: { stroke: '#ff6d00', width: 1.5, opacity: 1 },
    length: { stroke: '#1e88e5', width: 1.5, opacity: 1, fontSize: 10 },
    polylength: { stroke: '#1e88e5', width: 1.5, opacity: 1, fontSize: 10 },
    perimeter: { stroke: '#00897b', width: 1.5, opacity: 1, fontSize: 10 },
    area: { stroke: '#8e24aa', width: 1.5, opacity: 1, fill: '#ce93d8', fillOpacity: 0.35, fontSize: 10 },
    count: { stroke: '#e53935', width: 1.5, opacity: 1, fill: null, fillOpacity: 0.3, fontSize: 12 },
    arearect: { stroke: '#8e24aa', width: 1.5, opacity: 1, fill: '#ce93d8', fillOpacity: 0.35, fontSize: 10 },
    volume: { stroke: '#6d4c41', width: 1.5, opacity: 1, fill: '#bcaaa4', fillOpacity: 0.4, fontSize: 10, depth: 0.5 },
    diameter: { stroke: '#1e88e5', width: 1.5, opacity: 1, fill: null, fillOpacity: 0.25, fontSize: 10 },
    angle: { stroke: '#f4511e', width: 1.5, opacity: 1, fontSize: 10 },
    cutout: { stroke: '#d32f2f', width: 1, opacity: 1, dash: true },
  };
  const TOOL_LABELS = { select: 'Select', pan: 'Pan', calibrate: 'Calibrate', ...G.TYPE_NAMES, arearect: 'Area (rectangle)', cutout: 'Cutout' };
  const DRAG_TOOLS = new Set(['pen', 'highlight', 'line', 'arrow', 'rect', 'ellipse', 'cloud', 'text', 'callout', 'length', 'calibrate', 'arearect', 'diameter']);
  const MULTI_TOOLS = new Set(['polycloud', 'polyline', 'polygon', 'polylength', 'perimeter', 'area', 'count', 'volume', 'angle', 'cutout']);
  const LINE_TOOLS = new Set(['line', 'arrow', 'length', 'calibrate', 'diameter']);
  const BOX_TOOLS = new Set(['rect', 'ellipse', 'cloud', 'text', 'arearect']);
  const FILL_TYPES = new Set(['rect', 'ellipse', 'cloud', 'polycloud', 'polygon', 'text', 'callout', 'stamp', 'area', 'count', 'arearect', 'volume', 'diameter']);
  const FONT_TYPES = new Set(['text', 'callout', 'stamp', 'length', 'polylength', 'perimeter', 'area', 'count', 'arearect', 'volume', 'diameter', 'angle']);
  // tools that create a markup of a different type
  const TOOL_TYPE = { arearect: 'area' };
  const toolType = (t) => TOOL_TYPE[t] || t;
  const TEXT_TYPES = new Set(['text', 'callout', 'stamp']);
  const MIN_POINTS = { polycloud: 3, polyline: 2, polygon: 3, polylength: 2, perimeter: 3, area: 3, count: 1, volume: 3, angle: 3, cutout: 3 };
  const HINTS = {
    select: 'Click a markup to select · drag to move · drag handles to reshape · drag empty space to pan',
    pan: 'Drag to pan · Ctrl+wheel to zoom',
    calibrate: 'Drag (or click two points) along a known dimension',
    multi: 'Click to add points · double-click or Enter to finish · Backspace removes last · Esc cancels',
    count: 'Click each item · Enter or double-click to finish',
    drag: 'Drag to draw (or click start and end) · hold Shift to constrain',
    pen: 'Drag to draw freehand',
    stamp: 'Click to place stamp',
  };

  const T = (name, tool, style, extra) => ({ name, tool, style: { ...DEFAULT_STYLES[tool], ...style }, ...(extra || {}) });
  const DEFAULT_SETS = [
    {
      name: 'Markup', items: [
        T('Revision Cloud', 'cloud', { stroke: '#e53935', width: 2 }, { subject: 'Revision Cloud' }),
        T('Cloud+ (polygon)', 'polycloud', { stroke: '#e53935', width: 2 }, { subject: 'Revision Cloud' }),
        T('Callout', 'callout', { stroke: '#e53935', fontSize: 11 }, { subject: 'Callout' }),
        T('Note', 'text', { stroke: '#1565c0', fontSize: 12, width: 1, fill: '#fff9c4' }, { subject: 'Note' }),
        T('Arrow', 'arrow', { stroke: '#e53935', width: 2 }, { subject: 'Arrow' }),
        T('Highlighter (yellow)', 'highlight', { stroke: '#ffd600', width: 14, opacity: 0.5 }, { subject: 'Highlight' }),
        T('Highlighter (green)', 'highlight', { stroke: '#76ff03', width: 14, opacity: 0.45 }, { subject: 'Highlight' }),
      ],
    },
    {
      name: 'Review Stamps', items: [
        T('Approved', 'stamp', { stroke: '#2e7d32', fontSize: 20 }, { text: 'APPROVED', subject: 'Approved' }),
        T('Approved as Noted', 'stamp', { stroke: '#1565c0', fontSize: 18 }, { text: 'APPROVED AS NOTED', subject: 'Approved as Noted' }),
        T('Revise & Resubmit', 'stamp', { stroke: '#ef6c00', fontSize: 18 }, { text: 'REVISE & RESUBMIT', subject: 'Revise & Resubmit' }),
        T('Rejected', 'stamp', { stroke: '#c62828', fontSize: 20 }, { text: 'REJECTED', subject: 'Rejected' }),
        T('Reviewed', 'stamp', { stroke: '#37474f', fontSize: 20 }, { text: 'REVIEWED', subject: 'Reviewed' }),
      ],
    },
    {
      name: 'Takeoff – Areas & Volumes', items: [
        T('Flooring – Carpet', 'area', { stroke: '#1565c0', fill: '#90caf9', fillOpacity: 0.35 }, { subject: 'Flooring', label: 'Carpet' }),
        T('Flooring – LVT', 'area', { stroke: '#00838f', fill: '#80deea', fillOpacity: 0.35 }, { subject: 'Flooring', label: 'LVT' }),
        T('Ceiling – ACT', 'area', { stroke: '#6a1b9a', fill: '#ce93d8', fillOpacity: 0.3 }, { subject: 'Ceiling', label: 'ACT' }),
        T('Demolition area', 'area', { stroke: '#c62828', fill: '#ef9a9a', fillOpacity: 0.4 }, { subject: 'Demolition' }),
        T('Concrete slab 4"', 'volume', { stroke: '#5d4037', fill: '#bcaaa4', fillOpacity: 0.4, depth: 4 / 12 }, { subject: 'Concrete', label: 'Slab on grade 4"' }),
        T('Concrete footing 12"', 'volume', { stroke: '#4e342e', fill: '#a1887f', fillOpacity: 0.45, depth: 1 }, { subject: 'Concrete', label: 'Footing 12"' }),
      ],
    },
    {
      name: 'Takeoff – Linear', items: [
        T('Partition walls', 'polylength', { stroke: '#00897b', width: 2 }, { subject: 'Partitions' }),
        T('Wall base', 'polylength', { stroke: '#6d4c41', width: 2 }, { subject: 'Base' }),
        T('Room perimeter', 'perimeter', { stroke: '#3949ab', width: 1.5 }, { subject: 'Perimeter' }),
        T('Pipe / conduit run', 'polylength', { stroke: '#f57c00', width: 2, dash: true }, { subject: 'Piping' }),
      ],
    },
    {
      name: 'Takeoff – Counts', items: [
        T('Light fixtures', 'count', { stroke: '#6a1b9a', fill: '#ce93d8', fillOpacity: 0.4 }, { subject: 'Light Fixtures' }),
        T('Receptacles', 'count', { stroke: '#ef6c00', fill: '#ffcc80', fillOpacity: 0.4 }, { subject: 'Receptacles' }),
        T('Doors', 'count', { stroke: '#1565c0', fill: '#90caf9', fillOpacity: 0.4 }, { subject: 'Doors' }),
        T('Plumbing fixtures', 'count', { stroke: '#00838f', fill: '#80deea', fillOpacity: 0.4 }, { subject: 'Plumbing Fixtures' }),
      ],
    },
  ];

  /** Tool sets saved in this browser; migrates the older flat list. */
  function loadChest() {
    const sets = store.get('pe:chestSets', null);
    if (Array.isArray(sets)) return sets;
    const old = store.get('pe:chest', null);
    const out = clone(DEFAULT_SETS);
    if (Array.isArray(old) && old.length) {
      const defaults = new Set(out.flatMap((s) => s.items.map((i) => i.name)));
      const mine = old.filter((i) => i && i.tool && !defaults.has(i.name));
      if (mine.length) out.push({ name: 'My Tools', items: mine });
    }
    return out;
  }

  /* ---------------- state ---------------- */
  const savedStyles = store.get('pe:toolStyles', {});
  const state = {
    doc: null,
    bytes: null,
    fileName: '',
    docKey: '',
    pages: [],
    scale: 1,
    zoomMode: 'fit-width',
    tool: 'select',
    toolStyles: Object.fromEntries(Object.keys(DEFAULT_STYLES).map((k) => [k, { ...DEFAULT_STYLES[k], ...(savedStyles[k] || {}) }])),
    annots: [],
    sel: null,
    scales: { all: G.DEFAULT_SCALE, pages: {} },
    undo: [],
    redo: [],
    author: store.get('pe:author', 'User'),
    current: 0,
    stampText: store.get('pe:stampText', 'APPROVED'),
    draft: null,
    drag: null,
    textCache: {},
    clipboard: null,
    dirty: false,
    spaceDown: false,
    chest: null,
    preset: null,
    pageLabels: null,
    sort: { key: 'idx', dir: 1 },
  };

  state.chest = loadChest();

  const viewer = $('#viewer');
  const pagesEl = $('#pages');

  /* ---------------- small UI helpers ---------------- */
  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), ms || 2600);
  }

  /** Modal form. fields: [{name,label,type,value,options,attrs}] → values | null */
  function dialog({ title, fields = [], html = '', ok = 'OK', cancel = true }) {
    return new Promise((resolve) => {
      const dlg = $('#dlg');
      $('#dlg-title').textContent = title;
      const body = $('#dlg-body');
      body.innerHTML = html;
      for (const f of fields) {
        const lab = document.createElement('label');
        lab.className = 'dlg-field' + (f.type === 'checkbox' ? ' check' : '');
        let input;
        if (f.type === 'select') {
          input = document.createElement('select');
          for (const o of f.options) {
            const op = document.createElement('option');
            op.value = o.value;
            op.textContent = o.label;
            input.append(op);
          }
          input.value = f.value;
        } else if (f.type === 'textarea') {
          input = document.createElement('textarea');
          input.rows = f.rows || 4;
          input.value = f.value || '';
        } else {
          input = document.createElement('input');
          input.type = f.type || 'text';
          if (f.type === 'checkbox') input.checked = !!f.value;
          else input.value = f.value == null ? '' : f.value;
        }
        input.name = f.name;
        Object.entries(f.attrs || {}).forEach(([k, v]) => input.setAttribute(k, v));
        if (f.type === 'checkbox') lab.append(input, document.createTextNode(f.label));
        else lab.append(document.createTextNode(f.label), input);
        body.append(lab);
      }
      $('#dlg-ok').textContent = ok;
      $('#dlg-form [value=cancel]').hidden = !cancel;
      const onClose = () => {
        dlg.removeEventListener('close', onClose);
        if (dlg.returnValue !== 'ok') return resolve(null);
        const out = {};
        for (const f of fields) {
          const el = body.querySelector(`[name="${f.name}"]`);
          out[f.name] = f.type === 'checkbox' ? el.checked : el.value;
        }
        resolve(out);
      };
      dlg.returnValue = '';
      dlg.addEventListener('close', onClose);
      dlg.showModal();
      const first = body.querySelector('input,textarea,select');
      if (first) setTimeout(() => { first.focus(); if (first.select) first.select(); }, 30);
    });
  }

  function download(data, name, type) {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function baseName() {
    return (state.fileName || 'document').replace(/\.pdf$/i, '');
  }

  function hashBytes(bytes) {
    let h = 0x811c9dc5;
    const step = bytes.length > 8e6 ? 7 : 1; // sample very large files
    for (let i = 0; i < bytes.length; i += step) {
      h ^= bytes[i];
      h = Math.imul(h, 0x01000193);
    }
    return `${bytes.length}-${(h >>> 0).toString(16)}`;
  }

  /* ---------------- scale helpers ---------------- */
  function scaleFor(i) {
    return state.scales.pages[i] || state.scales.all || G.DEFAULT_SCALE;
  }
  function scaleName(s) {
    const preset = G.SCALE_PRESETS.find((p) => p.unit === s.unit && Math.abs(p.unitsPerPt - s.unitsPerPt) / p.unitsPerPt < 1e-6);
    if (preset) return preset.name;
    const perInch = s.unitsPerPt * 72;
    if (s.unit === 'ft') return `1" = ${G.fmtFtIn(perInch)} (calibrated)`;
    if (s.unit === 'in') return `1" = ${perInch.toFixed(2)} in (calibrated)`;
    const metersPerPt = s.unitsPerPt / { m: 1, cm: 100, mm: 1000 }[s.unit];
    return `1:${Math.round(metersPerPt / (0.0254 / 72))} (${s.unit}, calibrated)`;
  }

  /* ---------------- geometry cache ---------------- */
  const geoCache = new WeakMap();
  function geo(a) {
    const sc = scaleFor(a.page);
    const sig = JSON.stringify([a.type, a.points, a.holes, a.style, a.text, a.subtext, sc.unitsPerPt, sc.unit]);
    let c = geoCache.get(a);
    if (!c || c.sig !== sig) {
      const ctx = { scale: sc };
      c = { sig, ops: G.shapeOps(a, ctx), bbox: G.markupBBox(a, ctx), ctx };
      geoCache.set(a, c);
    }
    return c;
  }

  /* ---------------- document loading ---------------- */
  function loadPdfJs(bytes) {
    const task = pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false });
    task.onPassword = async (update, reason) => {
      const r = await dialog({
        title: reason === 2 ? 'Incorrect password — try again' : 'This PDF is password protected',
        fields: [{ name: 'pw', label: 'Password', type: 'password' }],
      });
      if (r) update(r.pw);
      else task.destroy();
    };
    return task.promise;
  }

  const IMPORT_SUBTYPES = new Set(['Square', 'Circle', 'Line', 'PolyLine', 'Polygon', 'Ink', 'FreeText', 'Stamp']);
  async function hasMarkups(doc) {
    for (let i = 1; i <= doc.numPages; i++) {
      const anns = await (await doc.getPage(i)).getAnnotations();
      if (anns.some((a) => IMPORT_SUBTYPES.has(a.subtype))) return true;
    }
    return false;
  }

  async function openBytes(bytes, name, opts) {
    opts = opts || {};
    let doc, work = bytes, imported = null;
    try {
      doc = await loadPdfJs(bytes);
    } catch (e) {
      console.error(e);
      toast('Could not open this PDF: ' + (e.message || e));
      return false;
    }
    // Markups already in the file (from this app, Bluebeam, Acrobat…) become editable.
    if (!opts.keepAnnots) {
      try {
        if (await hasMarkups(doc)) {
          const ex = await PE.pdfio.extractMarkups(bytes);
          if (ex.items.length) {
            imported = ex.items;
            if (ex.bytes) {
              const d2 = await loadPdfJs(ex.bytes);
              doc.destroy();
              doc = d2;
              work = ex.bytes;
            }
          }
        }
      } catch (e) {
        console.warn('Could not import markups from this PDF', e);
        imported = null;
      }
    }
    const keepPage = opts.keepPage != null ? opts.keepPage : 0;
    if (state.doc) state.doc.destroy();
    state.doc = doc;
    state.bytes = work;
    state.fileName = name || state.fileName;
    state.textCache = {};
    state.draft = null;
    state.drag = null;

    try {
      state.pageLabels = await doc.getPageLabels();
    } catch (e) {
      state.pageLabels = null;
    }
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      pages.push({ index: i - 1, pdfPage: p, vp: p.getViewport({ scale: 1 }), renderedScale: null, task: null });
    }
    state.pages = pages;

    if (!opts.keepAnnots) {
      state.docKey = hashBytes(bytes);
      const saved = store.get('pe:doc:' + state.docKey, null);
      state.annots = (saved && saved.annots) || [];
      state.scales = (saved && saved.scales) || { all: G.DEFAULT_SCALE, pages: {} };
      state.importedIds = (saved && saved.imported) || [];
      state.undo = [];
      state.redo = [];
      state.sel = null;
      state.dirty = false;
      const restored = state.annots.length;
      let added = 0;
      if (imported) {
        // Add markups from the file that this session hasn't seen (or deleted) yet.
        const fromFile = importMarkups(imported, !restored);
        const have = new Set(state.annots.map((a) => a.id));
        const seen = new Set(state.importedIds);
        for (const a of fromFile) {
          if (have.has(a.id) || seen.has(a.id)) continue;
          state.annots.push(a);
          added++;
        }
        state.importedIds = [...seen, ...fromFile.map((a) => a.id)].filter((v, i, arr) => arr.indexOf(v) === i);
        persist();
      }
      if (added && restored) toast(`Restored ${restored} markups and opened ${added} more from the PDF`);
      else if (added) toast(`Opened ${added} markup${added > 1 ? 's' : ''} from this PDF — click any to edit`);
      else if (restored) toast(`Restored ${restored} markup${restored > 1 ? 's' : ''} from your last session`);
    } else {
      state.docKey = hashBytes(bytes);
      persist();
    }
    state.annots = state.annots.filter((a) => a.page < pages.length);

    $('#drop-hint').hidden = true;

    $('#page-count').textContent = pages.length;
    $('#page-input').max = pages.length;
    if (!opts.keepAnnots) state.fileHandle = null;
    updateTitle();
    buildPages();
    buildThumbs();
    setZoom(state.zoomMode || state.scale, null, true);
    goToPage(Math.min(keepPage, pages.length - 1), true);
    refreshAll();
    return true;
  }

  /* ---------------- PDF annotations → editable markups ---------------- */
  const r2 = (v) => Math.round(v * 100) / 100;
  function pdfColor(c) {
    if (!c || !c.length) return null;
    let r, g, b;
    if (c.length === 1) r = g = b = c[0];
    else if (c.length === 3) [r, g, b] = c;
    else if (c.length === 4) {
      const [C, M, Y, K] = c;
      r = (1 - C) * (1 - K); g = (1 - M) * (1 - K); b = (1 - Y) * (1 - K);
    } else return null;
    return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
  }
  function pdfDate(s) {
    const m = /D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Z+-])?(\d{2})?'?(\d{2})?/.exec(s || '');
    if (!m) return new Date().toISOString();
    let t = Date.UTC(+m[1], (+m[2] || 1) - 1, +m[3] || 1, +m[4] || 0, +m[5] || 0, +m[6] || 0);
    if (m[7] === '+' || m[7] === '-') t -= (m[7] === '+' ? 1 : -1) * ((+m[8] || 0) * 60 + (+m[9] || 0)) * 60000;
    return new Date(t).toISOString();
  }
  function unitFrom(u) {
    u = String(u || '').trim().toLowerCase();
    if (u === "'" || /^f(ee)?t|^foot/.test(u)) return 'ft';
    if (u === '"' || /^in/.test(u)) return 'in';
    if (u === 'mm') return 'mm';
    if (u === 'cm') return 'cm';
    if (u === 'm' || /^met/.test(u)) return 'm';
    return null;
  }
  const MEASURE_SET = new Set(['length', 'polylength', 'perimeter', 'area', 'volume', 'diameter']);

  /** Convert one raw PDF annotation into app markups (generic, any program). */
  function convertAnnot(it, vp) {
    const V = (x, y) => vp.convertToViewportPoint(x, y).map(r2);
    const pairs = (a) => {
      const p = [];
      for (let i = 0; i + 1 < (a || []).length; i += 2) p.push(V(a[i], a[i + 1]));
      return p;
    };
    const box = (insetBorder) => {
      const r = it.rect, rd = it.rd || [0, 0, 0, 0];
      const inset = !it.rd && insetBorder ? (it.width || 0) / 2 : 0;
      const a = V(Math.min(r[0], r[2]) + rd[0] + inset, Math.min(r[1], r[3]) + rd[1] + inset);
      const b = V(Math.max(r[0], r[2]) - rd[2] - inset, Math.max(r[1], r[3]) - rd[3] - inset);
      return [[Math.min(a[0], b[0]), Math.min(a[1], b[1])], [Math.max(a[0], b[0]), Math.max(a[1], b[1])]];
    };
    const op = it.ca == null ? 1 : it.ca;
    const style = { stroke: pdfColor(it.color) || '#e53935', width: it.width == null ? 1 : it.width, opacity: op, fill: pdfColor(it.ic), fillOpacity: op, dash: !!it.dash, fontSize: 10 };
    const base = { author: it.author || 'Unknown', created: pdfDate(it.created), comment: it.contents || '', status: '' };
    const one = (type, points, extra) => [{ ...base, type, points, style, subject: it.subj || G.TYPE_NAMES[type], ...(extra || {}) }];
    const le = it.le || [];
    switch (it.st) {
      case 'Square':
        return one(it.cloud ? 'cloud' : 'rect', box(true));
      case 'Circle':
        return one('ellipse', box(true));
      case 'Line': {
        let pts = pairs(it.l).slice(0, 2);
        if (pts.length < 2) return [];
        if (it.it === 'LineDimension' || it.measure) return one('length', pts);
        if (/Arrow/.test(le[1] || '')) return one('arrow', pts);
        if (/Arrow/.test(le[0] || '')) return one('arrow', [pts[1], pts[0]]);
        return one('line', pts);
      }
      case 'PolyLine': {
        let pts = pairs(it.vertices);
        if (pts.length < 2) return [];
        if (it.it === 'PolyLineDimension' || it.measure) {
          const closed = pts.length > 3 && G.dist(pts[0], pts[pts.length - 1]) < 0.5;
          return closed ? one('perimeter', pts.slice(0, -1)) : one('polylength', pts);
        }
        return one('polyline', pts);
      }
      case 'Polygon': {
        const pts = pairs(it.vertices);
        if (pts.length < 3) return [];
        if (it.it === 'PolygonDimension') return one('area', pts);
        if (it.it === 'PolyLineDimension') return one('perimeter', pts);
        if (it.cloud || it.it === 'PolygonCloud') return one('polycloud', pts);
        return one('polygon', pts);
      }
      case 'Ink': {
        const hl = /highlight/i.test(it.subj) || (op < 0.75 && style.width >= 6);
        return (it.ink || []).map((s) => pairs(s)).filter((p) => p.length).map((pts) => ({ ...base, type: hl ? 'highlight' : 'pen', points: pts, style: { ...style }, subject: it.subj || (hl ? 'Highlight' : 'Pen') }));
      }
      case 'FreeText': {
        const fsM = /([\d.]+)\s+Tf/.exec(it.da || '') || /font-size:\s*([\d.]+)/.exec(it.ds || '') || /([\d.]+)pt/.exec(it.ds || '');
        const colM = /([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+rg/.exec(it.da || '');
        const dsCol = /color:\s*(#[0-9a-f]{6})/i.exec(it.ds || '');
        const textColor = colM ? pdfColor([+colM[1], +colM[2], +colM[3]]) : dsCol ? dsCol[1] : pdfColor(it.color) || '#000000';
        const text = it.contents || (it.rc || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
        const st = { ...style, stroke: textColor, fontSize: fsM ? +fsM[1] : 12, width: it.width == null ? 0 : it.width };
        const b = box(false);
        const ex = { text, comment: '', style: st };
        if (it.it === 'FreeTextCallout' && it.cl && it.cl.length >= 4) return one('callout', [V(it.cl[0], it.cl[1]), ...b], ex);
        return one('text', b, ex);
      }
      default:
        return [];
    }
  }

  /** Turn extracted PDF annotations into markups; restores this app's own data exactly when unedited. */
  function importMarkups(items, applyScales) {
    const out = [];
    const groups = new Map();
    const pageScales = {};
    const ids = new Set();
    for (const it of items) {
      const pg = state.pages[it.page];
      if (!pg) continue;
      const j = it.json && it.json.v === 1 ? it.json : null;
      if (it.measure && it.measure.unitsPerPt > 0 && unitFrom(it.measure.unit)) {
        const sc = { unitsPerPt: it.measure.unitsPerPt, unit: unitFrom(it.measure.unit) };
        sc.name = scaleName(sc);
        pageScales[it.page] = pageScales[it.page] || sc;
      }
      if (j && j.scale && j.scale.unitsPerPt) pageScales[it.page] = j.scale;
      // count markers from this app: regroup into one count
      if (j && j.group) {
        const r = it.rect;
        const c = pg.vp.convertToViewportPoint((r[0] + r[2]) / 2, (r[1] + r[3]) / 2).map(r2);
        if (!groups.has(j.group)) groups.set(j.group, { page: it.page, markup: j.markup, parts: [] });
        groups.get(j.group).parts.push({ n: j.part, c });
        continue;
      }
      let res;
      if (j && it.sigOk) res = [{ ...j.markup }];
      else {
        res = convertAnnot(it, pg.vp);
        if (j && j.markup && res.length) {
          // edited elsewhere: keep this app's details, take geometry/colour/text from the PDF
          const g = res[0], m = j.markup;
          let points = g.points;
          if ((m.type === 'cloud' || m.type === 'stamp' || m.type === 'rect' || m.type === 'ellipse') && points.length !== 2) {
            const b = G.bbox(points);
            points = [[b.x, b.y], [b.x + b.w, b.y + b.h]];
          }
          if (m.type === 'diameter') {
            const b = G.bbox(points);
            points = [[b.x, b.y + b.h / 2], [b.x + b.w, b.y + b.h / 2]];
          }
          const holes = m.holes && m.points && m.points.length === points.length
            ? m.holes.map((h) => h.map((q) => [q[0] + points[0][0] - m.points[0][0], q[1] + points[0][1] - m.points[0][1]]))
            : m.holes;
          if (m.type === 'stamp') points = (() => { const r = it.rect; const a = pg.vp.convertToViewportPoint(r[0], r[1]), b = pg.vp.convertToViewportPoint(r[2], r[3]); return [[Math.min(a[0], b[0]), Math.min(a[1], b[1])], [Math.max(a[0], b[0]), Math.max(a[1], b[1])]].map((p) => p.map(r2)); })();
          const comment = MEASURE_SET.has(m.type) ? (it.contents || '').split('\n').slice(1).join('\n') : m.type === 'text' || m.type === 'callout' || m.type === 'stamp' ? m.comment : it.contents;
          res = [{
            ...m, points, holes, subject: it.subj || m.subject, author: it.author || m.author, comment: comment == null ? m.comment : comment,
            text: m.type === 'text' || m.type === 'callout' ? g.text : m.text,
            style: { ...m.style, stroke: g.style.stroke, opacity: g.style.opacity, ...(it.ic ? { fill: g.style.fill } : {}) },
          }];
        } else if (!j) {
          res.forEach((a) => {
            if (MEASURE_SET.has(a.type)) a.comment = (a.comment || '').split('\n').slice(1).join('\n');
          });
        }
      }
      res.forEach((a, k) => {
        a.page = it.page;
        a.id = (j && j.markup && j.markup.id) || (it.nm ? it.nm + (res.length > 1 ? '-' + k : '') : '') || uid();
        applyReplies(a, it.replies);
        out.push(a);
      });
    }
    for (const [gid, g] of groups) {
      const base = g.markup || { type: 'count', style: { ...DEFAULT_STYLES.count }, subject: 'Count', author: state.author, created: new Date().toISOString(), comment: '', status: '' };
      out.push({ ...base, id: gid, type: 'count', page: g.page, points: g.parts.sort((a, b) => a.n - b.n).map((p) => p.c) });
    }
    out.forEach((a) => {
      if (ids.has(a.id)) a.id = uid();
      ids.add(a.id);
      a.style = { ...(DEFAULT_STYLES[a.type] || {}), ...(a.style || {}) };
    });
    if (applyScales) {
      const entries = Object.entries(pageScales);
      if (entries.length) {
        const same = entries.every(([, s]) => s.unit === entries[0][1].unit && Math.abs(s.unitsPerPt - entries[0][1].unitsPerPt) < 1e-9);
        state.scales = same ? { all: entries[0][1], pages: {} } : { all: state.scales.all || G.DEFAULT_SCALE, pages: Object.fromEntries(entries) };
      }
    }
    return out;
  }

  function applyReplies(a, replies) {
    for (const r of replies || []) {
      if (r.model === 'Review' && r.state) {
        const st = r.state.charAt(0).toUpperCase() + r.state.slice(1).toLowerCase();
        a.status = st === 'None' ? '' : st;
      } else if (r.contents && !r.state) {
        a.comment = (a.comment ? a.comment + '\n' : '') + `${r.author || 'Reply'}: ${r.contents}`;
      }
    }
  }

  /* ---------------- page DOM & rendering ---------------- */
  let pageObserver = null;
  const visible = new Set();

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) el.setAttribute(k, attrs[k]);
    return el;
  }

  function buildPages() {
    if (pageObserver) pageObserver.disconnect();
    visible.clear();
    pagesEl.innerHTML = '';
    pageObserver = new IntersectionObserver(onPageIntersect, { root: viewer, rootMargin: '600px 200px' });
    state.pages.forEach((pg, i) => {
      const el = document.createElement('div');
      el.className = 'page';
      el.dataset.page = i;
      const canvas = document.createElement('canvas');
      const vb = `0 0 ${pg.vp.width} ${pg.vp.height}`;
      const hl = svgEl('svg', { class: 'overlay hl', viewBox: vb, preserveAspectRatio: 'none', style: 'mix-blend-mode:multiply;pointer-events:none' });
      const svg = svgEl('svg', { class: 'overlay', viewBox: vb, preserveAspectRatio: 'none' });
      const layers = {
        search: svgEl('g', { class: 'l-search' }),
        annots: svgEl('g', { class: 'l-annots' }),
        sel: svgEl('g', { class: 'l-sel' }),
        draft: svgEl('g', { class: 'l-draft' }),
        hl: svgEl('g'),
        hlDraft: svgEl('g'),
      };
      svg.append(layers.search, layers.annots, layers.sel, layers.draft);
      hl.append(layers.hl, layers.hlDraft);
      const lab = document.createElement('div');
      lab.className = 'page-label';
      lab.textContent = pageLabel(i) !== String(i + 1) ? `${pageLabel(i)}  (page ${i + 1})` : `Page ${i + 1}`;
      el.append(canvas, hl, svg, lab);
      pagesEl.append(el);
      Object.assign(pg, { el, canvas, svg, layers, renderedScale: null });
      svg.addEventListener('pointerdown', (e) => onPointerDown(e, i));
      svg.addEventListener('dblclick', (e) => onDblClick(e, i));
      pageObserver.observe(el);
      renderAnnots(i);
    });
  }

  function onPageIntersect(entries) {
    for (const en of entries) {
      const i = +en.target.dataset.page;
      const pg = state.pages[i];
      if (!pg) continue;
      if (en.isIntersecting) {
        visible.add(i);
        renderPage(i);
      } else {
        visible.delete(i);
        releasePage(i);
      }
    }
  }

  function releasePage(i) {
    const pg = state.pages[i];
    if (pg.task) pg.task.cancel();
    pg.task = null;
    if (pg.renderedScale != null) {
      const c = document.createElement('canvas');
      pg.canvas.replaceWith(c);
      pg.canvas = c;
      pg.renderedScale = null;
    }
  }

  async function renderPage(i) {
    const pg = state.pages[i];
    const want = state.scale;
    if (!pg || pg.renderedScale === want || pg.renderingScale === want) return;
    if (pg.task) pg.task.cancel();
    const dpr = window.devicePixelRatio || 1;
    let s = want * dpr;
    const maxPx = 14e6;
    if (pg.vp.width * pg.vp.height * s * s > maxPx) s = Math.sqrt(maxPx / (pg.vp.width * pg.vp.height));
    const vp = pg.pdfPage.getViewport({ scale: s });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    const task = pg.pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
    pg.task = task;
    pg.renderingScale = want;
    try {
      await task.promise;
    } catch (e) {
      if (pg.task === task) { pg.task = null; pg.renderingScale = null; }
      if (!(e && e.name === 'RenderingCancelledException')) console.error(e);
      return;
    }
    if (pg.task !== task) return;
    pg.task = null;
    pg.renderingScale = null;
    pg.canvas.replaceWith(canvas);
    pg.canvas = canvas;
    pg.renderedScale = want;
  }

  function applyScale() {
    for (const pg of state.pages) {
      pg.el.style.width = pg.vp.width * state.scale + 'px';
      pg.el.style.height = pg.vp.height * state.scale + 'px';
    }
    clearTimeout(applyScale.t);
    applyScale.t = setTimeout(() => visible.forEach(renderPage), 120);
    renderSel();
    renderDraft();
  }

  /* ---------------- thumbnails ---------------- */
  let thumbObserver = null;
  function buildThumbs() {
    const wrap = $('#thumbs');
    wrap.innerHTML = '';
    if (thumbObserver) thumbObserver.disconnect();
    thumbObserver = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          const i = +en.target.dataset.page;
          thumbObserver.unobserve(en.target);
          renderThumb(i, en.target.querySelector('canvas'));
        }
      },
      { root: wrap.parentElement, rootMargin: '300px' },
    );
    state.pages.forEach((pg, i) => {
      const d = document.createElement('div');
      d.className = 'thumb';
      d.dataset.page = i;
      const c = document.createElement('canvas');
      const w = 150, h = Math.round((150 * pg.vp.height) / pg.vp.width);
      c.style.width = w + 'px';
      c.style.height = h + 'px';
      d.append(c, document.createTextNode(pageLabel(i) !== String(i + 1) ? `${pageLabel(i)} · ${i + 1}` : String(i + 1)));
      d.addEventListener('click', () => goToPage(i));
      wrap.append(d);
      thumbObserver.observe(d);
    });
  }

  async function renderThumb(i, canvas) {
    const pg = state.pages[i];
    if (!pg) return;
    const s = (150 / pg.vp.width) * (window.devicePixelRatio || 1);
    const vp = pg.pdfPage.getViewport({ scale: s });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    try {
      await pg.pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    } catch (e) { /* page went away */ }
  }

  /* ---------------- zoom & navigation ---------------- */
  function maxPageWidth() {
    return Math.max(...state.pages.map((p) => p.vp.width), 1);
  }

  function pointAtClient(cx, cy) {
    for (const pg of state.pages) {
      const r = pg.el.getBoundingClientRect();
      if (cy >= r.top - 8 && cy <= r.bottom + 8) {
        return { page: pg.index, pt: [(cx - r.left) / state.scale, (cy - r.top) / state.scale] };
      }
    }
    return null;
  }

  function setZoom(mode, focal, noAnchor) {
    if (!state.pages.length) return;
    let s;
    const availW = viewer.clientWidth - 48, availH = viewer.clientHeight - 48;
    if (mode === 'fit-width') s = availW / maxPageWidth();
    else if (mode === 'fit-page') {
      const pg = state.pages[state.current] || state.pages[0];
      s = Math.min(availW / pg.vp.width, availH / pg.vp.height);
    } else s = +mode;
    s = Math.max(0.05, Math.min(16, s || 1));
    state.zoomMode = typeof mode === 'string' && mode.startsWith('fit') ? mode : null;
    const vr = viewer.getBoundingClientRect();
    const fx = focal ? focal.x : viewer.clientWidth / 2;
    const fy = focal ? focal.y : viewer.clientHeight / 2;
    const anchor = noAnchor ? null : pointAtClient(vr.left + fx, vr.top + fy);
    state.scale = s;
    applyScale();
    if (anchor) {
      const el = state.pages[anchor.page].el;
      viewer.scrollLeft = el.offsetLeft + anchor.pt[0] * s - fx;
      viewer.scrollTop = el.offsetTop + anchor.pt[1] * s - fy;
    }
    const sel = $('#zoom-select');
    if (state.zoomMode) sel.value = state.zoomMode;
    else {
      const match = [...sel.options].find((o) => Math.abs(+o.value - s) < 1e-3);
      const custom = sel.querySelector('[value=custom]');
      if (match) sel.value = match.value;
      else {
        custom.textContent = Math.round(s * 100) + '%';
        sel.value = 'custom';
      }
    }
    $('#st-zoom').textContent = Math.round(s * 100) + '%';
  }

  function zoomBy(f, focal) {
    setZoom(state.scale * f, focal);
  }

  function goToPage(i, instant) {
    const pg = state.pages[i];
    if (!pg) return;
    viewer.scrollTo({ top: pg.el.offsetTop - 18, behavior: instant ? 'auto' : 'smooth' });
    setCurrent(i);
  }

  function setCurrent(i) {
    if (state.current === i && $('#page-input').value == i + 1) return;
    state.current = i;
    $('#page-input').value = i + 1;
    $$('.thumb').forEach((t) => t.classList.toggle('active', +t.dataset.page === i));
    const t = $(`.thumb[data-page="${i}"]`);
    if (t) {
      const wrap = t.parentElement.parentElement;
      const tr = t.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      if (tr.top < wr.top || tr.bottom > wr.bottom) wrap.scrollTop += tr.top - wr.top - 40;
    }
    refreshScaleUI();
    if ($('#markup-page-only').checked) refreshList();
  }

  let scrollRaf = 0;
  viewer.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      const mid = viewer.scrollTop + viewer.clientHeight / 2;
      let cur = 0;
      for (const pg of state.pages) {
        if (pg.el.offsetTop <= mid) cur = pg.index;
        else break;
      }
      if (state.pages.length) setCurrent(cur);
    });
  });

  /* ---------------- markup rendering ---------------- */
  function opsToSVG(ops, id) {
    let s = id ? `<g data-id="${id}">` : '<g>';
    for (const p of ops.paths) {
      if (!p.cmds.length) continue;
      s += `<path d="${G.cmdsToD(p.cmds)}" fill="${p.fill || 'none'}" fill-opacity="${p.fillOpacity == null ? 1 : p.fillOpacity}"` +
        ` stroke="${p.stroke && p.width > 0 ? p.stroke : 'none'}" stroke-width="${p.width || 0}" stroke-opacity="${p.opacity == null ? 1 : p.opacity}"` +
        ` stroke-linecap="${p.cap || 'round'}" stroke-linejoin="round"${p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : ''}/>`;
    }
    for (const t of ops.texts) {
      s += `<text x="${t.x}" y="${t.y}" font-size="${t.size}" font-family="Helvetica, Arial, sans-serif"${t.bold ? ' font-weight="bold"' : ''}` +
        ` fill="${t.color}" fill-opacity="${t.opacity == null ? 1 : t.opacity}" text-anchor="${t.align === 'center' ? 'middle' : 'start'}" xml:space="preserve">${esc(t.text)}</text>`;
    }
    return s + '</g>';
  }

  function renderAnnots(i) {
    const pg = state.pages[i];
    if (!pg || !pg.layers) return;
    let main = '', hl = '';
    for (const a of state.annots) {
      if (a.page !== i) continue;
      const svg = opsToSVG(geo(a).ops, a.id);
      if (a.type === 'highlight') hl += svg;
      else main += svg;
    }
    pg.layers.annots.innerHTML = main;
    pg.layers.hl.innerHTML = hl;
  }

  function renderAllAnnots() {
    state.pages.forEach((_, i) => renderAnnots(i));
  }

  const selected = () => state.annots.find((a) => a.id === state.sel) || null;

  function handlePoints(a) {
    if (a.type === 'pen' || a.type === 'highlight') return [];
    return a.points;
  }

  function renderSel() {
    for (const pg of state.pages) if (pg.layers && pg.layers.sel.firstChild) pg.layers.sel.innerHTML = '';
    const a = selected();
    if (!a) return;
    const pg = state.pages[a.page];
    if (!pg) return;
    const k = 1 / state.scale;
    const b = geo(a).bbox;
    const pad = 3 * k;
    let s = `<rect x="${b.x - pad}" y="${b.y - pad}" width="${b.w + pad * 2}" height="${b.h + pad * 2}" fill="none" stroke="#1f6feb" stroke-width="${k}" stroke-dasharray="${4 * k} ${3 * k}"/>`;
    for (const p of handlePoints(a)) {
      s += `<circle cx="${p[0]}" cy="${p[1]}" r="${4.5 * k}" fill="#fff" stroke="#1f6feb" stroke-width="${1.5 * k}"/>`;
    }
    pg.layers.sel.innerHTML = s;
  }

  function renderDraft() {
    for (const pg of state.pages) {
      if (!pg.layers) continue;
      if (pg.layers.draft.firstChild) pg.layers.draft.innerHTML = '';
      if (pg.layers.hlDraft.firstChild) pg.layers.hlDraft.innerHTML = '';
    }
    const d = state.draft;
    if (!d) return;
    const pg = state.pages[d.page];
    if (!pg) return;
    const ops = G.shapeOps(expandDraft(d), { scale: scaleFor(d.page), preview: true });
    const svg = opsToSVG(ops);
    if (d.type === 'highlight') pg.layers.hlDraft.innerHTML = svg;
    else pg.layers.draft.innerHTML = svg;
    if (MULTI_TOOLS.has(d.type) || d.clickMode) {
      const k = 1 / state.scale;
      let s = '';
      const pts = d.type === 'count' ? [] : d.points.slice(0, -1);
      for (const p of pts) s += `<circle cx="${p[0]}" cy="${p[1]}" r="${3 * k}" fill="#fff" stroke="${esc(d.style.stroke)}" stroke-width="${k}"/>`;
      // live measurement readout for in-progress measurement
      const m = G.measure(expandDraft(d), scaleFor(d.page));
      if (m && d.type !== 'count' && d.points.length > 1) setHint(`${TOOL_LABELS[d.type]}: ${m.text}`);
      pg.layers.draft.insertAdjacentHTML('beforeend', s);
    }
  }

  /* ---------------- history & persistence ---------------- */
  function snapshot() {
    return JSON.stringify({ annots: state.annots, scales: state.scales });
  }
  function pushUndo() {
    state.undo.push(snapshot());
    if (state.undo.length > 300) state.undo.shift();
    state.redo = [];
    updateUndoButtons();
  }
  function restore(snap) {
    const o = JSON.parse(snap);
    state.annots = o.annots;
    state.scales = o.scales;
    if (!selected()) state.sel = null;
    changed();
  }
  function undo() {
    if (state.draft) return cancelDraft();
    if (!state.undo.length) return;
    state.redo.push(snapshot());
    restore(state.undo.pop());
  }
  function redo() {
    if (!state.redo.length) return;
    state.undo.push(snapshot());
    restore(state.redo.pop());
  }
  function updateUndoButtons() {
    $('[data-action=undo]').disabled = !state.undo.length;
    $('[data-action=redo]').disabled = !state.redo.length;
  }

  let saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!state.docKey) return;
      if (!store.set('pe:doc:' + state.docKey, { annots: state.annots, scales: state.scales, imported: state.importedIds || [], name: state.fileName, t: Date.now() })) {
        toast('Browser storage is full — export your markups (.json) to keep them');
      }
    }, 400);
  }

  /** Call after any markup/scale mutation. */
  function changed(pages) {
    state.dirty = true;
    updateTitle();
    if (pages) pages.forEach(renderAnnots);
    else renderAllAnnots();
    renderSel();
    refreshList();
    refreshProps();
    refreshScaleUI();
    updateUndoButtons();
    persist();
  }

  function refreshAll() {
    renderAllAnnots();
    renderSel();
    refreshList();
    refreshProps();
    refreshScaleUI();
    updateUndoButtons();
    setTool(state.tool);
  }

  /* ---------------- tools ---------------- */
  function setHint(t) {
    $('#st-hint').textContent = t || '';
  }

  function toolHint(t) {
    if (t === 'count') return HINTS.count;
    if (MULTI_TOOLS.has(t)) return HINTS.multi;
    if (t === 'pen' || t === 'highlight') return HINTS.pen;
    if (DRAG_TOOLS.has(t)) return t === 'calibrate' ? HINTS.calibrate : HINTS.drag;
    return HINTS[t] || '';
  }

  function setTool(t) {
    if (state.draft && state.draft.type !== t) finishDraft();
    state.tool = t;
    state.preset = null;
    if (document.querySelector('#chest .chest-item.active')) highlightChest();
    $$('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    viewer.classList.toggle('tool-pan', t === 'pan');
    viewer.classList.toggle('tool-select', t === 'select');
    viewer.classList.toggle('tool-draw', t !== 'pan' && t !== 'select');
    if (t !== 'cutout') state.cutoutTarget = null;
    if (t !== 'select' && t !== 'cutout' && state.sel) {
      state.sel = null;
      renderSel();
      refreshList();
    }
    setHint(toolHint(t));
    refreshProps();
  }

  function constrain(from, to, box) {
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (box) {
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      return [from[0] + Math.sign(dx || 1) * m, from[1] + Math.sign(dy || 1) * m];
    }
    const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const L = Math.hypot(dx, dy);
    return [from[0] + L * Math.cos(ang), from[1] + L * Math.sin(ang)];
  }

  function pagePoint(e, i) {
    const r = state.pages[i].svg.getBoundingClientRect();
    return [(e.clientX - r.left) / state.scale, (e.clientY - r.top) / state.scale];
  }

  /** Drafts of helper tools rendered/committed as a real markup type. */
  function expandDraft(d) {
    if (d.type === 'arearect') {
      const r = G.rectFrom(d.points[0], d.points[1] || d.points[0]);
      return { ...d, type: 'area', points: [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]] };
    }
    if (d.type === 'cutout') return { ...d, type: 'polygon' };
    return d;
  }

  function newMarkup(d0) {
    const d = expandDraft(d0);
    const preset = state.preset && state.preset.tool === d0.type ? state.preset : null;
    const a = {
      id: uid(),
      type: d.type,
      page: d.page,
      points: d.points.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]),
      style: clone(d.style),
      subject: (preset && preset.subject) || G.TYPE_NAMES[d.type] || d.type,
      label: (preset && preset.label) || '',
      author: state.author,
      created: new Date().toISOString(),
      comment: '',
      status: '',
    };
    if (d.text != null) a.text = d.text;
    if (d.subtext != null) a.subtext = d.subtext;
    return a;
  }

  function commit(a) {
    pushUndo();
    state.annots.push(a);
    changed([a.page]);
  }

  function cancelDraft() {
    state.draft = null;
    renderDraft();
    setHint(toolHint(state.tool));
  }

  async function finishDraft() {
    const d = state.draft;
    if (!d) return;
    state.draft = null;
    renderDraft();
    setHint(toolHint(state.tool));
    if (MULTI_TOOLS.has(d.type)) {
      let pts = d.type === 'count' ? d.points : d.points.slice(0, -1);
      const tol = 0.75 / state.scale;
      pts = pts.filter((p, i) => i === 0 || G.dist(p, pts[i - 1]) > tol);
      if (!['count', 'polyline', 'polylength', 'angle'].includes(d.type) && pts.length > 2 && G.dist(pts[0], pts[pts.length - 1]) < 6 / state.scale) pts.pop();
      if (pts.length < MIN_POINTS[d.type]) return;
      d.points = pts;
      if (d.type === 'cutout') return addCutout(d);
      commit(newMarkup(d));
    }
  }

  async function finishDrag(d, p) {
    const tiny = G.dist(d.points[0], p) < 3 / state.scale;
    if (d.type === 'pen' || d.type === 'highlight') {
      commit(newMarkup(d));
      return;
    }
    if (d.type === 'text') {
      if (tiny) d.points = [d.points[0], [d.points[0][0] + 180, d.points[0][1] + 44]];
      const r = await dialog({ title: 'Text box', fields: [{ name: 't', label: 'Text', type: 'textarea', value: '' }] });
      if (!r || !r.t.trim()) return;
      d.text = r.t;
      fitTextBox(d);
      const a = newMarkup(d);
      commit(a);
      return;
    }
    if (d.type === 'callout') {
      const tip = d.points[0];
      let end = tiny ? [tip[0] + 40, tip[1] - 40] : p;
      const w = 150, h = 40;
      const x0 = end[0] >= tip[0] ? end[0] : end[0] - w;
      const y0 = end[1] - h / 2;
      d.points = [tip, [x0, y0], [x0 + w, y0 + h]];
      const r = await dialog({ title: 'Callout', fields: [{ name: 't', label: 'Text', type: 'textarea', value: '' }] });
      if (!r || !r.t.trim()) return;
      d.text = r.t;
      fitTextBox(d);
      commit(newMarkup(d));
      return;
    }
    if (tiny && !d.clickMode) {
      // click-click mode: wait for the second click
      d.clickMode = true;
      state.draft = d;
      renderDraft();
      setHint('Click the end point · Esc to cancel');
      return;
    }
    if (G.dist(d.points[0], d.points[1]) < 1 / state.scale) return;
    if (d.type === 'calibrate') return calibrate(d);
    commit(newMarkup(d));
  }

  /** Grow a text/callout box so its text fits. */
  function fitTextBox(d) {
    const s = d.style;
    const fs = +s.fontSize || 12;
    const i0 = d.type === 'callout' ? 1 : 0;
    const p0 = d.points[i0], p1 = d.points[i0 + 1];
    const r = G.rectFrom(p0, p1);
    const longest = Math.max(...String(d.text).split('\n').map((l) => G.textWidth(l, fs)));
    if (longest + 10 < r.w && d.type === 'callout') r.w = Math.max(40, longest + 10);
    const lines = G.wrapText(d.text, fs, Math.max(10, r.w - 8));
    const needH = 8 + lines.length * fs * 1.2;
    r.h = Math.max(r.h, needH);
    if (d.type === 'callout') r.h = needH;
    d.points[i0] = [r.x, r.y];
    d.points[i0 + 1] = [r.x + r.w, r.y + r.h];
  }

  function placeStamp(i, p) {
    const s = clone(state.toolStyles.stamp);
    const fs = +s.fontSize || 20;
    const text = state.stampText || 'APPROVED';
    const date = new Date().toLocaleDateString();
    const sub = `${state.author} · ${date}`;
    const w = Math.max(G.textWidth(text.toUpperCase(), fs, true), G.textWidth(sub, fs * 0.42)) + 30;
    const h = fs * 2.3;
    commit(newMarkup({ type: 'stamp', page: i, points: [[p[0] - w / 2, p[1] - h / 2], [p[0] + w / 2, p[1] + h / 2]], style: s, text, subtext: sub }));
  }

  async function calibrate(d) {
    const distPt = G.dist(d.points[0], d.points[1]);
    const cur = scaleFor(d.page);
    const r = await dialog({
      title: 'Calibrate scale',
      html: `<p class="muted small">Measured ${(distPt / 72).toFixed(3)}" on paper. Enter the real-world length of the line you drew.</p>`,
      fields: [
        { name: 'len', label: 'Known length', type: 'number', value: '', attrs: { step: 'any', min: '0', required: 'required' } },
        { name: 'unit', label: 'Units', type: 'select', value: cur.unit === 'in' && cur === G.DEFAULT_SCALE ? 'ft' : cur.unit, options: Object.keys(G.UNITS).map((u) => ({ value: u, label: G.UNITS[u].label })) },
        { name: 'all', label: 'Apply to all pages', type: 'checkbox', value: $('#scale-all').checked },
      ],
    });
    if (!r) return;
    const len = parseFloat(r.len);
    if (!(len > 0)) return toast('Enter a length greater than zero');
    const sc = { unitsPerPt: len / distPt, unit: r.unit };
    sc.name = scaleName(sc);
    pushUndo();
    if (r.all) state.scales = { all: sc, pages: {} };
    else state.scales.pages[d.page] = sc;
    changed();
    toast(`Scale set: ${sc.name}`);
    setTool('length');
  }

  /* ---------------- pointer interaction ---------------- */
  function startPan(e) {
    state.drag = { kind: 'pan', x: e.clientX, y: e.clientY, sl: viewer.scrollLeft, st: viewer.scrollTop };
    viewer.classList.add('panning');
  }

  function hitAt(i, p) {
    const tol = 5 / state.scale;
    for (let k = state.annots.length - 1; k >= 0; k--) {
      const a = state.annots[k];
      if (a.page !== i) continue;
      const g = geo(a);
      if (G.hitTest(a, p, tol, g.ctx, g.ops, g.bbox)) return a;
    }
    return null;
  }

  function onPointerDown(e, i) {
    if (!state.pages.length) return;
    viewer.focus({ preventScroll: true });
    const svg = state.pages[i].svg;
    if (e.button === 1 || state.spaceDown || state.tool === 'pan') {
      e.preventDefault();
      startPan(e);
      svg.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const p = pagePoint(e, i);
    const t = state.tool;
    svg.setPointerCapture(e.pointerId);

    if (t === 'select') {
      const a = selected();
      if (a && a.page === i) {
        const hp = handlePoints(a);
        for (let k = 0; k < hp.length; k++) {
          if (G.dist(hp[k], p) <= 7 / state.scale) {
            state.drag = { kind: 'handle', a, k, undone: false, page: i };
            return;
          }
        }
      }
      const hit = hitAt(i, p);
      if (hit) {
        select(hit.id);
        state.drag = { kind: 'move', a: hit, start: p, orig: clone(hit.points), origHoles: hit.holes ? clone(hit.holes) : null, undone: false, page: i };
      } else {
        select(null);
        startPan(e);
      }
      return;
    }

    const d = state.draft;
    if (d && d.page !== i) finishDraft();

    if (t === 'stamp') {
      placeStamp(i, p);
      return;
    }
    if (MULTI_TOOLS.has(t)) {
      if (state.draft && state.draft.type === t) {
        const dd = state.draft;
        if (t === 'count') dd.points.push(p);
        else {
          const last = e.shiftKey ? constrain(dd.points[dd.points.length - 2], p) : p;
          dd.points[dd.points.length - 1] = last;
          dd.points.push(last.slice());
        }
        if (t === 'angle' && dd.points.length >= 4) {
          finishDraft();
          return;
        }
      } else {
        if (t === 'cutout') {
          const target = state.annots.find((x) => x.id === state.cutoutTarget);
          if (!target || target.page !== i) {
            toast('Click inside the selected area to draw its cutout');
            return;
          }
        }
        state.draft = { type: t, page: i, points: t === 'count' ? [p] : [p, p.slice()], style: clone(state.toolStyles[t] || DEFAULT_STYLES[t]) };
      }
      renderDraft();
      return;
    }
    if (DRAG_TOOLS.has(t)) {
      if (d && d.clickMode && d.page === i) {
        const end = e.shiftKey ? constrain(d.points[0], p, BOX_TOOLS.has(d.type)) : p;
        d.points[1] = end;
        state.draft = null;
        renderDraft();
        setHint(toolHint(t));
        if (d.type === 'calibrate') calibrate(d);
        else if (G.dist(d.points[0], d.points[1]) > 1 / state.scale) commit(newMarkup(d));
        return;
      }
      const pts = t === 'pen' || t === 'highlight' ? [p] : [p, p.slice()];
      state.draft = { type: t, page: i, points: pts, style: clone(state.toolStyles[t]) };
      state.drag = { kind: 'draw', page: i };
      renderDraft();
    }
  }

  function onPointerMove(e) {
    const dg = state.drag;
    if (dg && dg.kind === 'pan') {
      viewer.scrollLeft = dg.sl - (e.clientX - dg.x);
      viewer.scrollTop = dg.st - (e.clientY - dg.y);
      return;
    }
    // locate page under cursor for status / rubber band
    const pgI = dg && dg.page != null ? dg.page : state.draft ? state.draft.page : pageUnder(e);
    if (pgI == null) return;
    const p = pagePoint(e, pgI);
    updateCursorStatus(p, pgI);

    if (dg && dg.kind === 'move') {
      const dx = p[0] - dg.start[0], dy = p[1] - dg.start[1];
      if (!dg.undone) {
        if (Math.hypot(dx, dy) * state.scale < 2) return;
        pushUndo();
        dg.undone = true;
      }
      dg.a.points = dg.orig.map((q) => [q[0] + dx, q[1] + dy]);
      if (dg.origHoles) dg.a.holes = dg.origHoles.map((h) => h.map((q) => [q[0] + dx, q[1] + dy]));
      renderAnnots(dg.a.page);
      renderSel();
      return;
    }
    if (dg && dg.kind === 'handle') {
      if (!dg.undone) {
        pushUndo();
        dg.undone = true;
      }
      const a = dg.a;
      let q = p;
      if (e.shiftKey && a.points.length === 2) q = constrain(a.points[1 - dg.k], p, BOX_TOOLS.has(a.type) || a.type === 'stamp');
      a.points[dg.k] = q;
      renderAnnots(a.page);
      renderSel();
      return;
    }
    const d = state.draft;
    if (d) {
      if (d.type === 'pen' || d.type === 'highlight') {
        if (dg && dg.kind === 'draw') {
          const last = d.points[d.points.length - 1];
          if (G.dist(last, p) * state.scale > 1.5) d.points.push(p);
        }
      } else if (d.type === 'count') {
        return;
      } else if (MULTI_TOOLS.has(d.type)) {
        d.points[d.points.length - 1] = e.shiftKey ? constrain(d.points[d.points.length - 2], p) : p;
      } else {
        d.points[1] = e.shiftKey ? constrain(d.points[0], p, BOX_TOOLS.has(d.type)) : p;
      }
      renderDraft();
      return;
    }
    if (state.tool === 'select' && !dg) {
      const hit = hitAt(pgI, p);
      state.pages[pgI].svg.style.cursor = hit ? 'move' : '';
    }
  }

  function onPointerUp(e) {
    const dg = state.drag;
    state.drag = null;
    viewer.classList.remove('panning');
    if (!dg) return;
    if (dg.kind === 'move' || dg.kind === 'handle') {
      if (dg.undone) {
        dg.a.points = dg.a.points.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
        changed([dg.a.page]);
      }
      return;
    }
    if (dg.kind === 'draw') {
      const d = state.draft;
      if (!d || d.clickMode) return;
      state.draft = null;
      renderDraft();
      const p = d.points[d.points.length - 1];
      finishDrag(d, p);
    }
  }

  function pageUnder(e) {
    for (const i of visible) {
      const r = state.pages[i].el.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return i;
    }
    return null;
  }

  function updateCursorStatus(p, i) {
    const sc = scaleFor(i);
    const x = p[0] * sc.unitsPerPt, y = p[1] * sc.unitsPerPt;
    $('#st-cursor').textContent = `X ${G.fmtLength(x, sc)}  Y ${G.fmtLength(y, sc)}`;
  }

  async function onDblClick(e, i) {
    if (state.draft && MULTI_TOOLS.has(state.draft.type)) {
      e.preventDefault();
      finishDraft();
      return;
    }
    if (state.tool !== 'select') return;
    const hit = hitAt(i, pagePoint(e, i));
    if (hit && TEXT_TYPES.has(hit.type)) editText(hit);
  }

  async function editText(a) {
    const r = await dialog({ title: `Edit ${G.TYPE_NAMES[a.type]}`, fields: [{ name: 't', label: 'Text', type: 'textarea', value: a.text || '' }] });
    if (!r) return;
    pushUndo();
    a.text = r.t;
    if (a.type !== 'stamp') fitTextBox(a);
    changed([a.page]);
  }

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  viewer.addEventListener(
    'wheel',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || !state.pages.length) return;
      e.preventDefault();
      const r = viewer.getBoundingClientRect();
      zoomBy(Math.exp(-e.deltaY * 0.0022), { x: e.clientX - r.left, y: e.clientY - r.top });
    },
    { passive: false },
  );

  /* ---------------- selection & editing ---------------- */
  function select(id) {
    if (state.sel === id) return;
    state.sel = id;
    renderSel();
    refreshProps();
    refreshList();
    const a = selected();
    if (a) {
      const row = $(`#markup-table tr[data-id="${a.id}"]`);
      if (row) row.scrollIntoView({ block: 'nearest' });
    }
  }

  function deleteSelected() {
    const a = selected();
    if (!a) return;
    pushUndo();
    state.annots = state.annots.filter((x) => x !== a);
    state.sel = null;
    changed([a.page]);
  }

  function duplicateSelected(offset) {
    const a = selected();
    if (!a) return;
    const off = offset == null ? 12 : offset;
    const b = clone(a);
    b.id = uid();
    mapGeom(b, (p) => [p[0] + off, p[1] + off]);
    b.created = new Date().toISOString();
    b.author = state.author;
    commit(b);
    select(b.id);
  }

  function mapGeom(a, fn) {
    a.points = a.points.map(fn);
    if (a.holes) a.holes = a.holes.map((h) => h.map(fn));
  }

  function startCutout() {
    const a = selected();
    if (!a || (a.type !== 'area' && a.type !== 'volume')) return toast('Select an area or volume first');
    state.cutoutTarget = a.id;
    setTool('cutout');
    state.sel = a.id;
    renderSel();
    setHint('Click the corners of the cutout inside the area · double-click or Enter to finish');
  }

  function addCutout(d) {
    const a = state.annots.find((x) => x.id === state.cutoutTarget);
    if (!a || a.page !== d.page) return;
    pushUndo();
    a.holes = [...(a.holes || []), d.points.map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100])];
    state.cutoutTarget = null;
    setTool('select');
    state.sel = a.id;
    changed([a.page]);
    toast(`Cutout added — net ${G.measure(a, scaleFor(a.page)).text}`);
  }

  function nudge(dx, dy) {
    const a = selected();
    if (!a) return;
    pushUndo();
    mapGeom(a, (p) => [p[0] + dx, p[1] + dy]);
    changed([a.page]);
  }

  function zoomToMarkup(a) {
    const pg = state.pages[a.page];
    if (!pg) return;
    const b = geo(a).bbox;
    const cx = pg.el.offsetLeft + (b.x + b.w / 2) * state.scale;
    const cy = pg.el.offsetTop + (b.y + b.h / 2) * state.scale;
    viewer.scrollTo({ left: cx - viewer.clientWidth / 2, top: cy - viewer.clientHeight / 2, behavior: 'smooth' });
  }

  /* ---------------- properties panel ---------------- */
  const P = {
    stroke: $('#p-stroke'), fillOn: $('#p-fill-on'), fill: $('#p-fill'), width: $('#p-width'), opacity: $('#p-opacity'),
    fillOpacity: $('#p-fill-opacity'), font: $('#p-font'), dash: $('#p-dash'),
    subject: $('#p-subject'), text: $('#p-text'), comment: $('#p-comment'), status: $('#p-status'),
    label: $('#p-label'), depth: $('#p-depth'),
  };

  function propTarget() {
    const a = selected();
    if (a) return { type: a.type, style: a.style, a };
    const t = state.tool;
    if (state.toolStyles[t]) return { type: t, style: state.toolStyles[t], a: null };
    return null;
  }

  function showField(input, on) {
    input.closest('label').hidden = !on;
  }

  function refreshProps() {
    const tgt = propTarget();
    const grid = $('#props');
    grid.hidden = !tgt;
    const a = tgt && tgt.a;
    $('#props-title').textContent = a ? `${a.subject || G.TYPE_NAMES[a.type]} — selected` : tgt ? `${TOOL_LABELS[tgt.type]} tool` : state.tool === 'select' ? 'Nothing selected' : TOOL_LABELS[state.tool];
    if (tgt) {
      const s = tgt.style;
      P.stroke.value = s.stroke || '#000000';
      P.fillOn.checked = !!s.fill;
      P.fill.value = s.fill || '#ffffff';
      P.fill.disabled = !s.fill;
      P.width.value = s.width == null ? 2 : s.width;
      $('#p-width-out').textContent = (+P.width.value).toFixed(1);
      P.opacity.value = s.opacity == null ? 1 : s.opacity;
      $('#p-opacity-out').textContent = Math.round(P.opacity.value * 100) + '%';
      P.fillOpacity.value = s.fillOpacity == null ? 1 : s.fillOpacity;
      $('#p-fill-opacity-out').textContent = Math.round(P.fillOpacity.value * 100) + '%';
      P.font.value = s.fontSize || 12;
      P.dash.checked = !!s.dash;
      const hasFill = FILL_TYPES.has(tgt.type);
      showField(P.fill, hasFill);
      showField(P.fillOpacity, hasFill && !!s.fill);
      showField(P.font, FONT_TYPES.has(tgt.type));
      showField(P.dash, !['text', 'stamp', 'count', 'highlight'].includes(tgt.type));
      showField(P.width, tgt.type !== 'calibrate');
      const isVol = tgt.type === 'volume';
      $('#p-depth-wrap').hidden = !isVol;
      if (isVol && document.activeElement !== P.depth) {
        const sc = scaleFor(tgt.a ? tgt.a.page : state.current);
        P.depth.value = G.fmtLength(+s.depth || 0, sc);
      }
    }
    $('#sel-props').hidden = !a;
    if (a) {
      if (document.activeElement !== P.subject) P.subject.value = a.subject || '';
      if (document.activeElement !== P.label) P.label.value = a.label || '';
      $('#cutout-row').hidden = !(a.type === 'area' || a.type === 'volume');
      $('[data-action=clear-cutouts]').hidden = !(a.holes && a.holes.length);
      if (document.activeElement !== P.comment) P.comment.value = a.comment || '';
      if (document.activeElement !== P.text) P.text.value = a.text || '';
      P.status.value = a.status || '';
      $('#p-text-wrap').hidden = !TEXT_TYPES.has(a.type);
      const m = G.measure(a, scaleFor(a.page));
      const mb = $('#p-measure');
      mb.hidden = !m;
      if (m) {
        const holes = a.holes && a.holes.length ? ` · ${a.holes.length} cutout${a.holes.length > 1 ? 's' : ''}` : '';
        mb.innerHTML = a.type === 'area'
          ? `Area: ${esc(m.text)}<br><span class="small">Perimeter: ${esc(m.perimeter)}${holes}</span>`
          : a.type === 'volume'
            ? `Volume: ${esc(m.text)}<br><span class="small">Area ${esc(m.areaText)} × depth ${esc(m.depthText)}${holes}<br>Perimeter: ${esc(m.perimeter)}</span>`
            : a.type === 'diameter'
              ? `Diameter: ${esc(m.text)}<br><span class="small">Area: ${esc(m.areaText)}</span>`
              : a.type === 'count' ? `Count: ${m.text}` : `${G.TYPE_NAMES[a.type]}: ${esc(m.text)}`;
      }
    }
    const stampOn = state.tool === 'stamp' || (a && a.type === 'stamp');
    $('#stamp-box').hidden = !stampOn;
    if (stampOn) {
      const v = a ? a.text : state.stampText;
      const sel = $('#stamp-text');
      if (![...sel.options].some((o) => o.value === v)) {
        const op = document.createElement('option');
        op.value = op.textContent = v;
        sel.insertBefore(op, sel.lastElementChild);
      }
      sel.value = v;
    }
  }

  let propUndoArmed = true;
  function applyProp(fn) {
    const tgt = propTarget();
    if (!tgt) return;
    if (tgt.a) {
      if (propUndoArmed) {
        pushUndo();
        propUndoArmed = false;
      }
      fn(tgt.style, tgt.a);
      changed([tgt.a.page]);
    } else {
      fn(tgt.style, null);
      store.set('pe:toolStyles', state.toolStyles);
      refreshProps();
    }
  }
  // re-arm undo grouping whenever the user starts a new interaction with a control
  $('#right-panel').addEventListener('pointerdown', () => (propUndoArmed = true));
  $('#right-panel').addEventListener('focusin', () => (propUndoArmed = true));

  P.stroke.addEventListener('input', () => applyProp((s) => (s.stroke = P.stroke.value)));
  P.fillOn.addEventListener('change', () => applyProp((s) => (s.fill = P.fillOn.checked ? P.fill.value : null)));
  P.fill.addEventListener('input', () => applyProp((s) => (s.fill = P.fill.value)));
  P.width.addEventListener('input', () => applyProp((s) => (s.width = +P.width.value)));
  P.opacity.addEventListener('input', () => applyProp((s) => (s.opacity = +P.opacity.value)));
  P.fillOpacity.addEventListener('input', () => applyProp((s) => (s.fillOpacity = +P.fillOpacity.value)));
  P.font.addEventListener('input', () => applyProp((s, a) => {
    s.fontSize = Math.max(4, +P.font.value || 12);
    if (a && (a.type === 'text' || a.type === 'callout')) fitTextBox(a);
  }));
  P.dash.addEventListener('change', () => applyProp((s) => (s.dash = P.dash.checked)));
  P.subject.addEventListener('input', () => applyProp((s, a) => a && (a.subject = P.subject.value)));
  P.label.addEventListener('input', () => applyProp((s, a) => a && (a.label = P.label.value)));
  P.depth.addEventListener('change', () => {
    const tgt = propTarget();
    const sc = scaleFor(tgt && tgt.a ? tgt.a.page : state.current);
    const v = G.parseLength(P.depth.value, sc.unit);
    if (!(v >= 0)) return toast(`Enter a depth such as 0'-4" or 0.33 (${sc.unit})`);
    applyProp((st) => (st.depth = v));
  });
  P.comment.addEventListener('input', () => applyProp((s, a) => a && (a.comment = P.comment.value)));
  P.status.addEventListener('change', () => applyProp((s, a) => a && (a.status = P.status.value)));
  P.text.addEventListener('input', () => applyProp((s, a) => {
    if (!a) return;
    a.text = P.text.value;
    if (a.type !== 'stamp') fitTextBox(a);
  }));

  $('#stamp-text').addEventListener('change', async (e) => {
    let v = e.target.value;
    if (v === '__custom') {
      const r = await dialog({ title: 'Custom stamp', fields: [{ name: 't', label: 'Stamp text', value: '' }] });
      if (!r || !r.t.trim()) return refreshProps();
      v = r.t.trim().toUpperCase();
    }
    const a = selected();
    if (a && a.type === 'stamp') {
      pushUndo();
      a.text = v;
      const fs = +a.style.fontSize || 20;
      const r = G.rectFrom(a.points[0], a.points[1]);
      const w = Math.max(G.textWidth(v, fs, true), G.textWidth(a.subtext || '', fs * 0.42)) + 30;
      const cx = r.x + r.w / 2;
      a.points = [[cx - w / 2, r.y], [cx + w / 2, r.y + r.h]];
      changed([a.page]);
    } else {
      state.stampText = v;
      store.set('pe:stampText', v);
      refreshProps();
    }
  });

  /* ---------------- scale UI ---------------- */
  function refreshScaleUI() {
    const a = selected();
    const i = a ? a.page : state.current;
    const sc = scaleFor(i);
    const sel = $('#scale-preset');
    sel.innerHTML = '';
    let found = false;
    G.SCALE_PRESETS.forEach((p, k) => {
      const op = document.createElement('option');
      op.value = k;
      op.textContent = p.name;
      if (p.unit === sc.unit && Math.abs(p.unitsPerPt - sc.unitsPerPt) / p.unitsPerPt < 1e-6) {
        op.selected = true;
        found = true;
      }
      sel.append(op);
    });
    if (!found) {
      const op = document.createElement('option');
      op.value = 'custom';
      op.textContent = sc.name || scaleName(sc);
      op.selected = true;
      sel.prepend(op);
    }
    $('#scale-page').textContent = state.pages.length ? `(page ${i + 1})` : '';
    $('#st-scale').textContent = `Scale: ${sc.name || scaleName(sc)}`;
  }

  $('#scale-preset').addEventListener('change', (e) => {
    const v = e.target.value;
    if (v === 'custom') return;
    const p = G.SCALE_PRESETS[+v];
    const sc = { name: p.name, unitsPerPt: p.unitsPerPt, unit: p.unit };
    pushUndo();
    const a = selected();
    const i = a ? a.page : state.current;
    if ($('#scale-all').checked) state.scales = { all: sc, pages: {} };
    else state.scales.pages[i] = sc;
    changed();
    toast(`Scale: ${sc.name}${$('#scale-all').checked ? ' (all pages)' : ` (page ${i + 1})`}`);
  });
  $('#st-scale').addEventListener('click', () => {
    activateTab('props');
    $('#scale-preset').focus();
  });

  /* ---------------- markups list ---------------- */
  /** Quantity of a markup for lists, totals and exports. */
  function qty(a, m) {
    if (!m) return null;
    const U = G.UNITS[m.unit];
    switch (a.type) {
      case 'area': return { kind: 'Area', value: m.raw.area, unit: U.area };
      case 'volume': return { kind: 'Volume', value: m.raw.volume, unit: U.vol };
      case 'count': return { kind: 'Count', value: m.raw.count, unit: 'ea' };
      case 'angle': return { kind: 'Angle', value: m.raw.angle, unit: '°' };
      default: return { kind: 'Length', value: m.raw.length, unit: U ? U.label : m.unit };
    }
  }
  function fmtQty(kind, v, unit) {
    if (kind === 'Length') return G.fmtLength(v, { unit });
    if (kind === 'Count') return `${v} ea`;
    return `${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`;
  }
  function pageLabel(i) {
    const l = state.pageLabels && state.pageLabels[i];
    return l ? String(l) : String(i + 1);
  }

  function rowData(a, idx) {
    const m = G.measure(a, scaleFor(a.page));
    return {
      a, idx: idx + 1, subject: a.subject || G.TYPE_NAMES[a.type], page: a.page + 1, pageLabel: pageLabel(a.page),
      label: a.label || (a.type === 'stamp' ? a.text : (a.text || '').replace(/\s+/g, ' ')),
      measure: m ? m.text : '', m, q: qty(a, m), author: a.author || '', date: a.created || '',
      status: a.status || '', comment: a.comment || '',
    };
  }

  function listRows() {
    const q = $('#markup-filter').value.trim().toLowerCase();
    const pageOnly = $('#markup-page-only').checked;
    let rows = state.annots.map(rowData);
    if (pageOnly) rows = rows.filter((r) => r.a.page === state.current);
    if (q) rows = rows.filter((r) => [r.subject, r.label, r.comment, r.author, r.status, r.measure, r.pageLabel].join(' ').toLowerCase().includes(q));
    const { key, dir } = state.sort;
    rows.sort((x, y) => {
      let a = x[key], b = y[key];
      if (key === 'measure') { a = x.q ? x.q.value : -1; b = y.q ? y.q.value : -1; }
      return (a > b ? 1 : a < b ? -1 : 0) * dir;
    });
    return rows;
  }

  /** Sum quantities by kind+unit. */
  function totals(rows) {
    const tot = new Map();
    for (const r of rows) {
      if (!r.q || r.q.kind === 'Angle') continue;
      const k = r.q.kind + '|' + r.q.unit;
      tot.set(k, (tot.get(k) || 0) + r.q.value);
    }
    return [...tot].map(([k, v]) => {
      const [kind, unit] = k.split('|');
      return { kind, unit, value: v };
    });
  }

  function refreshList() {
    const rows = listRows();
    const tb = $('#markup-table tbody');
    tb.innerHTML = rows
      .map((r) => `<tr data-id="${r.a.id}" class="${r.a.id === state.sel ? 'sel' : ''}"><td>${r.idx}</td><td>${esc(r.subject)}</td><td title="Page ${r.page}">${esc(r.pageLabel)}</td>` +
        `<td title="${esc(r.label)}">${esc(r.label)}</td><td>${esc(r.measure)}</td><td><span class="swatch" style="background:${esc(r.a.style.stroke)}"></span></td>` +
        `<td>${esc(r.author)}</td><td>${r.date ? esc(new Date(r.date).toLocaleString()) : ''}</td><td>${esc(r.status)}</td><td title="${esc(r.comment)}">${esc(r.comment)}</td></tr>`)
      .join('');
    $('#markup-count').textContent = state.annots.length;
    const parts = totals(rows).map((t) => `${t.kind}: ${fmtQty(t.kind, t.value, t.unit)}`);
    $('#markup-totals').textContent = parts.length ? 'Totals — ' + parts.join(' · ') : '';
  }

  $('#markup-table tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const a = state.annots.find((x) => x.id === tr.dataset.id);
    if (!a) return;
    if (state.tool !== 'select') setTool('select');
    select(a.id);
    zoomToMarkup(a);
  });
  $('#markup-table thead').addEventListener('click', (e) => {
    const th = e.target.closest('th[data-sort]');
    if (!th) return;
    const k = th.dataset.sort;
    state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : 1 };
    refreshList();
  });
  $('#markup-filter').addEventListener('input', refreshList);
  $('#markup-page-only').addEventListener('change', refreshList);

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportCSV() {
    if (!state.annots.length) return toast('No markups to export');
    const head = ['#', 'Subject', 'Label', 'Type', 'Page', 'Page Label', 'Measurement', 'Quantity', 'Unit', 'Color', 'Author', 'Date', 'Status', 'Comment'];
    const lines = [head.join(',')];
    state.annots.forEach((a, i) => {
      const r = rowData(a, i);
      lines.push([r.idx, r.subject, r.label, G.TYPE_NAMES[a.type], r.page, r.pageLabel, r.measure, r.q ? +r.q.value.toFixed(4) : '', r.q ? r.q.unit : '',
        a.style.stroke, r.author, r.date, r.status, r.comment].map(csvCell).join(','));
    });
    download('﻿' + lines.join('\r\n'), `${baseName()}-markups.csv`, 'text/csv');
  }

  /** Bluebeam-style Markups Summary as an Excel workbook: Summary, By Page and Markups sheets. */
  function exportExcel() {
    if (!state.annots.length) return toast('No markups to export');
    const S = PE.xlsx.ST;
    const rows = state.annots.map(rowData);
    const n4 = (v) => (v == null || !isFinite(v) ? null : Math.round(v * 10000) / 10000);

    // --- Markups (one row per markup) ---
    const mCols = [
      ['#', 5, S.int], ['Subject', 22], ['Label', 22], ['Type', 12], ['Page', 7, S.int], ['Page Label', 12], ['Measurement', 18],
      ['Length', 11], ['Length Unit', 8], ['Perimeter', 11], ['Area', 11], ['Area Unit', 8], ['Depth', 9], ['Volume', 11], ['Volume Unit', 9],
      ['Count', 8, S.int], ['Angle (°)', 9], ['Scale', 18], ['Color', 9], ['Author', 16], ['Date', 17, S.date], ['Status', 11], ['Comments', 40, S.wrap], ['Text', 30, S.wrap],
    ].map(([header, width, style]) => ({ header, width, style }));
    const mRows = rows.map((r) => {
      const a = r.a, m = r.m, raw = (m && m.raw) || {}, U = m && G.UNITS[m.unit];
      const linear = ['length', 'polylength', 'perimeter', 'diameter'].includes(a.type);
      const hasArea = ['area', 'volume', 'diameter'].includes(a.type);
      return [
        r.idx, r.subject, a.label || '', G.TYPE_NAMES[a.type], r.page, r.pageLabel, r.measure,
        linear ? n4(raw.length) : null, linear && U ? U.label : '',
        a.type === 'area' || a.type === 'volume' ? n4(raw.length) : null,
        hasArea ? n4(raw.area) : null, hasArea && U ? U.area : '',
        a.type === 'volume' ? n4(raw.depth) : null,
        a.type === 'volume' ? n4(raw.volume) : null, a.type === 'volume' && U ? U.vol : '',
        a.type === 'count' ? raw.count : null, a.type === 'angle' ? n4(raw.angle) : null,
        m ? scaleFor(a.page).name || scaleName(scaleFor(a.page)) : '',
        a.style.stroke || '', r.author, r.date ? new Date(r.date) : null, r.status, r.comment,
        a.type === 'text' || a.type === 'callout' || a.type === 'stamp' ? a.text || '' : '',
      ];
    });

    // --- Summary grouped by Subject + Label (like Bluebeam's Summary) ---
    const group = (keyFn) => {
      const g = new Map();
      for (const r of rows) {
        if (!r.q || r.q.kind === 'Angle') continue;
        const k = keyFn(r) + '\u0000' + r.q.kind + '\u0000' + r.q.unit;
        if (!g.has(k)) g.set(k, { r, items: 0, value: 0, pages: new Set() });
        const e = g.get(k);
        e.items++;
        e.value += r.q.value;
        e.pages.add(r.pageLabel);
      }
      return [...g.values()];
    };
    const sumGroups = group((r) => r.subject + '\u0000' + (r.a.label || '')).sort((x, y) => x.r.subject.localeCompare(y.r.subject) || (x.r.a.label || '').localeCompare(y.r.a.label || ''));
    const sCols = [['Subject', 26], ['Label', 24], ['Measure', 10], ['Items', 8, S.int], ['Quantity', 14], ['Unit', 8], ['Pages', 30]].map(([header, width, style]) => ({ header, width, style }));
    const sRows = sumGroups.map((e) => [e.r.subject, e.r.a.label || '', e.r.q.kind, e.items, n4(e.value), e.r.q.unit, [...e.pages].join(', ')]);
    const sStyles = sumGroups.map((e) => [null, null, null, null, e.r.q.kind === 'Count' ? S.int : S.num]);
    const sFooter = totals(rows).map((t) => ({
      values: ['TOTAL', '', t.kind, rows.filter((r) => r.q && r.q.kind === t.kind && r.q.unit === t.unit).length, n4(t.value), t.unit, ''],
      styles: [S.totalText, S.totalText, S.totalText, S.totalInt, t.kind === 'Count' ? S.totalInt : S.totalNum, S.totalText, S.totalText],
    }));

    // --- By page ---
    const pGroups = group((r) => String(r.page).padStart(5, '0') + '\u0000' + r.subject + '\u0000' + (r.a.label || '')).sort((x, y) => x.r.page - y.r.page || x.r.subject.localeCompare(y.r.subject));
    const pCols = [['Page', 7, S.int], ['Page Label', 14], ['Subject', 26], ['Label', 22], ['Measure', 10], ['Items', 8, S.int], ['Quantity', 14], ['Unit', 8]].map(([header, width, style]) => ({ header, width, style }));
    const pRows = pGroups.map((e) => [e.r.page, e.r.pageLabel, e.r.subject, e.r.a.label || '', e.r.q.kind, e.items, n4(e.value), e.r.q.unit]);
    const pStyles = pGroups.map((e) => [null, null, null, null, null, null, e.r.q.kind === 'Count' ? S.int : S.num]);

    const title = `${state.fileName} — Markup Summary (${new Date().toLocaleDateString()})`;
    const blob = PE.xlsx.workbook([
      { name: 'Summary', title, columns: sCols, rows: sRows, styles: sStyles, footer: sFooter },
      { name: 'By Page', title, columns: pCols, rows: pRows, styles: pStyles },
      { name: 'Markups', columns: mCols, rows: mRows },
    ]);
    download(blob, `${baseName().replace(/-(markup|flattened)$/i, '')}-markups.xlsx`);
    toast('Exported Excel markup summary');
  }

  /* ---------------- tool chest (tool sets) ---------------- */
  function persistChest() {
    store.set('pe:chestSets', state.chest);
  }

  function activatePreset(item) {
    state.toolStyles[item.tool] = { ...DEFAULT_STYLES[item.tool], ...clone(item.style) };
    if (item.text && item.tool === 'stamp') state.stampText = item.text;
    store.set('pe:toolStyles', state.toolStyles);
    setTool(item.tool);
    state.preset = item;
    highlightChest();
    setHint(`${item.name} — ${toolHint(item.tool)}`);
  }

  function highlightChest() {
    $$('#chest .chest-item').forEach((b) => {
      const [si, ii] = b.dataset.key.split(':').map(Number);
      b.classList.toggle('active', !!state.preset && state.chest[si] && state.chest[si].items[ii] === state.preset);
    });
  }

  function renderChest() {
    const wrap = $('#chest');
    wrap.innerHTML = '';
    state.chest.forEach((set, si) => {
      const det = document.createElement('details');
      det.className = 'chest-set';
      det.open = set.open !== false;
      det.addEventListener('toggle', () => { set.open = det.open; persistChest(); });
      const sum = document.createElement('summary');
      sum.innerHTML = `<span class="grow">${esc(set.name)} <span class="muted small">(${set.items.length})</span></span>` +
        `<button class="mini" data-set-act="export" title="Export this tool set to share it"><i data-icon="save"></i></button>` +
        `<button class="mini" data-set-act="menu" title="Rename or delete this set"><i data-icon="more"></i></button>`;
      sum.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-set-act]');
        if (!act) return;
        e.preventDefault();
        if (act.dataset.setAct === 'export') return exportToolSets([set], set.name);
        const r = await dialog({
          title: `Tool set: ${set.name}`,
          fields: [{ name: 'name', label: 'Name', value: set.name }, { name: 'del', label: 'Delete this tool set', type: 'checkbox', value: false }],
        });
        if (!r) return;
        if (r.del) {
          if (!confirm(`Delete the "${set.name}" tool set and its ${set.items.length} tools?`)) return;
          state.chest.splice(si, 1);
        } else if (r.name.trim()) set.name = r.name.trim();
        persistChest();
        renderChest();
      });
      det.append(sum);
      const list = document.createElement('div');
      list.className = 'chest-items';
      set.items.forEach((c, ii) => {
        const b = document.createElement('button');
        b.className = 'chest-item';
        b.dataset.key = `${si}:${ii}`;
        b.innerHTML = `<i data-icon="${c.tool}"></i><span class="sw" style="background:${esc(c.style.fill || c.style.stroke)}"></span><span class="grow">${esc(c.name)}</span>`;
        b.title = `${TOOL_LABELS[c.tool]}${c.subject ? ` · subject "${c.subject}"` : ''} — right-click to edit or remove`;
        b.addEventListener('click', () => activatePreset(c));
        b.addEventListener('contextmenu', async (e) => {
          e.preventDefault();
          const r = await dialog({
            title: 'Edit tool',
            fields: [
              { name: 'name', label: 'Name', value: c.name },
              { name: 'subject', label: 'Subject given to new markups', value: c.subject || '' },
              { name: 'label', label: 'Label given to new markups', value: c.label || '' },
              { name: 'del', label: 'Remove this tool', type: 'checkbox', value: false },
            ],
          });
          if (!r) return;
          if (r.del) set.items.splice(ii, 1);
          else Object.assign(c, { name: r.name.trim() || c.name, subject: r.subject.trim(), label: r.label.trim() });
          persistChest();
          renderChest();
        });
        list.append(b);
      });
      det.append(list);
      wrap.append(det);
    });
    PE.icons.hydrate(wrap);
    highlightChest();
  }

  async function saveToChest(fromSel) {
    const a = fromSel ? selected() : null;
    const tool = a ? a.type : state.tool;
    if (!DEFAULT_STYLES[tool] || tool === 'calibrate' || tool === 'cutout') return toast('Pick a markup tool first');
    const NEW = '__new';
    const r = await dialog({
      title: 'Save to Tool Chest',
      fields: [
        { name: 'name', label: 'Tool name', value: a ? a.label || a.subject : TOOL_LABELS[tool] },
        { name: 'subject', label: 'Subject for new markups (groups quantities in the summary)', value: a ? a.subject : (state.preset && state.preset.subject) || TOOL_LABELS[tool] },
        { name: 'label', label: 'Label (optional)', value: a ? a.label || '' : '' },
        { name: 'set', label: 'Tool set', type: 'select', value: state.chest.length ? '0' : NEW, options: [...state.chest.map((s, i) => ({ value: String(i), label: s.name })), { value: NEW, label: 'New tool set…' }] },
        { name: 'newSet', label: 'New tool set name (if creating one)', value: '' },
      ],
    });
    if (!r || !r.name.trim()) return;
    const item = { name: r.name.trim(), tool, subject: r.subject.trim(), label: r.label.trim(), style: clone(a ? a.style : state.toolStyles[tool]) };
    if (tool === 'stamp') item.text = a ? a.text : state.stampText;
    let set;
    if (r.set === NEW) {
      set = { name: r.newSet.trim() || 'My Tools', items: [] };
      state.chest.push(set);
    } else set = state.chest[+r.set];
    set.items.push(item);
    set.open = true;
    persistChest();
    renderChest();
    activateTab('chest');
    toast(`Saved "${item.name}" to ${set.name}`);
  }

  function exportToolSets(sets, name) {
    const data = { app: 'ish-pdf-markup', kind: 'toolsets', version: 1, sets: sets.map((s) => ({ name: s.name, items: s.items })) };
    download(JSON.stringify(data, null, 1), `${(name || 'tool-chest').replace(/[^\w.-]+/g, '_')}.ishtools.json`, 'application/json');
  }

  async function importToolSets(file) {
    try {
      const o = JSON.parse(await file.text());
      const sets = Array.isArray(o.sets) ? o.sets : Array.isArray(o) ? [{ name: 'Imported', items: o }] : null;
      if (!sets) throw new Error('Not a tool set file');
      let n = 0;
      for (const s of sets) {
        const items = (s.items || []).filter((it) => it && DEFAULT_STYLES[it.tool] && it.style);
        let target = state.chest.find((x) => x.name === s.name);
        if (!target) state.chest.push((target = { name: s.name || 'Imported', items: [] }));
        for (const it of items) {
          if (target.items.some((x) => x.name === it.name && x.tool === it.tool)) continue;
          target.items.push(it);
          n++;
        }
        target.open = true;
      }
      persistChest();
      renderChest();
      activateTab('chest');
      toast(n ? `Imported ${n} tool${n === 1 ? '' : 's'}` : 'Those tools are already in your Tool Chest');
    } catch (e) {
      toast('Import failed: ' + e.message);
    }
  }

  function restoreDefaultSets() {
    let added = 0;
    for (const d of DEFAULT_SETS) {
      if (state.chest.some((s) => s.name === d.name)) continue;
      state.chest.push(clone(d));
      added++;
    }
    persistChest();
    renderChest();
    toast(added ? `Added ${added} default tool set${added > 1 ? 's' : ''}` : 'All default tool sets are already in the Tool Chest');
  }

  /* ---------------- search ---------------- */
  async function pageText(i) {
    if (!state.textCache[i]) state.textCache[i] = await state.pages[i].pdfPage.getTextContent();
    return state.textCache[i];
  }

  async function runSearch(q) {
    const out = $('#search-results');
    out.innerHTML = '';
    for (const pg of state.pages) if (pg.layers) pg.layers.search.innerHTML = '';
    q = q.trim();
    if (!q || !state.pages.length) return;
    const ql = q.toLowerCase();
    const hits = [];
    $('#search-status').textContent = 'Searching…';
    for (let i = 0; i < state.pages.length && hits.length < 500; i++) {
      const tc = await pageText(i);
      tc.items.forEach((it, k) => {
        const s = it.str || '';
        let from = 0, at;
        while ((at = s.toLowerCase().indexOf(ql, from)) !== -1 && hits.length < 500) {
          hits.push({ page: i, item: it, start: at, len: q.length });
          from = at + q.length;
        }
      });
    }
    $('#search-status').textContent = hits.length ? `${hits.length}${hits.length >= 500 ? '+' : ''} result${hits.length > 1 ? 's' : ''}` : 'No matches (scanned drawings need OCR first)';
    const byPage = {};
    for (const h of hits) {
      const rect = hitRect(h);
      (byPage[h.page] = byPage[h.page] || []).push(rect);
      const s = h.item.str;
      const div = document.createElement('div');
      div.className = 'search-hit';
      div.innerHTML = `<span class="muted small">Page ${h.page + 1}</span><br>${esc(s.slice(Math.max(0, h.start - 30), h.start))}<b>${esc(s.substr(h.start, h.len))}</b>${esc(s.slice(h.start + h.len, h.start + h.len + 30))}`;
      div.addEventListener('click', () => {
        const pg = state.pages[h.page];
        viewer.scrollTo({ left: pg.el.offsetLeft + rect.x * state.scale - viewer.clientWidth / 2, top: pg.el.offsetTop + rect.y * state.scale - viewer.clientHeight / 2, behavior: 'smooth' });
        const g = pg.layers.search;
        g.querySelectorAll('.cur').forEach((n) => n.classList.remove('cur'));
        g.insertAdjacentHTML('beforeend', `<rect class="cur" x="${rect.x - 2}" y="${rect.y - 2}" width="${rect.w + 4}" height="${rect.h + 4}" fill="none" stroke="#ff6d00" stroke-width="${2 / state.scale}"/>`);
      });
      out.append(div);
    }
    for (const [i, rects] of Object.entries(byPage)) {
      state.pages[i].layers.search.innerHTML = rects.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="#ffeb3b" fill-opacity="0.45"/>`).join('');
    }
  }

  function hitRect(h) {
    const vp = state.pages[h.page].vp;
    const tx = pdfjsLib.Util.transform(vp.transform, h.item.transform);
    const fh = Math.hypot(tx[2], tx[3]) || 10;
    const s = h.item.str;
    const w = h.item.width * vp.scale;
    // apportion the item's width using proportional font metrics
    const full = G.textWidth(s, 10) || 1;
    const x0 = (G.textWidth(s.slice(0, h.start), 10) / full) * w;
    const x1 = (G.textWidth(s.slice(0, h.start + h.len), 10) / full) * w;
    return { x: tx[4] + x0, y: tx[5] - fh, w: Math.max(2, x1 - x0), h: fh * 1.2 };
  }

  $('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch($('#search-input').value);
  });

  /* ---------------- file actions ---------------- */
  /* ---------------- files: open, save in place, save as, recent, share ---------------- */
  const canPick = 'showOpenFilePicker' in window;
  const PDF_TYPES = [{ description: 'PDF document', accept: { 'application/pdf': ['.pdf'] } }];

  /** Recently opened files (file handles kept in IndexedDB so they can be reopened with one click). */
  const recentDB = {
    db: null,
    async open() {
      if (this.db) return this.db;
      if (!('indexedDB' in window) || !canPick) return null;
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('ish-pdf-markup', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('recent', { keyPath: 'name' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      }).catch(() => null);
      return this.db;
    },
    async run(mode, fn) {
      const db = await this.open();
      if (!db) return null;
      return new Promise((res) => {
        let req;
        try {
          const t = db.transaction('recent', mode);
          req = fn(t.objectStore('recent'));
          t.oncomplete = () => res(req ? req.result : null);
          t.onerror = () => res(null);
        } catch (e) {
          res(null);
        }
      });
    },
    async list() {
      return ((await this.run('readonly', (st) => st.getAll())) || []).sort((a, b) => b.time - a.time);
    },
    async add(handle) {
      if (!handle) return;
      await this.run('readwrite', (st) => st.put({ name: handle.name, handle, time: Date.now() }));
      for (const x of (await this.list()).slice(12)) await this.remove(x.name);
      renderRecent();
    },
    async remove(name) {
      await this.run('readwrite', (st) => st.delete(name));
    },
  };

  async function renderRecent() {
    const items = await recentDB.list();
    const html = items
      .map((r, k) => `<button class="recent-item" data-recent="${k}" title="Open ${esc(r.name)}"><i data-icon="file"></i><span class="grow">${esc(r.name)}</span><span class="muted small">${esc(new Date(r.time).toLocaleDateString())}</span></button>`)
      .join('');
    $('#recent').hidden = !items.length;
    $('#recent-list').innerHTML = html;
    $('#menu-recent').innerHTML = items.length ? '<div class="menu-label">Open recent</div>' + items.slice(0, 8).map((r, k) => `<button data-recent="${k}">${esc(r.name)}</button>`).join('') + '<hr />' : '';
    PE.icons.hydrate($('#recent-list'));
    renderRecent.items = items;
  }

  async function openRecent(k) {
    const r = (renderRecent.items || [])[k];
    if (!r) return;
    try {
      let perm = await r.handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') perm = await r.handle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && (await r.handle.requestPermission({ mode: 'read' })) !== 'granted') return toast('Permission to open the file was not given');
      await openFile(await r.handle.getFile(), r.handle);
    } catch (e) {
      console.warn(e);
      toast(`Couldn't open ${r.name} — it may have been moved or deleted`);
      await recentDB.remove(r.name);
      renderRecent();
    }
  }

  function updateTitle() {
    const name = state.fileName || 'No document';
    document.title = state.doc ? `${state.dirty ? '● ' : ''}${name} — Ish PDF Markup` : 'Ish PDF Markup';
    const st = $('#st-file');
    st.textContent = state.doc ? name : 'No document';
    st.classList.toggle('unsaved', !!(state.doc && state.dirty));
    st.title = state.doc ? (state.dirty ? 'Unsaved changes (Ctrl+S to save)' : state.fileHandle ? 'Saved' : '') : '';
  }

  async function openFile(file, handle) {
    if (!file) return;
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) {
      toast('Please choose a PDF file');
      return;
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    if (state.doc && state.dirty && state.annots.length && !confirm(`You have unsaved changes in ${state.fileName}. Open another file anyway?\n\n(Your markups stay in this browser and come back when you reopen it.)`)) return;
    state.zoomMode = 'fit-width';
    const ok = await openBytes(buf, file.name);
    if (ok) {
      state.fileHandle = handle || null;
      state.savedInPlace = false;
      if (handle) recentDB.add(handle);
      updateTitle();
    }
  }

  async function pickAndOpen() {
    if (!canPick) return $('#file-input').click();
    try {
      const [h] = await window.showOpenFilePicker({ types: PDF_TYPES, multiple: false, id: 'ish-pdf' });
      await openFile(await h.getFile(), h);
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      console.warn(e);
      $('#file-input').click(); // picker blocked (e.g. embedded page): fall back to the classic dialog
    }
  }

  async function buildPdf(flat) {
    if (!state.doc) {
      toast('Open a PDF first');
      return null;
    }
    if (state.draft) await finishDraft();
    toast('Saving…', 10000);
    try {
      const fn = flat ? PE.pdfio.flatten : PE.pdfio.annotate;
      return await fn(state.bytes, state.annots, state.pages.map((p) => p.vp), scaleFor);
    } catch (e) {
      console.error(e);
      toast('Save failed: ' + (e.message || e), 6000);
      return null;
    }
  }

  function suggestedName(flat) {
    return `${baseName().replace(/-(markup|flattened)$/i, '')}${state.annots.length ? (flat ? '-flattened' : '-markup') : ''}.pdf`;
  }

  function markSaved(name) {
    state.dirty = false;
    updateTitle();
    toast(`Saved ${name}`);
  }

  /** Ctrl+S: write back to the file that was opened (like Bluebeam); otherwise Save As. */
  async function save() {
    if (!state.doc) return toast('Open a PDF first');
    const h = state.fileHandle;
    if (!h || !h.createWritable) return saveAs();
    if (!state.savedInPlace) {
      const ok = await dialog({
        title: 'Save',
        html: `<p>Save your markups into <b>${esc(h.name)}</b>? They stay editable here and in Bluebeam.</p><p class="muted small">To keep the original file unchanged, cancel and use Save As (Ctrl+Shift+S).</p>`,
        ok: 'Save',
      });
      if (!ok) return;
    }
    const out = await buildPdf(false);
    if (!out) return;
    try {
      if ((await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted') return saveAs(out);
      const w = await h.createWritable();
      await w.write(new Blob([out], { type: 'application/pdf' }));
      await w.close();
      state.savedInPlace = true;
      recentDB.add(h);
      markSaved(h.name);
    } catch (e) {
      console.warn(e);
      toast("Couldn't write to that file — choose where to save");
      return saveAs(out);
    }
  }

  async function saveAs(out, flat) {
    if (!state.doc) return toast('Open a PDF first');
    out = out || (await buildPdf(flat));
    if (!out) return;
    const name = suggestedName(flat);
    const blob = new Blob([out], { type: 'application/pdf' });
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name, types: PDF_TYPES, id: 'ish-pdf' });
        const w = await h.createWritable();
        await w.write(blob);
        await w.close();
        if (flat) return toast(`Saved flattened copy ${h.name}`);
        state.fileHandle = h;
        state.savedInPlace = true;
        state.fileName = h.name;
        recentDB.add(h);
        return markSaved(h.name);
      } catch (e) {
        if (e && e.name === 'AbortError') return toast('Save cancelled');
        console.warn(e);
      }
    }
    download(blob, name);
    if (flat) return toast(`Saved flattened copy ${name}`);
    markSaved(name);
  }

  function savePdf(flat) {
    return flat ? saveAs(null, true) : save();
  }

  /** Share the marked-up PDF through the system share sheet (email, Teams, AirDrop…). */
  async function sharePdf() {
    const out = await buildPdf(false);
    if (!out) return;
    const name = suggestedName(false);
    const file = new File([out], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return toast('Shared');
      } catch (e) {
        if (e && e.name === 'AbortError') return toast('Share cancelled');
      }
    }
    download(file, name);
    toast('This browser has no share menu — the PDF was downloaded so you can email or upload it', 5000);
  }

  async function copyAppLink() {
    const url = location.href.split('#')[0];
    if (!/^https?:/.test(url)) return toast('Put the app on a website first, then you can share its link');
    try {
      await navigator.clipboard.writeText(url);
      toast('App link copied — anyone with it can use the app in their browser');
    } catch (e) {
      dialog({ title: 'Link to this app', fields: [{ name: 'u', label: 'Copy this link', value: url }], cancel: false });
    }
  }

  // Installed app: open PDFs passed by the operating system ("Open with…")
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async (params) => {
      const h = params.files && params.files[0];
      if (h) openFile(await h.getFile(), h);
    });
  }

  function exportJSON() {
    if (!state.annots.length) return toast('No markups to export');
    download(JSON.stringify({ app: 'ish-pdf-markup', version: 1, file: state.fileName, annots: state.annots, scales: state.scales }, null, 1), `${baseName()}-markups.json`, 'application/json');
  }

  async function importJSON(file) {
    try {
      const o = JSON.parse(await file.text());
      if (!Array.isArray(o.annots)) throw new Error('No markups in file');
      const n = state.pages.length;
      const incoming = o.annots.filter((a) => a && Array.isArray(a.points) && a.page < n && G.TYPE_NAMES[a.type]).map((a) => ({ ...a, id: uid() }));
      pushUndo();
      state.annots.push(...incoming);
      if (o.scales && o.scales.all) state.scales = o.scales;
      changed();
      toast(`Imported ${incoming.length} markups`);
    } catch (e) {
      toast('Import failed: ' + e.message);
    }
  }

  async function pageOp(kind) {
    if (!state.doc) return toast('Open a PDF first');
    const i = state.current;
    const pg = state.pages[i];
    let bytes;
    try {
      if (kind === 'rotate-cw' || kind === 'rotate-ccw') {
        const delta = kind === 'rotate-cw' ? 90 : -90;
        bytes = await PE.pdfio.rotatePage(state.bytes, i, delta);
        const W = pg.vp.width, H = pg.vp.height;
        const rot = ([x, y]) => (delta > 0 ? [H - y, x] : [y, W - x]);
        for (const a of state.annots) {
          if (a.page !== i) continue;
          if (TEXT_TYPES.has(a.type)) {
            // keep text boxes upright: move the box centre, keep its size
            const k0 = a.type === 'callout' ? 1 : 0;
            const r = G.rectFrom(a.points[k0], a.points[k0 + 1]);
            const c = rot([r.x + r.w / 2, r.y + r.h / 2]);
            const box = [[c[0] - r.w / 2, c[1] - r.h / 2], [c[0] + r.w / 2, c[1] + r.h / 2]];
            a.points = a.type === 'callout' ? [rot(a.points[0]), ...box] : box;
          } else mapGeom(a, rot);
        }
      } else if (kind === 'delete-page') {
        if (state.pages.length < 2) return toast("Can't delete the only page");
        const n = state.annots.filter((a) => a.page === i).length;
        if (!confirm(`Delete page ${i + 1}${n ? ` and its ${n} markup${n > 1 ? 's' : ''}` : ''}? This can't be undone.`)) return;
        bytes = await PE.pdfio.deletePage(state.bytes, i);
        state.annots = state.annots.filter((a) => a.page !== i);
        state.annots.forEach((a) => a.page > i && a.page--);
        shiftScales(i, -1);
      } else if (kind === 'insert-blank') {
        const v = pg.pdfPage.view;
        bytes = await PE.pdfio.insertBlank(state.bytes, i, [v[2] - v[0], v[3] - v[1]]);
        state.annots.forEach((a) => a.page > i && a.page++);
        shiftScales(i + 1, +1);
      }
    } catch (e) {
      console.error(e);
      return toast('Page operation failed: ' + (e.message || e));
    }
    state.undo = [];
    state.redo = [];
    state.sel = null;
    state.dirty = true;
    await openBytes(bytes, state.fileName, { keepAnnots: true, keepPage: kind === 'insert-blank' ? i + 1 : i });
  }

  function shiftScales(from, delta) {
    const np = {};
    for (const [k, v] of Object.entries(state.scales.pages)) {
      const n = +k;
      if (delta < 0 && n === from) continue;
      np[n >= from ? n + delta : n] = v;
    }
    state.scales.pages = np;
  }

  async function appendPdf(file) {
    if (!state.doc) return openFile(file);
    try {
      const other = new Uint8Array(await file.arrayBuffer());
      const bytes = await PE.pdfio.appendPdf(state.bytes, other);
      const first = state.pages.length;
      state.undo = [];
      state.redo = [];
      state.dirty = true;
      await openBytes(bytes, state.fileName, { keepAnnots: true, keepPage: first });
      toast(`Appended ${file.name}`);
    } catch (e) {
      console.error(e);
      toast('Could not append: ' + (e.message || e));
    }
  }

  async function newBlank() {
    const bytes = await PE.pdfio.newDocument();
    state.zoomMode = 'fit-width';
    await openBytes(new Uint8Array(bytes), 'Untitled.pdf');
  }

  /** A small floor plan drawn at 1/4" = 1'-0" for trying the measurement tools. */
  async function sampleDrawing() {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    const page = doc.addPage([1224, 792]);
    const f = await doc.embedFont(StandardFonts.Helvetica);
    const fb = await doc.embedFont(StandardFonts.HelveticaBold);
    const k = 18; // 1/4" = 1'-0"  →  1 ft = 18 pt
    const ox = 120, oy = 150; // origin (bottom-left of building)
    const X = (ft) => ox + ft * k, Y = (ft) => oy + ft * k;
    const black = rgb(0.1, 0.1, 0.1), grey = rgb(0.55, 0.55, 0.55);
    // border + title block
    page.drawRectangle({ x: 24, y: 24, width: 1176, height: 744, borderColor: black, borderWidth: 2 });
    page.drawRectangle({ x: 1000, y: 24, width: 200, height: 744, borderColor: black, borderWidth: 1.2 });
    page.drawText('ISH CONSTRUCTION', { x: 1012, y: 730, size: 16, font: fb, color: black });
    page.drawText('SAMPLE PROJECT', { x: 1012, y: 700, size: 12, font: f, color: black });
    page.drawText('123 Example Ave.', { x: 1012, y: 684, size: 10, font: f, color: grey });
    page.drawLine({ start: { x: 1000, y: 140 }, end: { x: 1200, y: 140 }, thickness: 1, color: black });
    page.drawText('FIRST FLOOR PLAN', { x: 1012, y: 110, size: 14, font: fb, color: black });
    page.drawText('SCALE: 1/4" = 1\'-0"', { x: 1012, y: 90, size: 10, font: f, color: black });
    page.drawText('SHEET', { x: 1012, y: 60, size: 8, font: f, color: grey });
    page.drawText('A-101', { x: 1075, y: 40, size: 28, font: fb, color: black });
    // grid lines
    const gridX = [0, 15, 30, 45], gridY = [0, 16, 32];
    gridX.forEach((g, n) => {
      page.drawLine({ start: { x: X(g), y: Y(-3) }, end: { x: X(g), y: Y(35) }, thickness: 0.5, color: grey, dashArray: [10, 4, 2, 4] });
      page.drawCircle({ x: X(g), y: Y(37), size: 11, borderColor: black, borderWidth: 1 });
      page.drawText(String(n + 1), { x: X(g) - 3.5, y: Y(37) - 4.5, size: 12, font: f, color: black });
    });
    gridY.forEach((g, n) => {
      page.drawLine({ start: { x: X(-3), y: Y(g) }, end: { x: X(48), y: Y(g) }, thickness: 0.5, color: grey, dashArray: [10, 4, 2, 4] });
      page.drawCircle({ x: X(-5), y: Y(g), size: 11, borderColor: black, borderWidth: 1 });
      page.drawText('ABC'[n], { x: X(-5) - 4, y: Y(g) - 4.5, size: 12, font: f, color: black });
    });
    // walls (8" exterior, 5" interior)
    const wall = (x1, y1, x2, y2, t) => {
      const w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
      page.drawRectangle({ x: X(Math.min(x1, x2)) - (t * k) / 24, y: Y(Math.min(y1, y2)) - (t * k) / 24, width: w * k + (t * k) / 12, height: h * k + (t * k) / 12, color: black });
    };
    wall(0, 0, 45, 0, 8); wall(0, 32, 45, 32, 8); wall(0, 0, 0, 32, 8); wall(45, 0, 45, 32, 8);
    wall(15, 0, 15, 12, 5); wall(15, 16, 15, 32, 5); wall(30, 16, 30, 32, 5); wall(30, 0, 30, 10, 5);
    wall(0, 16, 12, 16, 5); wall(30, 16, 45, 16, 5);
    // door openings (white gaps) + swings
    const door = (cx, cy, horiz) => {
      page.drawRectangle({ x: X(cx) - (horiz ? 1.5 * k : 6), y: Y(cy) - (horiz ? 6 : 1.5 * k), width: horiz ? 3 * k : 12, height: horiz ? 12 : 3 * k, color: rgb(1, 1, 1) });
    };
    door(22, 0, true); door(7, 16, true); door(37, 16, true); door(15, 14, false); door(30, 13, false);
    // room tags
    const tag = (x, y, name, num, sf) => {
      page.drawText(name, { x: X(x) - fb.widthOfTextAtSize(name, 11) / 2, y: Y(y), size: 11, font: fb, color: black });
      page.drawText(num, { x: X(x) - f.widthOfTextAtSize(num, 9) / 2, y: Y(y) - 13, size: 9, font: f, color: black });
      page.drawText(sf, { x: X(x) - f.widthOfTextAtSize(sf, 8) / 2, y: Y(y) - 24, size: 8, font: f, color: grey });
    };
    tag(7.5, 24, 'OFFICE', '101', '180 SF'); tag(7.5, 8, 'CONFERENCE', '102', '240 SF');
    tag(22.5, 22, 'OPEN OFFICE', '103', '480 SF'); tag(37.5, 24, 'BREAK ROOM', '104', '240 SF');
    tag(37.5, 7, 'STORAGE', '105', '160 SF'); tag(22.5, 6, 'LOBBY', '100', '150 SF');
    // overall dimension
    page.drawLine({ start: { x: X(0), y: Y(-6) }, end: { x: X(45), y: Y(-6) }, thickness: 0.6, color: black });
    [0, 45].forEach((g) => page.drawLine({ start: { x: X(g) - 4, y: Y(-6) - 4 }, end: { x: X(g) + 4, y: Y(-6) + 4 }, thickness: 1, color: black }));
    page.drawText("45'-0\"", { x: X(22.5) - 14, y: Y(-6) + 4, size: 9, font: f, color: black });
    page.drawLine({ start: { x: X(48), y: Y(0) }, end: { x: X(48), y: Y(32) }, thickness: 0.6, color: black });
    page.drawText("32'-0\"", { x: X(48) + 5, y: Y(16), size: 9, font: f, color: black });
    // light fixtures to count
    for (const [x, y] of [[19, 20], [26, 20], [19, 28], [26, 28], [5, 6], [10, 6], [5, 10], [10, 10], [36, 22], [40, 27]]) {
      page.drawRectangle({ x: X(x) - 9, y: Y(y) - 4.5, width: 18, height: 9, borderColor: grey, borderWidth: 0.8 });
      page.drawLine({ start: { x: X(x) - 9, y: Y(y) - 4.5 }, end: { x: X(x) + 9, y: Y(y) + 4.5 }, thickness: 0.5, color: grey });
    }
    page.drawText('NORTH', { x: 820, y: 640, size: 8, font: f, color: black });
    page.drawLine({ start: { x: 832, y: 655 }, end: { x: 832, y: 700 }, thickness: 1.5, color: black });
    page.drawLine({ start: { x: 832, y: 700 }, end: { x: 825, y: 688 }, thickness: 1.5, color: black });
    page.drawLine({ start: { x: 832, y: 700 }, end: { x: 839, y: 688 }, thickness: 1.5, color: black });
    const bytes = await doc.save();
    state.zoomMode = 'fit-width';
    const ok = await openBytes(new Uint8Array(bytes), 'Sample-A-101.pdf');
    if (ok && !state.annots.length) {
      state.scales = { all: { ...G.SCALE_PRESETS.find((p) => p.name.startsWith('1/4"')) }, pages: {} };
      changed();
      toast('Sample sheet at 1/4" = 1\'-0" — try Length (M), Area (Shift+R) and Count (O)', 5000);
    }
  }

  /* ---------------- actions & UI wiring ---------------- */
  function activateTab(name) {
    const btn = $(`.tab[data-tab="${name}"]`);
    const panel = btn.closest('.panel');
    $$('.tab', panel).forEach((t) => t.classList.toggle('active', t === btn));
    $$('.tab-body', panel).forEach((b) => (b.hidden = b.dataset.body !== name));
    if (name === 'search') setTimeout(() => $('#search-input').focus(), 0);
  }
  $$('.tab').forEach((t) => t.addEventListener('click', () => activateTab(t.dataset.tab)));

  function showShortcuts() {
    const rows = [
      ['V', 'Select'], ['H / hold Space', 'Pan'], ['P', 'Pen'], ['I', 'Highlighter'], ['L', 'Line'], ['A', 'Arrow'],
      ['R', 'Rectangle'], ['E', 'Ellipse'], ['C / Shift+C', 'Cloud / Cloud+'], ['N', 'Polyline'], ['G', 'Polygon'],
      ['T', 'Text box'], ['Q', 'Callout'], ['S', 'Stamp'], ['K', 'Calibrate'], ['M / Shift+M', 'Length / Polylength'],
      ['Shift+A', 'Perimeter'], ['Shift+R / Shift+E', 'Area (polygon / rectangle)'], ['Shift+V', 'Volume'], ['D', 'Diameter'], ['U', 'Angle'], ['O', 'Count'], ['Enter / double-click', 'Finish polyline, area, count'],
      ['Esc', 'Cancel / deselect'], ['Delete', 'Delete selected'], ['Arrows (+Shift)', 'Nudge selected'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'], ['Ctrl+C / Ctrl+V / Ctrl+D', 'Copy / Paste / Duplicate'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save As'],
      ['Ctrl+O', 'Open'], ['Ctrl + wheel, Ctrl +/-', 'Zoom'], ['Ctrl+0', 'Fit width'], ['PgUp / PgDn', 'Previous / next page'],
    ];
    dialog({ title: 'Keyboard shortcuts', cancel: false, html: `<table class="kbd-table">${rows.map(([k, v]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(v)}</td></tr>`).join('')}</table>` });
  }

  const ACTIONS = {
    open: pickAndOpen,
    'save-as': () => saveAs(),
    share: sharePdf,
    'copy-link': copyAppLink,
    new: () => newBlank(),
    sample: () => sampleDrawing(),
    save: () => save(),
    'save-flat': () => savePdf(true),
    undo, redo,
    'zoom-in': () => zoomBy(1.25),
    'zoom-out': () => zoomBy(0.8),
    'export-csv': exportCSV,
    'export-excel': exportExcel,
    'import-tools': () => $('#tools-input').click(),
    'export-tools': () => (state.chest.length ? exportToolSets(state.chest, 'tool-chest') : toast('The Tool Chest is empty')),
    'restore-tools': restoreDefaultSets,
    'export-json': exportJSON,
    'import-json': () => (state.doc ? $('#json-input').click() : toast('Open a PDF first')),
    'append-pdf': () => $('#append-input').click(),
    'insert-blank': () => pageOp('insert-blank'),
    'rotate-cw': () => pageOp('rotate-cw'),
    'rotate-ccw': () => pageOp('rotate-ccw'),
    'delete-page': () => pageOp('delete-page'),
    delete: deleteSelected,
    'add-cutout': startCutout,
    'clear-cutouts': () => {
      const a = selected();
      if (!a || !a.holes) return;
      pushUndo();
      delete a.holes;
      changed([a.page]);
    },
    duplicate: () => duplicateSelected(),
    'to-chest': () => saveToChest(true),
    'save-chest': () => saveToChest(false),
    shortcuts: showShortcuts,
    'toggle-markups': () => $('#markups').classList.toggle('collapsed'),
    theme: () => {
      const root = document.documentElement;
      const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.theme = dark ? 'light' : 'dark';
      store.set('pe:theme', root.dataset.theme);
    },
    author: async () => {
      const r = await dialog({ title: 'Author name', fields: [{ name: 'n', label: 'Shown on new markups and stamps', value: state.author }] });
      if (r && r.n.trim()) {
        state.author = r.n.trim();
        store.set('pe:author', state.author);
      }
    },
    'clear-markups': () => {
      if (!state.annots.length) return;
      if (!confirm(`Delete all ${state.annots.length} markups?`)) return;
      pushUndo();
      state.annots = [];
      state.sel = null;
      changed();
    },
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    const menuBtn = e.target.closest('[data-menu]');
    if (menuBtn) {
      const m = $('#menu-' + menuBtn.dataset.menu);
      m.hidden = !m.hidden;
      return;
    }
    $$('.menu').forEach((m) => (m.hidden = true));
    const rc = e.target.closest('[data-recent]');
    if (rc) return openRecent(+rc.dataset.recent);
    if (b && ACTIONS[b.dataset.action]) ACTIONS[b.dataset.action]();
    const tb = e.target.closest('[data-tool], [data-tool-btn]');
    if (tb) setTool(tb.dataset.tool || tb.dataset.toolBtn);
  });

  $('#file-input').addEventListener('change', (e) => {
    openFile(e.target.files[0]);
    e.target.value = '';
  });
  $('#append-input').addEventListener('change', (e) => {
    if (e.target.files[0]) appendPdf(e.target.files[0]);
    e.target.value = '';
  });
  $('#tools-input').addEventListener('change', (e) => {
    if (e.target.files[0]) importToolSets(e.target.files[0]);
    e.target.value = '';
  });
  $('#json-input').addEventListener('change', (e) => {
    if (e.target.files[0]) importJSON(e.target.files[0]);
    e.target.value = '';
  });
  $('#zoom-select').addEventListener('change', (e) => {
    if (e.target.value !== 'custom') setZoom(e.target.value.startsWith('fit') ? e.target.value : +e.target.value);
  });
  $('#page-input').addEventListener('change', (e) => goToPage(Math.max(0, Math.min(state.pages.length - 1, (+e.target.value || 1) - 1))));

  // drag & drop
  const hint = $('#drop-hint');
  viewer.addEventListener('dragover', (e) => {
    e.preventDefault();
    hint.classList.add('dragging');
  });
  viewer.addEventListener('dragleave', () => hint.classList.remove('dragging'));
  viewer.addEventListener('drop', async (e) => {
    e.preventDefault();
    hint.classList.remove('dragging');
    const files = [...e.dataTransfer.files];
    const k = files.findIndex((x) => /\.pdf$/i.test(x.name) || x.type === 'application/pdf');
    if (k < 0) return;
    const items = [...e.dataTransfer.items].filter((i) => i.kind === 'file');
    const hp = items[k] && items[k].getAsFileSystemHandle ? items[k].getAsFileSystemHandle().catch(() => null) : null;
    const handle = hp ? await hp : null;
    openFile(files[k], handle && handle.kind === 'file' ? handle : null);
  });

  window.addEventListener('resize', () => {
    if (state.zoomMode) setZoom(state.zoomMode, null, true);
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty && state.annots.length) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  /* ---------------- keyboard ---------------- */
  const KEY_TOOLS = {
    v: 'select', h: 'pan', p: 'pen', i: 'highlight', l: 'line', a: 'arrow', r: 'rect', e: 'ellipse', c: 'cloud',
    n: 'polyline', g: 'polygon', t: 'text', q: 'callout', s: 'stamp', k: 'calibrate', m: 'length', o: 'count',
    'shift+c': 'polycloud', 'shift+m': 'polylength', 'shift+a': 'perimeter', 'shift+r': 'area',
    'shift+e': 'arearect', 'shift+v': 'volume', d: 'diameter', u: 'angle',
  };

  document.addEventListener('keydown', (e) => {
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || $('#dlg').open;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === 'o') { e.preventDefault(); return pickAndOpen(); }
    if (mod && key === 's') { e.preventDefault(); return e.shiftKey ? saveAs() : save(); }
    if (inField) return;
    if (mod) {
      if (key === 'z' && !e.shiftKey) { e.preventDefault(); return undo(); }
      if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); return redo(); }
      if (key === 'd') { e.preventDefault(); return duplicateSelected(); }
      if (key === 'c' && selected()) { state.clipboard = clone(selected()); return toast('Markup copied'); }
      if (key === 'v' && state.clipboard) {
        e.preventDefault();
        const b = clone(state.clipboard);
        const off = b.page === state.current ? 16 : 0;
        b.id = uid();
        b.page = state.current;
        mapGeom(b, (p) => [p[0] + off, p[1] + off]);
        b.created = new Date().toISOString();
        commit(b);
        if (state.tool !== 'select') setTool('select');
        return select(b.id);
      }
      if (key === '=' || key === '+') { e.preventDefault(); return zoomBy(1.25); }
      if (key === '-') { e.preventDefault(); return zoomBy(0.8); }
      if (key === '0') { e.preventDefault(); return setZoom('fit-width'); }
      return;
    }
    if (e.key === ' ' && !e.repeat) {
      e.preventDefault();
      state.spaceDown = true;
      viewer.classList.add('tool-pan');
      return;
    }
    if (e.key === 'Escape') {
      if (state.draft) return cancelDraft();
      if (state.sel) return select(null);
      return setTool('select');
    }
    if (e.key === 'Enter' && state.draft) { e.preventDefault(); return finishDraft(); }
    if (e.key === 'Backspace' && state.draft && MULTI_TOOLS.has(state.draft.type)) {
      e.preventDefault();
      const d = state.draft;
      const keep = d.type === 'count' ? 1 : 2;
      if (d.points.length > keep) {
        d.points.splice(d.points.length - (d.type === 'count' ? 1 : 2), 1);
        renderDraft();
      } else cancelDraft();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.sel) { e.preventDefault(); return deleteSelected(); }
    if (e.key.startsWith('Arrow') && state.sel) {
      e.preventDefault();
      const s = e.shiftKey ? 10 : 1;
      const v = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
      return nudge(v[0], v[1]);
    }
    if (e.key === 'PageDown') { e.preventDefault(); return goToPage(Math.min(state.pages.length - 1, state.current + 1)); }
    if (e.key === 'PageUp') { e.preventDefault(); return goToPage(Math.max(0, state.current - 1)); }
    const combo = (e.shiftKey ? 'shift+' : '') + key;
    if (KEY_TOOLS[combo] && !e.altKey) {
      e.preventDefault();
      setTool(KEY_TOOLS[combo]);
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ') {
      state.spaceDown = false;
      viewer.classList.toggle('tool-pan', state.tool === 'pan');
    }
  });

  /* ---------------- init ---------------- */
  const theme = store.get('pe:theme', null);
  if (theme) document.documentElement.dataset.theme = theme;
  PE.icons.hydrate();
  renderChest();
  renderRecent();
  refreshAll();
  updateTitle();
  setTool('select');

  // Installable app + offline support (only when served from a website, not file:// or the desktop shell)
  let installPrompt = null;
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline support unavailable', e));
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    $('#install-btn').hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    $('#install-btn').hidden = true;
    toast('Installed — find Ish PDF Markup in your apps');
  });
  ACTIONS.install = async () => {
    if (!installPrompt) return toast('Use your browser menu → "Install app" (Chrome or Edge)');
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    $('#install-btn').hidden = true;
  };

  // expose for debugging / automation
  PE.app = { state, openBytes, openFile, save, saveAs, savePdf, sampleDrawing, setTool, setZoom, exportCSV, exportExcel, activatePreset, select };
})();
