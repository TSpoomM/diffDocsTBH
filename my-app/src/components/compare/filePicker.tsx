"use client";

import { Component, createRef } from "react";
import { CloudUpload, FileText } from "lucide-react";

import { Button, FileInput, Toast } from "@/components/ui";
import type { FilePickerProps, FilePickerState } from "@/core/models/compare/filePicker.model";
import { PdfFileSelectionService } from "@/core/services/compare/pdfFileSelection.service";

export class FilePicker extends Component<FilePickerProps, FilePickerState> {
  private readonly inputRef = createRef<HTMLInputElement>();
  private readonly fileSelection = new PdfFileSelectionService();
  private dragDepth = 0;

  state: FilePickerState = { dragging: false };

  private chooseFile = () => {
    const input = this.inputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  };

  private acceptFile = (file: File | null) => {
    if (!file) return;
    if (!this.fileSelection.isPdf(file)) {
      Toast.warning("ไฟล์นี้ไม่ใช่ PDF", { description: `“${file.name}” · ระบบรับเฉพาะไฟล์ .pdf กรุณาเลือกใหม่`, timeout: 8000 });
      return;
    }
    this.props.onChange(file);
  };

  private dragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (this.props.disabled) return;
    this.dragDepth++;
    this.setState({ dragging: true });
  };

  private dragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = this.props.disabled ? "none" : "copy";
  };

  private dragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.setState({ dragging: false });
  };

  private dropFile = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    this.dragDepth = 0;
    this.setState({ dragging: false });
    if (!this.props.disabled) this.acceptFile(event.dataTransfer.files[0] ?? null);
  };

  private static size(bytes: number) {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  render() {
    const { label, hint, file, disabled } = this.props;
    const { dragging } = this.state;

    return <section className="min-w-0 flex-1" aria-label={label}>
      <h2 className="mb-2 flex items-baseline gap-2 text-sm font-medium text-foreground">
        {label}{hint && <span className="truncate text-xs font-normal text-muted">{hint}</span>}
      </h2>
      <div onDragEnter={this.dragEnter} onDragOver={this.dragOver}
        onDragLeave={this.dragLeave} onDrop={this.dropFile}>
        <FileInput inputRef={this.inputRef} accept="application/pdf" disabled={disabled}
          tabIndex={-1} aria-label={label} className="sr-only"
          onChange={event => this.acceptFile(event.target.files?.[0] ?? null)} />
        <Button type="button" variant="outline" isDisabled={disabled} onPress={this.chooseFile}
          style={{ height: 152 }}
          className={`flex h-38 w-full min-w-0 flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-5 text-center font-normal shadow-none transition-colors ${dragging
            ? "border-accent bg-accent-soft"
            : file ? "border-solid border-separator bg-surface hover:border-field-border-hover hover:bg-surface-secondary/60"
              : "border-field-border-hover bg-surface-secondary/50 hover:border-accent/60 hover:bg-accent-soft/40"}`}>
          <span aria-hidden="true" className={`grid size-10 place-items-center rounded-lg border ${file || dragging
            ? "border-accent/20 bg-accent-soft text-accent" : "border-separator bg-surface text-muted shadow-[var(--panel-shadow)]"}`}>
            {file ? <FileText size={19} strokeWidth={1.75} /> : <CloudUpload size={19} strokeWidth={1.75} />}
          </span>
          {file ? <span className="grid max-w-full gap-0.5">
            <span className="block max-w-full truncate text-sm font-medium text-foreground">{file.name}</span>
            <span className="text-xs text-muted">{FilePicker.size(file.size)} · คลิกเพื่อเปลี่ยนไฟล์</span>
          </span> : <span className="grid gap-0.5">
            <span className="text-sm text-foreground"><span className="font-medium text-accent">คลิกเพื่อเลือกไฟล์</span> หรือลากมาวาง</span>
            <span className="text-xs text-muted">PDF เท่านั้น</span>
          </span>}
        </Button>
      </div>
    </section>;
  }
}
