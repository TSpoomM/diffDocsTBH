"use client";

import type { KbdKey } from "@heroui/react";

import { Kbd as HeroKbd } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type KbdProps = {
  /** A named key ("up", "down", "escape" …), drawn as its symbol with the key's name for screen readers. */
  keyValue?: KbdKey;
  children?: ReactNode;
  className?: string;
};

/** A keyboard key in help text (HeroUI Kbd). */
export class Kbd extends Component<KbdProps> {
  render() {
    const { keyValue, children, className } = this.props;
    return (
      <HeroKbd className={className}>
        {keyValue ? <HeroKbd.Abbr keyValue={keyValue} /> : null}
        {children ? <HeroKbd.Content>{children}</HeroKbd.Content> : null}
      </HeroKbd>
    );
  }
}
