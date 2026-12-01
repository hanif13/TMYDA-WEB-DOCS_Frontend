"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "react-hot-toast";
import { Building2, Check, ChevronDown, Copy, Loader, Pencil, Plus, ShieldAlert, Trash2, X } from "lucide-react";
import { useYear } from "@/context/YearContext";
import { cn } from "@/lib/utils";
import {
    addSubDepartment, copyStructure, createDepartment, deleteDepartmentStrict, deleteSubDepartment, fetchStructure,
    setDepartmentActive, updateDepartment, updateSubDepartment, type StructureSub, type StructureUnit,
} from "@/lib/api";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "เกิดข้อผิดพลาด");

function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
    return (
        <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
            className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50", on ? "bg-blue-600" : "bg-slate-300")}>
            <span className={cn("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
        </button>
    );
}

function UsageText({ u }: { u: { total: number; projects: number; people: number } & Record<string, number> }) {
    if (!u.total) return <span className="text-slate-400">ยังไม่มีข้อมูลผูก</span>;
    const parts = [u.projects && `${u.projects} โครงการ`, u.people && `${u.people} คน`, u.documents && `${u.documents} เอกสาร`, u.committee && `${u.committee} กรรมการ`, u.events && `${u.events} กิจกรรม`, u.transactions && `${u.transactions} รายการเงิน`].filter(Boolean);
    return <span>{parts.join(" · ")}</span>;
}

export default function StructurePage() {
    const { data: session } = useSession();
    const { selectedYear, plans, yearAccess } = useYear();
    const role = (session?.user as any)?.role;
    const perms: string[] = (session?.user as any)?.permissions || [];
    const canView = role === "SUPER_ADMIN" || perms.includes("settings.view") || perms.includes("settings.edit");
    const canEdit = (role === "SUPER_ADMIN" || perms.includes("settings.edit")) && yearAccess !== "view";

    const [units, setUnits] = useState<StructureUnit[]>([]);
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState<Record<string, boolean>>({});
    const [busy, setBusy] = useState<string | null>(null);
    const [editing, setEditing] = useState<{ id: string; kind: "unit" | "sub"; value: string } | null>(null);
    const [addingSubFor, setAddingSubFor] = useState<string | null>(null);
    const [newSub, setNewSub] = useState("");
    const [addingUnit, setAddingUnit] = useState(false);
    const [newUnit, setNewUnit] = useState("");
    const [copyOpen, setCopyOpen] = useState(false);
    const [copyFrom, setCopyFrom] = useState<number | null>(null);

    const load = useCallback(async () => {
        try { setUnits((await fetchStructure()).departments); }
        catch (e) { toast.error(errMsg(e)); }
        finally { setLoading(false); }
    }, []);
    useEffect(() => { if (selectedYear) { setLoading(true); load(); } }, [selectedYear, load]);

    const otherYears = useMemo(() => plans.map(p => p.thaiYear).filter((y: number) => y !== selectedYear).sort((a: number, b: number) => b - a), [plans, selectedYear]);
    const activeCount = units.filter(u => u.isActive).length;

    const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
        setBusy(key);
        try { await fn(); if (ok) toast.success(ok); await load(); }
        catch (e) { toast.error(errMsg(e).replace(/^.*?: /, "")); }
        finally { setBusy(null); }
    };

    const removeUnit = (u: StructureUnit) => {
        if (u.usage.total > 0) return toast.error("มีข้อมูลผูกอยู่ ลบไม่ได้ ให้ปิดใช้งานแทน");
        if (!confirm(`ลบหน่วยงาน "${u.name}" และหน่วยงานย่อยทั้งหมดของปี ${selectedYear}?`)) return;
        run(u.id, () => deleteDepartmentStrict(u.id), "ลบหน่วยงานแล้ว");
    };
    const removeSub = (s: StructureSub) => {
        if (s.usage.total > 0) return toast.error("มีข้อมูลผูกอยู่ ลบไม่ได้ ให้ปิดใช้งานแทน");
        if (!confirm(`ลบหน่วยงานย่อย "${s.name}"?`)) return;
        run(s.id, () => deleteSubDepartment(s.id), "ลบหน่วยงานย่อยแล้ว");
    };
    const saveEdit = () => {
        if (!editing || !editing.value.trim()) return;
        const { id, kind, value } = editing;
        setEditing(null);
        run(id, () => kind === "unit" ? updateDepartment(id, { name: value.trim() }) : updateSubDepartment(id, { name: value.trim() }), "บันทึกชื่อแล้ว");
    };

    if (session && !canView) {
        return (
            <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-3xl border border-slate-100 bg-white p-10 text-center text-slate-500">
                <ShieldAlert className="h-12 w-12 text-rose-500" /><p className="font-semibold text-slate-800">เข้าถึงไม่ได้</p><p className="text-sm">ต้องมีสิทธิ์ดูหรือแก้ไขการตั้งค่า</p>
            </div>
        );
    }

    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
            <div className="flex flex-col gap-1">
                <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-800"><Building2 className="h-6 w-6 text-blue-600" />โครงสร้างหน่วยงาน</h1>
                <p className="text-sm text-slate-500">ปี {selectedYear ?? "—"} · หน่วยงานหลักและหน่วยงานย่อยที่ใช้ในวาระนี้ ปิดใช้งานแล้วจะไม่ขึ้นในตัวเลือกหรือตัวกรองของทุกหน้า แต่ข้อมูลเดิมยังอยู่</p>
                {yearAccess === "view" && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">ปีนี้เป็นแบบดูอย่างเดียว</p>}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700">ใช้งาน {activeCount} จาก {units.length} หน่วยงาน</span>
                {canEdit && (
                    <>
                        <button onClick={() => setAddingUnit(true)} className="flex h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white"><Plus className="h-4 w-4" />เพิ่มหน่วยงาน</button>
                        {otherYears.length > 0 && <button onClick={() => { setCopyFrom(otherYears[0]); setCopyOpen(true); }} className="flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700"><Copy className="h-4 w-4" />คัดลอกจากปีอื่น</button>}
                    </>
                )}
            </div>

            {addingUnit && canEdit && (
                <div className="flex items-center gap-2 rounded-2xl border border-blue-200 bg-white p-3">
                    <input autoFocus value={newUnit} onChange={e => setNewUnit(e.target.value)} placeholder="ชื่อหน่วยงานหลัก" className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 px-3 outline-none focus:border-blue-400" />
                    <button disabled={!newUnit.trim() || busy === "new"} onClick={() => run("new", async () => { await createDepartment({ name: newUnit.trim(), order: units.length }, selectedYear ?? undefined, false); setNewUnit(""); setAddingUnit(false); }, "เพิ่มหน่วยงานแล้ว")} className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white disabled:opacity-50" aria-label="บันทึก"><Check className="h-5 w-5" /></button>
                    <button onClick={() => { setAddingUnit(false); setNewUnit(""); }} className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500" aria-label="ยกเลิก"><X className="h-5 w-5" /></button>
                </div>
            )}

            {loading ? (
                <div className="flex justify-center py-16 text-slate-400"><Loader className="h-6 w-6 animate-spin" /></div>
            ) : units.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">ปีนี้ยังไม่มีหน่วยงาน เพิ่มเองหรือคัดลอกจากปีอื่นได้</p>
            ) : (
                <ul className="flex flex-col gap-3">
                    {units.map(u => {
                        const isOpen = open[u.id] ?? false;
                        const isEditing = editing?.id === u.id;
                        return (
                            <li key={u.id} className={cn("overflow-hidden rounded-2xl border bg-white", u.isActive ? "border-slate-200" : "border-dashed border-slate-300 bg-slate-50")}>
                                <div className="flex items-center gap-2 p-3 pb-2">
                                    <button type="button" aria-expanded={isOpen} aria-label={isOpen ? "ย่อ" : "ขยาย"} onClick={() => setOpen(o => ({ ...o, [u.id]: !isOpen }))} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
                                        <ChevronDown className={cn("h-5 w-5 transition-transform", isOpen && "rotate-180")} />
                                    </button>
                                    <div className="min-w-0 flex-1">
                                        {isEditing ? (
                                            <div className="flex items-center gap-1.5">
                                                <input autoFocus value={editing!.value} onChange={e => setEditing({ ...editing!, value: e.target.value })} onKeyDown={e => e.key === "Enter" && saveEdit()} className="h-10 min-w-0 flex-1 rounded-lg border border-blue-300 px-2.5 outline-none" />
                                                <button onClick={saveEdit} className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white" aria-label="บันทึก"><Check className="h-4 w-4" /></button>
                                                <button onClick={() => setEditing(null)} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500" aria-label="ยกเลิก"><X className="h-4 w-4" /></button>
                                            </div>
                                        ) : (
                                            <>
                                                <p className={cn("break-words text-[15px] font-bold leading-snug", u.isActive ? "text-slate-800" : "text-slate-500")}>{u.name}</p>
                                            </>
                                        )}
                                    </div>
                                    {!isEditing && (
                                        <div className="flex shrink-0 items-center gap-1">
                                            {canEdit && <button onClick={() => setEditing({ id: u.id, kind: "unit", value: u.name })} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100" aria-label="แก้ชื่อ"><Pencil className="h-4 w-4" /></button>}
                                            <Switch on={u.isActive} disabled={!canEdit || busy === u.id} label={`ใช้งาน ${u.name}`} onChange={v => run(u.id, () => setDepartmentActive(u.id, v), v ? "เปิดใช้งานแล้ว" : "ปิดใช้งานแล้ว")} />
                                        </div>
                                    )}
                                </div>

                                {!isEditing && <p className="-mt-1 px-4 pb-3 pl-[3.75rem] text-xs leading-relaxed text-slate-500">{u.subDepartments.filter(s => s.isActive).length} หน่วยงานย่อย · <UsageText u={u.usage} /></p>}

                                {isOpen && (
                                    <div className="border-t border-slate-100 bg-slate-50/60 px-3 pb-3 pt-2">
                                        {!u.isActive && <p className="pb-2 text-xs text-amber-700">หน่วยงานนี้ปิดใช้งานในปีนี้ จึงไม่ขึ้นในตัวเลือกของทุกหน้า</p>}
                                        <ul className="flex flex-col">
                                            {u.subDepartments.length === 0 && <li className="py-2 text-sm text-slate-400">ยังไม่มีหน่วยงานย่อย</li>}
                                            {u.subDepartments.map(s => {
                                                const subEditing = editing?.id === s.id;
                                                return (
                                                    <li key={s.id} className="flex min-h-[52px] items-center gap-2 border-b border-slate-100 py-1.5 last:border-b-0">
                                                        <div className="min-w-0 flex-1 pl-2">
                                                            {subEditing ? (
                                                                <div className="flex items-center gap-1.5">
                                                                    <input autoFocus value={editing!.value} onChange={e => setEditing({ ...editing!, value: e.target.value })} onKeyDown={e => e.key === "Enter" && saveEdit()} className="h-10 min-w-0 flex-1 rounded-lg border border-blue-300 px-2.5 outline-none" />
                                                                    <button onClick={saveEdit} className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-white" aria-label="บันทึก"><Check className="h-4 w-4" /></button>
                                                                    <button onClick={() => setEditing(null)} className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500" aria-label="ยกเลิก"><X className="h-4 w-4" /></button>
                                                                </div>
                                                            ) : (
                                                                <>
                                                                    <p className={cn("text-sm font-semibold", s.isActive ? "text-slate-800" : "text-slate-400 line-through")}>{s.name}</p>
                                                                    <p className="text-xs text-slate-500"><UsageText u={s.usage} /></p>
                                                                </>
                                                            )}
                                                        </div>
                                                        {!subEditing && canEdit && (
                                                            <div className="flex shrink-0 items-center gap-0.5">
                                                                <button onClick={() => setEditing({ id: s.id, kind: "sub", value: s.name })} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100" aria-label="แก้ชื่อ"><Pencil className="h-4 w-4" /></button>
                                                                <button onClick={() => removeSub(s)} className="flex h-11 w-11 items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50" aria-label="ลบ"><Trash2 className="h-4 w-4" /></button>
                                                                <Switch on={s.isActive} disabled={busy === s.id} label={`ใช้งาน ${s.name}`} onChange={v => run(s.id, () => updateSubDepartment(s.id, { isActive: v }), v ? "เปิดใช้งานแล้ว" : "ปิดใช้งานแล้ว")} />
                                                            </div>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                        {canEdit && (
                                            addingSubFor === u.id ? (
                                                <div className="mt-2 flex items-center gap-2">
                                                    <input autoFocus value={newSub} onChange={e => setNewSub(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && newSub.trim()) run(u.id, async () => { await addSubDepartment(u.id, newSub.trim()); setNewSub(""); setAddingSubFor(null); }, "เพิ่มหน่วยงานย่อยแล้ว"); }} placeholder="ชื่อหน่วยงานย่อย" className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 outline-none focus:border-blue-400" />
                                                    <button disabled={!newSub.trim() || busy === u.id} onClick={() => run(u.id, async () => { await addSubDepartment(u.id, newSub.trim()); setNewSub(""); setAddingSubFor(null); }, "เพิ่มหน่วยงานย่อยแล้ว")} className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white disabled:opacity-50" aria-label="บันทึก"><Check className="h-5 w-5" /></button>
                                                    <button onClick={() => { setAddingSubFor(null); setNewSub(""); }} className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500" aria-label="ยกเลิก"><X className="h-5 w-5" /></button>
                                                </div>
                                            ) : (
                                                <div className="mt-2 flex items-center justify-between">
                                                    <button onClick={() => { setAddingSubFor(u.id); setNewSub(""); }} className="flex h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-blue-600"><Plus className="h-4 w-4" />เพิ่มหน่วยงานย่อย</button>
                                                    <button onClick={() => removeUnit(u)} className="flex h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-rose-500"><Trash2 className="h-4 w-4" />ลบหน่วยงาน</button>
                                                </div>
                                            )
                                        )}
                                    </div>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            {copyOpen && (
                <div className="fixed inset-0 z-[60] flex items-end bg-slate-900/50 sm:items-center sm:justify-center" onClick={() => setCopyOpen(false)}>
                    <div role="dialog" aria-label="คัดลอกโครงสร้าง" onClick={e => e.stopPropagation()} className="w-full rounded-t-3xl bg-white p-5 pb-8 sm:max-w-md sm:rounded-3xl">
                        <h2 className="text-lg font-bold text-slate-900">คัดลอกโครงสร้างจากปีอื่น</h2>
                        <p className="mt-1 text-sm text-slate-500">นำหน่วยงานหลักและหน่วยงานย่อยที่ใช้งานอยู่ของปีต้นทางมาไว้ในปี {selectedYear} ชื่อที่มีอยู่แล้วจะข้าม ไม่ทับของเดิม</p>
                        <label className="mt-4 block text-sm font-semibold text-slate-600">ปีต้นทาง
                            <select value={copyFrom ?? ""} onChange={e => setCopyFrom(Number(e.target.value))} className="mt-1.5 h-12 w-full rounded-xl border border-slate-200 bg-white px-3">
                                {otherYears.map((y: number) => <option key={y} value={y}>{y}</option>)}
                            </select>
                        </label>
                        <div className="mt-5 grid grid-cols-2 gap-2">
                            <button onClick={() => setCopyOpen(false)} className="h-12 rounded-xl border border-slate-200 font-semibold text-slate-700">ยกเลิก</button>
                            <button disabled={!copyFrom || busy === "copy"} onClick={async () => {
                                if (!copyFrom) return;
                                setBusy("copy");
                                try { const r = await copyStructure(copyFrom); toast.success(`คัดลอกแล้ว ${r.created} หน่วยงาน (ข้าม ${r.skipped})`); setCopyOpen(false); await load(); }
                                catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
                            }} className="h-12 rounded-xl bg-blue-600 font-semibold text-white disabled:opacity-50">คัดลอก</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
