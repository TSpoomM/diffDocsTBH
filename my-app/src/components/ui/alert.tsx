"use client";

import { Component, type ReactNode } from "react";
import {
  Alert as HeroAlert,
  AlertContent as HeroAlertContent,
  AlertDescription as HeroAlertDescription,
  AlertIndicator as HeroAlertIndicator,
  AlertTitle as HeroAlertTitle,
} from "@heroui/react";
import type { AlertProps as HeroAlertProps } from "@heroui/react";
import clsx from "clsx";
import { borderClassNames, type BorderProps } from "@/src/lib/borderStyles";

export type AlertProps = Omit<HeroAlertProps, "children"> & {
  children?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  title?: ReactNode;
} & BorderProps;

export class Alert extends Component<AlertProps> {
  render() {
    const {
      children,
      bordered,
      borderColor,
      borderRadius = "lg",
      borderWidth,
      className,
      description,
      icon,
      status = "accent",
      title,
      ...props
    } = this.props;

    return (
      <HeroAlert
        className={clsx(
          "items-start",
          borderClassNames({ bordered, borderColor, borderRadius, borderWidth }),
          className,
        )}
        status={status}
        {...props}
      >
        {icon ? <HeroAlertIndicator>{icon}</HeroAlertIndicator> : null}
        <HeroAlertContent className="gap-1">
          {title ? (
            <HeroAlertTitle className="font-semibold">{title}</HeroAlertTitle>
          ) : null}
          {description ? (
            <HeroAlertDescription className="text-sm text-muted">
              {description}
            </HeroAlertDescription>
          ) : null}
          {children}
        </HeroAlertContent>
      </HeroAlert>
    );
  }
}
