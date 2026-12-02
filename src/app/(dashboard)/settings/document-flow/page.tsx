"use client";

// ตั้งค่าการอนุมัติเอกสาร — SUPER_ADMIN chooses, per document type, the approval steps (order,
// PDF box title, which units may approve) and which units' signers may sign letters.
// Stored by the backend (lib/docflow-config.ts); applies to requests submitted after saving.
import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "react-hot-toast";
import { ArrowDown, ArrowUp, Building2, FileSignature, Info, Loader, Plus, RotateCcw, Save, ShieldAlert, Trash2, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import { useYear } from "@/context/YearContext";
import { apiErrorMessage, fetchFlowSettings, fetchStructure, saveFlowSettings, type FlowSettings, type FlowStep, type FlowTypeConf } from "@/lib/api";

type Config = Record<string, FlowTypeConf>;

/** Unit chips: none picked = every unit. */
function UnitPicker({ units, value, onChange, disabled }: { units: string[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
    const toggle = (u: string) => onChange(value.includes(u) ? value.filter(x => x !== u) : [...value, u]);
    const unknown = value.filter(v => !units.includes(v)); // set in another year, still kept
    return (
        <div className="flex flex-wrap gap-1.5">
            <span className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold", value.length ? "border-slate-200 text-slate-400" : "border-emerald-300 bg-emerald-50 text-emerald-700")}>
                {value.length ? "เฉพาะหน่วยงานที่เลือก" : "ทุกหน่วยงาน"}
            </span>
            {[...units, ...unknown].map(u => (
                <button key={u} type="button" disabled={disabled} onClick={() => toggle(u)} aria-pressed={value.includes(u)}
                    className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60",
                        value.includes(u) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-blue-300")}>
                    {u}
                </button>
            ))}
        </div>
    );
}

export default function DocumentFlowPage() {
    const { data: session } = useSession();
    const { selectedYear } = useYear();
    const isSuper = (session?.user as { role?: string } | undefined)?.role === "SUPER_ADMIN";

    const [data, setData] = useState<FlowSettings | null>(null);
    const [config, setConfig] = useState<Config>({});
    const [units, setUnits] = useState<string[]>([]);
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!isSuper) return;
        fetchFlowSettings().then(d => { setData(d); setConfig(d.config); }).catch(e => toast.error(apiErrorMessage(e, "โหลดการตั้งค่าไม่สำเร็จ"))).finally(() => setLoading(false));
    }, [isSuper]);
    useEffect(() => {
        if (!isSuper || !selectedYear) return;
        fetchStructure().then(s => setUnits(s.departments.filter(d => d.isActive).map(d => d.name))).catch(() => setUnits([]));
    }, [isSuper, selectedYear]);

    const dirty = useMemo(() => !!data && JSON.stringify(config) !== JSON.stringify(data.config), [config, data]);
    const label = (type: string) => data?.types.find(t => t.id === type)?.label ?? type;
    const roleLabel = (role: string) => data?.roles.find(r => r.role === role)?.label ?? role;
    const byMode = (mode: FlowTypeConf["mode"]) => Object.keys(config).filter(t => config[t].mode === mode);

    const setType = (type: string, next: FlowTypeConf) => setConfig(c => ({ ...c, [type]: next }));
    const setSteps = (type: string, steps: FlowStep[]) => setType(type, { ...config[type], steps });
    const move = (type: string, i: number, d: number) => {
        const steps = [...config[type].steps];
        const j = i + d;
        if (j < 0 || j >= steps.length) return;
        [steps[i], steps[j]] = [steps[j], steps[i]];
        setSteps(type, steps);
    };

    const save = async () => {
        setSaving(true);
        try {
            const d = await saveFlowSettings(config);
            setData(d); setConfig(d.config);
            toast.success("บันทึกการตั้งค่าการอนุมัติแล้ว");
        } catch (e) {
            toast.error(apiErrorMessage(e, "บันทึกไม่สำเร็จ"));
        } finally { setSaving(false); }
    };

    if (!isSuper) {
        return (
            <div className="mx-auto max-w-xl py-20 text-center">
                <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-amber-500" />
                <h1 className="text-lg font-bold text-slate-800">เฉพาะผู้ดูแลระบบสูงสุด (Super Admin)</h1>
                <p className="mt-1 text-sm text-slate-500">หน้านี้ใช้ตั้งค่าว่าเอกสารแต่ละประเภทต้องผ่านการอนุมัติของใคร</p>
            </div>
        );
    }
    if (loading || !data) return <div className="flex justify-center py-20"><Loader className="h-6 w-6 animate-spin text-slate-400" /></div>;

    return (
        <div className="mx-auto max-w-5xl space-y-8 pb-28">
            <header>
                <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800"><Workflow className="h-6 w-6 text-blue-600" />ตั้งค่าการอนุมัติเอกสาร</h1>
                <p className="mt-1 text-sm text-slate-500">กำหนดว่าเอกสารแต่ละประเภทต้องผ่านการอนุมัติของตำแหน่งใด ตามลำดับใด และหน่วยงานใดอนุมัติ/ลงนามได้ · แก้ได้เฉพาะ Super Admin</p>
                <p className="mt-3 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-xs text-blue-800">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>ใครอนุมัติขั้นไหนได้ ขึ้นกับสิทธิ์ของผู้ใช้ในปีการทำงาน (หน้า ผู้ใช้งาน → สิทธิ์ &quot;อนุมัติขั้น…&quot;) ส่วนหน้านี้กำหนดลำดับขั้นและจำกัดหน่วยงาน · ลำดับขั้นที่เปลี่ยนจะใช้กับคำขอที่ส่งหลังบันทึก ส่วนการจำกัดหน่วยงานมีผลทันที</span>
                </p>
            </header>

            {/* ── Approval chains ── */}
            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><Workflow className="h-4 w-4" />เอกสารที่ต้องผ่านลำดับการอนุมัติ</h2>
                {byMode("chain").map(type => {
                    const conf = config[type];
                    const unused = data.roles.filter(r => !conf.steps.some(s => s.role === r.role));
                    return (
                        <article key={type} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <h3 className="font-bold text-slate-800">{label(type)}</h3>
                                <button type="button" onClick={() => setType(type, data.defaults[type])}
                                    className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800"><RotateCcw className="h-3.5 w-3.5" />คืนค่าเริ่มต้น</button>
                            </div>
                            <p className="mb-3 text-xs text-slate-500">ลำดับ: <b className="text-slate-700">{conf.steps.map(s => roleLabel(s.role)).join(" → ") || "-"}</b></p>
                            <ol className="space-y-3">
                                {conf.steps.map((st, i) => (
                                    <li key={st.role} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                                            <select value={st.role} aria-label="ตำแหน่งที่อนุมัติ"
                                                onChange={e => {
                                                    const role = e.target.value;
                                                    const def = data.roles.find(r => r.role === role);
                                                    setSteps(type, conf.steps.map((x, k) => k === i ? { role, title: def?.defaultTitle ?? x.title, departments: role === "unit_head" ? [] : x.departments } : x));
                                                }}
                                                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-blue-400">
                                                {[st.role, ...unused.map(r => r.role)].map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
                                            </select>
                                            <div className="flex items-center gap-0.5">
                                                <button type="button" onClick={() => move(type, i, -1)} disabled={i === 0} aria-label="เลื่อนขึ้น" className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                                                <button type="button" onClick={() => move(type, i, 1)} disabled={i === conf.steps.length - 1} aria-label="เลื่อนลง" className="rounded-lg p-2 text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                                                <button type="button" onClick={() => setSteps(type, conf.steps.filter((_, k) => k !== i))} disabled={conf.steps.length <= 1} aria-label="ลบขั้นนี้" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
                                            </div>
                                        </div>
                                        {st.role !== "transfer" && (
                                            <label className="mt-2 block">
                                                <span className="text-[11px] font-semibold text-slate-500">หัวข้อช่องลงนามในเอกสาร PDF</span>
                                                <input value={st.title} onChange={e => setSteps(type, conf.steps.map((x, k) => k === i ? { ...x, title: e.target.value } : x))}
                                                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-400" />
                                            </label>
                                        )}
                                        <div className="mt-2">
                                            <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500"><Building2 className="h-3.5 w-3.5" />หน่วยงานที่อนุมัติขั้นนี้ได้</p>
                                            {st.role === "unit_head"
                                                ? <p className="text-xs text-slate-500">หัวหน้าหน่วยงานเดียวกับผู้ขอเอกสารเสมอ</p>
                                                : <UnitPicker units={units} value={st.departments} onChange={v => setSteps(type, conf.steps.map((x, k) => k === i ? { ...x, departments: v } : x))} />}
                                        </div>
                                    </li>
                                ))}
                            </ol>
                            {unused.length > 0 && (
                                <div className="mt-3 flex items-center gap-2">
                                    <Plus className="h-4 w-4 text-blue-600" />
                                    <select value="" aria-label="เพิ่มขั้นอนุมัติ"
                                        onChange={e => {
                                            const def = data.roles.find(r => r.role === e.target.value);
                                            if (!def) return;
                                            const step = { role: def.role, title: def.defaultTitle, departments: [] };
                                            // the transfer step always comes last
                                            const t = conf.steps.findIndex(s => s.role === "transfer");
                                            setSteps(type, def.role === "transfer" || t === -1 ? [...conf.steps, step] : [...conf.steps.slice(0, t), step, ...conf.steps.slice(t)]);
                                        }}
                                        className="rounded-lg border border-dashed border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-700 outline-none">
                                        <option value="" disabled>เพิ่มขั้นอนุมัติ…</option>
                                        {unused.map(r => <option key={r.role} value={r.role}>{r.label}</option>)}
                                    </select>
                                </div>
                            )}
                        </article>
                    );
                })}
            </section>

            {/* ── One named signer ── */}
            <section className="space-y-4">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500"><FileSignature className="h-4 w-4" />เอกสารที่มีผู้ลงนามคนเดียว</h2>
                <p className="text-xs text-slate-500">ผู้ขอเลือกผู้ลงนามเองจากผู้ที่มีสิทธิ์ &quot;ลงนามเอกสาร&quot; · จำกัดได้ว่าให้เลือกเฉพาะผู้ลงนามจากหน่วยงานใด</p>
                <div className="grid gap-3 md:grid-cols-2">
                    {byMode("signer").map(type => (
                        <article key={type} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <h3 className="mb-2 text-sm font-bold text-slate-800">{label(type)}</h3>
                            <UnitPicker units={units} value={config[type].signerDepartments} onChange={v => setType(type, { ...config[type], signerDepartments: v })} />
                        </article>
                    ))}
                </div>
            </section>

            {byMode("direct").length > 0 && (
                <p className="text-xs text-slate-500">{byMode("direct").map(label).join(", ")}: ฝ่ายเอกสารออกเอกสารให้โดยตรง ไม่ต้องตั้งค่า</p>
            )}

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:left-72">
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
                    <span className={cn("text-sm", dirty ? "font-semibold text-amber-600" : "text-slate-400")}>{dirty ? "มีการเปลี่ยนแปลงที่ยังไม่บันทึก" : "บันทึกล่าสุดแล้ว"}</span>
                    <div className="flex gap-2">
                        <button type="button" disabled={!dirty || saving} onClick={() => setConfig(data.config)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-40">ยกเลิก</button>
                        <button type="button" disabled={!dirty || saving} onClick={save} className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40">
                            {saving ? <Loader className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}บันทึก
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
