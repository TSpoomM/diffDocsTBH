"use client";

import type { ModalContainerProps } from "@heroui/react";

import { Modal as HeroModal } from "@heroui/react";
import { Component, type ReactNode } from "react";

export type ModalProps = {
  children?: ReactNode;
  footer?: ReactNode;
  isDismissable?: boolean;
  isOpen: boolean;
  placement?: ModalContainerProps["placement"];
  /** "inside": the body scrolls and the header and footer stay in view (long lists). */
  scroll?: ModalContainerProps["scroll"];
  size?: ModalContainerProps["size"];
  title?: ReactNode;
  onOpenChange: (isOpen: boolean) => void;
};

export class Modal extends Component<ModalProps> {
  render() {
    const {
      children,
      footer,
      isDismissable = true,
      isOpen,
      onOpenChange,
      placement,
      scroll,
      size,
      title,
    } = this.props;

    return (
      <HeroModal isOpen={isOpen} onOpenChange={onOpenChange}>
        <HeroModal.Backdrop isDismissable={isDismissable}>
          <HeroModal.Container placement={placement} scroll={scroll} size={size}>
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
