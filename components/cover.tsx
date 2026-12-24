import Image from "next/image";
import { AudioLines, FileText } from "lucide-react";
import type { Study } from "../lib/types";
import { coverImage, coverPreset } from "../lib/cover-options";

export function studyLink(study: Pick<Study, "id">) {
  return "/estudos/" + encodeURIComponent(study.id);
}

export function Cover({ study, backdrop = false }: { study?: Study; backdrop?: boolean }) {
  const image = coverImage(study?.cover);
  const preset = coverPreset(study?.cover);
  if (image) return <Image alt="" src={image} fill sizes={backdrop ? "(max-width: 550px) 100vw, 64vw" : "(max-width: 550px) 50vw, 30vw"}
    className={preset ? "cover-preset" : undefined} unoptimized={!preset}
    loading={backdrop ? "eager" : "lazy"} decoding="async" />;
  if (backdrop) return null;
  const Icon = study?.audio ? AudioLines : FileText;
  return <span className="cover-fallback"><Icon aria-hidden size={38} strokeWidth={1.25} /></span>;
}
