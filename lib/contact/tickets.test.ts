import type { Firestore } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import {
  ADMIN_NOTE_MAX_LENGTH,
  CONTACT_TICKETS_COLLECTION,
  TICKET_SUMMARY_MAX_LENGTH,
  createFirestoreTicketStore,
  createTicketRecord,
  normaliseTicketReference,
  parseAdminTicket,
  parsePublicTicket,
  parseTicketRecord,
  parseTicketStatus,
  parseTicketUpdate,
  readAdminApiKey,
  summariseTicketMessage,
  toPublicTicket,
  verifyAdminBearer,
  type ContactTicketRecord,
} from "./tickets";

class FakeDocument {
  constructor(
    private readonly documents: Map<string, Record<string, unknown>>,
    private readonly path: string
  ) {}

  async set(data: Record<string, unknown>): Promise<void> {
    this.documents.set(this.path, { ...data });
  }

  async get(): Promise<{
    exists: boolean;
    data: () => Record<string, unknown> | undefined;
  }> {
    const data = this.documents.get(this.path);
    return {
      exists: data !== undefined,
      data: () => (data ? { ...data } : undefined),
    };
  }

  async update(patch: Record<string, unknown>): Promise<void> {
    const current = this.documents.get(this.path);
    if (!current) throw new Error("NOT_FOUND");
    this.documents.set(this.path, { ...current, ...patch });
  }
}

function fakeFirestore() {
  const documents = new Map<string, Record<string, unknown>>();
  const db = {
    collection(name: string) {
      return {
        doc(id: string) {
          return new FakeDocument(documents, `${name}/${id}`);
        },
        async get() {
          const prefix = `${name}/`;
          return {
            docs: [...documents.entries()]
              .filter(([path]) => path.startsWith(prefix))
              .map(([, data]) => ({ data: () => ({ ...data }) })),
          };
        },
      };
    },
  };
  return { db: db as unknown as Firestore, documents };
}

const base: ContactTicketRecord = {
  referenceId: "VX-370689",
  status: "Received",
  createdAt: 1_800_000_000_000,
  updatedAt: 1_800_000_000_000,
  topic: "bug",
  topicLabel: "Bug report",
  summary: "Audit page returns a 500",
  adminNote: "",
  email: "sarah@example.com",
};

describe("normaliseTicketReference", () => {
  it("trims and upper-cases valid references", () => {
    expect(normaliseTicketReference("vx-370689")).toBe("VX-370689");
    expect(normaliseTicketReference("  Vx-AbCdEf  ")).toBe("VX-ABCDEF");
  });

  it("rejects malformed references", () => {
    expect(normaliseTicketReference("VX-37068")).toBeNull();
    expect(normaliseTicketReference("VX-3706890")).toBeNull();
    expect(normaliseTicketReference("VX-37068G")).toBeNull();
    expect(normaliseTicketReference("XX-370689")).toBeNull();
    expect(normaliseTicketReference("")).toBeNull();
    expect(normaliseTicketReference(null)).toBeNull();
    expect(normaliseTicketReference(370689)).toBeNull();
  });
});

describe("parseTicketStatus", () => {
  it("accepts the three statuses in any casing or spacing", () => {
    expect(parseTicketStatus("Received")).toBe("Received");
    expect(parseTicketStatus("received")).toBe("Received");
    expect(parseTicketStatus("  in   progress ")).toBe("In Progress");
    expect(parseTicketStatus("REPLIED")).toBe("Replied");
  });

  it("rejects unknown or non-string statuses", () => {
    expect(parseTicketStatus("Closed")).toBeNull();
    expect(parseTicketStatus("")).toBeNull();
    expect(parseTicketStatus(undefined)).toBeNull();
    expect(parseTicketStatus(2)).toBeNull();
  });
});

