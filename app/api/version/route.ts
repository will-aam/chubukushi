export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { version: process.env.PWA_BUILD_ID || "dev" },
    {
      headers: {
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    },
  );
}
