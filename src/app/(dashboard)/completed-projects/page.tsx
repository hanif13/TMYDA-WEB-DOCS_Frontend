"use client";

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { FolderCheck, Calendar, Users, Banknote, Image as ImageIcon, Search, X, ChevronRight, Target, ClipboardCheck } from 'lucide-react';
import { fetchAnnualPlans, fetchDepartments, getMediaUrl } from '@/lib/api';
import { AnnualProject } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useYear } from '@/context/YearContext';

function CompletedProjectsContent() {
    const { selectedYear } = useYear();
    const searchParams = useSearchParams();
    const [projects, setProjects] = useState<AnnualProject[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedDept, setSelectedDept] = useState("");
    const [selectedSubDept, setSelectedSubDept] = useState("");
    const [selectedProject, setSelectedProject] = useState<AnnualProject | null>(null);
    const [dbDepartments, setDbDepartments] = useState<any[]>([]);
    const [fullScreenImage, setFullScreenImage] = useState<string | null>(null);

    useEffect(() => {
        const loadProjects = async () => {
            try {
                const [plans, depts] = await Promise.all([
                    fetchAnnualPlans(),
                    fetchDepartments()
                ]);
                setDbDepartments(depts || []);
                const allProjects = plans.flatMap((p: any) => p.projects || []);
                const completed = allProjects
                    .filter((p: any) => p.status === 'completed')
                    .map((p: any) => ({
                        id: p.id,
                        name: p.name,
                        department: p.department?.name || "",
                        budget: p.budget,
                        budgetUsed: p.budgetUsed,
                        status: p.status,
                        lead: p.lead,
                        projectType: p.projectType,
                        description: p.description || "",
                        summaryImages: p.summaryImages || [],
                        actualDate: p.actualDate,
                        actualBudget: p.actualBudget,
                        actualBudgetExternal: p.actualBudgetExternal,
                        targetPax: p.targetPax,
                        actualPax: p.actualPax,
                        kpi: p.kpi,
                        subDepartment: p.subDepartment || "",
                        thaiYear: plans.find((pl: any) => pl.id === p.annualPlanId)?.thaiYear
                    } as unknown as AnnualProject));
                setProjects(completed);
            } catch (error) {
                console.error("Error loading completed projects:", error);
            } finally {
                setLoading(false);
            }
        };
        loadProjects();
    }, []);

    useEffect(() => {
        if (!loading && projects.length > 0) {
            const projectId = searchParams.get('id');
            if (projectId) {
                const project = projects.find(p => p.id === projectId);
                if (project) {
                    setSelectedProject(project);
                }
            }
        }
    }, [loading, projects, searchParams]);

    useEffect(() => {
        if (selectedProject) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [selectedProject]);

    const filteredProjects = projects.filter(p => {
        const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            p.department.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesYear = selectedYear ? p.thaiYear === selectedYear : true;
        const matchesDept = selectedDept ? p.department === selectedDept : true;
        const matchesSubDept = selectedSubDept ? p.subDepartment === selectedSubDept : true;
        return matchesSearch && matchesYear && matchesDept && matchesSubDept;
    });

    const subDepartments = selectedDept 
        ? dbDepartments.find(d => d.name === selectedDept)?.subDepts || []
        : [];

    if (loading) {
        return (
            <div className="flex items-center justify-center h-[60vh]">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    return (
        <div className="p-6 max-w-7xl mx-auto space-y-8">
            {/* Phone view (matches the approved redesign) */}
            <div className="m2 md:hidden">
                <div className="stack" style={{ gap: 2 }}>
                    <div className="h1" style={{ fontSize: 22 }}>โครงการที่เสร็จสิ้น</div>
                    <div className="sm t3">สรุปผลการดำเนินงานและภาพบรรยากาศโครงการที่ปิดสมบูรณ์แล้ว</div>
                </div>
                <div className="field tx">
                    <svg className="i m" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" /></svg>
                    <input value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="ค้นหาชื่อโครงการ" className="grow" style={{ background: 'transparent', border: 0, outline: 0, minWidth: 0 }} />
                </div>
                <div className="chips">
                    <button type="button" className={`chip${selectedDept === '' ? ' on' : ''}`} onClick={() => { setSelectedDept(''); setSelectedSubDept(''); }}>ทุกหน่วยงาน</button>
                    {dbDepartments.map((d: any) => (
                        <button type="button" key={d.id} className={`chip${selectedDept === d.name ? ' on' : ''}`} onClick={() => { setSelectedDept(d.name); setSelectedSubDept(''); }}>{d.name}</button>
                    ))}
                </div>
                {selectedDept && subDepartments.length > 0 && (
                    <div className="chips">
                        <button type="button" className={`chip${selectedSubDept === '' ? ' on' : ''}`} onClick={() => setSelectedSubDept('')}>ทุกส่วนงาน</button>
                        {subDepartments.map((x: string) => (
                            <button type="button" key={x} className={`chip${selectedSubDept === x ? ' on' : ''}`} onClick={() => setSelectedSubDept(x)}>{x}</button>
                        ))}
                    </div>
                )}
                <div className="sm t3">พบ {filteredProjects.length} รายการ</div>
                {filteredProjects.length === 0 ? (
                    <div className="card sm t3" style={{ textAlign: 'center', padding: 28 }}>ไม่พบโครงการที่เสร็จสิ้น</div>
                ) : (
                    <div className="list">
                        {filteredProjects.map((project) => (
                            <button type="button" key={project.id} className="item" style={{ width: '100%', textAlign: 'left', background: '#fff', border: 0, cursor: 'pointer', alignItems: 'flex-start' }} onClick={() => setSelectedProject(project)}>
                                <div className="grow">
                                    <div className="h3 sm">{project.name}</div>
                                    <div className="xs t3">{project.department}{project.subDepartment ? ` · ${project.subDepartment}` : ''}</div>
                                    <div className="xs t3">จัด {project.actualDate || '-'} · ใช้งบ ฿{((project.actualBudget || project.budgetUsed || 0) + (project.actualBudgetExternal || 0)).toLocaleString()} · {project.lead || '-'}</div>
                                </div>
                                <span className="badge ok">ปี {project.thaiYear}</span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <div className="hidden md:block space-y-8">
            {/* Header section... */}
            <div className="flex flex-col gap-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
                            <FolderCheck className="w-8 h-8 text-purple-600" />
                            โครงการที่เสร็จสิ้น
                        </h1>
                        <p className="text-slate-500 mt-1 uppercase text-[10px] font-black tracking-widest leading-relaxed">
                            สรุปผลการดำเนินงานและภาพบรรยากาศโครงการที่ปิดสมบูรณ์แล้ว
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-white p-4 rounded-[2rem] border border-slate-100 shadow-sm">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input 
                            type="text" 
                            placeholder="ค้นหาชื่อโครงการ..." 
                            className="w-full pl-10 pr-4 py-2 bg-slate-50 border-none rounded-xl text-xs focus:ring-2 focus:ring-purple-500/20 outline-none transition-all"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>

                    <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-xl">
                        <Users className="w-4 h-4 text-slate-400" />
                        <select 
                            className="w-full bg-transparent text-xs font-bold text-slate-600 outline-none appearance-none"
                            value={selectedDept}
                            onChange={(e) => {
                                setSelectedDept(e.target.value);
                                setSelectedSubDept("");
                            }}
                        >
                            <option value="">ทุกหน่วยงาน</option>
                            {dbDepartments.map((d: any) => (
                                <option key={d.id} value={d.name}>{d.name}</option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 rounded-xl">
                        <Target className="w-4 h-4 text-slate-400" />
                        <select 
                            className="w-full bg-transparent text-xs font-bold text-slate-600 outline-none appearance-none disabled:opacity-50"
                            value={selectedSubDept}
                            onChange={(e) => setSelectedSubDept(e.target.value)}
                            disabled={!selectedDept}
                        >
                            <option value="">ทุกส่วนงาน/สังกัด</option>
                            {subDepartments.map((s: string) => (
                                <option key={s} value={s}>{s}</option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center justify-end px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                        พบ {filteredProjects.length} รายการ
                    </div>
                </div>
            </div>

            {/* Grid... */}
            {filteredProjects.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 bg-slate-50 rounded-[3rem] border-2 border-dashed border-slate-200">
                    <ImageIcon className="w-12 h-12 text-slate-300 mb-4" />
                    <p className="text-slate-400 font-medium italic">ไม่พบโครงการที่เสร็จสิ้น</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredProjects.map((project) => (
                        <div 
                            key={project.id} 
                            onClick={() => setSelectedProject(project)}
                            className="group bg-white rounded-3xl border border-slate-100 p-5 hover:shadow-xl hover:shadow-purple-500/5 hover:-translate-y-1 transition-all cursor-pointer relative overflow-hidden"
                        >
                            <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full -mr-12 -mt-12 transition-transform group-hover:scale-150" />
                            <div className="relative">
                                <div className="flex items-center justify-between mb-4">
                                    <span className="px-2.5 py-1 bg-purple-50 text-purple-600 text-[10px] font-black uppercase rounded-lg tracking-wider">
                                        YEAR {project.thaiYear}
                                    </span>
                                    <div className="flex items-center gap-1.5 text-slate-400">
                                        <ImageIcon className="w-3.5 h-3.5" />
                                        <span className="text-[10px] font-bold">{project.summaryImages?.length || 0}</span>
                                    </div>
                                </div>

                                <h2 className="text-sm font-bold text-slate-900 mb-2 group-hover:text-purple-600 transition-colors line-clamp-1">{project.name}</h2>
                                <p className="text-[10px] font-bold text-slate-400 uppercase mb-4 flex items-center gap-1.5">
                                    <Target className="w-3 h-3" /> {project.department} {project.subDepartment && ` • ${project.subDepartment}`}
                                </p>

                                <div className="grid grid-cols-2 gap-3 pt-4 border-t border-slate-50">
                                    <div className="space-y-1">
                                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider">วันที่จัด</p>
                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-700">
                                            <Calendar className="w-3 h-3 text-slate-400" />
                                            {project.actualDate || "-"}
                                        </div>
                                    </div>
                                    <div className="space-y-1 text-right">
                                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider">งบประมาณที่ใช้</p>
                                        <div className="flex items-center justify-end gap-1.5 text-[10px] font-black text-purple-700">
                                            <Banknote className="w-3 h-3" />
                                            ฿{((project.actualBudget || project.budgetUsed || 0) + (project.actualBudgetExternal || 0)).toLocaleString()}
                                        </div>
                                    </div>
                                </div>
                                
                                <div className="mt-4 flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                        <div className="w-5 h-5 rounded-full bg-slate-100 flex items-center justify-center">
                                            <Users className="w-3 h-3 text-slate-400" />
                                        </div>
                                        <span className="text-[10px] font-bold text-slate-500">{project.lead || "-"}</span>
                                    </div>
                                    <div className="w-6 h-6 rounded-full bg-purple-50 flex items-center justify-center group-hover:bg-purple-600 group-hover:text-white transition-all">
                                        <ChevronRight className="w-3 h-3" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            </div>

            {/* Modal */}
            {selectedProject && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center p-0 sm:p-4 animate-in fade-in duration-300">
                    <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-md" onClick={() => setSelectedProject(null)} />
                    <div className="relative w-full max-w-6xl bg-white rounded-none sm:rounded-[3rem] shadow-2xl overflow-hidden flex flex-col h-full sm:h-auto sm:max-h-[90vh] animate-in zoom-in-95 duration-300">
                        {/* Fixed Header/Close Button on Mobile */}
                        <div className="absolute top-4 right-4 z-50">
                            <button 
                                onClick={() => setSelectedProject(null)}
                                className="p-2.5 bg-slate-900/10 hover:bg-slate-900/20 backdrop-blur-md rounded-full text-slate-900 transition-all border border-black/5"
                            >
                                <X className="w-6 h-6" />
                            </button>
                        </div>

                        {/* Scrollable Content Container */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
                            <div className="flex flex-col md:flex-row min-h-full">
                                {/* Left Section: Details */}
                                <div className="flex-1 md:flex-initial md:w-1/3 p-6 sm:p-10 border-b md:border-b-0 md:border-r border-slate-50 bg-white">
                                    <div className="flex items-center gap-2 mb-6">
                                        <span className="px-3 py-1 bg-purple-100 text-purple-700 text-[10px] font-black uppercase rounded-lg tracking-wider">Year {selectedProject.thaiYear}</span>
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{selectedProject.department}</span>
                                    </div>
                                    <h2 className="text-2xl font-bold text-slate-900 mb-6 leading-tight">{selectedProject.name}</h2>
                                    <div className="space-y-6">
                                        <div className="p-6 bg-slate-50 rounded-[2rem] border border-slate-100">
                                            <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-4 flex items-center gap-2">
                                                <ClipboardCheck className="w-4 h-4" /> สรุปผลงาน
                                            </h4>
                                            <p className="text-[13px] font-medium text-slate-600 leading-relaxed whitespace-pre-line">{selectedProject.description || "ไม่มีข้อมูลสรุปผล"}</p>
                                        </div>
                                        <div className="grid grid-cols-1 gap-4">
                                            <div className="flex items-center gap-4 p-5 bg-purple-50 rounded-2xl border border-purple-100/50">
                                                <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-600">
                                                    <Calendar className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">วันที่จัดโครงการจริง</p>
                                                    <p className="text-sm font-bold text-slate-700">{selectedProject.actualDate || "-"}</p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-4 p-5 bg-blue-50 rounded-2xl border border-blue-100/50">
                                                <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
                                                    <Banknote className="w-5 h-5" />
                                                </div>
                                                <div>
                                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">งบประมาณที่ใช้รวม</p>
                                                    <p className="text-sm font-black text-slate-700">฿{((selectedProject.actualBudget || selectedProject.budgetUsed || 0) + (selectedProject.actualBudgetExternal || 0)).toLocaleString()}</p>
                                                </div>
                                            </div>
                                            {(selectedProject.targetPax || selectedProject.actualPax) && (
                                                <div className="flex items-center gap-4 p-5 bg-emerald-50 rounded-2xl border border-emerald-100/50">
                                                    <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                                                        <Users className="w-5 h-5" />
                                                    </div>
                                                    <div>
                                                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">จำนวนผู้เข้าร่วม</p>
                                                        <p className="text-sm font-bold text-slate-700">{selectedProject.actualPax || 0} / {selectedProject.targetPax || 0} คน</p>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Right Section: Gallery */}
                                <div className="flex-1 md:w-2/3 p-6 sm:p-10 bg-slate-50/50">
                                    <h3 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-8 flex items-center gap-2">
                                        <ImageIcon className="w-4 h-4" /> ภาพบรรยากาศโครงการ ({selectedProject.summaryImages?.length || 0})
                                    </h3>
                                    {selectedProject.summaryImages && selectedProject.summaryImages.length > 0 ? (
                                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-6">
                                            {selectedProject.summaryImages.map((img, idx) => (
                                                <div 
                                                    key={idx} 
                                                    onClick={() => setFullScreenImage(getMediaUrl(img))}
                                                    className="group/img aspect-square rounded-3xl overflow-hidden border-4 border-white shadow-md hover:shadow-2xl transition-all cursor-zoom-in relative"
                                                >
                                                    <img 
                                                        src={getMediaUrl(img)} 
                                                        alt={`${selectedProject.name} ${idx + 1}`} 
                                                        className="w-full h-full object-cover group-hover/img:scale-110 transition-transform duration-700" 
                                                    />
                                                    <div className="absolute inset-0 bg-slate-900/0 group-hover/img:bg-slate-900/40 transition-all flex items-center justify-center opacity-0 group-hover/img:opacity-100">
                                                        <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white scale-75 group-hover/img:scale-100 transition-transform duration-300">
                                                            <ImageIcon className="w-6 h-6" />
                                                        </div>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    ) : (
                                        <div className="h-60 flex flex-col items-center justify-center text-slate-300 bg-white/40 rounded-[2.5rem] border-4 border-dashed border-slate-200 p-8">
                                            <ImageIcon className="w-12 h-12 mb-4 opacity-20" />
                                            <p className="text-[10px] font-black uppercase tracking-[0.2em] italic opacity-50 text-center">ไม่พบภาพบรรยากาศในระบบ</p>
                                        </div>
                                    )}
                                    <div className="h-20" /> {/* Bottom spacer for mobile */}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Lightbox... */}
            {fullScreenImage && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/95 backdrop-blur-xl" onClick={() => setFullScreenImage(null)} />
                    <button onClick={() => setFullScreenImage(null)} className="absolute top-8 right-8 z-10 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-all border border-white/10"><X className="w-6 h-6" /></button>
                    <div className="relative w-full h-full flex items-center justify-center">
                        <img src={fullScreenImage} alt="Full Screen View" className="max-w-full max-h-full object-contain rounded-xl shadow-2xl" />
                    </div>
                </div>
            )}
        </div>
    );
}

export default function CompletedProjectsPage() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center h-[60vh]"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div></div>}>
            <CompletedProjectsContent />
        </Suspense>
    );
}
