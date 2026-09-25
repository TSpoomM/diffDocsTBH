"use client";

import { Component } from "react";

type FilePickerProps = {
  label: string;
  file: File | null;
  disabled: boolean;
  onChange: (file: File | null) => void;
};

export class FilePicker extends Component<FilePickerProps> {
  render() {
    const { label, file, disabled, onChange } = this.props;

    return (
      <label className="flex flex-1 flex-col gap-2 rounded-xl border border-separator bg-surface p-4">
        <span className="font-semibold">{label}</span>
        <input
          accept="application/pdf"
          className="text-sm"
          disabled={disabled}
          type="file"
          onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        />
        <span className="truncate text-sm text-muted">
          {file ? file.name : "No file selected"}
        </span>
      </label>
    );
  }
}