describe("parseTicketUpdate", () => {
  it("accepts a status without a note and leaves the note untouched", () => {
    const result = parseTicketUpdate({ status: "in progress" });
    expect(result).toEqual({ ok: true, value: { status: "In Progress" } });
    if (result.ok) expect("adminNote" in result.value).toBe(false);
  });

  it("sanitises the public note to a single line", () => {
    const result = parseTicketUpdate({
      status: "Replied",
      note: "  Fixed\r\nand deployed\t— please refresh.  ",
    });
    expect(result).toEqual({
      ok: true,
      value: { status: "Replied", adminNote: "Fixed and deployed — please refresh." },
    });
  });

  it("reads the adminNote alias, treats null as clearing and '' as empty", () => {
    expect(parseTicketUpdate({ status: "Replied", adminNote: "Done" })).toEqual({
      ok: true,
      value: { status: "Replied", adminNote: "Done" },
    });
    expect(parseTicketUpdate({ status: "Replied", note: null })).toEqual({
      ok: true,
      value: { status: "Replied", adminNote: "" },
    });
    expect(parseTicketUpdate({ status: "Received", note: "   " })).toEqual({
      ok: true,
      value: { status: "Received", adminNote: "" },
    });
  });

  it("rejects a missing or unknown status", () => {
    expect(parseTicketUpdate({ note: "Hi" })).toMatchObject({ ok: false });
    expect(parseTicketUpdate({ status: "Closed" })).toMatchObject({ ok: false });
    const result = parseTicketUpdate({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Received, In Progress, Replied/);
  });

  it("enforces the note length and type", () => {
    const long = parseTicketUpdate({ status: "Replied", note: "x".repeat(ADMIN_NOTE_MAX_LENGTH + 1) });
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.error).toMatch(/under 320 characters/);

    const atLimit = parseTicketUpdate({ status: "Replied", note: "x".repeat(ADMIN_NOTE_MAX_LENGTH) });
    expect(atLimit.ok).toBe(true);

    const wrongType = parseTicketUpdate({ status: "Replied", note: 42 });
    expect(wrongType.ok).toBe(false);
  });
});

