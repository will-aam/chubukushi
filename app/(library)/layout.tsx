import type { ReactNode } from "react";
import { LibraryShell } from "../../components/library-context";
import { listStudies } from "../../lib/studies";
import { isAdmin } from "../../lib/admin";
import { audioMode } from "../../lib/stored-audio";
import { listCollections } from "../../lib/collections";
import { listTaxonomy } from "../../lib/taxonomy";

export const dynamic = "force-dynamic";

export default async function LibraryLayout({ children }: { children: ReactNode }) {
  let loaded: {
    canManage: boolean;
    initialStudies: Awaited<ReturnType<typeof listStudies>>;
    initialCollections: Awaited<ReturnType<typeof listCollections>>;
    initialTaxonomy: Awaited<ReturnType<typeof listTaxonomy>>;
  } | null = null;

  try {
    const canManage = await isAdmin();
    const [initialStudies, initialCollections, initialTaxonomy] = await Promise.all([
      listStudies(canManage),
      listCollections(),
      canManage ? listTaxonomy() : [],
    ]);
    loaded = { canManage, initialStudies, initialCollections, initialTaxonomy };
  } catch {
    loaded = null;
  }

  if (!loaded) {
    return (
      <LibraryShell initialStudies={[]} loadError>
        {children}
      </LibraryShell>
    );
  }

  return (
    <LibraryShell
      key={loaded.canManage ? "admin" : "public"}
      initialStudies={loaded.initialStudies}
      initialCollections={loaded.initialCollections}
      initialTaxonomy={loaded.initialTaxonomy}
      canManage={loaded.canManage}
      uploadMode={audioMode()}
    >
      {children}
    </LibraryShell>
  );
}
