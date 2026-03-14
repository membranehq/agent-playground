export async function GET() {
  return Response.json({
    RENDER_EXTERNAL_URL: process.env.RENDER_EXTERNAL_URL ?? "(not set)",
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL ?? "(not set)",
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ? "(set)" : "(NOT SET)",
    DATABASE_URL: process.env.DATABASE_URL ? "(set)" : "(NOT SET)",
    NODE_ENV: process.env.NODE_ENV,
  });
}
