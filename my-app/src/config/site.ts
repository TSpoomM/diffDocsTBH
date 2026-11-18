export type NavItem = {
  href: string;
  isExternal?: boolean;
  label: string;
};

export const siteConfig = {
  name: "Diff Docs",
  navItems: [
    { href: "/", label: "Home" },
    { href: "/compare", label: "Compare" },
    { href: "/customers", label: "Customers" },
    { href: "/sandbox", label: "Sandbox" },
  ] satisfies NavItem[],
};
