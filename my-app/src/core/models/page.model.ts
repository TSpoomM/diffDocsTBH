export type PageKey = "compare" | "sandbox";

export type PageGroup = "main" | "tools";

type PageModelProps = {
  key: PageKey;
  title: string;
  href: string;
  description?: string;
  group?: PageGroup;
  devOnly?: boolean;
};

export class PageModel {
  readonly key: PageKey;
  readonly title: string;
  readonly href: string;
  readonly description?: string;
  readonly group: PageGroup;
  /** Hidden from navigation and returns 404 in production builds. */
  readonly devOnly: boolean;

  constructor(props: PageModelProps) {
    this.key = props.key;
    this.title = props.title;
    this.href = props.href;
    this.description = props.description;
    this.group = props.group ?? "main";
    this.devOnly = props.devOnly ?? false;
  }

  toNavItem() {
    return {
      label: this.title,
      href: this.href,
      group: this.group,
    };
  }
}
