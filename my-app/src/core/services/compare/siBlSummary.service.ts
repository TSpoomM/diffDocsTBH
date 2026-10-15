import type { SiBlResult, SiBlStatusCounts } from "@/core/models/compare/siBl.model";

export class SiBlSummaryService {
  count(result: SiBlResult): SiBlStatusCounts {
    return result.checks.reduce<SiBlStatusCounts>((counts, check) => {
      counts[check.status]++;
      return counts;
    }, { matched: 0, conflict: 0, missing: 0, review: 0 });
  }
}
