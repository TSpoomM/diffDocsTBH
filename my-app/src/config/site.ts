export type NavItem = {
  href: string;
  isExternal?: boolean;
  label: string;
  /** Shown only to people with this role or higher; everyone sees an item without one. */
  role?: "admin" | "super_admin";
};

export const siteConfig = {
  name: "Diff Docs",
  navItems: [
    { href: "/compare", label: "Compare" },
    { href: "/forms", label: "แม่แบบสายเรือ" },
    // Real sample jobs live only on a developer's machine (see SampleLibraryService).
    ...(process.env.NODE_ENV !== "production" ? [{ href: "/samples", label: "ทดสอบงานจริง" }] : []),
    { href: "/sandbox", label: "Sandbox" },
    { href: "/admins", label: "จัดการ role", role: "super_admin" },
  ] satisfies NavItem[],
};
