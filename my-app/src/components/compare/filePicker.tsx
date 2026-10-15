"use client";

import { Component, createRef } from "react";
import { CloudUpload, FileText } from "lucide-react";

import { Button, FileInput } from "@/components/ui";
import type { FilePickerProps, FilePickerState } from "@/core/models/compare/filePicker.model";
import { PdfFileSelectionService } from "@/core/services/compare/pdfFileSelection.service";

export class FilePicker extends Component<FilePickerProps, FilePickerState> {
  private readonly inputRef = createRef<HTMLInputElement>();
  private readonly fileSelection = new PdfFileSelectionService();
  private dragDepth = 0;

  state: FilePickerState = { dragging: false, error: "" };

  private chooseFile = () => {
    const input = this.inputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  };

  private acceptFile = (file: File | null) => {
    if (!file) return;
    if (!this.fileSelection.isPdf(file)) {
      this.setState({ error: "กรุณาเลือกไฟล์ PDF" });
      return;
    }
    this.setState({ error: "" });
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

  render() {
    const { label, file, disabled } = this.props;
    const { dragging, error } = this.state;

    return <section className="min-w-0 flex-1" aria-label={label}>
      <h2 className="mb-2 text-sm font-semibold text-foreground">{label}</h2>
      <div onDragEnter={this.dragEnter} onDragOver={this.dragOver}
        onDragLeave={this.dragLeave} onDrop={this.dropFile}>
        <FileInput inputRef={this.inputRef} accept="application/pdf" disabled={disabled}
          tabIndex={-1} aria-label={label} className="sr-only"
          onChange={event => this.acceptFile(event.target.files?.[0] ?? null)} />
        <Button type="button" variant="outline" isDisabled={disabled} onPress={this.chooseFile}
          style={{ height: 176 }}
          className={`flex h-44 w-full min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-5 text-center shadow-none transition-colors ${dragging
            ? "border-accent bg-accent-soft text-accent"
            : file ? "border-accent/50 bg-accent-soft/30 text-accent hover:border-accent hover:bg-accent-soft"
              : "border-separator bg-surface text-muted hover:border-accent hover:bg-accent-soft hover:text-accent"}`}>
          {file ? <FileText size={30} strokeWidth={1.8} aria-hidden="true" /> :
            <CloudUpload size={32} strokeWidth={1.8} aria-hidden="true" />}
          <span className="block max-w-full truncate text-sm font-medium">
            {file ? file.name : "ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์"}
          </span>
          <span className="text-xs opacity-75">{file ? "คลิกเพื่อเปลี่ยนไฟล์ PDF" : "PDF"}</span>
        </Button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </section>;
  }
}
