"use client";
// อีเมลอัตโนมัติ — the text of every email the member system sends by itself (verify email,
// approved, rejected, suspended, cancelled, reset password …). Staff edit the words here; the
// links behind the buttons are fixed by the system. Empty / "คืนค่าเริ่มต้น" = the built-in text.
import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Eye, Loader2, MailCheck, RotateCcw, Save } from "lucide-react";
import {
    fetchEmailTemplates, previewEmailTemplate, resetEmailTemplate, saveEmailTemplate,
    type EmailTemplate, type EmailTemplateText,
} from "@/lib/api";
import { ConfirmDelete, PageHeader, inputCls, labelCls, useToast } from "../_shared";
import { errMsg } from "../_editors";

function useCanEdit() {
    const { data } = useSession();
    const u = data?.user as { role?: string; permissions?: string[] } | undefined;
    return u?.role === "SUPER_ADMIN" || (u?.permissions || []).includes("site_members.edit") || (u?.permissions || []).includes("all");
}

const same = (a: EmailTemplateText, b: EmailTemplateText) =>
    a.subject === b.subject && a.title === b.title && a.body === b.body && a.button === b.button && a.footnote === b.footnote;

function Editor({ tpl, canEdit, onSaved, toast }: {
    tpl: EmailTemplate; canEdit: boolean; onSaved: (list: EmailTemplate[]) => void; toast: (m: string, t?: "success" | "error") => void;
}) {
    const [f, setF] = useState<EmailTemplateText>(tpl.current);
    const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const [resetting, setResetting] = useState(false);
    const set = (k: keyof EmailTemplateText, v: string) => setF(s => ({ ...s, [k]: v }));
    useEffect(() => {
        const t = setTimeout(() => previewEmailTemplate(tpl.kind, f).then(setPreview).catch(() => undefined), 400);
        return () => clearTimeout(t);
    }, [f, tpl.kind]);

    const dirty = !same(f, tpl.current);
    const save = async () => {
        setSaving(true);
        try { onSaved(await saveEmailTemplate(tpl.kind, f)); toast("บันทึกเทมเพลตแล้ว · อีเมลฉบับต่อไปจะใช้ข้อความนี้"); }
        catch (e) { toast(errMsg(e, "บันทึกไม่สำเร็จ"), "error"); }
        finally { setSaving(false); }
    };
    const placeholders = [["name", "ชื่อสมาชิก"], ...Object.entries(tpl.vars)];
    const ro = !canEdit;

    return (
        <div className="grid lg:grid-cols-2 gap-0 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 space-y-4 lg:border-r border-slate-100">
                <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600 space-y-1">
                    <p><span className="font-semibold">ส่งเมื่อ:</span> {tpl.when}</p>
                    <p><span className="font-semibold">ปุ่มลิงก์:</span> {tpl.button ?? "ไม่มีปุ่ม"}{tpl.button ? " (ลิงก์ระบบกำหนดให้ แก้ได้เฉพาะข้อความบนปุ่ม)" : ""}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                        {placeholders.map(([k, label]) => (
                            <span key={k} title={label} className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-mono text-[11px]">{`{${k}}`} <span className="font-sans text-slate-400">{label}</span></span>
                        ))}
                    </div>
                </div>
                <div>
                    <label htmlFor="t-subject" className={labelCls}>หัวเรื่องอีเมล <span className="text-rose-500">*</span></label>
                    <input id="t-subject" value={f.subject} readOnly={ro} onChange={e => set("subject", e.target.value)} maxLength={200} className={inputCls} />
                    <p className="text-[11px] text-slate-400 mt-1">ระบบต่อท้ายด้วย “| กลุ่มฟิตยะตุลฮัก” ให้อัตโนมัติ</p>
                </div>
                <div>
                    <label htmlFor="t-title" className={labelCls}>หัวข้อในอีเมล <span className="text-rose-500">*</span></label>
                    <input id="t-title" value={f.title} readOnly={ro} onChange={e => set("title", e.target.value)} maxLength={300} className={inputCls} />
                </div>
                <div>
                    <label htmlFor="t-body" className={labelCls}>เนื้อความ <span className="text-rose-500">*</span></label>
                    <textarea id="t-body" rows={9} value={f.body} readOnly={ro} onChange={e => set("body", e.target.value)} maxLength={10000} className={`${inputCls} resize-y leading-relaxed`} />
                    <p className="text-[11px] text-slate-400 mt-1">เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่ · ย่อหน้าที่มีตัวแปรซึ่งไม่มีค่า (เช่น ไม่ได้กรอกเหตุผล) จะถูกซ่อนให้อัตโนมัติ</p>
                </div>
                {tpl.button && (
                    <div>
                        <label htmlFor="t-btn" className={labelCls}>ข้อความบนปุ่ม <span className="text-rose-500">*</span></label>
                        <input id="t-btn" value={f.button} readOnly={ro} onChange={e => set("button", e.target.value)} maxLength={60} className={inputCls} />
                    </div>
                )}
                <div>
                    <label htmlFor="t-foot" className={labelCls}>หมายเหตุท้ายอีเมล (เว้นว่าง = ไม่แสดง)</label>
                    <textarea id="t-foot" rows={2} value={f.footnote} readOnly={ro} onChange={e => set("footnote", e.target.value)} maxLength={1000} className={`${inputCls} resize-y`} />
                </div>
                {canEdit && (
                    <div className="flex flex-wrap gap-2">
                        <button onClick={save} disabled={saving || !dirty || !f.subject.trim() || !f.title.trim() || !f.body.trim() || (!!tpl.button && !f.button.trim())}
                            className="flex-1 min-w-[10rem] py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
                            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}บันทึก
                        </button>
                        {dirty && <button onClick={() => setF(tpl.current)} className="px-4 py-2.5 rounded-xl border text-sm font-semibold text-slate-600 hover:bg-slate-50">ยกเลิกการแก้ไข</button>}
                        {tpl.customized && (
                            <button onClick={() => setResetting(true)} className="px-4 py-2.5 rounded-xl border border-amber-200 text-sm font-semibold text-amber-700 hover:bg-amber-50 flex items-center gap-1.5">
                                <RotateCcw className="w-4 h-4" />คืนค่าเริ่มต้น
                            </button>
                        )}
                    </div>
                )}
            </div>
            <div className="bg-slate-50 p-4">
                <p className="text-xs font-semibold text-slate-500 mb-2 flex items-center gap-1.5"><Eye className="w-3.5 h-3.5" />ตัวอย่าง (ใช้ชื่อและเหตุผลสมมติ)</p>
                {preview ? (
                    <>
                        <p className="text-sm font-semibold text-slate-700 mb-2 truncate" title={preview.subject}>หัวเรื่อง: {preview.subject} | กลุ่มฟิตยะตุลฮัก</p>
                        <iframe title="ตัวอย่างอีเมล" srcDoc={preview.html} sandbox="" className="w-full h-[560px] rounded-xl border border-slate-200 bg-white" />
                    </>
                ) : <div className="h-[560px] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>}
            </div>
            {resetting && <ConfirmDelete text={`คืนข้อความเริ่มต้นของอีเมล "${tpl.label}"? ข้อความที่แก้ไว้จะหายไป`} onCancel={() => setResetting(false)}
                onConfirm={async () => {
                    try { onSaved(await resetEmailTemplate(tpl.kind)); toast("คืนค่าเริ่มต้นแล้ว"); }
                    catch (e) { toast(errMsg(e, "คืนค่าเริ่มต้นไม่สำเร็จ"), "error"); }
                    finally { setResetting(false); }
                }} />}
        </div>
    );
}

