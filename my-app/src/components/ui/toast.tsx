"use client";

import {
  ToastProvider as HeroToastProvider,
  toast,
} from "@heroui/react";
import { Component, type ReactNode } from "react";
import type {
  ToastProps,
  ToastProviderProps,
} from "@heroui/react";
import clsx from "clsx";

export type AppToastProps = ToastProviderProps;
export type ToastAlertStatus = "accent" | "danger" | "default" | "success" | "warning";
export type ToastAlertProps = {
  description?: ReactNode;
  status?: ToastAlertStatus;
  timeout?: number;
  title: ReactNode;
};

export class Toast extends Component<AppToastProps> {
  static readonly toast = toast;
  static readonly success = toast.success;
  static readonly danger = toast.danger;
  static readonly info = toast.info;
  static readonly warning = toast.warning;
  static alert({ description, status = "accent", timeout, title }: ToastAlertProps) {
    if (status === "success") {
      return toast.success(title, { description, timeout });
    }

    if (status === "warning") {
      return toast.warning(title, { description, timeout });
    }

    if (status === "danger") {
      return toast.danger(title, { description, timeout });
    }

    return toast(title, { description, timeout, variant: status });
  }

  render() {
    const { className, placement = "top end", ...props } = this.props;

    return (
      <HeroToastProvider
        className={clsx("border-separator", className)}
        placement={placement}
        {...props}
      />
    );
  }
}

export type { ToastProps, ToastProviderProps };
