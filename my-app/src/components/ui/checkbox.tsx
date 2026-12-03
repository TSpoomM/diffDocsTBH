"use client";

import type { CheckboxProps as HeroCheckboxProps } from "@heroui/react";

import { Checkbox as HeroCheckbox, Label } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type CheckboxProps = Omit<HeroCheckboxProps, "children"> & {
  /** The clickable label next to the box. */
  children?: ReactNode;
};

/** A checkbox with its label (HeroUI Checkbox). Use `isSelected` + `onChange(selected)`. */
export class Checkbox extends Component<CheckboxProps> {
  render() {
    const { children, ...props } = this.props;
    return (
      <HeroCheckbox {...props}>
        <HeroCheckbox.Content>
          <HeroCheckbox.Control>
            <HeroCheckbox.Indicator />
          </HeroCheckbox.Control>
          {children ? <Label>{children}</Label> : null}
        </HeroCheckbox.Content>
      </HeroCheckbox>
    );
  }
}
