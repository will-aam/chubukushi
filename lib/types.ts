export type Study = {
  id: string;
  title: string;
  category: string;
  summary: string;
  notes: string;
  audio: string | null;
  date: string;
  image?: string;
  document?: string | null;
  example?: boolean;
  featured?: boolean;
};

export type StudyRow = Omit<Study, "image" | "document" | "example" | "featured">;
export type StudyFields = Pick<Study, "title" | "category" | "summary" | "notes">;
