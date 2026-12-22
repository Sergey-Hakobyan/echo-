const { execFileSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const includes = [path.resolve(process.execPath, "../../include/node"), "/opt/homebrew/include/node", "/usr/local/include/node"];
const headers = includes.find(dir => fs.existsSync(path.join(dir, "node_api.h")));
if (!headers) throw new Error("Install Node.js with N-API headers");
execFileSync("/usr/bin/clang", ["-fobjc-arc", "-fmodules", "-fmodules-cache-path=.runtime/clang",
  "-I", headers, "-framework", "Cocoa", "-framework", "ApplicationServices",
  "-bundle", "-undefined", "dynamic_lookup", "native/chat.m", "-o", "electron/chat.node"], {stdio:"inherit"});
