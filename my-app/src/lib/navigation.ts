import { FlaskConical, Home, ListChecks, ScanSearch } from "lucide-react";

export type LanguageMode = "th" | "en";

export const navIcons = {
  "/": Home,
  "/compare": ScanSearch,
  "/customers": ListChecks,
  "/sandbox": FlaskConical,
};

export const navLabels: Record<string, Record<LanguageMode, string>> = {
  "/": {
    th: "หน้าแรก",
    en: "Home",
  },
  "/compare": {
    th: "เปรียบเทียบเอกสาร",
    en: "Compare",
  },
  "/customers": {
    th: "รายการตรวจตามลูกค้า",
    en: "Customers",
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
