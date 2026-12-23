import { listStudies } from "../../../lib/studies";
import { databaseError, saveStudy } from "../../../lib/study-http";
import { denyUnauthorizedMutation } from "../../../lib/admin";

export async function GET() {
  try {
    return Response.json(await listStudies());
  } catch {
    return databaseError();
  }
}

export async function POST(request: Request) {
  return (await denyUnauthorizedMutation(request)) ?? saveStudy(request);
}
