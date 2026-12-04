"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { Component } from "react";

import { siteConfig, type NavItem } from "@/config/site";
import { Button, Toast } from "@/components/ui";
import { basePathService } from "@/core/services/client/basePath.service";
import { sessionApiService } from "@/core/services/client/session-api.service";

type NavbarProps = {
  pathname: string;
};

type NavbarState = {
  isMenuOpen: boolean;
  isSigningOut: boolean;
};

class NavbarBase extends Component<NavbarProps, NavbarState> {
  state: NavbarState = {
    isMenuOpen: false,
    isSigningOut: false,
  };

  private toggleMenu = () => {
    this.setState(({ isMenuOpen }) => ({ isMenuOpen: !isMenuOpen }));
  };

  private closeMenu = () => this.setState({ isMenuOpen: false });

  private signOut = async () => {
    if (this.state.isSigningOut) return;
    this.setState({ isSigningOut: true });
    try {
      await sessionApiService.logout();
      window.location.assign(basePathService.withBasePath("/login"));
    } catch {
      this.setState({ isSigningOut: false });
      Toast.danger("ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  };

  private isActive(item: NavItem) {
    const { pathname } = this.props;

    if (item.href === "/") {
      return pathname === "/";
    }

    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  private renderItem(item: NavItem) {
    const isActive = !item.isExternal && this.isActive(item);
    const className = `rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
      isActive
        ? "bg-default text-foreground"
        : "text-muted hover:bg-default/60 hover:text-foreground"
    }`;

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
      <Link
        aria-current={isActive ? "page" : undefined}
        className={className}
        href={item.href}
        onClick={this.closeMenu}
      >
        {item.label}
      </Link>
    );
  }

  render() {
    const { isMenuOpen, isSigningOut } = this.state;
    return (
      <nav className="sticky top-0 z-40 border-b border-separator bg-surface/80 backdrop-blur-md backdrop-saturate-150">
        <div className="mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <Link
              className="flex shrink-0 items-center gap-2.5 text-[0.9375rem] font-semibold tracking-tight"
              href="/"
            >
              <Image
                priority
                alt="TBH"
                className="size-7 object-contain"
                height={44}
                src={basePathService.withBasePath("/Logo.png")}
                width={44}
              />
              <span>{siteConfig.name}</span>
            </Link>

            <span aria-hidden="true" className="hidden h-5 w-px bg-separator sm:block" />

            <div className="hidden items-center gap-0.5 sm:flex">
              {siteConfig.navItems.map((item) => (
                <span key={item.href}>{this.renderItem(item)}</span>
              ))}
            </div>
          </div>

          <Button
            className="hidden text-sm text-muted hover:text-foreground sm:inline-flex"
            isDisabled={isSigningOut}
            size="sm"
            variant="ghost"
            onPress={this.signOut}
          >
            <LogOut aria-hidden="true" size={15} />
            {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
          </Button>

          <Button
            isIconOnly
            variant="ghost"
            aria-expanded={isMenuOpen}
            aria-label={
              isMenuOpen ? "Close navigation menu" : "Open navigation menu"
            }
            className="relative size-10 min-w-0 p-0 text-foreground sm:hidden"
            type="button"
            onPress={this.toggleMenu}
          >
            <span
              className={`absolute left-2.5 top-3.5 h-0.5 w-5 bg-current transition-transform ${isMenuOpen ? "translate-y-1.5 rotate-45" : ""
                }`}
            />
            <span
              className={`absolute left-2.5 top-5 h-0.5 w-5 bg-current transition-opacity ${isMenuOpen ? "opacity-0" : ""
                }`}
            />
            <span
              className={`absolute left-2.5 top-6.5 h-0.5 w-5 bg-current transition-transform ${isMenuOpen ? "-translate-y-1.5 -rotate-45" : ""
                }`}
            />
          </Button>
        </div>

        {isMenuOpen ? (
          <div className="border-t border-separator px-4 py-4 sm:hidden">
            <div className="flex flex-col items-start gap-1">
              {siteConfig.navItems.map((item) => (
                <span key={item.href}>{this.renderItem(item)}</span>
              ))}
              <Button isDisabled={isSigningOut} size="sm" variant="ghost" onPress={this.signOut}>
                <LogOut aria-hidden="true" size={15} />
                {isSigningOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}
              </Button>
            </div>
          </div>
        ) : null}
      </nav>
    );
  }
}

export function Navbar() {
  const pathname = usePathname();

  if (pathname === "/login") return null;
  return <NavbarBase pathname={pathname} />;
}