export default function EmailTemplatesPage() {
    const canEdit = useCanEdit();
    const toast = useToast();
    const { show } = toast;
    const [list, setList] = useState<EmailTemplate[] | null>(null);
    const [kind, setKind] = useState<string>("verify");
    const [mOpen, setMOpen] = useState(false);
    const load = useCallback(() => { fetchEmailTemplates().then(setList).catch(() => { show("โหลดเทมเพลตไม่สำเร็จ", "error"); setList([]); }); }, [show]);
    useEffect(() => { load(); }, [load]);
    const tpl = list?.find(t => t.kind === kind);

    return (
        <div className="max-w-6xl mx-auto space-y-5">
            <PageHeader icon={MailCheck} title="อีเมลอัตโนมัติ" subtitle="แก้ข้อความอีเมลที่ระบบสมาชิกส่งเอง (ยืนยันอีเมล อนุมัติ ไม่อนุมัติ ระงับ ยกเลิก ตั้งรหัสผ่านใหม่ …) ได้โดยไม่ต้องแก้โค้ด" />
            {!list ? <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-300" /></div> : (
                <>
                    {/* Phones: list of templates (board E4), tap to edit */}
                    {!mOpen ? (
                        <div className="m2 md:hidden">
                            <div className="sm t3">ข้อความที่ระบบส่งเองเมื่อเกิดเหตุการณ์ · {list.length} แบบ</div>
                            <div className="list">
                                {list.map(t => (
                                    <button type="button" key={t.kind} className="item" style={{ width: "100%", textAlign: "left", background: "#fff", border: 0, cursor: "pointer" }} onClick={() => { setKind(t.kind); setMOpen(true); }}>
                                        <span className="ic"><MailCheck className="i m" /></span>
                                        <span className="grow" style={{ display: "block" }}><span className="h3 sm" style={{ display: "block" }}>{t.label}</span><span className="xs t3" style={{ display: "block" }}>{t.when}</span></span>
                                        {t.customized && <span className="badge warn">แก้แล้ว</span>}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="m2 md:hidden">
                            <button type="button" className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => setMOpen(false)}>‹ เทมเพลตทั้งหมด</button>
                        </div>
                    )}
                    <div role="tablist" aria-label="ประเภทอีเมล" className="hidden md:flex flex-wrap gap-1.5">
                        {list.map(t => (
                            <button key={t.kind} role="tab" aria-selected={t.kind === kind} onClick={() => setKind(t.kind)}
                                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${t.kind === kind ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
                                {t.label}{t.customized && <span className={`ml-1.5 inline-block w-1.5 h-1.5 rounded-full align-middle ${t.kind === kind ? "bg-white" : "bg-amber-500"}`} title="แก้ไขจากค่าเริ่มต้นแล้ว" />}
                            </button>
                        ))}
                    </div>
                    {tpl && <div className={mOpen ? "" : "hidden md:block"}>{/* remounts after save / reset so the form shows the stored text */}
                    <Editor key={`${tpl.kind}:${JSON.stringify(tpl.current)}`} tpl={tpl} canEdit={canEdit} onSaved={setList} toast={show} /></div>}
                </>
            )}
            {toast.node}
        </div>
    );
}
