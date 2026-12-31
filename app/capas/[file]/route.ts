import { serveCover } from "../../../lib/stored-cover";
import { isAdmin } from "../../../lib/admin";
import { canReadLocalFile } from "../../../lib/studies";

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  const isPublic = await canReadLocalFile("cover", file);
  if (!isPublic && !(await isAdmin())) return new Response(null, { status: 404 });
  const response = await serveCover(file);
  if (!isPublic) response.headers.set("Cache-Control", "private, no-store");
  return response;
}
