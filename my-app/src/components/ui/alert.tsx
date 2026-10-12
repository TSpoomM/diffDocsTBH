"use client";

import { Component, type ReactNode } from "react";
import clsx from "clsx";

export type AlertProps = {
  children: ReactNode;
  className?: string;
  status?: "danger" | "success" | "info";
};

export class Alert extends Component<AlertProps> {
  render() {
    const { children, className, status = "info" } = this.props;
    const tone = {
      danger: "border-danger bg-danger-soft text-danger",
      success: "border-success bg-success-soft text-success",
      info: "border-separator bg-surface-secondary text-foreground",
    }[status];

    return (
      <p className={clsx("rounded-lg border px-4 py-3 text-sm", tone, className)} role={status === "danger" ? "alert" : "status"}>
        {children}
      </p>
    );
  }
}
