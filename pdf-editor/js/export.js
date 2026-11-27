/* Writes markups into a PDF with pdf-lib, and does page-level edits
 * (rotate / delete / append). */
(function () {
  'use strict';
  const PE = (window.PE = window.PE || {});
  const { PDFDocument, StandardFonts, rgb, degrees, BlendMode, LineCapStyle, pushGraphicsState, popGraphicsState } = PDFLib;

  function hexToRgb(hex) {
    const h = String(hex || '#000000').replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }

  // Standard fonts only support WinAnsi; swap anything else for a safe char.
  function sanitize(str, font) {
    let out = '';
    for (const ch of String(str)) {
      try {
        font.encodeText(ch);
        out += ch;
      } catch (e) {
        out += ch === '’' || ch === '‘' ? "'" : '?';
      }
    }
    return out;
  }

  /** Isolate existing page content in q/Q so its graphics state can't leak into ours. */
  function isolate(doc, page) {
    page.node.normalize();
    const ctx = doc.context;
    const start = ctx.register(ctx.contentStream([pushGraphicsState()]));
    const end = ctx.register(ctx.contentStream([popGraphicsState()]));
    page.node.wrapContentStreams(start, end);
  }

  /**
   * @param {Uint8Array} bytes  source PDF
   * @param {Array} annots      markups
   * @param {Array} viewports   pdf.js viewports at scale 1 (one per page)
   * @param {Function} scaleFor (pageIndex) => scale object
   */
  async function flatten(bytes, annots, viewports, scaleFor) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const pages = doc.getPages();
    const touched = new Set();

    for (const a of annots) {
      const page = pages[a.page];
      const vp = viewports[a.page];
      if (!page || !vp) continue;
      if (!touched.has(a.page)) {
        isolate(doc, page);
        touched.add(a.page);
      }
      const toPdf = (x, y) => vp.convertToPdfPoint(x, y);
      const tf = (x, y) => {
        const q = toPdf(x, y);
        return [q[0], -q[1]]; // drawSvgPath flips y
      };
      const rot = ((vp.rotation % 360) + 360) % 360;
      const ops = PE.geo.shapeOps(a, { scale: scaleFor(a.page) });

      for (const p of ops.paths) {
        if (!p.cmds.length) continue;
        const opt = { x: 0, y: 0 };
        if (p.stroke && p.width > 0) {
          opt.borderColor = hexToRgb(p.stroke);
          opt.borderWidth = p.width;
          opt.borderOpacity = p.opacity;
          opt.borderLineCap = p.cap === 'butt' ? LineCapStyle.Butt : LineCapStyle.Round;
          if (p.dash) opt.borderDashArray = p.dash;
        }
        if (p.fill) {
          opt.color = hexToRgb(p.fill);
          opt.opacity = p.fillOpacity;
        }
        if (!opt.borderColor && !opt.color) continue;
        if (p.blend === 'multiply') opt.blendMode = BlendMode.Multiply;
        page.drawSvgPath(PE.geo.cmdsToD(p.cmds, tf), opt);
      }

      for (const t of ops.texts) {
        const f = t.bold ? bold : font;
        const txt = sanitize(t.text, f);
        if (!txt.trim()) continue;
        const w = f.widthOfTextAtSize(txt, t.size);
        const x = t.align === 'center' ? t.x - w / 2 : t.x;
        const q = toPdf(x, t.y);
        page.drawText(txt, {
          x: q[0], y: q[1], size: t.size, font: f,
          color: hexToRgb(t.color), opacity: t.opacity == null ? 1 : t.opacity,
          rotate: degrees(rot),
        });
      }
    }
    doc.setModificationDate(new Date());
    doc.setProducer('Ish PDF Markup');
    return doc.save();
  }

  async function rotatePage(bytes, index, delta) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const page = doc.getPage(index);
    const cur = page.getRotation().angle || 0;
    page.setRotation(degrees((((cur + delta) % 360) + 360) % 360));
    return doc.save();
  }

  async function deletePage(bytes, index) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    doc.removePage(index);
    return doc.save();
  }

  async function appendPdf(bytes, otherBytes) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const other = await PDFDocument.load(otherBytes, { ignoreEncryption: true });
    const copied = await doc.copyPages(other, other.getPageIndices());
    copied.forEach((p) => doc.addPage(p));
    return doc.save();
  }

  async function insertBlank(bytes, afterIndex, size) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    doc.insertPage(afterIndex + 1, size);
    return doc.save();
  }

  async function newDocument() {
    const doc = await PDFDocument.create();
    doc.addPage([1224, 792]); // 17x11 tabloid landscape
    return doc.save();
  }

  /* ------------------------------------------------------------------
   * Editable markups: write each markup as a standard PDF annotation
   * (Square, Circle, Line, PolyLine, Polygon, Ink, FreeText, Stamp) with
   * author, subject, comment and date, plus measurement dictionaries
   * (/Measure + /IT LineDimension, PolygonDimension…). Bluebeam Revu and
   * Acrobat list these in their markups panels and can edit them. Each
   * annotation carries an appearance stream drawn from the same shape ops
   * as the screen, so it looks identical in every viewer.
   * ------------------------------------------------------------------ */
  const { PDFName, PDFString, PDFHexString } = PDFLib;
  const num = (n) => {
    const r = Math.round(n * 1000) / 1000;
    return Object.is(r, -0) ? '0' : String(r);
  };
  const rgbArr = (hex) => {
    const c = hexToRgb(hex);
    return [c.red, c.green, c.blue];
  };
  const txt = (s) => PDFHexString.fromText(String(s == null ? '' : s));

  const ANNOT_TYPE = {
    pen: 'Ink', highlight: 'Ink', line: 'Line', arrow: 'Line', length: 'Line', rect: 'Square', ellipse: 'Circle',
    cloud: 'Polygon', polycloud: 'Polygon', polygon: 'Polygon', area: 'Polygon', polyline: 'PolyLine',
    polylength: 'PolyLine', perimeter: 'PolyLine', text: 'FreeText', callout: 'FreeText', stamp: 'Stamp', count: 'Circle',
  };

  function measureDict(ctx, scale) {
    const fmt = (u, c) => ctx.obj({ Type: 'NumberFormat', U: PDFString.of(u), C: c, D: 100, F: 'D', RT: PDFString.of(''), RD: PDFString.of('.') });
    const area = PE.geo.UNITS[scale.unit].area;
    return ctx.obj({
      Type: 'Measure',
      Subtype: 'RL',
      R: PDFString.of(scale.name || ''),
      X: [fmt(scale.unit, scale.unitsPerPt)],
      D: [fmt(scale.unit, 1)],
      A: [fmt(area, 1)],
    });
  }

  async function annotate(bytes, annots, viewports, scaleFor) {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const ctx = doc.context;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const pages = doc.getPages();

    for (const a of annots) {
      const page = pages[a.page];
      const vp = viewports[a.page];
      if (!page || !vp) continue;
      const P = (pt) => vp.convertToPdfPoint(pt[0], pt[1]);
      const flat = (pts) => pts.flatMap((pt) => P(pt));
      const rot = ((vp.rotation % 360) + 360) % 360;
      const scale = scaleFor(a.page);
      const ops = PE.geo.shapeOps(a, { scale });
      const s = a.style || {};

      // Split counts into one marker annotation per item.
      const parts = a.type === 'count'
        ? a.points.map((q, i) => ({ pts: [q], ops: { paths: [ops.paths[i]], texts: [ops.texts[i]] }, n: i + 1 }))
        : [{ pts: a.points, ops }];

      for (const part of parts) {
        // ---- appearance stream (page coordinates, BBox == Rect) ----
        const gs = {};
        let gsN = 0;
        const gsFor = (CA, ca, blend) => {
          const key = `${CA}|${ca}|${blend || ''}`;
          if (!gs[key]) {
            const d = { Type: 'ExtGState', CA: CA, ca: ca };
            if (blend) d.BM = 'Multiply';
            gs[key] = { name: 'GS' + gsN++, dict: ctx.obj(d) };
          }
          return gs[key].name;
        };
        let cs = '';
        const xs = [], ys = [];
        const ext = (pt, pad) => { xs.push(pt[0] - pad, pt[0] + pad); ys.push(pt[1] - pad, pt[1] + pad); };
        for (const p of part.ops.paths) {
          if (!p || !p.cmds.length) continue;
          const stroke = p.stroke && p.width > 0, fill = !!p.fill;
          if (!stroke && !fill) continue;
          const g = gsFor(stroke ? p.opacity : 1, fill ? p.fillOpacity : 1, p.blend === 'multiply');
          cs += `q /${g} gs `;
          if (stroke) {
            cs += `${rgbArr(p.stroke).map(num).join(' ')} RG ${num(p.width)} w ${p.cap === 'butt' ? 0 : 1} J 1 j `;
            if (p.dash) cs += `[${p.dash.map(num).join(' ')}] 0 d `;
          }
          if (fill) cs += `${rgbArr(p.fill).map(num).join(' ')} rg `;
          const pad = stroke ? p.width / 2 + 1 : 1;
          for (const c of p.cmds) {
            if (c[0] === 'Z') { cs += 'h '; continue; }
            const pts = c[0] === 'C' ? [[c[1], c[2]], [c[3], c[4]], [c[5], c[6]]] : [[c[1], c[2]]];
            const conv = pts.map(P);
            conv.forEach((q) => ext(q, pad));
            cs += conv.map((q) => `${num(q[0])} ${num(q[1])}`).join(' ') + ` ${c[0] === 'M' ? 'm' : c[0] === 'L' ? 'l' : 'c'} `;
          }
          cs += `${stroke && fill ? 'B' : stroke ? 'S' : 'f'} Q\n`;
        }
        for (const t of part.ops.texts) {
          if (!t) continue;
          const f = t.bold ? bold : font;
          const str = sanitize(t.text, f);
          if (!str.trim()) continue;
          const w = f.widthOfTextAtSize(str, t.size);
          const x = t.align === 'center' ? t.x - w / 2 : t.x;
          const o = P([x, t.y]);
          const cos = Math.cos((rot * Math.PI) / 180), sin = Math.sin((rot * Math.PI) / 180);
          const g = gsFor(t.opacity == null ? 1 : t.opacity, t.opacity == null ? 1 : t.opacity);
          cs += `q /${g} gs BT /${t.bold ? 'HelvB' : 'Helv'} ${num(t.size)} Tf ${rgbArr(t.color).map(num).join(' ')} rg ` +
            `${num(cos)} ${num(sin)} ${num(-sin)} ${num(cos)} ${num(o[0])} ${num(o[1])} Tm ${f.encodeText(str).toString()} Tj ET Q\n`;
          ext(P([x, t.y - t.size]), 2); ext(P([x + w, t.y + t.size * 0.3]), 2);
        }
        if (!xs.length) continue;
        const rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        const extG = {};
        Object.values(gs).forEach((v) => (extG[v.name] = v.dict));
        const ap = ctx.register(ctx.stream(cs, {
          Type: 'XObject', Subtype: 'Form', BBox: rect,
          Resources: ctx.obj({ ExtGState: ctx.obj(extG), Font: ctx.obj({ Helv: font.ref, HelvB: bold.ref }) }),
        }));

        // ---- annotation dictionary ----
        const subtype = ANNOT_TYPE[a.type];
        const m = PE.geo.measure(a, scale);
        const created = a.created ? new Date(a.created) : new Date();
        const d = {
          Type: 'Annot', Subtype: subtype, Rect: rect, F: 4, P: page.ref,
          NM: txt(a.id + (part.n ? '-' + part.n : '')),
          T: txt(a.author || ''),
          Subj: txt(a.subject || PE.geo.TYPE_NAMES[a.type]),
          CreationDate: PDFString.fromDate(created),
          M: PDFString.fromDate(new Date()),
          C: rgbArr(s.stroke || '#000000'),
          CA: s.opacity == null ? 1 : +s.opacity,
          AP: ctx.obj({ N: ap }),
        };
        const w = s.width == null ? 1 : +s.width;
        d.BS = ctx.obj(s.dash ? { Type: 'Border', W: w, S: 'D', D: [w * 4 + 2, w * 3 + 2] } : { Type: 'Border', W: w, S: 'S' });
        if (s.fill && ['Square', 'Circle', 'Polygon', 'FreeText'].includes(subtype)) d.IC = rgbArr(s.fill);
        let contents = a.comment || '';
        if (m) contents = a.type === 'count' ? `Count ${part.n} of ${a.points.length}` : m.text + (contents ? `\n${contents}` : '');

        const pts = part.pts;
        switch (a.type) {
          case 'pen':
          case 'highlight':
            d.InkList = [flat(pts)];
            break;
          case 'line':
          case 'arrow':
          case 'length':
            d.L = flat(pts.slice(0, 2));
            d.LE = [PDFName.of('None'), PDFName.of(a.type === 'arrow' ? 'ClosedArrow' : 'None')];
            if (a.type === 'length') {
              d.IT = 'LineDimension';
              d.Measure = measureDict(ctx, scale);
              d.LE = [PDFName.of('Butt'), PDFName.of('Butt')];
              d.Cap = true;
            }
            break;
          case 'rect':
          case 'ellipse':
            break;
          case 'count': {
            const r = Math.max(4, (+s.fontSize || 12) * 0.5);
            const c = P(pts[0]);
            d.Rect = [c[0] - r - 1, c[1] - r - 1, c[0] + r + 1, c[1] + r + 1];
            d.Rect = [Math.min(d.Rect[0], rect[0]), Math.min(d.Rect[1], rect[1]), Math.max(d.Rect[2], rect[2]), Math.max(d.Rect[3], rect[3])];
            break;
          }
          case 'cloud': {
            const r = PE.geo.rectFrom(pts[0], pts[1]);
            d.Vertices = flat([[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]);
            d.IT = 'PolygonCloud';
            d.BE = ctx.obj({ S: 'C', I: 1 });
            break;
          }
          case 'polycloud':
            d.Vertices = flat(pts);
            d.IT = 'PolygonCloud';
            d.BE = ctx.obj({ S: 'C', I: 1 });
            break;
          case 'polygon':
            d.Vertices = flat(pts);
            break;
          case 'area':
            d.Vertices = flat(pts);
            d.IT = 'PolygonDimension';
            d.Measure = measureDict(ctx, scale);
            break;
          case 'polyline':
            d.Vertices = flat(pts);
            break;
          case 'polylength':
          case 'perimeter':
            d.Vertices = flat(a.type === 'perimeter' ? [...pts, pts[0]] : pts);
            d.IT = 'PolyLineDimension';
            d.Measure = measureDict(ctx, scale);
            break;
          case 'text':
          case 'callout': {
            contents = a.text || '';
            const fs = +s.fontSize || 12;
            d.DA = PDFString.of(`/Helv ${num(fs)} Tf ${rgbArr(s.textColor || s.stroke || '#000000').map(num).join(' ')} rg`);
            d.Q = 0;
            if (a.type === 'callout') {
              d.IT = 'FreeTextCallout';
              const box = [P(pts[1]), P(pts[2])];
              const bx0 = Math.min(box[0][0], box[1][0]), by0 = Math.min(box[0][1], box[1][1]);
              const bx1 = Math.max(box[0][0], box[1][0]), by1 = Math.max(box[0][1], box[1][1]);
              const tip = P(pts[0]);
              const anchor = tip[0] < bx0 || tip[0] > bx1 ? [tip[0] < bx0 ? bx0 : bx1, (by0 + by1) / 2] : [(bx0 + bx1) / 2, tip[1] < by0 ? by0 : by1];
              d.CL = [tip[0], tip[1], anchor[0], anchor[1], anchor[0], anchor[1]];
              d.LE = 'ClosedArrow';
              d.RD = [bx0 - rect[0], by0 - rect[1], rect[2] - bx1, rect[3] - by1].map((v) => Math.max(0, v));
            }
            break;
          }
          case 'stamp':
            d.Name = String(a.text || 'Stamp').replace(/[^A-Za-z0-9]+/g, '') || 'Stamp';
            contents = [a.text, a.comment].filter(Boolean).join('\n');
            break;
        }
        d.Contents = txt(contents);
        const ref = ctx.register(ctx.obj(d));
        page.node.addAnnot(ref);
      }
    }
    doc.setModificationDate(new Date());
    doc.setProducer('Ish PDF Markup');
    return doc.save();
  }

  PE.pdfio = { flatten, annotate, rotatePage, deletePage, appendPdf, insertBlank, newDocument };
})();
