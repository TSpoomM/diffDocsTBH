"use client";

import Link from "next/link";
import { Component, type ComponentProps } from "react";
import clsx from "clsx";

export type ActionLinkProps = ComponentProps<typeof Link> & {
  variant?: "primary" | "outline";
};

export class ActionLink extends Component<ActionLinkProps> {
  render() {
    const { className, variant = "primary", ...props } = this.props;

    return <Link {...props} className={clsx(
      "inline-flex h-11 items-center gap-2 rounded-lg px-5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
      variant === "primary" ? "bg-accent text-accent-foreground hover:bg-accent-hover" : "border border-separator bg-surface text-foreground hover:bg-surface-secondary",
      className,
    )} />;
  }
}
