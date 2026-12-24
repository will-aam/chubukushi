export type Study = {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  tags: string[];
  summary: string;
  notes: string;
  notesPreview?: string;
  hasNotes?: boolean;
  notesLoaded?: boolean;
  audio: string | null;
  date: string;
  cover: string | null;
  published: boolean;
  attachments: Partial<Record<AttachmentKind, { name: string; url: string }>>;
  document?: string | null;
  draftEpisode?: EpisodePlacement;
};

export type EpisodePlacement = { seriesId: string; number: number | null };
export type SavedStudy = Study & { updatedSeries?: StudyCollection };

export type AttachmentKind = "pdf" | "docx";
export type StudyRow = Omit<Study, "document" | "tags" | "attachments" | "draftEpisode" | "notesPreview" | "hasNotes" | "notesLoaded"> & {
  tags: string;
  pdfFile: string | null;
  pdfName: string | null;
  docxFile: string | null;
  docxName: string | null;
  draftSeriesId: string | null;
  draftEpisodeNumber: number | null;
};
export type StudyFields = Pick<StudyRow, "title" | "category" | "summary" | "notes">
  & Partial<Pick<StudyRow, "subcategory" | "tags">>;

export type CollectionKind = "series" | "playlist";

export type StudyCollection = {
  id: string;
  title: string;
  description: string;
  kind: CollectionKind;
  studyIds: string[];
};

export type TaxonomyEntry = { category: string; subcategory: string };
