"use client";

import { Component, type InputHTMLAttributes } from "react";
import clsx from "clsx";

export type FileInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export class FileInput extends Component<FileInputProps> {
  render() {
    const { className, ...props } = this.props;

    return <input {...props} type="file" className={clsx("text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-accent", className)} />;
  }
}
