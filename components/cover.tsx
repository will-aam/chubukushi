import Image from "next/image";
import { AudioLines, FileText } from "lucide-react";
import type { Study } from "../lib/types";
import { coverImage, coverPreset } from "../lib/cover-options";

export type CoverVariant = "hero" | "card" | "detail" | "thumb";

const sizesByVariant: Record<CoverVariant, string> = {
  hero: "(max-width: 550px) 100vw, (max-width: 1480px) 77vw, 1140px",
  card: "(max-width: 760px) 48vw, (max-width: 1480px) 30vw, 460px",
  detail: "210px",
  thumb: "48px",
};

export function studyLink(study: Pick<Study, "id">) {
  return "/estudos/" + encodeURIComponent(study.id);
}

export function Cover({ study, backdrop = false, variant }: {
  study?: Study;
  backdrop?: boolean;
  variant?: CoverVariant;
}) {
  const image = coverImage(study?.cover);
  const preset = coverPreset(study?.cover);
  if (image) {
    const resolvedVariant: CoverVariant = variant ?? (backdrop ? "hero" : "card");
    const isHero = resolvedVariant === "hero";
    const isPrivateDraft = Boolean(study && !study.published && !preset);
    const sharedProps = {
      alt: "",
      src: image,
      fill: true,
      sizes: sizesByVariant[resolvedVariant],
      quality: 75,
      className: preset ? "cover-preset" : undefined,
      unoptimized: isPrivateDraft,
      decoding: "async" as const,
    };
    return isHero ? (
      <Image {...sharedProps} alt="" preload fetchPriority="high" />
    ) : (
      <Image {...sharedProps} alt="" loading="lazy" />
    );
  }
  if (backdrop) return null;
  const Icon = study?.audio ? AudioLines : FileText;
  return <span className="cover-fallback"><Icon aria-hidden size={38} strokeWidth={1.25} /></span>;
}
