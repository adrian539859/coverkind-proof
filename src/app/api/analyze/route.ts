import { NextResponse, type NextRequest } from "next/server";

import {
  MAX_IMAGE_BYTES,
  YouCamError,
  createYouCamClient,
  normalizeConcernInputs,
  prepareImageFile,
  toPublicYouCamError,
} from "@/lib/youcam";
import type { AnalyzeResponse } from "@/lib/youcam-types";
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
      "Send the portrait as multipart/form-data with an image field.",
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

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    await assertLiveRequestAllowed(request);
    assertMultipartRequest(request);
    const formData = await request.formData();
    const image = formData.get("image");
    if (!(image instanceof File)) {
      throw new YouCamError("missing_image", "Choose a portrait to analyze.", { status: 400 });
    }

    const concernValues = [...formData.getAll("concerns"), ...formData.getAll("concern")]
      .filter((value): value is string => typeof value === "string");
    const concerns = normalizeConcernInputs(concernValues);
    const prepared = await prepareImageFile(image, "skin-analysis");
    const result = await createYouCamClient().analyzeSkin(prepared, concerns);

    const response: AnalyzeResponse = {
      analysis: {
        taskId: result.taskId,
        concerns: result.concerns,
        completedAt: new Date().toISOString(),
      },
      input: {
        width: prepared.width,
        height: prepared.height,
        concerns,
      },
      meta: {
        engine: "skin-analysis-v2.1",
        masks: "raw",
        scoreDisclosure:
          "YouCam scores are cosmetic appearance signals, not diagnoses. Raw concern masks are shown without judging attractiveness or health.",
      },
    };

    return NextResponse.json(response, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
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
