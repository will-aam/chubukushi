import { streamAudio } from "../../../lib/audio";

export async function GET(request: Request, context: { params: Promise<{ file: string }> }) {
  return streamAudio(request, (await context.params).file);
}

export const HEAD = GET;
