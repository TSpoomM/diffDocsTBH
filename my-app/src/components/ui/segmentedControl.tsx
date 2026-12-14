"use client";

import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import clsx from "clsx";
import { Component, type Key, type ReactNode } from "react";

export type SegmentedOption<T extends string> = {
  id: T;
  label: ReactNode;
  /** The option's name for screen readers when `label` is more than text. */
  textValue?: string;
};

export type SegmentedControlProps<T extends string> = {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  "aria-label": string;
  className?: string;
  optionClassName?: string;
};

/** Pick exactly one of a few options laid out side by side (HeroUI ToggleButtonGroup). */
export class SegmentedControl<T extends string> extends Component<SegmentedControlProps<T>> {
  private change = (keys: Set<Key>) => {
    const [first] = keys;
    if (first !== undefined) this.props.onChange(String(first) as T);
  };

  render() {
    const { options, value, className, optionClassName } = this.props;
    return (
      <ToggleButtonGroup aria-label={this.props["aria-label"]} selectionMode="single" disallowEmptySelection
        selectedKeys={new Set([value])} onSelectionChange={this.change} fullWidth isDetached size="sm"
        className={clsx("segmented", className)}>
        {options.map(option => (
          <ToggleButton key={option.id} id={option.id} aria-label={option.textValue} variant="ghost"
            className={clsx("segmented__option", optionClassName)}>
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    );
  }
}
