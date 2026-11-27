/* Inline SVG icons (24x24, stroked with currentColor). */
(function () {
  'use strict';
  const I = {
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
    open: '<path d="M3 7h6l2 2h10v10H3z"/><path d="M3 7V5h6l2 2"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h8V3"/><rect x="8" y="13" width="8" height="6"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>',
    select: '<path d="M5 3l14 8-6 1.5L10 19z"/>',
    hand: '<path d="M8 12V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7c0 4-2.5 7-6 7s-5-2-6.5-4.5L3 12.5a1.5 1.5 0 012.5-1.5L8 14"/>',
    pen: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
    highlight: '<path d="M9 14l-3 3v3h3l3-3"/><path d="M9 14l7-9 3 3-7 9z"/><path d="M3 21h18" opacity=".5" stroke-width="3"/>',
    line: '<path d="M5 19L19 5"/>',
    arrow: '<path d="M5 19L19 5"/><path d="M10 5h9v9"/>',
    rect: '<rect x="4" y="6" width="16" height="12"/>',
    ellipse: '<ellipse cx="12" cy="12" rx="8.5" ry="6.5"/>',
    cloud: '<path d="M6 8a2.5 2.5 0 015 0 2.5 2.5 0 015 0 2.5 2.5 0 012.5 4 2.5 2.5 0 01-2.5 4 2.5 2.5 0 01-5 0 2.5 2.5 0 01-5 0 2.5 2.5 0 01-2.5-4A2.5 2.5 0 016 8z"/>',
    polycloud: '<path d="M5 9a2 2 0 014-1 2 2 0 014 0 2 2 0 014 1l2 4a2 2 0 01-2 3 2 2 0 01-4 1 2 2 0 01-4 0 2 2 0 01-3-2 2 2 0 01-1-6z"/><path d="M18 3v4M16 5h4"/>',
    polyline: '<path d="M3 18l5-9 5 6 4-10 4 6"/><circle cx="3" cy="18" r="1"/><circle cx="21" cy="11" r="1"/>',
    polygon: '<path d="M12 3l8 6-3 11H7L4 9z"/>',
    text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
    callout: '<rect x="9" y="3" width="12" height="9"/><path d="M9 10L3 20"/><path d="M3 20l1-4 3 2z" fill="currentColor"/>',
    stamp: '<path d="M9 3h6v5l-1 2h3l1 5H6l1-5h3L9 8z"/><path d="M5 19h14v2H5z"/>',
    calibrate: '<path d="M3 15l12-12 6 6-12 12z"/><path d="M7 11l2 2M10 8l2 2M13 5l2 2"/>',
    length: '<path d="M4 12h16"/><path d="M4 8v8M20 8v8"/><path d="M8 12l-2-2M8 12l-2 2" />',
    polylength: '<path d="M3 17l6-8 6 6 6-9"/><circle cx="3" cy="17" r="1.4" fill="currentColor"/><circle cx="9" cy="9" r="1.4" fill="currentColor"/><circle cx="15" cy="15" r="1.4" fill="currentColor"/><circle cx="21" cy="6" r="1.4" fill="currentColor"/>',
    perimeter: '<path d="M4 6h16v12H4z" stroke-dasharray="3 2"/><circle cx="4" cy="6" r="1.4" fill="currentColor"/><circle cx="20" cy="18" r="1.4" fill="currentColor"/>',
    area: '<path d="M4 5h11l5 6v8H4z" fill="currentColor" fill-opacity=".25"/><path d="M8 15l4-4M11 16l5-5" opacity=".7"/>',
    arearect: '<rect x="4" y="6" width="16" height="12" fill="currentColor" fill-opacity=".25"/><path d="M4 3v2M20 3v2M4 4h16" opacity=".7"/>',
    volume: '<path d="M4 8l8-4 8 4-8 4z" fill="currentColor" fill-opacity=".25"/><path d="M4 8v8l8 4 8-4V8M12 12v8"/>',
    diameter: '<circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11" stroke-dasharray="2.5 2"/>',
    angle: '<path d="M20 19H4L15 6"/><path d="M9 19a5 5 0 00-1.4-3.6"/>',
    cutout: '<path d="M3 4h18v16H3z" fill="currentColor" fill-opacity=".25"/><path d="M9 9h6v6H9z" fill="var(--panel, #fff)" stroke-dasharray="2 1.5"/>',
    count: '<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><circle cx="12" cy="17" r="3"/><path d="M15.8 16.5l1.5 1.5 3-3.5"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    theme: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
    rotl: '<path d="M4 4v6h6"/><path d="M4 10a8 8 0 112.3 5.7"/>',
    rotr: '<path d="M20 4v6h-6"/><path d="M20 10a8 8 0 10-2.3 5.7"/>',
    trash: '<path d="M4 7h16M10 3h4l1 4H9zM6 7l1 14h10l1-14"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
    chev: '<path d="M6 9l6 6 6-6"/>',
  };
  function hydrate(root) {
    (root || document).querySelectorAll('i[data-icon]').forEach((el) => {
      const d = I[el.dataset.icon];
      if (!d || el.firstChild) return;
      el.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    });
  }
  window.PE = window.PE || {};
  window.PE.icons = { I, hydrate };
})();
