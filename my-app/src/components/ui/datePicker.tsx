"use client";

import type { DateValue } from "react-aria-components";

import {
  Calendar,
  DateField,
  DatePicker as HeroDatePicker,
  Description,
  FieldError,
  Label,
} from "@heroui/react";
import { Component, type ReactNode } from "react";

export type DatePickerProps = {
  className?: string;
  defaultValue?: DateValue | null;
  description?: ReactNode;
  errorMessage?: ReactNode;
  isDisabled?: boolean;
  isInvalid?: boolean;
  isRequired?: boolean;
  label?: ReactNode;
  maxValue?: DateValue | null;
  minValue?: DateValue | null;
  name?: string;
  value?: DateValue | null;
  onChange?: (value: DateValue | null) => void;
};

export class DatePicker extends Component<DatePickerProps> {
  render() {
    const { description, errorMessage, label, ...props } = this.props;
    const calendarLabel = typeof label === "string" ? label : "Choose date";

    return (
      <HeroDatePicker {...props}>
        {label ? <Label>{label}</Label> : null}
        <DateField.Group fullWidth>
          <DateField.Input>
            {(segment) => <DateField.Segment segment={segment} />}
          </DateField.Input>
          <DateField.Suffix>
            <HeroDatePicker.Trigger>
              <HeroDatePicker.TriggerIndicator />
            </HeroDatePicker.Trigger>
          </DateField.Suffix>
        </DateField.Group>
        {description ? <Description>{description}</Description> : null}
        {errorMessage ? <FieldError>{errorMessage}</FieldError> : null}
        <HeroDatePicker.Popover>
          <Calendar aria-label={calendarLabel}>
            <Calendar.Header>
              <Calendar.NavButton slot="previous" />
              <Calendar.Heading />
              <Calendar.NavButton slot="next" />
            </Calendar.Header>
            <Calendar.Grid>
              <Calendar.GridHeader>
                {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
              </Calendar.GridHeader>
              <Calendar.GridBody>
                {(date) => <Calendar.Cell date={date} />}
              </Calendar.GridBody>
            </Calendar.Grid>
          </Calendar>
        </HeroDatePicker.Popover>
      </HeroDatePicker>
    );
  }
}
