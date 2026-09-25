"use client";

import { useRef, useState } from "react";
import { Button } from "@heroui/react";

import {
  compareDocuments,
  toMarkdownReport,
  type Difference,
  type PageResult,
  type WordPart,
} from "@/lib/compare";
import { createOcrWorker, ocrPdf } from "@/lib/ocr";

const FilePicker = ({
  label,
  file,
  onChange,
  disabled,
}: {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
}) => (
  <label className="flex flex-1 flex-col gap-2 rounded-xl bg-surface shadow-surface p-4">
    <span className="font-semibold">{label}</span>
    <input
      accept="application/pdf"
      className="text-sm"
      disabled={disabled}
      type="file"
      onChange={(e) => onChange(e.target.files?.[0] ?? null)}
    />
    <span className="truncate text-sm text-muted">
      {file ? file.name : "No file selected"}
    </span>
  </label>
);

const Parts = ({ parts, tone }: { parts: WordPart[]; tone: "old" | "new" }) => (
  <>
    {parts.map((p, i) =>
      p.changed ? (
        <mark
          key={i}
          className={
            tone === "old"
              ? "rounded-sm bg-danger/25 px-0.5 text-foreground"
              : "rounded-sm bg-success/25 px-0.5 text-foreground"
          }
        >
          {p.value}
        </mark>
      ) : (
        <span key={i}>{p.value}</span>
      ),
    )}
  </>
);

const KIND_LABEL: Record<Difference["kind"], string> = {
  changed: "Different",
  missing: "Missing in compared file",
  extra: "Extra in compared file",
};

const DiffRow = ({ d }: { d: Difference }) => (
  <li className="rounded-lg border border-separator p-3 text-sm">
    <div className="mb-2 flex gap-2 text-xs text-muted">
      <span className="font-semibold">{KIND_LABEL[d.kind]}</span>
      <span>
        {d.kind === "extra" ? `after line ${d.line}` : `line ${d.line}`}
      </span>
    </div>
    <div className="grid gap-2 md:grid-cols-2">
      <p className="whitespace-pre-wrap break-words">
        <span className="mr-2 text-xs text-muted">Main</span>
        {d.main ? <Parts parts={d.mainParts} tone="old" /> : <em>—</em>}
      </p>
      <p className="whitespace-pre-wrap break-words">
        <span className="mr-2 text-xs text-muted">Compared</span>
        {d.other ? <Parts parts={d.otherParts} tone="new" /> : <em>—</em>}
      </p>
    </div>
  </li>
);

export const DocCompare = () => {
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [otherFile, setOtherFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<PageResult[] | null>(null);
  const names = useRef({ main: "", other: "" });

  const run = async () => {
    if (!mainFile || !otherFile) return;

    setBusy(true);
    setError("");
    setResults(null);
    names.current = { main: mainFile.name, other: otherFile.name };

    let worker: Awaited<ReturnType<typeof createOcrWorker>> | undefined;

    try {
      setStatus("Loading OCR engine…");
      worker = await createOcrWorker();

      const scan = (label: string, file: File) =>
        ocrPdf(worker!, file, (p) =>
          setStatus(`${label}: page ${p.page}/${p.totalPages} (${p.status})`),
        );

      const main = await scan("Main file", mainFile);
      const other = await scan("Compared file", otherFile);

      setResults(compareDocuments(main, other));
      setStatus("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("");
    } finally {
      await worker?.terminate();
      setBusy(false);
    }
  };

  const download = () => {
    if (!results) return;

    const blob = new Blob(
      [toMarkdownReport(names.current.main, names.current.other, results)],
      { type: "text/markdown" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = "comparison-report.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const total = results?.reduce((n, r) => n + r.differences.length, 0) ?? 0;
  const pagesWithDiffs = results?.filter((r) => r.differences.length > 0) ?? [];

  return (
    <section className="flex flex-col gap-6 py-8">
      <div>
        <h1 className="text-2xl font-bold">Compare scanned PDFs</h1>
        <p className="text-muted">
          Runs OCR (English) locally in your browser. Files are never uploaded.
        </p>
      </div>

      <div className="flex flex-col gap-4 md:flex-row">
        <FilePicker
          disabled={busy}
          file={mainFile}
          label="Main file (reference)"
          onChange={setMainFile}
        />
        <FilePicker
          disabled={busy}
          file={otherFile}
          label="File to compare"
          onChange={setOtherFile}
        />
      </div>

      <div className="flex items-center gap-4">
        <Button
          isDisabled={!mainFile || !otherFile || busy}
          onPress={run}
        >
          {busy ? "Working…" : "Compare"}
        </Button>
        {status && <span className="text-sm text-muted">{status}</span>}
        {results && total > 0 && (
          <Button variant="secondary" onPress={download}>
            Download report (.md)
          </Button>
        )}
      </div>

      {error && <p className="text-danger">Error: {error}</p>}

      {results && (
        <div className="flex flex-col gap-4">
          <p className="font-semibold">
            {total === 0
              ? "No differences found."
              : `${total} difference${total > 1 ? "s" : ""} on ${pagesWithDiffs.length} of ${results.length} page${results.length > 1 ? "s" : ""}.`}
          </p>
          <p className="text-xs text-muted">
            Pages are matched by number (page N vs page N). OCR can misread
            characters, so check flagged items against the scans.
          </p>

          {pagesWithDiffs.map((r) => (
            <div key={r.page}>
              <h2 className="mb-2 font-semibold">
                Page {r.page}{" "}
                <span className="text-xs font-normal text-muted">
                  {r.differences.length} difference
                  {r.differences.length > 1 ? "s" : ""}
                  {r.mainConfidence !== null && r.otherConfidence !== null
                    ? ` · OCR confidence ${Math.round(r.mainConfidence)}% / ${Math.round(r.otherConfidence)}%`
                    : " · page exists in only one file"}
                </span>
              </h2>
              <ul className="flex flex-col gap-2">
                {r.differences.map((d, i) => (
                  <DiffRow key={i} d={d} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
