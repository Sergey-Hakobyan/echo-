const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const path = require("node:path");
const { app } = require("electron");

const project = app.isPackaged ? path.resolve(process.resourcesPath, "../../../..") : path.resolve(__dirname, "..");
const python = path.join(project, ".runtime/bin/python");
let worker;
const queue = [];

function stop() {
  const child = worker;
  worker = null;
  if (child) {
    child.stdin.end();
    if (queue.length) child.kill();
    else {
      const timeout = setTimeout(() => child.kill(), 2500);
      timeout.unref();
      child.once("exit", () => clearTimeout(timeout));
    }
  }
  for (const job of queue.splice(0)) {
    clearTimeout(job.timer);
    job.reject(new Error("Assistant stopped"));
  }
}

function request(type, data) {
  if (!worker) {
    const child = spawn(python, [path.join(__dirname, "assistant.py")], {
      env: { ...process.env, HF_HUB_OFFLINE: "1", TOKENIZERS_PARALLELISM: "false" },
      stdio: ["pipe", "pipe", "inherit"],
    });
    worker = child;
    const end = () => { if (worker === child) stop(); };
    child.on("error", end);
    child.stdin.on("error", end);
    child.on("exit", end);
    createInterface({ input: child.stdout }).on("line", line => {
      if (worker !== child || !queue.length) return;
      const job = queue.shift();
      clearTimeout(job.timer);
      try {
        const result = JSON.parse(line);
        if (result.error) throw new Error(result.error);
        job.resolve(result.value);
      } catch (error) { job.reject(error); }
    });
  }
  return new Promise((resolve, reject) => {
    queue.push({ resolve, reject, timer: setTimeout(stop, 60000) });
    worker.stdin.write(JSON.stringify({ type, data }) + "\n");
  });
}

app.on("before-quit", stop);
module.exports = { request, stop };
