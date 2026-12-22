const { app, BrowserWindow, ipcMain, shell, session } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");
const entry = path.join(__dirname, "../frontend/dist/index.html");

const { resolveTarget } = require("./launcher");
const assistant = require("./worker");

const { openDocument } = require("./documents");
const { social, cancel } = require("./social");
let memory;
let mainWindow;

function handle(channel, action) {
  ipcMain.handle(channel, (event, input, awake) => {
    if (event.senderFrame?.url !== pathToFileURL(entry).href) throw new Error("Invalid sender");
    if (channel === "listen") {
      if (!(input instanceof Int16Array) || input.length > 320000) throw new Error("Invalid samples");
    } else if (typeof input !== "string" || input.length > 1000) throw new Error("Invalid phrase");
    return action(input, awake === true);
  });
}

handle("listen", pcm => assistant.request("listen", Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString("base64")));
handle("chat", phrase => assistant.request("chat", { text: phrase, facts: memory.context() }));
handle("speak", phrase => assistant.request("speak", phrase));
ipcMain.on("reset", () => { cancel(); assistant.stop(); });
handle("command", async (phrase, awake) => {
  if (/^(?:close|dismiss) (?:the )?(?:document|file|viewer)$/i.test(phrase)) {
    mainWindow.webContents.send("document", null);
    return "Of course, sir.";
  }
  const socialReply = await social(phrase);
  if (socialReply) {
    if (!/\b(message|text|tell|send|saying|chat)\b/i.test(phrase)) memory.record(phrase);
    return socialReply;
  }
  const file = phrase.match(/^open (?:the )?(?:file|document|pdf)(?: called| named)? (.+)$/i)
    || phrase.match(/^open (.+?(?:\.| (?:dot )?)(?:pdf|txt|md|docx?|rtf|odt|csv|png|jpe?g|gif|webp))$/i);
  const target = file ? { missing: true } : await resolveTarget(phrase);
  if (awake || target) {
    const answer = memory.record(phrase);
    if (answer) {
      if (/^(forget|clear|delete)/i.test(phrase)) assistant.stop();
      return answer;
    }
  }
  if (!target && awake) {
    if (/^(?:send|write|text|message|напиши|написать|send a message|open chat|open the chat)$/i.test(phrase)) return "Who did you have in mind?";
    if (/^(?:play|play it|play the video|watch|включи|поставь)$/i.test(phrase)) return "Which video? You can say its title or its number.";
    if (/^(?:open|launch|start|открой)$/i.test(phrase)) return "What would you like me to open?";
    if (/^(?:find|search|search for|look up|найди)$/i.test(phrase)) return "What shall I look for?";
    if (/^(?:do it|that thing|that one|huh|um+|uh+|do the thing|never mind that)$/i.test(phrase)) return "Sorry, which one did you mean?";
  }
  if (!target) return null;
  if (target.missing) {
    const name = file?.[1] || phrase.replace(/^.*?open (?:the )?/i, "");
    return await openDocument(name, mainWindow) || "I couldn't find that name. Try the full file name or web address, sir.";
  }
  if (target.file) {
    const error = await shell.openPath(target.file);
    if (error) return "I couldn't open that application.";
  } else await shell.openExternal(target.url);
  return "Opening " + target.title;
});

function createWindow() {
  const window = new BrowserWindow({
    titleBarStyle: "hiddenInset",
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 600,
    backgroundColor: "#08090b",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = window;
  window.on("closed", () => {
    for (const other of BrowserWindow.getAllWindows()) if (other !== window) other.destroy();
    app.quit();
  });
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.loadFile(entry);
}
app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    callback(permission === "media" && url === pathToFileURL(entry).href);
  });
  memory = require("./memory")(app.getPath("userData"));
  createWindow();
});
app.on("window-all-closed", () => app.quit());
