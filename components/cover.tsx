import Image from "next/image";
import { AudioLines, FileText } from "lucide-react";
import type { Study } from "../lib/types";

export function studyLink(study: Study) {
  return "#estudo/" + encodeURIComponent(study.id);
}

export function Cover({ study }: { study?: Study }) {
  if (study?.image) return <Image alt="" src={study.image} fill sizes="(max-width: 550px) 50vw, 30vw" />;
  const Icon = study?.audio ? AudioLines : FileText;
  return <span className="cover-fallback"><Icon aria-hidden size={38} strokeWidth={1.25} /></span>;
}
