const { app, BrowserWindow, shell, systemPreferences } = require("electron");
const { normalize, chatRequest } = require("./phrases");
const { videoRequest, play } = require("./videos");
const native = require("./chat.node");
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const apps = { telegram: "Telegram", whatsapp: "WhatsApp", spotify: "Spotify", youtube: "YouTube" };
const service = "(telegram|телеграм[м]?|whats?\\s*app|ватсап|you\\s*tube|ютуб|spotify|spot\\s*(?:i|a|e)?\\s*(?:fy|fay|fi|five)|spadiffy|spatifay|сп[оа][тд]и[фв][аоы]й)";
function canonical(value) {
  if (/^(?:тел|tel)/i.test(value)) return "telegram";
  if (/^(?:wh|ва)/i.test(value)) return "whatsapp";
  if (/^(?:you|ют)/i.test(value)) return "youtube";
  return "spotify";
}

function parseSocial(input, current) {
  const text = normalize(input);
  const match = pattern => text.match(new RegExp("^" + pattern + "$", "i"));
  let m = match("(?:open(?: up)?|launch|start|go to|switch to|открой|запусти) (?:the )?" + service + "(?: app| please)?");
  if (m) return { type: "open", site: canonical(m[1]) };
  if (match(service) && canonical(text) === "spotify") return {type: "open", site: "spotify"};
  m = match("(?:close|quit|exit|закрой|закрыть)(?: " + service + "| it| this| его| её)?");
  if (m && (m[1] || current)) return { type:"close", site:m[1] ? canonical(m[1]) : current };
  m = match("(?:send|text|tell|message) (?:him|her|them)(?: a message)?(?: saying)?[.:,]? (.+)");
  if (m) return { type:"send", site:current, body:m[1].replace(/^[“"«]|[”"»]$/g,"").trim() };
  if (/^(?:write|message|text|send a message|напиши|написать)$/i.test(text))
    return {type:"clarifyChat", site:current === "whatsapp" ? current : "telegram"};
  const chat = chatRequest(text,current);
  if (chat) return chat;
  if (current === "youtube") {
    const request = videoRequest(text);
    if (request) return {type:"video", site:current, request};
  }
  m = match("(?:search|find|look up) (?:on |in )?" + service + " (?:for )?(.+)");
  if (m) return { type:"search", site:canonical(m[1]), query:m[2] };
  m = match("(?:search(?: for)?|find|look up|play|найди) (.+?) (?:on|in|на) " + service);
  if (m) return { type:"search", site:canonical(m[2]), query:m[1] };
  m = match("(?:search(?: for)?|find|look up|найди) (.+)");
  if (m) return {type:"search", site:current || "youtube", query:m[1]};
  return null;
}

let current, selected, pending, youtube, contactPrompt, choosingUntil = 0;
const ax = (op, site, name, body) => {
  const result = native(JSON.stringify({ op, site, name, body }));
  if (app.commandLine.hasSwitch("echo-check-chat")) console.log("Chat check", op, result);
  return result;
};
const messenger = site => site === "telegram" || site === "whatsapp";
const permission = "Please allow Echo in System Settings, Privacy and Security, Accessibility, then try again.";
function cancel() { contactPrompt = null; choosingUntil = 0; selected = pending = current = null; }

async function video(query) {
  const url = new URL("https://www.youtube.com/");
  if (query) {
    url.pathname = "/results";
    url.searchParams.set("search_query", query);
  }
  if (!youtube) {
    youtube = new BrowserWindow({width:1050,height:740,webPreferences:{
      sandbox:true,contextIsolation:true,nodeIntegration:false,partition:"persist:echo-youtube",
    }});
    youtube.webContents.setWindowOpenHandler(() => ({action:"deny"}));
    youtube.webContents.session.setPermissionRequestHandler((_,__,callback) => callback(false));
    const created = youtube;
    created.on("closed", () => {
      if (youtube !== created) return;
      youtube = null;
      if (current === "youtube") cancel();
    });
  }
  const win = youtube;
  win.show();
  // Chromium can reject loadURL with ERR_ABORTED while YouTube commits its own route.
  const committed = () => {
    if (win.isDestroyed()) return false;
    const actual = new URL(win.webContents.getURL() || "about:blank");
    return actual.hostname === url.hostname && (!query ||
      (actual.pathname === "/results" && actual.searchParams.get("search_query") === query));
  };
  let failed = false;
  win.loadURL(url.href).catch(error => {
    failed = error.code !== "ERR_ABORTED" && error.errno !== -3;
  });
  for (let i=0; i<48 && !win.isDestroyed(); i++) {
    await wait(200);
    if (committed() && !failed) break;
    if (i === 12 && !failed && !win.webContents.isLoadingMainFrame()) {
      win.loadURL(url.href).catch(() => {});
    }
  }
  if (win.isDestroyed()) return "YouTube was closed.";
  if (!committed() || failed) return "I couldn't verify the YouTube page, sir.";
  return query ? "I've opened the YouTube search for " + query + "." : "Opening YouTube";
}

async function openApp(site) {
  if (ax("active",site) !== "active") {
    const error = await shell.openPath("/Applications/" + apps[site] + ".app");
    if (error) return false;
  }
  for (let i=0;i<25;i++) {
    if (ax("active",site) === "active") return true;
    await wait(160);
  }
  return false;
}

