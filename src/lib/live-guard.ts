import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { NextRequest } from "next/server";

import { YouCamError } from "./youcam";

function clientKey(request: NextRequest): string {
  return (
    request.headers.get("cf-connecting-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "local-preview"
  );
}

/**
 * Keep unit-backed requests same-origin and apply Cloudflare's distributed
 * rate limiter without retaining request state in a Worker isolate.
 */
export async function assertLiveRequestAllowed(request: NextRequest): Promise<void> {
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") {
    throw new YouCamError("cross_site_request", "Open CoverKind to run the live demo.", {
      status: 403,
    });
  }

  const origin = request.headers.get("origin");
  if (origin) {
    let parsedOrigin: string;
    try {
      parsedOrigin = new URL(origin).origin;
    } catch {
      throw new YouCamError("invalid_origin", "The live request origin is invalid.", {
        status: 403,
      });
    }
    if (parsedOrigin !== request.nextUrl.origin) {
      throw new YouCamError("cross_site_request", "Open CoverKind to run the live demo.", {
        status: 403,
      });
    }
  }

  const { env } = getCloudflareContext();
  const outcome = await env.LIVE_RATE_LIMITER.limit({ key: clientKey(request) });
  if (!outcome.success) {
    throw new YouCamError(
      "live_demo_limit",
      "The live preview is busy right now. Please wait a minute and try again.",
      { status: 429, retryable: true },
    );
  }
}
