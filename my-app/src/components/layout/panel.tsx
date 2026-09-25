import type { ReactNode } from "react";
import clsx from "clsx";

type PanelProps = {
  children: ReactNode;
  className?: string;
};

export function Panel({ children, className }: PanelProps) {
  return (
    <section
      className={clsx(
        "flex min-w-0 flex-col gap-4 rounded-2xl border border-separator/70 bg-surface p-4 shadow-[0_1px_2px_rgba(15,36,23,0.05)] sm:p-5",
        className,
      )}
    >
      {children}
    </section>
  );
}

type PanelHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
};

export function PanelHeader({ title, description, actions }: PanelHeaderProps) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        <h2 className="text-lg font-bold leading-tight text-foreground">
          {title}
        </h2>
        {description ? (
          <p className="mt-0.5 text-sm text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end md:justify-end">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
