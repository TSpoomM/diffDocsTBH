import type { PageResultModel } from "@/src/core/models/compare/pageResult.model";

export class ReportService {
  toMarkdown(
    mainName: string,
    otherName: string,
    results: PageResultModel[],
  ): string {
    const lines = [
      `# Comparison report`,
      ``,
      `- Main: ${mainName}`,
      `- Compared: ${otherName}`,
      ``,
    ];

    for (const r of results) {
      if (r.differences.length === 0) continue;
      lines.push(`## Page ${r.page}`, ``);
      for (const d of r.differences) {
        if (d.kind === "changed") {
          lines.push(`- Line ${d.line}: "${d.main}" -> "${d.other}"`);
        } else if (d.kind === "missing") {
          lines.push(`- Line ${d.line}: missing in compared file: "${d.main}"`);
        } else {
          lines.push(
            `- After line ${d.line}: extra in compared file: "${d.other}"`,
          );
        }
      }
      lines.push(``);
    }

    return lines.join("\n");
  }
}
