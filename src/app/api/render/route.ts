import { NextResponse, type NextRequest } from "next/server";

import {
  MAX_IMAGE_BYTES,
  YouCamError,
  createYouCamClient,
  normalizeShade,
  parseCoveragePreset,
  parseMakeupProduct,
  prepareImageFile,
  toPublicYouCamError,
} from "@/lib/youcam";
import { assertLiveRequestAllowed } from "@/lib/live-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const MAX_MULTIPART_BYTES = MAX_IMAGE_BYTES + 500_000;

function assertMultipartRequest(request: NextRequest): void {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    throw new YouCamError(
      "invalid_content_type",
      "Send the portrait as multipart/form-data with image, preset, and shade fields.",
      { status: 415 },
    );
  }

  const announcedLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(announcedLength) && announcedLength > MAX_MULTIPART_BYTES) {
    throw new YouCamError("image_too_large", "Use a JPEG or PNG smaller than 10 MB.", {
      status: 413,
    });
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    await assertLiveRequestAllowed(request);
    assertMultipartRequest(request);
    const formData = await request.formData();
    const image = formData.get("image");
    if (!(image instanceof File)) {
      throw new YouCamError("missing_image", "Choose a portrait to render.", { status: 400 });
    }

    const preset = parseCoveragePreset(formData.get("preset"));
    const shade = normalizeShade(formData.get("shade"));
    const product = parseMakeupProduct(formData.get("product"));
    const prepared = await prepareImageFile(image, "makeup-vto");
    const rendered = await createYouCamClient().renderMakeup(prepared, preset, shade, product);
    const extension = rendered.contentType === "image/png" ? "png" : rendered.contentType === "image/webp" ? "webp" : "jpg";

    return new Response(rendered.bytes.slice().buffer, {
      status: 200,
      headers: {
        "Content-Type": rendered.contentType,
        "Content-Disposition": `inline; filename="coverkind-${preset}.${extension}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-CoverKind-Engine": "makeup-vto-effects-v1.0",
        "X-CoverKind-Preset": preset,
        "X-CoverKind-Coverage": String(rendered.receipt.coverage),
        "X-CoverKind-Product": product,
        "X-CoverKind-Shade": shade,
        "X-CoverKind-Skin-Smooth-Strength": "0",
        "X-CoverKind-Skin-Smooth-Color": "0",
        "X-CoverKind-Controlled-Variable": "coverage",
      },
    });
  } catch (error) {
    const failure = toPublicYouCamError(error);
    return NextResponse.json(failure.body, {
      status: failure.status,
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
}
