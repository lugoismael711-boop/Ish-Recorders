/* Names each of the app's files in index.html with its version, so the copy a phone keeps (sw.js) is never half old, half new. */
const { readFileSync, writeFileSync } = require("fs");
const { createHash } = require("crypto");

exports.stampFiles = (folder) => {
  const page = `${folder}/index.html`;
  const versionOf = (file) => createHash("sha1").update(readFileSync(`${folder}/${file}`)).digest("hex").slice(0, 10);
  writeFileSync(page, readFileSync(page, "utf8").replace(/(src|href)="([\w-]+\.(?:js|css))"/g, (_, attribute, file) => `${attribute}="${file}?v=${versionOf(file)}"`));
};
