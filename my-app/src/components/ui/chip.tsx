"use client";

import type { ChipProps as HeroChipProps } from "@heroui/react";

import { Chip as HeroChip } from "@heroui/react";
import { Component } from "react";

export type ChipProps = HeroChipProps;

/** A small label (HeroUI Chip), e.g. one ticked heading in a summary. */
export class Chip extends Component<ChipProps> {
  render() {
    const { size = "sm", ...props } = this.props;
    return <HeroChip size={size} {...props} />;
  }
}
