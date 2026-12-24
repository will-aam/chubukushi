import { Library } from "../components/library";
import { listStudies } from "../lib/studies";
import { isAdmin } from "../lib/admin";
import { audioMode } from "../lib/stored-audio";
import { listCollections } from "../lib/collections";

export const dynamic = "force-dynamic";

export default async function Home() {
  try {
    const [initialStudies, initialCollections, canManage] = await Promise.all([listStudies(), listCollections(), isAdmin()]);
    return <Library initialStudies={initialStudies} initialCollections={initialCollections} canManage={canManage} uploadMode={audioMode()} />;
  } catch {
    return <Library initialStudies={[]} loadError />;
  }
}
