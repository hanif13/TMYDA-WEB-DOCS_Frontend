"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import {
    CalendarDays, ChevronLeft, ChevronRight, Plus, X, MapPin,
    Building2, Clock, Loader, Trash2, Edit3, Filter, Lock, Users, Bell, UserRound, LogOut, Eye,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
    fetchEvents, createEvent, updateEvent, deleteEvent, fetchDepartments,
    createPersonalEvent, updatePersonalEvent, deletePersonalEvent, setEventReminders,
    CalendarEvent, CalendarPerson,
} from "@/lib/api";
import { toast } from "react-hot-toast";
import { useYear } from "@/context/YearContext";
import { useSession } from "next-auth/react";
import { ReminderEditor, SharePicker, errorText } from "./_parts";

type ViewMode = "month" | "week" | "day";
type Kind = "private" | "unit";
/** which events are shown — remembered per browser */
type Filters = { unit: boolean; mine: boolean; shared: boolean; dept: string; person: string };
const DEFAULT_FILTERS: Filters = { unit: true, mine: true, shared: true, dept: "all", person: "all" };
const FILTER_KEY = "calendarFilters";

const COLOR_PALETTE = [
    { bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200", dot: "bg-blue-500" },
    { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" },
    { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", dot: "bg-amber-500" },
    { bg: "bg-pink-50", text: "text-pink-700", border: "border-pink-200", dot: "bg-pink-500" },
    { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200", dot: "bg-orange-500" },
    { bg: "bg-rose-50", text: "text-rose-700", border: "border-rose-200", dot: "bg-rose-500" },
    { bg: "bg-sky-50", text: "text-sky-700", border: "border-sky-200", dot: "bg-sky-500" },
    { bg: "bg-lime-50", text: "text-lime-700", border: "border-lime-200", dot: "bg-lime-600" },
];
/** private events have their own colours, so they never look like a unit's */
const MINE_COLOR = { bg: "bg-violet-50", text: "text-violet-700", border: "border-violet-200", dot: "bg-violet-500" };
const SHARED_COLOR = { bg: "bg-teal-50", text: "text-teal-700", border: "border-teal-200", dot: "bg-teal-500" };

const THAI_DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const THAI_DAYS_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const THAI_MONTHS = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

function getDeptColor(deptId: string | null | undefined, allDepts: any[]) {
    const idx = allDepts.findIndex(d => d.id === deptId);
    if (idx < 0) return COLOR_PALETTE[0];
    return COLOR_PALETTE[idx % COLOR_PALETTE.length];
}

function eventColor(evt: CalendarEvent, departments: any[]) {
    if (evt.visibility === "private") return evt.isMine ? MINE_COLOR : SHARED_COLOR;
    return getDeptColor(evt.departmentId, departments);
}

/** small icon in front of a private event's title */
function EventMark({ evt }: { evt: CalendarEvent }) {
    if (evt.visibility !== "private") return null;
    return evt.isMine
        ? (evt.sharedWith.length ? <Users className="inline w-3 h-3 mr-1 -mt-0.5" aria-label="ส่วนตัว แชร์แล้ว" /> : <Lock className="inline w-3 h-3 mr-1 -mt-0.5" aria-label="ส่วนตัว" />)
        : <Users className="inline w-3 h-3 mr-1 -mt-0.5" aria-label="แชร์ให้ฉัน" />;
}

function formatTime(dateStr: string) {
    const d = new Date(dateStr);
    return d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatDate(dateStr: string) {
    const d = new Date(dateStr);
    return `${d.getDate()} ${THAI_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
}

function isSameDay(d1: Date, d2: Date) {
    return d1.getFullYear() === d2.getFullYear() &&
        d1.getMonth() === d2.getMonth() &&
        d1.getDate() === d2.getDate();
}

function getMonthDays(year: number, month: number) {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const days: Date[] = [];
    const startPad = firstDay.getDay();
    for (let i = startPad - 1; i >= 0; i--) days.push(new Date(year, month, -i));
    for (let d = 1; d <= lastDay.getDate(); d++) days.push(new Date(year, month, d));
    while (days.length % 7 !== 0) days.push(new Date(year, month + 1, days.length - startPad - lastDay.getDate() + 1));
    return days;
}

function getWeekDays(date: Date) {
    const start = new Date(date);
    start.setDate(date.getDate() - date.getDay());
    return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/** the date + time typed in this browser (Thai time) → an exact moment for the API */
const toIso = (date: string, time: string) => new Date(`${date}T${time || "00:00"}:00`).toISOString();

type FormState = {
    kind: Kind; title: string; departmentId: string; date: string; time: string; endDate: string; endTime: string;
    location: string; description: string; reminders: number[]; shareWith: CalendarPerson[];
};

function loadFilters(): Filters {
    try { return { ...DEFAULT_FILTERS, ...JSON.parse(window.localStorage.getItem(FILTER_KEY) || "{}") }; } catch { return DEFAULT_FILTERS; }
}

export default function CalendarPage() {
    const { data: session } = useSession();
    const meId = (session?.user as any)?.id as string | undefined;
    const userRole = (session?.user as any)?.role || "USER";
    /** may add/edit events on the unit calendar */
    const canEditUnit = userRole === "SUPER_ADMIN" || ((session?.user as any)?.permissions || []).includes("calendar.edit");

    const { selectedYear } = useYear();
    const [viewMode, setViewMode] = useState<ViewMode>("month");
    const [currentDate, setCurrentDate] = useState(new Date());
    const [events, setEvents] = useState<CalendarEvent[]>([]);
    const [departments, setDepartments] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    // the page shows a spinner until data loads, so reading the browser here cannot mismatch the server render
    const [filters, setFilters] = useState<Filters>(() => (typeof window === "undefined" ? DEFAULT_FILTERS : loadFilters()));
    const [showFilters, setShowFilters] = useState(false);

    const [showModal, setShowModal] = useState(false);
    const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
    const [viewingEvent, setViewingEvent] = useState<CalendarEvent | null>(null);
    const [form, setForm] = useState<FormState | null>(null);
    const [saving, setSaving] = useState(false);
    /** my reminders being edited in the event details (draft belongs to one event) */
    const [reminderDraft, setReminderDraft] = useState<{ id: string; list: number[] } | null>(null);
    const myReminders = viewingEvent && reminderDraft?.id === viewingEvent.id ? reminderDraft.list : viewingEvent?.myReminders ?? [];
    const setMyReminders = (list: number[]) => { if (viewingEvent) setReminderDraft({ id: viewingEvent.id, list }); };
    const [savingReminders, setSavingReminders] = useState(false);

    const updateFilters = (patch: Partial<Filters>) => setFilters(f => {
        const next = { ...f, ...patch };
        try { window.localStorage.setItem(FILTER_KEY, JSON.stringify(next)); } catch { /* private mode */ }
        return next;
    });

    const loadData = useCallback(async () => {
        if (!selectedYear) return;
        try {
            const [evts, depts] = await Promise.all([fetchEvents({ year: selectedYear }), fetchDepartments("all")]);
            setEvents(evts);
            setDepartments(depts.filter((d: any) => d.name !== "ทุกหน่วยงาน"));
            return evts;
        } catch (err) {
            console.error("Failed to load calendar data:", err);
        } finally {
            setLoading(false);
        }
    }, [selectedYear]);

    useEffect(() => {
        loadData().then(evts => {
            // opened from a notification: /calendar?event=<id>
            const id = new URLSearchParams(window.location.search).get("event");
            const found = id && evts?.find(e => e.id === id);
            if (found) { setViewingEvent(found); setCurrentDate(new Date(found.date)); }
            if (id) window.history.replaceState(null, "", "/calendar");
        });
    }, [loadData]);

    // Esc closes the open window (form first, then details, then the filter sheet)
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (showModal) setShowModal(false);
            else if (viewingEvent) setViewingEvent(null);
            else if (showFilters) setShowFilters(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [showModal, viewingEvent, showFilters]);

    /** people who appear on the events I can see (for "ของใคร") */
    const people = useMemo(() => {
        const map = new Map<string, string>();
        for (const e of events) {
            if (e.createdBy && e.createdBy.id !== meId) map.set(e.createdBy.id, e.createdBy.name);
            for (const p of e.sharedWith) if (p.id !== meId) map.set(p.id, p.name);
        }
        return [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "th"));
    }, [events, meId]);

    const filteredEvents = useMemo(() => events.filter(e => {
        if (e.visibility === "unit") {
            if (!filters.unit) return false;
            if (filters.dept !== "all" && e.departmentId !== filters.dept) return false;
        } else if (e.isMine ? !filters.mine : !filters.shared) return false;
        if (filters.person === "me") return e.isMine || e.sharedWithMe;
        if (filters.person !== "all") return e.createdBy?.id === filters.person || e.sharedWith.some(p => p.id === filters.person);
        return true;
    }), [events, filters]);

    const hiddenCount = events.length - filteredEvents.length;
    const filtersChanged = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

    const navigate = (direction: number) => {
        const d = new Date(currentDate);
        if (viewMode === "month") d.setMonth(d.getMonth() + direction);
        else if (viewMode === "week") d.setDate(d.getDate() + direction * 7);
        else d.setDate(d.getDate() + direction);
        setCurrentDate(d);
    };
    const goToToday = () => setCurrentDate(new Date());

    const navTitle = useMemo(() => {
        if (viewMode === "month") return `${THAI_MONTHS[currentDate.getMonth()]} ${currentDate.getFullYear() + 543}`;
        if (viewMode === "week") {
            const week = getWeekDays(currentDate);
            const s = week[0], e = week[6];
            if (s.getMonth() === e.getMonth()) return `${s.getDate()} - ${e.getDate()} ${THAI_MONTHS[s.getMonth()]} ${s.getFullYear() + 543}`;
            return `${s.getDate()} ${THAI_MONTHS[s.getMonth()].slice(0, 3)} - ${e.getDate()} ${THAI_MONTHS[e.getMonth()].slice(0, 3)} ${e.getFullYear() + 543}`;
        }
        return `${currentDate.getDate()} ${THAI_MONTHS[currentDate.getMonth()]} ${currentDate.getFullYear() + 543}`;
    }, [currentDate, viewMode]);

    const eventsForDay = useCallback((day: Date) => filteredEvents.filter(e => isSameDay(new Date(e.date), day)), [filteredEvents]);

    // ─── Create / edit ───
    const lastKind = (): Kind => {
        if (!canEditUnit) return "private";
        try { return window.localStorage.getItem("calendarKind") === "unit" ? "unit" : "private"; } catch { return "private"; }
    };

    const openCreateModal = (date?: Date) => {
        const d = date || new Date();
        const hasHour = !!date && (date.getHours() !== 0 || date.getMinutes() !== 0);
        const start = hasHour ? hm(d) : "09:00";
        const endD = new Date(d); endD.setHours(Number(start.slice(0, 2)) + 1, Number(start.slice(3)));
        setForm({
            kind: lastKind(), title: "", departmentId: departments[0]?.id ?? "",
            date: ymd(d), time: start, endDate: ymd(endD), endTime: hm(endD),
            location: "", description: "", reminders: [30], shareWith: [],
        });
        setEditingEvent(null);
        setShowModal(true);
    };

    const openEditModal = (event: CalendarEvent) => {
        const d = new Date(event.date);
        const ed = event.endDate ? new Date(event.endDate) : null;
        setForm({
            kind: event.visibility, title: event.title, departmentId: event.departmentId ?? "",
            date: ymd(d), time: hm(d), endDate: ed ? ymd(ed) : "", endTime: ed ? hm(ed) : "",
            location: event.location || "", description: event.description || "",
            reminders: event.myReminders, shareWith: event.sharedWith,
        });
        setEditingEvent(event);
        setViewingEvent(null);
        setShowModal(true);
    };

    const handleSave = async () => {
        if (!form) return;
        if (!form.title.trim() || !form.date) { toast.error("กรุณากรอกชื่อและวันที่"); return; }
        if (form.kind === "unit" && !form.departmentId) { toast.error("กรุณาเลือกหน่วยงานที่จัด"); return; }
        const date = toIso(form.date, form.time);
        const endDate = form.endDate ? toIso(form.endDate, form.endTime || form.time) : null;
        if (endDate && endDate < date) { toast.error("เวลาสิ้นสุดต้องไม่ก่อนเวลาเริ่ม"); return; }
        const base = { title: form.title.trim(), date, endDate, location: form.location || null, description: form.description || null, reminders: form.reminders };

        setSaving(true);
        try {
            if (form.kind === "private") {
                const shareWith = form.shareWith.map(p => p.id);
                if (editingEvent) await updatePersonalEvent(editingEvent.id, { ...base, shareWith });
                else await createPersonalEvent({ ...base, shareWith });
                toast.success(shareWith.length ? `บันทึกแล้ว — แชร์ให้ ${shareWith.length} คน` : "บันทึกนัดหมายส่วนตัวแล้ว");
            } else {
                if (editingEvent) {
                    await updateEvent(editingEvent.id, { ...base, departmentId: form.departmentId });
                    // my reminders are saved separately for unit events
                    await setEventReminders(editingEvent.id, form.reminders);
                } else {
                    await createEvent({ ...base, departmentId: form.departmentId, thaiYear: selectedYear || undefined });
                }
                toast.success(editingEvent ? "แก้ไขกิจกรรมเรียบร้อย" : "เพิ่มกิจกรรมในปฏิทินหน่วยงานแล้ว");
            }
            if (!editingEvent) { try { window.localStorage.setItem("calendarKind", form.kind); } catch { /* ignore */ } }
            setShowModal(false);
            loadData();
        } catch (err) {
            toast.error(errorText(err, "บันทึกไม่สำเร็จ"));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (event: CalendarEvent) => {
        const isPrivate = event.visibility === "private";
        const question = !isPrivate ? `ลบกิจกรรม "${event.title}" ออกจากปฏิทินหน่วยงาน?`
            : event.isMine ? (event.sharedWith.length ? `ลบนัดหมาย "${event.title}"? คนที่แชร์ให้ ${event.sharedWith.length} คนจะไม่เห็นนัดนี้อีก และจะได้รับแจ้งว่ายกเลิก` : `ลบนัดหมาย "${event.title}"?`)
            : `เอา "${event.title}" ออกจากปฏิทินของคุณ? (เจ้าของนัดและคนอื่นยังเห็นอยู่)`;
        if (!confirm(question)) return;
        try {
            if (isPrivate) await deletePersonalEvent(event.id);
            else await deleteEvent(event.id);
            toast.success(isPrivate && !event.isMine ? "เอาออกจากปฏิทินของคุณแล้ว" : "ลบเรียบร้อย");
            setViewingEvent(null);
            loadData();
        } catch (err) {
            toast.error(errorText(err, "ลบไม่สำเร็จ"));
        }
    };

    const saveMyReminders = async () => {
        if (!viewingEvent) return;
        setSavingReminders(true);
        try {
            const updated = await setEventReminders(viewingEvent.id, myReminders);
            setEvents(list => list.map(e => (e.id === updated.id ? updated : e)));
            setViewingEvent(updated);
            setReminderDraft(null);
            toast.success(myReminders.length ? "บันทึกการแจ้งเตือนแล้ว" : "ปิดการแจ้งเตือนของนัดนี้แล้ว");
        } catch (err) {
            toast.error(errorText(err, "บันทึกการแจ้งเตือนไม่สำเร็จ"));
        } finally {
            setSavingReminders(false);
        }
    };
    const remindersChanged = !!viewingEvent && [...myReminders].sort((a, b) => a - b).join() !== [...viewingEvent.myReminders].sort((a, b) => a - b).join();

    const today = new Date();

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="flex flex-col items-center gap-4">
                    <Loader className="w-10 h-10 text-blue-600 animate-spin" />
                    <p className="text-sm font-bold text-slate-500 animate-pulse">กำลังโหลดปฏิทิน...</p>
                </div>
            </div>
        );
    }

    const layerChip = (key: "unit" | "mine" | "shared", label: string, color: string, Icon: any) => (
        <button type="button" onClick={() => updateFilters({ [key]: !filters[key] } as Partial<Filters>)} aria-pressed={filters[key]}
            className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all",
                filters[key] ? color : "bg-white text-slate-400 border-slate-200 line-through")}>
            <Icon className="w-3.5 h-3.5" />{label}
        </button>
    );

    const filterPanel = (
        <div className="space-y-3">
            <div>
                <p className="text-xs font-bold text-slate-500 mb-1.5">แสดงปฏิทิน</p>
                <div className="flex flex-wrap gap-2">
                    {layerChip("unit", "ปฏิทินหน่วยงาน", "bg-blue-50 text-blue-700 border-blue-200", Building2)}
                    {layerChip("mine", "ส่วนตัวของฉัน", "bg-violet-50 text-violet-700 border-violet-200", Lock)}
                    {layerChip("shared", "ที่คนอื่นแชร์ให้ฉัน", "bg-teal-50 text-teal-700 border-teal-200", Users)}
                </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                    <span className="text-xs font-bold text-slate-500">หน่วยงาน (เฉพาะปฏิทินหน่วยงาน)</span>
                    <select value={filters.dept} onChange={e => updateFilters({ dept: e.target.value })} disabled={!filters.unit}
                        className="mt-1 w-full text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400">
                        <option value="all">ทุกหน่วยงาน</option>
                        {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                </label>
                <label className="block">
                    <span className="text-xs font-bold text-slate-500">ของใคร</span>
                    <select value={filters.person} onChange={e => updateFilters({ person: e.target.value })}
                        className="mt-1 w-full text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400">
                        <option value="all">ทุกคน</option>
                        <option value="me">เฉพาะที่เกี่ยวกับฉัน (ของฉัน + แชร์ให้ฉัน)</option>
                        {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                </label>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{hiddenCount ? `ซ่อนอยู่ ${hiddenCount} รายการ` : "แสดงครบทุกรายการ"}</span>
                {filtersChanged && <button type="button" onClick={() => updateFilters(DEFAULT_FILTERS)} className="font-semibold text-blue-600 hover:underline">แสดงทั้งหมด</button>}
            </div>
        </div>
    );

    return (
        <div className="space-y-6">
            {/* Phone view (matches the approved redesign) */}
            <div className="m2 md:hidden">
                <div className="sec"><button type="button" className="ibtn" aria-label="ก่อนหน้า" onClick={() => navigate(-1)}><ChevronLeft className="i m" /></button><div className="h2" style={{ textAlign: 'center' }}>{navTitle}</div><button type="button" className="ibtn" aria-label="ถัดไป" onClick={() => navigate(1)}><ChevronRight className="i m" /></button></div>
                <div className="seg">
                    {(["month", "week", "day"] as ViewMode[]).map((mode) => (
                        <button type="button" key={mode} onClick={() => setViewMode(mode)} style={{ height: 36, border: 0, borderRadius: 9, fontSize: 13, background: viewMode === mode ? '#fff' : 'transparent', fontWeight: viewMode === mode ? 600 : 400, boxShadow: viewMode === mode ? '0 1px 3px rgba(15,23,42,.12)' : 'none' }}>{mode === "month" ? "เดือน" : mode === "week" ? "สัปดาห์" : "วัน"}</button>
                    ))}
                </div>
                <div className="chips">
                    <button type="button" className={cn('chip', filters.unit && 'on')} onClick={() => updateFilters({ unit: !filters.unit })}>หน่วยงาน</button>
                    <button type="button" className={cn('chip', filters.mine && 'on')} onClick={() => updateFilters({ mine: !filters.mine })}>ส่วนตัว</button>
                    <button type="button" className={cn('chip', filters.shared && 'on')} onClick={() => updateFilters({ shared: !filters.shared })}>แชร์ให้ฉัน</button>
                    <button type="button" className={cn('chip', filtersChanged && 'on')} onClick={() => setShowFilters(true)}><Filter className="i s" />ตัวกรอง</button>
                    <button type="button" className="chip" onClick={goToToday}>วันนี้</button>
                </div>
                {viewMode === 'month' && (() => {
                    const first = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
                    const dim = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0).getDate();
                    const cells: (Date | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: dim }, (_, i) => new Date(currentDate.getFullYear(), currentDate.getMonth(), i + 1))];
                    return (
                        <div className="card" style={{ padding: 8 }}>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', textAlign: 'center' }} className="xs t3">{THAI_DAYS.map(d => <span key={d}>{d}</span>)}</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)' }}>
                                {cells.map((d, i) => d ? (
                                    <button type="button" key={i} onClick={() => setCurrentDate(d)} style={{ height: 42, border: 0, borderRadius: 10, background: isSameDay(d, currentDate) ? '#2563eb' : 'transparent', color: isSameDay(d, currentDate) ? '#fff' : isSameDay(d, today) ? '#2563eb' : '#0f172a', fontWeight: isSameDay(d, today) || isSameDay(d, currentDate) ? 700 : 400, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                                        <span style={{ fontSize: 14 }}>{d.getDate()}</span>
                                        <i style={{ display: 'block', width: 5, height: 5, borderRadius: '50%', background: eventsForDay(d).length ? (isSameDay(d, currentDate) ? '#fff' : '#d97706') : 'transparent' }} />
                                    </button>
                                ) : <span key={i} />)}
                            </div>
                        </div>
                    );
                })()}
                {(viewMode === 'week' ? getWeekDays(currentDate) : [currentDate]).map((day: Date) => {
                    const evs = eventsForDay(day);
                    return (
                        <div key={day.toISOString()} className="stack" style={{ gap: 8 }}>
                            <div className="sec"><div className="h3">{THAI_DAYS_FULL[day.getDay()]}ที่ {day.getDate()} {THAI_MONTHS[day.getMonth()]}</div><button type="button" className="btn ghost sm" onClick={() => openCreateModal(day)}><Plus className="i s" />เพิ่ม</button></div>
                            {evs.length === 0 ? <div className="card sm t3" style={{ textAlign: 'center' }}>ไม่มีกิจกรรม</div> : (
                                <div className="list">
                                    {evs.map(e => (
                                        <button type="button" key={e.id} className="item" style={{ width: '100%', textAlign: 'left', background: '#fff', border: 0, cursor: 'pointer' }} onClick={() => setViewingEvent(e)}>
                                            <span className="ic">{e.visibility === 'private' ? (e.isMine && !e.sharedWith.length ? <Lock className="i m" /> : <Users className="i m" />) : <CalendarDays className="i m" />}</span>
                                            <span className="grow" style={{ display: 'block' }}><span className="h3 sm" style={{ display: 'block' }}>{e.title}</span><span className="xs t3" style={{ display: 'block' }}>{formatTime(e.date)}{e.endDate ? ` – ${formatTime(e.endDate)}` : ''}{e.location ? ` · ${e.location}` : ''}{e.myReminders.length ? ' · 🔔' : ''}</span></span>
                                            <span className="badge">{e.visibility === 'private' ? (e.isMine ? 'ส่วนตัว' : `แชร์โดย ${e.createdBy?.name ?? ''}`) : (e.department?.name ?? 'หน่วยงาน')}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
                <button type="button" aria-label="เพิ่มนัดหมาย" className="mfab" onClick={() => openCreateModal()}><Plus className="i" /></button>
            </div>

            <div className="hidden md:block space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold text-slate-800 flex items-center gap-3">
                        <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
                            <CalendarDays className="w-5 h-5 text-white" />
                        </div>
                        ปฏิทินกิจกรรม
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">ปฏิทินหน่วยงาน และนัดหมายส่วนตัวที่เห็นเฉพาะคุณ (แชร์ให้คนอื่นได้)</p>
                </div>
                <button
                    onClick={() => openCreateModal()}
                    className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-blue-500/25 hover:shadow-blue-500/40 hover:scale-[1.02] transition-all duration-200"
                >
                    <Plus className="w-4 h-4" />
                    เพิ่มนัดหมาย / กิจกรรม
                </button>
            </div>

            {/* Controls Bar */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 space-y-4">
                <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-1">
                        {(["month", "week", "day"] as ViewMode[]).map((mode) => (
                            <button key={mode} onClick={() => setViewMode(mode)}
                                className={cn("px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200",
                                    viewMode === mode ? "bg-white text-blue-600 shadow-sm" : "text-slate-500 hover:text-slate-700")}>
                                {mode === "month" ? "เดือน" : mode === "week" ? "สัปดาห์" : "วัน"}
                            </button>
                        ))}
                    </div>

                    <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
                        <button onClick={() => navigate(-1)} aria-label="ก่อนหน้า" className="p-2 rounded-lg hover:bg-slate-100 transition-colors"><ChevronLeft className="w-5 h-5 text-slate-600" /></button>
                        <button onClick={goToToday} className="px-4 py-1.5 rounded-lg text-sm font-semibold text-blue-600 hover:bg-blue-50 border border-blue-200 transition-colors">วันนี้</button>
                        <h2 className="text-base sm:text-lg font-bold text-slate-800 min-w-0 flex-1 sm:flex-none sm:min-w-[200px] text-center">{navTitle}</h2>
                        <button onClick={() => navigate(1)} aria-label="ถัดไป" className="p-2 rounded-lg hover:bg-slate-100 transition-colors"><ChevronRight className="w-5 h-5 text-slate-600" /></button>
                    </div>

                    <button type="button" onClick={() => setShowFilters(v => !v)} aria-expanded={showFilters}
                        className={cn("flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold border transition-colors",
                            filtersChanged ? "bg-blue-50 text-blue-700 border-blue-200" : "text-slate-600 border-slate-200 hover:bg-slate-50")}>
                        <Filter className="w-4 h-4" />ตัวกรอง{hiddenCount ? ` (ซ่อน ${hiddenCount})` : ""}
                    </button>
                </div>
                {/* quick layer toggles are always visible; the rest opens with "ตัวกรอง" */}
                <div className="flex flex-wrap items-center gap-2">
                    {layerChip("unit", "ปฏิทินหน่วยงาน", "bg-blue-50 text-blue-700 border-blue-200", Building2)}
                    {layerChip("mine", "ส่วนตัวของฉัน", "bg-violet-50 text-violet-700 border-violet-200", Lock)}
                    {layerChip("shared", "ที่คนอื่นแชร์ให้ฉัน", "bg-teal-50 text-teal-700 border-teal-200", Users)}
                </div>
                {showFilters && <div className="border-t border-slate-100 pt-4">{filterPanel}</div>}
            </div>

            {/* Calendar Grid */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
                {viewMode === "month" && (
                    <MonthView currentDate={currentDate} events={filteredEvents} departments={departments} today={today} canEdit
                        onClickDay={(d) => openCreateModal(d)} onClickEvent={(e) => setViewingEvent(e)} />
                )}
                {viewMode === "week" && (
                    <WeekView currentDate={currentDate} events={filteredEvents} departments={departments} today={today} canEdit
                        onClickHour={(d) => openCreateModal(d)} onClickEvent={(e) => setViewingEvent(e)} />
                )}
                {viewMode === "day" && (
                    <DayView currentDate={currentDate} events={filteredEvents} departments={departments} today={today} canEdit
                        onClickHour={(d) => openCreateModal(d)} onClickEvent={(e) => setViewingEvent(e)} />
                )}
            </div>

            {/* Legend */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">สีในปฏิทิน (กดหน่วยงานเพื่อดูเฉพาะหน่วยงานนั้น)</p>
                <div className="flex flex-wrap gap-3">
                    <span className={cn("flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border", MINE_COLOR.bg, MINE_COLOR.text, MINE_COLOR.border)}><Lock className="w-3 h-3" />ส่วนตัวของฉัน</span>
                    <span className={cn("flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border", SHARED_COLOR.bg, SHARED_COLOR.text, SHARED_COLOR.border)}><Users className="w-3 h-3" />แชร์ร่วมกัน</span>
                    {departments.map((d, idx) => {
                        const color = COLOR_PALETTE[idx % COLOR_PALETTE.length];
                        return (
                            <button key={d.id} onClick={() => updateFilters({ dept: filters.dept === d.id ? "all" : d.id, unit: true })}
                                className={cn("flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border",
                                    filters.dept === d.id ? `${color.bg} ${color.text} ${color.border}` : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100")}>
                                <span className={cn("w-2.5 h-2.5 rounded-full", color.dot)} />{d.name}
                            </button>
                        );
                    })}
                </div>
            </div>
            </div>

            {/* Filters sheet (phone) */}
            {showFilters && (
                <div className="md:hidden fixed inset-0 z-50 flex items-end bg-black/40" onClick={() => setShowFilters(false)}>
                    <div className="w-full rounded-t-2xl bg-white p-5 pb-8" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between mb-4"><h3 className="text-lg font-bold text-slate-800">ตัวกรองปฏิทิน</h3><button onClick={() => setShowFilters(false)} aria-label="ปิด" className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-400" /></button></div>
                        {filterPanel}
                    </div>
                </div>
            )}

            {/* View Event Modal */}
            {viewingEvent && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setViewingEvent(null)}>
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto animate-in zoom-in-95 fade-in duration-200" onClick={e => e.stopPropagation()}>
                        <div className={cn("h-2", eventColor(viewingEvent, departments).dot)} />
                        <div className="p-6">
                            <div className="flex items-start justify-between gap-3 mb-2">
                                <h3 className="text-xl font-bold text-slate-800">{viewingEvent.title}</h3>
                                <button onClick={() => setViewingEvent(null)} aria-label="ปิด" className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-400" /></button>
                            </div>
                            <div className="mb-4">
                                {viewingEvent.visibility === "private" ? (
                                    viewingEvent.isMine
                                        ? <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-0.5 text-xs font-semibold text-violet-700"><Lock className="w-3 h-3" />ส่วนตัว — {viewingEvent.sharedWith.length ? `เห็นเฉพาะคุณและคนที่แชร์ให้ ${viewingEvent.sharedWith.length} คน` : "เห็นเฉพาะคุณ"}</span>
                                        : <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 text-xs font-semibold text-teal-700"><Users className="w-3 h-3" />{viewingEvent.createdBy?.name ?? "มีผู้"} แชร์ให้คุณ</span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 px-2.5 py-0.5 text-xs font-semibold text-blue-700"><Eye className="w-3 h-3" />ปฏิทินหน่วยงาน — ทุกคนในปีนี้เห็น</span>
                                )}
                            </div>

                            <div className="space-y-3">
                                <div className="flex items-center gap-3 text-sm text-slate-600">
                                    <CalendarDays className="w-4 h-4 text-slate-400 flex-shrink-0" />
                                    <span>{formatDate(viewingEvent.date)}</span>
                                    <span className="text-slate-400">|</span>
                                    <span>{formatTime(viewingEvent.date)}</span>
                                    {viewingEvent.endDate && (<><span className="text-slate-400">→</span><span>{!isSameDay(new Date(viewingEvent.endDate), new Date(viewingEvent.date)) && `${formatDate(viewingEvent.endDate)} `}{formatTime(viewingEvent.endDate)}</span></>)}
                                </div>
                                {viewingEvent.visibility === "unit" && (
                                    <div className="flex items-center gap-3 text-sm text-slate-600"><Building2 className="w-4 h-4 text-slate-400 flex-shrink-0" /><span>{viewingEvent.department?.name || "ไม่ระบุ"}</span></div>
                                )}
                                {viewingEvent.location && (
                                    <div className="flex items-center gap-3 text-sm text-slate-600"><MapPin className="w-4 h-4 text-slate-400 flex-shrink-0" /><span>{viewingEvent.location}</span></div>
                                )}
                                {viewingEvent.createdBy && (
                                    <div className="flex items-center gap-3 text-sm text-slate-600"><UserRound className="w-4 h-4 text-slate-400 flex-shrink-0" /><span>{viewingEvent.visibility === "private" ? "เจ้าของนัด" : "เพิ่มโดย"}: {viewingEvent.isMine ? "คุณ" : viewingEvent.createdBy.name}</span></div>
                                )}
                                {viewingEvent.visibility === "private" && viewingEvent.sharedWith.length > 0 && (
                                    <div className="flex items-start gap-3 text-sm text-slate-600">
                                        <Users className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
                                        <span>แชร์กับ: {viewingEvent.sharedWith.map(p => (p.id === meId ? "คุณ" : p.name)).join(", ")}</span>
                                    </div>
                                )}
                                {viewingEvent.description && (
                                    <div className="mt-2 p-3 bg-slate-50 rounded-xl text-sm text-slate-600 whitespace-pre-line">{viewingEvent.description}</div>
                                )}
                            </div>

                            {/* My reminders — anyone who sees the event sets their own */}
                            <div className="mt-5 pt-4 border-t border-slate-100">
                                <p className="flex items-center gap-2 text-sm font-bold text-slate-700 mb-2"><Bell className="w-4 h-4 text-amber-500" />แจ้งเตือนฉัน</p>
                                <ReminderEditor value={myReminders} onChange={setMyReminders} compact />
                                {remindersChanged && (
                                    <button onClick={saveMyReminders} disabled={savingReminders}
                                        className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 bg-amber-500 text-white rounded-xl text-sm font-bold hover:bg-amber-600 disabled:opacity-50">
                                        {savingReminders && <Loader className="w-4 h-4 animate-spin" />}บันทึกการแจ้งเตือน
                                    </button>
                                )}
                            </div>

                            {(viewingEvent.canEdit || viewingEvent.sharedWithMe) && (
                                <div className="flex items-center gap-3 mt-5 pt-4 border-t border-slate-100">
                                    {viewingEvent.canEdit && (
                                        <button onClick={() => openEditModal(viewingEvent)}
                                            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-50 text-blue-600 rounded-xl text-sm font-semibold hover:bg-blue-100 transition-colors">
                                            <Edit3 className="w-4 h-4" />แก้ไข{viewingEvent.visibility === "private" ? " / แชร์" : ""}
                                        </button>
                                    )}
                                    <button onClick={() => handleDelete(viewingEvent)}
                                        className={cn("flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-50 text-rose-600 rounded-xl text-sm font-semibold hover:bg-rose-100 transition-colors", !viewingEvent.canEdit && "flex-1")}>
                                        {viewingEvent.sharedWithMe ? <><LogOut className="w-4 h-4" />เอาออกจากปฏิทินของฉัน</> : <><Trash2 className="w-4 h-4" />ลบ</>}
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Create/Edit Modal */}
            {showModal && form && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm" onClick={() => setShowModal(false)}>
                    <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto animate-in zoom-in-95 fade-in duration-200" onClick={e => e.stopPropagation()}>
                        <div className="p-6">
                            <div className="flex items-center justify-between mb-5">
                                <h3 className="text-xl font-bold text-slate-800">{editingEvent ? "แก้ไข" : "เพิ่มนัดหมาย / กิจกรรม"}</h3>
                                <button onClick={() => setShowModal(false)} aria-label="ปิด" className="p-1 rounded-lg hover:bg-slate-100"><X className="w-5 h-5 text-slate-400" /></button>
                            </div>

                            <div className="space-y-4">
                                {/* Where it goes: private or the unit calendar (type cannot change after saving) */}
                                {!editingEvent && (
                                    <div>
                                        <p className="block text-sm font-semibold text-slate-700 mb-1.5">บันทึกลงใน</p>
                                        <div className="grid grid-cols-2 gap-2">
                                            <button type="button" onClick={() => setForm({ ...form, kind: "private" })}
                                                className={cn("rounded-xl border p-3 text-left transition-all", form.kind === "private" ? "border-violet-400 bg-violet-50 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300")}>
                                                <span className="flex items-center gap-1.5 text-sm font-bold text-violet-700"><Lock className="w-4 h-4" />ส่วนตัว</span>
                                                <span className="block text-[11px] text-slate-500 mt-0.5">เห็นเฉพาะคุณ และคนที่คุณแชร์ให้</span>
                                            </button>
                                            <button type="button" disabled={!canEditUnit} onClick={() => setForm({ ...form, kind: "unit", departmentId: form.departmentId || departments[0]?.id || "" })}
                                                title={canEditUnit ? undefined : "ต้องมีสิทธิ์ ปฏิทินกิจกรรม — เพิ่ม/แก้ไขกิจกรรม"}
                                                className={cn("rounded-xl border p-3 text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed", form.kind === "unit" ? "border-blue-400 bg-blue-50 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-300")}>
                                                <span className="flex items-center gap-1.5 text-sm font-bold text-blue-700"><Building2 className="w-4 h-4" />ปฏิทินหน่วยงาน</span>
                                                <span className="block text-[11px] text-slate-500 mt-0.5">{canEditUnit ? "ทุกคนในปีการทำงานนี้เห็น" : "ต้องมีสิทธิ์เพิ่มกิจกรรม"}</span>
                                            </button>
                                        </div>
                                    </div>
                                )}

                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">{form.kind === "private" ? "ชื่อนัดหมาย *" : "ชื่อกิจกรรม *"}</label>
                                    <input type="text" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} maxLength={200}
                                        className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
                                        placeholder={form.kind === "private" ? "เช่น ประชุมกับคุณ ก." : "เช่น ประชุมคณะกรรมการ"} />
                                </div>

                                {form.kind === "unit" && (
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">หน่วยงานที่จัด *</label>
                                        <select value={form.departmentId} onChange={e => setForm({ ...form, departmentId: e.target.value })}
                                            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all bg-white">
                                            <option value="">เลือกหน่วยงาน</option>
                                            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                                        </select>
                                    </div>
                                )}

                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">วันที่เริ่ม *</label>
                                        <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value, endDate: !form.endDate || form.endDate < e.target.value ? e.target.value : form.endDate })}
                                            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">เวลาเริ่ม</label>
                                        <input type="time" value={form.time} onChange={e => setForm({ ...form, time: e.target.value })}
                                            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">วันที่สิ้นสุด</label>
                                        <input type="date" value={form.endDate} min={form.date} onChange={e => setForm({ ...form, endDate: e.target.value })}
                                            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">เวลาสิ้นสุด</label>
                                        <input type="time" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })}
                                            className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all" />
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">สถานที่</label>
                                    <input type="text" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} maxLength={300}
                                        className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all"
                                        placeholder="เช่น ห้องประชุมชั้น 2 / ลิงก์ประชุมออนไลน์" />
                                </div>

                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">รายละเอียด</label>
                                    <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={3} maxLength={5000}
                                        className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-all resize-none"
                                        placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" />
                                </div>

                                {form.kind === "private" && (
                                    <div className="rounded-xl border border-teal-100 bg-teal-50/40 p-3">
                                        <p className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-1"><Users className="w-4 h-4 text-teal-600" />แชร์ให้</p>
                                        <p className="text-[11px] text-slate-500 mb-2">คนที่เลือกจะเห็นนัดนี้ในปฏิทินของเขา (ได้รับแจ้งเตือน และใช้การแจ้งเตือนเดียวกับคุณเป็นค่าเริ่มต้น) — คนอื่นไม่เห็น</p>
                                        <SharePicker value={form.shareWith} onChange={v => setForm({ ...form, shareWith: v })} year={selectedYear || undefined} meId={meId} />
                                    </div>
                                )}

                                <div className="rounded-xl border border-amber-100 bg-amber-50/40 p-3">
                                    <p className="flex items-center gap-2 text-sm font-semibold text-slate-700 mb-2"><Bell className="w-4 h-4 text-amber-500" />แจ้งเตือนฉัน</p>
                                    <ReminderEditor value={form.reminders} onChange={v => setForm({ ...form, reminders: v })} />
                                </div>
                            </div>

                            <div className="flex items-center gap-3 mt-6 pt-4 border-t border-slate-100">
                                <button onClick={() => setShowModal(false)}
                                    className="flex-1 px-4 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors">ยกเลิก</button>
                                <button onClick={handleSave} disabled={saving}
                                    className={cn("flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-white rounded-xl text-sm font-bold shadow-lg disabled:opacity-50 transition-all",
                                        form.kind === "private" ? "bg-gradient-to-r from-violet-600 to-purple-600 shadow-violet-500/25" : "bg-gradient-to-r from-blue-600 to-indigo-600 shadow-blue-500/25")}>
                                    {saving && <Loader className="w-4 h-4 animate-spin" />}
                                    {editingEvent ? "บันทึก" : form.kind === "private" ? "บันทึกนัดหมาย" : "เพิ่มกิจกรรม"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// ================================================================
// MONTH VIEW
// ================================================================
function MonthView({
    currentDate, events, departments, today, canEdit, onClickDay, onClickEvent
}: {
    currentDate: Date; events: CalendarEvent[]; departments: any[]; today: Date;
    canEdit: boolean; onClickDay: (d: Date) => void; onClickEvent: (e: CalendarEvent) => void;
}) {
    const days = getMonthDays(currentDate.getFullYear(), currentDate.getMonth());

    const eventsForDay = (day: Date) =>
        events.filter(e => isSameDay(new Date(e.date), day));

    return (
        <div>
            {/* Header row */}
            <div className="grid grid-cols-7 border-b border-slate-200">
                {THAI_DAYS.map((d, i) => (
                    <div key={d} className={cn(
                        "py-3 text-center text-xs font-bold uppercase tracking-wider",
                        i === 0 ? "text-rose-400" : "text-slate-400"
                    )}>
                        {d}
                    </div>
                ))}
            </div>
            {/* Days grid */}
            <div className="grid grid-cols-7">
                {days.map((day, idx) => {
                    const isCurrentMonth = day.getMonth() === currentDate.getMonth();
                    const isToday = isSameDay(day, today);
                    const dayEvents = eventsForDay(day);
                    return (
                        <div
                            key={idx}
                            onClick={() => canEdit && onClickDay(day)}
                            className={cn(
                                "min-h-[100px] md:min-h-[120px] border-b border-r border-slate-100 p-1.5 transition-colors",
                                !isCurrentMonth && "bg-slate-50/50",
                                canEdit && "cursor-pointer hover:bg-blue-50/50",
                            )}
                        >
                            <div className={cn(
                                "text-sm font-semibold mb-1 w-7 h-7 flex items-center justify-center rounded-full",
                                isToday ? "bg-blue-600 text-white" : isCurrentMonth ? "text-slate-700" : "text-slate-300"
                            )}>
                                {day.getDate()}
                            </div>
                            <div className="space-y-0.5">
                                {dayEvents.slice(0, 3).map(evt => {
                                    const color = eventColor(evt, departments);
                                    return (
                                        <button
                                            key={evt.id}
                                            onClick={(e) => { e.stopPropagation(); onClickEvent(evt); }}
                                            className={cn(
                                                "w-full text-left px-1.5 py-0.5 rounded text-[11px] font-medium truncate border transition-all hover:shadow-sm",
                                                color.bg, color.text, color.border
                                            )}
                                        >
                                            <span className="hidden sm:inline">{formatTime(evt.date)} </span>
                                            <EventMark evt={evt} />{evt.title}
                                        </button>
                                    );
                                })}
                                {dayEvents.length > 3 && (
                                    <p className="text-[10px] text-slate-400 font-semibold px-1">+{dayEvents.length - 3} เพิ่มเติม</p>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

// ================================================================
// WEEK VIEW
// ================================================================
function WeekView({
    currentDate, events, departments, today, canEdit, onClickHour, onClickEvent
}: {
    currentDate: Date; events: CalendarEvent[]; departments: any[]; today: Date;
    canEdit: boolean; onClickHour: (d: Date) => void; onClickEvent: (e: CalendarEvent) => void;
}) {
    const weekDays = getWeekDays(currentDate);

    const eventsForDayHour = (day: Date, hour: number) =>
        events.filter(e => {
            const d = new Date(e.date);
            return isSameDay(d, day) && d.getHours() === hour;
        });

    return (
        <div className="overflow-x-auto">
            <div className="min-w-[700px]">
                {/* Header */}
                <div className="grid grid-cols-[60px_repeat(7,1fr)] border-b border-slate-200">
                    <div className="py-3" />
                    {weekDays.map((d, i) => {
                        const isToday = isSameDay(d, today);
                        return (
                            <div key={i} className="py-3 text-center border-l border-slate-100">
                                <p className={cn("text-xs font-semibold", i === 0 ? "text-rose-400" : "text-slate-400")}>
                                    {THAI_DAYS_FULL[d.getDay()]}
                                </p>
                                <p className={cn(
                                    "text-lg font-bold mt-0.5 w-9 h-9 flex items-center justify-center rounded-full mx-auto",
                                    isToday ? "bg-blue-600 text-white" : "text-slate-700"
                                )}>
                                    {d.getDate()}
                                </p>
                            </div>
                        );
                    })}
                </div>
                {/* Time slots */}
                <div className="max-h-[600px] overflow-y-auto">
                    {HOURS.map(hour => (
                        <div key={hour} className="grid grid-cols-[60px_repeat(7,1fr)] border-b border-slate-50">
                            <div className="py-3 text-right pr-2 text-xs text-slate-400 font-medium">
                                {String(hour).padStart(2, "0")}:00
                            </div>
                            {weekDays.map((day, di) => {
                                const hourEvents = eventsForDayHour(day, hour);
                                return (
                                    <div
                                        key={di}
                                        onClick={() => {
                                            const d = new Date(day);
                                            d.setHours(hour);
                                            onClickHour(d);
                                        }}
                                        className={cn(
                                            "min-h-[48px] border-l border-slate-100 p-0.5 transition-colors",
                                            canEdit && "cursor-pointer hover:bg-blue-50/50"
                                        )}
                                    >
                                        {hourEvents.map(evt => {
                                            const color = eventColor(evt, departments);
                                            return (
                                                <button
                                                    key={evt.id}
                                                    onClick={(e) => { e.stopPropagation(); onClickEvent(evt); }}
                                                    className={cn(
                                                        "w-full text-left px-2 py-1 rounded-lg text-[11px] font-medium border transition-all hover:shadow-sm mb-0.5",
                                                        color.bg, color.text, color.border
                                                    )}
                                                >
                                                    <p className="truncate font-bold"><EventMark evt={evt} />{evt.title}</p>
                                                    <p className="truncate opacity-70">{formatTime(evt.date)}</p>
                                                </button>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

// ================================================================
// DAY VIEW
// ================================================================
function DayView({
    currentDate, events, departments, today, canEdit, onClickHour, onClickEvent
}: {
    currentDate: Date; events: CalendarEvent[]; departments: any[]; today: Date;
    canEdit: boolean; onClickHour: (d: Date) => void; onClickEvent: (e: CalendarEvent) => void;
}) {
    const isToday = isSameDay(currentDate, today);

    const eventsForHour = (hour: number) =>
        events.filter(e => {
            const d = new Date(e.date);
            return isSameDay(d, currentDate) && d.getHours() === hour;
        });

    return (
        <div>
            {/* Day header */}
            <div className="py-4 px-6 border-b border-slate-200 bg-slate-50/50">
                <div className="flex items-center gap-4">
                    <div className={cn(
                        "w-14 h-14 rounded-2xl flex flex-col items-center justify-center",
                        isToday ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-700"
                    )}>
                        <span className="text-[10px] font-bold uppercase">{THAI_DAYS_FULL[currentDate.getDay()]}</span>
                        <span className="text-xl font-black leading-none">{currentDate.getDate()}</span>
                    </div>
                    <div>
                        <p className="text-lg font-bold text-slate-800">
                            {THAI_MONTHS[currentDate.getMonth()]} {currentDate.getFullYear() + 543}
                        </p>
                        <p className="text-sm text-slate-500">
                            {events.filter(e => isSameDay(new Date(e.date), currentDate)).length} กิจกรรม
                        </p>
                    </div>
                </div>
            </div>

            {/* Hourly slots */}
            <div className="max-h-[600px] overflow-y-auto">
                {HOURS.map(hour => {
                    const hourEvents = eventsForHour(hour);
                    const isNowHour = isToday && new Date().getHours() === hour;
                    return (
                        <div
                            key={hour}
                            onClick={() => {
                                const d = new Date(currentDate);
                                d.setHours(hour);
                                onClickHour(d);
                            }}
                            className={cn(
                                "flex border-b border-slate-50 min-h-[56px] transition-colors",
                                isNowHour && "bg-blue-50/30",
                                canEdit && "cursor-pointer hover:bg-blue-50/50"
                            )}
                        >
                            <div className={cn(
                                "w-[70px] py-3 text-right pr-3 text-sm font-medium flex-shrink-0",
                                isNowHour ? "text-blue-600 font-bold" : "text-slate-400"
                            )}>
                                {String(hour).padStart(2, "0")}:00
                            </div>
                            <div className="flex-1 border-l border-slate-100 p-1 space-y-1">
                                {hourEvents.map(evt => {
                                    const color = eventColor(evt, departments);
                                    return (
                                        <button
                                            key={evt.id}
                                            onClick={(e) => { e.stopPropagation(); onClickEvent(evt); }}
                                            className={cn(
                                                "w-full text-left px-3 py-2 rounded-xl border transition-all hover:shadow-md flex items-center gap-3",
                                                color.bg, color.text, color.border
                                            )}
                                        >
                                            <span className={cn("w-2 h-8 rounded-full flex-shrink-0", color.dot)} />
                                            <div className="min-w-0">
                                                <p className="font-bold text-sm truncate"><EventMark evt={evt} />{evt.title}</p>
                                                <p className="text-xs opacity-70 flex items-center gap-1.5 mt-0.5">
                                                    <Clock className="w-3 h-3" />
                                                    {formatTime(evt.date)}
                                                    {evt.endDate && ` → ${formatTime(evt.endDate)}`}
                                                    {evt.location && (
                                                        <>
                                                            <span className="opacity-50">•</span>
                                                            <MapPin className="w-3 h-3" />
                                                            {evt.location}
                                                        </>
                                                    )}
                                                </p>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
