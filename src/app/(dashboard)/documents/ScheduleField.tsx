"use client";

import React from "react";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

// กำหนดการ: one block per day, rows of start–end time + activity + speaker + note.
// Times are typed (24-hour, any minute). A new row starts where the previous one ended, but any
// later start is fine; no row may start before the previous row ends (a later end pushes the rows
// after it forward) and no row ends before it starts.

export type ScheduleRow = { start: string; end: string; activity: string; speaker: string; note: string };
export type ScheduleDay = { date: string; rows: ScheduleRow[] };

export const blankScheduleRow = (at = "00:00"): ScheduleRow => ({ start: at, end: at, activity: "", speaker: "", note: "" });
export const blankSchedule = (): ScheduleDay[] => [{ date: "", rows: [blankScheduleRow()] }];

const isTime = (t: unknown): t is string => typeof t === "string" && /^\d{2}:\d{2}$/.test(t);

/** Accepts the stored value (or the earlier flat row list) and returns days. */
export function toScheduleDays(v: unknown): ScheduleDay[] {
    if (!Array.isArray(v) || !v.length) return blankSchedule();
    if (v.every(d => d && typeof d === "object" && Array.isArray((d as ScheduleDay).rows))) {
        return (v as ScheduleDay[]).map(d => ({
            date: typeof d.date === "string" ? d.date : "",
            rows: d.rows.length ? d.rows.map(r => ({
                start: isTime(r?.start) ? r.start : "00:00", end: isTime(r?.end) ? r.end : "00:00",
                activity: String(r?.activity ?? ""), speaker: String(r?.speaker ?? ""), note: String(r?.note ?? ""),
            })) : [blankScheduleRow()],
        }));
    }
    // earlier shape: [{ time, activity, speaker, note }]
    return [{
        date: "", rows: (v as Record<string, unknown>[]).map(r => {
            const m = /(\d{1,2})[.:](\d{2})\D+(\d{1,2})[.:](\d{2})/.exec(String(r?.time ?? ""));
            const t = (h: string, mm: string) => `${h.padStart(2, "0")}:${mm}`;
            return { start: m ? t(m[1], m[2]) : "00:00", end: m ? t(m[3], m[4]) : "00:00", activity: String(r?.activity ?? ""), speaker: String(r?.speaker ?? ""), note: String(r?.note ?? "") };
        }),
    }];
}

/** No row starts before the previous one ends; no row ends before it starts. */
function runOn(rows: ScheduleRow[]): ScheduleRow[] {
    const out: ScheduleRow[] = [];
    for (const r of rows) {
        const prevEnd = out.length ? out[out.length - 1].end : null;
        const start = prevEnd && r.start < prevEnd ? prevEnd : r.start;
        out.push({ ...r, start, end: r.end < start ? start : r.end });
    }
    return out;
}

