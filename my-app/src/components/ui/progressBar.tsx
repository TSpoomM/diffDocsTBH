"use client";

import type { ProgressBarProps as HeroProgressBarProps } from "@heroui/react";

import { Label, ProgressBar as HeroProgressBar } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type ProgressBarProps = Pick<HeroProgressBarProps, "value" | "minValue" | "maxValue" | "color" | "size" | "valueLabel" | "aria-label"> & {
  label?: ReactNode;
  className?: string;
};

/** How far along something is, with an optional label and value (HeroUI ProgressBar). */
export class ProgressBar extends Component<ProgressBarProps> {
  render() {
    const { label, className, size = "sm", ...props } = this.props;
    return (
      <HeroProgressBar className={clsx("grid gap-1.5", className)} size={size} {...props}>
        {label ? <div className="flex items-center justify-between gap-2 text-xs">
          <Label className="font-medium">{label}</Label>
          <HeroProgressBar.Output className="tabular-nums text-muted" />
        </div> : null}
        <HeroProgressBar.Track>
          <HeroProgressBar.Fill />
        </HeroProgressBar.Track>
      </HeroProgressBar>
    );
  }
}