describe("ticket records", () => {
  it("creates a Received ticket with equal timestamps and a short summary", () => {
    const record = createTicketRecord({
      referenceId: "VX-370689",
      topic: "bug",
      topicLabel: "Bug report",
      message: "  First line\n\nSecond line\twith   gaps  ",
      email: "  Sarah@Example.com ",
      now: 1_800_000_000_000,
    });

    expect(record).toEqual({
      referenceId: "VX-370689",
      status: "Received",
      createdAt: 1_800_000_000_000,
      updatedAt: 1_800_000_000_000,
      topic: "bug",
      topicLabel: "Bug report",
      summary: "First line Second line with gaps",
      adminNote: "",
      email: "sarah@example.com",
    });
    expect(Object.keys(record)).not.toContain("message");

    const withoutEmail = createTicketRecord({
      referenceId: "VX-370690",
      topic: "bug",
      topicLabel: "Bug report",
      message: "No sender email was stored",
      now: 1,
    });
    expect(withoutEmail.email).toBe("");

    for (const email of ["not-an-email", "  ", "a@b", 42, null]) {
      expect(
        createTicketRecord({
          referenceId: "VX-370691",
          topic: "bug",
          topicLabel: "Bug report",
          message: "Malformed sender email",
          email: email as string | undefined,
          now: 1,
        }).email
      ).toBe("");
    }
  });

  it("truncates long summaries without splitting the length cap", () => {
    const summary = summariseTicketMessage("word ".repeat(100));
    expect(summary.length).toBeLessThanOrEqual(TICKET_SUMMARY_MAX_LENGTH);
    expect(summary.endsWith("…")).toBe(true);
  });

  it("parses valid stored records and tolerates missing optional text", () => {
    expect(parseTicketRecord(base)).toEqual(base);
    expect(
      parseTicketRecord({ ...base, topic: undefined, topicLabel: 3, summary: null, adminNote: undefined })
    ).toEqual({ ...base, topic: "", topicLabel: "", summary: "" });
    // Legacy documents saved before sender emails were stored parse as "".
    expect(
      parseTicketRecord({ ...base, email: undefined })
    ).toEqual({ ...base, email: "" });
    expect(
      parseTicketRecord({ ...base, email: "  ADA@Example.com " })
    ).toEqual({ ...base, email: "ada@example.com" });
    expect(parseTicketRecord({ ...base, email: "not-an-email" })).toEqual({
      ...base,
      email: "",
    });
  });

  it("rejects malformed stored records", () => {
    expect(parseTicketRecord(null)).toBeNull();
    expect(parseTicketRecord([])).toBeNull();
    expect(parseTicketRecord({ ...base, referenceId: "nope" })).toBeNull();
    expect(parseTicketRecord({ ...base, status: "Closed" })).toBeNull();
    expect(parseTicketRecord({ ...base, createdAt: "2026-01-01" })).toBeNull();
    expect(parseTicketRecord({ ...base, updatedAt: Number.NaN })).toBeNull();
  });

  it("strips private fields from the public view", () => {
    const ticket = toPublicTicket(base);
    expect(ticket).toEqual({
      referenceId: "VX-370689",
      status: "Received",
      createdAt: new Date(1_800_000_000_000).toISOString(),
      updatedAt: new Date(1_800_000_000_000).toISOString(),
    });
    expect("adminNote" in ticket).toBe(false);

    const serialised = JSON.stringify(ticket);
    expect(serialised).not.toContain("Bug report");
    expect(serialised).not.toContain("Audit page returns a 500");
    expect(serialised).not.toContain("email");
    expect(serialised).not.toContain("sarah@example.com");

    expect(toPublicTicket({ ...base, adminNote: "Fixed and deployed." })).toMatchObject({
      adminNote: "Fixed and deployed.",
    });
  });
  it("parses API payloads into the public view and drops extra fields", () => {
    const payload = {
      referenceId: "vx-370689",
      status: "In Progress",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:05:00.000Z",
      adminNote: "Looking into this now.",
      summary: "must be ignored",
      email: "ada@example.com",
    };
    const ticket = parsePublicTicket(payload);
    expect(ticket).toEqual({
      referenceId: "VX-370689",
      status: "In Progress",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:05:00.000Z",
      adminNote: "Looking into this now.",
    });
    expect(JSON.stringify(ticket)).not.toContain("ada@example.com");
    expect(JSON.stringify(ticket)).not.toContain("must be ignored");

    expect(parsePublicTicket({ ...payload, adminNote: "" })).not.toHaveProperty(
      "adminNote"
    );
  });

  it("rejects malformed API payloads", () => {
    const valid = {
      referenceId: "VX-370689",
      status: "Received",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:00:00.000Z",
    };
    expect(parsePublicTicket(null)).toBeNull();
    expect(parsePublicTicket([])).toBeNull();
    expect(parsePublicTicket("ticket")).toBeNull();
    expect(parsePublicTicket({ ...valid, referenceId: "nope" })).toBeNull();
    expect(parsePublicTicket({ ...valid, status: "Closed" })).toBeNull();
    expect(parsePublicTicket({ ...valid, createdAt: 123 })).toBeNull();
    expect(parsePublicTicket({ ...valid, updatedAt: "not-a-date" })).toBeNull();
    expect(parsePublicTicket({ ...valid, adminNote: 42 })).toEqual(valid);
  });

  it("parses admin list rows with the normalised sender email and empty legacy/default values", () => {
    const payload = {
      referenceId: "vx-370689",
      status: "In Progress",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:05:00.000Z",
      adminNote: "Looking into this now.",
      email: "  ADA@Example.com ",
      summary: "must be ignored",
    };
    expect(parseAdminTicket(payload)).toEqual({
      referenceId: "VX-370689",
      status: "In Progress",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:05:00.000Z",
      adminNote: "Looking into this now.",
      email: "ada@example.com",
    });
    expect(JSON.stringify(parseAdminTicket(payload))).not.toContain("must be ignored");

    // Legacy/short PATCH responses have no sender email or adminNote.
    expect(
      parseAdminTicket({
        referenceId: "VX-370689",
        status: "Replied",
        createdAt: "2026-12-24T10:00:00.000Z",
        updatedAt: "2026-12-24T10:05:00.000Z",
      })
    ).toEqual({
      referenceId: "VX-370689",
      status: "Replied",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:05:00.000Z",
      email: "",
    });
    for (const email of ["not-an-email", "a@b", 42, null]) {
      expect(parseAdminTicket({ ...payload, email })?.email).toBe("");
    }
    expect(parseAdminTicket({ ...payload, referenceId: "nope" })).toBeNull();
    expect(parseAdminTicket(null)).toBeNull();
  });
});

