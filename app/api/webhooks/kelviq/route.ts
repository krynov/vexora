import { handleWebhookRequest } from "@/lib/plans/webhook-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Kelviq webhook receiver.
 *
 * Verifies the `webhook-id`, `webhook-timestamp` and `webhook-signature`
 * (`v1,{hex}`) headers against the raw body using `KELVIQ_WEBHOOK_SECRET`.
 * Unsigned requests (including the dashboard "Verify endpoint" probe) get a
 * 401 once the secret is configured. `test: true` deliveries return 200
 * without side effects; other events are deduplicated and mapped to plan
 * entitlements.
 */
export async function POST(request: Request): Promise<Response> {
  return handleWebhookRequest(request, "kelviq");
}
