"use client";

import { useEffect, useRef, useState } from "react";
import { applyFormat } from "@/lib/textFormat";
import { nzLocalToISO } from "@/lib/nzTime";

const T = {
  ink: "#14110F", cream: "#F7F0E8", olive: "#716F39", red: "#C6362E",
  purple: "#902F8A", yellow: "#FCBB16",
  mono: "'JetBrains Mono', monospace", body: "'Space Grotesk', system-ui, sans-serif",
};

// Brand colour schemes (bg swatch + whether label text on the swatch is light).
const SCHEMES: { id: string; label: string; bg: string; light: boolean }[] = [
  { id: "cream", label: "Cream", bg: "#F7F0E8", light: false },
  { id: "blue", label: "Sky", bg: "#29ABE2", light: false },
  { id: "orange", label: "Orange", bg: "#E96709", light: false },
  { id: "olive", label: "Olive", bg: "#716F39", light: true },
  { id: "purple", label: "Purple", bg: "#902F8A", light: true },
  { id: "dkblue", label: "Blue", bg: "#0000FF", light: true },
];

type PickSession = { id: string; title: string; dateStr: string; going: number; min: number; confirmed?: boolean };

type Block =
  | { uid: number; type: "text"; text: string }
  | { uid: number; type: "image"; url: string; frame: "black" | "cream"; uploading?: boolean }
  | { uid: number; type: "divider"; line: "ink" | "cream" }
  | { uid: number; type: "button"; label: string; url: string }
  | { uid: number; type: "sessions"; sessionIds: string[] };

let UID = 1;

// Photos straight off a phone are 2–5 MB, which made HQ slow and the emails
// heavy. Shrink to at most 1200px wide before uploading (plenty for an email,
// even on a sharp screen). PNGs stay PNG (logos keep see-through bits); GIFs are left alone.
async function shrinkImage(file: File): Promise<File> {
  if (file.type === "image/gif" || !file.type.startsWith("image/")) return file;
  try {
    const bmp = await createImageBitmap(file);
    const MAX = 1200;
    if (bmp.width <= MAX && file.size < 700 * 1024) return file;
    const w = Math.min(MAX, bmp.width), h = Math.round(bmp.height * (w / bmp.width));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const png = file.type === "image/png";
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, png ? "image/png" : "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + (png ? ".png" : ".jpg"), { type: blob.type });
  } catch { return file; }
}

