"use client";

// ตั้งค่าการอนุมัติเอกสาร — SUPER_ADMIN only, per working year. Who approves each step and who may
// sign letters is chosen from the year's positions (unit → position, as set in โครงสร้างหน่วยงาน),
// because each year's structure can differ. A year with nothing saved uses the original
// permission-based flow. Stored by the backend in lib/docflow-config.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "react-hot-toast";
import { ArrowDown, ArrowUp, Check, ChevronDown, Copy, Crown, FileSignature, Info, Loader, Plus, RotateCcw, Save, Search, ShieldAlert, Trash2, UserRound, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { useYear } from "@/context/YearContext";
import {
    apiErrorMessage, fetchFlowSettings, resetFlowSettings, saveFlowSettings,
    type FlowConfig, type FlowPerson, type FlowPosition, type FlowSettings, type FlowStep, type FlowTypeConf,
} from "@/lib/api";

type Unit = { name: string; positions: string[] };
const newKey = () => `p_${Math.random().toString(36).slice(2, 10)}`;
const has = (list: FlowPosition[], unit: string, position: string) => list.some(p => p.unit === unit && p.position === position);

/** Positions of the year, grouped by unit; picked ones are blue. */
function PositionPicker({ units, value, onChange, emptyText }: { units: Unit[]; value: FlowPosition[]; onChange: (v: FlowPosition[]) => void; emptyText: string }) {
    const toggle = (unit: string, position: string) =>
        onChange(has(value, unit, position) ? value.filter(p => !(p.unit === unit && p.position === position)) : [...value, { unit, position }]);
    // picked in a year whose structure has since changed: still shown so it can be removed
    const missing = value.filter(p => !units.some(u => u.name === p.unit && u.positions.includes(p.position)));
    const [openUnit, setOpenUnit] = useState<string | null>(null);
    return (
        <div className="space-y-2">
            {!value.length && <p className="text-xs font-semibold text-emerald-700">{emptyText}</p>}
            {/* Phones: one row per unit, tap to choose its positions */}
            <div className="md:hidden overflow-hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
                {units.map(u => {
                    const picked = u.positions.filter(p => has(value, u.name, p));
                    const isOpen = openUnit === u.name;
                    return (
                        <div key={u.name}>
                            <button type="button" onClick={() => setOpenUnit(isOpen ? null : u.name)} aria-expanded={isOpen} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left">
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold text-slate-800">{u.name}</span>
                                    <span className={cn("block text-xs", picked.length ? "text-blue-700" : "text-slate-500")}>{picked.length ? picked.join(", ") : "ยังไม่เลือก"}</span>
                                </span>
                                <span className={cn("text-slate-400 transition-transform", isOpen && "rotate-180")}>⌄</span>
                            </button>
                            {isOpen && (
                                <div className="flex flex-wrap gap-2 px-4 pb-3">
                                    {u.positions.length ? u.positions.map(p => (
                                        <button key={p} type="button" onClick={() => toggle(u.name, p)} aria-pressed={has(value, u.name, p)}
                                            className={cn("h-9 rounded-full border px-3.5 text-[13px] font-semibold", has(value, u.name, p) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600")}>{p}</button>
                                    )) : <span className="text-xs text-slate-400">ยังไม่มีตำแหน่งในหน่วยนี้</span>}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            <div className="hidden md:block space-y-2">
            {units.map(u => (
                <div key={u.name} className="flex flex-col gap-1 sm:flex-row sm:items-start">
                    <span className="w-48 shrink-0 pt-1 text-xs font-bold text-slate-600">{u.name}</span>
                    <div className="flex flex-wrap gap-1.5">
                        {u.positions.length ? u.positions.map(p => (
                            <button key={p} type="button" onClick={() => toggle(u.name, p)} aria-pressed={has(value, u.name, p)}
                                className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
                                    has(value, u.name, p) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300")}>
                                {p}
                            </button>
                        )) : <span className="pt-1 text-xs text-slate-400">ยังไม่มีตำแหน่งในหน่วยนี้</span>}
                    </div>
                </div>
            ))}
            </div>
            {missing.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-amber-700">ไม่มีในโครงสร้างปีนี้แล้ว:</span>
                    {missing.map(p => (
                        <button key={`${p.unit}/${p.position}`} type="button" onClick={() => toggle(p.unit, p.position)} title="กดเพื่อเอาออก"
                            className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{p.unit} · {p.position} ✕</button>
                    ))}
                </div>
            )}
        </div>
    );
}

/** Short names of the approval rights a person holds that year. */
const RIGHT_LABEL: Record<string, string> = {
    "approve.unit_head": "หัวหน้าหน่วย", "approve.secretary": "เลขาฯ", "approve.finance": "การเงิน",
    "approve.office_director": "ผอ.สำนัก", "approve.director": "ผอ.กลุ่ม", "documents.sign": "ลงนาม", all: "ทุกสิทธิ์",
};

/** Search and pick one account of the year; shows each person's unit, position and approval rights. */
function PersonPicker({ people, value, onChange, preferRight }: { people: FlowPerson[]; value?: string; onChange: (id: string) => void; preferRight?: string }) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState("");
    const box = useRef<HTMLDivElement>(null);
    const picked = people.find(p => p.id === value);
    useEffect(() => {
        if (!open) return;
        const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, [open]);
    const list = useMemo(() => {
        const s = q.trim().toLowerCase();
        const holds = (p: FlowPerson) => !!preferRight && (p.rights.includes(preferRight) || p.rights.includes("all"));
        return people
            .filter(p => !s || [p.name, p.unit, p.position].some(x => (x ?? "").toLowerCase().includes(s)))
            // people who already hold this step's right first
            .sort((a, b) => Number(holds(b)) - Number(holds(a)));
    }, [people, q, preferRight]);
    const rights = (p: FlowPerson) => p.superAdmin ? ["ผู้ดูแลระบบ"] : p.rights.map(r => RIGHT_LABEL[r] ?? r);

    return (
        <div ref={box} className="relative w-full">
            <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
                className={cn("flex w-full items-center gap-2 rounded-lg border bg-white px-3 py-2 text-left text-sm", value && !picked ? "border-amber-300" : "border-slate-200 hover:border-blue-300")}>
                <UserRound className="h-4 w-4 shrink-0 text-slate-400" />
                {picked ? (
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-slate-800">{picked.name}</span>
                        <span className="block truncate text-[11px] text-slate-500">{[picked.position, picked.unit].filter(Boolean).join(" · ") || "ไม่ระบุตำแหน่ง"}{!picked.hasSignature && " · ยังไม่อัปโหลดลายเซ็น"}</span>
                    </span>
                ) : <span className={cn("flex-1", value ? "font-semibold text-amber-700" : "text-slate-400")}>{value ? "ผู้ที่เลือกไว้ไม่อยู่ในปีนี้แล้ว — เลือกใหม่" : "เลือกผู้อนุมัติ…"}</span>}
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
            {open && (
                <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-slate-200 bg-white shadow-xl">
                    <div className="relative border-b border-slate-100 p-2">
                        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Escape") setOpen(false); }}
                            placeholder="ค้นหาชื่อ หน่วยงาน หรือตำแหน่ง" aria-label="ค้นหาผู้อนุมัติ"
                            className="w-full rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-sm outline-none focus:border-blue-400" />
                    </div>
                    <ul className="max-h-72 overflow-y-auto py-1">
                        {list.length === 0 && <li className="px-3 py-2.5 text-sm text-slate-400">ไม่พบรายชื่อ</li>}
                        {list.map(p => (
                            <li key={p.id}>
                                <button type="button" disabled={p.viewOnly} onClick={() => { onChange(p.id); setOpen(false); setQ(""); }}
                                    title={p.viewOnly ? "บัญชีนี้มีสิทธิ์แค่ดูในปีนี้ อนุมัติไม่ได้" : undefined}
                                    className={cn("flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40", p.id === value && "bg-blue-50")}>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold text-slate-800">{p.name}</span>
                                        <span className="block text-[11px] text-slate-500">{[p.position, p.unit].filter(Boolean).join(" · ") || "ไม่ระบุตำแหน่ง"}{p.viewOnly && " · ดูอย่างเดียว"}</span>
                                        <span className="mt-1 flex flex-wrap gap-1">
                                            {rights(p).length ? rights(p).map(r => <span key={r} className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">{r}</span>)
                                                : <span className="text-[10px] text-slate-400">ยังไม่มีสิทธิ์อนุมัติ</span>}
                                            {!p.hasSignature && <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">ยังไม่มีลายเซ็น</span>}
                                        </span>
                                    </span>
                                    {p.id === value && <Check className="mt-1 h-4 w-4 shrink-0 text-blue-600" />}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

export default function DocumentFlowPage() {
    const { data: session } = useSession();
    const { selectedYear, plans } = useYear();
    const isSuper = (session?.user as { role?: string } | undefined)?.role === "SUPER_ADMIN";

    const [data, setData] = useState<FlowSettings | null>(null);
    const [config, setConfig] = useState<FlowConfig | null>(null);
    const [busy, setBusy] = useState(false);
    const [copyFrom, setCopyFrom] = useState<number | "">("");
    const [headOpen, setHeadOpen] = useState<string | null>(null);

    useEffect(() => {
        if (!isSuper || !selectedYear) return;
        fetchFlowSettings(selectedYear).then(d => { setData(d); setConfig(d.config); }).catch(e => toast.error(apiErrorMessage(e, "โหลดการตั้งค่าไม่สำเร็จ")));
    }, [isSuper, selectedYear]);

    const dirty = useMemo(() => !!data && !!config && JSON.stringify(config) !== JSON.stringify(data.config), [config, data]);
    const otherYears = useMemo(() => Array.from(new Set([...(data?.savedYears ?? []), ...plans.map((p: { thaiYear: number }) => p.thaiYear)])).filter(y => y !== selectedYear).sort((a, b) => b - a), [data, plans, selectedYear]);

    if (!isSuper) {
        return (
            <div className="mx-auto max-w-xl py-20 text-center">
                <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-500" />
                <h1 className="text-lg font-bold text-slate-800">เฉพาะผู้ดูแลระบบสูงสุด (Super Admin)</h1>
                <p className="mt-1 text-sm text-slate-500">หน้านี้ใช้ตั้งค่าว่าเอกสารแต่ละประเภทต้องผ่านการอนุมัติของตำแหน่งใด</p>
            </div>
        );
    }
    if (!data || !config || !selectedYear || data.year !== selectedYear) return <div className="flex justify-center py-20"><Loader className="h-6 w-6 animate-spin text-slate-400" /></div>;

    const units = data.units;
    const label = (type: string) => data.types.find(t => t.id === type)?.label ?? type;
    const roleLabel = (role?: string) => data.roles.find(r => r.role === role)?.label ?? role ?? "";
    const typesOf = (mode: FlowTypeConf["mode"]) => Object.keys(config.types).filter(t => config.types[t].mode === mode);
    const setType = (type: string, next: FlowTypeConf) => setConfig(c => c && ({ ...c, types: { ...c.types, [type]: next } }));
    const setSteps = (type: string, steps: FlowStep[]) => setType(type, { ...config.types[type], steps });
    const setStep = (type: string, i: number, patch: Partial<FlowStep>) => setSteps(type, config.types[type].steps.map((x, k) => (k === i ? { ...x, ...patch } : x)));
    const move = (type: string, i: number, d: number) => {
        const steps = [...config.types[type].steps];
        const j = i + d;
        if (j < 0 || j >= steps.length || steps[j].key === "transfer" || steps[i].key === "transfer") return;
        [steps[i], steps[j]] = [steps[j], steps[i]];
        setSteps(type, steps);
    };

    const run = async (fn: () => Promise<FlowSettings>, ok: string) => {
        setBusy(true);
        try { const d = await fn(); setData(d); setConfig(d.config); toast.success(ok); }
        catch (e) { toast.error(apiErrorMessage(e, "ดำเนินการไม่สำเร็จ")); }
        finally { setBusy(false); }
    };
    const copyYear = async () => {
        if (!copyFrom) return;
        try { const d = await fetchFlowSettings(copyFrom); setConfig(d.config); toast.success(`คัดลอกการตั้งค่าจากปี ${copyFrom} แล้ว ตรวจตำแหน่งแล้วกดบันทึก`); }
        catch (e) { toast.error(apiErrorMessage(e, "โหลดการตั้งค่าปีนั้นไม่สำเร็จ")); }
    };

    return (
        <div className="mx-auto max-w-5xl space-y-8 pb-28">
            <header className="space-y-3">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800"><Workflow className="h-6 w-6 text-blue-600" />ตั้งค่าการอนุมัติเอกสาร · ปี {selectedYear}</h1>
                    <p className="mt-1 text-sm text-slate-500">กำหนดว่าเอกสารแต่ละประเภทต้องผ่านการอนุมัติของตำแหน่งใด ตามลำดับใด และตำแหน่งใดลงนามได้ · ตำแหน่งมาจากหน้า โครงสร้างหน่วยงาน ของปีนี้ · แก้ได้เฉพาะ Super Admin</p>
                </div>
                <div className={cn("flex items-start gap-2 rounded-xl border p-3 text-xs", data.saved ? "border-blue-100 bg-blue-50/60 text-blue-800" : "border-amber-200 bg-amber-50 text-amber-800")}>
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{data.saved
                        ? "ปีนี้ใช้การตั้งค่าในหน้านี้ · ลำดับขั้นที่เปลี่ยนใช้กับคำขอที่ส่งหลังบันทึก ส่วนผู้อนุมัติของแต่ละขั้นมีผลทันที"
                        : "ปีนี้ยังไม่ได้ตั้งค่า จึงใช้แบบเดิม: ผู้อนุมัติแต่ละขั้นคือผู้ที่มีสิทธิ์ \"อนุมัติขั้น…\" ในหน้าผู้ใช้งาน · ตั้งค่าตำแหน่งด้านล่างแล้วกดบันทึกเพื่อเริ่มใช้"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <select value={copyFrom} onChange={e => setCopyFrom(e.target.value ? Number(e.target.value) : "")} aria-label="คัดลอกจากปี"
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                        <option value="">คัดลอกการตั้งค่าจากปี…</option>
                        {otherYears.map(y => <option key={y} value={y}>ปี {y}{data.savedYears.includes(y) ? "" : " (แบบเดิม)"}</option>)}
                    </select>
                    <button type="button" disabled={!copyFrom} onClick={copyYear} className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40"><Copy className="h-4 w-4" />คัดลอก</button>
                    {data.saved && (
                        <button type="button" disabled={busy} onClick={() => { if (confirm(`กลับไปใช้แบบเดิม (ตามสิทธิ์ผู้ใช้) สำหรับปี ${selectedYear}?`)) run(() => resetFlowSettings(selectedYear), "กลับไปใช้แบบเดิมแล้ว"); }}
                            className="ml-auto flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:text-rose-600"><RotateCcw className="h-4 w-4" />กลับไปใช้แบบเดิมทั้งปี</button>
                    )}
                </div>
            </header>

            {/* ── Unit heads ── */}
            <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><Crown className="h-4 w-4" />ตำแหน่งหัวหน้าหน่วยงาน</h2>
                <p className="text-xs text-slate-500">ใช้กับขั้น &quot;หัวหน้าหน่วยงานของผู้ขอ&quot; · หน่วยที่ไม่ได้เลือก จะใช้ผู้มีสิทธิ์ &quot;อนุมัติขั้นหัวหน้าหน่วย&quot; ในหน่วยนั้นแทน</p>
                <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    {units.map(u => {
                        const picked = config.unitHeads[u.name] ?? [];
                        const set = (list: string[]) => setConfig(c => c && ({ ...c, unitHeads: { ...c.unitHeads, [u.name]: list } }));
                        return (
                            <div key={u.name} className="flex flex-col gap-1 border-b border-slate-50 pb-2 last:border-0 last:pb-0 sm:flex-row sm:items-start">
                                <button type="button" onClick={() => setHeadOpen(headOpen === u.name ? null : u.name)} aria-expanded={headOpen === u.name} className="md:hidden flex min-h-[48px] w-full items-center gap-3 text-left">
                                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-800">{u.name}</span><span className={cn("block text-xs", picked.length ? "text-violet-700" : "text-slate-500")}>{picked.length ? picked.join(", ") : "ยังไม่เลือก"}</span></span>
                                    <span className={cn("text-slate-400 transition-transform", headOpen === u.name && "rotate-180")}>⌄</span>
                                </button>
                                <span className="hidden md:block w-48 shrink-0 pt-1 text-sm font-bold text-slate-700">{u.name}</span>
                                <div className={cn("flex flex-wrap gap-2 md:gap-1.5", headOpen !== u.name && "hidden md:flex")}>
                                    {u.positions.map(p => (
                                        <button key={p} type="button" aria-pressed={picked.includes(p)} onClick={() => set(picked.includes(p) ? picked.filter(x => x !== p) : [...picked, p])}
                                            className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", picked.includes(p) ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300")}>{p}</button>
                                    ))}
                                    {!u.positions.length && <span className="pt-1 text-xs text-slate-400">ยังไม่มีตำแหน่งในหน่วยนี้</span>}
                                </div>
                            </div>
                        );
                    })}
                    {!units.length && <p className="text-sm text-slate-400">ปีนี้ยังไม่มีโครงสร้างหน่วยงาน — ตั้งค่าที่หน้า โครงสร้างหน่วยงาน ก่อน</p>}
                </div>
            </section>

            {/* ── Approval chains ── */}
            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><Workflow className="h-4 w-4" />เอกสารที่ต้องผ่านลำดับการอนุมัติ</h2>
                {typesOf("chain").map(type => {
                    const conf = config.types[type];
                    const hasHead = conf.steps.some(s => s.key === "unit_head");
                    const hasTransfer = conf.steps.some(s => s.key === "transfer");
                    const add = (step: FlowStep) => {
                        const t = conf.steps.findIndex(s => s.key === "transfer");
                        setSteps(type, step.key === "transfer" || t === -1 ? [...conf.steps, step] : [...conf.steps.slice(0, t), step, ...conf.steps.slice(t)]);
                    };
                    return (
                        <article key={type} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                <h3 className="font-bold text-slate-800">{label(type)}</h3>
                                <button type="button" onClick={() => setType(type, data.defaults[type])} className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"><RotateCcw className="h-3.5 w-3.5" />ค่าเริ่มต้น</button>
                            </div>
                            <p className="mb-3 text-xs text-slate-500">ลำดับ: <b className="text-slate-700">{conf.steps.map(s => s.title).join(" → ")}</b></p>
                            <ol className="space-y-3">
                                {conf.steps.map((st, i) => {
                                    const isTransfer = st.key === "transfer";
                                    return (
                                        <li key={st.key} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                                                {isTransfer
                                                    ? <span className="flex-1 text-sm font-bold text-slate-700">โอนเงินและแนบสลิป <span className="font-normal text-slate-400">(ขั้นสุดท้ายเสมอ ไม่มีช่องลงนาม)</span></span>
                                                    : <input value={st.title} aria-label="หัวข้อช่องลงนามใน PDF" onChange={e => setStep(type, i, { title: e.target.value })}
                                                        className="order-3 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-blue-400 sm:order-none sm:w-auto sm:flex-1" />}
                                                <div className="ml-auto flex items-center gap-0.5 sm:ml-0">
                                                    <button type="button" onClick={() => move(type, i, -1)} disabled={i === 0 || isTransfer} aria-label="เลื่อนขึ้น" className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                                                    <button type="button" onClick={() => move(type, i, 1)} disabled={i === conf.steps.length - 1 || isTransfer} aria-label="เลื่อนลง" className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                                                    <button type="button" onClick={() => setSteps(type, conf.steps.filter((_, k) => k !== i))} disabled={conf.steps.length <= 1} aria-label="ลบขั้นนี้" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
                                                </div>
                                            </div>
                                            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                                                <span className="text-xs font-semibold text-slate-500">ผู้อนุมัติ:</span>
                                                <select value={st.by === "person" ? "person" : st.by === "unit_head" ? "unit_head" : st.by === "positions" ? "positions" : `role:${st.role}`} aria-label="ผู้อนุมัติขั้นนี้"
                                                    onChange={e => {
                                                        const v = e.target.value;
                                                        const ownKey = isTransfer ? "transfer" : st.key.startsWith("p_") ? st.key : newKey();
                                                        if (v === "person") setStep(type, i, { by: "person", key: ownKey, role: undefined, positions: [], userId: st.userId });
                                                        else if (v === "unit_head") setStep(type, i, { by: "unit_head", key: "unit_head", role: undefined, positions: [], userId: undefined });
                                                        else if (v === "positions") setStep(type, i, { by: "positions", key: ownKey, role: undefined, userId: undefined });
                                                        else { const role = v.slice(5); setStep(type, i, { by: "role", role, key: isTransfer ? "transfer" : role, positions: [], userId: undefined }); }
                                                    }}
                                                    className="w-full min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold sm:w-auto">
                                                    <option value="person">เลือกเป็นรายบุคคล (ชื่อขึ้นในเอกสาร)</option>
                                                    {!isTransfer && (st.key === "unit_head" || !hasHead) && <option value="unit_head">หัวหน้าหน่วยงานของผู้ขอ (ตามตำแหน่งหัวหน้าหน่วยด้านบน)</option>}
                                                    <option value="positions">ตำแหน่งที่เลือก</option>
                                                    {data.roles.filter(r => isTransfer ? r.role === "transfer" : r.role !== "transfer")
                                                        .filter(r => r.role === st.role || isTransfer || !conf.steps.some(x => x.by === "role" && x.role === r.role))
                                                        .map(r => <option key={r.role} value={`role:${r.role}`}>แบบเดิม: {r.label}</option>)}
                                                </select>
                                            </div>
                                            {st.by === "positions" && (
                                                <div className="mt-2 rounded-lg border border-slate-100 bg-white p-2.5">
                                                    <PositionPicker units={units} value={st.positions} onChange={v => setStep(type, i, { positions: v })} emptyText="เลือกตำแหน่งที่อนุมัติขั้นนี้ได้อย่างน้อย 1 ตำแหน่ง" />
                                                </div>
                                            )}
                                            {st.by === "role" && <p className="mt-1 text-[11px] text-slate-400">{roleLabel(st.role)}</p>}
                                            {st.by === "person" && (
                                                <div className="mt-2 space-y-1">
                                                    <PersonPicker people={data.people} value={st.userId} onChange={id => setStep(type, i, { userId: id })}
                                                        preferRight={isTransfer ? "approve.finance" : st.key === "unit_head" ? "approve.unit_head" : undefined} />
                                                    <p className="text-[11px] text-slate-400">เฉพาะคนนี้อนุมัติขั้นนี้ได้ และชื่อ-ตำแหน่งของเขาจะพิมพ์ในช่องลงนามของเอกสารตั้งแต่ร่าง</p>
                                                </div>
                                            )}
                                            {st.by === "unit_head" && <p className="mt-1 text-[11px] text-violet-700">หัวหน้าหน่วยงานของผู้ขอ — ตามตำแหน่งที่เลือกในส่วน &quot;ตำแหน่งหัวหน้าหน่วยงาน&quot; ด้านบน</p>}
                                        </li>
                                    );
                                })}
                            </ol>
                            <div className="mt-3 flex flex-wrap gap-2">
                                <button type="button" onClick={() => add({ key: newKey(), title: "ผู้อนุมัติ", by: "person", positions: [] })}
                                    className="flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"><Plus className="h-3.5 w-3.5" />เพิ่มขั้น (เลือกคน)</button>
                                <button type="button" onClick={() => add({ key: newKey(), title: "ผู้อนุมัติ", by: "positions", positions: [] })}
                                    className="flex items-center gap-1 rounded-lg border border-dashed border-blue-300 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-50"><Plus className="h-3.5 w-3.5" />เพิ่มขั้น (เลือกตำแหน่ง)</button>
                                {!hasHead && <button type="button" onClick={() => setSteps(type, [{ key: "unit_head", title: "หัวหน้าหน่วยงาน (ผู้เห็นชอบ)", by: "unit_head", positions: [] }, ...conf.steps])}
                                    className="flex items-center gap-1 rounded-lg border border-dashed border-violet-300 px-3 py-2 text-xs font-bold text-violet-700 hover:bg-violet-50"><Plus className="h-3.5 w-3.5" />หัวหน้าหน่วยงานของผู้ขอ</button>}
                                {!hasTransfer && <button type="button" onClick={() => add({ key: "transfer", title: "โอนเงินและแนบสลิป", by: "role", role: "transfer", positions: [] })}
                                    className="flex items-center gap-1 rounded-lg border border-dashed border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50"><Plus className="h-3.5 w-3.5" />ขั้นโอนเงินและแนบสลิป</button>}
                            </div>
                        </article>
                    );
                })}
            </section>

            {/* ── One named signer ── */}
            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><FileSignature className="h-4 w-4" />เอกสารที่มีผู้ลงนามคนเดียว</h2>
                <p className="text-xs text-slate-500">ผู้ขอเลือกผู้ลงนามเองจากคนที่อยู่ในตำแหน่งที่เลือกไว้ (ปีนี้) · ถ้าไม่เลือกตำแหน่ง ใช้ผู้มีสิทธิ์ &quot;ลงนามเอกสาร&quot; แบบเดิม</p>
                {typesOf("signer").map(type => (
                    <article key={type} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <h3 className="mb-2 text-sm font-bold text-slate-800">{label(type)}</h3>
                        <PositionPicker units={units} value={config.types[type].signerPositions} onChange={v => setType(type, { ...config.types[type], signerPositions: v })} emptyText="ไม่ได้เลือก: ผู้มีสิทธิ์ลงนามเอกสารทุกคน" />
                    </article>
                ))}
            </section>

            {typesOf("direct").length > 0 && (
                <p className="text-xs text-slate-500">{typesOf("direct").map(label).join(", ")}: ฝ่ายเอกสารออกเอกสารให้โดยตรง ไม่ต้องตั้งค่า</p>
            )}

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-72">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
                    <span className={cn("text-sm", dirty ? "font-semibold text-amber-600" : "text-slate-400")}>{dirty ? "มีการเปลี่ยนแปลงที่ยังไม่บันทึก" : data.saved ? "บันทึกล่าสุดแล้ว" : "ยังใช้แบบเดิม"}</span>
                    <div className="flex gap-2">
                        <button type="button" disabled={!dirty || busy} onClick={() => setConfig(data.config)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-40">ยกเลิก</button>
                        <button type="button" disabled={(!dirty && data.saved) || busy} onClick={() => run(() => saveFlowSettings(selectedYear, config), `บันทึกการตั้งค่าปี ${selectedYear} แล้ว`)}
                            className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40">
                            {busy ? <Loader className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}บันทึกปี {selectedYear}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
