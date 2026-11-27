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

  PE.pdfio = { flatten, rotatePage, deletePage, appendPdf, insertBlank, newDocument };
})();
