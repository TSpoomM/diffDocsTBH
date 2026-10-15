"use client";

import type { InputProps as HeroInputProps } from "@heroui/react";
import { Input as HeroInput } from "@heroui/react";
import { Component, type Ref } from "react";
import clsx from "clsx";

export type FileInputProps = Omit<HeroInputProps, "type"> & {
  inputRef?: Ref<HTMLInputElement>;
};

export class FileInput extends Component<FileInputProps> {
  render() {
    const { className, inputRef, ...props } = this.props;

    return <HeroInput {...props} ref={inputRef} type="file" className={clsx("text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-accent", className)} />;
  }
}
