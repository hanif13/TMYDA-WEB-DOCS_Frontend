"use client";
// Video programmes (รายการ) and their episodes (ตอน), in a set order — backend lib/video-programs.
// A video sits in one programme and, optionally, one episode of it; web 1 lists a programme's videos
// episode by episode in this order.
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronRight, Clapperboard, ListOrdered, Loader2, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { deleteVideoProgram, fetchVideoPrograms, putVideoPrograms, renameVideoProgram, videoEpisodesFromTags, type VideoProgram } from "@/lib/api";
import { Modal, inputCls, labelCls } from "./_shared";
import { errMsg } from "./_editors";

// ─── Shared store (one fetch for the page) ────────────────────
let programs: VideoProgram[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
function load(force = false) {
    if (loading && !force) return loading;
    loading = fetchVideoPrograms().then(p => { programs = p; emit(); }).catch(() => { programs = programs ?? []; emit(); });
    return loading;
}
const setPrograms = (p: VideoProgram[]) => { programs = p; emit(); };
export const reloadPrograms = () => load(true);

export function usePrograms(): VideoProgram[] | null {
    const snap = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => programs, () => null);
    useEffect(() => { if (!programs) load(); }, []);
    return snap;
}

/** Form field: one programme, then (optionally) one of its episodes; new ones can be added here. */
export function ProgramEpisodePicker({ program, episode, onChange }: { program: string; episode: string; onChange: (v: { program: string; episode: string }) => void }) {
    const list = usePrograms();
    const [newProgram, setNewProgram] = useState("");
    const [newEpisode, setNewEpisode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const current = list?.find(p => p.name === program);

    const save = async (next: VideoProgram[], pick: { program: string; episode: string }) => {
        setBusy(true); setError("");
        try { setPrograms(await putVideoPrograms(next)); onChange(pick); }
        catch (e) { setError(errMsg(e, "บันทึกไม่สำเร็จ")); }
        finally { setBusy(false); }
    };
    const addProgram = () => {
        const name = newProgram.trim();
        if (!name || !list) return;
        setNewProgram("");
        if (list.some(p => p.name === name)) { onChange({ program: name, episode: "" }); return; }
        save([...list, { name, episodes: [] }], { program: name, episode: "" });
    };
    const addEpisode = () => {
        const name = newEpisode.trim();
        if (!name || !list || !program) return;
        setNewEpisode("");
        const p = list.find(x => x.name === program) ?? { name: program, episodes: [] };
        if (p.episodes.includes(name)) { onChange({ program, episode: name }); return; }
        const next = list.some(x => x.name === program) ? list.map(x => (x.name === program ? { ...x, episodes: [...x.episodes, name] } : x)) : [...list, { ...p, episodes: [name] }];
        save(next, { program, episode: name });
    };

    if (!list) return <Loader2 className="w-4 h-4 animate-spin text-slate-300" />;
    return (
        <div className="grid sm:grid-cols-2 gap-4">
            <div>
                <label htmlFor="f-program" className={labelCls}>รายการ <span className="font-normal text-slate-400">· 1 รายการต่อวิดีโอ</span></label>
                <select id="f-program" value={program} onChange={e => onChange({ program: e.target.value, episode: "" })} className={inputCls}>
                    <option value="">— ไม่อยู่ในรายการใด —</option>
                    {list.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
                </select>
                <div className="mt-2 flex gap-2">
                    <input value={newProgram} onChange={e => setNewProgram(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addProgram(); } }}
                        placeholder="+ รายการใหม่" maxLength={80} aria-label="ชื่อรายการใหม่" className={`${inputCls} py-1.5 text-xs`} />
                    {newProgram.trim() && <button type="button" onClick={addProgram} disabled={busy} className="px-3 rounded-lg bg-slate-800 text-white text-xs font-semibold disabled:opacity-50">เพิ่ม</button>}
                </div>
            </div>
            <div>
                <label htmlFor="f-episode" className={labelCls}>ตอน <span className="font-normal text-slate-400">· ไม่บังคับ</span></label>
                <select id="f-episode" value={episode} disabled={!program} onChange={e => onChange({ program, episode: e.target.value })} className={`${inputCls} disabled:opacity-50`}>
                    <option value="">{program ? "— ไม่ระบุตอน —" : "เลือกรายการก่อน"}</option>
                    {(current?.episodes ?? []).map((ep, i) => <option key={ep} value={ep}>{i + 1}. {ep}</option>)}
                </select>
                {program && (
                    <div className="mt-2 flex gap-2">
                        <input value={newEpisode} onChange={e => setNewEpisode(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addEpisode(); } }}
                            placeholder="+ ตอนใหม่ (ต่อท้าย)" maxLength={80} aria-label="ชื่อตอนใหม่" className={`${inputCls} py-1.5 text-xs`} />
                        {newEpisode.trim() && <button type="button" onClick={addEpisode} disabled={busy} className="px-3 rounded-lg bg-slate-800 text-white text-xs font-semibold disabled:opacity-50">เพิ่ม</button>}
                    </div>
                )}
            </div>
            {error && <p className="sm:col-span-2 text-xs text-rose-600">{error}</p>}
        </div>
    );
}

