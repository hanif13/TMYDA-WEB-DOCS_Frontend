"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, FilePen, History, X } from "lucide-react";
import { toast } from "react-hot-toast";
import { cn } from "@/lib/utils";
import { getMediaUrl, RequestStep } from "@/lib/api";
import { DocRequest } from "@/lib/types";
import { toScheduleDays } from "./ScheduleField";

// Request detail ("design B"): title and summary on top, approval steps, then the request's
// fields grouped into numbered sections with a jump menu, and the actions pinned at the bottom.

export type DetailField = {
    key: string;
    label: string;
    type?: string;
    isTextarea?: boolean;
    columns?: { id: string; label: string; type: "text" | "number" }[];
    items?: { id: string; label: string }[];
    unitColumn?: boolean;
    totalLabel?: string;
};

type Section = { id: string; title: string; count?: number; fields: DetailField[]; lead?: DetailField };

const SIMPLE = new Set(["text", "number", "date", "user-select", "select-org", "select-sub", "sum"]);
const SIGN_KEYS = new Set(["signer", "position", "contact", "signature"]);
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const MANUAL_STATUSES = ["รอดำเนินการ", "กำลังดำเนินการ", "เสร็จสิ้น"];

export const STATUS_TONE: Record<string, string> = {
    "เสร็จสิ้น": "bg-green-50 text-green-700",
    "กำลังดำเนินการ": "bg-blue-50 text-blue-700",
    "รอดำเนินการ": "bg-amber-50 text-amber-700",
    "รออนุมัติ": "bg-amber-50 text-amber-700",
    "รอลงนาม": "bg-violet-50 text-violet-700",
    "ส่งกลับแก้ไข": "bg-rose-50 text-rose-700",
};

const blankRow = (x: unknown) =>
    x === null || x === undefined || (typeof x === "string" && !x.trim()) ||
    (typeof x === "object" && !Array.isArray(x) && Object.values(x as Record<string, unknown>).every(y => y === null || y === undefined || String(y).trim() === ""));
const isEmpty = (v: unknown) =>
    v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && v.every(blankRow));

/** Fields of one request, grouped: runs of short fields share a section, each list/table gets its own. */
/** Schedule days that have at least one filled row, with only those rows. */
const filledSchedule = (v: unknown) =>
    Array.isArray(v) && v.length
        ? toScheduleDays(v).map(d => ({ ...d, rows: d.rows.filter(r => [r.activity, r.speaker, r.note].some(x => x.trim())) })).filter(d => d.rows.length)
        : [];
const thDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "");

function buildSections(config: DetailField[], values: Record<string, unknown>): Section[] {
    const sections: Section[] = [];
    const signFields: DetailField[] = [];
    let run: DetailField[] = [];
    const flushRun = () => {
        if (!run.length) return;
        const first = sections.length === 0;
        const single = run.length === 1 && run[0].isTextarea;
        sections.push({ id: `s${sections.length}`, title: first ? "ข้อมูลทั่วไป" : single ? run[0].label : "รายละเอียดเพิ่มเติม", fields: run });
        run = [];
    };
    for (const f of config) {
        if (f.type === "schedule") {
            const days = filledSchedule(values[f.key]);
            if (!days.length) continue;
            flushRun();
            sections.push({ id: `s${sections.length}`, title: days.length > 1 ? `${f.label} ${days.length} วัน` : f.label, count: days.reduce((n, d) => n + d.rows.length, 0), fields: [f] });
            continue;
        }
        if (isEmpty(values[f.key])) continue;
        if (SIGN_KEYS.has(f.key)) { signFields.push(f); continue; }
        const prev = sections[sections.length - 1];
        // the closing paragraph belongs with the paragraphs above it
        if (f.key === "conclusion" && !run.length && prev?.fields[0]?.key === "paragraphs") { prev.lead = f; continue; }
        if (!f.type || SIMPLE.has(f.type)) { run.push(f); continue; }
        flushRun();
        const v = values[f.key];
        sections.push({ id: `s${sections.length}`, title: f.label, count: Array.isArray(v) ? v.filter(x => !blankRow(x)).length : undefined, fields: [f] });
    }
    flushRun();
    if (signFields.length) sections.push({ id: `s${sections.length}`, title: "ผู้ลงนามและการติดต่อ", fields: signFields });
    return sections;
}