async function selectChat(site, name, searchOnly) {
  selected = null;
  if (!messenger(site)) return "Please open Telegram or WhatsApp first.";
  const foreground = await openApp(site);
  if (!systemPreferences.isTrustedAccessibilityClient(app.isPackaged)) {
    return app.isPackaged ? permission : "Please launch Echo from the desktop shortcut to use chat controls.";
  }
  if (!foreground && ax("active",site) === "missing") return "I couldn't open " + apps[site] + ".";
  let status = ax("search",site,name);
  for (let i = 0; status === "retry" && i < 3; i++) {
    await wait(450);
    status = ax(site === "telegram" && i > 0 ? "quick" : "search",site,name);
  }
  if (status !== "ok") return "I couldn't access the search field in " + apps[site] + ".";
  if (searchOnly) return "I've entered your search, sir.";
  async function selectResult() {
    for (const ms of [550, 450, 700, 900]) {
      await wait(ms);
      const result = ax("select",site,name);
      if (result !== "notfound") return result;
    }
    return "notfound";
  }
  status = await selectResult();
  if (status === "notfound" && /^(sasha|саша)$/i.test(name)) {
    name = /^sasha$/i.test(name) ? "Саша" : "Sasha";
    ax("search",site,name);
    status = await selectResult();
  }
  if (status === "ambiguous") return "More than one chat matches. Could you give me the full name?";
  if (status !== "ok") return "I couldn't pick out that chat. How is the name saved?";
  await wait(550);
  if (ax("verify",site,name) !== "ok") return "I couldn't verify the chat header. Nothing will be sent.";
  selected = {site, name, until: Date.now()+120000};
  return null;
}

async function send(body) {
  const chat = selected;
  selected = pending = null;
  if (!chat || chat.until < Date.now() || chat.site !== current || !body || body.length > 500)
    return "Please select the chat by name first, sir.";
  const {site,name} = chat;
  const result = ax("draft",site,name,body);
  if (result !== "ok") return result === "draft" ? "There's already a draft. I left it untouched." : "I couldn't verify the active chat. Nothing was sent.";
  await wait(350);
  if (ax("send",site,name,body) !== "ok") return "I couldn't verify the draft. Please check the chat.";
  await wait(650);
  return ax("check",site,name,body) === "ok" ? "Message submitted, sir." : "Please check the chat. I couldn't verify delivery.";
}

async function social(text) {
  if (pending) {
    const request = pending;
    pending = null;
    if (/^(send it|confirm send|yes,? send it)$/i.test(text) && Date.now()<request.until) return send(request.body);
    selected = null;
    if (/^(cancel|no|stop)$/i.test(text)) return "Cancelled, sir.";
  }
  let intent = parseSocial(text,current);
  if (!intent && contactPrompt && contactPrompt.until > Date.now() &&
      /^[\p{L} -]{2,55}$/u.test(text) && !/^(?:no|cancel|stop|forget it|never mind)$/i.test(text)) {
    intent = chatRequest("message " + text, contactPrompt.site);
  }
  contactPrompt = null;
  if (!intent && current === "youtube" && Date.now() < choosingUntil &&
      !/^(?:open|close|stop|quit|what|how|why|can|tell|remember|forget|start|launch|show|go|switch)\b/i.test(text)) {
    intent = {type:"video", site:current, request:videoRequest(normalize(text),true)};
  }
  choosingUntil = 0;
  if (!intent) return null;
  const {type,site,name,query,body} = intent;
  if (type === "clarifyChat") {
    contactPrompt = {site,until:Date.now()+30000};
    return "Who would you like me to look up?";
  }
  if (type === "video") {
    const reply = await play(youtube,intent.request);
    if (reply.includes("number from the top")) choosingUntil = Date.now()+45000;
    return reply;
  }
  if (type === "send") return send(body);
  if (type === "close") {
    if (current === site) cancel();
    if (site === "youtube") {
      const win = youtube;
      if (win) {
        win.hide();
        setTimeout(() => { if (!win.isDestroyed()) win.destroy(); }, 100);
        youtube = null;
      }
      return "Closing YouTube.";
    }
    const result = ax("close",site);
    return result === "closing" ? "Closing " + apps[site] + "." : result === "missing" ? "It's already closed." : "I couldn't close it.";
  }
  selected = null;
  current = site;
  if (type === "chat" || type === "compose") {
    const issue = await selectChat(site,name,false);
    if (issue) {
      if (issue.endsWith("?")) contactPrompt = {site,until:Date.now()+30000};
      return issue;
    }
    if (type === "chat") return "The chat is open. What would you like to say?";
    pending = {body,until:Date.now()+45000};
    return "To " + name + ". " + body + ". Say send it, or cancel.";
  }
  if (site === "youtube") {
    const reply = await video(query);
    if (query) choosingUntil = Date.now()+90000;
    return reply;
  }
  if (query && messenger(site)) return selectChat(site,query,true);
  if (!await openApp(site)) return "I couldn't open " + apps[site] + ".";
  if (query && site === "spotify") {
    await shell.openExternal("spotify:search:" + encodeURIComponent(query));
    return "Searching Spotify for " + query + ".";
  }
  return "Opening " + apps[site];
}
module.exports = { social, parseSocial, cancel };
