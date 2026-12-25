import { z } from "zod";

export const MEMBER_BULK_MAX = 200;

/** 1–200 unique member ids (UUID). Shared by the server actions and the REST route. */
export const memberBulkIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(MEMBER_BULK_MAX)
  .refine((ids) => new Set(ids.map((i) => i.toLowerCase())).size === ids.length, { message: "IDS_NOT_UNIQUE" });

export const memberBulkRequestSchema = z.object({
  action: z.enum(["delete", "restore"]),
  ids: memberBulkIdsSchema,
});
