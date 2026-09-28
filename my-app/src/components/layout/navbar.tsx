"use client";

import Image from "next/image";
import Link from "next/link";
import { Component } from "react";

import { siteConfig, type NavItem } from "@/config/site";

type NavbarState = {
  isMenuOpen: boolean;
};

export class Navbar extends Component<object, NavbarState> {
  state: NavbarState = {
    isMenuOpen: false,
  };

  private toggleMenu = () => {
    this.setState(({ isMenuOpen }) => ({ isMenuOpen: !isMenuOpen }));
  };

  private closeMenu = () => this.setState({ isMenuOpen: false });

  private renderItem(item: NavItem) {
    const className =
      "text-sm font-medium text-muted transition-colors hover:text-foreground";

    if (item.isExternal) {
      return (
        <a
          className={className}
          href={item.href}
          rel="noopener noreferrer"
          target="_blank"
          onClick={this.closeMenu}
        >
          {item.label}
        </a>
      );
    }

    return (
      <Link className={className} href={item.href} onClick={this.closeMenu}>
        {item.label}
      </Link>
    );
  }

  render() {
    const { isMenuOpen } = this.state;

    return (
      <nav className="sticky top-0 z-40 border-b border-separator bg-surface/95 shadow-[0_1px_12px_rgba(0,91,50,0.06)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            className="flex items-center gap-2.5 text-base font-semibold"
            href="/"
          >
            <Image
              priority
              alt="TBH"
              className="size-9 object-contain"
              height={36}
              src="/Logo.png"
              width={36}
            />
            <span>{siteConfig.name}</span>
          </Link>

          <div className="hidden items-center gap-6 sm:flex">
            {siteConfig.navItems.map((item) => (
              <span key={item.href}>{this.renderItem(item)}</span>
            ))}
          </div>

          <button
            aria-expanded={isMenuOpen}
            aria-label={
              isMenuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className="relative size-10 text-foreground sm:hidden"
            type="button"
            onClick={this.toggleMenu}
          >
            <span
              className={`absolute left-2.5 top-3.5 h-0.5 w-5 bg-current transition-transform ${
                isMenuOpen ? "translate-y-1.5 rotate-45" : ""
              }`}
            />
            <span
              className={`absolute left-2.5 top-5 h-0.5 w-5 bg-current transition-opacity ${
                isMenuOpen ? "opacity-0" : ""
              }`}
            />
            <span
              className={`absolute left-2.5 top-6.5 h-0.5 w-5 bg-current transition-transform ${
                isMenuOpen ? "-translate-y-1.5 -rotate-45" : ""
              }`}
            />
          </button>
        </div>

        {isMenuOpen ? (
          <div className="border-t border-separator px-4 py-4 sm:hidden">
            <div className="mx-auto flex max-w-6xl flex-col gap-4">
              {siteConfig.navItems.map((item) => (
                <span key={item.href}>{this.renderItem(item)}</span>
              ))}
            </div>
          </div>
        ) : null}
      </nav>
    );
  }
}
