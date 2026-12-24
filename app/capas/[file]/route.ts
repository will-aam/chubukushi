import { serveCover } from "../../../lib/stored-cover";
import { isAdmin } from "../../../lib/admin";
import { canReadLocalFile } from "../../../lib/studies";

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  if (!await isAdmin() && !await canReadLocalFile("cover", file)) return new Response(null, { status: 404 });
  const response = await serveCover(file);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
