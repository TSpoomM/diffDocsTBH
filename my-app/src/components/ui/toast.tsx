"use client";

import type { ToastProviderProps } from "@heroui/react";

import { Toast as HeroToast, toast } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type ToastStatus =
  "accent" | "danger" | "default" | "success" | "warning";
export type ToastAlert = {
  description?: ReactNode;
  status?: ToastStatus;
  timeout?: number;
  title: ReactNode;
};

export class Toast extends Component<ToastProviderProps> {
  static readonly show = toast;
  static readonly success = toast.success;
  static readonly danger = toast.danger;
  static readonly info = toast.info;
  static readonly warning = toast.warning;

  static alert({ description, status = "accent", timeout, title }: ToastAlert) {
    if (status === "success")
      return toast.success(title, { description, timeout });
    if (status === "warning")
      return toast.warning(title, { description, timeout });
    if (status === "danger")
      return toast.danger(title, { description, timeout });

    return toast(title, { description, timeout, variant: status });
  }

  render() {
    const { placement = "top end", ...props } = this.props;

    return <HeroToast.Provider placement={placement} {...props} />;
  }
}
