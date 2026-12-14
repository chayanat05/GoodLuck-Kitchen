"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ClipboardList, Headset, Loader2, MessageCircle, Phone, Search, SendHorizontal } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface Thread {
  customer_id: string;
  last_message_at: string;
  last_preview: string | null;
  last_sender: "customer" | "admin" | null;
  admin_unread: number;
  customers: { display_name: string | null; phone: string | null; is_blocked?: boolean } | null;
}
interface Message {
  id: string;
  thread_id: string;
  sender: "customer" | "admin";
  sender_name: string | null;
  body: string;
  order_id: string | null;
  order_number: string | null;
  created_at: string;
}

const THREAD_FIELDS = "customer_id, last_message_at, last_preview, last_sender, admin_unread, customers(display_name, phone, is_blocked)";
const MSG_FIELDS = "id, thread_id, sender, sender_name, body, order_id, order_number, created_at";
const ERRORS: Record<string, string> = {
  EMPTY_MESSAGE: "พิมพ์ข้อความก่อนส่ง",
  MESSAGE_TOO_LONG: "ข้อความยาวเกิน 2,000 ตัวอักษร",
  NOT_ADMIN: "ต้องเป็นแอดมินเท่านั้น",
  NOT_CUSTOMER: "ไม่พบลูกค้ารายนี้",
};
const friendly = (m: string) => Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? m;

function fmtWhen(s: string) {
  const d = new Date(s);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
}
const dayOf = (s: string) => new Date(s).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
const timeOf = (s: string) => new Date(s).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
const nameOf = (t: Thread) => t.customers?.display_name?.trim() || "ลูกค้า";

// ต้องมี .then() — supabase.rpc() ไม่ยิง request จนกว่าจะถูก await/then
const markRead = (customerId: string) => {
  supabase.rpc("mark_support_read", { p_customer_id: customerId }).then(({ error }) => {
    if (error) console.error("mark_support_read:", error.message);
  });
};

/** จำนวนข้อความลูกค้าที่แอดมินยังไม่อ่าน รวมทุกห้อง (ใช้ทำ badge ที่แท็บ) */
export function useAdminSupportUnread(): number {
  const [total, setTotal] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () =>
      supabase
        .from("support_threads")
        .select("admin_unread")
        .gt("admin_unread", 0)
        .then(({ data }) => alive && setTotal((data ?? []).reduce((s, r) => s + (r.admin_unread as number), 0)));
    load();
    const ch = supabase
      .channel("support-admin-unread")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_threads" }, load)
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, []);
  return total;
}

