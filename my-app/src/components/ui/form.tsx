"use client";

import type { FormProps as HeroFormProps } from "@heroui/react";

import { Form as HeroForm } from "@heroui/react";
import { Component } from "react";

export type FormProps = HeroFormProps;

/** A form whose HeroUI fields report their validation together (HeroUI Form). */
export class Form extends Component<FormProps> {
  render() {
    return <HeroForm {...this.props} />;
  }
}
