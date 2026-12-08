"use client";

import { Disclosure as HeroDisclosure } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type DisclosureProps = {
  /** The always-visible trigger text. */
  title: ReactNode;
  children?: ReactNode;
  className?: string;
  triggerClassName?: string;
  /** Controlled open state; leave out to let the disclosure keep its own. */
  isExpanded?: boolean;
  defaultExpanded?: boolean;
  isDisabled?: boolean;
  onExpandedChange?: (isExpanded: boolean) => void;
};

/** A section that opens and closes under its title (HeroUI Disclosure). */
export class Disclosure extends Component<DisclosureProps> {
  render() {
    const { title, children, className, triggerClassName, isExpanded, defaultExpanded, isDisabled, onExpandedChange } = this.props;
    return (
      <HeroDisclosure className={className} defaultExpanded={defaultExpanded} isDisabled={isDisabled}
        isExpanded={isExpanded} onExpandedChange={onExpandedChange}>
        <HeroDisclosure.Heading>
          <HeroDisclosure.Trigger className={clsx("flex items-center gap-1.5 text-sm text-muted hover:text-foreground", triggerClassName)}>
            <HeroDisclosure.Indicator />
            {title}
          </HeroDisclosure.Trigger>
        </HeroDisclosure.Heading>
        <HeroDisclosure.Content>
          <HeroDisclosure.Body className="pt-3">{children}</HeroDisclosure.Body>
        </HeroDisclosure.Content>
      </HeroDisclosure>
    );
  }
}
