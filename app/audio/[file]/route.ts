import { streamAudio } from "../../../lib/audio";
import { isAdmin } from "../../../lib/admin";
import { canReadLocalFile } from "../../../lib/studies";

export async function GET(request: Request, context: { params: Promise<{ file: string }> }) {
  const { file } = await context.params;
  if (!await isAdmin() && !await canReadLocalFile("audio", file)) return new Response(null, { status: 404 });
  const response = await streamAudio(request, file);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const HEAD = GET;
