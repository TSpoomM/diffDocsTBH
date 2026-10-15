import type { ComparedNames } from "@/core/models/compare/comparePage.model";
import type { SiBlResult } from "@/core/models/compare/siBl.model";

export class SiBlReportService {
  toMarkdown(result: SiBlResult, names: ComparedNames): string {
    const lines = ["# SI → BL comparison", "", `- SI: ${names.main}`, `- BL: ${names.other}`, ""];
    for (const check of result.checks) {
      lines.push(`- **${check.label} — ${check.status}**: SI "${check.expected}" (p. ${check.siPage})` +
        (check.actual ? `; BL "${check.actual}"` : "") +
        (check.blPage ? ` (p. ${check.blPage})` : "") +
        (check.note ? `; ${check.note}` : ""));
    }
    return lines.join("\n");
  }
}