/** Plain text of a section, for the copy button. */
function sectionText(s: Section, values: Record<string, unknown>) {
    const line = (f: DetailField) => {
        const v = values[f.key];
        if (f.type === "schedule") {
            return filledSchedule(v).map((d, i) => [`วันที่ ${i + 1}${d.date ? ` ${thDate(d.date)}` : ""}`,
                ...d.rows.map(r => `${r.start}-${r.end} น. ${r.activity}${r.speaker ? ` (วิทยากร: ${r.speaker})` : ""}${r.note ? ` — ${r.note}` : ""}`)].join("\n")).join("\n\n");
        }
        if (f.type === "image-upload") return null;
        if (Array.isArray(v)) {
            const rows = v.map((x, i) => {
                if (typeof x !== "object" || x === null) return `${i + 1}. ${String(x)}`;
                const o = x as Record<string, unknown>;
                if (f.columns) return `${i + 1}. ${f.columns.map(c => String(o[c.id] ?? "")).join(" | ")}`;
                if (o.type === "list") return [o.title, ...((o.items as string[]) ?? []).map(t => `- ${t}`)].filter(Boolean).join("\n");
                if (o.type === "text") return String(o.value ?? "");
                return `${i + 1}. ${Object.values(o).filter(y => typeof y === "string" || typeof y === "number").join(" ")}`;
            });
            return `${f.label}\n${rows.join("\n")}`;
        }
        if (typeof v === "object" && v !== null) return null;
        return `${f.label}: ${String(v)}`;
    };
    return [...s.fields.map(line), s.lead ? line(s.lead) : null].filter(Boolean).join("\n");
}

