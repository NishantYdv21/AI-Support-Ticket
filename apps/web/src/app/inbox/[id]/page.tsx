"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

type Ticket = {
  id: number;
  subject: string;
  status: string;
  priority: string;
  category: string;
  assignee: string | null;
  due_at: string | null;
  created_at: string;
  ai_category: string | null;
  ai_priority: string | null;
  ai_confidence: number | null;
  ai_entities: string | null;
  ai_status: string;
  ai_summary: string | null;
  ai_last_error: string | null;
  ai_updated_at: string | null;
  draft_reply: string | null;
  draft_status: string;
  draft_kb_refs: string | null;
  draft_last_error: string | null;
  draft_updated_at: string | null;
};

type Message = {
  id: number;
  ticket_id: number;
  sender_type: string;
  body: string;
  created_at: string;
};

type ParsedEntities = {
  customer_email: string | null;
  order_id: string | null;
  keywords: string[];
  needs_human_review: boolean;
};

type KbRef = {
  id: number;
  title: string;
  category: string;
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "https://inbox-pilot-api-ojxz.onrender.com";

function getAssignees(): string[] {
  const raw = process.env.NEXT_PUBLIC_ASSIGNEES || "Sumana,Sam,Alex,Riya";
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatSla(dueAt: string | null, status?: string) {
  if (!dueAt) return "No SLA";
  if (status === "closed") return "Closed";

  const due = new Date(dueAt).getTime();
  const diffMs = due - Date.now();
  const abs = Math.abs(diffMs);
  const mins = Math.floor(abs / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  const pretty = days > 0 ? `${days}d ${hrs % 24}h` : hrs > 0 ? `${hrs}h ${mins % 60}m` : `${mins}m`;

  return diffMs < 0 ? `Overdue ${pretty}` : `Due ${pretty}`;
}

function prettyConfidence(value: number | null) {
  if (value === null || value === undefined) return "-";
  return `${Math.round(value * 100)}%`;
}

function parseEntities(raw: string | null): ParsedEntities | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return {
      customer_email: parsed.customer_email ?? null,
      order_id: parsed.order_id ?? null,
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.filter(Boolean) : [],
      needs_human_review: Boolean(parsed.needs_human_review),
    };
  } catch {
    return null;
  }
}

function hasUsefulEntities(entities: ParsedEntities | null) {
  if (!entities) return false;
  return Boolean(entities.customer_email || entities.order_id || entities.keywords.length > 0);
}

function parseKbRefs(raw: string | null): KbRef[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      id: Number(item.id),
      title: String(item.title || ""),
      category: String(item.category || "other"),
    }));
  } catch {
    return [];
  }
}

function pillStyle(color: "green" | "amber" | "red" | "blue" | "neutral"): React.CSSProperties {
  const colors = {
    green: ["rgba(34,197,94,0.45)", "rgba(34,197,94,0.14)"],
    amber: ["rgba(245,158,11,0.48)", "rgba(245,158,11,0.14)"],
    red: ["rgba(239,68,68,0.48)", "rgba(239,68,68,0.14)"],
    blue: ["rgba(59,130,246,0.48)", "rgba(59,130,246,0.16)"],
    neutral: ["rgba(255,255,255,0.16)", "rgba(255,255,255,0.07)"],
  };

  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 10px",
    borderRadius: 999,
    border: `1px solid ${colors[color][0]}`,
    background: colors[color][1],
    fontSize: 12,
    fontWeight: 800,
    color: "white",
  };
}

function statusPill(status: string) {
  if (["complete", "approved", "open"].includes(status)) return pillStyle("green");
  if (["running", "edited", "generated"].includes(status)) return pillStyle("amber");
  if (["failed", "rejected", "closed"].includes(status)) return pillStyle("red");
  return pillStyle("neutral");
}

function confidenceStyle(value: number | null): React.CSSProperties {
  if (value === null || value === undefined) return pillStyle("neutral");
  if (value >= 0.8) return pillStyle("green");
  if (value >= 0.5) return pillStyle("amber");
  return pillStyle("red");
}

