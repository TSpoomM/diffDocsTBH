"use client";

import { Component, type InputHTMLAttributes, type Ref } from "react";
import clsx from "clsx";

export type FileInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  inputRef?: Ref<HTMLInputElement>;
};

export class FileInput extends Component<FileInputProps> {
  render() {
    const { className, inputRef, ...props } = this.props;

    return <input {...props} ref={inputRef} type="file" className={clsx("text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-accent", className)} />;
  }
}
