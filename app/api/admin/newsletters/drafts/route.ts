import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/adminAuth";

// Newsletter drafts, saved as JSON files in a PRIVATE Storage bucket (no
// table/migration needed; only reachable through these admin-only routes).
// One file per draft: <id>.json = { id, subject, updatedAt, data }, where
// `data` is the HQ composer's state exactly as it was saved.
// Once a newsletter goes out it's kept as a record with status "sent" (or
// "scheduled"), which HQ lists under SENT rather than DRAFTS.
const BUCKET = "newsletter-drafts";

function getAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

type Status = "draft" | "sent" | "scheduled";
type DraftFile = {
  id: string; subject: string; updatedAt: string; data: unknown;
  status?: Status; sentAt?: string | null; sentTo?: number | null; scheduledFor?: string | null;
  broadcastId?: string | null; // the Resend broadcast it went out as (or is queued as)
};

// A small index of every draft's title, dates and status, so HQ's list is one
// quick download instead of opening every draft. Rebuilt from the drafts
// themselves whenever it's missing.
const INDEX = "_index.json";
type Meta = { id: string; subject: string; updatedAt: string; status: Status; sentAt: string | null; sentTo: number | null; scheduledFor: string | null; broadcastId: string | null };
const metaOf = ({ id, subject, updatedAt, status, sentAt, sentTo, scheduledFor, broadcastId }: DraftFile): Meta =>
  ({ id, subject, updatedAt, status: status ?? "draft", sentAt: sentAt ?? null, sentTo: sentTo ?? null, scheduledFor: scheduledFor ?? null, broadcastId: broadcastId ?? null });

async function readIndex(admin: ReturnType<typeof getAdmin>): Promise<Meta[] | null> {
  const { data } = await admin.storage.from(BUCKET).download(INDEX);
  if (!data) return null;
  try { const x = JSON.parse(await data.text()); return Array.isArray(x) ? x : null; } catch { return null; }
}
async function writeIndex(admin: ReturnType<typeof getAdmin>, metas: Meta[]) {
  const sorted = [...metas].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  await admin.storage.from(BUCKET).upload(INDEX, new Blob([JSON.stringify(sorted)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  return sorted;
}
async function rebuildIndex(admin: ReturnType<typeof getAdmin>): Promise<Meta[]> {
  const { data: files } = await admin.storage.from(BUCKET).list("", { limit: 1000 });
  const ids = (files ?? []).filter((f) => f.name.endsWith(".json") && f.name !== INDEX).map((f) => f.name.replace(/\.json$/, ""));
  const all = (await Promise.all(ids.map((d) => readDraft(admin, d)))).filter((d): d is DraftFile => !!d).map(metaOf);
  return writeIndex(admin, all);
}
/** Put one draft's details into the index (or take them out with remove). */
async function touchIndex(admin: ReturnType<typeof getAdmin>, change: { put?: DraftFile; remove?: string }) {
  try {
    const current = (await readIndex(admin)) ?? (await rebuildIndex(admin));
    const id = change.put?.id ?? change.remove;
    const next = current.filter((m) => m.id !== id);
    if (change.put) next.push(metaOf(change.put));
    await writeIndex(admin, next);
  } catch { /* the list rebuilds itself next time */ }
}

const validId = (id: string | null): id is string => !!id && /^[a-z0-9-]{8,64}$/.test(id);

async function readDraft(admin: ReturnType<typeof getAdmin>, id: string): Promise<DraftFile | null> {
  const { data } = await admin.storage.from(BUCKET).download(`${id}.json`);
  if (!data) return null;
  try { return JSON.parse(await data.text()) as DraftFile; } catch { return null; }
}

// GET — list drafts (newest first), or ?id= to load one.
export async function GET(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const admin = getAdmin();

  const id = request.nextUrl.searchParams.get("id");
  if (id) {
    if (!validId(id)) return NextResponse.json({ error: "Bad draft id" }, { status: 400 });
    const draft = await readDraft(admin, id);
    return draft ? NextResponse.json({ draft }) : NextResponse.json({ error: "Draft not found" }, { status: 404 });
  }

  try {
    const drafts = (await readIndex(admin)) ?? (await rebuildIndex(admin));
    return NextResponse.json({ drafts });
  } catch (e) {
    // Bucket not created yet = no drafts yet.
    if (/not found/i.test(String(e))) return NextResponse.json({ drafts: [] });
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

// POST — save a draft. { id?, subject, data, status?, sentAt?, sentTo?, scheduledFor? }.
// No id = new draft. Or { id, markSent: true } to move an existing draft to SENT,
// or { id, toDraft: true } to put a cancelled scheduled one back in DRAFTS.
export async function POST(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const admin = getAdmin();

  const body = await request.json().catch(() => null);
  if (body && (body.markSent || body.toDraft) && validId(body.id)) {
    const existing = await readDraft(admin, body.id);
    if (!existing) return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    const moved: DraftFile = body.toDraft
      ? { ...existing, status: "draft", sentAt: null, sentTo: null, scheduledFor: null, broadcastId: null, updatedAt: new Date().toISOString() }
      : { ...existing, status: "sent", sentAt: existing.sentAt ?? new Date().toISOString() };
    const { error } = await admin.storage.from(BUCKET).upload(`${body.id}.json`, new Blob([JSON.stringify(moved)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
    if (!error) await touchIndex(admin, { put: moved });
    return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
  }
  if (!body || typeof body !== "object" || !body.data) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  const id: string = validId(body.id) ? body.id : crypto.randomUUID();
  const draft: DraftFile = {
    id,
    subject: String(body.subject ?? "").slice(0, 200) || "Untitled newsletter",
    updatedAt: new Date().toISOString(),
    data: body.data,
    status: body.status === "sent" || body.status === "scheduled" ? body.status : "draft",
    sentAt: typeof body.sentAt === "string" ? body.sentAt : null,
    sentTo: typeof body.sentTo === "number" ? body.sentTo : null,
    scheduledFor: typeof body.scheduledFor === "string" ? body.scheduledFor : null,
    broadcastId: typeof body.broadcastId === "string" ? body.broadcastId : null,
  };
  const json = JSON.stringify(draft);
  if (json.length > 2_000_000) return NextResponse.json({ error: "Draft is too large to save." }, { status: 400 });

  await admin.storage.createBucket(BUCKET, { public: false }).catch(() => {});
  const { error } = await admin.storage.from(BUCKET).upload(`${id}.json`, new Blob([json], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await touchIndex(admin, { put: draft });
  return NextResponse.json({ ok: true, id, updatedAt: draft.updatedAt });
}

// DELETE ?id= — remove a draft.
export async function DELETE(request: NextRequest) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const id = request.nextUrl.searchParams.get("id");
  if (!validId(id)) return NextResponse.json({ error: "Bad draft id" }, { status: 400 });
  const admin = getAdmin();
  const { error } = await admin.storage.from(BUCKET).remove([`${id}.json`]);
  if (!error) await touchIndex(admin, { remove: id });
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true });
}
