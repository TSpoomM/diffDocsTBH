import { FlaskConical, ScanSearch } from "lucide-react";

export type LanguageMode = "th" | "en";

export const navIcons = {
  "/compare": ScanSearch,
  "/sandbox": FlaskConical,
};

export const navLabels: Record<string, Record<LanguageMode, string>> = {
  "/compare": {
    th: "เปรียบเทียบเอกสาร",
    en: "Compare",
  },
  "/sandbox": {
    th: "ทดลอง",
    en: "Sandbox",
  },
};

export const navGroupLabels: Record<string, Record<LanguageMode, string>> = {
  tools: {
    th: "เครื่องมือ",
    en: "Tools",
  },
};
