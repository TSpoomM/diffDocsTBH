"use client";

import { Label, SearchField as HeroSearchField } from "@heroui/react";
import clsx from "clsx";
import { Component } from "react";

export type SearchFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** Read by screen readers; shown only when `showLabel`. */
  label: string;
  showLabel?: boolean;
  placeholder?: string;
  className?: string;
  isDisabled?: boolean;
};

/** A search box with a clear button; Esc clears it (HeroUI SearchField). */
export class SearchField extends Component<SearchFieldProps> {
  render() {
    const { value, onChange, label, showLabel, placeholder, className, isDisabled } = this.props;
    return (
      <HeroSearchField className={clsx("w-full", className)} value={value} onChange={onChange}
        isDisabled={isDisabled} variant="secondary" fullWidth>
        <Label className={showLabel ? undefined : "sr-only"}>{label}</Label>
        <HeroSearchField.Group>
          <HeroSearchField.SearchIcon />
          <HeroSearchField.Input placeholder={placeholder} />
          <HeroSearchField.ClearButton />
        </HeroSearchField.Group>
      </HeroSearchField>
    );
  }
}
