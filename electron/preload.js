const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("echo", {
  listen: pcm => ipcRenderer.invoke("listen", pcm),
  command: (phrase, awake) => ipcRenderer.invoke("command", phrase, awake),
  onDocument: handler => {
    const listener = (_, doc) => handler(doc);
    ipcRenderer.on("document", listener);
    return () => ipcRenderer.removeListener("document", listener);
  },
  chat: phrase => ipcRenderer.invoke("chat", phrase),
  speak: phrase => ipcRenderer.invoke("speak", phrase),
  reset: () => ipcRenderer.send("reset"),
});