const pageStyle: React.CSSProperties = {
  minHeight: "100vh",
  padding: "34px 24px 64px",
  fontFamily: "system-ui",
  color: "white",
  background:
    "radial-gradient(1200px 700px at 20% 10%, rgba(59,130,246,0.18), transparent 55%)," +
    "radial-gradient(1000px 700px at 85% 15%, rgba(168,85,247,0.18), transparent 55%)," +
    "linear-gradient(180deg, #0b1220, #070b14)",
};

const shellStyle: React.CSSProperties = {
  maxWidth: 1040,
  margin: "0 auto",
};

const cardStyle: React.CSSProperties = {
  marginTop: 18,
  padding: 18,
  border: "1px solid rgba(255,255,255,0.13)",
  borderRadius: 18,
  background: "rgba(255,255,255,0.045)",
  boxShadow: "0 18px 70px rgba(0,0,0,0.22)",
};

const buttonStyle = (primary = false, danger = false): React.CSSProperties => ({
  padding: "9px 13px",
  borderRadius: 11,
  border: danger ? "1px solid rgba(239,68,68,0.38)" : "1px solid rgba(255,255,255,0.16)",
  background: danger ? "rgba(239,68,68,0.14)" : primary ? "rgba(59,130,246,0.24)" : "rgba(255,255,255,0.07)",
  color: "white",
  cursor: "pointer",
  fontWeight: 850,
});

const inputStyle: React.CSSProperties = {
  padding: "10px 12px",
  borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.16)",
  background: "rgba(255,255,255,0.06)",
  color: "white",
  outline: "none",
};

