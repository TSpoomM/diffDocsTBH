"use client";

import { Component, type ReactNode } from "react";
import { Button as HeroButton, ButtonRoot } from "@heroui/react";
import type { ButtonProps as HeroButtonProps, ButtonRootProps } from "@heroui/react";
import clsx from "clsx";
import { borderClassNames, type BorderProps } from "@/src/lib/borderStyles";

export type ButtonProps = Omit<HeroButtonProps, "children" | "title"> &
  BorderProps & {
  children?: ReactNode;
  endContent?: ReactNode;
  startContent?: ReactNode;
  title?: ReactNode;
};

export class Button extends Component<ButtonProps> {
  static readonly Root = ButtonRoot;

  render() {
    const {
      bordered,
      borderColor,
      borderRadius,
      borderWidth,
      children,
      className,
      endContent,
      startContent,
      title,
      variant = "secondary",
      ...props
    } = this.props;

    return (
      <HeroButton
        className={clsx(
          "text-base font-medium transition-transform",
          bordered || borderColor || borderWidth || borderRadius
            ? borderClassNames({ bordered, borderColor, borderRadius, borderWidth })
            : null,
          className,
        )}
        variant={variant}
        {...props}
      >
        {startContent}
        {children ?? title}
        {endContent}
      </HeroButton>
    );
  }
}

export { ButtonRoot };
export type { ButtonRootProps };
