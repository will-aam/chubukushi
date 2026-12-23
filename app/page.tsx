import { Library } from "../components/library";
import { listStudies } from "../lib/studies";
import { isAdmin } from "../lib/admin";

export const dynamic = "force-dynamic";

export default async function Home() {
  try {
    const [initialStudies, canManage] = await Promise.all([listStudies(), isAdmin()]);
    return <Library initialStudies={initialStudies} canManage={canManage} />;
  } catch {
    return <Library initialStudies={[]} loadError />;
  }
}
