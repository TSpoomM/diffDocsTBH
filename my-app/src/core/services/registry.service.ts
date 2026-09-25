import { PageKey, PageModel } from "../models/page.model";

export class PageRegistryService {
  private readonly pagesByKey: Map<PageKey, PageModel>;

  constructor(pages: PageModel[]) {
    this.pagesByKey = new Map(pages.map((page) => [page.key, page]));
  }

  getAll() {
    return Array.from(this.pagesByKey.values());
  }

  getRequired(key: PageKey) {
    const page = this.pagesByKey.get(key);

    if (!page) {
      throw new Error(`Page config not found: ${key}`);
    }

    return page;
  }
}
