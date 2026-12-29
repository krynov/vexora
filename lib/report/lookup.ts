import { normaliseTicketReference } from "@/lib/contact/ticket-shared";
import { shareLookupHref } from "./share";
import { normaliseTrackingIdFormat } from "./tracking-shared";

/**
 * Pure resolver for the footer "Tracking / Reference ID" lookup.
 *
 *   vx_<...>   -> shared scorecard tracking ID  -> /share?tid=...
 *   VX-XXXXXX  -> contact ticket reference      -> /track?ref=...
 */
export type LookupResolution =
  | { ok: true; kind: "share" | "ticket"; id: string; href: string }
  | { ok: false; error: string };

export const LOOKUP_ERROR =
  "Enter a tracking ID starting with vx_ or a ticket reference like VX-370689.";

export function resolveLookupInput(raw: string): LookupResolution {
  const value = (raw ?? "").trim();
  if (!value) {
    return {
      ok: false,
      error: "Enter a tracking ID (vx_...) or a ticket reference (VX-XXXXXX).",
    };
  }
  const trackingId = normaliseTrackingIdFormat(value);
  if (trackingId) {
    return { ok: true, kind: "share", id: trackingId, href: shareLookupHref(trackingId) };
  }
  const ticketRef = normaliseTicketReference(value);
  if (ticketRef) {
    return { ok: true, kind: "ticket", id: ticketRef, href: `/track?ref=${encodeURIComponent(ticketRef)}` };
  }
  return { ok: false, error: LOOKUP_ERROR };
}
