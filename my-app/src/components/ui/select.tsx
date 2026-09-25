"use client";

import { Component, type Key, type ReactNode } from "react";
import {
  Description,
  FieldError,
  Label,
  ListBox,
  Select as HeroSelect,
} from "@heroui/react";
import type { SelectProps as HeroSelectProps } from "@heroui/react";
import clsx from "clsx";
import { borderClassNames, type BorderProps } from "@/src/lib/borderStyles";

export type SelectOption = {
  id: string;
  description?: ReactNode;
  isDisabled?: boolean;
  label: ReactNode;
  textValue?: string;
};

export type SelectProps = Omit<
  HeroSelectProps<SelectOption, "single">,
  "children" | "items" | "onSelectionChange"
> &
  BorderProps & {
    children?: ReactNode;
    description?: ReactNode;
    emptyContent?: ReactNode;
    errorMessage?: ReactNode;
    itemClassName?: string;
    label?: ReactNode;
    listBoxClassName?: string;
    onSelectionChange?: (key: string, option?: SelectOption) => void;
    options?: SelectOption[];
    popoverClassName?: string;
    triggerClassName?: string;
  };

type SelectState = {
  portalContainer: Element | null;
};

export class Select extends Component<SelectProps, SelectState> {
  state: SelectState = {
    portalContainer: null,
  };

  componentDidMount() {
    this.setState({
      portalContainer: document.getElementById("app-popover-root"),
    });
  }

  private getOptionText(option: SelectOption) {
    return option.textValue ?? String(option.label);
  }

  private handleSelectionChange = (key: Key | null) => {
    if (key === null) {
      return;
    }

    const selectedKey = String(key);
    const selectedOption = this.props.options?.find(
      (option) => option.id === selectedKey,
    );

    this.props.onSelectionChange?.(selectedKey, selectedOption);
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
      emptyContent = "No options",
      errorMessage,
      itemClassName,
      label,
      listBoxClassName,
      onSelectionChange,
      options = [],
      placeholder = "Select an item",
      popoverClassName,
      triggerClassName,
      variant = "secondary",
      ...props
    } = this.props;
    const items = options as Iterable<SelectOption, "single">;

    return (
      <HeroSelect<SelectOption, "single">
        className={clsx("flex flex-col gap-2", className)}
        items={items}
        placeholder={placeholder}
        variant={variant}
        onSelectionChange={this.handleSelectionChange}
        {...props}
      >
        {children ?? (
          <>
            {label ? (
              <Label className="text-base font-medium">{label}</Label>
            ) : null}
            <HeroSelect.Trigger
              className={clsx(
                borderClassNames({
                  bordered,
                  borderColor,
                  borderRadius,
                  borderWidth,
                }),
                triggerClassName,
              )}
            >
              <HeroSelect.Value />
              <HeroSelect.Indicator />
            </HeroSelect.Trigger>
            {description ? (
              <Description className="text-base text-muted">
                {description}
              </Description>
            ) : null}
            {errorMessage ? (
              <FieldError className="text-base text-danger">
                {errorMessage}
              </FieldError>
            ) : null}
            <HeroSelect.Popover
              className={popoverClassName}
              UNSTABLE_portalContainer={this.state.portalContainer ?? undefined}
              children={
                <ListBox
                  className={listBoxClassName}
                  items={options}
                  renderEmptyState={() => emptyContent}
                >
                  {(item) => (
                    <ListBox.Item
                      className={clsx(
                        "items-center justify-between",
                        itemClassName,
                      )}
                      id={item.id}
                      isDisabled={item.isDisabled}
                      textValue={this.getOptionText(item)}
                    >
                      <span className="flex flex-col gap-1">
                        <span className="font-medium">{item.label}</span>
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
              }
            />
          </>
        )}
      </HeroSelect>
    );
  }
}
