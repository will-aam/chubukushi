import { serveCover } from "../../../lib/stored-cover";

export async function GET(_request: Request, context: { params: Promise<{ file: string }> }) {
  return serveCover((await context.params).file);
}
