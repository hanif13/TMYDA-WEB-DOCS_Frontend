"use client";

import { useState, useEffect } from "react";
import { toast } from "react-hot-toast";
import Link from "next/link";
import { Users, FileText, Database, Loader, Settings2, ChevronRight } from "lucide-react";
import { fetchDepartments, fetchSystemSettings, apiErrorMessage } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
    const [dbDepartments, setDbDepartments] = useState<any[]>([]);
    const [loadingDepts, setLoadingDepts] = useState(true);

    useEffect(() => {
        fetchDepartments()
            .then(setDbDepartments)
            .catch(() => [])
            .finally(() => setLoadingDepts(false));
    }, []);

    const [health, setHealth] = useState<{ documents: { ok: boolean; count: number }; finance: { ok: boolean; count: number }; projects: { ok: boolean; count: number } } | null>(null);
    useEffect(() => {
        fetchSystemSettings().then(r => setHealth(r.health))
            .catch(e => toast.error(apiErrorMessage(e, "ตรวจสถานะระบบไม่สำเร็จ")));
    }, []);

    const links = [
        { href: "/settings/structure", label: "โครงสร้างหน่วยงาน", desc: "เพิ่ม/แก้/ลบ หน่วยงานหลักและหน่วยงานย่อยของแต่ละปี" },
        { href: "/settings/document-flow", label: "ตั้งค่าการอนุมัติเอกสาร", desc: "ผู้ตรวจ ผู้อนุมัติ และผู้ลงนามในเอกสารจริง" },
        { href: "/settings/years", label: "จัดการปีการทำงาน", desc: "เพิ่มปี เปลี่ยนปีปัจจุบัน" },
        { href: "/users", label: "ผู้ใช้งาน", desc: "เพิ่ม/แก้ไขบัญชีและสิทธิ์" },
        { href: "/profile", label: "การแจ้งเตือนของฉัน", desc: "เลือกเรื่องที่ต้องการรับแจ้งเตือน (ถ้าไม่มีเครื่องรับ ระบบส่งทางอีเมล)" },
    ];

    return (
        <div className="space-y-6 animate-fade-in-up max-w-3xl">
            {/* Header */}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 tracking-tight">ตั้งค่าระบบ</h1>
                    <p className="text-sm text-slate-500 mt-0.5">สถานะระบบ และทางลัดไปยังหน้าตั้งค่าที่ใช้งานจริง</p>
                </div>
            </div>

            {/* System Status */}
            <div className="bg-white rounded-2xl border border-slate-100 p-5">
                <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
                    <Database className="w-4 h-4 text-slate-400" /> สถานะระบบ
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                        { label: "ระบบเอกสาร", p: health?.documents, unit: "เอกสาร" },
                        { label: "ระบบงบประมาณ", p: health?.finance, unit: "รายการเงิน" },
                        { label: "ระบบโครงการ", p: health?.projects, unit: "โครงการ" },
                    ].map(x => ({ label: x.label, status: !health ? "กำลังตรวจ…" : x.p?.ok ? `ใช้งานได้ · ${x.p.count.toLocaleString()} ${x.unit}` : "ติดต่อไม่ได้", color: !health ? "bg-slate-50 text-slate-600 border-slate-100" : x.p?.ok ? "bg-green-50 text-green-700 border-green-100" : "bg-red-50 text-red-700 border-red-100" })).map(s => (
                        <div key={s.label} className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium ${s.color}`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-green-500 flex-shrink-0" />
                            <div>
                                <p className="font-semibold">{s.label}</p>
                                <p className="opacity-70">{s.status}</p>
                            </div>
                        </div>
                    ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-3">ตรวจจากฐานข้อมูลจริงทุกครั้งที่เปิดหน้านี้</p>
            </div>

            {/* Where to edit */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-blue-500" /> แก้ไขการตั้งค่า
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {links.map(l => (
                        <Link key={l.href} href={l.href} className="flex items-center gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50 hover:bg-blue-50 hover:border-blue-100 transition-colors">
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-slate-700">{l.label}</p>
                                <p className="text-[11px] text-slate-400 mt-0.5">{l.desc}</p>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-300 flex-shrink-0" />
                        </Link>
                    ))}
                </div>
            </div>

            {/* Organization Structure */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-500" /> โครงสร้างองค์กร (หน่วยงานและสำนัก/หน่วยงาน)
                    <Link href="/settings/structure" className="ml-auto text-xs font-medium text-blue-600 hover:text-blue-700">แก้ไข →</Link>
                </h2>
                <div className="space-y-4">
                    {loadingDepts ? (
                        <div className="flex items-center justify-center py-12">
                            <Loader className="w-8 h-8 animate-spin text-blue-500" />
                        </div>
                    ) : dbDepartments.length > 0 ? (
                        dbDepartments.map(dept => (
                            <div key={dept.id} className="border border-slate-100 rounded-xl overflow-hidden">
                                <div className={cn(
                                    "px-4 py-3 font-semibold text-sm border-b border-slate-100 flex items-center gap-2",
                                    dept.color ? (dept.color.startsWith('bg-') ? dept.color : `bg-${dept.color}-50`) : "bg-slate-50",
                                    dept.color ? (dept.color.startsWith('text-') ? dept.color : `text-${dept.color}-600`) : "text-slate-600"
                                )}>
                                    <span className={cn("w-2 h-2 rounded-full", dept.color ? (dept.color.startsWith('bg-') ? dept.color : `bg-${dept.color}-500`) : "bg-slate-400")} />
                                    <span>{dept.name}</span>
                                </div>
                                <div className="p-4 bg-white">
                                    <div className="flex flex-wrap gap-2">
                                        {dept.subDepts?.map((sub: string) => (
                                            <span key={sub} className="px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-600 text-[11px] rounded-lg font-medium">
                                                {sub}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ))
                    ) : (
                        <p className="text-center py-8 text-slate-400 text-sm">ไม่พบข้อมูลหน่วยงาน</p>
                    )}
                </div>
            </div>

            {/* Document Types reference */}
            <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="text-sm font-semibold text-slate-800 mb-4 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-500" /> สรุประบบเอกสาร
                </h2>
                <div className="grid grid-cols-2 gap-2">
                    {[
                        { icon: "📁", label: "เอกสารโครงการ", desc: "ขอจัดทำโครงการใหม่" },
                        { icon: "💰", label: "ขออนุมัติเบิกเงิน", desc: "หนังสือขออนุมัติเบิกเงิน + รายการค่าใช้จ่าย" },
                        { icon: "🧾", label: "รายงานการใช้เงิน", desc: "รายงานหลังจัดกิจกรรม พร้อมคืนเงิน" },
                        { icon: "✉️", label: "หนังสือเชิญ", desc: "เชิญวิทยากรและผู้เข้าร่วม" },
                        { icon: "📤", label: "หนังสือภายนอก", desc: "ติดต่อหน่วยงานภายนอก" },
                        { icon: "📋", label: "หนังสือภายใน", desc: "บันทึกภายในองค์กร" },
                        { icon: "📢", label: "ประกาศ", desc: "ประกาศสมาคมพร้อมเลขที่" },
                        { icon: "📊", label: "รายงานผลโครงการ", desc: "รายงานปิดโครงการ" },
                    ].map(t => (
                        <div key={t.label} className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-100">
                            <span className="text-base flex-shrink-0 mt-0.5">{t.icon}</span>
                            <div>
                                <p className="text-xs font-semibold text-slate-700">{t.label}</p>
                                <p className="text-[10px] text-slate-400 mt-0.5">{t.desc}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

        </div>
    );
}
