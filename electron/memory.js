const fs = require("node:fs");
const path = require("node:path");

module.exports = function memory(folder) {
  const file = path.join(folder, "memory.json");
  let data = { requests: [], facts: {} };
  if (fs.existsSync(file)) data = JSON.parse(fs.readFileSync(file, "utf8"));
  function save() {
    fs.writeFileSync(file + ".tmp", JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  }
  function record(text) {
    if (/^(forget everything|clear (?:my |your )?(?:history and )?memory|delete my history)$/i.test(text)) {
      data = { requests: [], facts: {} };
      save();
      return "I've cleared your history and saved facts, sir.";
    }
    if (/\b(password|passcode|api key|secret code|credit card|pin code)\b/i.test(text)) return null;
    data.requests.push({ time: Date.now(), text });
    data.requests = data.requests.slice(-500);
    const explicit = text.match(/^remember (?:that )?(.+)$/i);
    const statement = explicit?.[1] || text;
    const fact = statement.match(/^(my (?:name|birthday|home town|favou?rite [a-z]+) is|i (?:live in|work at|work as|prefer|like|love|study|speak)|call me) (.+)$/i);
    if (fact || explicit) {
      const slot = fact?.[1].toLowerCase() || statement.toLowerCase();
      data.facts[slot] = statement.slice(0, 250);
      data.facts = Object.fromEntries(Object.entries(data.facts).slice(-80));
    }
    save();
    if (explicit) return "Noted, sir. I'll remember that.";
    if (/^what (?:do you (?:know|remember) about me|have you remembered)$/i.test(text)) {
      const facts = Object.values(data.facts);
      return facts.length ? "You told me, " + facts.slice(-5).join(". ").slice(0, 650) : "I have no saved facts yet, sir.";
    }
    if (/^what did i (?:just |last )?(?:say|ask)(?: you)?(?: before)?$/i.test(text)) {
      const last = data.requests.at(-2);
      return last ? "You said, " + last.text : "I have no earlier requests, sir.";
    }
    return null;
  }
  return { record, context: () => Object.values(data.facts).slice(-20).join(". ").slice(-1600) };
};
