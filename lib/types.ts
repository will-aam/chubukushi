export type Study = {
  id: string;
  title: string;
  category: string;
  subcategory: string;
  tags: string[];
  summary: string;
  notes: string;
  audio: string | null;
  date: string;
  cover: string | null;
  published: boolean;
  attachments: Partial<Record<AttachmentKind, { name: string; url: string }>>;
  document?: string | null;
};

export type AttachmentKind = "pdf" | "docx";
export type StudyRow = Omit<Study, "document" | "tags" | "attachments"> & {
  tags: string;
  pdfFile: string | null;
  pdfName: string | null;
  docxFile: string | null;
  docxName: string | null;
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
