"use client";

import type { ToggleButtonProps as HeroToggleButtonProps } from "@heroui/react";

import { ToggleButton as HeroToggleButton } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type ToggleButtonProps = Omit<HeroToggleButtonProps, "children" | "ref"> & {
  children?: ReactNode;
};

/** A button that stays pressed until pressed again (HeroUI ToggleButton). Use `isSelected` + `onChange`. */
export class ToggleButton extends Component<ToggleButtonProps> {
  render() {
    const { children, size = "sm", variant = "ghost", ...props } = this.props;
    return <HeroToggleButton size={size} variant={variant} {...props}>{children}</HeroToggleButton>;
  }
}
