"use client";

import { Component, type ReactNode } from "react";
import clsx from "clsx";
import { Alert as HeroAlert } from "@heroui/react";

export type AlertProps = {
  children: ReactNode;
  className?: string;
  status?: "danger" | "success" | "warning" | "info";
};

export class Alert extends Component<AlertProps> {
  render() {
    const { children, className, status = "info" } = this.props;
    const tone = {
      danger: "border-danger bg-danger-soft text-danger",
      success: "border-success bg-success-soft text-success",
      warning: "border-warning bg-warning-soft text-warning",
      info: "border-separator bg-surface-secondary text-foreground",
    }[status];

    return <HeroAlert status={status === "info" ? "default" : status} role={status === "danger" ? "alert" : "status"}
      className={clsx("rounded-lg border px-4 py-3 text-sm", tone, className)}>{children}</HeroAlert>;
  }
}
