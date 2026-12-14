"use client";

import { Toolbar as HeroToolbar } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type ToolbarProps = {
  "aria-label": string;
  children: ReactNode;
  className?: string;
};

/** A row of related controls; ← → move between them (HeroUI Toolbar). */
export class Toolbar extends Component<ToolbarProps> {
  render() {
    const { children, className } = this.props;
    return <HeroToolbar aria-label={this.props["aria-label"]} className={className}>{children}</HeroToolbar>;
  }
}
