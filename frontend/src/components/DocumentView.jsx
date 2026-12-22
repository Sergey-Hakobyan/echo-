import { useEffect, useRef, useState, useCallback } from "react";
import HandTracker from "./HandTracker/HandTracker";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

function PDF({ data }) {
  const root = useRef(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let task, observer, disposed = false;
    const surface = root.current;
    async function load() {
      const pdf = await import("pdfjs-dist");
      if (disposed) return;
      pdf.GlobalWorkerOptions.workerSrc = workerUrl;
      task = pdf.getDocument({ data: data.slice(), isEvalSupported: false });
      const doc = await task.promise;
      if (disposed) return;
      observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          observer.unobserve(target);
          doc.getPage(Number(target.dataset.page)).then(page => {
            if (disposed) return;
            const viewport = page.getViewport({ scale: 1600 / page.getViewport({ scale: 1 }).width });
            target.width = viewport.width;
            target.height = viewport.height;
            return page.render({ canvasContext: target.getContext("2d"), viewport }).promise;
          }).catch(() => { if (!disposed) setError(true); });
        }
      }, { rootMargin: "600px" });
      for (let i = 1; i <= doc.numPages; i++) {
        const canvas = document.createElement("canvas");
        canvas.dataset.page = i;
        canvas.width = 100;
        canvas.height = 140;
        surface.appendChild(canvas);
        observer.observe(canvas);
      }
    }
    load().catch(() => { if (!disposed) setError(true); });
    return () => {
      disposed = true;
      observer?.disconnect();
      task?.destroy();
      surface.replaceChildren();
    };
  }, [data]);
  return <>{error && <p>Unable to display this PDF.</p>}<div ref={root} /></>;
}

export default function DocumentView({ file, close }) {
  const scroll = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [cameraError, setCameraError] = useState(false);
  const onScroll = useCallback(delta => scroll.current?.scrollBy(0, delta), []);
  const onZoom = useCallback(value => {
    setZoom(last => Math.abs(last - (0.65 + value * 1.85)) < 0.035 ? last : last * 0.7 + (0.65 + value * 1.85) * 0.3);
  }, []);
  const onError = useCallback(() => setCameraError(true), []);
  const image = useRef(null);
  useEffect(() => {
    scroll.current?.scrollTo(0, 0);
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(new Blob([file.data], { type: file.type }));
    image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    const key = e => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  return <section className="document">
    <HandTracker onOpennessChange={onZoom} onScroll={onScroll} onError={onError}/>
    <header>{file.name} · {Math.round(zoom * 100)}% {cameraError && " · Camera unavailable"}
      <button onClick={close} aria-label="Close document">×</button>
    </header>
    <div className="pages" ref={scroll}>
      <article style={{width: 86 * zoom + "%", fontSize: 18 * zoom}}>
        {file.type === "pdf" ? <PDF data={file.data}/> : file.type === "text"
          ? <pre>{file.data}</pre> : <img ref={image} alt={file.name}/>}
      </article>
    </div>
  </section>;
}