export default function SupportPanel() {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const activeRef = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(
    () =>
      supabase
        .from("support_threads")
        .select(THREAD_FIELDS)
        .order("last_message_at", { ascending: false })
        .limit(500)
        .then(({ data, error: e }) => {
          if (e) {
            setError(e.message.includes("support_threads") ? "ยังไม่ได้รัน migration 20261215_support_chat.sql บน Supabase" : e.message);
            setThreads([]);
            return;
          }
          setThreads((data as unknown as Thread[]) ?? []);
        }),
    [],
  );

  // ---------- รายการห้อง + ข้อความใหม่แบบสด ----------
  useEffect(() => {
    loadThreads();
    const ch = supabase
      .channel("support-admin-panel")
      .on("postgres_changes", { event: "*", schema: "public", table: "support_threads" }, () => loadThreads())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_messages" }, ({ new: n }) => {
        const m = n as Message;
        if (m.thread_id !== activeRef.current) return;
        setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [...(prev ?? []), m]));
        if (m.sender === "customer" && document.visibilityState === "visible") markRead(m.thread_id);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadThreads]);

  // ---------- เปิดห้อง ----------
  const openThread = (id: string | null) => {
    if (id === activeId) return;
    activeRef.current = id;
    setMessages(null);
    setText("");
    setError("");
    setActiveId(id);
  };

  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    supabase
      .from("support_messages")
      .select(MSG_FIELDS)
      .eq("thread_id", activeId)
      .order("created_at", { ascending: false })
      .limit(300)
      .then(({ data }) => alive && setMessages(((data as Message[]) ?? []).reverse()));
    markRead(activeId);
    return () => {
      alive = false;
    };
  }, [activeId]);

  useLayoutEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages?.length]);

  const send = async () => {
    const body = text.trim();
    if (!body || !activeId || sending) return;
    setSending(true);
    setError("");
    const { data, error: e } = await supabase.rpc("admin_send_support_message", { p_customer_id: activeId, p_body: body });
    setSending(false);
    if (e) return setError(friendly(e.message));
    const m = data as Message;
    if (m) setMessages((prev) => (prev?.some((x) => x.id === m.id) ? prev : [...(prev ?? []), m]));
    setText("");
  };

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (threads ?? []).filter(
      (t) =>
        (!onlyUnread || t.admin_unread > 0) &&
        (!q || nameOf(t).toLowerCase().includes(q) || (t.customers?.phone ?? "").includes(q) || (t.last_preview ?? "").toLowerCase().includes(q)),
    );
  }, [threads, search, onlyUnread]);
  const active = threads?.find((t) => t.customer_id === activeId) ?? null;

  if (threads === null)
    return (
      <div className="flex justify-center py-20">
        <Loader2 size={32} className="animate-spin text-blue-500" />
      </div>
    );

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-120 overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
      {/* ---------- รายการห้อง ---------- */}
      <aside className={`${activeId ? "hidden md:flex" : "flex"} w-full flex-col border-r border-slate-100 md:w-80 md:shrink-0`}>
        <div className="space-y-2 border-b border-slate-100 p-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อ / เบอร์ / ข้อความ"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-400"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
            <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} /> เฉพาะที่ยังไม่อ่าน
          </label>
        </div>
        {error && !activeId && <p className="m-3 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-600">{error}</p>}
        <div className="flex-1 overflow-y-auto">
          {shown.length === 0 ? (
            <div className="p-10 text-center text-slate-400">
              <MessageCircle size={40} className="mx-auto mb-2 text-slate-300" />
              <p className="text-sm font-bold">{threads.length ? "ไม่พบแชทที่ตรงกับการค้นหา" : "ยังไม่มีลูกค้าทักมา"}</p>
            </div>
          ) : (
            shown.map((t) => (
              <button
                key={t.customer_id}
                onClick={() => openThread(t.customer_id)}
                className={`flex w-full items-center gap-3 border-b border-slate-50 px-3 py-3 text-left transition ${t.customer_id === activeId ? "bg-blue-50" : "hover:bg-slate-50"}`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-black text-emerald-700">
                  {nameOf(t).slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={`flex-1 truncate text-sm ${t.admin_unread ? "font-black text-slate-800" : "font-bold text-slate-700"}`}>{nameOf(t)}</span>
                    <span className="shrink-0 text-[11px] font-bold text-slate-400">{fmtWhen(t.last_message_at)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`flex-1 truncate text-xs ${t.admin_unread ? "font-bold text-slate-700" : "text-slate-400"}`}>
                      {t.last_sender === "admin" && "คุณ: "}
                      {t.last_preview}
                    </span>
                    {t.admin_unread > 0 && (
                      <span className="min-w-5 shrink-0 rounded-full bg-red-500 px-1.5 text-center text-[11px] font-black text-white">{t.admin_unread}</span>
                    )}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* ---------- ห้องแชท ---------- */}
      <section className={`${activeId ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
        {!active ? (
          <div className="flex flex-1 flex-col items-center justify-center text-slate-400">
            <Headset size={48} className="mb-2 text-slate-300" />
            <p className="text-sm font-bold">เลือกแชทลูกค้าทางซ้าย</p>
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 border-b border-slate-100 px-3 py-3">
              <button onClick={() => openThread(null)} className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 md:hidden"><ChevronLeft /></button>
              <div className="min-w-0 flex-1">
                <p className="truncate font-black text-slate-800">
                  {nameOf(active)}
                  {active.customers?.is_blocked && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-black text-red-600">ถูกระงับ</span>}
                </p>
              </div>
              {active.customers?.phone && (
                <a href={`tel:${active.customers.phone}`} className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700">
                  <Phone size={15} /> <span className="hidden sm:inline">{active.customers.phone}</span>
                </a>
              )}
            </header>

            <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50 px-3 py-3">
              {messages === null ? (
                <div className="flex justify-center py-10"><Loader2 className="animate-spin text-blue-500" /></div>
              ) : (
                messages.map((m, i) => {
                  const mine = m.sender === "admin";
                  const newDay = i === 0 || dayOf(messages[i - 1].created_at) !== dayOf(m.created_at);
                  return (
                    <div key={m.id}>
                      {newDay && <p className="my-3 text-center text-[11px] font-bold text-slate-400">{dayOf(m.created_at)}</p>}
                      <div className={`flex items-end gap-1.5 ${mine ? "flex-row-reverse" : ""}`}>
                        <div className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${mine ? "rounded-br-md bg-blue-600 text-white" : "rounded-bl-md bg-white text-slate-800"}`}>
                          {(m.order_id || m.order_number) && (
                            <span className={`mb-1 flex w-fit items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-black ${mine ? "bg-white/20" : "bg-amber-100 text-amber-800"}`}>
                              <ClipboardList size={13} /> ออเดอร์ #{m.order_number ?? "—"}
                            </span>
                          )}
                          <p className="whitespace-pre-wrap wrap-break-word">{m.body}</p>
                        </div>
                        <span className="mb-0.5 shrink-0 text-[10px] font-bold text-slate-400">
                          {mine && m.sender_name ? `${m.sender_name} · ` : ""}
                          {timeOf(m.created_at)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            <div className="border-t border-slate-100 p-3">
              {error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-1.5 text-sm font-bold text-red-600">{error}</p>}
              <div className="flex items-end gap-2">
                <textarea
                  rows={1}
                  maxLength={2000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter = ส่ง, Shift+Enter = ขึ้นบรรทัดใหม่ (กันส่งตอนกำลังพิมพ์ไทยผ่าน IME)
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="พิมพ์ตอบลูกค้า... (Enter ส่ง · Shift+Enter ขึ้นบรรทัด)"
                  className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-400"
                  style={{ fieldSizing: "content" } as React.CSSProperties}
                />
                <button
                  onClick={send}
                  disabled={!text.trim() || sending}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:opacity-40"
                  aria-label="ส่ง"
                >
                  {sending ? <Loader2 size={18} className="animate-spin" /> : <SendHorizontal size={18} />}
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
