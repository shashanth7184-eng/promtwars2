import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function getBackendBaseUrl(): string {
  const raw = process.env.BACKEND_URL || "http://127.0.0.1:8000";
  return raw.endsWith("/") ? raw : `${raw}/`;
}

async function proxy(
  req: NextRequest,
  context: { params: { path: string[] } },
): Promise<NextResponse> {
  const path = (context.params.path || []).join("/");
  const target = new URL(`${path}${req.nextUrl.search}`, getBackendBaseUrl());

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const accept = req.headers.get("accept");
  if (accept) headers.set("accept", accept);

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
    });
    const resHeaders = new Headers();
    const upstreamCt = upstream.headers.get("content-type");
    if (upstreamCt) resHeaders.set("content-type", upstreamCt);
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Backend service unreachable" },
      { status: 502 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
