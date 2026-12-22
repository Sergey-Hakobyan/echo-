const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const numbers = [
  "first one первый первое первую один", "second two второй второе вторую два",
  "third three третий третье третью три", "fourth four четвертый четвертое четыре",
  "fifth five пятый пятое пять", "sixth six шестой шестое шесть",
  "seventh seven седьмой седьмое семь", "eighth eight восьмой восьмое восемь",
  "ninth nine девятый девятое девять", "tenth ten десятый десятое десять",
];
const words = s => s.toLowerCase().replaceAll("ё","е").replace(/[^\p{L}\p{N}]+/gu," ").trim();
function videoRequest(text, following = false) {
  const request = text.match(/^(?:play|turn on|start|watch|put on|click(?: on)?|open|включи|поставь|открой|запусти)\s+(.+)/i);
  if (!request && !following) return null;
  const title = (request?.[1] || text).replace(/^the one (?:called|named|titled) /i,"").replace(/^(?:the )?(?:video|clip|result|one|видео|ролик) (?:called |titled |named |под названием )?/i,"")
    .replace(/ (?:on you\s*tube|на ютубе)$/i,"").trim();
  const line = words(title.replace(/that['’]s/i,"that is")).replace(/^(?:the |that |which |is |at |position |number |под номером )+/, "")
    .replace(/ (?:from the top|from above|from top|сверху|по счету)$/, "").replace(/ (?:video|clip|result|one|видео|ролик)$/, "");
  const ordinal = numbers.findIndex(set => set.split(" ").includes(line)) + 1;
  if (ordinal) return { number:ordinal };
  const numeric = line.match(/^(\d{1,3})(?:st|nd|rd|th| й| е)?$/);
  if (numeric) return { number:Number(numeric[1]) };
  if (/^(?:open|открой|start|запусти) /i.test(text) && !/\bvideo\b|ролик|видео/i.test(text)) return null;
  return { title };
}

function choose(rows, request) {
  if ("number" in request) return rows[request.number-1] || null;
  const q = words(request.title);
  if (!q) return null;
  const terms = new Set(q.split(" "));
  const ranked = rows.map(row => {
    const name = words(row.title);
    const hits = [...terms].filter(t => name.split(" ").includes(t)).length;
    const score = name === q ? 2 : (" "+name+" ").includes(" "+q+" ") ? 1.3 : terms.size >= 3 ? hits/terms.size : 0;
    return { row, score };
  }).sort((a,b)=>b.score-a.score);
  if (!ranked.length || ranked[0].score < 0.75) return null;
  if (ranked[1] && ranked[0].score-ranked[1].score < 0.12) return "ambiguous";
  return ranked[0].row;
}

function readResults() {
  if (location.origin !== "https://www.youtube.com" || location.pathname !== "/results") return [];
  const items = [];
  const seen = new Set();
  for (const a of document.querySelectorAll('ytd-video-renderer a#video-title, ytd-search a[href^="/watch?"][id="video-title-link"], ytd-search yt-lockup-view-model h3 a, ytm-video-with-context-renderer a[href^="/watch?"]')) {
    const rect = a.getBoundingClientRect();
    const url = new URL(a.href);
    const id = url.searchParams.get("v");
    const title = (a.getAttribute("title") || a.textContent || "").trim();
    if (!title || !rect.width || !rect.height || !id || seen.has(id) || url.pathname !== "/watch" ||
        url.origin !== location.origin || a.closest("ytd-ad-slot-renderer, ytd-promoted-video-renderer, [hidden], ytd-reel-shelf-renderer")) continue;
    seen.add(id);
    items.push({id,title,top:rect.top,left:rect.left});
  }
  return items.sort((a,b)=>a.top-b.top || a.left-b.left);
}

async function play(win, request) {
  if (!win || win.isDestroyed()) return "What shall I search for on YouTube?";
  const web = win.webContents;
  let rows = [];
  for (let i=0; i<12 && !rows.length; i++) {
    rows = await web.executeJavaScript("(" + readResults.toString() + ")()").catch(()=>[]);
    if (!rows.length) await wait(300);
  }
  if (!rows.length) return "I can't see any video results yet. Shall we try another search?";
  const row = choose(rows,request);
  if (row === "ambiguous") return "A few titles match. Which number from the top?";
  if (!row) return "I couldn't match that one. Which number from the top?";
  if (!/^[\w-]{11}$/.test(row.id)) return "I couldn't identify that video.";
  win.show();
  await web.loadURL("https://www.youtube.com/watch?v="+row.id).catch(()=>{});
  for (let i=0; i<24 && !win.isDestroyed(); i++) {
    const started = await web.executeJavaScript(`(async () => {
      if (location.origin !== "https://www.youtube.com" || new URLSearchParams(location.search).get("v") !== ${JSON.stringify(row.id)}) return false;
      const video = document.querySelector("#movie_player video, video");
      if (!video) return false;
      if (video.paused) video.play().catch(()=>{});
      return !video.paused && video.readyState >= 2;
    })()`, true).catch(()=>false);
    if (started) return "Playing it now, sir.";
    await wait(300);
  }
  return "I opened the video, but couldn't confirm playback.";
}
module.exports = { videoRequest, choose, readResults, play };
