import { notFound } from "next/navigation";

export default function SandboxLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <section className="flex min-h-[calc(100vh-12rem)] w-full flex-col items-center justify-center gap-4 py-8 md:py-10">
      {children}
    </section>
  );
}
