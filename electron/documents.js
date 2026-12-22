const path = require("node:path");
const { homedir } = require("node:os");
const { readdir, readFile, stat, realpath } = require("node:fs/promises");
const exec = require("node:util").promisify(require("node:child_process").execFile);

const types = {
  pdf: "pdf", txt: "text", md: "text", csv: "text", log: "text",
  doc: "office", docx: "office", rtf: "office", odt: "office",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
  gif: "image/gif", webp: "image/webp",
};
const normal = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const roots = ["Desktop", "Documents", "Downloads", "Pictures"].map(dir => path.join(homedir(), dir));

async function locate(query) {
  const wanted = normal(query.replace(/\s+dot\s+/gi, "."));
  if (!wanted) return [];
  const found = new Set();
  function consider(file) {
    const { name, base, ext } = path.parse(file);
    if (types[ext.slice(1).toLowerCase()] && [normal(name), normal(base)].includes(wanted)) found.add(file);
  }
  const indexed = await exec("/usr/bin/mdfind", [...roots.flatMap(dir => ["-onlyin", dir]),
    "-0", "-name", query.replace(/\s+dot\s+/gi, ".").split(/[. ]/)[0].replace(/^-+/, "")],
    { timeout: 2500, maxBuffer: 5e6 }).catch(() => null);
  for (const file of indexed?.stdout.split("\0") || []) {
    if (roots.some(dir => file.startsWith(dir + "/")) && !/\/\.|\.app\/|\/node_modules\//.test(file)) consider(file);
  }
  const dirs = [...roots];
  for (let i = 0; i < dirs.length && i < 450; i++) {
    const entries = await readdir(dirs[i], { withFileTypes: true }).catch(() => []);
    for (const item of entries) {
      if (item.name.startsWith(".")) continue;
      const file = path.join(dirs[i], item.name);
      if (item.isFile()) consider(file);
      if (item.isDirectory() && !/\.app$|\.photoslibrary$|^node_modules$|^\.git$/.test(item.name)) dirs.push(file);
    }
  }
  return [...found];
}

async function openDocument(query, window) {
  const files = await locate(query);
  if (!files.length && /^my /i.test(query)) return openDocument(query.slice(3), window);
  if (!files.length) return null;
  if (files.length > 1) return "Several files have that name, sir. Please include the extension or use a unique name.";
  const file = await realpath(files[0]);
  if (!roots.some(root => file.startsWith(root + "/"))) return null;
  const info = await stat(file);
  if (!info.isFile() || info.size > 50 * 1024 * 1024) return "That file is too large for my viewer, sir.";
  let type = types[path.extname(file).slice(1).toLowerCase()];
  let data;
  if (type === "office") {
    data = (await exec("/usr/bin/textutil", ["-convert", "txt", "-stdout", file], { maxBuffer: 8e6, timeout: 10000 })).stdout;
    type = "text";
  } else data = await readFile(file, type === "text" ? "utf8" : null);
  window.webContents.send("document", { name: path.basename(file), type, data });
  window.show();
  return "Here it is, sir.";
}
module.exports = { openDocument, locate };
