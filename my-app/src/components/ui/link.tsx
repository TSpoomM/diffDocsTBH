"use client";

import type { LinkProps as HeroLinkProps } from "@heroui/react";

import { Link as HeroLink } from "@heroui/react";
import { Component } from "react";

export type LinkProps = Omit<HeroLinkProps, "ref"> & {
  /** Opens in a new tab and says so to screen readers. */
  isExternal?: boolean;
};

/**
 * A link (HeroUI Link). In-app hrefs ("/compare") navigate through Next's router via the
 * RouterProvider in app/providers.tsx, so they keep client-side navigation and the base path.
 */
export class Link extends Component<LinkProps> {
  render() {
    const { isExternal, children, ...props } = this.props;
    return (
      <HeroLink {...props} {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
      </HeroLink>
    );
  }
}
