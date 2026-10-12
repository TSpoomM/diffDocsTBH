"use client";

import type {
  InputGroupInputProps,
  InputGroupProps,
  TextFieldProps,
} from "@heroui/react";

import {
  Description,
  FieldError,
  InputGroup,
  InputGroupInput,
  InputGroupPrefix,
  InputGroupSuffix,
  Label,
  TextField,
} from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type InputProps = Omit<TextFieldProps, "children"> & {
  description?: ReactNode;
  errorMessage?: ReactNode;
  inputClassName?: string;
  inputProps?: InputGroupInputProps;
  label?: ReactNode;
  labelClassName?: string;
  placeholder?: string;
  prefix?: ReactNode;
  suffix?: ReactNode;
  wrapperProps?: InputGroupProps;
};

export class Input extends Component<InputProps> {
  render() {
    const {
      className,
      description,
      errorMessage,
      inputClassName,
      inputProps,
      label,
      labelClassName,
      placeholder,
      prefix,
      suffix,
      variant = "secondary",
      wrapperProps,
      ...props
    } = this.props;

    return (
      <TextField className={clsx("flex flex-col gap-2", className)} {...props}>
        {label ? <Label className={labelClassName}>{label}</Label> : null}
        <InputGroup {...wrapperProps} variant={variant}>
          {prefix ? <InputGroupPrefix>{prefix}</InputGroupPrefix> : null}
          <InputGroupInput
            {...inputProps}
            className={clsx(inputClassName, inputProps?.className)}
            placeholder={placeholder}
          />
          {suffix ? <InputGroupSuffix>{suffix}</InputGroupSuffix> : null}
        </InputGroup>
        {description ? <Description>{description}</Description> : null}
        {errorMessage ? <FieldError>{errorMessage}</FieldError> : null}
      </TextField>
    );
  }
}
