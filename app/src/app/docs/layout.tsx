import type { Metadata } from "next";
import { DocsShell } from "../../components/docs/DocsShell";
import { Footer } from "../../components/LandingPage";

export const metadata: Metadata = {
  title: { template: "%s · Wickless Manual", default: "Wickless Manual" },
  description: "How Wickless works, how to use it, how it is built, and what it does not do yet.",
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative overflow-x-clip">
      <DocsShell>{children}</DocsShell>
      <Footer />
    </div>
  );
}
