/* How the app looks: like one of Taylor Swift's eras, one of Lisa Vanderpump's places, or plain. The colors are in eras.css, and
   everything here is drawn by hand: no photos, lyrics or logos. Loaded before the page, so it never opens in another look first. */
window.trainEras = (() => {
  "use strict";

  const STORE = "trainhome."; // era: the look picked, surprise: whose looks to take turns with, bracelet: the word on it (or on the sign)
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
  // ---- Lisa Vanderpump's places ----
  const rose = (x, y, s, color, dark, more = "") => `<g transform="translate(${x} ${y}) scale(${s})" ${more}><g fill="${color}" stroke="${dark}" stroke-opacity=".35">${[0, 1, 2, 3, 4].map((i) => `<circle cx="${(7 * Math.cos(i * 1.257)).toFixed(1)}" cy="${(7 * Math.sin(i * 1.257)).toFixed(1)}" r="7.5"/>`).join("")}</g><circle r="7.5" fill="${dark}" opacity=".55"/><path d="M-5 2C-7-5 3-8 6-2 7 4-1 6-3 2-4-2 1-4 3-1" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round"/></g>`;
  const leaf = (x, y, turn, s, color) => `<path d="M0 0Q8-9 18 0 8 9 0 0Z" transform="translate(${x} ${y}) rotate(${turn}) scale(${s})" fill="${color}"/>`;
  const swan = (x, y, s, side) => `<g transform="translate(${x} ${y}) scale(${s * side} ${s})"><path d="M-30 6C-34-6-26-14-20-6-14-12-2-13 6-8 12-4 15-2 17-6 20-13 7-20 9-31 11-40 24-41 27-33L22-31C20-34 16-33 16-29 17-21 29-15 27-1 25 12 12 16-4 16-18 16-28 14-30 6Z" fill="#fff"/><path d="M27-33L36-29 26-28Z" fill="#f08a3c"/><circle cx="21" cy="-34" r="1.4" fill="#33222b"/><path d="M-20 0Q-8-8 6 1M-14 6Q-4 0 8 6" fill="none" stroke="#e4b9c4" stroke-width="1.8" stroke-linecap="round"/></g>`;
  const bulbs = (points, color, r = 3.2) => points.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${r * 2.6}" fill="${color}" opacity=".2"/><circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${i % 3 === 1 ? `class="twinkle" style="animation-delay:${(i % 5) / 2}s"` : ""}/>`).join("");
  const chandelier = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="#e7bd77" stroke-width="2"><path d="M0-70V-24M0-24Q-6-14 0-6 6-14 0-24M0-6V16M0 4C-10 18-34 16-38-4M0 4C10 18 34 16 38-4M0 0C-6 9-17 8-20-8M0 0C6 9 17 8 20-8"/>${[[-38, -4], [38, -4], [-20, -8], [20, -8]].map(([cx, cy]) => `<path d="M${cx - 5} ${cy}h10M${cx} ${cy}v-9" stroke-width="3.2" stroke="#fbeedd"/><ellipse cx="${cx}" cy="${cy - 14}" rx="9" ry="10" fill="#ffcf7a" stroke="none" opacity=".22"/><path class="twinkle" style="animation-delay:${Math.abs(cx % 7) / 3}s" d="M${cx} ${cy - 20}q4 6 0 10-4-4 0-10Z" fill="#ffdf9a" stroke="none"/>`).join("")}${[[-30, 14], [-15, 17], [0, 23], [15, 17], [30, 14]].map(([cx, cy]) => `<path d="M${cx} ${cy}l3 5-3 6-3-6Z" fill="#fff" stroke="none" opacity=".85"/>`).join("")}</g>`;
  const gear = (x, y, r, teeth, color, slow) => {
    const at = (radius, a) => `${(radius * Math.cos(a)).toFixed(1)} ${(radius * Math.sin(a)).toFixed(1)}`, step = (2 * Math.PI) / teeth;
    const edge = Array.from({ length: teeth }, (_, i) => `${at(r, i * step)}L${at(r * 1.17, (i + 0.14) * step)}L${at(r * 1.17, (i + 0.42) * step)}L${at(r, (i + 0.56) * step)}`).join("L");
    return `<g transform="translate(${x} ${y})"><g class="turn" style="animation-duration:${Math.abs(slow)}s${slow < 0 ? ";animation-direction:reverse" : ""}"><path d="M${edge}Z" fill="${color}"/><circle r="${r * 0.68}" fill="none" stroke="#14171b" stroke-opacity=".6" stroke-width="${r * 0.24}"/>${[0, 60, 120].map((a) => `<path d="M${-r * 0.8} 0H${r * 0.8}" transform="rotate(${a})" stroke="${color}" stroke-width="${r * 0.14}"/>`).join("")}<circle r="${r * 0.2}" fill="#14171b"/></g></g>`;
  };
  const paw = (x, y, s, turn, color) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})" fill="${color}"><ellipse cx="0" cy="5" rx="7.5" ry="6"/><ellipse cx="-9" cy="-2" rx="3" ry="4"/><ellipse cx="-3.5" cy="-7" rx="3" ry="4.2"/><ellipse cx="3.5" cy="-7" rx="3" ry="4.2"/><ellipse cx="9" cy="-2" rx="3" ry="4"/></g>`;
  const pup = (x, y, s, fur, light, bow) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-17-14L-15-30-5-20ZM17-14L15-30 5-20Z" fill="${fur}"/><g fill="${fur}">${Array.from({ length: 12 }, (_, i) => `<circle cx="${(18 * Math.cos(i * 0.5236)).toFixed(1)}" cy="${(16 * Math.sin(i * 0.5236)).toFixed(1)}" r="8"/>`).join("")}<circle r="18"/></g><g fill="${light}"><circle cx="-6" cy="8" r="7.5"/><circle cx="6" cy="8" r="7.5"/><circle cy="3" r="7"/></g><circle cx="-8" cy="-3" r="2.7" fill="#2a1a18"/><circle cx="8" cy="-3" r="2.7" fill="#2a1a18"/><circle cx="-7.2" cy="-3.9" r=".9" fill="#fff"/><circle cx="8.8" cy="-3.9" r=".9" fill="#fff"/><path d="M-3.5 3h7L0 7Z" fill="#2a1a18" stroke="#2a1a18" stroke-linejoin="round"/><path d="M0 7v3M-5 10Q-2 14 0 10 2 14 5 10" fill="none" stroke="#2a1a18" stroke-width="1.5" stroke-linecap="round"/><path d="M-3 11.500h6v3a3 3 0 0 1-6 0Z" fill="#f2628f"/><g transform="translate(0 -24)" fill="${bow}"><path d="M0 0L-11-6V6ZM0 0L11-6V6Z"/><circle r="3"/></g></g>`;
  const PLACES = {
    villarosa: {
      name: "Villa Rosa", fonts: ["Niconne"], tile: "#f4b3c4, #fdeee4", text: "#6d1f3a", sky: ["#f3b1c2", "#f9cfd2", "#fdece3"], neon: ["#e0336f", "#fff6f8"],
      art: () => many(34, (i) => leaf(rand(96, 540), rand(-6, 34), rand(0, 360), rand(0.8, 1.3), i % 2 ? "#6f9a6a" : "#8db383")) + many(28, (i) => rose(100 + i * 16.5, rand(-4, i % 4 ? 14 : 30), rand(0.62, 1.05), ["#ef7d9e", "#fff3f1", "#d94f7d", "#f9b7c6"][i % 4], ["#b93261", "#eab4b9", "#97214d", "#e0708f"][i % 4]))
        + swan(288, 58, 0.66, 1) + swan(352, 58, 0.66, -1) + `<path d="${HEART}" transform="translate(320 33) scale(.75)" fill="#d94f7d"/>`,
    },
    sur: {
      name: "SUR", fonts: ["Cinzel Decorative"], tile: "#7a1f4c, #2a0a1c", text: "#ffe9e2", sky: ["#2b0a1d", "#4a1231", "#4b1433"], neon: ["#ff4fa0", "#fff0f7"],
      art: () => many(20, (i) => `<path d="M${i * 34} 0h20v196h-20z" fill="#000" opacity=".16"/>`) + chandelier(196, 50, 0.92) + chandelier(320, 44, 0.86) + chandelier(444, 58, 0.92),
    },
    pump: {
      name: "PUMP", fonts: ["Yellowtail"], tile: "#5e8a4c, #1c3a26", text: "#fff3f6", sky: ["#10291d", "#1a3d2a", "#1d4530"], neon: ["#ff5c9e", "#fff2f7"],
      art: () => [[96, 0, 1], [544, 0, -1]].map(([x, y, side]) => `<g transform="translate(${x} ${y}) scale(${side} 1)"><path d="M10 196C2 150 22 130 12 92 6 60 26 40 60 26M14 100C30 84 36 78 62 72M12 60C2 40-8 34-20 24" fill="none" stroke="#6a543c" stroke-width="9" stroke-linecap="round"/>${many(46, (i) => `<ellipse cx="${rand(-20, 108)}" cy="${rand(-4, 74)}" rx="9" ry="3.4" transform="rotate(${rand(-50, 50)} 40 34)" fill="${["#8fae7c", "#6d9160", "#b3c9a0"][i % 3]}"/>`)}${many(7, () => `<circle cx="${rand(4, 88)}" cy="${rand(22, 70)}" r="3.2" fill="#4d3a5e"/>`)}</g>`).join("")
        + `<path d="M96 14Q208 84 320 26T544 20" fill="none" stroke="#0a1a12" stroke-width="1.5"/>` + bulbs(Array.from({ length: 21 }, (_, i) => { const t = (i % 10.5) / 10.5, half = i < 10.5; const [a, b, c] = half ? [[96, 14], [208, 84], [320, 26]] : [[320, 26], [432, -32], [544, 20]]; return [0, 1].map((k) => Math.round((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * b[k] + t * t * c[k]) + (k ? 4 : 0)); }), "#ffe2a3"),
    },
    tomtom: {
      name: "TomTom", fonts: ["Metamorphous"], tile: "#b07a3a, #23272c", text: "#fff1da", sky: ["#14171b", "#1d2227", "#22282e"], neon: ["#f0982e", "#fff4de"],
      art: () => gear(150, 44, 34, 16, "#a9713a", 40) + gear(206, 20, 22, 11, "#c9954e", -27) + gear(262, 58, 19, 10, "#8a5a30", 24) + gear(392, 60, 17, 9, "#8a5a30", -22) + gear(440, 30, 30, 15, "#c9954e", 38) + gear(498, 66, 26, 13, "#a9713a", -32)
        + `<g transform="translate(320 36) scale(.92)"><circle r="35" fill="#c9954e"/><circle r="30" fill="#f7ead0"/>${Array.from({ length: 12 }, (_, i) => `<path d="M0-27v${i % 3 ? 4 : 8}" transform="rotate(${i * 30})" stroke="#3a2a18" stroke-width="${i % 3 ? 1.5 : 3}"/>`).join("")}<path class="hand" d="M0 4V-21" stroke="#3a2a18" stroke-width="2.4" stroke-linecap="round"/><path d="M-3 2L13-7" stroke="#3a2a18" stroke-width="3.6" stroke-linecap="round"/><circle r="3.5" fill="#8a3a1e"/></g>`,
    },
    dogs: {
      name: "Vanderpump Dogs", fonts: ["Leckerli One"], tile: "#ff7db4, #ffd9e8", text: "#4a0f2c", sky: ["#ff8fbf", "#ffb5d3", "#ffd6e6"], neon: ["#e0116f", "#fff4f9"],
      art: () => Array.from({ length: 17 }, (_, i) => `<path d="M${116 + (i - 0.6) * 25.5} -2h25.500v20a12.75 10 0 0 1-25.5 0z" fill="${i % 2 ? "#fff" : "#26161f"}"/>`).join("") + pup(194, 50, 0.72, "#d99a5b", "#f7dcb8", "#e0116f") + pup(258, 50, 0.72, "#fff", "#ffeee2", "#e0116f") + pup(322, 50, 0.72, "#4a3430", "#c99a72", "#fff") + paw(146, 60, 0.75, -18, "#fff") + paw(392, 66, 0.75, 16, "#fff") + paw(436, 72, 0.6, -10, "#fff") + paw(142, 112, 0.7, 20, "#fff") + paw(498, 100, 0.75, -20, "#fff"),
    },
    paris: {
      name: "à Paris", fonts: ["Parisienne"], tile: "#b9c0ee, #f9d3c2", text: "#262c55", sky: ["#5566ad", "#b99ac0", "#f3c6b6", "#fbe4d3"], neon: ["#33418f", "#fffaf0"],
      art: () => cloud(150, 66, 0.8, "#ffffff55") + cloud(470, 84, 0.9, "#ffffff55") + `<path d="M320 0L321.5 12C323 32 328 52 342 74H331Q320 56 309 74H298C312 52 317 32 318.5 12ZM313 30h14v3h-14ZM306 50h28v4h-28Z" fill="#33418f"/>` + bulbs([[320, 4], [320, 24], [314, 42], [326, 42], [308, 62], [332, 62]], "#ffe6a8", 1.7)
        + [[150, 1], [496, -1]].map(([x, side]) => `<g transform="translate(${x} 22) scale(${side} 1)"><path d="M0 196V20M0 34C-16 34-20 22-20 14M0 34C16 34 20 22 20 14" fill="none" stroke="#33418f" stroke-width="3.5"/>${[[-20, 4], [20, 4], [0, 8]].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="17" fill="#ffe6a8" opacity=".25"/><circle cx="${cx}" cy="${cy}" r="8" fill="#fff3cf" stroke="#33418f" stroke-width="2"/>`).join("")}</g>`).join("") + star(256, 24, 6, "#fff", 'class="twinkle"') + star(384, 66, 5, "#fff") + star(210, 58, 5, "#fff"),
    },
  };
  Object.assign(ERAS, PLACES);

  // ---- The cast of Vanderpump Rules: a favorite gets a neon symbol of their own on the sign, and their lines on the way ----
  // “Quotes” are their own words. The rest are nods to what they're known for. Their faces are cartoons, further down.
  const CAST = {
    lisa: { name: "Lisa", icon: "M-17-7L-9-17H9L17-7 0 17ZM-17-7H17M-6-7L0 17 6-7 0-17Z", line: "Lisa gets you home, darling",
      about: "Restaurants, dogs, swans and a whole lot of pink.",
      ready: "Come along, darling", rides: ["Diamonds and rosé on board", "The dogs ride up front"], missed: "The crown stays on, darling", done: "“Life isn't all diamonds and rosé, but it should be”" },
    ariana: { name: "Ariana", icon: "M-19 7Q0 16 19 7M-12 9V-3C-12-18 12-18 12-3V9M-12 2Q0 7 12 2",
      about: "Roxie in Chicago on Broadway, and co-owner of Something About Her.",
      ready: "Places, everyone", rides: ["Next stop, Broadway", "Front row for Roxie"], missed: "There's always an encore", done: "Take a bow, Roxie" },
    katie: { name: "Katie", icon: "M-17-3C-17-18 17-18 17-3ZM-18 2Q-12 8-6 2 0-3 6 2 12 8 18 2M-17 8H17V11Q17 16 12 16H-12Q-17 16-17 11Z",
      about: "Co-owner of Something About Her, home of the Reese, the Drew and the Meg.",
      ready: "One Reese, to go", rides: ["A Drew for the ride", "A Meg for the transfer"], missed: "Time for another sandwich", done: "There's something about home" },
    scheana: { name: "Scheana", icon: "M9-18A8.5 8.5 0 1 1 8.9-18M-5-7Q2 0 9 0M-6-5L-16 13Q-17 18-12 17L4 1",
      about: "“Good as Gold,” and “It's all happening” on the arm to match.",
      ready: "“It's all happening”", rides: ["Good as Gold", "Rob could hang a TV by the next stop"], missed: "Time to hang a TV", done: "Home, good as gold" },
    lala: { name: "Lala", icon: "M-8 17V3H8V17ZM-5 3V-6H5V3M-5-6V-12L5-18V-6",
      about: "“Give them Lala”: the catchphrase that became a beauty brand.",
      ready: "“Give them Lala”", rides: ["Lipstick on, doors closing", "Give them the window seat"], missed: "Give them another minute", done: "Gave them Lala, got home" },
    james: { name: "James", icon: "M-14 4V-2A14 14 0 0 1 14-2V4M-13 3H-8V16H-13Q-17 16-17 12V7Q-17 3-13 3ZM13 3H8V16H13Q17 16 17 12V7Q17 3 13 3Z",
      about: "From busser to the DJ booth at SUR.",
      ready: "DJ James is in the booth", rides: ["Mixing in your transfer", "Turn it up, doors closing"], missed: "“It's not about the pasta”", done: "Last song of the night" },
    schwartz: { name: "Schwartz", icon: "M-17-4H17V16H-17ZM-17-4L-18-10 14-18 16-12ZM-9-12L-4-7M1-15L6-10",
      about: "Half of TomTom, and a self-declared “mactor” (model and actor).",
      ready: "The mactor is on set", rides: ["Hair straight, life straight", "Saved Schwartz a seat"], missed: "Schwartz is running late too", done: "And that's a wrap" },
    sandoval: { name: "Sandoval", icon: "M-19-2H7Q14-3 18-12V10Q14 1 7 1H-19M-9 1V9Q-9 14-4 14H2Q7 14 7 9V1M-6-2V-10M-1-2V-10M4-2V-10",
      about: "The other half of TomTom, with a trumpet and a band.",
      ready: "Cue the trumpet", rides: ["The Most Extras are on board", "Trumpet solo until the next stop"], missed: "Time for one more solo", done: "That's the final note" },
    jax: { name: "Jax", icon: "M0-18A18 18 0 1 1-.1-18M-5-6L1-10V9M-5 9H7",
      about: "“I'm the number one guy in this group.”",
      ready: "“I'm the number one guy in this group”", rides: ["Number one guy, number one seat", "Still the number one guy"], missed: "Even number one has to wait", done: "Number one guy, home first" },
    brittany: { name: "Brittany", icon: "M-18 3L9-14Q17-8 18 3V15H-18ZM-18 3H18M-8 9A2.5 2.5 0 1 1-8.1 9M6 7A3 3 0 1 1 5.9 7",
      about: "Mamaw's beer cheese, all the way from Kentucky.",
      ready: "Packing Mamaw's beer cheese", rides: ["Beer cheese on board", "Mamaw saved you a seat"], missed: "Time for more beer cheese", done: "Beer cheese is in the fridge" },
    stassi: { name: "Stassi", icon: "M-9-18H9Q13-1 0 1-13-1-9-18ZM0 1V16M-8 17H8M-11-9H11",
      about: "Next Level Basic, and ride or die for SUR's goat cheese balls.",
      ready: "Dressed for National OOTD Day", rides: ["Goat cheese balls for the table", "Next level basic, on time"], missed: "Time for more goat cheese balls", done: "Home, with ranch on the side" },
    kristen: { name: "Kristen", icon: "M-7-15Q0-8 7-15L18-9 14 0 9-2V16H-9V-2L-14 0-18-9Z",
      about: "The James Mae tees, straight off a band's merch table.",
      ready: "James Mae tee, on", rides: ["Vintage tee, window seat", "The band is back together"], missed: "One more song from the band", done: "Home, in a comfy tee" },
    survers: { name: "The new SURvers", icon: "M-19 11H19M-15 10C-15-13 15-13 15 10M0-8V-12M-3-14H3M-9 5C-8-1-5-3-2-4", line: "The new SURvers get you home",
      about: "Venus, Jason, Shayne, Chris, Angelica, Marcus, Audrey, Natalie, Demy and Kim.",
      ready: "Venus has all the gossip", rides: ["DJ Jason is warming up", "Marcus, Kim and Natalie are on board"], missed: "The next shift starts soon", done: "Shift's over, SURvers" },
  };
  for (const [key, star] of Object.entries(CAST)) star.key = key;
  const everyone = Object.values(CAST);
  const favorite = () => CAST[store.get("cast") || STAR]; // none with "everyone"
  const today = () => { const now = new Date(); return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000); };
  const castLine = () => { const star = favorite(); return !star ? "The quickest train home, darling" : `${picture(star.key)}<span>${star.line || `Team ${star.name} gets you home`}</span>`; };

  // Without a favorite, someone else rides along each time: the next ones up, a new row of them every day.
  const alongOn = (ride) => everyone[(today() * 5 + ride) % everyone.length];

  // ---- Their faces, as cartoons: everyone has the same friendly one, with their own hair and something that goes with them.
  const HAIR = { // [behind, in front]
    middle: ["M14 29C11 7 53 7 50 29C50 41 54 50 52 60H12C10 50 14 41 14 29Z", "M32 14.5C24 16 21 24 18.5 38C13 28 15 11 32 10C49 11 51 28 45.5 38C43 24 40 16 32 14.5Z"],
    waves: ["M14 27C10 6 54 6 50 27C56 33 48 39 54 46C59 53 51 57 51 61H13C13 57 5 53 10 46C16 39 8 33 14 27Z", "M28 14C23 18 21 26 18.5 38C12 29 14 10 31 9.5C48 9 52 27 45.5 39C44 28 38 19 28 14Z"],
    big: ["M13 28C7 4 57 4 51 28C57 34 53 42 55 48C57 55 51 57 50 60H14C13 57 7 55 9 48C11 42 7 34 13 28Z", "M25 14C21 20 20 28 18 38C11 27 14 8 31 7.5C50 7 53 27 46 39C45 29 37 21 25 14Z"],
    bob: ["M13.5 29C10 7 54 7 50.5 29C52 38 52 45 49 49C45 51 42 47 42 44H22C22 47 19 51 15 49C12 45 12 38 13.5 29Z", "M36 14C28 17 22 22 18.5 37C12.5 28 15 10 32 9.5C49 10 51.5 28 45.5 37C44 26 41 18 36 14Z"],
    quiff: ["", "M19 29C16.5 21 17 14 25 13C30 5 48 7 46.5 18C47.5 22 46 26 45 29.5C44.5 25 43 22 40.5 20.5C34 22.5 27 22 22.5 20.5C20.5 23 19.5 26 19 29Z"],
    tousled: ["", "M18.5 31C15 22 16.5 14 22 13C24 8 29 10.5 31.5 7.5C35 6.5 39 8 41 11.5C48 12 48.5 23 45.5 31C45 27 44.5 24.5 42.5 21.5C40.5 25 37 21.5 35 24C33 20.5 29.5 25 27 21.5C25 24.5 22.5 22.5 21 23.5C19.5 26 19 28 18.5 31Z"],
    slick: ["", "M19 30C15.5 14 25 8.5 33 8.5C43 8.5 49 16 45 30C44.5 24 43 19.5 38 17.5C32 15.5 26 16.5 23 19.5C20.5 22.5 20 26 19 30Z"],
    short: ["", "M19 29C17 15 25 11 32 11S47 15 45 29C44.5 24 43 21 40.5 20C35 18.5 29 18.5 23.5 20C21 21 19.5 24 19 29Z"],
  };
  const FACES = {
    lisa: { hair: ["big", "#5a3524", "#7d4f35"], top: "#f06aa0", lips: "#c23a5e", more: '<path d="M19.5 40l2 3-2 3.5-2-3.5ZM44.5 40l2 3-2 3.5-2-3.5Z" fill="#fff" stroke="#9fc4e8" stroke-width=".7"/><g transform="translate(50 54) scale(.42)"><path d="M-17-14L-15-28-5-20ZM17-14L15-28 5-20Z" fill="#e3a869"/><circle r="19" fill="#e3a869"/><circle cy="8" r="10" fill="#f9e2c2"/><circle cx="-8" cy="-3" r="3" fill="#2a1a18"/><circle cx="8" cy="-3" r="3" fill="#2a1a18"/><circle cy="4" r="3.5" fill="#2a1a18"/></g>' },
    ariana: { hair: ["waves", "#e9c272", "#f6dc9c"], top: "#1c1a20", lips: "#cf3a52", more: '<path d="M10 20Q32 27 54 20Q53 15.5 46 16.5V9C44-1 20-1 18 9V16.5Q11 15.5 10 20Z" fill="#1c1a20"/><path d="M18 13Q32 18 46 13V16.5Q32 21 18 16.5Z" fill="#c9954e"/>' },
    katie: { hair: ["bob", "#4a2c20", "#6c4431"], top: "#7d9f86", lips: "#b8434f", more: '<circle cx="18.5" cy="42" r="2.6" fill="none" stroke="#e0b256" stroke-width="1.3"/><circle cx="45.5" cy="42" r="2.6" fill="none" stroke="#e0b256" stroke-width="1.3"/>' },
    scheana: { hair: ["middle", "#2b1c1a", "#4a322c"], skin: "#e9b48e", top: "#d9a531", lips: "#d2527a", more: '<g transform="translate(47 47) rotate(24)"><rect x="-2.5" y="4" width="5" height="16" rx="2" fill="#2c2c33"/><circle r="5.5" fill="#d9a531"/><path d="M-5 0H5M-4-3H4M-4 3H4" stroke="#8a6414" stroke-width=".8"/></g>' },
    lala: { hair: ["middle", "#efd9a6", "#fbedca"], top: "#d6336c", lips: "#d3122f", big: true, more: '<circle cx="18.5" cy="43" r="3.2" fill="none" stroke="#e0b256" stroke-width="1.3"/><circle cx="45.5" cy="43" r="3.2" fill="none" stroke="#e0b256" stroke-width="1.3"/>' },
    james: { hair: ["quiff", "#6b4429", "#8f6240"], top: "#2b3a67", man: true, more: '<path d="M16 31V24A16 17 0 0 1 48 24V31" fill="none" stroke="#24242c" stroke-width="3"/><rect x="12.5" y="28" width="7" height="12" rx="3.5" fill="#ff5c9e"/><rect x="44.5" y="28" width="7" height="12" rx="3.5" fill="#ff5c9e"/>' },
    schwartz: { hair: ["tousled", "#8a5d3b", "#ab7d55"], top: "#8fb3d1", man: true, beard: 0.2, more: '<path d="M26 49L32 58L38 49L42 51L36 64H28L22 51Z" fill="#fff" opacity=".9"/>' },
    sandoval: { hair: ["slick", "#2a1e1b", "#4b3832"], top: "#4b2a63", man: true, beard: 0.12, moustache: true, more: '<path d="M12 60l2 1M18 55l1 2M46 55l1 2M52 60l-2 1M24 60l1 1M40 60l-1 1" stroke="#f0d58a" stroke-width="1.6" stroke-linecap="round"/>' },
    jax: { hair: ["short", "#4b3222", "#6b4a35"], top: "#e6d7bd", man: true, beard: 0.42, more: '<path d="M22 50Q32 58 42 50L43 54Q32 62 21 54Z" fill="#d3bf9c"/><path d="M16 57q3 3 0 6M24 59q3 2 0 5M40 59q-3 2 0 5M48 57q-3 3 0 6" fill="none" stroke="#bfa980" stroke-width="1.5"/>' },
    brittany: { hair: ["waves", "#6f4327", "#9c6a43"], top: "#ff9cc3", lips: "#d2527a" },
    stassi: { hair: ["waves", "#dfb469", "#f2d596"], top: "#22202a", lips: "#c2203b", more: '<path d="M4 21C14 15 20 17 21 15C22 3 42 3 43 15C44 17 50 15 60 21C48 27 16 27 4 21Z" fill="#22202a"/><path d="M21 13Q32 17 43 13V16.5Q32 21 21 16.5Z" fill="#8c1d3a"/>' },
    kristen: { hair: ["middle", "#4d2f21", "#7a5038"], top: "#30303a", lips: "#bf5560", more: '<path d="M32 53l1.7 3.5 3.8.5-2.8 2.7.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.7 3.8-.5Z" fill="#f0d58a"/>' },
  };
  function drawFace({ hair: [style, color, shine], skin = "#f6cfb0", top, lips = "#c96a62", big, man, beard, moustache, more = "" }) {
    const [behind, front] = HAIR[style];
    return `<svg class="face" viewBox="0 0 64 64" aria-hidden="true"><path d="${behind}" fill="${color}"/>
      <path d="M8 66C8 54 20 50.5 27 49V42H37V49C44 50.5 56 54 56 66Z" fill="${top}"/><path d="M27 41H37V49C36 53 28 53 27 49Z" fill="${skin}"/><path d="M27 44Q32 49 37 44V46.5Q32 51 27 46.5Z" fill="#0002"/>
      ${man ? `<circle cx="19" cy="32" r="3.4" fill="${skin}"/><circle cx="45" cy="32" r="3.4" fill="${skin}"/>` : ""}
      <path d="M19 27C19 13 45 13 45 27V33C45 ${man ? "43 39 47.5 32 47.5S19 43" : "41 38 47 32 47S19 41"} 19 33Z" fill="${skin}"/>
      ${beard ? `<path d="M19 31C19.5 44 26 47.5 32 47.5S44.5 44 45 31C44 36.5 41 37.5 37.5 37C34.5 36.5 29.5 36.5 26.5 37C23 37.5 20 36.5 19 31Z" fill="${color}" opacity="${beard}"/>` : ""}
      <circle cx="23.5" cy="37.5" r="2.8" fill="#f0788c" opacity=".3"/><circle cx="40.5" cy="37.5" r="2.8" fill="#f0788c" opacity=".3"/>
      <ellipse cx="26.5" cy="32" rx="2" ry="2.4" fill="#2a1d1c"/><ellipse cx="37.5" cy="32" rx="2" ry="2.4" fill="#2a1d1c"/><circle cx="27.2" cy="31.2" r=".7" fill="#fff"/><circle cx="38.2" cy="31.2" r=".7" fill="#fff"/>
      <path d="${man ? "M23 27.2Q26.5 25.5 29.5 27M34.5 27Q37.5 25.5 41 27.2" : "M23.5 27.5Q26.5 25.7 29.3 27.2M34.7 27.2Q37.5 25.7 40.5 27.5M23.8 30.8L22.3 29.8M40.2 30.8L41.7 29.8"}" fill="none" stroke="${man ? color : "#3a2622"}" stroke-width="${man ? 1.7 : 1.1}" stroke-linecap="round"/>
      <path d="M32 33.5Q30.8 36 32.3 36.3" fill="none" stroke="#0003" stroke-width="1" stroke-linecap="round"/>
      <path d="M27.5 39.5Q32 41 36.5 39.5Q35 44 32 44T27.5 39.5Z" fill="#fff" stroke="${lips}" stroke-width="${man ? 0.9 : big ? 2.1 : 1.5}" stroke-linejoin="round"/>
      ${moustache ? `<path d="M26 39.5C27.5 36.5 31 37 32 38.2C33 37 36.5 36.5 38 39.5C35.5 40.3 33.5 39.8 32 39.3C30.5 39.8 28.5 40.3 26 39.5Z" fill="${color}"/>` : ""}
      <path d="${front}" fill="${color}"/><path d="${man ? "M25 15.5Q32 12 39 14.5" : "M20 24Q22 15.5 28 13M44 24Q42.5 16.5 38 13"}" fill="none" stroke="${shine}" stroke-width="1.7" stroke-linecap="round" opacity=".8"/>${more}</svg>`;
  }

  // Whoever it is in a circle: the person's own photo if they've put one in (it never leaves the phone), the cartoon, or a symbol
  const PHOTO = /^data:image\/jpeg;base64,[\w+/=]+$/;
  const photoOf = (key) => { const photo = store.get(`photo.${key}`); return PHOTO.test(photo) ? photo : ""; };
  function picture(key) {
    if (photoOf(key)) return `<img class="face" src="${photoOf(key)}" alt="">`;
    if (FACES[key]) return drawFace(FACES[key]);
    return `<svg class="face symbol" viewBox="-34 -34 68 68" aria-hidden="true"><path d="${CAST[key] ? CAST[key].icon : GLASS}"/></svg>`;
  }
  // The middle of a photo, small enough to keep. A tall one is cut a little higher, where the face usually is.
  function keepPhoto(key, file) {
    return new Promise((done, fail) => {
      const reader = new FileReader(), img = new Image();
      reader.onload = () => { img.src = reader.result; };
      reader.onerror = img.onerror = () => fail(new Error("That picture didn't open. Try another one."));
      img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight), canvas = Object.assign(document.createElement("canvas"), { width: 192, height: 192 });
        canvas.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) * 0.35, side, side, 0, 0, 192, 192);
        store.set(`photo.${key}`, canvas.toDataURL("image/jpeg", 0.85));
        if (photoOf(key)) done();
        else fail(new Error("This phone has no room to keep it."));
      };
      reader.readAsDataURL(file);
    });
  }

  // The two kinds. Each has its own word on top, line under it, and way to say how the trip is going.
  const KINDS = {
    taylor: { name: "Taylor Swift", keys: ["debut", "fearless", "speaknow", "red", "1989", "reputation", "lover", "folklore", "evermore", "midnights", "ttpd", "showgirl"], // as the albums came out
      line: () => "The quickest train home (My Version)", spell: "My bracelet", hint: "A space turns into a heart." },
    vanderpump: { name: "Vanderpump", keys: ["villarosa", "sur", "pump", "tomtom", "dogs", "paris"],
      line: castLine, spell: "My neon sign", hint: "It lights up on top of the app." },
  };
  const KEYS = Object.values(KINDS).flatMap((kind) => kind.keys);
  const kindOf = (key) => Object.keys(KINDS).find((kind) => KINDS[kind].keys.includes(key));
  const MAIN = "sur", STAR = "scheana"; // until someone picks for themselves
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

  // ---- The neon sign, and a round of drinks ----
  const GLASS = "M-17-20H17L2-3V14Q2 16 9 17V19H-9V17Q-2 16-2 14V-3Z";
  function sign(text, { fonts, neon: [tube, core] }) {
    const star = favorite(), symbol = star ? star.icon : GLASS;
    const words = text.toLowerCase().replace(/(^| )\w/g, (c) => c.toUpperCase());
    const layer = (color, letters, line, glass) => `<text text-anchor="middle" font-family="'${fonts[0]}',cursive" font-weight="700" font-size="54" fill="${color}" stroke="${color}" stroke-width="${letters}" stroke-linejoin="round">${words}</text>
      <path d="M-108 27Q-8 9 78 25" fill="none" stroke="${color}" stroke-width="${line}" stroke-linecap="round"/><path d="${symbol}" transform="translate(${star ? "106 30) rotate(8) scale(.86" : "104 31) rotate(12) scale(.74"})" fill="none" stroke="${color}" stroke-width="${glass}" stroke-linecap="round" stroke-linejoin="round"/>`;
    return `<filter id="glow" filterUnits="userSpaceOnUse" x="-220" y="-90" width="440" height="190"><feGaussianBlur stdDeviation="7"/></filter>
      <g transform="translate(320 114)"><g class="neon"><g filter="url(#glow)" opacity=".75">${layer(tube, 9, 11, 9)}</g>${layer(tube, 4.5, 6.5, 5)}${layer(core, 0, 2.4, 1.6)}</g></g>`;
  }
  // Long words get smaller letters, once their font is there
  function fitSign() {
    const neon = document.querySelector("#sky .neon");
    if (!neon) return;
    for (const text of neon.querySelectorAll("text")) {
      text.removeAttribute("transform");
      const wide = text.getComputedTextLength();
      if (wide > 270) text.setAttribute("transform", `scale(${(270 / wide).toFixed(3)})`);
    }
  }
  if (document.fonts) document.fonts.addEventListener("loadingdone", fitSign);

  // drinks: [width, its label, color]
  function round(drinks) {
    const wide = drinks.reduce((sum, [w]) => sum + Math.max(w, 46) + 8, 0);
    const k = Math.min(1, 330 / wide);
    let x = 320 - (wide * k) / 2;
    return `<svg class="round" viewBox="150 0 340 92" aria-hidden="true">${drinks.map(([w, label, fill]) => {
      const room = (Math.max(w, 46) + 8) * k, at = x + room / 2;
      x += room;
      return `<g transform="translate(${at.toFixed(1)} 38) scale(${k.toFixed(3)})"><path d="M-12-13.500H12L0 0Z" transform="scale(1.25 1.2)" fill="${fill}"/><path d="${GLASS}" transform="scale(1.25 1.2)" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M8-30Q15-34 21-28L15-22" fill="none" stroke="${fill}" stroke-width="3" stroke-linecap="round"/><g transform="translate(0 39) scale(.82)">${label}</g></g>`;
    }).join("")}</svg>`;
  }

  // ---- Wearing one ----
  const FONT_KINDS = { "Cormorant Upright": ":wght@700", "IM Fell English": ":ital@1", "Lobster Two": ":ital,wght@1,700", "Cinzel Decorative": ":wght@700" };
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
      <rect width="640" height="${HEIGHT}" fill="url(#skyBlend)"/>${era.art()}${era.neon ? sign(word, era) : bracelet(word, beads())}</svg><p style="color:${era.text}">${KINDS[kindOf(root.dataset.era)].line()}</p>`;
    fitSign();
  }

  // Surprise: a new one every day, and all of that kind before one comes back
  function ofToday() {
    const { keys } = KINDS[store.get("surprise")] || KINDS.taylor;
    return keys[(today() * 5) % keys.length];
  }
  function chosen() {
    if (store.get("surprise")) return ofToday();
    const era = store.get("era");
    return era === PLAIN || KEYS.includes(era) ? era : MAIN;
  }

  function wear(key) {
    const era = ERAS[key];
    if (era) Object.assign(root.dataset, { era: key, kind: kindOf(key) });
    else ["era", "kind"].forEach((name) => delete root.dataset[name]);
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
    let open = root.dataset.kind || kindOf(MAIN);
    const tile = (key) => `<button type="button" data-key="${key}" style="background:linear-gradient(${ERAS[key].tile});color:${ERAS[key].text};font-family:'${ERAS[key].fonts[0]}',cursive">${ERAS[key].name}</button>`;
    box.innerHTML = `<h2>My look</h2>
      <div class="tabs two">${Object.entries(KINDS).map(([kind, { name }]) => `<button type="button" data-open="${kind}">${name}</button>`).join("")}</div>
      <div class="era-grid"></div>
      <label class="check"><input type="checkbox"> Surprise me: a new one every day</label>
      <div class="pane bracelet"><h2></h2>
        <label>Spell anything, up to 12 letters<input type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <p class="hint"></p></div>
      <div class="pane cast"><h2>My favorite</h2>
        <div class="cast-grid">${Object.entries({ everyone: { name: "Everyone" }, ...CAST }).map(([who, { name }]) => `<button type="button" data-cast="${who}">${picture(who)}${name}</button>`).join("")}</div>
        <p class="hint" role="status"></p>
        <div class="own"><label class="btn btn-ghost">Use my own photo<input type="file" accept="image/*"></label> <button type="button" class="link" data-cartoon="yes"></button>
          <p class="hint" role="status"></p></div></div>`;
    const [surprise, spelled, photo] = box.querySelectorAll("input");
    const mark = () => {
      for (const b of box.querySelectorAll("[data-key]")) b.ariaPressed = String(b.dataset.key === (root.dataset.era || PLAIN));
      for (const b of box.querySelectorAll("[data-open]")) b.ariaPressed = String(b.dataset.open === open);
      surprise.checked = Boolean(store.get("surprise")) && root.dataset.kind === open;
      const star = favorite();
      for (const b of box.querySelectorAll("[data-cast]")) b.ariaPressed = String(CAST[b.dataset.cast] === star);
      box.querySelector(".cast").hidden = root.dataset.kind !== "vanderpump";
      box.querySelector(".cast .hint").textContent = star ? star.about : "Someone else rides along each time.";
      box.querySelector(".own").hidden = !star;
      box.querySelector(".own .hint").textContent = "Best with the face in the middle. It stays on this phone.";
      box.querySelector("[data-cartoon]").textContent = star && FACES[star.key] ? "Back to the cartoon" : "Take it off";
      box.querySelector("[data-cartoon]").hidden = !star || !photoOf(star.key);
      const { spell: title, hint } = KINDS[root.dataset.kind || open];
      box.querySelector(".bracelet h2").textContent = title;
      box.querySelector(".bracelet .hint").textContent = hint;
    };
    const show = (kind) => {
      open = kind;
      box.querySelector(".era-grid").innerHTML = `${KINDS[kind].keys.map(tile).join("")}<button type="button" data-key="${PLAIN}">Plain, without a theme</button>`;
      mark();
    };
    const redraw = () => { // everywhere the favorite shows
      drawSky();
      updateCast(document);
      for (const b of box.querySelectorAll("[data-cast]")) b.querySelector(".face").outerHTML = picture(b.dataset.cast);
      mark();
    };
    photo.addEventListener("change", async () => {
      const star = favorite(), [file] = photo.files;
      if (!star || !file) return;
      try {
        await keepPhoto(star.key, file);
        redraw();
      } catch (error) {
        box.querySelector(".own .hint").textContent = error.message;
      }
      photo.value = ""; // so the same one can be picked again
    });
    box.onclick = (event) => {
      const { key, open: kind, cast, cartoon } = (event.target.closest("button") || event.target).dataset;
      if (kind) show(kind);
      if (cast) {
        store.set("cast", cast);
        redraw();
      }
      if (cartoon) {
        store.set(`photo.${favorite().key}`, "");
        redraw();
      }
      if (!key) return;
      store.set("era", key);
      store.set("surprise", "");
      wear(key);
      mark();
    };
    surprise.addEventListener("change", () => {
      store.set("surprise", surprise.checked ? open : "");
      if (!surprise.checked) store.set("era", root.dataset.era); // stays in today's
      wear(chosen());
      mark();
    });
    spelled.value = word;
    spelled.addEventListener("input", () => {
      word = clean(spelled.value);
      store.set("bracelet", word);
      drawSky();
    });
    show(open);
  }

  // ---- On the way ----
  // A song title that fits the moment, or a line for someone of the cast. It only ever adds to the plain words, and eras.css hides
  // it from the plain look. Both are there, so it's right as soon as another look is picked.
  const RIDES = ["Long Story Short", "Begin Again", "State of Grace", "Fearless"]; // the first ride, the second...
  const NODS = { // what isn't about anyone in particular
    "Holy Ground": "Meet me in the SUR alley",
    "Out of the Woods": "Almost at Villa Rosa",
    "Blank Space": "Nobody's at the host stand",
    "Cornelia Street": "Walking the pups",
    "Getaway Car": "Valet, please",
    "I Knew You Were Trouble": "There's drama at SUR",
  };
  function nod(title) { // [line, whose it is, if anyone's]
    const star = favorite(), ride = RIDES.indexOf(title);
    if (NODS[title]) return [NODS[title]];
    if (title === "the 1") return [CAST.jax.ready, CAST.jax]; // who else
    const who = star || (ride >= 0 ? alongOn(ride + 1) : { "...Ready For It?": alongOn(0), "Shake It Off": CAST.james, Daylight: CAST.lisa }[title]);
    if (ride >= 0) return [who.rides[(star ? ride : today()) % who.rides.length], who];
    return [{ "...Ready For It?": who.ready, "Shake It Off": who.missed, Daylight: who.done }[title], who];
  }
  function song(title, tag = "p") {
    const line = Object.assign(document.createElement(tag), { className: "song", ariaHidden: "true" });
    line.innerHTML = '<span class="for-taylor"></span><span class="for-vanderpump"></span>';
    line.firstChild.textContent = `♪ ${title}`;
    line.lastChild.dataset.nod = title;
    updateCast(line);
    return line;
  }
  // Again for what's already on screen, once someone else is the favorite
  function updateCast(box) {
    for (const span of box.querySelectorAll("[data-nod]")) {
      const [line, who] = nod(span.dataset.nod);
      span.innerHTML = who ? `${picture(who.key)} ${line}<small>${who.name}</small>` : `🍸 ${line}`;
    }
    for (const line of box.querySelectorAll("[data-rides]")) {
      const star = favorite();
      const servers = [...new Set(star ? [star] : line.dataset.rides.split("|").map((ride, i) => (ride === "1" ? CAST.jax : alongOn(Math.min(i, RIDES.length - 1) + 1))))];
      const names = servers.map((who) => who.name);
      line.innerHTML = `<span class="servers">${servers.map((who) => picture(who.key)).join("")}</span>${`Today's round, served by ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}`.replace("by The", "by the")}`;
    }
  }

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

  // Home again: a bracelet with a bead for each ride, or a round of drinks. rides: [name, color, text color]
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
    box.innerHTML = `<div class="for-taylor"><svg viewBox="150 0 340 62" aria-hidden="true">${string(made.flatMap((b, i) => (i ? [[22, heartBead(colors[0])], b] : [b])), colors, (x) => 38 - ((x - 320) / 170) ** 2 * 18, (x) => (-36 * (x - 320)) / 170 ** 2)}</svg>
      <p class="hint">Today's bracelet: a bead for every ride</p></div>
      <div class="for-vanderpump">${round(made.map(([wide, bead], i) => [wide, bead, HEX.test(rides[i][1]) ? rides[i][1] : "#5b5b66"]))}
      <p class="hint" data-rides="${rides.map(([name]) => beadText(name)).join("|")}"></p></div>`;
    updateCast(box);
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
  return { drawSky, drawLooks, updateCast, color, mapScheme, song, songFor, madeToday, celebrate };
})();
