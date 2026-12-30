/* How the app looks: like one of Taylor Swift's eras, or plain. The colors are in eras.css, and everything here is drawn
   by hand: no photos, lyrics or logos. Loaded before the page, so it never opens in another look first. */
window.trainEras = (() => {
  "use strict";

  const STORE = "trainhome."; // era: the look picked, surprise: whether each day has its own, bracelet: the word on it
  const root = document.documentElement;
  const store = {
    get(k) { try { return localStorage.getItem(STORE + k) || ""; } catch { return ""; } },
    set(k, v) { try { localStorage.setItem(STORE + k, v); } catch { /* storage blocked: it lasts until the app closes */ } },
  };

  // ---- The skies ----
  let seed = 7;
  const rand = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  const many = (n, draw) => { seed = 7; return Array.from({ length: n }, (_, i) => draw(i)).join(""); };
  const HEART = "M0 7C-12-2-8-10-3.5-9.5-1.5-9.3 0-7.5 0-6 0-7.5 1.5-9.3 3.5-9.5 8-10 12-2 0 7Z";
  const star = (x, y, r, color, more = "") => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="${color}" ${more}/>`;
  const cloud = (x, y, s, color) => `<g transform="translate(${x} ${y}) scale(${s})" fill="${color}"><ellipse cx="0" cy="0" rx="46" ry="15"/><circle cx="-18" cy="-10" r="16"/><circle cx="6" cy="-17" r="21"/><circle cx="28" cy="-6" r="14"/></g>`;
  const pine = (x, y, h, color) => `<path fill="${color}" d="M${x} ${y - h}${[0.34, 0.62, 1].map((k) => `L${x + h * 0.2 * k + 3} ${y - h * (1 - k)}L${x + h * 0.09 * k} ${y - h * (1 - k)}`).join("")}L${x - h * 0.09} ${y}${[1, 0.62, 0.34].map((k) => `L${x - h * 0.2 * k - 3} ${y - h * (1 - k)}L${x - h * 0.09 * k} ${y - h * (1 - k)}`).join("")}Z"/>`;
  const LEAF = "0,-20 4,-12 10,-15 8,-5 18,-7 14,0 17,4 6,8 8,13 1,11 1,20 -1,20 -1,11 -8,13 -6,8 -17,4 -14,0 -18,-7 -8,-5 -10,-15 -4,-12";
  const BUTTERFLY = "M0 0C-4-14-20-16-18-5-17 2-8 3 0 0-10 4-14 14-7 14-2 13 0 6 0 0 0 6 2 13 7 14 14 14 10 4 0 0 8 3 17 2 18-5 20-16 4-14 0 0Z";
  const SWIRL = "M0 0C14-34 62-30 58 0 55 24 22 22 24 2 25-10 42-10 41 1";
  const ERAS = {
    debut: {
      name: "Taylor Swift", fonts: ["Kaushan Script"], tile: "#5cc3b3, #bfe9dc", text: "#0d3f39", sky: ["#7fd3c5", "#b4e6d8", "#d5efe8"],
      art: () => `<path d="M0 18Q80 44 160 20T330 22 490 20 640 26" fill="none" stroke="#3f9a6c" stroke-width="3"/>` + many(26, (i) => `<ellipse cx="${10 + i * 25}" cy="${i % 2 ? 17 : 36}" rx="8" ry="4" transform="rotate(${i % 2 ? -35 : 35} ${10 + i * 25} ${i % 2 ? 17 : 36})" fill="#5cb37f"/>`)
        + many(6, (i) => `<path d="${BUTTERFLY}" transform="translate(${146 + i * 66} ${[70, 58, 74, 56, 70, 62][i]}) rotate(${rand(-28, 28)}) scale(${rand(0.65, 1)})" fill="${["#2f86c4", "#fff", "#1f9d8d"][i % 3]}" opacity=".92"/>`),
    },
    fearless: {
      name: "Fearless", fonts: ["Playball", "Permanent Marker"], tile: "#e9b949, #fbe7ae", text: "#4a3306", sky: ["#eab93f", "#f5d47c", "#fae3a6"],
      art: () => many(24, (i) => `<path d="M320-30L${320 + 420 * Math.cos(i * 0.137)} ${-30 + 420 * Math.sin(i * 0.137)}" stroke="#fff" stroke-width="5" opacity=".2"/>`) + many(20, (i) => star(130 + i * 20, rand(10, 82), rand(3, 9), i % 3 ? "#fffbe6" : "#c98a12", i % 4 ? "" : 'class="twinkle"'))
        + `<g transform="translate(166 46) rotate(-10)"><path d="${HEART}" transform="scale(2.9)" fill="#fffbe6"/><text y="4" text-anchor="middle" font-family="Permanent Marker,cursive" font-size="19" fill="#9a6400">13</text></g>`,
    },
    speaknow: {
      name: "Speak Now", fonts: ["Lobster Two"], tile: "#9a5bcb, #dcc0f2", text: "#34134e", sky: ["#a873d6", "#c9a5e8", "#e0cbf3"],
      art: () => many(7, (i) => `<path d="${SWIRL}" transform="translate(${116 + i * 62} ${i % 2 ? 74 : 44}) scale(.8) rotate(${rand(-14, 14)})" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="${i % 2 ? 0.45 : 0.75}"/>`) + many(11, (i) => star(134 + i * 36, rand(10, 84), rand(4, 8), i % 2 ? "#f9e39a" : "#fff", i % 3 ? "" : 'class="twinkle"')),
    },
    red: {
      name: "Red", fonts: ["Abril Fatface"], tile: "#b3152a, #6d0f1b", text: "#ffe9dc", sky: ["#8f0f1e", "#6d0f1b", "#4a0c17"],
      art: () => many(17, (i) => `<polygon points="${LEAF}" transform="translate(${118 + i * 25.5} ${rand(10, i > 9 ? 78 : 62)}) rotate(${rand(-70, 70)}) scale(${rand(0.55, 1.05)})" fill="${["#d8343f", "#e58a3c", "#b81c2b", "#f2c879"][i % 4]}" opacity=".9"/>`),
    },
    1989: {
      name: "1989", fonts: ["Permanent Marker"], tile: "#7fc0e4, #e6f3f6", text: "#17364a", sky: ["#7fc0e4", "#b5ddee", "#dceef5"],
      art: () => `<circle cx="162" cy="42" r="21" fill="#fff6d2"/>`
        + `<path fill="#8fbdd3" d="M0 196V150h40v-22h30v16h26v-40h26v30h34v-50h10v-14h12v14h10v44h30v-22h32v28h22v-58h8l7-26 7 26h8v52h30v-34h34v20h22v-46h26v40h32v-24h34v32h36v-44h26v50h48v66z"/><path fill="#a9cfe0" d="M0 196v-22h70v-14h60v12h70v-18h50v20h80v-16h70v12h64v-20h56v24h120v22z"/>`
        + [[212, 46, 1.1], [246, 22, 0.8], [298, 40, 1], [350, 20, 1.2], [392, 66, 0.9], [472, 70, 0.8]].map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="M-15-3Q-7-10 0 0 7-10 15-3" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`).join(""),
    },
    reputation: {
      name: "reputation", fonts: ["Pirata One"], tile: "#050505, #3a3a3a", text: "#f6f6f6", sky: ["#080808", "#161616", "#1d1d1d"],
      art: () => many(84, (i) => `<rect x="${118 + (i % 6) * 68}" y="${8 + Math.floor(i / 6) * 13}" width="${i % 7 === 3 ? 34 : 60}" height="5" fill="#fff" opacity=".075"/>`)
        + ((d) => `<path d="${d}" fill="none" stroke="#e4e4e4" stroke-width="15" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#1c1c1c" stroke-width="8" stroke-dasharray="7 6"/>`)("M158 58C190 14 214 86 252 54S316 22 350 52 414 84 446 52 512 30 560 62") + `<path d="M170 50c-6-13-32-10-38 6-3 9 14 15 27 11 9-3 14-9 11-17z" fill="#e4e4e4"/><circle cx="146" cy="54" r="2.6" fill="#0b0b0b"/><path d="M133 62l-11 5m0 0l-7-1m7 1l-4 6" stroke="#d94848" stroke-width="2" fill="none"/>`,
    },
    lover: {
      name: "Lover", fonts: ["Pacifico"], tile: "#a9c8fb, #fbb7d6", text: "#6b2350", sky: ["#a9c8fb", "#d9c2f7", "#fbc4dd", "#f9d3e6"],
      art: () => cloud(150, 60, 0.9, "#fff9") + cloud(500, 52, 1.1, "#fff9") + cloud(330, 36, 0.7, "#fff8") + cloud(210, 170, 1.5, "#ffe6f1a0") + cloud(450, 176, 1.7, "#ffe6f1a0")
        + many(9, (i) => `<path d="${HEART}" transform="translate(${135 + i * 45} ${rand(20, 62)}) rotate(${rand(-24, 24)}) scale(${rand(0.7, 1.25)})" fill="${i % 2 ? "#fff" : "#ee5d9f"}" opacity=".8"/>`),
    },
    folklore: {
      name: "folklore", fonts: ["IM Fell English"], tile: "#aab2ab, #dcdfda", text: "#282b28", sky: ["#b9bfba", "#cfd3ce", "#d3d6d1"],
      art: () => many(26, (i) => pine(8 + i * 25, 150, rand(66, 120), "#aab2ab")) + many(20, (i) => pine(16 + i * 33, 186, rand(60, 104), "#8b978d")) + `<linearGradient id="mist" x2="0" y2="1"><stop stop-color="#d3d6d1" stop-opacity="0"/><stop offset=".6" stop-color="#d3d6d1"/></linearGradient><rect y="118" width="640" height="78" fill="url(#mist)"/>`,
    },
    evermore: {
      name: "evermore", fonts: ["Cormorant Upright"], tile: "#8a5a34, #4a2e1c", text: "#fcf1e3", sky: ["#8f5f39", "#653f25", "#4d301d"],
      art: () => many(17, (i) => { const x = 104 + i * 27, w = rand(6, 13); return `<rect x="${x}" width="${w}" height="196" fill="#e9d6bd" opacity=".26"/>` + [30, 74, 128].map((y) => `<rect x="${x}" y="${y + rand(-16, 16)}" width="${w * 0.6}" height="3" fill="#3a2214" opacity=".6"/>`).join(""); })
        + many(22, (i) => `<ellipse cx="${rand(118, 522)}" cy="${rand(8, 84)}" rx="7" ry="3.5" transform="rotate(${rand(-60, 60)} 320 46)" fill="${i % 2 ? "#eaa54f" : "#d2762f"}" opacity=".95"/>`),
    },
    midnights: {
      name: "Midnights", fonts: ["Righteous"], tile: "#14154a, #3a3a90", text: "#f2eeff", sky: ["#0b0c2b", "#171846", "#1f1f57"],
      art: () => many(60, (i) => `<circle cx="${rand(0, 640)}" cy="${rand(4, 190)}" r="${rand(0.6, 1.7)}" fill="#fff" opacity="${rand(0.35, 0.95)}"/>`) + `<path d="M160 14a26 26 0 1 0 22 40 21 21 0 1 1-22-40Z" fill="#e8d9a0"/>` + star(226, 40, 11, "#fff", 'class="twinkle"') + star(282, 20, 7, "#cbbcff") + star(352, 48, 9, "#fff", 'class="twinkle" style="animation-delay:1.2s"') + star(488, 66, 7, "#cbbcff") + star(428, 64, 8, "#fff", 'class="twinkle" style="animation-delay:.6s"'),
    },
    ttpd: {
      name: "Tortured Poets", fonts: ["Special Elite"], tile: "#cfc5b1, #f3eee3", text: "#25221d", sky: ["#cfc6b5", "#dbd3c4", "#e2dccf"],
      art: () => [[128, 8, -9], [232, -6, 5], [330, 4, -4], [430, -8, 8]].map(([x, y, turn]) => `<g transform="translate(${x} ${y}) rotate(${turn} 45 50)"><rect width="92" height="104" fill="#fbf8f1" stroke="#0001"/>${[14, 24, 34, 44, 54, 64, 74].map((at, i) => `<rect x="10" y="${at}" width="${[60, 72, 48, 70, 66, 38, 58][i]}" height="3" fill="#5b5244" opacity=".5"/>`).join("")}</g>`).join("") + `<circle cx="222" cy="68" r="8" fill="#2c2823"/><circle cx="233" cy="77" r="3" fill="#2c2823"/><circle cx="215" cy="80" r="2" fill="#2c2823"/><path d="M330 84C350 40 376 18 408 8 402 42 376 66 336 80Z" fill="#fff" stroke="#8a7a62" stroke-width="1.5"/><path d="M322 94Q356 44 404 12" fill="none" stroke="#5b4a36" stroke-width="2"/>`,
    },
    showgirl: {
      name: "Showgirl", fonts: ["Limelight"], tile: "#0b6b64, #064b47", text: "#f3fff9", sky: ["#0b6b64", "#085650", "#064b47"],
      art: () => many(11, (i) => `<path d="M${122 + i * 40} -2h40v${20 + 26 * Math.abs(i - 5) / 5}q-20 26-40 0z" fill="${i % 2 ? "#f0661a" : "#ff8a3d"}"/>`) + many(12, (i) => `<circle cx="${128 + i * 35}" cy="${58 - 12 * Math.cos((i - 5.5) / 3.5)}" r="3.5" fill="#fff0c2" ${i % 2 ? 'class="twinkle"' : ""}/>`) + star(150, 134, 10, "#92f0cb") + star(492, 132, 12, "#92f0cb", 'class="twinkle"') + star(196, 74, 7, "#ffd98a") + star(446, 76, 8, "#ffd98a"),
    },
  };
  const KEYS = ["debut", "fearless", "speaknow", "red", "1989", "reputation", "lover", "folklore", "evermore", "midnights", "ttpd", "showgirl"]; // as the albums came out
  const MAIN = "lover";
  const PLAIN = "plain";
  const PLAIN_TOP = "#0e1016";
  const HEIGHT = 196;

  // ---- The bracelet: letters and beads on a string. A space becomes a heart. ----
  const letter = (what, color = "#fff", ink = "#1b1b22", w = 25) => `<rect x="${-w / 2}" y="-13" width="${w}" height="26" rx="7" fill="${color}" stroke="#0003"/><text y="6.5" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="${what.length > 1 ? 13 : 18}" dy="${what.length > 1 ? -2 : 0}" fill="${ink}">${what}</text>`;
  const heartBead = (color) => `<path d="${HEART}" transform="translate(0 1.5) scale(1.35)" fill="${color}" stroke="#fff" stroke-width="1.2"/>`;
  const bead = (color) => `<circle r="5" fill="${color}" stroke="#0002"/><circle cx="-1.5" cy="-1.5" r="1.4" fill="#fff" opacity=".7"/>`;
  function string(middle, colors, curve, slope) { // middle: [width, drawing]
    const wide = middle.reduce((sum, [w]) => sum + w, 0), k = Math.min(1, 268 / wide), side = Math.ceil((330 - (wide * k) / 2) / 9.5);
    const beads = [...Array.from({ length: side }, (_, i) => [9.5, bead(colors[i % colors.length])]), ...middle.map(([w, d]) => [w * k, `<g transform="scale(${k})">${d}</g>`]), ...Array.from({ length: side }, (_, i) => [9.5, bead(colors[(i + 1) % colors.length])])];
    let x = 320 - beads.reduce((sum, [w]) => sum + w, 0) / 2;
    return `<path d="M0 ${curve(0)}${Array.from({ length: 65 }, (_, i) => `L${i * 10} ${curve(i * 10)}`).join("")}" fill="none" stroke="#fff" stroke-width="2"/>` + beads.map(([w, d]) => { const at = x + w / 2; x += w; return `<g transform="translate(${at.toFixed(1)} ${curve(at).toFixed(1)}) rotate(${(Math.atan(slope(at)) * 57.3).toFixed(1)})">${d}</g>`; }).join("");
  }
  const spell = (word, colors) => [...word].flatMap((c) => (c === " " ? [[9.5, bead(colors[0])], [22, heartBead(colors[0])], [9.5, bead(colors[2])]] : [[26, letter(c)]]));
  const bracelet = (word, colors) => string(spell(word, colors), colors, (x) => 122 - ((x - 320) / 195) ** 2 * 30, (x) => (-60 * (x - 320)) / 195 ** 2);

  // ---- Wearing one ----
  const FONT_KINDS = { "Cormorant Upright": ":wght@700", "IM Fell English": ":ital@1", "Lobster Two": ":ital,wght@1,700" };
  const loaded = new Set();
  function loadFonts(keys) {
    const fonts = [...new Set(keys.flatMap((key) => ERAS[key].fonts))].filter((font) => !loaded.has(font));
    if (!fonts.length) return;
    fonts.forEach((font) => loaded.add(font));
    const families = fonts.map((font) => `family=${font.replace(/ /g, "+")}${FONT_KINDS[font] || ""}`).join("&");
    document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: `https://fonts.googleapis.com/css2?${families}&display=swap` }));
  }

  const clean = (text) => text.toUpperCase().replace(/[^A-Z0-9 ]/g, "").replace(/ +/g, " ").trim().slice(0, 12) || "TRAIN HOME";
  let word = clean(store.get("bracelet"));
  const color = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  const beads = () => color("--beads").split(",").map((c) => c.trim());

  function drawSky() {
    const era = ERAS[root.dataset.era];
    document.querySelector("#sky").innerHTML = !era ? "" : `<svg viewBox="0 0 640 ${HEIGHT}" preserveAspectRatio="xMidYMid slice">
      <linearGradient id="skyBlend" x2="0" y2="1">${era.sky.map((c, i) => `<stop offset="${i / (era.sky.length - 1)}" stop-color="${c}"/>`).join("")}</linearGradient>
      <rect width="640" height="${HEIGHT}" fill="url(#skyBlend)"/>${era.art()}${bracelet(word, beads())}</svg><p style="color:${era.text}">The quickest train home (My Version)</p>`;
  }

  // Surprise: a new one every day, and all twelve before one comes back
  function ofToday() {
    const now = new Date();
    return KEYS[(Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000) * 5) % KEYS.length];
  }
  function chosen() {
    if (store.get("surprise")) return ofToday();
    const era = store.get("era");
    return era === PLAIN || KEYS.includes(era) ? era : MAIN;
  }

  function wear(key) {
    const era = ERAS[key];
    if (era) root.dataset.era = key;
    else delete root.dataset.era;
    document.querySelector('meta[name="theme-color"]').content = era ? era.sky[0] : PLAIN_TOP;
    if (era) loadFonts([key]);
    if (document.querySelector("#sky")) drawSky();
  }
  wear(chosen());
  document.addEventListener("visibilitychange", () => { // it may be another day
    if (document.visibilityState === "visible" && store.get("surprise") && root.dataset.era !== ofToday()) wear(ofToday());
  });

  // ---- Picking one, on top of My preferences ----
  function drawLooks(box) {
    loadFonts(KEYS);
    const tile = (key) => `<button type="button" data-key="${key}" style="background:linear-gradient(${ERAS[key].tile});color:${ERAS[key].text};font-family:'${ERAS[key].fonts[0]}',cursive">${ERAS[key].name}</button>`;
    box.innerHTML = `<h2>My era</h2>
      <div class="era-grid">${KEYS.map(tile).join("")}<button type="button" data-key="${PLAIN}">Plain, without a theme</button></div>
      <label class="check"><input type="checkbox"> Surprise era: a new one every day</label>
      <div class="pane bracelet"><h2>My bracelet</h2>
        <label>Spell anything, up to 12 letters<input type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <p class="hint">A space turns into a heart.</p></div>`;
    const [surprise, spelled] = box.querySelectorAll("input");
    const mark = () => {
      for (const b of box.querySelectorAll("[data-key]")) b.ariaPressed = String(b.dataset.key === (root.dataset.era || PLAIN));
      surprise.checked = Boolean(store.get("surprise"));
    };
    box.onclick = (event) => {
      const { key } = event.target.dataset;
      if (!key) return;
      store.set("era", key);
      store.set("surprise", "");
      wear(key);
      mark();
    };
    surprise.addEventListener("change", () => {
      store.set("surprise", surprise.checked ? "yes" : "");
      wear(chosen());
      mark();
    });
    spelled.value = word;
    spelled.addEventListener("input", () => {
      word = clean(spelled.value);
      store.set("bracelet", word);
      drawSky();
    });
    mark();
  }

  // ---- On the way ----
  // A song title that fits the moment. It only ever adds to the plain words, and eras.css hides it from the plain look.
  const song = (title, tag = "p") => Object.assign(document.createElement(tag), { className: "song", ariaHidden: "true", textContent: `♪ ${title}` });

  const RIDES = ["Long Story Short", "Begin Again", "State of Grace", "Fearless"]; // the first ride, the second...
  // step: the number of the one they're at, -1 once they're all done, or undefined for a trip that isn't held
  function songFor({ parts, isWalk, isDrive }, step, isMissed) {
    if (step === -1) return song("Daylight");
    if (isMissed) return song("Shake It Off");
    if (isWalk) return song("Cornelia Street");
    const now = parts[step || 0];
    if (isDrive || now.type === "drive") return song("Getaway Car");
    if (now.t && (now.t.transitLine || {}).nameShort === "1") return song("the 1");
    const taken = parts.slice(0, step || 0).filter((p) => p.t).length;
    if (step === undefined || (!now.t && !taken)) return song("...Ready For It?");
    if (now.t) return song(RIDES[Math.min(taken, RIDES.length - 1)]);
    return song(parts.slice(step).some((p) => p.t) ? "Holy Ground" : "Out of the Woods");
  }

  // Home again: a bracelet with a bead for each ride. rides: [name, color, text color]
  const HEX = /^#[\da-f]{3,8}$/i;
  function beadText(name) {
    const [first] = name.split(/[\s-]/);
    const short = name.length <= 4 ? name : /\d/.test(first) && first.length <= 5 ? first : name.split(/[^A-Za-z0-9]+/).map((w) => w[0] || "").join("").slice(0, 4).toUpperCase();
    return short.replace(/[^\w]/g, "") || "?";
  }
  function madeToday(rides) {
    const colors = beads();
    const made = rides.map(([name, fill, ink]) => {
      const text = beadText(name);
      const wide = text.length > 2 ? 46 : text.length > 1 ? 32 : 25;
      return [wide + 1, letter(text, HEX.test(fill) ? fill : "#5b5b66", HEX.test(ink) ? ink : "#fff", wide)];
    });
    const box = Object.assign(document.createElement("div"), { className: "made" });
    box.innerHTML = `<svg viewBox="150 0 340 62" aria-hidden="true">${string(made.flatMap((b, i) => (i ? [[22, heartBead(colors[0])], b] : [b])), colors, (x) => 38 - ((x - 320) / 170) ** 2 * 18, (x) => (-36 * (x - 320)) / 170 ** 2)}</svg>
      <p class="hint">Today's bracelet: a bead for every ride</p>`;
    return box;
  }

  // Returns whether there's something to see: not in the plain look.
  function celebrate() {
    if (!root.dataset.era) return false;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const colors = beads();
    for (let i = 0; i < 46; i += 1) {
      const bit = Object.assign(document.createElement("i"), { className: "confetti" });
      bit.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--drift:${Math.random() * 120 - 60}px;animation-duration:${2 + Math.random() * 2}s;animation-delay:${Math.random() * 0.8}s`;
      bit.addEventListener("animationend", () => bit.remove());
      document.body.append(bit);
    }
    return true;
  }

  const mapScheme = () => (getComputedStyle(root).colorScheme === "light" ? "LIGHT" : "DARK");
  return { drawSky, drawLooks, color, mapScheme, song, songFor, madeToday, celebrate };
})();
