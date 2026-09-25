import type { PageModel } from "@/src/core/models/page.model";

type PageHeaderProps = {
  page: PageModel;
};

export function PageHeader({ page }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-1 border-b border-separator/70 pb-4">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-accent">
        TBH Compile Docs
      </p>
      <h1 className="text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">
        {page.title}
      </h1>
      {page.description ? (
        <p className="text-sm text-muted sm:text-base">{page.description}</p>
      ) : null}
    </header>
  );
}