describe("createFirestoreTicketStore", () => {
  it("writes the ticket keyed by reference ID in contactTickets", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db);

    await store.create(base);

    expect([...documents.keys()]).toEqual([`${CONTACT_TICKETS_COLLECTION}/VX-370689`]);
    expect(documents.get("contactTickets/VX-370689")).toEqual(base);
  });

  it("reads tickets back and returns null for missing or malformed documents", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db);

    expect(await store.get("VX-370689")).toBeNull();

    documents.set("contactTickets/VX-370689", { ...base });
    expect(await store.get("VX-370689")).toEqual(base);

    documents.set("contactTickets/VX-000000", { ...base, referenceId: "VX-000000", status: "Broken" });
    expect(await store.get("VX-000000")).toBeNull();
  });

  it("updates status, note and updatedAt while preserving createdAt and summary", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db, () => 1_800_000_123_000);
    await store.create(base);

    const progressed = await store.update("VX-370689", {
      status: "In Progress",
      adminNote: "Looking into this now.",
    });

    expect(progressed).toEqual({
      ...base,
      status: "In Progress",
      updatedAt: 1_800_000_123_000,
      adminNote: "Looking into this now.",
    });
    expect(documents.get("contactTickets/VX-370689")).toEqual(progressed);
  });

  it("lists every stored ticket newest first and skips malformed documents", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db);

    expect(await store.list()).toEqual([]);

    const older: ContactTicketRecord = {
      ...base,
      referenceId: "VX-111111",
      createdAt: 1_800_000_000_000,
      updatedAt: 1_800_000_000_000,
    };
    const middle: ContactTicketRecord = {
      ...base,
      referenceId: "VX-222222",
      status: "In Progress",
      createdAt: 1_800_000_500_000,
      updatedAt: 1_800_000_600_000,
    };
    const newer: ContactTicketRecord = {
      ...base,
      referenceId: "VX-333333",
      status: "Replied",
      createdAt: 1_800_001_000_000,
      updatedAt: 1_800_001_100_000,
      adminNote: "Sorted.",
    };

    documents.set("contactTickets/VX-111111", { ...older });
    documents.set("contactTickets/VX-222222", { ...middle });
    documents.set("contactTickets/VX-333333", { ...newer });
    documents.set("contactTickets/VX-BROKEN", { ...base, referenceId: "nope" });

    expect(await store.list()).toEqual([newer, middle, older]);
  });

  it("returns an empty list when the collection is empty", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db);
    documents.set("otherCollection/VX-111111", { ...base });

    expect(await store.list()).toEqual([]);
  });

  it("keeps an existing note when the patch omits it and clears it on empty string", async () => {
    const { db } = fakeFirestore();
    const store = createFirestoreTicketStore(db, () => 1_800_000_200_000);
    await store.create({ ...base, adminNote: "First reply" });

    const kept = await store.update("VX-370689", { status: "Replied" });
    expect(kept?.adminNote).toBe("First reply");
    expect(kept?.status).toBe("Replied");
    expect(kept?.updatedAt).toBe(1_800_000_200_000);

    const cleared = await store.update("VX-370689", { status: "Replied", adminNote: "" });
    expect(cleared?.adminNote).toBe("");
    expect((await store.get("VX-370689"))?.adminNote).toBe("");
  });

  it("returns null and writes nothing when the ticket does not exist", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db);

    expect(await store.update("VX-370689", { status: "Replied" })).toBeNull();
    expect(documents.size).toBe(0);
  });

  it("refuses to update a malformed stored document", async () => {
    const { db, documents } = fakeFirestore();
    const store = createFirestoreTicketStore(db);
    documents.set("contactTickets/VX-370689", { ...base, createdAt: "yesterday" });

    expect(await store.update("VX-370689", { status: "Replied" })).toBeNull();
    expect(documents.get("contactTickets/VX-370689")).toMatchObject({ status: "Received" });
  });
});

describe("admin bearer verification", () => {
  it("accepts only the configured key sent as a Bearer token", () => {
    expect(verifyAdminBearer("Bearer s3cret-key", "s3cret-key")).toBe(true);
    expect(verifyAdminBearer("bearer   s3cret-key  ", "s3cret-key")).toBe(true);
    expect(verifyAdminBearer("Bearer wrong-key", "s3cret-key")).toBe(false);
    expect(verifyAdminBearer("Bearer s3cret-key-extra", "s3cret-key")).toBe(false);
    expect(verifyAdminBearer("Basic s3cret-key", "s3cret-key")).toBe(false);
    expect(verifyAdminBearer("s3cret-key", "s3cret-key")).toBe(false);
    expect(verifyAdminBearer(null, "s3cret-key")).toBe(false);
    expect(verifyAdminBearer("Bearer s3cret-key", "")).toBe(false);
    expect(verifyAdminBearer("Bearer s3cret-key", "   ")).toBe(false);
  });

  it("reads ADMIN_API_KEY trimmed and treats a blank value as absent", () => {
    expect(readAdminApiKey({ ADMIN_API_KEY: "  abc  " })).toBe("abc");
    expect(readAdminApiKey({ ADMIN_API_KEY: "   " })).toBe("");
    expect(readAdminApiKey({})).toBe("");
  });
});
