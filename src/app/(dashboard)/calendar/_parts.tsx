"use client";
// Pieces of the calendar page: reminder editor, share picker and small helpers.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Check, Plus, Search, UserRound, X } from "lucide-react";
import { DirectoryUser, fetchUserDirectory } from "@/lib/api";

// ─── Reminders ────────────────────────────────────────────────
export const MAX_REMINDERS = 30;
const MAX_MINUTES = 365 * 24 * 60;

const UNITS = [
    { key: "minute", label: "นาที", mins: 1 },
    { key: "hour", label: "ชั่วโมง", mins: 60 },
    { key: "day", label: "วัน", mins: 1440 },
    { key: "week", label: "สัปดาห์", mins: 10080 },
] as const;

const PRESETS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];

/** 0 → "ตอนเริ่ม", 90 → "1 ชม. 30 นาที ก่อน", 1440 → "1 วันก่อน" */
export function reminderLabel(m: number) {
    if (m === 0) return "ตอนเริ่ม";
    if (m % 10080 === 0) return `${m / 10080} สัปดาห์ก่อน`;
    if (m % 1440 === 0) return `${m / 1440} วันก่อน`;
    const days = Math.floor(m / 1440), hours = Math.floor((m % 1440) / 60), mins = m % 60;
    const parts = [days ? `${days} วัน` : "", hours ? `${hours} ชม.` : "", mins ? `${mins} นาที` : ""].filter(Boolean);
    return `${parts.join(" ")} ก่อน`;
}

export function ReminderEditor({ value, onChange, compact }: { value: number[]; onChange: (v: number[]) => void; compact?: boolean }) {
    const [amount, setAmount] = useState("1");
    const [unit, setUnit] = useState<(typeof UNITS)[number]["key"]>("hour");
    const [error, setError] = useState("");
    const sorted = [...value].sort((a, b) => a - b);

    const add = (m: number) => {
        setError("");
        if (value.includes(m)) return;
        if (value.length >= MAX_REMINDERS) { setError(`ตั้งได้สูงสุด ${MAX_REMINDERS} รายการ`); return; }
        onChange([...value, m]);
    };
    const addCustom = () => {
        const n = Number(amount);
        const u = UNITS.find(x => x.key === unit)!;
        if (!Number.isInteger(n) || n < 0) { setError("กรอกตัวเลขจำนวนเต็ม 0 ขึ้นไป"); return; }
        const m = n * u.mins;
        if (m > MAX_MINUTES) { setError("ล่วงหน้าได้ไม่เกิน 1 ปี"); return; }
        add(m);
    };

    return (
        <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
                {sorted.length === 0 && <span className="text-xs text-slate-400 py-1">ยังไม่ได้ตั้งการแจ้งเตือน</span>}
                {sorted.map(m => (
                    <span key={m} className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 pl-2.5 pr-1 py-0.5 text-xs font-semibold text-amber-800">
                        <Bell className="w-3 h-3" />{reminderLabel(m)}
                        <button type="button" aria-label={`ลบการแจ้งเตือน ${reminderLabel(m)}`} onClick={() => onChange(value.filter(x => x !== m))} className="rounded-full p-0.5 hover:bg-amber-100"><X className="w-3 h-3" /></button>
                    </span>
                ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
                {PRESETS.filter(p => !value.includes(p)).slice(0, compact ? 6 : PRESETS.length).map(p => (
                    <button key={p} type="button" onClick={() => add(p)} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:border-blue-300 hover:text-blue-600">
                        <Plus className="w-3 h-3" />{reminderLabel(p)}
                    </button>
                ))}
            </div>
            <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 shrink-0">กำหนดเอง</span>
                <input type="number" min={0} inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} aria-label="จำนวน"
                    className="w-20 px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400" />
                <select value={unit} onChange={e => setUnit(e.target.value as any)} aria-label="หน่วย"
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400">
                    {UNITS.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}
                </select>
                <span className="text-xs text-slate-500">ก่อนเริ่ม</span>
                <button type="button" onClick={addCustom} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900"><Plus className="w-3 h-3" />เพิ่ม</button>
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <p className="text-[11px] text-slate-400">
                แจ้งผ่านการแจ้งเตือนบนเครื่อง (ถ้าเปิดไว้) หรืออีเมล — ตั้งค่าได้ที่ <Link href="/profile" className="text-blue-600 hover:underline">หน้าโปรไฟล์</Link>
            </p>
        </div>
    );
}

// ─── Share with people ────────────────────────────────────────
export function SharePicker({ value, onChange, year, meId }: { value: { id: string; name: string }[]; onChange: (v: { id: string; name: string }[]) => void; year?: number; meId?: string }) {
    const [users, setUsers] = useState<DirectoryUser[] | null>(null);
    const [q, setQ] = useState("");
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => { fetchUserDirectory(year).then(setUsers).catch(() => setUsers([])); }, [year]);
    useEffect(() => {
        const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, []);

    const chosen = new Set(value.map(v => v.id));
    const list = useMemo(() => {
        const s = q.trim().toLowerCase();
        return (users ?? [])
            .filter(u => u.id !== meId && !chosen.has(u.id))
            .filter(u => !s || u.name.toLowerCase().includes(s) || (u.department ?? "").toLowerCase().includes(s) || (u.position ?? "").toLowerCase().includes(s))
            .slice(0, 30);
    }, [users, q, meId, value]); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <div ref={box} className="space-y-2">
            {value.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {value.map(p => (
                        <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 pl-2 pr-1 py-0.5 text-xs font-semibold text-teal-800">
                            <UserRound className="w-3 h-3" />{p.name}
                            <button type="button" aria-label={`เลิกแชร์กับ ${p.name}`} onClick={() => onChange(value.filter(x => x.id !== p.id))} className="rounded-full p-0.5 hover:bg-teal-100"><X className="w-3 h-3" /></button>
                        </span>
                    ))}
                </div>
            )}
            <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
                    onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}
                    placeholder={users === null ? "กำลังโหลดรายชื่อ..." : "พิมพ์ชื่อคนที่จะแชร์ให้"} aria-label="ค้นหาคนที่จะแชร์ให้"
                    className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400" />
                {open && users && (
                    <div className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        {list.length === 0 ? <p className="px-3 py-2.5 text-sm text-slate-400">ไม่พบรายชื่อ</p> : list.map(u => (
                            <button key={u.id} type="button" onClick={() => { onChange([...value, { id: u.id, name: u.name }]); setQ(""); setOpen(false); }}
                                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-blue-50">
                                <UserRound className="w-4 h-4 text-slate-400 shrink-0" />
                                <span className="min-w-0 flex-1"><span className="block truncate font-medium text-slate-700">{u.name}</span>
                                    {(u.department || u.position) && <span className="block truncate text-xs text-slate-400">{[u.position, u.department].filter(Boolean).join(" · ")}</span>}</span>
                                {chosen.has(u.id) && <Check className="w-4 h-4 text-blue-600" />}
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

/** Thai message from an apiFetch error ("API error 400: {"error":"…"}"). */
export function errorText(e: unknown, fallback: string) {
    const m = String((e as Error)?.message ?? "");
    const i = m.indexOf("{");
    if (i >= 0) { try { return JSON.parse(m.slice(i)).error || fallback; } catch { /* not JSON */ } }
    return fallback;
}
