import type { PageGroup, PageModel } from "./page.model";

export type MenuItem = {
  label: string;
  href: string;
  group?: PageGroup;
};

type SiteConfigModelProps = {
  name: string;
  description: string;
  pages: PageModel[];
};

export class SiteConfigModel {
  readonly name: string;
  readonly description: string;
  readonly pages: PageModel[];

  constructor(props: SiteConfigModelProps) {
    this.name = props.name;
    this.description = props.description;
    this.pages = props.pages;
  }

  get navItems() {
    return this.pages.map((page) => page.toNavItem());
  }

  toJSON() {
    return {
      name: this.name,
      description: this.description,
      navItems: this.navItems,
    };
  }
}