function Value({ f, v }: { f: DetailField; v: unknown }) {
    const arr = Array.isArray(v) ? (v as Record<string, unknown>[]).filter(x => !blankRow(x)) : [];
    switch (f.type) {
        case "dynamic-table":
            return (
                <>
                    <div className="hidden sm:block overflow-x-auto">
                        <table className="w-full text-[15px]">
                            <thead>
                                <tr className="border-b border-slate-100">
                                    <th className="w-10 py-2.5 pl-5 text-left text-xs font-bold text-slate-400">#</th>
                                    {f.columns?.map(c => <th key={c.id} className="py-2.5 px-4 text-left text-xs font-bold text-slate-500">{c.label}</th>)}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-50">
                                {arr.map((row, i) => (
                                    <tr key={i}>
                                        <td className="py-2.5 pl-5 text-slate-400 tabular-nums">{i + 1}</td>
                                        {f.columns?.map(c => (
                                            <td key={c.id} className={cn("py-2.5 px-4 text-slate-800", c.type === "number" && "tabular-nums")}>
                                                {c.type === "number" ? Number(row[c.id] || 0).toLocaleString() : String(row[c.id] || "—")}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="sm:hidden divide-y divide-slate-50 px-4">
                        {arr.map((row, i) => (
                            <div key={i} className="py-3">
                                <p className="font-bold text-slate-800">{i + 1}. {String(row[f.columns?.[0]?.id ?? ""] || "—")}</p>
                                <p className="text-sm text-slate-500 mt-0.5">
                                    {f.columns?.slice(1).map(c => c.type === "number" ? Number(row[c.id] || 0).toLocaleString() : String(row[c.id] || "")).filter(Boolean).join(" · ")}
                                </p>
                            </div>
                        ))}
                    </div>
                </>
            );
        case "dynamic-budget": {
            const total = arr.reduce((a, x) => a + (Number(x.amount) || 0), 0);
            const unit = (x: Record<string, unknown>) => (f.unitColumn ? String(x.unit ?? "").trim() || "คน" : "บาท");
            return (
                <div className="px-5 py-2">
                    {arr.map((x, i) => (
                        <div key={i} className="flex items-baseline justify-between gap-4 py-2.5 border-b border-slate-50 last:border-0">
                            <span className="text-[15px] text-slate-700 min-w-0">{String(x.title || x.item || x.name || "—")}</span>
                            <span className="font-bold text-slate-900 tabular-nums whitespace-nowrap">{Number(x.amount || 0).toLocaleString()} <span className="text-xs font-semibold text-slate-400">{unit(x)}</span></span>
                        </div>
                    ))}
                    {arr.length > 1 && (
                        <div className="flex items-baseline justify-between gap-4 mt-1 mb-2 px-4 py-3 rounded-xl bg-blue-50 text-blue-800">
                            <span className="text-sm font-bold">{f.totalLabel ?? "รวมทั้งหมด"}</span>
                            <span className="font-black tabular-nums">{total.toLocaleString()} {!f.unitColumn && <span className="text-xs font-bold">บาท</span>}</span>
                        </div>
                    )}
                </div>
            );
        }
        case "dynamic-plan":
            return (
                <div className="px-5 py-3 space-y-3">
                    {arr.map((x, i) => {
                        const months = Array.isArray(x.months) ? (x.months as number[]) : [];
                        return (
                            <div key={i}>
                                <p className="text-[15px] font-semibold text-slate-800 mb-1.5">{i + 1}. {String(x.activity || "—")}</p>
                                <div className="flex flex-wrap gap-1">
                                    {MONTHS.map((m, mi) => (
                                        <span key={m} className={cn("text-[11px] px-1.5 py-0.5 rounded-md font-bold",
                                            months.includes(mi + 1) ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-300")}>{m}</span>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            );
        case "image-upload": {
            const imgs = Array.isArray(v) ? v.map(String) : [String(v)];
            return (
                <div className={cn("grid gap-2", imgs.length > 1 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1")}>
                    {imgs.map((src, i) => (
                        <a key={i} href={getMediaUrl(src)} target="_blank" rel="noreferrer"
                            className={cn("block overflow-hidden rounded-xl border border-slate-100 bg-slate-50 hover:border-blue-300", imgs.length > 1 ? "aspect-video" : "max-w-[240px]")}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={getMediaUrl(src)} alt={`${f.label} ${i + 1}`} className={cn("w-full", imgs.length > 1 ? "h-full object-cover" : "h-auto")} />
                        </a>
                    ))}
                </div>
            );
        }
        case "evaluation-table": {
            const scores = (v ?? {}) as Record<string, unknown>;
            const nums = Object.values(scores).filter((s): s is number => typeof s === "number");
            return (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 text-xs text-slate-500">
                                <th className="py-2.5 px-5 text-left font-bold">หัวข้อ</th>
                                {[5, 4, 3, 2, 1].map(s => <th key={s} className="w-10 py-2.5 text-center font-bold">{s}</th>)}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {f.items?.map(item => (
                                <tr key={item.id}>
                                    <td className="py-2.5 px-5 text-slate-700">{item.label}</td>
                                    {[5, 4, 3, 2, 1].map(s => (
                                        <td key={s} className="text-center text-blue-600">{scores[item.id] === s ? <Check className="w-4 h-4 inline" /> : ""}</td>
                                    ))}
                                </tr>
                            ))}
                            <tr className="bg-blue-50 font-bold text-blue-800">
                                <td className="py-2.5 px-5">ค่าเฉลี่ย</td>
                                <td colSpan={5} className="py-2.5 px-5 text-right tabular-nums">{nums.length ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2) : "—"}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            );
        }
        case "dynamic-appointee-list":
            return (
                <div className="px-5 py-1 divide-y divide-slate-50">
                    {arr.map((x, i) => (
                        <div key={i} className="py-3">
                            <p className="font-bold text-slate-800">{i + 1}. {String(x.name || "—")}</p>
                            <p className="text-sm mt-0.5">
                                {!!x.oldPosition && <span className="text-slate-400">เดิม: {String(x.oldPosition)} → </span>}
                                <span className="font-semibold text-emerald-700">แต่งตั้ง: {String(x.newPosition || "—")}</span>
                            </p>
                        </div>
                    ))}
                </div>
            );
        case "flexible-content": {
            let listNo = 0;
            return (
                <div className="px-5 py-3 space-y-4 text-[15.5px] leading-8 text-slate-700">
                    {arr.map((b, i) => {
                        if (b.type === "text") return <p key={i} className="whitespace-pre-wrap">{String(b.value ?? "")}</p>;
                        if (b.type === "list") {
                            const titled = !!String(b.title ?? "").trim();
                            if (titled) listNo++;
                            return (
                                <div key={i}>
                                    {titled && <p className="font-bold text-slate-900">{listNo}. {String(b.title)}</p>}
                                    <ul className={cn("space-y-1", titled && "pl-6")}>
                                        {((b.items as string[]) ?? []).map((t, j) => <li key={j}>{titled ? `${listNo}.${j + 1} ` : "• "}{t}</li>)}
                                    </ul>
                                </div>
                            );
                        }
                        if (b.type === "budget") return (
                            <div key={i} className="space-y-1">
                                {((b.items as Record<string, unknown>[]) ?? []).map((x, j) => (
                                    <div key={j} className="flex justify-between gap-4"><span>{String(x.item ?? "")}</span><span className="font-bold tabular-nums">{Number(x.amount || 0).toLocaleString()} บาท</span></div>
                                ))}
                            </div>
                        );
                        return null;
                    })}
                </div>
            );
        }
        case "dynamic-list":
            return (
                <ol className="px-5 py-3 space-y-1">
                    {(v as unknown[]).map((t, i) => (
                        <li key={i} className="grid grid-cols-[28px_1fr] gap-1.5 py-1 text-[15.5px] leading-8 text-slate-700">
                            <span className="mt-1 grid h-6 w-6 place-items-center rounded-lg bg-blue-50 text-xs font-black text-blue-600 tabular-nums">{i + 1}</span>
                            <span className="whitespace-pre-wrap break-words min-w-0">{String(t)}</span>
                        </li>
                    ))}
                </ol>
            );
        case "schedule": {
            const days = filledSchedule(v);
            return (
                <div className="divide-y divide-slate-100">
                    {days.map((d, di) => (
                        <div key={di} className="px-4 py-3 sm:px-5">
                            {(days.length > 1 || d.date) && (
                                <p className="mb-2 text-sm font-bold text-slate-800">
                                    <span className="mr-2 rounded-md bg-blue-600 px-1.5 py-0.5 text-xs text-white">วันที่ {di + 1}</span>{thDate(d.date)}
                                </p>
                            )}
                            <ol className="space-y-1">
                                {d.rows.map((r, ri) => (
                                    <li key={ri} className="grid grid-cols-1 gap-0.5 py-1.5 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-4">
                                        <span className="text-sm font-bold tabular-nums text-blue-700">{r.start}–{r.end} น.</span>
                                        <span className="min-w-0 text-[15.5px] leading-7 text-slate-800">
                                            {r.activity || "—"}
                                            {(r.speaker || r.note) && <span className="block text-sm text-slate-500">{[r.speaker && `วิทยากร: ${r.speaker}`, r.note].filter(Boolean).join(" · ")}</span>}
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    ))}
                </div>
            );
        }
        case "number":
            return <span className="tabular-nums">{Number.isFinite(Number(v)) ? Number(v).toLocaleString() : String(v)}</span>;
        case "sum":
            return <span className="font-black text-blue-800 tabular-nums">{Number(v || 0).toLocaleString()} <span className="text-xs font-bold">บาท</span></span>;
        default:
            return <span className="whitespace-pre-wrap break-words">{String(v)}</span>;
    }
}

function stepBadge(st: RequestStep) {
    if (st.status === "approved") return { tone: "bg-green-600", text: st.role === "transfer" ? "โอนแล้ว" : "อนุมัติแล้ว", ok: true };
    if (st.status === "returned") return { tone: "bg-rose-500", text: "ส่งกลับแก้ไข", ok: false };
    if (st.status === "pending") return { tone: "bg-amber-500", text: "รอพิจารณา", ok: false };
    return { tone: "bg-slate-300", text: "ยังไม่ถึงคิว", ok: false };
}
const shortDate = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Props = {
    request: DocRequest;
    typeLabel: string;
    typeIcon?: string;
    fieldsConfig: DetailField[];
    steps: RequestStep[];
    stepRoleLabel: Record<string, string>;
    /** shown under the steps (e.g. what to fix after a request was sent back) */
    notice?: React.ReactNode;
    canSetStatus: boolean;
    onSetStatus: (status: string) => void;
    onClose: () => void;
    /** extra buttons in the bottom bar (issue, edit, finish) */
    actions?: React.ReactNode;
    /** the main button (open the PDF), always last / full width on phones */
    primaryAction: React.ReactNode;
    /** result-document block (managers attach the final file) */
    resultSection?: React.ReactNode;
    /** given when this viewer may ask to fix the issued document (it keeps its number) */
    onRevise?: (reason: string) => Promise<void>;
    /** given when an open revision may still be called off (not resubmitted yet) */
    onCancelRevision?: () => Promise<void>;
};

export default function RequestDetailModal({ request, typeLabel, typeIcon, fieldsConfig, steps, stepRoleLabel, notice, canSetStatus, onSetStatus, onClose, actions, primaryAction, resultSection, onRevise, onCancelRevision }: Props) {
    const values = useMemo(() => (request.fields ?? {}) as Record<string, unknown>, [request.fields]);
    const sections = useMemo(() => {
        const s = buildSections(fieldsConfig, values);
        if (resultSection) s.push({ id: "result", title: "เอกสารผลลัพธ์", fields: [] });
        return s;
    }, [fieldsConfig, values, resultSection]);
    const [active, setActive] = useState(sections[0]?.id ?? "");
    const scrollRef = useRef<HTMLDivElement>(null);
    const navRef = useRef<HTMLDivElement>(null);

    const title = String(values.subject || values.projectName || values.title || typeLabel);
    const revisions = request.revisions ?? [];
    const openRev = revisions.length && !revisions[revisions.length - 1].issuedAt ? revisions[revisions.length - 1] : null;
    const issuedRevisions = revisions.filter(r => r.issuedAt).length;
    const [reviseOpen, setReviseOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const thaiDate = (d: string) => new Date(d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
    const submitRevise = async () => {
        if (!onRevise || !reason.trim()) return;
        setBusy(true);
        try { await onRevise(reason.trim()); setReviseOpen(false); setReason(""); } finally { setBusy(false); }
    };
    const docNo = (request.resultDoc as { docNo?: string } | undefined)?.docNo;

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    // highlight the section being read
    useEffect(() => {
        const root = scrollRef.current;
        if (!root) return;
        const onScroll = () => {
            const top = root.getBoundingClientRect().top + 120;
            let current = sections[0]?.id ?? "";
            for (const s of sections) {
                const el = root.querySelector<HTMLElement>(`[data-section="${s.id}"]`);
                if (el && el.getBoundingClientRect().top <= top) current = s.id;
            }
            if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = sections[sections.length - 1]?.id ?? current;
            setActive(current);
        };
        root.addEventListener("scroll", onScroll, { passive: true });
        return () => root.removeEventListener("scroll", onScroll);
    }, [sections]);

    useEffect(() => {
        navRef.current?.querySelector<HTMLElement>(`[data-nav="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }, [active]);

    const jump = (id: string) => {
        const root = scrollRef.current;
        const el = root?.querySelector<HTMLElement>(`[data-section="${id}"]`);
        if (!root || !el) return;
        const isPhone = window.matchMedia("(max-width: 1023px)").matches;
        root.scrollTo({ top: el.offsetTop - (isPhone ? 64 : 16), behavior: "smooth" });
    };

    const copy = async (s: Section) => {
        const text = sectionText(s, values);
        try { await navigator.clipboard.writeText(text); toast.success(`คัดลอก "${s.title}" แล้ว`); }
        catch { toast.error("คัดลอกไม่สำเร็จ"); }
    };

    const statusOptions = MANUAL_STATUSES.includes(request.status) ? MANUAL_STATUSES : [request.status, ...MANUAL_STATUSES];

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm sm:p-4 animate-in fade-in duration-200" onClick={onClose}>
            <div
                role="dialog" aria-modal="true" aria-label={title}
                className="relative flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:h-[94vh] sm:rounded-[2rem] select-text animate-in zoom-in-95 duration-200"
                onClick={e => e.stopPropagation()}
            >
                <div ref={scrollRef} className="relative flex-1 overflow-y-auto overscroll-contain">
                    {/* ── Header: what this is, who asked, where it stands ── */}
                    <header className="border-b border-slate-100 px-4 pb-4 pt-4 sm:px-7 sm:pb-5 sm:pt-6">
                        <div className="flex items-start gap-3">
                            <div className="min-w-0 flex-1">
                                <div className="mb-2.5 flex flex-wrap gap-1.5">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-bold text-cyan-700">
                                        {typeIcon && <span aria-hidden>{typeIcon}</span>}{typeLabel}
                                    </span>
                                    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", STATUS_TONE[request.status] ?? "bg-slate-100 text-slate-600")}>
                                        <span className="h-1.5 w-1.5 rounded-full bg-current" />{request.status}
                                    </span>
                                    {issuedRevisions > 0 && !openRev && (
                                        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                                            <FilePen className="h-3.5 w-3.5" />ฉบับแก้ไขครั้งที่ {issuedRevisions}
                                        </span>
                                    )}
                                </div>
                                <h2 className="text-lg font-extrabold leading-snug text-slate-900 sm:text-[22px] [text-wrap:balance] break-words">{title}</h2>
                            </div>
                            <button onClick={onClose} aria-label="ปิด" className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-900">
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <dl className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4 sm:gap-2.5">
                            {[
                                ["ผู้ขอจัดทำ", request.requestedBy],
                                ["หน่วยงาน / สังกัด", request.department],
                                ["ส่งคำขอเมื่อ", request.requestedAt],
                                ["เลขที่เอกสาร", docNo || "ยังไม่ออกเลข"],
                            ].map(([k, val]) => (
                                <div key={k} className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                                    <dt className="text-xs font-semibold text-slate-500">{k}</dt>
                                    <dd className={cn("mt-0.5 line-clamp-2 break-words text-sm font-bold leading-snug sm:text-[15px] lg:truncate", val === "ยังไม่ออกเลข" ? "text-slate-400" : "text-slate-900")} title={val}>{val}</dd>
                                </div>
                            ))}
                        </dl>

                        {steps.length > 0 && (
                            <ol className="mt-5 flex flex-col gap-3 sm:flex-row sm:gap-0" aria-label="ขั้นตอนการอนุมัติ">
                                {steps.map((st, i) => {
                                    const b = stepBadge(st);
                                    const who = st.actorName ?? st.assignee;
                                    return (
                                        <li key={st.id} className="relative flex min-w-0 flex-1 items-start gap-2.5 sm:flex-col sm:items-center sm:text-center">
                                            {i < steps.length - 1 && (
                                                <span aria-hidden className={cn("absolute hidden h-0.5 sm:block top-[13px] left-[calc(50%+18px)] right-[calc(-50%+18px)]", b.ok ? "bg-green-500" : "bg-slate-200")} />
                                            )}
                                            <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-black text-white", b.tone)}>
                                                {b.ok ? <Check className="h-4 w-4" strokeWidth={3} /> : st.status === "returned" ? "!" : i + 1}
                                            </span>
                                            <div className="min-w-0 sm:mt-1.5 sm:px-2">
                                                <p className="text-sm font-bold text-slate-800">{st.roleTitle ?? stepRoleLabel[st.role] ?? "ขั้นอนุมัติ"}</p>
                                                <p className="text-xs text-slate-500">
                                                    {b.text}{who ? ` · ${who}` : ""}{st.actedAt ? ` · ${shortDate(st.actedAt)}` : ""}
                                                </p>
                                                {st.attachmentUrls?.length > 0 && (
                                                    <p className="mt-0.5 flex flex-wrap gap-2 sm:justify-center">
                                                        {st.attachmentUrls.map((u, j) => <a key={u} href={u} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-600 hover:underline">ไฟล์แนบ {j + 1}</a>)}
                                                    </p>
                                                )}
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                        {openRev && (
                            <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-start">
                                <FilePen className="hidden h-5 w-5 shrink-0 text-amber-600 sm:block" />
                                <div className="min-w-0 flex-1 leading-relaxed">
                                    <p className="font-bold">กำลังแก้ไขเอกสาร (ครั้งที่ {openRev.no}) · เลขที่ {docNo ?? "เดิม"} จะคงไว้</p>
                                    <p className="mt-0.5 break-words">เหตุผล: {openRev.reason}</p>
                                    <p className="mt-0.5 text-xs text-amber-700">ขอโดย {openRev.byName ?? "—"} · {thaiDate(openRev.at)} — แก้ไขคำขอแล้วส่งใหม่ ระบบจะให้อนุมัติใหม่ทุกขั้น แล้วออกเอกสารด้วยเลขเดิม</p>
                                </div>
                                {onCancelRevision && (
                                    <button type="button" disabled={busy}
                                        onClick={async () => { setBusy(true); try { await onCancelRevision(); } finally { setBusy(false); } }}
                                        className="shrink-0 self-start rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-60">
                                        ยกเลิกการขอแก้ไข
                                    </button>
                                )}
                            </div>
                        )}
                        {notice && !openRev && <div className="mt-4">{notice}</div>}
                        {revisions.some(r => r.previousPdf) && (
                            <details className="group mt-3 text-sm">
                                <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-1 py-0.5 text-xs font-bold text-slate-500 hover:text-slate-800">
                                    <History className="h-3.5 w-3.5" />ประวัติการแก้ไข ({revisions.length})
                                </summary>
                                <ol className="mt-2 space-y-1.5 border-l-2 border-slate-100 pl-3">
                                    {revisions.map(r => (
                                        <li key={r.no} className="text-[13px] leading-relaxed text-slate-600">
                                            <b className="text-slate-800">ครั้งที่ {r.no}</b> · {thaiDate(r.at)} · {r.byName ?? "—"} — {r.reason}
                                            {r.previousPdf && <> · <a href={r.previousPdf} target="_blank" rel="noreferrer" className="font-semibold text-blue-600 hover:underline">ฉบับก่อนแก้</a></>}
                                            {!r.issuedAt && <span className="ml-1 text-amber-600">(กำลังแก้ไข)</span>}
                                        </li>
                                    ))}
                                </ol>
                            </details>
                        )}
                    </header>

                    {/* ── Body: jump menu + numbered sections ── */}
                    <div className="grid grid-cols-1 gap-0 px-3 pb-8 pt-3 sm:px-7 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-7 lg:pt-6">
                        <nav ref={navRef} aria-label="หัวข้อ"
                            className="sticky top-0 z-[2] -mx-3 mb-2 flex gap-1.5 overflow-x-auto bg-white px-3 py-2 [scrollbar-width:none] lg:mx-0 lg:mb-0 lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible lg:p-0">
                            {sections.map((s, i) => (
                                <button key={s.id} type="button" data-nav={s.id} onClick={() => jump(s.id)}
                                    className={cn(
                                        "shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-left text-[13px] font-semibold transition-colors lg:truncate lg:rounded-xl lg:border-0 lg:border-l-[3px] lg:px-2.5 lg:py-2",
                                        active === s.id ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500 hover:text-slate-800 lg:border-transparent",
                                    )}>
                                    {i + 1} · {s.title}{s.count ? ` (${s.count})` : ""}
                                </button>
                            ))}
                        </nav>

                        <div className="min-w-0 space-y-4">
                            {sections.length === 0 && <p className="py-10 text-center text-sm text-slate-400">ไม่มีข้อมูลรายละเอียด</p>}
                            {sections.map((s, i) => (
                                <section key={s.id} data-section={s.id} className="overflow-hidden rounded-[1.25rem] border border-slate-200/80">
                                    <header className="flex items-center gap-2.5 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:px-5">
                                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-blue-600 text-xs font-black text-white">{i + 1}</span>
                                        <h3 className="min-w-0 flex-1 text-[15px] font-extrabold text-slate-900">{s.title}{s.count ? <span className="font-semibold text-slate-400"> · {s.count} รายการ</span> : null}</h3>
                                        {s.id !== "result" && (
                                            <button type="button" onClick={() => copy(s)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-white hover:text-blue-600">
                                                <Copy className="h-3.5 w-3.5" />คัดลอก
                                            </button>
                                        )}
                                    </header>
                                    {s.id === "result" ? (
                                        <div className="p-4 sm:p-5">{resultSection}</div>
                                    ) : s.fields.length === 1 && s.fields[0].type && !SIMPLE.has(s.fields[0].type) ? (
                                        <div className={cn(s.fields[0].type === "image-upload" && "p-4 sm:p-5")}><Value f={s.fields[0]} v={values[s.fields[0].key]} /></div>
                                    ) : (
                                        <dl className="px-4 py-1.5 sm:px-5">
                                            {s.fields.map(f => (
                                                <div key={f.key} className="grid grid-cols-1 gap-0.5 border-b border-slate-50 py-3 last:border-0 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-4">
                                                    <dt className="text-[13px] font-semibold text-slate-500 sm:pt-0.5">{f.label}</dt>
                                                    <dd className="min-w-0 text-[15.5px] font-medium leading-7 text-slate-900">
                                                        {f.type === "image-upload" ? <Value f={f} v={values[f.key]} /> : <Value f={{ ...f, type: f.type && SIMPLE.has(f.type) ? f.type : undefined }} v={values[f.key]} />}
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>
                                    )}
                                    {s.lead && (
                                        <p className="mx-4 mb-4 rounded-2xl bg-blue-50 px-4 py-3 text-[15.5px] leading-8 text-blue-950 sm:mx-5">
                                            <b>{s.lead.label}:</b> <span className="whitespace-pre-wrap">{String(values[s.lead.key])}</span>
                                        </p>
                                    )}
                                </section>
                            ))}
                        </div>
                    </div>
                </div>

                {reviseOpen && (
                    <div className="absolute inset-0 z-10 flex items-end justify-center bg-slate-900/30 sm:items-center" onClick={() => !busy && setReviseOpen(false)}>
                        <form
                            onSubmit={e => { e.preventDefault(); submitRevise(); }}
                            onClick={e => e.stopPropagation()}
                            className="w-full max-w-lg rounded-t-[1.75rem] bg-white p-5 shadow-2xl sm:rounded-[1.75rem] sm:p-6 pb-[max(20px,env(safe-area-inset-bottom))]"
                        >
                            <h3 className="text-lg font-extrabold text-slate-900">ขอแก้ไขเอกสาร</h3>
                            <p className="mt-1 text-sm leading-relaxed text-slate-500">
                                เลขที่ <b className="text-slate-700">{docNo ?? "เดิม"}</b> จะคงไว้ · คำขอจะกลับไปให้ผู้ขอแก้ไข แล้วต้องอนุมัติใหม่ทุกขั้นก่อนออกเอกสารฉบับแก้ไข · ไฟล์ฉบับเดิมเก็บไว้ในประวัติ
                            </p>
                            <label htmlFor="revise-reason" className="mt-4 block text-sm font-semibold text-slate-700">เหตุผลที่ขอแก้ไข *</label>
                            <textarea id="revise-reason" rows={3} autoFocus value={reason} onChange={e => setReason(e.target.value)} maxLength={1000}
                                placeholder="เช่น ยอดเงินรายการที่ 3 ไม่ถูกต้อง / ช่องผู้อนุมัติยังไม่ได้ลงนาม"
                                className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-blue-400 focus:bg-white" />
                            <div className="mt-4 flex gap-2">
                                <button type="button" disabled={busy} onClick={() => setReviseOpen(false)} className="flex-1 rounded-2xl border border-slate-200 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">ยกเลิก</button>
                                <button type="submit" disabled={busy || !reason.trim()} className="flex-[2] rounded-2xl bg-amber-500 py-2.5 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50">
                                    {busy ? "กำลังส่ง..." : "ส่งคำขอแก้ไข"}
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* ── Bottom bar: phones get extra actions on one row, status + PDF below ── */}
                <div className="flex flex-col gap-2 border-t border-slate-100 bg-white/95 px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:gap-2.5 sm:px-7 sm:pb-3">
                    {(actions || onRevise) && (
                        <div className="flex gap-2 sm:contents [&>*]:min-w-0 [&>*]:flex-1 sm:[&>*]:flex-none [&>*]:whitespace-nowrap">
                            {onRevise && (
                                <button type="button" onClick={() => setReviseOpen(true)}
                                    className="flex items-center justify-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-800 hover:bg-amber-100">
                                    <FilePen className="h-4 w-4" />ขอแก้ไขเอกสาร
                                </button>
                            )}
                            {actions}
                        </div>
                    )}
                    <div className="flex gap-2 sm:contents">
                        {canSetStatus && (
                            <label className="relative w-[47%] shrink-0 sm:order-first sm:w-auto">
                                <span className="sr-only">สถานะ</span>
                                <select
                                    value={request.status}
                                    onChange={e => onSetStatus(e.target.value)}
                                    className={cn("w-full appearance-none rounded-2xl border border-slate-200 bg-white py-2.5 pl-3 pr-7 text-[13px] sm:text-sm font-bold outline-none focus:border-blue-500", (STATUS_TONE[request.status] ?? "").split(" ").find(c => c.startsWith("text-")))}
                                >
                                    {statusOptions.map(s => <option key={s} value={s} disabled={!MANUAL_STATUSES.includes(s)}>{s}</option>)}
                                </select>
                                <span aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">▼</span>
                            </label>
                        )}
                        <span className="hidden sm:order-first sm:block sm:flex-1" />
                        <div className="flex min-w-0 flex-1 sm:flex-none [&>*]:w-full [&>*]:whitespace-nowrap">{primaryAction}</div>
                    </div>
                </div>
            </div>
        </div>
    );
}
