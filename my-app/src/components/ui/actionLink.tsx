"use client";

import { buttonVariants } from "@heroui/react";
import clsx from "clsx";
import { Component } from "react";

import { Link, type LinkProps } from "./link";

export type ActionLinkProps = LinkProps & {
  variant?: "primary" | "outline";
  size?: "sm" | "md" | "lg";
};

/** A link that looks like a button (HeroUI Link styled with HeroUI's button variants). */
export class ActionLink extends Component<ActionLinkProps> {
  render() {
    const { className, variant = "primary", size = "md", ...props } = this.props;
    return <Link {...props} className={clsx(buttonVariants({ variant, size }), "no-underline", typeof className === "string" ? className : undefined)} />;
  }
}
