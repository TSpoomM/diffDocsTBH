"use client";

import type { ToastProviderProps } from "@heroui/react";

import { Toast as HeroToast, toast } from "@heroui/react";
import { Component, type ReactNode } from "react";

import { describeError } from "@/core/services/client/errorMessage";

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

  /**
   * A failure, with why it happened: `action` is what failed ("บันทึกไม่สำเร็จ"), the description the
   * cause (see describeError). Stays longer than other toasts so there is time to read the cause.
   */
  static error(error: unknown, action: string) {
    const { title, description } = describeError(error, action);
    return toast.danger(title, { description, timeout: 10000 });
  }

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
