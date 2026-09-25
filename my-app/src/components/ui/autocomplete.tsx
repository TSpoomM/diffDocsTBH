"use client";

import { Component, type ReactNode } from "react";
import {
  Autocomplete as HeroAutocomplete,
  EmptyState,
  Label,
  ListBox,
  SearchField,
  Tag,
  TagGroup,
  useFilter,
} from "@heroui/react";
import type { AutocompleteProps as HeroAutocompleteProps } from "@heroui/react";
import clsx from "clsx";
import { borderClassNames, type BorderProps } from "@/src/lib/borderStyles";

export type AutocompleteOption = {
  id: string;
  description?: ReactNode;
  isDisabled?: boolean;
  label: ReactNode;
  textValue?: string;
};

type AutocompleteSelectionMode = "single" | "multiple";
type AutocompleteKey = string | number;

export type AutocompleteProps = Omit<
  HeroAutocompleteProps<AutocompleteOption, AutocompleteSelectionMode>,
  "children" | "items" | "onChange" | "onSelectionChange" | "value"
> &
  BorderProps & {
    children?: ReactNode;
    description?: ReactNode;
    emptyContent?: ReactNode;
    errorMessage?: ReactNode;
    itemClassName?: string;
    label?: ReactNode;
    listBoxClassName?: string;
    onChange?: (keys: AutocompleteKey | AutocompleteKey[] | null) => void;
    onSelectionChange?: (
      keys: AutocompleteKey | AutocompleteKey[] | null,
      options: AutocompleteOption | AutocompleteOption[] | null,
    ) => void;
    options?: AutocompleteOption[];
    popoverClassName?: string;
    searchPlaceholder?: string;
    triggerClassName?: string;
    value?: AutocompleteKey | AutocompleteKey[] | null;
  };

type AutocompleteState = {
  selectedKeys: AutocompleteKey[];
};

type AutocompleteFilterContentProps = {
  emptyContent: ReactNode;
  itemClassName?: string;
  listBoxClassName?: string;
  options: AutocompleteOption[];
  searchLabel: string;
  searchPlaceholder: string;
};

