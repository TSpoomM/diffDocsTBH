"use client";

import { Component } from "react";

const selectPopoverSelector = '[data-slot="select-popover"]';

export class SelectScrollLockGuard extends Component {
  private observer: MutationObserver | null = null;
  private animationFrame = 0;

  componentDidMount() {
    this.syncHtmlScrollLock();

    this.observer = new MutationObserver(() => {
      this.syncHtmlScrollLock();
    });

    this.observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style"],
    });
    this.observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["style"],
      childList: true,
      subtree: true,
    });
  }

  componentWillUnmount() {
    this.observer?.disconnect();
    window.cancelAnimationFrame(this.animationFrame);
  }

  private hasOpenSelectPopover() {
    return Boolean(document.querySelector(selectPopoverSelector));
  }

  private syncHtmlScrollLock() {
    if (!this.hasOpenSelectPopover()) {
      return;
    }

    this.removeScrollLockStyle(document.documentElement);
    this.removeScrollLockStyle(document.body);

    window.cancelAnimationFrame(this.animationFrame);
    this.animationFrame = window.requestAnimationFrame(() => {
      if (!this.hasOpenSelectPopover()) {
        return;
      }

      this.removeScrollLockStyle(document.documentElement);
      this.removeScrollLockStyle(document.body);
    });
  }

  private removeScrollLockStyle(element: HTMLElement) {
    const rootStyle = element.style;

    if (rootStyle.getPropertyValue("overflow") === "hidden") {
      rootStyle.removeProperty("overflow");
    }

    if (rootStyle.getPropertyValue("overflow-y") === "hidden") {
      rootStyle.removeProperty("overflow-y");
    }

    if (rootStyle.getPropertyValue("overflow-x") === "hidden") {
      rootStyle.removeProperty("overflow-x");
    }

    if (rootStyle.getPropertyValue("scrollbar-gutter") === "stable") {
      rootStyle.removeProperty("scrollbar-gutter");
    }
  }

  render() {
    return null;
  }
}