// A one-line summary of a block, for "Reuse a section from a past newsletter".
function blockSummary(b: { type: string; text?: string; label?: string; url?: string }): string {
  if (b.type === "text") return (b.text ?? "").replace(/[#*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 220) || "(empty text)";
  if (b.type === "button") return `Button: ${b.label ?? ""}`;
  if (b.type === "image") return "Image";
  if (b.type === "divider") return "Divider line";
  if (b.type === "sessions") return "Session cards";
  return b.type;
}

const field: React.CSSProperties = {
  width: "100%", boxSizing: "border-box", padding: "10px 14px", borderRadius: 10,
  background: "#fff", border: "1.5px solid rgba(20,17,15,.2)", color: T.ink,
  fontFamily: T.body, fontSize: 14, outline: "none",
};
const mono10: React.CSSProperties = { fontFamily: T.mono, fontSize: 10, fontWeight: 800, letterSpacing: "0.1em", color: "rgba(20,17,15,.5)" };
const chip = (active: boolean): React.CSSProperties => ({
  padding: "6px 12px", borderRadius: 999, cursor: "pointer", border: `1.5px solid ${active ? T.ink : "rgba(20,17,15,.2)"}`,
  background: active ? T.ink : "#fff", color: active ? T.cream : T.ink, fontFamily: T.mono, fontSize: 10, fontWeight: 800, letterSpacing: ".08em",
});

// The HQ newsletter editor. app/admin/newsletters/page.tsx puts it inside HQ
// (which checks you are signed in as HQ).
export default function NewslettersEditor() {
  const [sessions, setSessions] = useState<PickSession[]>([]);
  const [audienceReady, setAudienceReady] = useState(false);
  const [audienceName, setAudienceName] = useState<string | null>(null);
  // Which list a send goes to: New Zealand or Stretchy Australia.
  type ListInfo = { ready: boolean; name: string | null; subscribed: number | null };
  const [audience, setAudience] = useState<"nz" | "au">("nz");
  const [lists, setLists] = useState<{ nz: ListInfo; au: ListInfo } | null>(null);
  const [subscribed, setSubscribed] = useState<number | null>(null);
  type Scheduled = { id: string; name: string; scheduledAt: string; audience?: "nz" | "au" };
  const [scheduled, setScheduled] = useState<Scheduled[]>([]);
  // Set while changing a newsletter that's already scheduled.
  const [editing, setEditing] = useState<{ broadcastId: string; scheduledAt: string } | null>(null);
  const [scheduleDate, setScheduleDate] = useState("");
  const [scheduleTime, setScheduleTime] = useState("07:00");
  const [subject, setSubject] = useState("What's on at Stretchy 🌞");
  const [previewText, setPreviewText] = useState("");
  // The button above the sign-off — editable, or switched off.
  const [closingOn, setClosingOn] = useState(true);
  const [closingLabel, setClosingLabel] = useState("See everything that's on →");
  const [closingUrl, setClosingUrl] = useState("https://www.stretchyyoga.co.nz/sessions");
  const [scheme, setScheme] = useState("cream");
  const [heading, setHeading] = useState("What's on at Stretchy 🌞");
  const [highlight, setHighlight] = useState(true);
  const [blocks, setBlocks] = useState<Block[]>([{ uid: UID++, type: "text", text: "" }]);
  const [testEmail, setTestEmail] = useState("kimberley@stretchyyoga.co.nz");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Viewer: the current newsletter's preview, or a sent one exactly as it went out.
  // For a sent one, also its sections (from the saved editor copy) to reuse.
  const [viewer, setViewer] = useState<{ title: string; html: string; sentId?: string; savedId?: string; blocks?: Block[] | null } | null>(null);
  const [addedNote, setAddedNote] = useState<string | null>(null);
  // Which of the open newsletter's sections have been added (so the list never shifts).
  const [addedIdx, setAddedIdx] = useState<string[]>([]);
  // Blocks just added from the library: highlighted, and scrolled to.
  const [flash, setFlash] = useState<number[]>([]);
  // Sent newsletters, from Resend.
  type Sent = { id: string; name: string; status: string; when: string | null };
  const [sent, setSent] = useState<Sent[] | null>(null);
  // Reuse a section: the past newsletter picked, and its blocks.
  // The library (right-hand side): which past newsletter is open, and its sections.
  const [libOpen, setLibOpen] = useState<string | null>(null);
  const [libBlocks, setLibBlocks] = useState<Block[] | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const uploadingFor = useRef<number | null>(null);

  // ── Drafts ────────────────────────────────────────────────────────────
  type DraftMeta = { id: string; subject: string; updatedAt: string; status?: "draft" | "sent" | "scheduled"; sentAt?: string | null; sentTo?: number | null; scheduledFor?: string | null; broadcastId?: string | null };
  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [savedSnap, setSavedSnap] = useState<string | null>(null);

  // Everything the composer holds, as saved in a draft.
  const snapshot = () => ({
    subject, previewText, closingOn, closingLabel, closingUrl, scheme, heading, highlight,
    blocks: blocks.map((b) => (b.type === "image" ? { ...b, uploading: false } : b)),
  });
  const snapJson = JSON.stringify(snapshot());
  const unsaved = savedSnap !== null ? snapJson !== savedSnap : false;

  function loadDrafts() {
    fetch("/api/admin/newsletters/drafts").then((r) => r.json()).then((d) => setDrafts(Array.isArray(d.drafts) ? d.drafts : [])).catch(() => {});
  }
  useEffect(loadDrafts, []);
  function loadSent() {
    fetch("/api/admin/newsletters/sent").then((r) => r.json()).then((d) => setSent(Array.isArray(d.sent) ? d.sent : [])).catch(() => setSent([]));
  }
  useEffect(loadSent, []);

  async function previewCurrent() {
    setBusy("preview"); setMsg(null);
    try {
      const res = await fetch("/api/admin/newsletters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload("preview")) });
      const d = await res.json();
      if (!res.ok || !d.html) setMsg({ ok: false, text: d.error ?? "Couldn't build the preview." });
      else setViewer({ title: subject || "Preview", html: d.html.replace(/\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/g, "#") });
    } catch { setMsg({ ok: false, text: "Couldn't build the preview." }); }
    setBusy(null);
  }
  async function viewSent(s: { id: string; name: string }) {
    setBusy("view"); setMsg(null); setAddedNote(null); setAddedIdx([]);
    const saved = savedFor(s.name);
    try {
      const [res, blocksRes] = await Promise.all([
        fetch(`/api/admin/newsletters/sent?id=${encodeURIComponent(s.id)}`),
        saved ? fetch(`/api/admin/newsletters/drafts?id=${encodeURIComponent(saved.id)}`).then((r) => r.json()).catch(() => null) : Promise.resolve(null),
      ]);
      const d = await res.json();
      const bs: Block[] | null = Array.isArray(blocksRes?.draft?.data?.blocks) ? blocksRes.draft.data.blocks : saved ? [] : null;
      if (!res.ok) setMsg({ ok: false, text: d.error ?? "Couldn't load that newsletter." });
      else setViewer({ title: d.subject ?? s.name, html: d.html, sentId: s.id, savedId: saved?.id, blocks: bs });
    } catch { setMsg({ ok: false, text: "Couldn't load that newsletter." }); }
    setBusy(null);
  }
  async function emailSentCopy(id: string) {
    setBusy("copy"); setMsg(null);
    try {
      const res = await fetch("/api/admin/newsletters/sent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, to: testEmail }) });
      const d = await res.json();
      setMsg(res.ok ? { ok: true, text: `Copy sent to ${testEmail}, marked [TEST].` } : { ok: false, text: d.error ?? "Couldn't send a copy." });
    } catch { setMsg({ ok: false, text: "Couldn't send a copy." }); }
    setBusy(null);
  }
  // The saved composer copy of a sent newsletter (same subject), to REUSE it.
  const savedFor = (name: string) =>
    drafts.filter((d) => d.subject.trim() === name.trim()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

  // Open a past newsletter in the library and load its sections.
  async function openInLibrary(sentId: string, name: string) {
    if (libOpen === sentId) { setLibOpen(null); return; }
    setLibOpen(sentId); setLibBlocks(null);
    const saved = savedFor(name);
    if (!saved) { setLibBlocks([]); return; }
    try {
      const res = await fetch(`/api/admin/newsletters/drafts?id=${encodeURIComponent(saved.id)}`);
      const d = await res.json();
      setLibBlocks(Array.isArray(d.draft?.data?.blocks) ? d.draft.data.blocks : []);
    } catch { setLibBlocks([]); }
  }
  const addCopies = (bs: Block[]) => {
    const copies = bs.map((b) => ({ ...b, uid: UID++ } as Block));
    setBlocks((cur) => [...cur.filter((b) => !(b.type === "text" && !b.text.trim() && cur.length === 1)), ...copies]);
    setFlash(copies.map((c) => c.uid));
    setAddedNote(`Added ${bs.length === 1 ? `“${blockSummary(bs[0] as never).slice(0, 40)}”` : `${bs.length} sections`} ✓`);
  };
  // Show where a section landed: scroll to it, highlighted for a moment.
  useEffect(() => {
    if (!flash.length) return;
    document.querySelector(`[data-block-uid="${flash[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    const t = setTimeout(() => setFlash([]), 2600);
    return () => clearTimeout(t);
  }, [flash]);


  // Browser warns before leaving/closing with unsaved draft changes.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  async function saveDraft() {
    setBusy("draft"); setMsg(null);
    try {
      const res = await fetch("/api/admin/newsletters/drafts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draftId ?? undefined, subject, data: snapshot() }),
      });
      const d = await res.json();
      if (!res.ok) setMsg({ ok: false, text: d.error ?? "Couldn't save the draft." });
      else { setDraftId(d.id); setSavedSnap(snapJson); setMsg({ ok: true, text: `Draft saved ${nzWhen(d.updatedAt)}.` }); loadDrafts(); }
    } catch { setMsg({ ok: false, text: "Couldn't save the draft." }); }
    setBusy(null);
  }

  // True once it's open; false if you kept what you had, or it couldn't load.
  async function openDraft(id: string): Promise<boolean> {
    if (unsaved && !confirm("You have unsaved changes. Open this one anyway and lose them?")) return false;
    let opened = false;
    setBusy("open"); setMsg(null);
    try {
      const res = await fetch(`/api/admin/newsletters/drafts?id=${encodeURIComponent(id)}`);
      const d = await res.json();
      if (!res.ok || !d.draft?.data) { setMsg({ ok: false, text: d.error ?? "Couldn't open that draft." }); setBusy(null); return false; }
      const x = d.draft.data;
      setSubject(x.subject ?? ""); setPreviewText(x.previewText ?? "");
      setClosingOn(x.closingOn !== false); setClosingLabel(x.closingLabel ?? "See everything that's on →"); setClosingUrl(x.closingUrl ?? "https://www.stretchyyoga.co.nz/sessions");
      setScheme(x.scheme ?? "cream"); setHeading(x.heading ?? ""); setHighlight(x.highlight !== false);
      // Fresh uids so new blocks added after loading never clash.
      const loaded: Block[] = (Array.isArray(x.blocks) ? x.blocks : []).map((b: Block) => ({ ...b, uid: UID++ }));
      setBlocks(loaded.length ? loaded : [{ uid: UID++, type: "text", text: "" }]);
      setDraftId(id); setEditing(null); opened = true;
      setSavedSnap(JSON.stringify({ ...x, blocks: loaded.map((b) => (b.type === "image" ? { ...b, uploading: false } : b)) }));
      setMsg({ ok: true, text: `Opened "${d.draft.subject}". Session cards for sessions that have since passed are dropped automatically.` });
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.querySelector(".nl-main")?.scrollTo({ top: 0, behavior: "smooth" });
    } catch { setMsg({ ok: false, text: "Couldn't open that draft." }); }
    setBusy(null);
    return opened;
  }

  // The saved copy behind a scheduled newsletter: the one filed with it, or
  // (for ones scheduled before that was recorded) same subject and same time.
  const savedForScheduled = (b: Scheduled) =>
    drafts.find((d) => d.broadcastId === b.id) ??
    drafts.find((d) => d.status === "scheduled" && d.subject.trim() === b.name.trim() && !!d.scheduledFor && Math.abs(+new Date(d.scheduledFor) - +new Date(b.scheduledAt)) < 60_000) ?? null;

  async function editScheduled(b: Scheduled) {
    const saved = savedForScheduled(b);
    if (!saved) { setMsg({ ok: false, text: "That one doesn't have a saved copy in HQ, so it can't be edited. You can still cancel it." }); return; }
    if (!(await openDraft(saved.id))) return;
    const at = new Date(b.scheduledAt);
    setScheduleDate(at.toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" }));
    setScheduleTime(at.toLocaleTimeString("en-GB", { timeZone: "Pacific/Auckland", hour: "2-digit", minute: "2-digit" }));
    setAudience(b.audience ?? "nz");
    setEditing({ broadcastId: b.id, scheduledAt: b.scheduledAt });
    setMsg(null);
  }

  // Save a scheduled newsletter's changes: swaps the queued one for this version.
  async function saveScheduled() {
    if (!editing || !draftId) return;
    if (!scheduleDate || !scheduleTime) { setMsg({ ok: false, text: "Pick a date and time first." }); return; }
    const newAt = nzLocalToISO(scheduleDate, scheduleTime);
    if (!confirm(`Save your changes? This version goes out ${nzWhen(newAt)} NZ time, instead of the one scheduled for ${nzWhen(editing.scheduledAt)}.`)) return;
    setBusy("schedule"); setMsg(null);
    try {
      const res = await fetch("/api/admin/newsletters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload("schedule"), replaceId: editing.broadcastId }) });
      const d = await res.json();
      if (!res.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save the changes." }); loadStatus(); setBusy(null); return; }
      setEditing({ broadcastId: d.id, scheduledAt: d.scheduledAt });
      const kept = await fetch("/api/admin/newsletters/drafts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draftId, subject, data: snapshot(), status: "scheduled", sentAt: d.scheduledAt, scheduledFor: d.scheduledAt, broadcastId: d.id }),
      }).catch(() => null);
      if (kept?.ok) { setSavedSnap(snapJson); setMsg({ ok: true, text: `Saved. This version goes out ${nzWhen(d.scheduledAt)} NZ time 📅` }); }
      else setMsg({ ok: false, text: `Your new version is scheduled for ${nzWhen(d.scheduledAt)}, but HQ couldn't keep its copy. Press SAVE CHANGES again before you leave this page.` });
      loadStatus(); loadDrafts(); loadSent();
    } catch { setMsg({ ok: false, text: "Lost the connection while saving. Refresh and check SCHEDULED before trying again." }); }
    setBusy(null);
  }

  // A sent newsletter opens as a new, unsaved draft, so the sent copy is never changed.
  async function openAsCopy(id: string) {
    if (!(await openDraft(id))) return;
    setDraftId(null);
    setSavedSnap(null);
    setMsg({ ok: true, text: "Opened a copy of a sent newsletter. Save it to keep it as a new draft." });
  }

  // Duplicate: saves a copy as a new draft ("Copy of …"). The original stays as it was.
  async function duplicateDraft(id: string) {
    setBusy("open"); setMsg(null);
    try {
      const res = await fetch(`/api/admin/newsletters/drafts?id=${encodeURIComponent(id)}`);
      const d = await res.json();
      if (!res.ok || !d.draft?.data) throw new Error(d.error);
      const subject = `Copy of ${d.draft.subject}`;
      const save = await fetch("/api/admin/newsletters/drafts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, data: { ...d.draft.data, subject } }),
      });
      if (!save.ok) throw new Error();
      setMsg({ ok: true, text: `Saved "${subject}" in Drafts.` });
      loadDrafts();
    } catch { setMsg({ ok: false, text: "Couldn't duplicate that one." }); }
    setBusy(null);
  }

  async function deleteDraft(id: string, name: string) {
    if (!confirm(`Delete the draft "${name}"? This can't be undone.`)) return;
    await fetch(`/api/admin/newsletters/drafts?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    if (id === draftId) { setDraftId(null); setSavedSnap(null); }
    loadDrafts();
  }

  function newNewsletter() {
    if (unsaved && !confirm("You have unsaved changes. Start a new newsletter and lose them?")) return;
    setSubject("What's on at Stretchy 🌞"); setPreviewText("");
    setClosingOn(true); setClosingLabel("See everything that's on →"); setClosingUrl("https://www.stretchyyoga.co.nz/sessions");
    setScheme("cream"); setHeading("What's on at Stretchy 🌞"); setHighlight(true);
    setBlocks([{ uid: UID++, type: "text", text: "" }]);
    setDraftId(null); setSavedSnap(null); setMsg(null);
    if (editing) { setEditing(null); setScheduleDate(""); setScheduleTime("07:00"); }
  }

  function loadStatus() {
    fetch("/api/admin/newsletters").then((r) => r.json()).then((d) => {
      setSessions(d.sessions ?? []); setLists({ nz: { ready: !!d.audienceReady, name: d.audienceName ?? null, subscribed: typeof d.subscribed === "number" ? d.subscribed : null }, au: { ready: !!d.au?.ready, name: d.au?.name ?? null, subscribed: typeof d.au?.subscribed === "number" ? d.au.subscribed : null } });
      setScheduled(Array.isArray(d.scheduled) ? d.scheduled : []);
    }).catch(() => {});
  }
  useEffect(loadStatus, []);

  const nzWhen = (iso: string) =>
    new Date(iso).toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

  const update = (uid: number, patch: Partial<Block>) =>
    setBlocks((bs) => bs.map((b) => (b.uid === uid ? ({ ...b, ...patch } as Block) : b)));
  const remove = (uid: number) => setBlocks((bs) => bs.filter((b) => b.uid !== uid));

  // Text toolbar: "wrap" puts markers around the selection (bold/italic/
  // underline); "line" toggles a prefix on each selected line (## heading,
  // - bullet). Keeps the selection so styles can be stacked.
  function formatText(uid: number, mode: "wrap" | "line", marker: string) {
    const ta = document.querySelector<HTMLTextAreaElement>(`textarea[data-text-uid="${uid}"]`);
    const blk = blocks.find((x) => x.uid === uid);
    if (!ta || !blk || blk.type !== "text") return;
    const { text: next, selStart, selEnd } = applyFormat(blk.text, ta.selectionStart, ta.selectionEnd, mode, marker);
    update(uid, { text: next } as Partial<Block>);
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(selStart, selEnd); });
  }
  const move = (uid: number, dir: -1 | 1) =>
    setBlocks((bs) => {
      const i = bs.findIndex((b) => b.uid === uid);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= bs.length) return bs;
      const next = [...bs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const add = (type: Block["type"]) =>
    setBlocks((bs) => [
      ...bs,
      type === "text" ? { uid: UID++, type: "text", text: "" }
      : type === "image" ? { uid: UID++, type: "image", url: "", frame: "black" }
      : type === "divider" ? { uid: UID++, type: "divider", line: "ink" }
      : type === "button" ? { uid: UID++, type: "button", label: "", url: "" }
      : { uid: UID++, type: "sessions", sessionIds: [] },
    ]);

  function pickImageFor(uid: number) {
    uploadingFor.current = uid;
    fileInput.current?.click();
  }
  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const uid = uploadingFor.current;
    e.target.value = "";
    if (!file || uid == null) return;
    update(uid, { uploading: true } as Partial<Block>);
    try {
      const fd = new FormData();
      fd.append("file", await shrinkImage(file));
      const res = await fetch("/api/admin/newsletters/upload", { method: "POST", body: fd });
      const d = await res.json();
      if (res.ok) update(uid, { url: d.url, uploading: false } as Partial<Block>);
      else { update(uid, { uploading: false } as Partial<Block>); setMsg({ ok: false, text: d.error ?? "Upload failed." }); }
    } catch {
      update(uid, { uploading: false } as Partial<Block>);
      setMsg({ ok: false, text: "Upload failed." });
    }
  }

  useEffect(() => {
    if (!lists) return;
    const l = lists[audience];
    setAudienceReady(l.ready); setAudienceName(l.name); setSubscribed(l.subscribed);
  }, [audience, lists]);

  const payload = (mode: string) => ({
    mode, audience, subject, previewText: previewText || undefined,
    closingButton: closingOn ? { label: closingLabel, url: closingUrl } : null,
    scheme, heading: heading || undefined, highlight,
    testEmail,
    scheduleDate, scheduleTime,
    blocks: blocks.map((b) =>
      b.type === "sessions" ? { type: "sessions", sessionIds: b.sessionIds }
      : b.type === "image" ? { type: "image", url: b.url, frame: b.frame }
      : b.type === "divider" ? { type: "divider", line: b.line }
      : b.type === "button" ? { type: "button", label: b.label, url: b.url }
      : { type: "text", text: b.text }),
  });

  async function call(mode: "test" | "send" | "schedule") {
    setBusy(mode); setMsg(null);
    try {
      const res = await fetch("/api/admin/newsletters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload(mode)) });
      const d = await res.json();
      if (!res.ok) setMsg({ ok: false, text: d.error ?? "Something went wrong." });
      else if (mode === "test") setMsg({ ok: true, text: `Test sent to ${testEmail} — check your inbox to preview it.` });
      else if (mode === "schedule") { setMsg({ ok: true, text: `Scheduled for ${nzWhen(d.scheduledAt)} (NZ time) 📅 — receipt in your inbox. You can still edit it under SCHEDULED.` }); loadStatus(); await fileAsSent({ scheduledFor: d.scheduledAt ?? null, broadcastId: d.id ?? null }); }
      else { setMsg({ ok: true, text: `Newsletter sent${d.sentTo != null ? ` to ${d.sentTo} contacts` : ""} 🎉 — receipt in your inbox. It’s now under SENT.` }); await fileAsSent({ sentTo: typeof d.sentTo === "number" ? d.sentTo : null, broadcastId: d.id ?? null }); }
    } catch { setMsg({ ok: false, text: "Request failed." }); }
    setBusy(null);
  }
  // Keep a copy of exactly what went out, under SENT. The composer then starts
  // fresh, so later edits never change the sent record.
  async function fileAsSent(o: { sentTo?: number | null; scheduledFor?: string | null; broadcastId?: string | null }) {
    await fetch("/api/admin/newsletters/drafts", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: draftId ?? undefined, subject, data: snapshot(),
        status: o.scheduledFor ? "scheduled" : "sent",
        sentAt: o.scheduledFor ?? new Date().toISOString(),
        sentTo: o.sentTo ?? null, scheduledFor: o.scheduledFor ?? null, broadcastId: o.broadcastId ?? null,
      }),
    }).catch(() => null);
    setDraftId(null); setSavedSnap(null);
    loadDrafts(); loadSent();
  }

  async function markSent(id: string, name: string) {
    if (!confirm(`Move "${name}" to SENT? Do this for a newsletter that's already gone out.`)) return;
    await fetch("/api/admin/newsletters/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, markSent: true }) }).catch(() => null);
    if (id === draftId) { setDraftId(null); setSavedSnap(null); }
    loadDrafts();
  }

  async function scheduleReal() {
    if (!scheduleDate || !scheduleTime) { setMsg({ ok: false, text: "Pick a date and time first." }); return; }
    const [y, m, d] = scheduleDate.split("-").map(Number);
    const label = `${new Date(y, m - 1, d).toLocaleDateString("en-NZ", { weekday: "long", day: "numeric", month: "long" })} at ${scheduleTime}`;
    const who = subscribed !== null ? `the ${audienceName ? `"${audienceName}" ` : ""}list (${subscribed} subscribers right now)` : "everyone opted in";
    if (!confirm(`Schedule this newsletter to go to ${who} on ${label} NZ time?\n\nWhat you see now is what sends — session prices and places are as of now.`)) return;
    await call("schedule");
  }

  async function cancelScheduled(id: string, name: string) {
    if (!confirm(`Cancel the scheduled newsletter "${name}"? It won't be sent. Your copy goes back to DRAFTS.`)) return;
    const entry = scheduled.find((b) => b.id === id);
    const saved = entry ? savedForScheduled(entry) : null;
    setBusy("cancel");
    const res = await fetch(`/api/admin/newsletters?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    let inDrafts = false;
    if (res?.ok) {
      if (saved) inDrafts = !!(await fetch("/api/admin/newsletters/drafts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: saved.id, toDraft: true }) }).catch(() => null))?.ok;
      if (editing?.broadcastId === id) setEditing(null);
      loadDrafts(); loadSent();
    }
    setMsg(res && res.ok ? { ok: true, text: `Cancelled "${name}".${inDrafts ? " It's back in DRAFTS." : ""}` } : { ok: false, text: d.error ?? "Couldn't cancel it — check Resend → Broadcasts." });
    setBusy(null);
    loadStatus();
  }

  async function sendReal() {
    const who = subscribed !== null
      ? `${subscribed} subscriber${subscribed === 1 ? "" : "s"}${audienceName ? ` on the "${audienceName}" list` : ""}`
      : "everyone opted in";
    if (!confirm(`Send this newsletter to ${who}? This can't be undone.`)) return;
    await call("send");
  }
  const btn = (bg: string, fg: string): React.CSSProperties => ({
    padding: "10px 18px", borderRadius: 999, border: "none", cursor: "pointer",
    background: bg, color: fg, fontFamily: T.mono, fontSize: 11, fontWeight: 800, letterSpacing: "0.1em",
  });

  return (
    <>
      <input ref={fileInput} type="file" accept="image/*" onChange={onFile} style={{ display: "none" }} />
      <main style={{ background: T.cream, minHeight: "100vh", color: T.ink, fontFamily: T.body }}>
        <style>{`
          .nl-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; padding: 32px 32px 60px; align-items: start; }
          .nl-lib { max-height: 70vh; overflow-y: auto; }
          /* Desktop: each side scrolls on its own, so the library stays put while you build. */
          @media (min-width: 1150px) {
            .nl-grid { grid-template-columns: minmax(0, 1fr) minmax(300px, 400px); gap: 28px; height: 100vh; padding: 0 24px 0 32px; box-sizing: border-box; overflow: hidden; }
            .nl-main { height: 100vh; overflow-y: auto; padding: 32px 6px 60px 0; box-sizing: border-box; }
            .nl-lib { margin: 32px 0; max-height: calc(100vh - 64px); box-sizing: border-box; }
          }
          @keyframes nlFlash { from { box-shadow: 0 0 0 4px rgba(144,47,138,.55); } to { box-shadow: 0 0 0 0 rgba(144,47,138,0); } }
        `}</style>
        <div className="nl-grid">
          {/* Composer */}
          <div className="nl-main">
            <h1 style={{ fontSize: 26, fontWeight: 900, margin: "0 0 4px" }}>Newsletters</h1>
            <p style={{ fontSize: 14, color: "rgba(20,17,15,.6)", margin: "0 0 16px" }}>
              Write it in Your newsletter. Build from past newsletters (beside it, or at the bottom on a phone). Then preview, test and send.
            </p>

            {/* What you're working on */}
            <div style={{ background: "#fff", border: `2px solid ${T.ink}`, borderRadius: 14, padding: "12px 14px", marginBottom: 14 }}>
              <p style={{ ...mono10, margin: 0, color: editing ? T.purple : mono10.color }}>{editing ? "EDITING A SCHEDULED NEWSLETTER" : "YOUR NEWSLETTER"}</p>
              <p style={{ fontSize: 16, fontWeight: 800, margin: "4px 0 2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{subject.trim() || "Untitled newsletter"}</p>
              <p style={{ fontSize: 12, margin: "0 0 10px", color: unsaved ? T.red : "rgba(20,17,15,.55)" }}>
                {blocks.length} section{blocks.length === 1 ? "" : "s"} · {editing ? `goes out ${nzWhen(editing.scheduledAt)} NZ time${unsaved ? " · unsaved changes" : ""}` : draftId ? (unsaved ? "unsaved changes" : "draft saved") : "not saved yet"}
              </p>
              {editing && (
                <div style={{ marginBottom: 10 }}>
                  <label style={mono10}>GOES OUT (NZ TIME · CHANGE TO RESCHEDULE)</label>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                    <input aria-label="Date it goes out" type="date" value={scheduleDate} min={new Date().toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" })} max={new Date(Date.now() + 29 * 864e5).toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" })} onChange={(e) => setScheduleDate(e.target.value)} style={{ ...field, width: 170, flex: "0 0 auto" }} />
                    <input aria-label="Time it goes out" type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} style={{ ...field, width: 120, flex: "0 0 auto" }} />
                  </div>
                  <p style={{ fontSize: 12, color: "rgba(20,17,15,.6)", margin: "6px 0 0" }}>Nothing changes until you press SAVE CHANGES. Until then, the version already scheduled still goes out.</p>
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {editing
                  ? <button onClick={saveScheduled} disabled={busy !== null} style={btn(T.ink, T.cream)}>{busy === "schedule" ? "SAVING…" : "SAVE CHANGES"}</button>
                  : <button onClick={saveDraft} disabled={busy !== null} style={btn(T.ink, T.cream)}>{busy === "draft" ? "SAVING…" : draftId ? "SAVE DRAFT" : "SAVE AS DRAFT"}</button>}
                <button onClick={previewCurrent} disabled={busy !== null} style={{ ...btn("transparent", T.ink), border: `1.5px solid ${T.ink}` }}>{busy === "preview" ? "…" : "PREVIEW"}</button>
                <button onClick={newNewsletter} disabled={busy !== null} style={{ ...btn("transparent", T.ink), border: `1.5px solid ${T.ink}` }}>{editing ? "STOP EDITING" : "+ START A BLANK ONE"}</button>
              </div>
              {msg && <p role="status" style={{ fontSize: 13, margin: "10px 0 0", color: msg.ok ? T.olive : T.red }}>{msg.text}</p>}
            </div>

            {/* Queued for later: edit, reschedule or cancel */}
            {scheduled.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <p style={{ ...mono10, margin: "0 0 6px" }}>SCHEDULED · {scheduled.length}</p>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {scheduled.map((b) => {
                    const open = editing?.broadcastId === b.id;
                    return (
                      <div key={b.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: open ? "rgba(144,47,138,.08)" : "#fff", border: `2px solid ${T.ink}`, borderRadius: 12, padding: "10px 14px" }}>
                        <div style={{ minWidth: 0, flex: "1 1 200px" }}>
                          <p style={{ fontSize: 14, fontWeight: 700, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.name}{open ? " · editing" : ""}</p>
                          <p style={{ fontSize: 12, color: "rgba(20,17,15,.6)", margin: "2px 0 0" }}>📅 Goes out {nzWhen(b.scheduledAt)} NZ time{b.audience === "au" ? " · Australia list" : ""}</p>
                        </div>
                        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                          <button onClick={() => editScheduled(b)} disabled={busy !== null || open} style={{ ...chip(true), opacity: open ? 0.4 : 1 }}>EDIT / RESCHEDULE</button>
                          <button onClick={() => cancelScheduled(b.id, b.name)} disabled={busy !== null} style={{ ...chip(false), color: T.red, borderColor: T.red }}>CANCEL</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}


            {drafts.some((d) => (d.status ?? "draft") === "draft") && (
              <details style={{ marginBottom: 12 }} open={!draftId}>
                <summary style={{ ...mono10, cursor: "pointer" }}>DRAFTS · {drafts.filter((d) => (d.status ?? "draft") === "draft").length}</summary>
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                  {drafts.filter((d) => (d.status ?? "draft") === "draft").map((d) => (
                    <div key={d.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: d.id === draftId ? "rgba(144,47,138,.08)" : "#fff", border: `1.5px solid ${T.ink}`, borderRadius: 10, padding: "8px 12px" }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <p style={{ fontSize: 13, fontWeight: 700, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.subject}{d.id === draftId ? " · open" : ""}</p>
                        <p style={{ fontSize: 11, color: "rgba(20,17,15,.55)", margin: "2px 0 0" }}>Saved {nzWhen(d.updatedAt)}</p>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <button onClick={() => openDraft(d.id)} disabled={busy !== null || d.id === draftId} style={{ ...chip(false), padding: "4px 10px", opacity: d.id === draftId ? 0.4 : 1 }}>OPEN</button>
                        <button onClick={() => duplicateDraft(d.id)} disabled={busy !== null} title="Save a copy as a new draft" style={{ ...chip(false), padding: "4px 10px" }}>DUPLICATE</button>
                        <button onClick={() => markSent(d.id, d.subject)} disabled={busy !== null} title="Already sent this one? File it under SENT." style={{ ...chip(false), padding: "4px 10px" }}>MOVE TO SENT</button>
                        <button onClick={() => deleteDraft(d.id, d.subject)} disabled={busy !== null} style={{ ...chip(false), padding: "4px 10px", color: T.red, borderColor: T.red }}>DELETE</button>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {!audienceReady && (
              <div style={{ marginBottom: 16, padding: "12px 14px", borderRadius: 10, background: "rgba(198,54,46,.10)", border: `1.5px solid ${T.red}`, color: T.red, fontSize: 13 }}>
                No Audience connected yet — set <strong>RESEND_AUDIENCE_ID</strong> in Vercel and redeploy. Preview &amp; test still work.
              </div>
            )}

            <label style={mono10}>SUBJECT</label>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} style={{ ...field, margin: "4px 0 14px" }} />

            <label style={mono10}>PREVIEW TEXT</label>
            <input
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              placeholder="The line people see after the subject in their inbox"
              maxLength={150}
              style={{ ...field, margin: "4px 0 4px" }}
            />
            <p style={{ fontSize: 11, color: "rgba(20,17,15,.5)", margin: "0 0 14px" }}>
              {previewText.length}/150 · aim for 40–90 characters. Leave blank and inboxes show the start of the email instead.
            </p>

            <label style={mono10}>BRAND COLOUR</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "6px 0 16px" }}>
              {SCHEMES.map((s) => (
                <button key={s.id} data-swatch onClick={() => setScheme(s.id)} title={s.label}
                  style={{ width: 30, height: 30, borderRadius: "50%", cursor: "pointer", background: s.bg, border: scheme === s.id ? `3px solid ${T.ink}` : "2px solid rgba(20,17,15,.2)" }} />
              ))}
            </div>

            <label style={mono10}>HEADING</label>
            <input value={heading} onChange={(e) => setHeading(e.target.value)} style={{ ...field, margin: "4px 0 16px" }} />

            {/* Blocks */}
            <label style={mono10}>CONTENT</label>
            <div style={{ margin: "6px 0 10px", display: "flex", flexDirection: "column", gap: 10 }}>
              {blocks.map((b, i) => (
                <div key={b.uid} data-block-uid={b.uid} style={{ border: flash.includes(b.uid) ? `2px solid ${T.purple}` : "1.5px solid rgba(20,17,15,.15)", borderRadius: 12, padding: 12, background: flash.includes(b.uid) ? "#F3E4F2" : "#fff", animation: flash.includes(b.uid) ? "nlFlash 1.2s ease-out 2" : undefined, transition: "background .6s" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ ...mono10, color: T.purple }}>{b.type.toUpperCase()}</span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => move(b.uid, -1)} disabled={i === 0} style={{ ...chip(false), padding: "3px 8px", opacity: i === 0 ? 0.4 : 1 }}>↑</button>
                      <button onClick={() => move(b.uid, 1)} disabled={i === blocks.length - 1} style={{ ...chip(false), padding: "3px 8px", opacity: i === blocks.length - 1 ? 0.4 : 1 }}>↓</button>
                      <button onClick={() => remove(b.uid)} style={{ ...chip(false), padding: "3px 8px", color: T.red, borderColor: T.red }}>✕</button>
                    </div>
                  </div>

                  {b.type === "text" && (
                    <div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                        {[
                          { k: "b", label: <strong>B</strong>, title: "Bold", run: () => formatText(b.uid, "wrap", "**") },
                          { k: "i", label: <em>I</em>, title: "Italic", run: () => formatText(b.uid, "wrap", "*") },
                          { k: "u", label: <u>U</u>, title: "Underline", run: () => formatText(b.uid, "wrap", "__") },
                          { k: "h", label: <strong>H</strong>, title: "Larger bold heading", run: () => formatText(b.uid, "line", "## ") },
                          { k: "l", label: <span>• List</span>, title: "Bullet points", run: () => formatText(b.uid, "line", "- ") },
                        ].map((t) => (
                          <button
                            key={t.k}
                            title={t.title}
                            // keep the textarea's selection while clicking
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={t.run}
                            style={{ ...chip(false), padding: "3px 10px", fontFamily: T.body, fontSize: 13, letterSpacing: 0 }}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                      <textarea
                        data-text-uid={b.uid}
                        value={b.text}
                        onChange={(e) => update(b.uid, { text: e.target.value } as Partial<Block>)}
                        rows={4}
                        placeholder="Write… (blank line = new paragraph)"
                        style={{ ...field, resize: "vertical" }}
                      />
                      <p style={{ fontSize: 11, color: "rgba(20,17,15,.5)", margin: "4px 0 0" }}>
                        Select text, then tap a style. Or type: **bold** · *italic* · __underline__ · ## Heading · - bullet
                      </p>
                    </div>
                  )}

                  {b.type === "image" && (
                    <div>
                      {b.url ? (
                        <img src={b.url} alt="" loading="lazy" decoding="async" style={{ width: "100%", borderRadius: 14, border: `3px solid ${b.frame === "cream" ? "#E1D5C6" : T.ink}`, display: "block", marginBottom: 8 }} />
                      ) : (
                        <div style={{ padding: 20, textAlign: "center", background: T.cream, borderRadius: 10, marginBottom: 8, fontSize: 13, color: "rgba(20,17,15,.5)" }}>
                          {b.uploading ? "Uploading…" : "No image yet"}
                        </div>
                      )}
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <button onClick={() => pickImageFor(b.uid)} style={chip(false)}>{b.url ? "REPLACE" : "UPLOAD IMAGE"}</button>
                        <span style={{ ...mono10 }}>FRAME</span>
                        <button onClick={() => update(b.uid, { frame: "black" } as Partial<Block>)} style={chip(b.frame === "black")}>BLACK</button>
                        <button onClick={() => update(b.uid, { frame: "cream" } as Partial<Block>)} style={chip(b.frame === "cream")}>CREAM</button>
                      </div>
                    </div>
                  )}

                  {b.type === "divider" && (
                    <div>
                      <div style={{ borderTop: `2px solid ${b.line === "cream" ? "#E1D5C6" : T.ink}`, margin: "6px 0 10px" }} />
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <span style={mono10}>LINE</span>
                        <button onClick={() => update(b.uid, { line: "ink" } as Partial<Block>)} style={chip(b.line === "ink")}>BLACK</button>
                        <button onClick={() => update(b.uid, { line: "cream" } as Partial<Block>)} style={chip(b.line === "cream")}>CREAM</button>
                      </div>
                    </div>
                  )}

                  {b.type === "button" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <input value={b.label} onChange={(e) => update(b.uid, { label: e.target.value } as Partial<Block>)} placeholder="Button text, e.g. Hold your spot →" maxLength={60} style={field} />
                      <input value={b.url} onChange={(e) => update(b.uid, { url: e.target.value } as Partial<Block>)} placeholder="Link, e.g. stretchyyoga.co.nz/sessions or mailto:hello@…" style={field} />
                      {(!b.label.trim() || !b.url.trim()) && <p style={{ fontSize: 11, color: "rgba(20,17,15,.5)", margin: 0 }}>Needs both text and a link to show in the email.</p>}
                    </div>
                  )}

                  {b.type === "sessions" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {sessions.length === 0 && <p style={{ fontSize: 13, color: "rgba(20,17,15,.5)" }}>No upcoming sessions.</p>}
                      {sessions.map((s) => {
                        const on = b.sessionIds.includes(s.id);
                        return (
                          <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
                            <input type="checkbox" checked={on} onChange={() => update(b.uid, { sessionIds: on ? b.sessionIds.filter((x) => x !== s.id) : [...b.sessionIds, s.id] } as Partial<Block>)} style={{ accentColor: T.purple }} />
                            <span><strong>{s.title}</strong> <span style={{ color: "rgba(20,17,15,.5)" }}>· {s.dateStr} · {s.confirmed ? "going ahead" : `${s.going}/${s.min}`}</span></span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Add block */}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              <button onClick={() => add("text")} style={chip(false)}>+ TEXT</button>
              <button onClick={() => add("image")} style={chip(false)}>+ IMAGE</button>
              <button onClick={() => add("divider")} style={chip(false)}>+ DIVIDER</button>
              <button onClick={() => add("button")} style={chip(false)}>+ BUTTON</button>
              <button onClick={() => setBlocks((bs) => [...bs, { uid: UID++, type: "button", label: "Rate Stretchy quick-smart", url: "https://www.stretchyyoga.co.nz/feedback" }])} style={chip(false)}>+ FEEDBACK BUTTON</button>
              <button onClick={() => add("sessions")} style={chip(false)}>+ SESSIONS</button>
            </div>

            {/* Closing button (above "See you on the mat") */}
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer", marginBottom: 6 }}>
                <input type="checkbox" checked={closingOn} onChange={(e) => setClosingOn(e.target.checked)} style={{ accentColor: T.purple }} />
                End with a button
              </label>
              {closingOn && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <input value={closingLabel} onChange={(e) => setClosingLabel(e.target.value)} placeholder="Button text" maxLength={60} style={{ ...field, flex: "1 1 200px" }} />
                  <input value={closingUrl} onChange={(e) => setClosingUrl(e.target.value)} placeholder="Link" style={{ ...field, flex: "1 1 240px" }} />
                </div>
              )}
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 18, cursor: "pointer" }}>
              <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} style={{ accentColor: T.purple }} />
              Include the &ldquo;Welcome to the highlight of your week&rdquo; panel at the bottom
            </label>

            <p style={{ fontSize: 12, color: "rgba(20,17,15,.55)", margin: "0 0 8px" }}>Send yourself a test to preview it in a real inbox, {editing ? "then save your changes." : "then send to the Audience."}</p>
            {!editing && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
              {([["nz", "New Zealand list"], ["au", "Australia list 🇦🇺"]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setAudience(k)} style={{ padding: "7px 14px", borderRadius: 999, border: `2px solid ${T.ink}`, background: audience === k ? T.ink : "transparent", color: audience === k ? T.cream : T.ink, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{l}</button>
              ))}
            </div>}
            {audience === "au" && lists && !lists.au.ready && (
              <p style={{ fontSize: 12.5, margin: "0 0 8px" }}>The Australia list isn&rsquo;t connected yet: create an Audience called &ldquo;Stretchy Australia&rdquo; in Resend and add its ID to Vercel as RESEND_AUDIENCE_ID_AU.</p>
            )}
            {audienceReady && (
              <p style={{ fontSize: 13, fontWeight: 700, margin: "0 0 8px" }}>
                {subscribed !== null
                  ? <>Sending to <strong>{subscribed} subscriber{subscribed === 1 ? "" : "s"}</strong>{audienceName ? <> on the &ldquo;{audienceName}&rdquo; list</> : null}. Unsubscribed people are skipped automatically.</>
                  : "Couldn't load the subscriber count right now — check Resend before sending."}
              </p>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
              <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} style={{ ...field, width: 220, flex: "0 0 auto" }} />
              <button onClick={previewCurrent} disabled={busy !== null} style={{ ...btn("transparent", T.ink), border: `1.5px solid ${T.ink}` }}>{busy === "preview" ? "…" : "PREVIEW"}</button>
              <button onClick={() => call("test")} disabled={busy !== null} style={btn(T.yellow, T.ink)}>{busy === "test" ? "…" : "SEND TEST"}</button>
              {editing && <button onClick={saveScheduled} disabled={busy !== null} style={btn(T.ink, T.cream)}>{busy === "schedule" ? "SAVING…" : "SAVE CHANGES"}</button>}
              {!editing && <button onClick={sendReal} disabled={busy !== null || !audienceReady} style={{ ...btn(T.olive, "#fff"), opacity: audienceReady ? 1 : 0.5 }}>{busy === "send" ? "SENDING…" : subscribed !== null ? `SEND TO ${subscribed}` : "SEND TO AUDIENCE"}</button>}
            </div>
            {/* Schedule for later (while editing a scheduled one, the time is in the card at the top) */}
            {!editing && <>
            <label style={mono10}>OR SCHEDULE IT (NZ TIME · UP TO 30 DAYS AHEAD)</label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "4px 0 12px" }}>
              <input type="date" value={scheduleDate} min={new Date().toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" })} max={new Date(Date.now() + 29 * 864e5).toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" })} onChange={(e) => setScheduleDate(e.target.value)} style={{ ...field, width: 170, flex: "0 0 auto" }} />
              <input type="time" value={scheduleTime} onChange={(e) => setScheduleTime(e.target.value)} style={{ ...field, width: 120, flex: "0 0 auto" }} />
              <button onClick={scheduleReal} disabled={busy !== null || !audienceReady || !scheduleDate} style={{ ...btn(T.ink, T.cream), opacity: audienceReady && scheduleDate ? 1 : 0.5 }}>
                {busy === "schedule" ? "SCHEDULING…" : "SCHEDULE"}
              </button>
            </div>
            </>}

            {msg && <p style={{ fontSize: 13, color: msg.ok ? T.olive : T.red }}>{msg.text}</p>}
          </div>

          {/* Library: build from past newsletters */}
          <aside className="nl-lib" style={{ background: "#fff", border: `2px solid ${T.ink}`, borderRadius: 16, padding: 14 }}>
            <p style={{ ...mono10, color: T.ink, margin: 0 }}>BUILD FROM PAST NEWSLETTERS</p>
            <ol style={{ fontSize: 12.5, lineHeight: 1.45, margin: "8px 0 10px", paddingLeft: 18, color: "rgba(20,17,15,.75)" }}>
              <li>Click a past newsletter to open it.</li>
              <li>Press <strong>+ ADD</strong> on the parts you want. They go to the end of <strong>your newsletter</strong>.</li>
              <li>Or <strong>start a new one from it</strong> and change what you need.</li>
            </ol>
            <div style={{ fontSize: 12, background: "rgba(144,47,138,.08)", borderRadius: 8, padding: "6px 10px", marginBottom: 10 }}>
              Adding to: <strong>{subject.trim() || "Untitled newsletter"}</strong>
              {addedNote && <span style={{ display: "block", color: T.olive, fontWeight: 700, marginTop: 2 }}>{addedNote}</span>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {sent === null && <p style={{ fontSize: 12, margin: 0 }}>Loading…</p>}
              {sent !== null && sent.length === 0 && <p style={{ fontSize: 12, margin: 0 }}>Couldn&rsquo;t load past newsletters from Resend just now.</p>}
              {(sent ?? []).map((n) => {
                const open = libOpen === n.id;
                const saved = savedFor(n.name);
                const queued = n.status !== "sent";
                return (
                  <div key={n.id} style={{ border: `1.5px solid ${open ? T.ink : "rgba(20,17,15,.18)"}`, borderRadius: 10, background: open ? T.cream : "#fff" }}>
                    <button onClick={() => openInLibrary(n.id, n.name)} style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, width: "100%", boxSizing: "border-box", padding: "8px 10px" }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.name}</span>
                        <span style={{ display: "block", fontSize: 11, color: "rgba(20,17,15,.55)" }}>{n.when ? `${queued ? "Goes out" : "Sent"} ${nzWhen(n.when)}` : queued ? "Scheduled" : "Sent"}</span>
                      </span>
                      <span style={{ fontSize: 14, flexShrink: 0 }}>{open ? "▾" : "▸"}</span>
                    </button>
                    {open && (
                      <div style={{ padding: "0 10px 10px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                          {saved && <button onClick={() => openAsCopy(saved.id)} disabled={busy !== null} style={{ ...chip(true), padding: "4px 10px" }}>START A NEW ONE FROM THIS</button>}
                          <button onClick={() => viewSent(n)} disabled={busy !== null} style={{ ...chip(false), padding: "4px 10px" }}>{busy === "view" ? "…" : "VIEW AS SENT"}</button>
                          <button onClick={() => emailSentCopy(n.id)} disabled={busy !== null} title={`Send a copy to ${testEmail}`} style={{ ...chip(false), padding: "4px 10px" }}>{busy === "copy" ? "…" : "EMAIL ME"}</button>
                        </div>
                        {libBlocks === null && <p style={{ fontSize: 12, margin: 0 }}>Loading its sections…</p>}
                        {libBlocks && libBlocks.length === 0 && <p style={{ fontSize: 12, margin: 0, color: "rgba(20,17,15,.6)" }}>This one wasn&rsquo;t made in HQ, so it can be viewed and emailed, but its sections can&rsquo;t be added.</p>}
                        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                          {(libBlocks ?? []).map((b, i) => {
                            const key = `${n.id}:${i}`;
                            const done = addedIdx.includes(key);
                            return (
                              <div key={key} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid rgba(20,17,15,.15)", borderRadius: 8, padding: "6px 8px" }}>
                                {b.type === "image" && b.url
                                  ? <img src={b.url} alt="" loading="lazy" style={{ width: 40, height: 40, objectFit: "cover", borderRadius: 6, flexShrink: 0 }} />
                                  : <span style={{ ...mono10, color: T.purple, width: 40, flexShrink: 0, fontSize: 8.5 }}>{b.type.toUpperCase()}</span>}
                                <span style={{ fontSize: 12, flex: 1, minWidth: 0, lineHeight: 1.35, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{blockSummary(b as never)}</span>
                                <button disabled={done} onClick={() => { addCopies([b]); setAddedIdx((a) => [...a, key]); }} style={{ ...chip(done), padding: "3px 8px", flexShrink: 0, minWidth: 74 }}>{done ? "ADDED ✓" : "+ ADD"}</button>
                              </div>
                            );
                          })}
                        </div>
                        {libBlocks && libBlocks.some((b) => b.type === "sessions") && <p style={{ fontSize: 11, color: "rgba(20,17,15,.5)", margin: "6px 0 0" }}>Session cards come in with their old sessions: tick this week&rsquo;s.</p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      </main>

      {viewer && (
        <div role="dialog" aria-modal="true" aria-label={viewer.title} onClick={() => setViewer(null)}
          style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(20,17,15,.55)", display: "flex", justifyContent: "center", alignItems: "flex-start", padding: "24px 12px", overflowY: "auto" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 660, background: T.cream, borderRadius: 16, border: `2px solid ${T.ink}`, overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderBottom: `2px solid ${T.ink}`, flexWrap: "wrap" }}>
              <p style={{ fontSize: 13, fontWeight: 700, margin: 0, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {viewer.sentId ? "As sent: " : "Preview: "}{viewer.title}
              </p>
              {viewer.sentId
                ? <>
                    {viewer.savedId && <button onClick={async () => { const id = viewer.savedId!; setViewer(null); await openAsCopy(id); }} disabled={busy !== null} style={{ ...chip(false), padding: "4px 10px" }}>START A NEW ONE FROM THIS</button>}
                    <button onClick={() => emailSentCopy(viewer.sentId!)} disabled={busy !== null} style={{ ...chip(false), padding: "4px 10px" }}>{busy === "copy" ? "…" : "EMAIL ME A COPY"}</button>
                  </>
                : <button onClick={() => call("test")} disabled={busy !== null} style={{ ...chip(false), padding: "4px 10px" }}>{busy === "test" ? "…" : "SEND TEST"}</button>}
              <button onClick={() => setViewer(null)} style={{ ...chip(true), padding: "4px 10px" }}>CLOSE</button>
            </div>
            {msg && <p style={{ fontSize: 12.5, margin: "8px 12px 0", color: msg.ok ? T.olive : T.red }}>{msg.text}</p>}
            <div>
              <iframe title={viewer.title} srcDoc={viewer.html} sandbox="allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: "78vh", border: 0, background: "#fff", display: "block" }} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
