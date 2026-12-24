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
  document?: string | null;
};

export type StudyRow = Omit<Study, "document" | "tags"> & { tags: string };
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
