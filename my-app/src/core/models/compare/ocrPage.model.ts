export type OcrPageModel = {
  page: number;
  text: string;
  confidence: number;
};

export type OcrProgressModel = {
  page: number;
  totalPages: number;
  status: "rendering" | "recognizing";
};
