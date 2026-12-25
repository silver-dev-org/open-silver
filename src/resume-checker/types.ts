export type FormState = {
  grade: string;
  red_flags: Array<string>;
  yellow_flags: Array<string>;
};

export type PdfPage = {
  getTextContent: () => Promise<{ items: { str: string }[] }>;
};

export type PageRender = NonNullable<
  NonNullable<Parameters<typeof import("pdf-parse")>[1]>["pagerender"]
>;
