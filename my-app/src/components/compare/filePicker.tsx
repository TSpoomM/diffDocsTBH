"use client";

import { Component } from "react";

import { Card, FileInput } from "@/components/ui";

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
          <FileInput
            accept="application/pdf"
            disabled={disabled}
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
