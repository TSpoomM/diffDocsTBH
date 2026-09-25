"use client";

import { Component, type ReactNode } from "react";
import { Modal as HeroModal } from "@heroui/react";
import type { ModalContainerProps } from "@heroui/react";

export type ModalProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  title?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: ModalContainerProps["size"];
  placement?: ModalContainerProps["placement"];
  /** Close when clicking outside the dialog. */
  isDismissable?: boolean;
};

export class Modal extends Component<ModalProps> {
  render() {
    const {
      isOpen,
      onOpenChange,
      title,
      children,
      footer,
      size,
      placement,
      isDismissable = true,
    } = this.props;

    return (
      <HeroModal isOpen={isOpen} onOpenChange={onOpenChange}>
        <HeroModal.Backdrop isDismissable={isDismissable}>
          <HeroModal.Container placement={placement} size={size}>
            <HeroModal.Dialog>
              <HeroModal.CloseTrigger />
              {title ? (
                <HeroModal.Header>
                  <HeroModal.Heading>{title}</HeroModal.Heading>
                </HeroModal.Header>
              ) : null}
              <HeroModal.Body>{children}</HeroModal.Body>
              {footer ? <HeroModal.Footer>{footer}</HeroModal.Footer> : null}
            </HeroModal.Dialog>
          </HeroModal.Container>
        </HeroModal.Backdrop>
      </HeroModal>
    );
  }
}
