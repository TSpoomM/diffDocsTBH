"use client";

import { Tooltip as HeroTooltip } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type TooltipProps = {
  content: ReactNode;
  children: ReactNode;
  placement?: "top" | "bottom" | "left" | "right";
  delay?: number;
  className?: string;
  triggerClassName?: string;
};

/** A hint shown on hover or keyboard focus (HeroUI Tooltip). The trigger becomes focusable. */
export class Tooltip extends Component<TooltipProps> {
  render() {
    const { content, children, placement = "top", delay = 400, className, triggerClassName } = this.props;
    return (
      <HeroTooltip delay={delay}>
        <HeroTooltip.Trigger className={triggerClassName}>{children}</HeroTooltip.Trigger>
        <HeroTooltip.Content className={className} placement={placement} showArrow>{content}</HeroTooltip.Content>
      </HeroTooltip>
    );
  }
}
