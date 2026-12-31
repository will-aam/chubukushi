import type { Metadata } from "next";
import { cache } from "react";
import { StudyDetail } from "../../../../components/study-detail";
import { isAdmin } from "../../../../lib/admin";
import { resolveStudyCover } from "../../../../lib/cover-options";
import { getStudy } from "../../../../lib/studies";

export const dynamic = "force-dynamic";

const loadStudy = cache(async (id: string) => getStudy(id, await isAdmin()));

function buildDescription(summary: string, notesPreview?: string): string {
  const source = (summary || notesPreview || "Estudo no Chubukushi.").replace(/\s+/g, " ").trim();
  return source.length > 160 ? `${source.slice(0, 157).trimEnd()}…` : source;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const study = await loadStudy(id).catch(() => null);
  if (!study) {
    return {
      title: "Estudo não encontrado",
      robots: { index: false, follow: false },
    };
  }

  const description = buildDescription(study.summary, study.notesPreview);
  const image = study.published ? resolveStudyCover(study.cover).image : null;

  return {
    title: study.title,
    description,
    robots: study.published ? undefined : { index: false, follow: false },
    openGraph: {
      type: "article",
      title: study.title,
      description,
      publishedTime: study.date,
      images: image ? [{ url: image, alt: study.title }] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: study.title,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function StudyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const study = await loadStudy(id).catch(() => null);
  return <StudyDetail studyId={id} initialStudy={study} />;
}
