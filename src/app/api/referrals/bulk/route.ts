import type { NextRequest } from "next/server";
import { authorize } from "@/lib/auth/session";
import { assertSameOrigin, errorResponse, json, readJson } from "@/lib/server/http";
import { bulkSubmitSchema } from "@/lib/validation/referral";
import { submitBulk } from "@/lib/server/referrals";

/** 200 with ordered per-row results for mixed batches. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const { access } = await authorize();
    const body = bulkSubmitSchema.parse(await readJson(req));
    const res = await submitBulk(access, body.rows, body.idempotencyKey);
    return json({ results: res.results, summary: res.summary, replayed: res.replayed });
  } catch (e) {
    return errorResponse(e);
  }
}