export default function TicketPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const ticketId = params?.id;

  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [runningAnalysis, setRunningAnalysis] = useState(false);
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [savingTicket, setSavingTicket] = useState(false);
  const [draftText, setDraftText] = useState("");

  const assignees = useMemo(() => getAssignees(), []);
  const entities = useMemo(() => parseEntities(ticket?.ai_entities ?? null), [ticket?.ai_entities]);
  const kbRefs = useMemo(() => parseKbRefs(ticket?.draft_kb_refs ?? null), [ticket?.draft_kb_refs]);

  async function loadTicketData(id = ticketId) {
    if (!id) return;

    const [tRes, mRes] = await Promise.all([
      fetch(`${API_BASE}/tickets/${id}`, { cache: "no-store" }),
      fetch(`${API_BASE}/tickets/${id}/messages`, { cache: "no-store" }),
    ]);

    if (!tRes.ok) throw new Error(`Ticket fetch failed: ${tRes.status} ${await tRes.text()}`);
    if (!mRes.ok) throw new Error(`Messages fetch failed: ${mRes.status} ${await mRes.text()}`);

    setTicket((await tRes.json()) as Ticket);
    setMessages((await mRes.json()) as Message[]);
  }

  useEffect(() => {
    if (!ticketId) return;

    (async () => {
      try {
        setLoading(true);
        setErr(null);
        await loadTicketData(ticketId);
      } catch (e: any) {
        setErr(e?.message || "Failed to load ticket");
      } finally {
        setLoading(false);
      }
    })();
  }, [ticketId]);

  useEffect(() => {
    setDraftText(ticket?.draft_reply ?? "");
  }, [ticket?.draft_reply]);

  useEffect(() => {
    if (!ticketId || ticket?.ai_status !== "running") return;

    const interval = window.setInterval(() => {
      void loadTicketData(ticketId).catch(() => undefined);
    }, 1500);

    return () => window.clearInterval(interval);
  }, [ticketId, ticket?.ai_status]);

  useEffect(() => {
    setRunningAnalysis(ticket?.ai_status === "running");
  }, [ticket?.ai_status]);

  async function apiPatch(body: Record<string, unknown>) {
    if (!ticketId) return;

    try {
      setSavingTicket(true);
      const res = await fetch(`${API_BASE}/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });

      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      await loadTicketData(ticketId);
    } finally {
      setSavingTicket(false);
    }
  }

  async function runAnalysis() {
    if (!ticketId) return;

    try {
      setRunningAnalysis(true);
      const res = await fetch(`${API_BASE}/tickets/${ticketId}/analyze`, { method: "POST", cache: "no-store" });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      await loadTicketData(ticketId);
    } catch (e: any) {
      setRunningAnalysis(false);
      alert(e?.message || "Analysis failed");
    }
  }

  async function generateDraft() {
    if (!ticketId) return;

    try {
      setGeneratingDraft(true);
      const res = await fetch(`${API_BASE}/tickets/${ticketId}/draft`, { method: "POST", cache: "no-store" });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      await loadTicketData(ticketId);
    } catch (e: any) {
      alert(e?.message || "Draft generation failed");
    } finally {
      setGeneratingDraft(false);
    }
  }

  async function updateDraft(status: "edited" | "approved" | "rejected") {
    if (!ticketId) return;
    if (status !== "rejected" && !draftText.trim()) {
      alert("Draft cannot be empty.");
      return;
    }

    const body = status === "rejected" ? { draft_status: "rejected" } : { draft_status: status, draft_reply: draftText.trim() };

    try {
      setSavingDraft(true);
      const res = await fetch(`${API_BASE}/tickets/${ticketId}/draft`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });

      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      await loadTicketData(ticketId);
    } catch (e: any) {
      alert(e?.message || "Draft update failed");
    } finally {
      setSavingDraft(false);
    }
  }

  async function addMessage(body: string) {
    if (!ticketId) return;

    const res = await fetch(`${API_BASE}/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sender_type: "customer", body }),
      cache: "no-store",
    });

    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    await loadTicketData(ticketId);
  }

  if (loading) {
    return <main style={pageStyle}><div style={shellStyle}>Loading ticket...</div></main>;
  }

  if (err) {
    return (
      <main style={pageStyle}>
        <div style={shellStyle}>
          <Link href="/inbox" style={{ color: "white" }}>← Back to Inbox</Link>
          <div style={{ ...cardStyle, borderColor: "rgba(239,68,68,0.36)", color: "#fecaca" }}>Error: {err}</div>
        </div>
      </main>
    );
  }

  if (!ticket) {
    return <main style={pageStyle}><div style={shellStyle}>Ticket not found.</div></main>;
  }

  const usefulEntities = hasUsefulEntities(entities);

  return (
    <main style={pageStyle}>
      <div style={shellStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 13, marginBottom: 12 }}>
              <Link href="/inbox" style={{ color: "white", textDecoration: "none" }}>← Back to Inbox</Link>
              <Link href="/knowledge" style={{ color: "white", textDecoration: "none" }}>Knowledge Base</Link>
              <Link href="/metrics" style={{ color: "white", textDecoration: "none" }}>Metrics</Link>
            </div>
            <div style={{ fontSize: 12, letterSpacing: 1, opacity: 0.75 }}>TICKET #{ticket.id}</div>
            <h1 style={{ fontSize: 34, margin: "6px 0 10px", fontWeight: 950 }}>{ticket.subject}</h1>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span style={statusPill(ticket.status)}>{ticket.status}</span>
              <span style={pillStyle(ticket.priority === "high" ? "red" : ticket.priority === "medium" ? "amber" : "blue")}>{ticket.priority}</span>
              <span style={pillStyle("neutral")}>{ticket.category}</span>
              <span style={pillStyle(ticket.due_at && ticket.status !== "closed" && new Date(ticket.due_at).getTime() < Date.now() ? "red" : "neutral")}>{formatSla(ticket.due_at, ticket.status)}</span>
            </div>
          </div>

          <button onClick={() => router.refresh()} style={buttonStyle(false)}>Refresh</button>
        </div>

        <section style={cardStyle}>
          <h2 style={{ fontSize: 18, margin: "0 0 14px" }}>Actions</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Assignee</div>
              <select
                value={ticket.assignee ?? ""}
                onChange={(e) => apiPatch({ assignee: e.target.value }).catch((error) => alert(error?.message || "Assign failed"))}
                style={{ ...inputStyle, width: "100%" }}
              >
                <option value="">Unassigned</option>
                {assignees.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Ticket status</div>
              <button
                onClick={() => apiPatch({ status: ticket.status === "closed" ? "open" : "closed" }).catch((error) => alert(error?.message || "Status update failed"))}
                style={buttonStyle(true)}
              >
                {ticket.status === "closed" ? "Reopen Ticket" : "Close Ticket"}
              </button>
            </div>

            <div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Set SLA</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {[4, 24, 72].map((hours) => (
                  <button key={hours} style={buttonStyle(false)} onClick={() => apiPatch({ due_at: new Date(Date.now() + hours * 3600000).toISOString() }).catch((error) => alert(error?.message || "SLA update failed"))}>+{hours}h</button>
                ))}
                <button style={buttonStyle(false, true)} onClick={() => apiPatch({ due_at: "" }).catch((error) => alert(error?.message || "SLA clear failed"))}>Clear</button>
              </div>
            </div>
          </div>
          {savingTicket && <div style={{ marginTop: 12, opacity: 0.75 }}>Saving ticket changes...</div>}
        </section>

        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h2 style={{ fontSize: 20, margin: 0 }}>AI Analysis</h2>
              <div style={{ fontSize: 13, opacity: 0.72, marginTop: 4 }}>Classifies urgency, extracts useful details, and flags risky tickets.</div>
            </div>
            <button onClick={runAnalysis} disabled={runningAnalysis} style={{ ...buttonStyle(true), opacity: runningAnalysis ? 0.65 : 1 }}>
              {runningAnalysis ? "Analysis Running..." : "Run AI Analysis"}
            </button>
          </div>

          <div style={{ marginTop: 16, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <b>Status:</b>
              <span style={statusPill(ticket.ai_status || "pending")}>{ticket.ai_status || "pending"}</span>
              {entities?.needs_human_review && <span style={pillStyle("amber")}>Needs Human Review</span>}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
              <InfoBox label="Suggested Category" value={ticket.ai_category ?? "-"} />
              <InfoBox label="Suggested Priority" value={ticket.ai_priority ?? "-"} />
              <div style={miniCardStyle}>
                <div style={miniLabelStyle}>Confidence</div>
                <span style={confidenceStyle(ticket.ai_confidence)}>{prettyConfidence(ticket.ai_confidence)}</span>
              </div>
              <InfoBox label="Last Updated" value={formatDate(ticket.ai_updated_at)} />
            </div>

            {ticket.ai_summary && (
              <div style={miniCardStyle}>
                <div style={miniLabelStyle}>Summary</div>
                <div style={{ marginTop: 6 }}>{ticket.ai_summary}</div>
              </div>
            )}

            {usefulEntities && entities && (
              <div style={miniCardStyle}>
                <div style={miniLabelStyle}>Extracted Entities</div>
                <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
                  {entities.customer_email && <div><b>Email:</b> {entities.customer_email}</div>}
                  {entities.order_id && <div><b>Order ID:</b> {entities.order_id}</div>}
                  {entities.keywords.length > 0 && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      <b>Keywords:</b>
                      {entities.keywords.map((keyword) => <span key={keyword} style={pillStyle("neutral")}>{keyword}</span>)}
                    </div>
                  )}
                </div>
              </div>
            )}

            {ticket.ai_last_error && (
              <div style={{ padding: 12, borderRadius: 12, background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)", color: "#fecaca" }}>
                <b>AI Error:</b> {ticket.ai_last_error}
              </div>
            )}
          </div>
        </section>

        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h2 style={{ fontSize: 20, margin: 0 }}>Grounded Draft</h2>
              <div style={{ fontSize: 13, opacity: 0.72, marginTop: 4 }}>Uses ticket context and matching knowledge base articles.</div>
            </div>
            <button onClick={generateDraft} disabled={generatingDraft} style={{ ...buttonStyle(true), opacity: generatingDraft ? 0.65 : 1 }}>
              {generatingDraft ? "Generating..." : "Generate Draft"}
            </button>
          </div>

          <div style={{ marginTop: 16, display: "grid", gap: 14 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <b>Status:</b>
              <span style={statusPill(ticket.draft_status || "not_generated")}>{ticket.draft_status || "not_generated"}</span>
              {ticket.draft_updated_at && <span style={{ fontSize: 12, opacity: 0.75 }}>Updated: {formatDate(ticket.draft_updated_at)}</span>}
            </div>

            {kbRefs.length > 0 && (
              <div>
                <div style={miniLabelStyle}>Grounded by KB Articles</div>
                <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {kbRefs.map((ref) => <span key={`${ref.id}-${ref.title}`} style={pillStyle("neutral")}>KB #{ref.id}: {ref.title}</span>)}
                </div>
              </div>
            )}

            {ticket.draft_last_error && (
              <div style={{ padding: 12, borderRadius: 12, background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)", color: "#fecaca" }}>
                <b>Draft Error:</b> {ticket.draft_last_error}
              </div>
            )}

            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Generate a grounded draft, then edit it before approval..."
              rows={9}
              style={{ ...inputStyle, width: "100%", resize: "vertical", lineHeight: 1.55, boxSizing: "border-box" }}
            />

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button onClick={() => updateDraft("edited")} disabled={savingDraft || !draftText.trim()} style={{ ...buttonStyle(false), opacity: savingDraft || !draftText.trim() ? 0.65 : 1 }}>Save Edits</button>
              <button onClick={() => updateDraft("approved")} disabled={savingDraft || !draftText.trim()} style={{ ...buttonStyle(true), opacity: savingDraft || !draftText.trim() ? 0.65 : 1 }}>Approve Draft</button>
              <button onClick={() => updateDraft("rejected")} disabled={savingDraft} style={{ ...buttonStyle(false, true), opacity: savingDraft ? 0.65 : 1 }}>Reject Draft</button>
            </div>
          </div>
        </section>

        <section style={cardStyle}>
          <h2 style={{ fontSize: 20, margin: "0 0 12px" }}>Messages</h2>
          <MessageComposer onSend={addMessage} />

          {messages.length === 0 ? (
            <p style={{ opacity: 0.72 }}>No messages yet.</p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {messages.map((m) => (
                <div key={m.id} style={{ padding: 12, borderRadius: 12, background: "rgba(255,255,255,0.045)", border: "1px solid rgba(255,255,255,0.08)" }}>
                  <div><b>{m.sender_type}</b>: {m.body}</div>
                  <div style={{ fontSize: 12, opacity: 0.68, marginTop: 4 }}>{formatDate(m.created_at)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

const miniCardStyle: React.CSSProperties = {
  padding: 12,
  borderRadius: 12,
  background: "rgba(255,255,255,0.045)",
  border: "1px solid rgba(255,255,255,0.08)",
};

const miniLabelStyle: React.CSSProperties = {
  fontSize: 12,
  opacity: 0.72,
  marginBottom: 6,
};

function InfoBox({ label, value }: { label: string; value: string }) {
  return (
    <div style={miniCardStyle}>
      <div style={miniLabelStyle}>{label}</div>
      <div style={{ fontWeight: 850, overflowWrap: "anywhere" }}>{value}</div>
    </div>
  );
}

function MessageComposer({ onSend }: { onSend: (body: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  return (
    <div style={{ marginBottom: 14, display: "flex", gap: 10, alignItems: "center" }}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add a message..."
        style={{ ...inputStyle, flex: 1 }}
      />
      <button
        disabled={sending || !text.trim()}
        onClick={async () => {
          const body = text.trim();
          if (!body) return;
          try {
            setSending(true);
            setText("");
            await onSend(body);
          } catch (e: any) {
            alert(e?.message || "Message failed");
          } finally {
            setSending(false);
          }
        }}
        style={{ ...buttonStyle(true), opacity: sending || !text.trim() ? 0.65 : 1 }}
      >
        Send
      </button>
    </div>
  );
}
