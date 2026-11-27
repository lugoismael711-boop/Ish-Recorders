# Ish PDF Markup

A Bluebeam-style PDF markup and takeoff app for drawings and documents. It runs entirely on your
computer: files are never uploaded. Use it in any modern browser or as a desktop app (Electron).

## Run it

**Browser (no install).** Open `index.html` in Chrome or Edge. Or serve the folder:

```bash
cd pdf-editor
python3 -m http.server 8000     # then visit http://localhost:8000
```

**Desktop app.**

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
| **Measurement** | Calibrate from a known dimension or pick a preset scale (architectural, engineering, metric), per page or all pages. Length, polylength, perimeter, area (with perimeter), count. Feet-inches output to 1/16" |
| **Editing** | Select, move, reshape with vertex handles, nudge with arrow keys, copy/paste/duplicate, undo/redo, color, fill, line width, opacity, dash, font size |
| **Markups list** | Sortable and filterable table with subject, page, label, measurement, author, date, status and comment. Live totals of length, area and count. CSV summary export |
| **Tool Chest** | Save any tool with its settings (such as "Area – Flooring (blue)") and reuse it in one click |
| **Pages** | Rotate, delete, insert a blank page, append another PDF |
| **Search** | Find text across the document with highlighted hits |
| **Saving** | Ctrl+S saves every markup as a standard PDF annotation, so it shows in the Markups List in Bluebeam Revu and Acrobat and can be edited there. Author, subject, comment and date carry over, and measurements keep their scale. **⋯ → Save flattened copy** burns markups into the page instead. Markups also auto-save in the browser, and you can export or import them as `.json` |
| **Bluebeam round trip** | Opening a PDF turns the markups already in it into editable markups, whether they came from this app, Bluebeam Revu or Acrobat. That covers clouds, shapes, lines and arrows, pen strokes, text boxes, callouts, and length, polylength, area and perimeter measurements. Replies become part of the comment, review status (Accepted, Rejected…) carries over, and the measurement scale is picked up. Markups saved from this app come back exactly as they were unless someone changed them elsewhere, in which case the changes are kept. Links, form fields and markup types the app doesn't have stay in the PDF untouched |

## Measuring tips

1. Choose the sheet's scale in **Properties → Measurement scale**, such as `1/4" = 1'-0"`.
   Presets assume the PDF is at true sheet size, which is normal for CAD-exported sets.
2. If the scale is unknown or the PDF was resized, use **Calibrate (K)**. Drag along a known
   dimension and enter its real length.
3. Use **Length (M)**, **Area (Shift+R)** or **Count (O)**. Click points, then double-click or
   press Enter to finish. Hold **Shift** to snap lines to 45°.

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
