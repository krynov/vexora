import { handleWebhookRequest } from "@/lib/plans/webhook-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Legacy Lemon Squeezy webhook path.
 *
 * Also accepts Kelviq deliveries (identified by `webhook-id` /
 * `webhook-timestamp` / `webhook-signature` headers, or by
 * `KELVIQ_WEBHOOK_SECRET` when only that secret is configured), so existing
 * Kelviq endpoints pointed here keep working. New Kelviq webhooks can use
 * the dedicated `/api/webhooks/kelviq` route.
 */
export async function POST(request: Request): Promise<Response> {
  return handleWebhookRequest(request, "auto");
}
