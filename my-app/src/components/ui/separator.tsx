"use client";

import { Separator as HeroSeparator } from "@heroui/react";
import { Component } from "react";

export type SeparatorProps = {
  orientation?: "horizontal" | "vertical";
  className?: string;
};

/** A hairline between groups of content (HeroUI Separator). */
export class Separator extends Component<SeparatorProps> {
  render() {
    const { orientation = "horizontal", className } = this.props;
    return <HeroSeparator className={className} orientation={orientation} />;
  }
}
