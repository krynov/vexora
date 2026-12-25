import { NextResponse } from "next/server";
import { getAuditResult, getAuditSummary } from "@/lib/audit/history-store";
import type { AuditSummary } from "@/lib/audit/history";
import type { AuditResult } from "@/lib/audit/types";
import { apiJson, authenticateDeveloperApi } from "@/lib/api-keys/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const auth = await authenticateDeveloperApi(request);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return apiJson({ error: "Invalid audit id.", code: "invalid_id" }, 400, auth.headers);
  }

  let summary: AuditSummary | null = null;
  let result: AuditResult | null = null;
  try {
    [summary, result] = await Promise.all([
      getAuditSummary(auth.key.uid, id),
      getAuditResult(auth.key.uid, id),
    ]);
  } catch {
    return apiJson(
      { error: "Audit history is temporarily unavailable.", code: "api_unavailable" },
      503,
      auth.headers
    );
  }

  if (!summary || !result) {
    return apiJson({ error: "Audit not found.", code: "not_found" }, 404, auth.headers);
  }

  return apiJson({ id, audit: summary, result }, 200, auth.headers);
}
