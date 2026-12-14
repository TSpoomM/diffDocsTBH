"use client";

import { Spinner as HeroSpinner } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type SpinnerProps = {
  size?: "sm" | "md" | "lg" | "xl";
  color?: "accent" | "current" | "danger" | "success" | "warning";
  /** Text beside the spinner, also announced to screen readers. */
  label?: ReactNode;
  className?: string;
};

/** Something is loading (HeroUI Spinner), optionally with a line of text. */
export class Spinner extends Component<SpinnerProps> {
  render() {
    const { size = "sm", color = "current", label, className } = this.props;
    if (!label) return <HeroSpinner aria-label="กำลังโหลด" className={className} color={color} size={size} />;
    return (
      <span role="status" className={clsx("inline-flex items-center gap-2 text-sm text-muted", className)}>
        <HeroSpinner aria-hidden="true" color={color} size={size} />
        {label}
      </span>
    );
  }
}
