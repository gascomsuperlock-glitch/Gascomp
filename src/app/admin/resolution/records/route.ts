import { getResolutionRecords, postResolutionRecord } from "@/features/resolution/server/admin-route";

export const runtime = "nodejs";
export const GET = getResolutionRecords;
export const POST = postResolutionRecord;
