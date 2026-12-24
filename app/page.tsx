import { Library } from "../components/library";
import { listStudies } from "../lib/studies";
import { isAdmin } from "../lib/admin";
import { audioMode } from "../lib/stored-audio";
import { listCollections } from "../lib/collections";
import { listTaxonomy } from "../lib/taxonomy";
import { r2Configured } from "../lib/r2";

export const dynamic = "force-dynamic";

export default async function Home() {
  try {
    const canManage = await isAdmin();
    const [initialStudies, initialCollections, initialTaxonomy] = await Promise.all([
      listStudies(canManage), listCollections(), canManage ? listTaxonomy() : [],
    ]);
    return <Library initialStudies={initialStudies} initialCollections={initialCollections} initialTaxonomy={initialTaxonomy}
      canManage={canManage} uploadMode={audioMode()} privateUploads={r2Configured() || Boolean(process.env.PRIVATE_BLOB_READ_WRITE_TOKEN)} />;
  } catch {
    return <Library initialStudies={[]} loadError />;
  }
}
