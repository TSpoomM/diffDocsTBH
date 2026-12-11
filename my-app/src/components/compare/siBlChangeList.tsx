"use client";

import { Component, type ReactNode } from "react";
import type { SiBlChange, SiBlChangeKind } from "@/core/models/compare/siBl.model";

type SiBlChangeListProps = {
  changes: SiBlChange[];
  /** "SI" or "BL ต้นฉบับ": the left document's name. */
  referenceName: string;
};

/** Each kind in a reviewer's words; the first three change what the BL says, the rest only how it is typed. */
const KIND: Record<SiBlChangeKind, { label: string; tone: string; order: number }> = {
  text: { label: "ตัวอักษรต่างกัน", tone: "bg-red-100 text-red-800", order: 0 },
  missing: { label: "BL ไม่มี", tone: "bg-red-100 text-red-800", order: 1 },
  added: { label: "BL มีเกินมา", tone: "bg-amber-100 text-amber-800", order: 2 },
  punctuation: { label: "ต่างแค่เครื่องหมาย . , - :", tone: "bg-surface-secondary text-muted", order: 3 },
  space: { label: "ต่างแค่เว้นวรรค", tone: "bg-surface-secondary text-muted", order: 4 },
  case: { label: "ต่างแค่ตัวพิมพ์เล็ก / ใหญ่", tone: "bg-surface-secondary text-muted", order: 5 },
};

/**
 * Where two texts differ, one place per row: what the SI has, what the BL has, and what kind of
 * difference it is, worst first. Spaces are shown as ␣ when spacing is the difference, since a space
 * cannot be seen otherwise.
 */
export class SiBlChangeList extends Component<SiBlChangeListProps> {
  private static text(text: string, kind: SiBlChangeKind): ReactNode {
    if (!text) return <span className="italic text-muted">(ไม่มี)</span>;
    if (kind === "text" || kind === "missing" || kind === "added") return text;
    return text.split(/( )/).map((part, index) => part === " " ?
      <span key={index} aria-label="เว้นวรรค" className="mx-px rounded-sm bg-sky-100 px-0.5 text-sky-700">␣</span> : part);
  }

  render() {
    const { changes, referenceName } = this.props;
    const sorted = [...changes].sort((a, b) => KIND[a.kind].order - KIND[b.kind].order);
    const serious = changes.filter(change => KIND[change.kind].order <= 2).length;
    return <section aria-label="จุดที่ต่างกัน" className="grid gap-2">
      <p className="text-sm font-medium text-foreground">
        ต่างกัน {changes.length} จุด{serious < changes.length ? <span className="font-normal text-muted">
          {serious ? ` · เนื้อความต่าง ${serious} จุด ที่เหลือต่างแค่การพิมพ์` : " · ต่างแค่การพิมพ์ ไม่ใช่เนื้อความ"}</span> : null}
      </p>
      <ol className="grid gap-1.5">
        {sorted.map((change, index) => <li key={index} className="grid gap-1 rounded-lg bg-surface px-2.5 py-2 ring-1 ring-separator">
          <span className={`w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${KIND[change.kind].tone}`}>{KIND[change.kind].label}</span>
          <span className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 font-mono text-[0.8125rem] leading-5">
            <span className="font-sans text-[11px] font-semibold text-muted">{referenceName}</span>
            <span className="break-words text-red-800">{SiBlChangeList.text(change.si, change.kind)}</span>
            <span className="font-sans text-[11px] font-semibold text-muted">BL</span>
            <span className="break-words text-sky-800">{SiBlChangeList.text(change.bl, change.kind)}</span>
          </span>
        </li>)}
      </ol>
    </section>;
  }
}
