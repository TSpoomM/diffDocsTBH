"use client";

import { Component } from "react";
import type {
  DifferenceKind,
  DifferenceModel,
  PageResultModel,
  WordPartModel,
} from "@/src/core/models/compare/pageResult.model";

type HighlightedTextProps = {
  parts: WordPartModel[];
  tone: "old" | "new";
};

class HighlightedText extends Component<HighlightedTextProps> {
  render() {
    const { parts, tone } = this.props;
    const markClass =
      tone === "old"
        ? "rounded-sm bg-danger/25 px-0.5 text-foreground"
        : "rounded-sm bg-success/25 px-0.5 text-foreground";

    return parts.map((part, index) =>
      part.changed ? (
        <mark key={index} className={markClass}>
          {part.value}
        </mark>
      ) : (
        <span key={index}>{part.value}</span>
      ),
    );
  }
}

const kindLabel: Record<DifferenceKind, string> = {
  changed: "Different",
  missing: "Missing in compared file",
  extra: "Extra in compared file",
};

class DifferenceRow extends Component<{ difference: DifferenceModel }> {
  render() {
    const d = this.props.difference;

    return (
      <li className="rounded-lg border border-separator bg-surface p-3 text-sm">
        <div className="mb-2 flex gap-2 text-xs text-muted">
          <span className="font-semibold">{kindLabel[d.kind]}</span>
          <span>
            {d.kind === "extra" ? `after line ${d.line}` : `line ${d.line}`}
          </span>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          <p className="whitespace-pre-wrap break-words">
            <span className="mr-2 text-xs text-muted">Main</span>
            {d.main ? (
              <HighlightedText parts={d.mainParts} tone="old" />
            ) : (
              <em>—</em>
            )}
          </p>
          <p className="whitespace-pre-wrap break-words">
            <span className="mr-2 text-xs text-muted">Compared</span>
            {d.other ? (
              <HighlightedText parts={d.otherParts} tone="new" />
            ) : (
              <em>—</em>
            )}
          </p>
        </div>
      </li>
    );
  }
}

export class PageDifferences extends Component<{ result: PageResultModel }> {
  render() {
    const { page, differences, mainConfidence, otherConfidence } =
      this.props.result;
    const confidence =
      mainConfidence !== null && otherConfidence !== null
        ? ` · OCR confidence ${Math.round(mainConfidence)}% / ${Math.round(otherConfidence)}%`
        : " · page exists in only one file";

    return (
      <div>
        <h2 className="mb-2 font-semibold">
          Page {page}{" "}
          <span className="text-xs font-normal text-muted">
            {differences.length} difference{differences.length > 1 ? "s" : ""}
            {confidence}
          </span>
        </h2>
        <ul className="flex flex-col gap-2">
          {differences.map((difference, index) => (
            <DifferenceRow key={index} difference={difference} />
          ))}
        </ul>
      </div>
    );
  }
}
