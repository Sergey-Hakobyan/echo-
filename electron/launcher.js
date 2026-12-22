const { readdir } = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const execFile = require("node:util").promisify(require("node:child_process").execFile);

const key = name => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const sites = {
  youtube: "youtube.com", google: "google.com", github: "github.com",
  gmail: "mail.google.com", wikipedia: "wikipedia.org", reddit: "reddit.com",
  instagram: "instagram.com", chatgpt: "chatgpt.com", netflix: "netflix.com",
  spotify: "open.spotify.com", twitter: "x.com",
};

async function findApp(name) {
  const roots = ["/Applications", path.join(os.homedir(), "Applications"),
    "/System/Applications", "/System/Library/CoreServices"];
  const matches = [];
  async function visit(dir, depth) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const file = path.join(dir, entry.name);
      if (entry.name.endsWith(".app")) {
        const title = entry.name.slice(0, -4);
        if (key(title) === key(name)) return { title, file };
        if (key(title) === "microsoft" + key(name) || key(title) === "google" + key(name)) {
          matches.push({ title, file });
        }
      } else if (depth && entry.isDirectory()) {
        const match = await visit(file, depth - 1);
        if (match) return match;
      }
    }
  }
  for (const root of roots) {
    const match = await visit(root, 3);
    if (match) return match;
  }
  if (matches.length === 1) return matches[0];
  // Spotlight also knows about applications installed outside Applications.
  const result = await execFile("/usr/bin/mdfind", ["-0", 'kMDItemContentType == "com.apple.application-bundle"'],
    { timeout: 1500 }).catch(() => null);
  const indexed = result?.stdout.split("\0").filter(file =>
    file.endsWith(".app") && !file.includes(".app/") && !file.includes("/.Trash/") &&
    key(path.basename(file, ".app")) === key(name));
  if (indexed?.length === 1) return { title: path.basename(indexed[0], ".app"), file: indexed[0] };
  return null;
}

async function resolveTarget(input) {
  const text = input.replace(/^(Open|open|Launch|launch)(?=[A-Z])/, "$1 ").toLowerCase().trim().replace(/[.!?,]+$/, "")
    .replace(/^(?:(?:hey |hi )?(?:echo|eco|эхо|эко)(?:[, ]+))/i, "");
  const command = text.match(/^(?:(?:could|would|can|will) you |i(?:'d like| want) you to )?(?:please[, ]+)?(?:open(?: up)?|launch|start|bring up|go to|pull up|take me to|switch to|show me|run|открой|запусти)\s+(.+)$/);
  if (!command) return null;
  let name = command[1].replace(/[, ]+(?:for me|please|sir)(?:[, ]+please)?$/, "").trim();
  const website = /^(?:the )?(?:website|site) | (?:website|in (?:my |the )?browser)$/.test(name);
  const appOnly = /^(?:the )?(?:app|application) | (?:app|application)$/.test(name);
  name = name.replace(/^(?:the )?(?:app|application|website|site) /, "")
    .replace(/ (?:app|application|website|in (?:my |the )?browser)$/, "").replace(/^the /,"");
  if (!name || name.length > 120 || /[\\@?#:]/.test(name)) return { missing: true };
  if (["telegram", "whatsapp"].includes(key(name))) return await findApp(name) || { missing: true };
  if (!website) {
    const match = await findApp(name);
    if (match) return match;
  }
  if (appOnly) return { missing: true };
  const spoken = name.replace(/\s+dot\s+/g, ".").replace(/\s+dash\s+/g, "-").replace(/\s+/g, "");
  const host = spoken.includes(".") ? spoken : Object.hasOwn(sites, key(name)) ? sites[key(name)]
    : website ? spoken + ".com" : "";
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return { missing: true };
  return { title: host, url: "https://" + host + "/" };
}

module.exports = { resolveTarget };