/** จัดการรายการและตอน: add / rename / delete / reorder programmes and their episodes; episodes from tags. */
export function ProgramManager({ onClose, onChanged, counts }: { onClose: () => void; onChanged: () => void; counts: (program: string, episode?: string) => number }) {
    const list = usePrograms();
    const [open, setOpen] = useState<string | null>(null);
    const [name, setName] = useState("");
    const [episodeName, setEpisodeName] = useState("");
    const [editing, setEditing] = useState<{ program: string; episode?: string; to: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const run = async (fn: () => Promise<VideoProgram[]>, ok?: string) => {
        setBusy(true); setError(""); setNotice("");
        try { setPrograms(await fn()); onChanged(); if (ok) setNotice(ok); }
        catch (e) { setError(errMsg(e, "บันทึกไม่สำเร็จ")); }
        finally { setBusy(false); }
    };
    const swap = <T,>(arr: T[], i: number, d: number) => { const a = [...arr]; const j = i + d; if (j < 0 || j >= a.length) return null; [a[i], a[j]] = [a[j], a[i]]; return a; };
    const moveProgram = (i: number, d: number) => { const next = list && swap(list, i, d); if (next) run(() => putVideoPrograms(next)); };
    const moveEpisode = (program: string, i: number, d: number) => {
        if (!list) return;
        const p = list.find(x => x.name === program)!;
        const eps = swap(p.episodes, i, d);
        if (eps) run(() => putVideoPrograms(list.map(x => (x.name === program ? { ...x, episodes: eps } : x))));
    };
    const fromTags = async (program: string) => {
        setBusy(true); setError(""); setNotice("");
        try {
            const dry = await videoEpisodesFromTags(program, true);
            setBusy(false);
            if (!dry.newEpisodes.length && !dry.placed) { setNotice("ไม่มีแท็กใหม่ให้สร้างเป็นตอน และไม่มีวิดีโอที่จัดเข้าตอนได้"); return; }
            const preview = dry.newEpisodes.slice(0, 25).join(", ") + (dry.newEpisodes.length > 25 ? ` … (+${dry.newEpisodes.length - 25})` : "");
            if (!confirm(`สร้างตอนจากแท็กของรายการ "${program}"?\n\nตอนใหม่ ${dry.newEpisodes.length} ตอน: ${preview || "-"}\nจัดวิดีโอเข้าตอนอัตโนมัติ ${dry.placed} จาก ${dry.videos} คลิป (เฉพาะคลิปที่ยังไม่มีตอนและมีแท็กตรงกับตอนเดียว)\n\nจัดลำดับตอน หรือลบตอนที่ไม่ต้องการได้ภายหลัง`)) return;
            await run(async () => (await videoEpisodesFromTags(program, false)).programs, `สร้าง ${dry.newEpisodes.length} ตอน และจัดวิดีโอเข้าตอน ${dry.placed} คลิปแล้ว`);
            setOpen(program);
        } catch (e) { setBusy(false); setError(errMsg(e, "สร้างตอนจากแท็กไม่สำเร็จ")); }
    };

    const btn = "p-1.5 rounded-lg text-slate-400 disabled:opacity-30";
    return (
        <Modal title="จัดการรายการและตอน · วิดีโอ" onClose={onClose} wide>
            <div className="p-6 space-y-4">
                <p className="text-xs text-slate-500">
                    <b>รายการ</b> = ชุดของวิดีโอ เช่น ตัฟซีร เชคริฎอ อะหมัด สมะดี · <b>ตอน</b> = ส่วนย่อยของรายการที่เรียงลำดับได้ เช่น อัลฟาติหะฮฺ → อัลบะเกาะเราะฮฺ · ลำดับที่นี่คือลำดับที่แสดงบนเว็บไซต์
                </p>
                <form onSubmit={e => { e.preventDefault(); const n = name.trim(); if (n && list && !list.some(p => p.name === n)) run(() => putVideoPrograms([...list, { name: n, episodes: [] }])); setName(""); }} className="flex gap-2">
                    <input value={name} onChange={e => setName(e.target.value)} placeholder="ชื่อรายการใหม่" maxLength={80} className={inputCls} aria-label="ชื่อรายการใหม่" />
                    <button type="submit" disabled={!name.trim() || busy} className="shrink-0 flex items-center gap-1.5 px-4 rounded-xl bg-blue-600 text-white text-sm font-semibold disabled:opacity-50"><Plus className="w-4 h-4" />เพิ่มรายการ</button>
                </form>

                {!list ? <Loader2 className="w-5 h-5 animate-spin text-slate-300 mx-auto" /> : !list.length ? (
                    <p className="text-sm text-slate-400 text-center py-6">ยังไม่มีรายการ</p>
                ) : (
                    <ul className="space-y-2">
                        {list.map((p, i) => {
                            const isOpen = open === p.name;
                            return (
                                <li key={p.name} className="rounded-xl border border-slate-200">
                                    <div className="flex items-center gap-2 px-3 py-2">
                                        <div className="flex flex-col text-slate-300">
                                            <button type="button" onClick={() => moveProgram(i, -1)} disabled={busy || i === 0} aria-label={`เลื่อน ${p.name} ขึ้น`} className="hover:text-slate-700 disabled:opacity-30 leading-none">▲</button>
                                            <button type="button" onClick={() => moveProgram(i, 1)} disabled={busy || i === list.length - 1} aria-label={`เลื่อน ${p.name} ลง`} className="hover:text-slate-700 disabled:opacity-30 leading-none">▼</button>
                                        </div>
                                        {editing?.program === p.name && editing.episode === undefined ? (
                                            <form className="flex-1 flex gap-2" onSubmit={e => { e.preventDefault(); const to = editing.to.trim(); if (to && to !== p.name) run(() => renameVideoProgram(p.name, to), "เปลี่ยนชื่อรายการแล้ว (ทุกวิดีโอในรายการนี้ด้วย)"); setEditing(null); }}>
                                                <input autoFocus value={editing.to} onChange={e => setEditing({ program: p.name, to: e.target.value })} maxLength={80} className={`${inputCls} py-1.5`} aria-label={`ชื่อใหม่ของ ${p.name}`} />
                                                <button type="submit" className="px-3 rounded-lg bg-slate-800 text-white text-xs font-semibold">บันทึก</button>
                                                <button type="button" onClick={() => setEditing(null)} aria-label="ยกเลิก" className="p-1.5 text-slate-400"><X className="w-4 h-4" /></button>
                                            </form>
                                        ) : <>
                                            <button type="button" onClick={() => setOpen(isOpen ? null : p.name)} aria-expanded={isOpen} className="flex-1 min-w-0 flex items-center gap-2 text-left">
                                                {isOpen ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                                                <Clapperboard className="w-4 h-4 text-blue-500 shrink-0" />
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm font-semibold text-slate-800">{p.name}</span>
                                                    <span className="block text-[11px] text-slate-500">{counts(p.name)} วิดีโอ · {p.episodes.length ? `${p.episodes.length} ตอน` : "ยังไม่มีตอน"}</span>
                                                </span>
                                            </button>
                                            <button type="button" onClick={() => setEditing({ program: p.name, to: p.name })} disabled={busy} aria-label={`เปลี่ยนชื่อ ${p.name}`} className={`${btn} hover:text-blue-600 hover:bg-blue-50`}><Pencil className="w-3.5 h-3.5" /></button>
                                            <button type="button" onClick={() => { if (confirm(`ลบรายการ "${p.name}"?\nวิดีโอ ${counts(p.name)} คลิปจะยังอยู่ แต่จะไม่อยู่ในรายการใด`)) run(() => deleteVideoProgram(p.name), "ลบรายการแล้ว"); }} disabled={busy} aria-label={`ลบ ${p.name}`} className={`${btn} hover:text-rose-600 hover:bg-rose-50`}><Trash2 className="w-3.5 h-3.5" /></button>
                                        </>}
                                    </div>

                                    {isOpen && (
                                        <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-3 space-y-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <p className="flex items-center gap-1.5 text-xs font-bold text-slate-600"><ListOrdered className="w-3.5 h-3.5" />ตอน (เรียงตามลำดับที่แสดงบนเว็บ)</p>
                                                <button type="button" onClick={() => fromTags(p.name)} disabled={busy} className="ml-auto flex items-center gap-1 rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-50">
                                                    <Sparkles className="w-3 h-3" />สร้างตอนจากแท็ก
                                                </button>
                                            </div>
                                            {p.episodes.length === 0 ? <p className="text-xs text-slate-400 py-1">ยังไม่มีตอน — รายการนี้แสดงวิดีโอเรียงตามวันที่</p> : (
                                                <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                                                    {p.episodes.map((ep, k) => (
                                                        <li key={ep} className="flex items-center gap-2 px-2.5 py-1.5">
                                                            <span className="w-7 text-right text-xs font-bold text-slate-400">{k + 1}.</span>
                                                            {editing?.program === p.name && editing.episode === ep ? (
                                                                <form className="flex-1 flex gap-2" onSubmit={e => { e.preventDefault(); const to = editing.to.trim(); if (to && to !== ep) run(() => renameVideoProgram(p.name, to, ep), "เปลี่ยนชื่อตอนแล้ว"); setEditing(null); }}>
                                                                    <input autoFocus value={editing.to} onChange={e => setEditing({ program: p.name, episode: ep, to: e.target.value })} maxLength={80} className={`${inputCls} py-1 text-xs`} aria-label={`ชื่อใหม่ของตอน ${ep}`} />
                                                                    <button type="submit" className="px-2.5 rounded-lg bg-slate-800 text-white text-[11px] font-semibold">บันทึก</button>
                                                                    <button type="button" onClick={() => setEditing(null)} aria-label="ยกเลิก" className="p-1 text-slate-400"><X className="w-3.5 h-3.5" /></button>
                                                                </form>
                                                            ) : <>
                                                                <span className="flex-1 min-w-0 truncate text-sm text-slate-700">{ep}</span>
                                                                <span className="text-[11px] text-slate-400">{counts(p.name, ep)} คลิป</span>
                                                                <button type="button" onClick={() => moveEpisode(p.name, k, -1)} disabled={busy || k === 0} aria-label={`เลื่อนตอน ${ep} ขึ้น`} className={`${btn} hover:text-slate-700`}>▲</button>
                                                                <button type="button" onClick={() => moveEpisode(p.name, k, 1)} disabled={busy || k === p.episodes.length - 1} aria-label={`เลื่อนตอน ${ep} ลง`} className={`${btn} hover:text-slate-700`}>▼</button>
                                                                <button type="button" onClick={() => setEditing({ program: p.name, episode: ep, to: ep })} disabled={busy} aria-label={`เปลี่ยนชื่อตอน ${ep}`} className={`${btn} hover:text-blue-600`}><Pencil className="w-3.5 h-3.5" /></button>
                                                                <button type="button" onClick={() => { if (confirm(`ลบตอน "${ep}"?\nวิดีโอในตอนนี้ยังอยู่ในรายการ "${p.name}" แต่จะไม่ระบุตอน`)) run(() => deleteVideoProgram(p.name, ep), "ลบตอนแล้ว"); }} disabled={busy} aria-label={`ลบตอน ${ep}`} className={`${btn} hover:text-rose-600`}><Trash2 className="w-3.5 h-3.5" /></button>
                                                            </>}
                                                        </li>
                                                    ))}
                                                </ol>
                                            )}
                                            <form onSubmit={e => { e.preventDefault(); const n = episodeName.trim(); if (n && !p.episodes.includes(n) && list) run(() => putVideoPrograms(list.map(x => (x.name === p.name ? { ...x, episodes: [...x.episodes, n] } : x)))); setEpisodeName(""); }} className="flex gap-2">
                                                <input value={episodeName} onChange={e => setEpisodeName(e.target.value)} placeholder="ชื่อตอนใหม่ (ต่อท้าย)" maxLength={80} className={`${inputCls} py-1.5 text-xs`} aria-label={`ตอนใหม่ของ ${p.name}`} />
                                                <button type="submit" disabled={!episodeName.trim() || busy} className="shrink-0 flex items-center gap-1 px-3 rounded-lg bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"><Plus className="w-3.5 h-3.5" />เพิ่มตอน</button>
                                            </form>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
                <p className="text-[11px] text-slate-400">เปลี่ยนชื่อรายการหรือตอน จะเปลี่ยนให้ทุกวิดีโอที่อยู่ในนั้นด้วย · ลบรายการหรือตอน วิดีโอยังอยู่ แค่ไม่อยู่ในรายการหรือตอนนั้นแล้ว</p>
                {notice && <p className="text-sm text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">{notice}</p>}
                {error && <p role="alert" className="text-sm text-rose-600 bg-rose-50 rounded-xl px-3 py-2">{error}</p>}
                {busy && <p className="text-xs text-slate-400 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />กำลังบันทึก…</p>}
            </div>
        </Modal>
    );
}
