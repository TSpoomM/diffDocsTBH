"use client";

import { Component, type ReactNode } from "react";
import {
  Calendar,
  DateField,
  DatePicker as HeroDatePicker,
  Description,
  FieldError,
  Label,
} from "@heroui/react";
import type { DateValue } from "react-aria-components";

export type DatePickerProps = {
  label?: ReactNode;
  description?: ReactNode;
  errorMessage?: ReactNode;
  name?: string;
  value?: DateValue | null;
  defaultValue?: DateValue | null;
  onChange?: (value: DateValue | null) => void;
  minValue?: DateValue | null;
  maxValue?: DateValue | null;
  isDisabled?: boolean;
  isRequired?: boolean;
  isInvalid?: boolean;
  className?: string;
};

export class DatePicker extends Component<DatePickerProps> {
  render() {
    const { label, description, errorMessage, ...props } = this.props;

    return (
      <HeroDatePicker {...props}>
        {label ? <Label className="text-base font-medium">{label}</Label> : null}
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
        {description ? (
          <Description className="text-base text-muted">{description}</Description>
        ) : null}
        {errorMessage ? (
          <FieldError className="text-base text-danger">{errorMessage}</FieldError>
        ) : null}
        <HeroDatePicker.Popover>
          <Calendar aria-label={typeof label === "string" ? label : "Date"}>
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