const nextDate = (iso: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
    const d = new Date(`${iso}T00:00:00`);
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** "9", "930", "0930", "9.30", "09:30" → "09:30"; null when it is not a time. */
export function parseTime(raw: string): string | null {
    const t = raw.trim().replace(/[.,;\s]/g, ":");
    let h: number, m: number;
    const colon = /^(\d{1,2}):(\d{1,2})$/.exec(t);
    if (colon) { h = Number(colon[1]); m = Number(colon[2]); }
    else if (/^\d{1,2}$/.test(t)) { h = Number(t); m = 0; }
    else if (/^\d{3,4}$/.test(t)) { const d = t.padStart(4, "0"); h = Number(d.slice(0, 2)); m = Number(d.slice(2)); }
    else return null;
    if (h > 23 || m > 59) return null;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Typed 24-hour time (any minute). Checked when leaving the box; earlier than `min` is moved up to it. */
function TimeInput({ value, min, onChange, disabled, label }: { value: string; min?: string; onChange: (t: string) => void; disabled?: boolean; label: string }) {
    const [draft, setDraft] = React.useState<string | null>(null);
    const [warn, setWarn] = React.useState("");
    const commit = () => {
        if (draft === null) return;
        const t = parseTime(draft);
        setDraft(null);
        if (!t) { setWarn("พิมพ์เวลาแบบ 09:30"); return; }
        if (min && t < min) { setWarn(`ต้องไม่ก่อน ${min}`); onChange(min); return; }
        setWarn("");
        onChange(t);
    };
    return (
        <span className="relative inline-flex flex-col">
            <input
                type="text" inputMode="numeric" autoComplete="off" aria-label={label} maxLength={5} placeholder="00:00"
                value={draft ?? value} disabled={disabled}
                onFocus={e => { setDraft(value); setWarn(""); e.currentTarget.select(); }}
                onChange={e => {
                    // keep digits and one separator; "0930" becomes "09:30" as you type
                    let v = e.target.value.replace(/[^\d:.]/g, "").replace(".", ":");
                    if (/^\d{4}$/.test(v)) v = `${v.slice(0, 2)}:${v.slice(2)}`;
                    setDraft(v.slice(0, 5));
                }}
                onBlur={commit}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                className={cn("w-[4.6rem] rounded-lg border bg-white px-2 py-2 text-center text-sm font-semibold tabular-nums text-slate-800 outline-none focus:border-blue-400 disabled:opacity-50",
                    warn ? "border-amber-400" : "border-slate-200")}
            />
            {warn && <span className="absolute left-0 top-full mt-0.5 whitespace-nowrap text-[10px] font-bold text-amber-600">{warn}</span>}
        </span>
    );
}

export default function ScheduleField({ value, onChange, disabled, label = "กำหนดการ", subLabel }: {
    value: unknown; onChange: (days: ScheduleDay[]) => void; disabled?: boolean; label?: string; subLabel?: string;
}) {
    const days = toScheduleDays(value);
    const save = (next: ScheduleDay[]) => onChange(next.map(d => ({ ...d, rows: runOn(d.rows) })));
    const setDay = (di: number, day: ScheduleDay) => save(days.map((d, i) => (i === di ? day : d)));
    const setRow = (di: number, ri: number, patch: Partial<ScheduleRow>) =>
        setDay(di, { ...days[di], rows: days[di].rows.map((r, i) => (i === ri ? { ...r, ...patch } : r)) });

    return (
        <div className="space-y-4 pt-2">
            <div className="flex items-end justify-between gap-3 border-b border-slate-100 pb-2">
                <div>
                    <label className="block text-sm font-semibold text-slate-700">{label} (ถ้ามี)</label>
                    {subLabel && <p className="text-[10px] text-slate-400">{subLabel}</p>}
                </div>
                {!disabled && (
                    <button type="button" onClick={() => {
                        const last = days[days.length - 1];
                        save([...days, { date: nextDate(last?.date ?? ""), rows: [blankScheduleRow()] }]);
                    }} className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold text-blue-600 hover:text-blue-700">
                        <CalendarDays className="h-3.5 w-3.5" /> เพิ่มวัน
                    </button>
                )}
            </div>

            {days.map((day, di) => (
                <div key={di} className="rounded-2xl border border-slate-200 bg-slate-50/60">
                    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-4">
                        <span className="rounded-lg bg-blue-600 px-2 py-0.5 text-xs font-black text-white">วันที่ {di + 1}</span>
                        <input type="date" value={day.date} disabled={disabled} aria-label={`วันที่ของวันที่ ${di + 1}`}
                            onChange={e => setDay(di, { ...day, date: e.target.value })}
                            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-blue-400 sm:flex-none" />
                        <span className="hidden sm:inline text-[11px] text-slate-400">(ไม่ระบุวันที่ก็ได้)</span>
                        <span className="hidden sm:block flex-1" />
                        {!disabled && days.length > 1 && (
                            <button type="button" onClick={() => save(days.filter((_, i) => i !== di))}
                                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-rose-500 hover:bg-rose-50">
                                <Trash2 className="h-3.5 w-3.5" /> ลบวันนี้
                            </button>
                        )}
                    </div>

                    <div className="space-y-2 p-2.5 sm:p-4">
                        {day.rows.map((r, ri) => {
                            const prevEnd = ri > 0 ? day.rows[ri - 1].end : undefined;
                            return (
                                <div key={ri} className="sched-compact rounded-xl border border-slate-100 bg-white p-2.5 md:flex md:items-end md:gap-2">
                                    <div className="mb-2 md:mb-0 md:shrink-0">
                                        <span className="mb-1.5 hidden md:block text-[10px] font-black uppercase text-slate-400">เวลา</span>
                                        <span className="flex items-center gap-1.5 pb-2 md:pb-0">
                                            <TimeInput label="เวลาเริ่ม" value={r.start} min={prevEnd} disabled={disabled} onChange={t => setRow(di, ri, { start: t })} />
                                            <span className="text-slate-400">–</span>
                                            <TimeInput label="เวลาสิ้นสุด" value={r.end} min={r.start} disabled={disabled} onChange={t => setRow(di, ri, { end: t })} />
                                        </span>
                                    </div>
                                    <div className="grid flex-1 grid-cols-2 gap-2 md:grid-cols-[1.6fr_1fr_1fr]">
                                        {([["activity", "กิจกรรม"], ["speaker", "วิทยากร (ถ้ามี)"], ["note", "หมายเหตุ"]] as const).map(([k, l]) => (
                                            <div key={k} className={cn("min-w-0", k === "activity" && "col-span-2 md:col-span-1")}>
                                                <label className="mb-1.5 hidden md:block text-[10px] font-black uppercase text-slate-400">{l}</label>
                                                <input type="text" value={r[k]} disabled={disabled} placeholder={l}
                                                    onChange={e => setRow(di, ri, { [k]: e.target.value })}
                                                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400 disabled:opacity-50" />
                                            </div>
                                        ))}
                                    </div>
                                    {!disabled && day.rows.length > 1 && (
                                        <button type="button" aria-label="ลบแถว" onClick={() => setDay(di, { ...day, rows: day.rows.filter((_, i) => i !== ri) })}
                                            className="mt-1 rounded-lg p-2 text-rose-500 hover:bg-rose-50 md:mt-0 md:shrink-0">
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                        {!disabled && (
                            <button type="button" onClick={() => {
                                const end = day.rows[day.rows.length - 1]?.end ?? "00:00";
                                setDay(di, { ...day, rows: [...day.rows, blankScheduleRow(end)] });
                            }} className={cn("flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-blue-200 py-2 text-xs font-bold text-blue-600 hover:bg-blue-50")}>
                                <Plus className="h-3.5 w-3.5" /> เพิ่มแถว (เริ่ม {day.rows[day.rows.length - 1]?.end ?? "00:00"})
                            </button>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
}
