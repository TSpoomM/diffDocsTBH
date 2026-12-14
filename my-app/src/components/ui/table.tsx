"use client";

import { Table as HeroTable } from "@heroui/react";
import clsx from "clsx";
import { Component, type ReactNode } from "react";

export type TableColumn<T> = {
  id: string;
  /** The header text; hidden visually when `hideHeader`, still read by screen readers. */
  label: string;
  hideHeader?: boolean;
  /** This column names the row (the first column, usually). */
  isRowHeader?: boolean;
  className?: string;
  render: (item: T) => ReactNode;
};

export type TableProps<T> = {
  "aria-label": string;
  columns: TableColumn<T>[];
  items: T[];
  getKey: (item: T) => string | number;
  /** Shown in the body when there are no rows (also used while loading). */
  emptyContent?: ReactNode;
  className?: string;
};

/** A data table with a header row (HeroUI Table). */
export class Table<T> extends Component<TableProps<T>> {
  render() {
    const { columns, items, getKey, emptyContent, className } = this.props;
    return (
      <HeroTable className={clsx("w-full", className)}>
        <HeroTable.ScrollContainer>
          <HeroTable.Content aria-label={this.props["aria-label"]} className="w-full text-left text-sm">
            <HeroTable.Header>
              {columns.map(column => (
                <HeroTable.Column key={column.id} id={column.id} isRowHeader={column.isRowHeader} className={column.className}>
                  {column.hideHeader ? <span className="sr-only">{column.label}</span> : column.label}
                </HeroTable.Column>
              ))}
            </HeroTable.Header>
            <HeroTable.Body renderEmptyState={() => emptyContent ?? null}>
              {items.map(item => (
                <HeroTable.Row key={getKey(item)} id={getKey(item)}>
                  {columns.map(column => (
                    <HeroTable.Cell key={column.id} className={column.className}>{column.render(item)}</HeroTable.Cell>
                  ))}
                </HeroTable.Row>
              ))}
            </HeroTable.Body>
          </HeroTable.Content>
        </HeroTable.ScrollContainer>
      </HeroTable>
    );
  }
}
