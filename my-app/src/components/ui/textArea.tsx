"use client";

import type { TextFieldProps } from "@heroui/react";

import { Description, FieldError, Label, TextArea as HeroTextArea, TextField } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type TextAreaProps = Omit<TextFieldProps, "children"> & {
  description?: ReactNode;
  errorMessage?: ReactNode;
  label?: ReactNode;
  placeholder?: string;
  rows?: number;
};

/** A labelled multi-line text field (HeroUI TextField + TextArea), the multi-line twin of Input. */
export class TextArea extends Component<TextAreaProps> {
  render() {
    const { className, description, errorMessage, label, placeholder, rows = 3, ...props } = this.props;
    return (
      <TextField className={clsx("flex flex-col gap-2", className)} {...props}>
        {label ? <Label>{label}</Label> : null}
        {description ? <Description>{description}</Description> : null}
        <HeroTextArea className="resize-y" placeholder={placeholder} rows={rows} variant="secondary" />
        {errorMessage ? <FieldError>{errorMessage}</FieldError> : null}
      </TextField>
    );
  }
}
