"use client";

import type { CardProps as HeroCardProps } from "@heroui/react";

import {
  Card as HeroCard,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

import { borderClassNames, type BorderProps } from "@/lib/borderStyles";

export type CardProps = Omit<HeroCardProps, "children"> &
  BorderProps & {
    actions?: ReactNode;
    children?: ReactNode;
    contentClassName?: string;
    description?: ReactNode;
    footer?: ReactNode;
    title?: ReactNode;
  };

export class Card extends Component<CardProps> {
  render() {
    const {
      actions,
      bordered = true,
      borderColor,
      borderRadius = "lg",
      borderWidth,
      children,
      className,
      contentClassName,
      description,
      footer,
      title,
      ...props
    } = this.props;

    return (
      <HeroCard
        className={clsx(
          borderClassNames({
            bordered,
            borderColor,
            borderRadius,
            borderWidth,
          }),
          className,
        )}
        {...props}
      >
        {title || description ? (
          <CardHeader className="flex-col items-start gap-1">
            {title ? (
              <CardTitle className="text-lg font-semibold">{title}</CardTitle>
            ) : null}
            {description ? (
              <CardDescription>{description}</CardDescription>
            ) : null}
          </CardHeader>
        ) : null}
        {children ? (
          <CardContent
            className={clsx("flex flex-col gap-4", contentClassName)}
          >
            {children}
          </CardContent>
        ) : null}
        {footer || actions ? (
          <CardFooter className="justify-end gap-2">
            {footer}
            {actions}
          </CardFooter>
        ) : null}
      </HeroCard>
    );
  }
}
