# Ish PDF Markup

A Bluebeam-style PDF markup and takeoff app for drawings and documents. It runs entirely on your
computer: files are never uploaded. Use it in any modern browser or as a desktop app (Electron).

## Run it

**In a browser (no install).** Open `index.html` in Chrome or Edge, or serve the folder:

```bash
cd pdf-editor
python3 -m http.server 8000     # then visit http://localhost:8000
```

**Published link.** `.github/workflows/pdf-markup-pages.yml` publishes this folder to
GitHub Pages at <https://lugoismael711-boop.github.io/Ish-Recorders/> whenever `pdf-editor/`
changes on the `add-recorder-app` branch. One-time setup: repo **Settings → Pages → Source:
GitHub Actions**.

**Share it with your team.** You can also put the `pdf-editor` folder on any static web host (Vercel, Netlify,
GitHub Pages, an internal web server). Everyone opens the link, and in Chrome or Edge they can
click **Install app** to get a desktop app that works offline and opens PDFs from Explorer/Finder.
PDFs are never uploaded; they stay on each person's computer.

**Desktop app (Electron).**

```bash
cd pdf-editor
npm install
npm start
```

## Features

| Area | What you get |
| --- | --- |
| **Viewing** | Continuous scroll, page thumbnails, fit width/page, Ctrl+wheel zoom around the cursor, pan (Space/H/middle mouse), light and dark themes |
| **Markups** | Pen, highlighter, line, arrow, rectangle, ellipse, revision cloud, Cloud+ (polygon cloud), polyline, polygon, text box, callout, stamps (Approved, Approved as Noted, Revise & Resubmit, Rejected, custom…) |
| **Measurement** | Calibrate from a known dimension or pick a preset scale (architectural, engineering, metric), per page or all pages. Length, polylength, perimeter, area (polygon or rectangle), volume (area × depth, in cubic yards for imperial), diameter (with circle area), angle and count. Cutouts subtract openings from areas and volumes. Feet-inches output to 1/16" |
| **Editing** | Select, move, reshape with vertex handles, nudge with arrow keys, copy/paste/duplicate, undo/redo, color, fill, line width, opacity, dash, font size |
| **Markups list** | Sortable and filterable table with subject, sheet/page label, label, measurement, author, date, status and comment, plus live totals |
| **Excel export** | **Export to Excel** builds a `.xlsx` workbook like Bluebeam's Markups Summary: a *Summary* sheet with quantities grouped by subject and label plus totals, a *By Page* sheet, and a *Markups* sheet with every markup's length, perimeter, area, depth, volume, count, scale, author, date, status and comments. CSV is also available |
| **Tool Chest** | Tool sets ready for takeoff and review: Markup, Review Stamps, Areas & Volumes (flooring, ceilings, concrete), Linear and Counts. Each tool remembers its color, settings, subject and label, so quantities group correctly in the summary. Save your own tools, then **Export** a set to a `.ishtools.json` file that teammates can **Import** |
| **Pages** | Rotate, delete, insert a blank page, append another PDF |
| **Search** | Find text across the document with highlighted hits |
| **Saving** | **Ctrl+S** saves back into the PDF you opened, as Bluebeam does (Chrome and Edge; other browsers download a copy). **Ctrl+Shift+S** saves a copy elsewhere. Markups stay editable in Bluebeam Revu and Acrobat, with author, subject, comments, status and measurement scale. A dot next to the file name shows unsaved changes. Recent files reopen with one click. **⋯ → Share PDF** sends the file through the system share menu, and **Save flattened copy** burns markups into the page. Work also auto-saves in the browser |
| **Bluebeam round trip** | Opening a PDF turns the markups already in it into editable markups, whether they came from this app, Bluebeam Revu or Acrobat. That covers clouds, shapes, lines and arrows, pen strokes, text boxes, callouts, and length, polylength, area and perimeter measurements. Replies become part of the comment, review status (Accepted, Rejected…) carries over, and the measurement scale is picked up. Markups saved from this app come back exactly as they were unless someone changed them elsewhere, in which case the changes are kept. Links, form fields and markup types the app doesn't have stay in the PDF untouched |

## Measuring tips

1. Choose the sheet's scale in **Properties → Measurement scale**, such as `1/4" = 1'-0"`.
   Presets assume the PDF is at true sheet size, which is normal for CAD-exported sets.
2. If the scale is unknown or the PDF was resized, use **Calibrate (K)**. Drag along a known
   dimension and enter its real length.
3. Use **Length (M)**, **Area (Shift+R)**, **Volume (Shift+V)** or **Count (O)**, or pick a
   ready-made tool from the **Tool Chest**. Click points, then double-click or press Enter to
   finish. Hold **Shift** to snap lines to 45°.
4. For an opening inside an area (a shaft or column), select the area and click **+ Cutout**.
5. Set a volume's depth in **Properties → Depth**, such as `0'-4"`.
6. Click **Export to Excel** for the quantity summary.

## Keyboard shortcuts

Open the **⋯ menu → Keyboard shortcuts** for the full list. The common ones are V select,
P pen, C cloud, T text, Q callout, S stamp, M length, Shift+R area, O count, Ctrl+Z undo
and Ctrl+S save.

## Limitations

- Bluebeam keeps a count as its own grouped object. Counts saved from here open as separate
  numbered circles, each with "Count n of N" in its comment.
- Bluebeam sticky notes, image stamps, text highlights/strikeouts and its own count markups open as
  view-only. They stay in the PDF and are saved back unchanged.
- Replies made in Bluebeam are merged into the markup's comment, so they go back to Bluebeam as
  part of the comment rather than as separate replies.
- Text search needs a text layer, so scanned drawings must go through OCR first.
- Markup text uses Helvetica in the saved PDF, which supports Latin characters only.

## Libraries

[pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0) for rendering and
[pdf-lib](https://pdf-lib.js.org/) (MIT) for writing PDFs. Both are vendored in `vendor/`
so the app works offline.
