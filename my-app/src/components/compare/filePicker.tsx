"use client";

import { Component } from "react";

import { Card } from "@/components/ui";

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
      <Card bordered className="flex-1" title={label}>
        <label className="flex flex-col gap-2">
          <input
            accept="application/pdf"
            className="text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-accent"
            disabled={disabled}
            type="file"
            onChange={(event) => onChange(event.target.files?.[0] ?? null)}
          />
          <span className="truncate text-sm text-muted">
            {file ? file.name : "ยังไม่ได้เลือกไฟล์"}
          </span>
        </label>
      </Card>
    );
  }
}
