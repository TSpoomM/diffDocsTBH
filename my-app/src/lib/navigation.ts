import { FileDiff, FlaskConical } from "lucide-react";

export type LanguageMode = "th" | "en";

export const navIcons = {
  "/compare": FileDiff,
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
  main: {
    th: "เมนูหลัก",
    en: "Main",
  },
  tools: {
    th: "เครื่องมือ",
    en: "Tools",
  },
};
