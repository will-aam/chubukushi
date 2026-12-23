export type Study = {
  id: string;
  title: string;
  category: string;
  summary: string;
  notes: string;
  audio: string | null;
  date: string;
  cover: string | null;
  document?: string | null;
};

export type StudyRow = Omit<Study, "document">;
export type StudyFields = Pick<Study, "title" | "category" | "summary" | "notes">;
