"use client";

import { Component, type ReactNode } from "react";
import {
  Card as HeroCard,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@heroui/react";
import type { CardProps as HeroCardProps } from "@heroui/react";
import clsx from "clsx";
import { borderClassNames, type BorderProps } from "@/src/lib/borderStyles";

type ContentAlign = "start" | "center" | "end" | "stretch";
type ContentDirection = "row" | "column";
type ContentJustify = "start" | "center" | "end" | "between";

const contentAlignClass: Record<ContentAlign, string> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
};

const contentDirectionClass: Record<ContentDirection, string> = {
  row: "flex-row",
  column: "flex-col",
};

const contentJustifyClass: Record<ContentJustify, string> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  between: "justify-between",
};

export type CardProps = Omit<HeroCardProps, "children"> &
  BorderProps & {
    children?: ReactNode;
    title?: ReactNode;
    description?: ReactNode;
    footer?: ReactNode;
    actions?: ReactNode;
    contentAlign?: ContentAlign;
    contentClassName?: string;
    contentDirection?: ContentDirection;
    contentJustify?: ContentJustify;
    headerClassName?: string;
    footerClassName?: string;
  };

export class Card extends Component<CardProps> {
  render() {
    const {
      actions,
      bordered,
      borderColor,
      borderRadius = "lg",
      borderWidth,
      children,
      contentAlign = "start",
      className,
      contentClassName,
      contentDirection = "column",
      contentJustify = "start",
      description,
      footer,
      footerClassName,
      headerClassName,
      title,
      ...props
    } = this.props;
    const hasHeader = title || description;
    const hasFooter = footer || actions;

    return (
      <HeroCard
        className={clsx(
          "bg-surface shadow-[0_10px_30px_rgba(15,36,23,0.08)]",
          borderClassNames({ bordered, borderColor, borderRadius, borderWidth }),
          className,
        )}
        {...props}
      >
        {hasHeader ? (
          <CardHeader
            className={clsx("flex-col items-start gap-1", headerClassName)}
          >
            {title ? (
              <CardTitle className="text-3xl font-bold leading-tight">{title}</CardTitle>
            ) : null}
            {description ? (
              <CardDescription className="text-base text-muted">
                {description}
              </CardDescription>
            ) : null}
          </CardHeader>
        ) : null}

        {children ? (
          <CardContent
            className={clsx(
              "flex gap-4",
              contentAlignClass[contentAlign],
              contentDirectionClass[contentDirection],
              contentJustifyClass[contentJustify],
              contentClassName,
            )}
          >
            {children}
          </CardContent>
        ) : null}

        {hasFooter ? (
          <CardFooter className={clsx("justify-end gap-2", footerClassName)}>
            {footer}
            {actions}
          </CardFooter>
        ) : null}
      </HeroCard>
    );
  }
}
