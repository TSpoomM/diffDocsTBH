import type { ComparedNames } from "@/core/models/compare/comparePage.model";
import type { SiBlResult } from "@/core/models/compare/siBl.model";
import { SiBlCorrectionService } from "./siBlCorrection.service";

export class SiBlReportService {
  toMarkdown(result: SiBlResult, names: ComparedNames): string {
    const lines = ["# SI → BL comparison", "", `- SI: ${names.main}`, `- BL: ${names.other}`,
      ...(result.rules?.length ? [`- Extra rules: ${result.rules.join("; ")}`] : []), ""];
    for (const check of result.checks) {
      const tick = check.verdict ? (check.verdict === "ok" ? " [x] ถูกต้อง" : " [x] ต้องแก้") :
        check.manual ? (check.reviewed ? " [x] ตรวจแล้ว" : " [ ] ยังไม่ได้ตรวจ") : "";
      lines.push(`- **${check.label} — ${check.status}**${tick}: ` +
        (check.expectedFrom ? `expected "${check.expected}" (${check.expectedFrom})` : `SI "${check.expected}" (p. ${check.siPage})`) +
        (check.actual ? `; BL "${check.actual}"` : "") +
        (check.blPage ? ` (p. ${check.blPage})` : "") +
        (check.note ? `; ${check.note}` : ""));
      if (check.diff?.some(part => part.kind !== "same")) {
        lines.push(`  - diff: ${check.diff.map(part =>
          part.kind === "missing" ? `~~${part.text}~~` : part.kind === "extra" ? `**+${part.text}**` : part.text).join(" ")}`);
      }
    }
    const message = SiBlCorrectionService.message(result.checks);
    if (message) lines.push("", "## Correction request", "", "```", message, "```");
    return lines.join("\n");
  }
}