function AutocompleteFilterContent({
  emptyContent,
  itemClassName,
  listBoxClassName,
  options,
  searchLabel,
  searchPlaceholder,
}: AutocompleteFilterContentProps) {
  const { contains } = useFilter({ sensitivity: "base" });

  return (
    <HeroAutocomplete.Filter filter={contains}>
      <SearchField
        aria-label={searchLabel}
        autoFocus
        name="search"
        variant="secondary"
      >
        <SearchField.Group>
          <SearchField.SearchIcon />
          <SearchField.Input placeholder={searchPlaceholder} />
          <SearchField.ClearButton aria-label="Clear search" />
        </SearchField.Group>
      </SearchField>
      <ListBox
        className={listBoxClassName}
        renderEmptyState={() => <EmptyState>{emptyContent}</EmptyState>}
      >
        {options.map((option) => (
          <ListBox.Item
            className={clsx("items-center justify-between", itemClassName)}
            id={option.id}
            isDisabled={option.isDisabled}
            key={option.id}
            textValue={option.textValue ?? String(option.label)}
          >
            <span className="flex flex-col gap-1">
              <span className="font-medium">{option.label}</span>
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

export class Autocomplete extends Component<AutocompleteProps, AutocompleteState> {
  state: AutocompleteState = {
    selectedKeys: this.normalizeKeys(this.props.value),
  };

  componentDidUpdate(prevProps: AutocompleteProps) {
    if (this.props.value !== prevProps.value) {
      this.setState({ selectedKeys: this.normalizeKeys(this.props.value) });
    }
  }

  private normalizeKeys(
    keys: AutocompleteKey | AutocompleteKey[] | null | undefined,
  ): AutocompleteKey[] {
    if (!keys) {
      return [];
    }

    return Array.isArray(keys) ? keys.map((key) => String(key)) : [String(keys)];
  }

  private getOptionText(option: AutocompleteOption) {
    return option.textValue ?? String(option.label);
  }

  private getSelectedValue() {
    const { selectionMode = "single", value } = this.props;
    const selectedKeys = value === undefined ? this.state.selectedKeys : this.normalizeKeys(value);

    return selectionMode === "multiple" ? selectedKeys : selectedKeys[0] ?? null;
  }

  private getSelectedOptions(keys: AutocompleteKey[]) {
    const { options = [] } = this.props;
    const selectedKeys = new Set(keys.map(String));

    return options.filter((option) => selectedKeys.has(option.id));
  }

  private handleChange = (keys: unknown) => {
    const selectedKeys = this.normalizeKeys(
      Array.isArray(keys) ? keys.map((key) => String(key)) : keys ? String(keys) : null,
    );
    const selectedValue =
      this.props.selectionMode === "multiple" ? selectedKeys : selectedKeys[0] ?? null;

    if (this.props.value === undefined) {
      this.setState({ selectedKeys });
    }

    this.props.onChange?.(selectedValue);

    if (this.props.selectionMode === "multiple") {
      this.props.onSelectionChange?.(selectedKeys, this.getSelectedOptions(selectedKeys));
      return;
    }

    const selectedKey = selectedKeys[0] ?? null;
    const selectedOption = selectedKey
      ? this.props.options?.find((option) => option.id === String(selectedKey)) ?? null
      : null;

    this.props.onSelectionChange?.(selectedKey, selectedOption);
  };

  private handleRemoveTags = (keys: Set<unknown>) => {
    const selectedKeys = this.state.selectedKeys.filter((key) => !keys.has(key));

    this.handleChange(selectedKeys);
  };

  private renderValue = ({ defaultChildren, isPlaceholder, state }: any) => {
    if (this.props.selectionMode !== "multiple") {
      return defaultChildren;
    }

    if (isPlaceholder || state.selectedItems.length === 0) {
      return defaultChildren;
    }

    return (
      <TagGroup size="sm" onRemove={this.handleRemoveTags}>
        <TagGroup.List>
          {state.selectedItems.map((item: any) => {
            const option = this.props.options?.find((entry) => entry.id === String(item.key));

            if (!option) {
              return null;
            }

            return (
              <Tag id={option.id} key={option.id}>
                {this.getOptionText(option)}
              </Tag>
            );
          })}
        </TagGroup.List>
      </TagGroup>
    );
  };

  render() {
    const {
      bordered,
      borderColor,
      borderRadius = "lg",
      borderWidth,
      children,
      className,
      description,
      emptyContent = "No results found",
      errorMessage,
      itemClassName,
      label,
      listBoxClassName,
      onChange,
      onSelectionChange,
      options = [],
      placeholder = "Select an item",
      popoverClassName,
      searchPlaceholder = "Search...",
      triggerClassName,
      value,
      variant = "secondary",
      ...props
    } = this.props;
    const items = options as Iterable<AutocompleteOption, AutocompleteSelectionMode>;
    const accessibleLabel =
      typeof label === "string"
        ? label
        : typeof placeholder === "string"
          ? placeholder
          : "Autocomplete";

    return (
      <HeroAutocomplete<AutocompleteOption, AutocompleteSelectionMode>
        aria-label={accessibleLabel}
        className={clsx("flex flex-col gap-2", className)}
        items={items}
        placeholder={placeholder}
        value={this.getSelectedValue()}
        variant={variant}
        onChange={this.handleChange}
        {...props}
      >
        {children ?? (
          <>
            {label ? <Label className="text-base font-medium">{label}</Label> : null}
            <HeroAutocomplete.Trigger
              className={clsx(
                borderClassNames({ bordered, borderColor, borderRadius, borderWidth }),
                triggerClassName,
              )}
            >
              <HeroAutocomplete.Value>{this.renderValue}</HeroAutocomplete.Value>
              <HeroAutocomplete.Indicator />
            </HeroAutocomplete.Trigger>
            {description ? <p className="text-base text-muted">{description}</p> : null}
            {errorMessage ? <p className="text-base text-danger">{errorMessage}</p> : null}
            <HeroAutocomplete.Popover className={popoverClassName}>
              <AutocompleteFilterContent
                emptyContent={emptyContent}
                itemClassName={itemClassName}
                listBoxClassName={listBoxClassName}
                options={options}
                searchLabel={`${accessibleLabel} search`}
                searchPlaceholder={searchPlaceholder}
              />
            </HeroAutocomplete.Popover>
          </>
        )}
      </HeroAutocomplete>
    );
  }
}
