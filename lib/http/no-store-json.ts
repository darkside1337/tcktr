import { NextResponse } from "next/server";

export function noStoreJson(
  body: unknown,
  status = 200,
  headers: Record<string, string> = { "Cache-Control": "no-store" },
): NextResponse {
  return NextResponse.json(body, { status, headers });
}
