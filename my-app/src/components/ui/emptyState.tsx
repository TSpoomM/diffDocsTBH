"use client";

import { EmptyState as HeroEmptyState } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type EmptyStateProps = {
  icon?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

/** What a list or panel shows when it has nothing in it (HeroUI EmptyState). */
export class EmptyState extends Component<EmptyStateProps> {
  render() {
    const { icon, title, description, action, className } = this.props;
    return (
      <HeroEmptyState className={clsx("grid justify-items-center gap-2 px-6 py-10 text-center", className)}>
        {icon ? <span aria-hidden="true" className="text-muted">{icon}</span> : null}
        {title ? <p className="text-sm font-medium text-foreground">{title}</p> : null}
        {description ? <p className="max-w-sm text-sm text-muted">{description}</p> : null}
        {action}
      </HeroEmptyState>
    );
  }
}
