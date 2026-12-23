"use client";

import { ArrowUpRight, Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function DocumentReader({ url, title }: { url: string; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [height, setHeight] = useState<number>();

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
    setReady(true);
    return () => window.removeEventListener("message", receive);
  }, []);

  return (
    <section className="document-reader" aria-label="Dossiê completo">
      <div className="reader-toolbar">
        <div className="flex min-w-0 items-center gap-2"><Maximize2 size={16} aria-hidden /><h2>Dossiê completo</h2></div>
        <a href={url} target="_blank" rel="noopener" className="button secondary">
          Abrir em nova aba<ArrowUpRight size={15} aria-hidden />
        </a>
      </div>
      <iframe className="document-frame" ref={frame} title={title} src={ready ? url + "?embed=1" : undefined}
        sandbox="allow-scripts" style={height ? { height } : undefined} />
    </section>
  );
}
