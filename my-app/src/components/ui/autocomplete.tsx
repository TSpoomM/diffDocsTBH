"use client";

import type { AutocompleteProps as HeroAutocompleteProps } from "@heroui/react";

import {
  Autocomplete as HeroAutocomplete,
  Description,
  EmptyState,
  FieldError,
  Label,
  ListBox,
  SearchField,
  useFilter,
} from "@heroui/react";
import { Component, type ReactNode } from "react";

export type AutocompleteOption = {
  description?: ReactNode;
  id: string;
  isDisabled?: boolean;
  label: ReactNode;
  textValue?: string;
};

type Selection = string | number | null;

export type AutocompleteProps = Omit<
  HeroAutocompleteProps<AutocompleteOption, "single">,
  "children" | "items" | "onChange" | "value"
> & {
  description?: ReactNode;
  emptyContent?: ReactNode;
  errorMessage?: ReactNode;
  label?: ReactNode;
  options: AutocompleteOption[];
  searchPlaceholder?: string;
  value?: Selection;
  onChange?: (key: Selection, option: AutocompleteOption | null) => void;
};

type FilterContentProps = {
  emptyContent: ReactNode;
  options: AutocompleteOption[];
  searchLabel: string;
  searchPlaceholder: string;
};

// HeroUI exposes filtering through a hook, so this is the intentionally small
// function adapter around the otherwise class-based public component.
function FilterContent({
  emptyContent,
  options,
  searchLabel,
  searchPlaceholder,
}: FilterContentProps) {
  const { contains } = useFilter({ sensitivity: "base" });

  return (
    <HeroAutocomplete.Filter filter={contains}>
      <SearchField aria-label={searchLabel} variant="secondary">
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder={searchPlaceholder} />
          <SearchField.ClearButton aria-label="Clear search" />
        </SearchField.Group>
      </SearchField>
      <ListBox renderEmptyState={() => <EmptyState>{emptyContent}</EmptyState>}>
        {options.map((option) => (
          <ListBox.Item
            key={option.id}
            id={option.id}
            isDisabled={option.isDisabled}
            textValue={option.textValue ?? String(option.label)}
          >
            <span className="flex flex-col">
              <span>{option.label}</span>
              {option.description ? (
                <span className="text-sm text-muted">{option.description}</span>
              ) : null}
            </span>
            <ListBox.ItemIndicator />
          </ListBox.Item>
        ))}
      </ListBox>
    </HeroAutocomplete.Filter>
  );
}

export class Autocomplete extends Component<AutocompleteProps> {
  private handleChange = (key: Selection) => {
    const option =
      this.props.options.find((item) => item.id === String(key)) ?? null;

    this.props.onChange?.(key, option);
  };

  render() {
    const {
      description,
      emptyContent = "No results found",
      errorMessage,
      label,
      onChange: _onChange,
      options,
      placeholder = "Select an item",
      searchPlaceholder = "Search...",
      value,
      variant = "secondary",
      ...props
    } = this.props;
    const accessibleLabel =
      typeof label === "string" ? label : String(placeholder);

    void _onChange;

    return (
      <HeroAutocomplete<AutocompleteOption, "single">
        aria-label={accessibleLabel}
        items={options as Iterable<AutocompleteOption, "single">}
        placeholder={placeholder}
        value={value}
        variant={variant}
        onChange={this.handleChange}
        {...props}
      >
        {label ? <Label>{label}</Label> : null}
        <HeroAutocomplete.Trigger>
          <HeroAutocomplete.Value />
          <HeroAutocomplete.ClearButton />
          <HeroAutocomplete.Indicator />
        </HeroAutocomplete.Trigger>
        {description ? <Description>{description}</Description> : null}
        {errorMessage ? <FieldError>{errorMessage}</FieldError> : null}
        <HeroAutocomplete.Popover>
          <FilterContent
            emptyContent={emptyContent}
            options={options}
            searchLabel={`${accessibleLabel} search`}
            searchPlaceholder={searchPlaceholder}
          />
        </HeroAutocomplete.Popover>
      </HeroAutocomplete>
    );
  }
}
