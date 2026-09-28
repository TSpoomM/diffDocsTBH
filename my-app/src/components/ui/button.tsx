"use client";

import type { ButtonProps as HeroButtonProps } from "@heroui/react";

import { Button as HeroButton } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

import { borderClassNames, type BorderProps } from "@/lib/borderStyles";

export type ButtonProps = Omit<HeroButtonProps, "children"> &
  BorderProps & {
    children?: ReactNode;
    endContent?: ReactNode;
    startContent?: ReactNode;
  };

export class Button extends Component<ButtonProps> {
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
      variant = "secondary",
      ...props
    } = this.props;

    return (
      <HeroButton
        className={clsx(
          "font-medium",
          borderClassNames({
            bordered,
            borderColor,
            borderRadius,
            borderWidth,
          }),
          className,
        )}
        variant={variant}
        {...props}
      >
        {startContent}
        {children}
        {endContent}
      </HeroButton>
    );
  }
}
