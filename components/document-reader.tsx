"use client";

import { ArrowUpRight, Maximize2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};

export function DocumentReader({ url, title }: { url: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [height, setHeight] = useState<number>();
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    function receive(event: MessageEvent) {
      const element = frame.current;
      if (!element || event.source !== element.contentWindow || event.origin !== "null") return;
      const data = event.data;
      if (data?.type === "chubukushi:height" && typeof data.height === "number"
        && Number.isFinite(data.height) && data.height > 0 && data.height <= 100_000) {
        setHeight(Math.ceil(data.height));
      }
      if (data?.type === "chubukushi:section" && typeof data.offset === "number"
        && Number.isFinite(data.offset) && data.offset >= 0 && data.offset <= element.clientHeight) {
        const searchBottom = document.querySelector(".search")?.getBoundingClientRect().bottom ?? 0;
        window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top + data.offset - searchBottom - 14);
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);

  return (
    <section id="leitura-do-estudo" className="document-reader" aria-labelledby="reader-title" tabIndex={-1}>
      <div className="reader-toolbar">
        <div className="flex min-w-0 items-center gap-2"><Maximize2 size={16} aria-hidden /><h2 id="reader-title">Dossiê completo</h2></div>
        <a href={url} target="_blank" rel="noopener" className="button secondary">
          Abrir em nova aba<ArrowUpRight size={15} aria-hidden />
        </a>
      </div>
      <div className="reader-content" aria-busy={!loaded && !height}>
        {!loaded && !height && <p className="reader-loading" role="status">Carregando documento…</p>}
        {ready && <iframe className="document-frame" ref={frame} title={title} src={url + "?embed=1"}
          sandbox="allow-scripts" data-loading={!loaded && !height} onLoad={() => setLoaded(true)}
          style={height ? { height } : undefined} />}
      </div>
    </section>
  );
}
