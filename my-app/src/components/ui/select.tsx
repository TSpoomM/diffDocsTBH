"use client";

import type { SelectProps as HeroSelectProps } from "@heroui/react";

import {
  Description,
  FieldError,
  Label,
  ListBox,
  Select as HeroSelect,
} from "@heroui/react";
import { Component, type Key, type ReactNode } from "react";

export type SelectOption = {
  description?: ReactNode;
  id: string;
  isDisabled?: boolean;
  label: ReactNode;
  textValue?: string;
};

export type SelectProps = Omit<
  HeroSelectProps<SelectOption, "single">,
  "children" | "items" | "onSelectionChange"
> & {
  description?: ReactNode;
  emptyContent?: ReactNode;
  errorMessage?: ReactNode;
  label?: ReactNode;
  options: SelectOption[];
  onSelectionChange?: (key: string | null, option: SelectOption | null) => void;
};

export class Select extends Component<SelectProps> {
  private handleSelectionChange = (key: Key | null) => {
    const selectedKey = key === null ? null : String(key);
    const option =
      this.props.options.find((item) => item.id === selectedKey) ?? null;

    this.props.onSelectionChange?.(selectedKey, option);
  };

  render() {
    const {
      description,
      emptyContent = "No options",
      errorMessage,
      label,
      onSelectionChange: _onSelectionChange,
      options,
      placeholder = "Select an item",
      variant = "secondary",
      ...props
    } = this.props;

    void _onSelectionChange;

    return (
      <HeroSelect<SelectOption, "single">
        items={options as Iterable<SelectOption, "single">}
        placeholder={placeholder}
        variant={variant}
        onSelectionChange={this.handleSelectionChange}
        {...props}
      >
        {label ? <Label>{label}</Label> : null}
        <HeroSelect.Trigger>
          {/* The chosen option's label only: its description is for choosing, in the list. */}
          <HeroSelect.Value>
            {({ defaultChildren, isPlaceholder, selectedItems }) => {
              const selected = selectedItems[0] as SelectOption | null | undefined;
              return isPlaceholder || !selected ? defaultChildren : <span className="truncate">{selected.label}</span>;
            }}
          </HeroSelect.Value>
          <HeroSelect.Indicator />
        </HeroSelect.Trigger>
        {description ? <Description>{description}</Description> : null}
        {errorMessage ? <FieldError>{errorMessage}</FieldError> : null}
        <HeroSelect.Popover>
          <ListBox items={options} renderEmptyState={() => emptyContent}>
            {(item) => (
              <ListBox.Item
                id={item.id}
                isDisabled={item.isDisabled}
                textValue={item.textValue ?? String(item.label)}
              >
                <span className="flex flex-col">
                  <span>{item.label}</span>
                  {item.description ? (
                    <span className="text-sm text-muted">
                      {item.description}
                    </span>
                  ) : null}
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            )}
          </ListBox>
        </HeroSelect.Popover>
      </HeroSelect>
    );
  }
}
