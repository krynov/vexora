"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, Loader2, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useSession } from "@/components/use-session";
import { getAuthHeaders } from "@/lib/auth/client-token";

interface KeyRow {
  keyId: string;
  name: string;
  prefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

interface CreatedKey extends KeyRow {
  key: string;
}

interface KeysLoad {
  key: string;
  error: string;
  notice: string;
  keys: KeyRow[];
}

const ADMIN_HINT =
  "API keys need the Firebase Admin SDK. Add the server credentials described in .env.example, then redeploy.";

function formatDate(value: number | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function ApiKeysPage() {
  const { session } = useSession();
  const uid = session?.uid ?? null;

  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState<KeysLoad | null>(null);
  const [actionError, setActionError] = useState("");
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);

  const requestKey = uid ? `${uid}:${tick}` : "";

  // The load result is stamped with the request key; loading/error/keys are all
  // derived from it, so nothing is set synchronously inside the effect.
  useEffect(() => {
    if (!uid) return;
    const key = `${uid}:${tick}`;
    let active = true;

    void getAuthHeaders()
      .then(async (headers): Promise<KeysLoad> => {
        if (!headers.Authorization) {
          return { key, error: "Sign in again to manage API keys.", notice: "", keys: [] };
        }
        const response = await fetch("/api/v1/keys", { headers, cache: "no-store" });
        const data = (await response.json()) as {
          keys?: KeyRow[];
          error?: string;
          code?: string;
        };
        if (response.status === 503) {
          return { key, error: "", notice: ADMIN_HINT, keys: [] };
        }
        if (!response.ok) {
          return { key, error: data.error ?? "Couldn't load your API keys.", notice: "", keys: [] };
        }
        return { key, error: "", notice: "", keys: data.keys ?? [] };
      })
      .then((result) => {
        if (active) setLoaded(result);
      })
      .catch(() => {
        if (!active) return;
        setLoaded({
          key,
          error: "Couldn't reach the API key service. Try again in a moment.",
          notice: "",
          keys: [],
        });
      });

    return () => {
      active = false;
    };
  }, [uid, tick]);

  const current = loaded && loaded.key === requestKey ? loaded : null;
  const loading = Boolean(uid) && current === null;
  const error = actionError || current?.error || "";
  const notice = current?.notice ?? "";
  const keys = current?.keys ?? [];

  async function handleCreate() {
    setCreating(true);
    setActionError("");
    try {
      const headers = await getAuthHeaders();
      const response = await fetch("/api/v1/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ name: name.trim() || "Default key" }),
      });
      const data = (await response.json()) as { key?: CreatedKey; error?: string };
      if (response.status === 503) {
        setActionError(ADMIN_HINT);
        return;
      }
      if (!response.ok || !data.key) {
        setActionError(data.error ?? "Couldn't create the key.");
        return;
      }
      setCreated(data.key);
      setName("");
      setTick((value) => value + 1);
    } catch {
      setActionError("Couldn't create the key. Try again in a moment.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(keyId: string) {
    setRevoking(keyId);
    setActionError("");
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`/api/v1/keys/${keyId}`, { method: "DELETE", headers });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error ?? "Couldn't revoke that key.");
        return;
      }
      setTick((value) => value + 1);
    } catch {
      setActionError("Couldn't revoke that key. Try again.");
    } finally {
      setRevoking(null);
    }
  }

  function copyKey() {
    if (!created) return;
    navigator.clipboard.writeText(created.key).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-white">API keys</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Call the Vexora API from your CI, CLI or app. Keys are shown once — store them somewhere
          safe. Limits follow your plan: Free 10, Standard 30 and Pro 60 requests per minute per
          key, with the daily audit allowance shared with web audits (2/5/8 per UTC day). Key
          management is limited to 30 requests per minute per IP.
        </p>
        <a
          href="/developers"
          className="mt-2 inline-block text-xs font-medium text-amber-300 hover:text-amber-200"
        >
          Read the API docs →
        </a>
      </div>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-4 text-sm text-amber-200">
          <ShieldAlert size={16} className="mt-0.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
        <h3 className="text-sm font-semibold text-white">Create a key</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. GitHub Actions"
            maxLength={60}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white placeholder:text-slate-500 outline-none transition focus:border-amber-400/50 focus:ring-2 focus:ring-amber-400/20"
          />
          <button
            type="button"
            onClick={handleCreate}
            disabled={creating || !uid}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-[#0A0E14] transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creating ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
            {creating ? "Creating…" : "Create key"}
          </button>
        </div>

        {created && (
          <div className="mt-4 rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
              Your new key — copy it now
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-emerald-200">
                {created.key}
              </code>
              <button
                type="button"
                onClick={copyKey}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/10 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/5"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-emerald-200/70">
              This is the only time the full key is shown. Vexora stores only a hash.
            </p>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-5">
        <h3 className="text-sm font-semibold text-white">Your keys</h3>

        {loading && (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-400">
            <Loader2 size={15} className="animate-spin" />
            Loading keys…
          </div>
        )}

        {!loading && keys.length === 0 && (
          <p className="mt-4 text-sm text-slate-500">No keys yet. Create one above.</p>
        )}

        {!loading && keys.length > 0 && (
          <ul className="mt-4 divide-y divide-white/[0.06]">
            {keys.map((key) => (
              <li key={key.keyId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-200">
                    {key.name}
                    {key.revokedAt && (
                      <span className="rounded-full bg-rose-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-rose-300">
                        Revoked
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <KeyRound size={11} className="mr-1 inline" />
                    vx_live_…{key.prefix} · created {formatDate(key.createdAt)} · last used{" "}
                    {formatDate(key.lastUsedAt)}
                  </p>
                </div>
                {!key.revokedAt && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(key.keyId)}
                    disabled={revoking === key.keyId}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/30 hover:bg-rose-500/10 hover:text-rose-200 disabled:opacity-60"
                  >
                    {revoking === key.keyId ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Trash2 size={12} />
                    )}
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
