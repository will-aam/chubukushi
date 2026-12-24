import type { ReactNode } from "react";
import { LibraryShell } from "../../components/library-context";
import { listStudies } from "../../lib/studies";
import { isAdmin } from "../../lib/admin";
import { audioMode } from "../../lib/stored-audio";
import { listCollections } from "../../lib/collections";
import { listTaxonomy } from "../../lib/taxonomy";

export const dynamic = "force-dynamic";

export default async function LibraryLayout({ children }: { children: ReactNode }) {
  try {
    const canManage = await isAdmin();
    const [initialStudies, initialCollections, initialTaxonomy] = await Promise.all([
      listStudies(canManage),
      listCollections(),
      canManage ? listTaxonomy() : [],
    ]);
    return (
      <LibraryShell
        key={canManage ? "admin" : "public"}
        initialStudies={initialStudies}
        initialCollections={initialCollections}
        initialTaxonomy={initialTaxonomy}
        canManage={canManage}
        uploadMode={audioMode()}
      >
        {children}
      </LibraryShell>
    );
  } catch {
    return (
      <LibraryShell initialStudies={[]} loadError>
        {children}
      </LibraryShell>
    );
  }
}
