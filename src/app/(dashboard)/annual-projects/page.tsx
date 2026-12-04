"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { toast } from "react-hot-toast";
import {
    CalendarDays, Users, Banknote, Target, ChevronRight, ChevronDown,
    CheckCircle2, Clock, Circle, XCircle, Eye, X, TrendingUp,
    BarChart3, Layers, Filter, Plus, Loader, Edit, Trash2, AlertCircle, UploadCloud,
    ClipboardList
} from "lucide-react";
import { cn } from "@/lib/utils";
import { annualPlanStatusLabels, annualPlanStatusStyles } from "@/lib/constants";
import { AnnualProject, AnnualPlan, Department } from "@/lib/types";
import { fetchAnnualPlans, createProject, fetchDepartments, updateProject, deleteProject, createProjectBulk, createDepartment, apiErrorMessage } from "@/lib/api";
import Papa from "papaparse";
import { useYear } from "@/context/YearContext";
import UserPicker from "@/components/UserPicker";
import { getDeptStyle } from "@/lib/dept-styles";

const quarterLabels = ["Q1 (ม.ค. – มี.ค.)", "Q2 (เม.ย. – มิ.ย.)", "Q3 (ก.ค. – ก.ย.)", "Q4 (ต.ค. – ธ.ค.)"];
const quarterColors = [
    "from-blue-500 to-cyan-500",
    "from-emerald-500 to-teal-500",
    "from-amber-500 to-orange-500",
    "from-purple-500 to-violet-500",
];

const statusIcons: Record<string, typeof CheckCircle2> = {
    planned: Circle,
    in_progress: Clock,
    completed: CheckCircle2,
    cancelled: XCircle,
};

const THAI_MONTHS_SHORT = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];
const PROJECT_TYPE_OPTIONS = [
    "ประชุม/สัมมนา",
    "โครงการต่อเนื่อง",
    "โครงการใหญ่",
    "กิจกรรมทั่วไป",
    "รายการออนไลน์",
    "สนับสนุนการดำเนินงานและจัดซื้อวัสดุ อุปกรณ์",
    "อื่น ๆ"
];

const formatMonths = (months: number[]) => {
    if (!months || months.length === 0) return "-";
    return months.sort((a, b) => a - b).map(m => THAI_MONTHS_SHORT[m - 1]).join(", ");
};

type ViewMode = "quarter" | "department" | "list";

export default function AnnualProjectsPage() {
    const { data: session } = useSession();
    const { selectedYear } = useYear();
    const userRole = (session?.user as any)?.role || "USER";
    const userPermissions: string[] = (session?.user as any)?.permissions || [];
    const isViewer = userRole !== "SUPER_ADMIN" && !userPermissions.includes('annual_projects.edit');
    const [plans, setPlans] = useState<AnnualPlan[]>([]);
    const [selectedPlanId, setSelectedPlanId] = useState("");
    const [viewMode, setViewMode] = useState<ViewMode>("quarter");
    const [filterDept, setFilterDept] = useState<string>("all");
    const [filterStatus, setFilterStatus] = useState<string>("all");
    const [filterMonth, setFilterMonth] = useState<string>("all");
    const [filterAnnouncement, setFilterAnnouncement] = useState<string>("all");
    const [sortBy, setSortBy] = useState<string>("name");
    const [selectedProject, setSelectedProject] = useState<AnnualProject | null>(null);
    const [expandedQuarters, setExpandedQuarters] = useState<number[]>([1, 2, 3, 4]);
    const [isLoading, setIsLoading] = useState(true);
    const [departments, setDepartments] = useState<Department[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const csvInputRef = useRef<HTMLInputElement>(null);

    const parseThaiMonths = (text: string): number[] => {
        if (!text) return [];
        if (text.includes("ทุกเดือน")) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
        const THAI_MONTHS_MAP: Record<string, number> = {
            'มกราคม': 1, 'ม.ค': 1,
            'กุมภาพันธ์': 2, 'ก.พ': 2,
            'มีนาคม': 3, 'มี.ค': 3,
            'เมษายน': 4, 'เม.ย': 4,
            'พฤษภาคม': 5, 'พ.ค': 5,
            'มิถุนายน': 6, 'มิ.ย': 6,
            'กรกฎาคม': 7, 'ก.ค': 7,
            'สิงหาคม': 8, 'ส.ค': 8,
            'กันยายน': 9, 'ก.ย': 9,
            'ตุลาคม': 10, 'ต.ค': 10,
            'พฤศจิกายน': 11, 'พ.ย': 11,
            'ธันวาคม': 12, 'ธ.ค': 12
        };
        const found = new Set<number>();
        for (const [key, val] of Object.entries(THAI_MONTHS_MAP)) {
            if (text.includes(key)) found.add(val);
        }
        return Array.from(found).sort((a, b) => a - b);
    };

    const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!selectedPlanId) {
            toast.error("กรุณาเลือกปีงบประมาณก่อนนำเข้า", { id: "csv-upload" });
            e.target.value = '';
            return;
        }

        toast.loading("กำลังอัปโหลดข้อมูล...", { id: "csv-upload" });
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const data = results.data as any[];
                if (data.length === 0) {
                    toast.error("ไม่พบข้อมูลในไฟล์ CSV", { id: "csv-upload" });
                    return;
                }

                try {
                    const currentPlan = plans.find(p => p.id === selectedPlanId);
                    const targetYear = currentPlan?.thaiYear || selectedYear || 2567;

                    // 1. Resolve unique department names from CSV
                    const uniqueDeptNames = Array.from(new Set(data.map(row => {
                        const dName = String(row['หน่วยงาน'] || row.department || "").trim();
                        return dName;
                    }).filter(Boolean)));

                    // 2. Automatically create missing departments for this plan's year
                    let currentDepts = [...departments];
                    for (const dName of uniqueDeptNames) {
                        const exists = currentDepts.some((d: any) => dName.includes(d.name) || d.name.includes(dName));
                        if (!exists) {
                            try {
                                const newDept = await createDepartment({ name: dName, order: currentDepts.length }, targetYear);
                                currentDepts.push(newDept);
                            } catch (err) {
                                console.error("Failed to auto-create department:", dName);
                            }
                        }
                    }
                    setDepartments(currentDepts);

                    // 3. Map data with resolved IDs
                    const filenameWithoutExtension = file.name.replace(/\.csv$/i, '');
                    const mappedData = data.map(row => {
                        // Normalize keys: trim spaces, remove quotes, strip invisible characters & BOM (\uFEFF)
                        const cleanRow: any = {};
                        Object.keys(row).forEach(k => {
                            const cleanKey = k.trim().replace(/^\uFEFF/, '');
                            cleanRow[cleanKey] = row[k];
                        });

                        const monthsStr = String(cleanRow['เดือน'] || cleanRow['ช่วงเดือนที่จัด'] || cleanRow.months || "");
                        let months = parseThaiMonths(monthsStr);

                        // If no specific month found, default to October (10) as first month of fiscal year or use raw numbers
                        if (months.length === 0) {
                            if (monthsStr) {
                                months = monthsStr.split(',').map(m => Number(m.trim())).filter(m => !isNaN(m) && m >= 1 && m <= 12);
                            }
                            if (months.length === 0) {
                                months = [10]; // Default fiscal year start month
                            }
                        }

                        const budgetStr = String(cleanRow['งบประมาณ'] || cleanRow['งบประมาณที่ต้องการ'] || cleanRow.budget || "0").replace(/,/g, '');
                        let budgetNum = Number(budgetStr);
                        if (isNaN(budgetNum) || budgetStr.trim() === '-') budgetNum = 0;

                        const quarter = months.length > 0 ? Math.ceil(Math.min(...months) / 3) : 1;

                        const deptStr = String(cleanRow['หน่วยงาน'] || cleanRow['สังกัด'] || cleanRow.department || "");
                        let foundDeptId = currentDepts.length > 0 ? currentDepts[0].id : "";
                        const match = currentDepts.find(d => deptStr.includes(d.name) || d.name.includes(deptStr));
                        if (match) foundDeptId = match.id;

                        if (!foundDeptId) return null;

                        const pNum = cleanRow['ที่'] || cleanRow['ลำดับ'] || cleanRow['ลำดับที่'] || cleanRow['เลขที่'] || cleanRow.projectNumber || "";
                        const announcement = cleanRow['เอกสารประกาศ'] || cleanRow['ประกาศ'] || filenameWithoutExtension;

                        return {
                            name: cleanRow['โครงการ'] || cleanRow['ชื่อโครงการ'] || cleanRow['รายการ/โครงการ/กิจกรรม'] || cleanRow.name,
                            departmentId: foundDeptId,
                            subDepartment: cleanRow['สังกัด'] || cleanRow['กลุ่มงาน'] || cleanRow.subDepartment || "",
                            projectType: cleanRow['ประเภทโครงการ'] || cleanRow.projectType || PROJECT_TYPE_OPTIONS[0],
                            lead: String(cleanRow['ผู้รับผิดชอบ'] || cleanRow.lead || "").trim(), // must be a system user's name (checked by the server)
                            budget: budgetNum,
                            quarter: quarter,
                            months: months,
                            isUnplanned: (cleanRow['นอกแผน'] || cleanRow.isUnplanned)?.toString().toLowerCase() === "true" || (cleanRow['นอกแผน'] || cleanRow.isUnplanned) === "1",
                            projectNumber: pNum ? String(pNum).trim() : null,
                            announcementDoc: announcement ? String(announcement).trim() : null
                        };
                    }).filter(r => r && r.name);

                    if (mappedData.length === 0) {
                        toast.error("รูปแบบข้อมูลในไฟล์ CSV ไม่ถูกต้อง หรือไม่พบหน่วยงาน", { id: "csv-upload" });
                        return;
                    }

                    await createProjectBulk({ projects: mappedData, annualPlanId: selectedPlanId });
                    toast.success(`นำเข้าข้อมูลสำเร็จ ${mappedData.length} โครงการ`, { id: "csv-upload" });
                    refreshData();
                } catch (err) {
                    console.error("CSV Upload Error:", err);
                    toast.error(apiErrorMessage(err, "เกิดข้อผิดพลาดในการนำเข้าโครงการ"), { id: "csv-upload", duration: 8000 });
                }
            },
            error: () => toast.error("ไม่สามารถอ่านไฟล์ CSV ได้", { id: "csv-upload" })
        });

        e.target.value = '';
    };

    const refreshData = () => {
        setIsLoading(true);
        console.log("[DEBUG] Starting refreshData...");

        // Find the current plan's year for department filtering
        const currentPlan = plans.find(p => p.id === selectedPlanId);
        const targetYear = currentPlan?.thaiYear || selectedYear || 2567;

        Promise.all([fetchAnnualPlans(), fetchDepartments(targetYear, undefined, true)])
            .then(([plansData, deptsData]) => {
                const plansArr = Array.isArray(plansData) ? plansData : [];
                const deptsArr = Array.isArray(deptsData) ? deptsData : [];

                console.log("[DEBUG] Data received:", { plansCount: plansArr.length, deptsCount: deptsArr.length });

                const mapped: AnnualPlan[] = plansArr.map((p: any) => ({
                    id: p.id,
                    thaiYear: p.thaiYear,
                    label: p.label,
                    totalBudget: p.totalBudget,
                    totalUsed: p.totalUsed,
                    projects: (p.projects || []).map((proj: any) => ({
                        id: proj.id,
                        name: proj.name,
                        department: proj.department?.name || "",
                        quarter: (proj.quarter || 1) as 1 | 2 | 3 | 4,
                        budget: proj.budget || 0,
                        budgetUsed: proj.budgetUsed || 0,
                        status: proj.status || "planned",
                        lead: proj.lead || "",
                        projectType: proj.projectType || PROJECT_TYPE_OPTIONS[0],
                        subDepartment: proj.subDepartment || "",
                        startDate: proj.startDate || "",
                        endDate: proj.endDate || "",
                        description: proj.description || "",
                        participantTarget: proj.targetPax,
                        participantActual: proj.actualPax,
                        months: proj.months || [],
                        completedMonths: proj.completedMonths || [],
                        isStarted: proj.isStarted || false,
                        isUnplanned: proj.isUnplanned || false,
                        actualBudgetExternal: proj.actualBudgetExternal || 0,
                        kpi: proj.kpi || "",
                        targetPax: proj.targetPax || 0,
                        actualPax: proj.actualPax || 0,
                        actualDate: proj.actualDate || "",
                    })),
                }));
                console.log("[DEBUG] Mapped plans:", mapped);
                const filtered = mapped.filter(p => !selectedYear || p.thaiYear === selectedYear);
                setPlans(filtered);
                setDepartments(deptsArr);

                if (filtered.length > 0) {
                    setSelectedPlanId(prev => {
                        const exists = filtered.some(p => p.id === prev);
                        return exists ? prev : filtered[0].id;
                    });
                } else {
                    setSelectedPlanId("");
                }
            })
            .catch((err) => {
                console.error("[DEBUG] Fetch error:", err);
                toast.error("ไม่สามารถโหลดข้อมูลได้");
            })
            .finally(() => {
                setIsLoading(false);
            });
    };

    useEffect(() => {
        if (selectedYear) {
            refreshData();
        }
    }, [selectedYear]);

    const [showAddProject, setShowAddProject] = useState(false);
    const [editingProject, setEditingProject] = useState<AnnualProject | null>(null);
    const [addFormData, setAddFormData] = useState({
        name: "",
        department: "", // Will be set to department NAME for UI logic
        departmentId: "", // Will be set to UUID
        subDepartment: "",
        projectType: PROJECT_TYPE_OPTIONS[0],
        lead: "",
        budget: 0,
        quarter: 1,
        months: [] as number[],
        projectNumber: "",
        announcementDoc: ""
    });

    const openAddProjectModal = (defaults?: Partial<typeof addFormData>) => {
        if (defaults) {
            setAddFormData(prev => ({ ...prev, ...defaults }));
        } else {
            setAddFormData({
                name: "",
                department: departments.length > 0 ? departments[0].name : "",
                departmentId: departments.length > 0 ? departments[0].id : "",
                subDepartment: (departments.length > 0 && departments[0].subDepts.length > 0) ? departments[0].subDepts[0] : "",
                projectType: PROJECT_TYPE_OPTIONS[0],
                lead: "",
                budget: 0,
                quarter: 1,
                months: [] as number[],
                projectNumber: "",
                announcementDoc: ""
            });
        }
        setShowAddProject(true);
    };

    // Initialize form with first department when loaded
    useEffect(() => {
        if (departments.length > 0 && !addFormData.departmentId && !editingProject) {
            setAddFormData(prev => ({
                ...prev,
                department: departments[0].name,
                departmentId: departments[0].id,
                subDepartment: departments[0].subDepts[0] || ""
            }));
        }
    }, [departments, editingProject]);

    const toggleMonth = (m: number) => {
        setAddFormData(prev => {
            const newMonths = prev.months.includes(m)
                ? prev.months.filter(x => x !== m)
                : [...prev.months, m].sort((a, b) => a - b);

            return { ...prev, months: newMonths };
        });
    };

    const handleQuarterChange = (q: number) => {
        setAddFormData(prev => ({
            ...prev,
            quarter: q as 1 | 2 | 3 | 4
        }));
    };

    // Removed showAddYear state as it moved to /settings/years

    const handleAddProject = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!selectedPlanId) {
            toast.error("กรุณาเลือกหรือสร้างปีงบประมาณก่อน");
            return;
        }

        if (!addFormData.name.trim() || !addFormData.projectType.trim() || !addFormData.lead.trim()) {
            toast.error("กรุณากรอกข้อมูลให้ครบถ้วน");
            return;
        }

        if (addFormData.budget <= 0) {
            toast.error("กรุณากรอกงบประมาณที่มากกว่า 0");
            return;
        }

        if (addFormData.months.length === 0) {
            toast.error("กรุณาเลือกอย่างน้อย 1 เดือน");
            return;
        }

        const dept = departments.find(d => d.name === addFormData.department);
        if (!dept) {
            toast.error(`ไม่พบข้อมูลหน่วยงาน: ${addFormData.department}`);
            return;
        }

        setIsSubmitting(true);
        try {
            if (editingProject) {
                await updateProject(editingProject.id, {
                    name: addFormData.name,
                    departmentId: dept.id,
                    subDepartment: addFormData.subDepartment,
                    projectType: addFormData.projectType,
                    lead: addFormData.lead,
                    budget: addFormData.budget,
                    quarter: addFormData.months.length > 0 ? Math.ceil(Math.min(...addFormData.months) / 3) : 1,
                    months: addFormData.months,
                    projectNumber: addFormData.projectNumber || undefined,
                    announcementDoc: addFormData.announcementDoc || undefined
                });
                toast.success("อัปเดตโครงการสำเร็จ");
            } else {
                await createProject({
                    name: addFormData.name,
                    departmentId: dept.id,
                    subDepartment: addFormData.subDepartment,
                    projectType: addFormData.projectType,
                    lead: addFormData.lead,
                    budget: addFormData.budget,
                    quarter: addFormData.months.length > 0 ? Math.ceil(Math.min(...addFormData.months) / 3) : 1,
                    annualPlanId: selectedPlanId,
                    thaiYear: selectedYear || 2569,
                    months: addFormData.months,
                    projectNumber: addFormData.projectNumber || undefined,
                    announcementDoc: addFormData.announcementDoc || undefined
                });
                toast.success("บันทึกโครงการสำเร็จ");
            }

            setShowAddProject(false);
            setEditingProject(null);
            setAddFormData({
                name: "",
                department: departments.length > 0 ? departments[0].name : "",
                departmentId: departments.length > 0 ? departments[0].id : "",
                subDepartment: (departments.length > 0 && departments[0].subDepts.length > 0) ? departments[0].subDepts[0] : "",
                projectType: PROJECT_TYPE_OPTIONS[0],
                lead: "",
                budget: 0,
                quarter: 1,
                months: [],
                projectNumber: "",
                announcementDoc: ""
            });
            refreshData();
        } catch (error) {
            console.error("Save project error:", error);
            toast.error(apiErrorMessage(error, "ไม่สามารถบันทึกข้อมูลได้"));
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleDeleteProject = async (id: string, name: string) => {
        if (!confirm(`คุณต้องการลบโครงการ "${name}" ใช่หรือไม่?`)) return;

        try {
            await deleteProject(id);
            toast.success("ลบโครงการสำเร็จ");
            setSelectedProject(null);
            refreshData();
        } catch (error) {
            console.error("Delete project error:", error);
            toast.error("ไม่สามารถลบโครงการได้");
        }
    };

    // Removed handleDeleteYear logic

    const handleEditClick = (p: AnnualProject) => {
        const deptObj = departments.find(d => d.name === p.department);
        setEditingProject(p);
        setAddFormData({
            name: p.name,
            department: p.department,
            departmentId: deptObj?.id || "",
            subDepartment: p.subDepartment || "",
            projectType: p.projectType,
            lead: p.lead,
            budget: p.budget,
            quarter: p.quarter,
            months: p.months,
            projectNumber: p.projectNumber || "",
            announcementDoc: p.announcementDoc || ""
        });
        setShowAddProject(true);
    };

    // Removed handleAddYear logic

    const announcementOptions = useMemo(() => {
        let currentPlan = plans.find(p => p.id === selectedPlanId);
        if (!currentPlan && plans.length > 0) {
            currentPlan = plans[0];
        }
        if (!currentPlan) return [];
        const docs = currentPlan.projects
            .map(p => p.announcementDoc)
            .filter(Boolean) as string[];
        return Array.from(new Set(docs)).sort();
    }, [plans, selectedPlanId]);

    const filteredProjects = useMemo(() => {
        let currentPlan = plans.find(p => p.id === selectedPlanId);
        if (!currentPlan && plans.length > 0) {
            currentPlan = plans[0];
        }

        if (!currentPlan) return [];

        const activeAnnouncement = sortBy.startsWith("announcement:") ? sortBy.substring("announcement:".length) : "all";

        let result = currentPlan.projects.filter(p => {
            if (filterDept !== "all" && p.department !== filterDept) return false;
            if (filterStatus !== "all" && p.status !== filterStatus) return false;
            if (filterMonth !== "all" && !p.months.includes(parseInt(filterMonth))) return false;
            if (activeAnnouncement !== "all" && p.announcementDoc !== activeAnnouncement) return false;
            return true;
        });

        // Sorting
        result.sort((a, b) => {
            // When a specific CSV is selected OR 'project_number' sorting is chosen
            if (sortBy.startsWith("announcement:") || sortBy === "project_number") {
                const parseNum = (s: string) => {
                    const parts = s.split('.').map(Number);
                    return parts.every(n => !isNaN(n)) ? parts : [9999];
                };
                const numA = parseNum(a.projectNumber || "");
                const numB = parseNum(b.projectNumber || "");
                for (let i = 0; i < Math.max(numA.length, numB.length); i++) {
                    const valA = numA[i] !== undefined ? numA[i] : -1;
                    const valB = numB[i] !== undefined ? numB[i] : -1;
                    if (valA !== valB) return valA - valB;
                }
                return (a.projectNumber || "").localeCompare(b.projectNumber || "");
            }

            // Standard Sorting options
            if (sortBy === "name") return (a.name || "").localeCompare(b.name || "");
            if (sortBy === "budget_high") return b.budget - a.budget;
            if (sortBy === "budget_low") return a.budget - b.budget;
            if (sortBy === "month") {
                const minA = a.months.length > 0 ? Math.min(...a.months) : 99;
                const minB = b.months.length > 0 ? Math.min(...b.months) : 99;
                return minA - minB;
            }
            if (sortBy === "dept") return (a.department || "").localeCompare(b.department || "");
            return 0;
        });

        return result;
    }, [plans, selectedPlanId, filterDept, filterStatus, filterMonth, sortBy]);

    const stats = useMemo(() => {
        let currentPlan = plans.find(p => p.id === selectedPlanId);
        if (!currentPlan && plans.length > 0) {
            currentPlan = plans[0];
        }

        if (!currentPlan) return { total: 0, completed: 0, inProgress: 0, planned: 0, unplannedCount: 0, plannedProjectsCount: 0, usedPercent: 0 };
        const total = currentPlan.projects.length;
        const completed = currentPlan.projects.filter(p => p.status === "completed").length;
        const waitingSummary = currentPlan.projects.filter(p => p.status === "waiting_summary").length;
        const inProgress = currentPlan.projects.filter(p => p.status === "in_progress").length;
        const plannedInPlanCount = currentPlan.projects.filter(p => !p.isUnplanned && p.status === "planned").length;
        const unplannedCount = currentPlan.projects.filter(p => p.isUnplanned).length;
        const plannedProjectsCount = total - unplannedCount;
        const plannedBudgetSum = currentPlan.projects.filter(p => !p.isUnplanned).reduce((sum, p) => sum + (p.budget || 0), 0);
        const usedPercent = currentPlan.totalBudget > 0 ? Math.round((currentPlan.totalUsed / currentPlan.totalBudget) * 100) : 0;
        return { total, completed, waitingSummary, inProgress, planned: plannedInPlanCount, unplannedCount, plannedProjectsCount, usedPercent, plannedBudgetSum };
    }, [plans, selectedPlanId]);

    const deptStats = useMemo(() => {
        const result: Record<string, { count: number, budget: number, used: number }> = {};
        departments.forEach(d => {
            result[d.name] = { count: 0, budget: 0, used: 0 };
        });

        let currentPlan = plans.find(p => p.id === selectedPlanId);
        if (!currentPlan && plans.length > 0) currentPlan = plans[0];

        if (currentPlan) {
            currentPlan.projects.forEach(p => {
                if (result[p.department]) {
                    result[p.department].count++;
                    result[p.department].budget += p.budget;
                    result[p.department].used += (p.budgetUsed + (p.actualBudgetExternal || 0));
                }
            });
        }
        return result;
    }, [plans, selectedPlanId]);

    const byQuarter = useMemo(() => {
        const groups: Record<number, AnnualProject[]> = { 1: [], 2: [], 3: [], 4: [] };
        filteredProjects.forEach(p => {
            const currentQuarters = new Set<number>();
            if (p.months && p.months.length > 0) {
                p.months.forEach(m => {
                    if (m >= 1 && m <= 3) currentQuarters.add(1);
                    else if (m >= 4 && m <= 6) currentQuarters.add(2);
                    else if (m >= 7 && m <= 9) currentQuarters.add(3);
                    else if (m >= 10 && m <= 12) currentQuarters.add(4);
                });
            } else {
                currentQuarters.add(p.quarter);
            }
            currentQuarters.forEach(q => groups[q].push(p));
        });
        return groups;
    }, [filteredProjects]);

    const byDept = useMemo(() => {
        const groups: Record<string, AnnualProject[]> = {};
        departments.forEach(d => { groups[d.name] = []; });
        filteredProjects.forEach(p => {
            if (!groups[p.department]) groups[p.department] = [];
            groups[p.department].push(p);
        });
        return groups;
    }, [filteredProjects]);

    const toggleQuarter = (q: number) => {
        setExpandedQuarters(prev =>
            prev.includes(q) ? prev.filter(x => x !== q) : [...prev, q]
        );
    };

    if (isLoading) return (
        <div className="flex flex-col items-center justify-center min-h-[400px] text-slate-500">
            <Loader className="w-8 h-8 animate-spin text-blue-500 mb-4" />
            <p>กำลังโหลดข้อมูลแผนงาน...</p>
        </div>
    );

    const plan = plans.find(p => p.id === selectedPlanId) || (plans.length > 0 ? plans[0] : null);

    return (
        <div className="animate-fade-in relative pb-12">
            {plans.length === 0 ? (
                <div className="flex flex-col items-center justify-center min-h-[450px] text-slate-500 py-12 px-4 text-center">
                    <div className="relative mb-8">
                        <div className="absolute inset-0 bg-blue-500/10 blur-[60px] rounded-full" />
                        <div className="relative h-24 w-24 bg-gradient-to-br from-blue-50 to-white rounded-[2rem] border border-blue-100 flex items-center justify-center shadow-xl shadow-blue-900/5 transition-transform hover:scale-105 duration-500">
                            <Layers className="w-10 h-10 text-blue-500" />
                        </div>
                        <div className="absolute -bottom-2 -right-2 h-10 w-10 bg-white rounded-2xl shadow-lg border border-slate-100 flex items-center justify-center animate-bounce">
                            <Plus className="w-5 h-5 text-blue-600" />
                        </div>
                    </div>
                    <h3 className="text-2xl font-extrabold text-slate-900 mb-3 tracking-tight">ยังไม่มีแผนงานประจำปี</h3>
                    <p className="text-sm text-slate-500 mb-10 max-w-xs leading-relaxed font-medium">
                        ดูเหมือนว่าคุณยังไม่ได้เพิ่มแผนงานประจำปีใดๆ เริ่มต้นจัดระเบียบโครงการโดยการเพิ่มปีงบประมาณแรก
                    </p>
                    {!isViewer && (
                        <Link
                            href="/settings/years"
                            className="group relative inline-flex items-center gap-3 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white px-8 py-4 rounded-2xl text-sm font-bold transition-all shadow-xl shadow-blue-500/25 active:scale-95 overflow-hidden"
                        >
                            <div className="absolute inset-0 bg-white/20 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 skew-x-12" />
                            <Plus className="w-5 h-5" />
                            ไปที่การจัดการปีงบประมาณ
                        </Link>
                    )}
                </div>
            ) : (
                <div className="space-y-6 animate-fade-in-up">
                    {/* Phone view (matches the approved redesign) */}
                    <div className="m2 md:hidden">
                        <div className="stack" style={{ gap: 2 }}>
                            <div className="h1" style={{ fontSize: 22 }}>แผนงานโครงการประจำปี</div>
                            <div className="sm t3">บริหารจัดการงบประมาณและติดตามความคืบหน้าโครงการทั้งหมดแยกตามปีงบประมาณ</div>
                        </div>
                        <div className="chips">
                            {plans.map(p => <button type="button" key={p.id} className={cn('chip', (selectedPlanId === p.id || (!selectedPlanId && plans[0]?.id === p.id)) && 'on')} onClick={() => setSelectedPlanId(p.id)}>ปี {p.thaiYear}</button>)}
                        </div>
                        <div className="card stack" style={{ gap: 6 }}>
                            <div className="sec"><span className="sm t2">งบประมาณที่ใช้ไป</span><span className={cn('badge', stats.usedPercent > 85 ? 'bad' : 'gray')}>ใช้ไป {stats.usedPercent}%</span></div>
                            <div><b className="num" style={{ fontSize: 22 }}>฿{(plan?.totalUsed ?? 0).toLocaleString()}</b> <span className="sm t3">/ ฿{(plan?.totalBudget ?? 0).toLocaleString()}</span></div>
                            <div className="bar2"><i style={{ width: `${Math.min(stats.usedPercent, 100)}%` }} /></div>
                            <div className="xs t3">งบตามแผน ฿{(stats.plannedBudgetSum ?? 0).toLocaleString()} · คงเหลือ ฿{Math.max((plan?.totalBudget ?? 0) - (plan?.totalUsed ?? 0), 0).toLocaleString()}</div>
                        </div>
                        {!isViewer && (
                            <>
                                <button type="button" className="btn" onClick={() => openAddProjectModal()}><Plus className="i m" />เพิ่มโครงการ</button>
                                <div className="hs">
                                    <input id="annual-csv-mobile" type="file" accept=".csv" className="hidden" onChange={handleCsvUpload} />
                                    <label htmlFor="annual-csv-mobile" className="btn ghost sm grow" style={{ cursor: 'pointer' }}><UploadCloud className="i s" />นำเข้า CSV</label>
                                </div>
                            </>
                        )}
                        <div className="card stack" style={{ gap: 6 }}>
                            <div className="sec"><span className="sm t2">โครงการ {stats.total} · ตามแผน {stats.plannedProjectsCount} · นอกแผน {stats.unplannedCount}</span><b className="num">{stats.total ? Math.round(stats.completed / stats.total * 100) : 0}%</b></div>
                            <div className="bar2"><i style={{ width: `${stats.total ? Math.round(stats.completed / stats.total * 100) : 0}%` }} /></div>
                            <div className="xs t3">เสร็จแล้ว {stats.completed}/{stats.total} · กำลังทำ {stats.inProgress} · รอสรุปผล {stats.waitingSummary ?? 0} · ยังไม่เริ่ม {stats.planned}</div>
                        </div>
                        <div className="chips">
                            {([['all', 'ทั้งหมด'], ['planned', 'ยังไม่เริ่ม'], ['in_progress', 'กำลังทำ'], ['waiting_summary', 'รอสรุปผล'], ['completed', 'เสร็จ']] as const).map(([v, label]) => (
                                <button type="button" key={v} className={cn('chip', filterStatus === v && 'on')} onClick={() => setFilterStatus(v)}>{label}</button>
                            ))}
                        </div>
                        <div className="chips">
                            <button type="button" className={cn('chip', filterDept === 'all' && 'on')} onClick={() => setFilterDept('all')}>ทุกหน่วยงาน</button>
                            {departments.map(d => <button type="button" key={d.id} className={cn('chip', filterDept === d.name && 'on')} onClick={() => setFilterDept(d.name)}>{d.name}</button>)}
                        </div>
                        <div className="sm t3">พบ {filteredProjects.length} โครงการ</div>
                        {filteredProjects.length === 0 ? (
                            <div className="card sm t3" style={{ textAlign: 'center', padding: 24 }}>ไม่พบโครงการ</div>
                        ) : (
                            <div className="list">
                                {filteredProjects.map(p => {
                                    const st: Record<string, [string, string]> = { planned: ['ยังไม่เริ่ม', 'gray'], in_progress: ['กำลังทำ', 'warn'], waiting_summary: ['รอสรุปผล', 'bad'], completed: ['เสร็จ', 'ok'], cancelled: ['ยกเลิก', 'gray'] };
                                    const [label, kind] = st[p.status] || [p.status, 'gray'];
                                    return (
                                        <button type="button" key={p.id} className="item" style={{ width: '100%', textAlign: 'left', background: '#fff', border: 0, cursor: 'pointer', alignItems: 'flex-start' }} onClick={() => setSelectedProject(p)}>
                                            <span className="grow" style={{ display: 'block' }}>
                                                <span className="h3 sm" style={{ display: 'block' }}>{p.projectNumber ? `${p.projectNumber} ` : ''}{p.name}</span>
                                                <span className="xs t3" style={{ display: 'block' }}>{p.department} · {formatMonths([...p.months])} · งบ {p.budget.toLocaleString()}</span>
                                            </span>
                                            <span className={cn('badge', kind)}>{label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="hidden md:block space-y-6">
                    {/* Header Section */}
                    <div className="relative overflow-hidden rounded-[2.5rem] bg-[#0f172a] p-8 text-white shadow-2xl">
                        <div className="absolute top-0 right-0 w-1/2 h-full bg-gradient-to-l from-blue-600/20 to-transparent" />
                        <div className="absolute -top-24 -right-24 w-64 h-64 bg-blue-500/20 rounded-full blur-[80px]" />

                        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                            <div>
                                <div className="flex items-center gap-2 mb-2">
                                    <div className="h-6 w-1 bg-blue-500 rounded-full" />
                                    <span className="text-blue-400 text-xs font-bold uppercase tracking-[0.2em]">การวางแผน ฟิตยะตุลฮัก</span>
                                </div>
                                <h1 className="text-3xl font-extrabold tracking-tight mb-2">แผนงานโครงการประจำปี</h1>
                                <p className="text-slate-400 text-sm font-medium max-w-md">บริหารจัดการงบประมาณและติดตามความคืบหน้าโครงการทั้งหมดแยกตามปีงบประมาณ</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <div className="bg-white/5 backdrop-blur-md border border-white/10 p-1.5 rounded-2xl flex items-center gap-1">
                                    {plans.map(p => (
                                        <button
                                            key={p.id}
                                            onClick={() => setSelectedPlanId(p.id)}
                                            className={cn(
                                                "px-4 py-2 rounded-xl text-xs font-bold transition-all",
                                                selectedPlanId === p.id
                                                    ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                                                    : "text-slate-400 hover:text-white hover:bg-white/5"
                                            )}
                                        >
                                            ปี {p.thaiYear}
                                        </button>
                                    ))}
                                </div>
                                {!isViewer && (
                                    <>
                                        <input
                                            type="file"
                                            accept=".csv"
                                            className="hidden"
                                            ref={csvInputRef}
                                            onChange={handleCsvUpload}
                                        />
                                        <button
                                            onClick={() => csvInputRef.current?.click()}
                                            className="flex items-center gap-2 bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 px-5 py-2.5 rounded-2xl text-xs font-extrabold hover:bg-emerald-500/30 hover:text-emerald-300 transition-all shadow-xl active:scale-95"
                                        >
                                            <UploadCloud className="w-4 h-4" />
                                            นำเข้าโครงการ (CSV)
                                        </button>
                                        <button
                                            onClick={() => openAddProjectModal()}
                                            className="flex items-center gap-2 bg-white text-slate-900 px-5 py-2.5 rounded-2xl text-xs font-extrabold hover:bg-blue-50 transition-all shadow-xl shadow-white/5 active:scale-95"
                                        >
                                            <Plus className="w-4 h-4" />
                                            เพิ่มโครงการ พ.ศ. {plan?.thaiYear}
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Stats Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <div className="lg:col-span-2 grid grid-cols-2 gap-4">
                            {[
                                { label: "โครงการทั้งหมด", value: stats.total, icon: Layers, color: "text-slate-600", bg: "bg-slate-100", border: "border-slate-200" },
                                { label: "โครงการตามแผนงาน", value: stats.plannedProjectsCount, icon: Target, color: "text-blue-600", bg: "bg-blue-50", border: "border-blue-100/50" },
                                { label: "โครงการนอกแผนงาน", value: stats.unplannedCount, icon: AlertCircle, color: "text-orange-600", bg: "bg-orange-50", border: "border-orange-100/50" },
                                { label: "กำลังดำเนินการ", value: stats.inProgress, icon: Clock, color: "text-amber-600", bg: "bg-amber-50", border: "border-amber-100/50" },
                                { label: "รอสรุปผลดำเนินงาน", value: stats.waitingSummary, icon: ClipboardList, color: "text-rose-600", bg: "bg-rose-50", border: "border-rose-100/50" },
                                { label: "เสร็จสิ้น", value: stats.completed, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50", border: "border-emerald-100/50" },
                                { label: "แผนงานใหม่", value: stats.planned, icon: Circle, color: "text-indigo-600", bg: "bg-indigo-50", border: "border-indigo-100/50" },
                            ].map((s, idx) => (
                                <div key={idx} className={cn("bg-white p-5 rounded-[2rem] border shadow-sm transition-all hover:shadow-md hover:-translate-y-1 duration-300", s.border)}>
                                    <div className="flex items-center gap-4">
                                        <div className={cn("h-14 w-14 rounded-2xl flex items-center justify-center shadow-inner", s.bg)}>
                                            <s.icon className={cn("h-7 w-7", s.color)} />
                                        </div>
                                        <div>
                                            <p className="text-3xl font-black text-slate-900 leading-none mb-1">{s.value}</p>
                                            <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{s.label}</p>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between hover:shadow-md transition-all duration-300">
                            <div>
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-widest">ภาพรวมงบประมาณ</h3>
                                    <span className={cn(
                                        "px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider",
                                        stats.usedPercent > 85 ? "bg-rose-100 text-rose-600" : "bg-blue-100 text-blue-600"
                                    )}>
                                        ใช้ไป {stats.usedPercent}%
                                    </span>
                                </div>
                                <div className="space-y-4">
                                    <div className="flex items-end justify-between">
                                        <p className="text-2xl font-black text-slate-900">฿{plan?.totalUsed.toLocaleString()}</p>
                                        <p className="text-xs font-bold text-slate-400 mb-1">/ {plan?.totalBudget.toLocaleString()}</p>
                                    </div>
                                    <div className="relative h-3 w-full bg-slate-100 rounded-full overflow-hidden">
                                        <div
                                            className="absolute top-0 left-0 h-full bg-gradient-to-r from-blue-600 to-blue-400 rounded-full transition-all duration-1000 ease-out"
                                            style={{ width: `${stats.usedPercent}%` }}
                                        />
                                    </div>
                                </div>
                            </div>
                            <div className="mt-6 pt-4 border-t border-slate-50">
                                <div className="flex items-center gap-2">
                                    <div className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">งบประมาณที่ต้องการตามแผนงาน</p>
                                </div>
                                <p className="text-sm font-extrabold text-slate-700 mt-1">฿{(stats.plannedBudgetSum || 0).toLocaleString()}</p>
                            </div>
                        </div>
                    </div>

                    {/* Department Breakdown Summary */}
                    <div className="bg-white rounded-[2.5rem] border border-slate-100 p-8 shadow-sm">
                        <div className="flex items-center justify-between mb-6">
                            <div>
                                <h3 className="text-lg font-black text-slate-900">สรุปแยกตามหน่วยงาน</h3>
                                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-1">สัดส่วนโครงการและงบประมาณ</p>
                            </div>
                            <div className="h-10 w-10 rounded-2xl bg-blue-50 flex items-center justify-center">
                                <Users className="w-5 h-5 text-blue-600" />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
                            {departments.map(dept => {
                                const dStat = deptStats[dept.name] || { count: 0, budget: 0, used: 0 };
                                const percent = dStat.budget > 0 ? Math.round((dStat.used / dStat.budget) * 100) : 0;
                                const cfg = getDeptStyle(dept.name);

                                return (
                                    <div key={dept.id} className="relative group">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className={cn("px-2.5 py-1 rounded-lg text-[10px] font-black uppercase", cfg.bg, cfg.text)}>
                                                {dept.id.slice(0, 4).toUpperCase()}
                                            </span>
                                            <span className="text-xs font-bold text-slate-400">{dStat.count} โครงการ</span>
                                        </div>
                                        <p className="text-sm font-bold text-slate-800 mb-3 truncate" title={dept.name}>{dept.name}</p>

                                        <div className="space-y-1.5">
                                            <div className="flex justify-between text-[10px] font-bold">
                                                <span className="text-slate-400 uppercase">งบประมาณ</span>
                                                <span className="text-slate-700">฿{dStat.budget.toLocaleString()}</span>
                                            </div>
                                            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                                <div className={cn("h-full rounded-full transition-all duration-500", cfg.dot)} style={{ width: `${percent}%` }} />
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Controls & Views */}
                    <div className="space-y-6">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 bg-white/50 backdrop-blur-sm p-4 sm:p-6 rounded-[2.5rem] border border-slate-100 shadow-sm transition-all">
                            {/* View Switcher */}
                            <div className="flex bg-slate-100/50 p-1.5 rounded-[1.5rem] overflow-x-auto no-scrollbar max-w-full">
                                {([
                                    { id: "quarter", label: "ไตรมาส", icon: BarChart3 },
                                    { id: "department", label: "หน่วยงาน", icon: Users },
                                    { id: "list", label: "รายการ", icon: Layers },
                                ] as { id: ViewMode; label: string; icon: typeof BarChart3 }[]).map(v => (
                                    <button
                                        key={v.id}
                                        onClick={() => setViewMode(v.id)}
                                        className={cn(
                                            "flex-shrink-0 flex items-center justify-center gap-2 px-6 py-3 text-xs font-black rounded-[1.2rem] transition-all uppercase tracking-widest whitespace-nowrap",
                                            viewMode === v.id
                                                ? "bg-[#0f172a] text-white shadow-[0_8px_16px_-4px_rgba(15,23,42,0.25)] transform scale-[1.02]"
                                                : "text-slate-400 hover:text-slate-600 hover:bg-slate-200/50"
                                        )}
                                    >
                                        <v.icon className="w-4 h-4" />
                                        {v.label}
                                    </button>
                                ))}
                            </div>

                            <div className="flex items-center gap-3">
                                <div className="relative group">
                                    <select
                                        value={filterDept}
                                        onChange={e => setFilterDept(e.target.value)}
                                        className="appearance-none pl-10 pr-10 py-2.5 bg-white border border-slate-100 rounded-2xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 shadow-sm transition-all hover:border-slate-300"
                                    >
                                        <option value="all">ทุกหน่วยงาน</option>
                                        {departments.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                                    </select>
                                    <Users className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 transition-colors" />
                                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                                </div>
                                <div className="relative group">
                                    <select
                                        value={filterStatus}
                                        onChange={e => setFilterStatus(e.target.value)}
                                        className="appearance-none pl-10 pr-10 py-2.5 bg-white border border-slate-100 rounded-2xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 shadow-sm transition-all hover:border-slate-300"
                                    >
                                        <option value="all">ทุกสถานะ</option>
                                        {Object.entries(annualPlanStatusLabels).map(([k, v]) => (
                                            <option key={k} value={k}>{v}</option>
                                        ))}
                                    </select>
                                    <Filter className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 transition-colors" />
                                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                                </div>

                                <div className="relative group">
                                    <select
                                        value={filterMonth}
                                        onChange={e => setFilterMonth(e.target.value)}
                                        className="appearance-none pl-10 pr-10 py-2.5 bg-white border border-slate-100 rounded-2xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500/20 shadow-sm transition-all hover:border-slate-300"
                                    >
                                        <option value="all">ทุกเดือน</option>
                                        {THAI_MONTHS_SHORT.map((m, i) => (
                                            <option key={i} value={i + 1}>{m}</option>
                                        ))}
                                    </select>
                                    <CalendarDays className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 group-hover:text-blue-500 transition-colors" />
                                    <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                                </div>

                                {viewMode === "list" && (
                                    <div className="relative group">
                                        <select
                                            value={sortBy}
                                            onChange={e => setSortBy(e.target.value)}
                                            className="appearance-none pl-10 pr-10 py-2.5 bg-[#0f172a] text-white border border-slate-800 rounded-2xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500/20 shadow-xl transition-all cursor-pointer"
                                        >
                                            <optgroup label="รูปแบบการเรียงลำดับ" className="bg-[#0f172a] text-slate-400 font-bold text-[10px]">
                                                <option value="project_number" className="bg-[#0f172a] text-white">เรียงตามลำดับโครงการ</option>
                                                <option value="name" className="bg-[#0f172a] text-white">เรียงตามชื่อ</option>
                                                <option value="month" className="bg-[#0f172a] text-white">เรียงตามเดือน</option>
                                                <option value="dept" className="bg-[#0f172a] text-white">เรียงตามหน่วยงาน</option>
                                                <option value="budget_high" className="bg-[#0f172a] text-white">งบมากไปน้อย</option>
                                                <option value="budget_low" className="bg-[#0f172a] text-white">งบน้อยไปมาก</option>
                                            </optgroup>
                                            {announcementOptions.length > 0 && (
                                                <optgroup label="ตามเอกสารอัพโหลด" className="bg-[#0f172a] text-slate-400 font-bold text-[10px]">
                                                    {announcementOptions.map(doc => (
                                                        <option key={doc} value={`announcement:${doc}`} className="bg-[#0f172a] text-white">
                                                            ตามเอกสารอัพโหลด: {doc}
                                                        </option>
                                                    ))}
                                                </optgroup>
                                            )}
                                        </select>
                                        <TrendingUp className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-blue-400" />
                                        <ChevronDown className="absolute right-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Rendering Views */}
                        {viewMode === "quarter" && (
                            <div className="space-y-4">
                                {[1, 2, 3, 4].map(q => {
                                    const projects = byQuarter[q];
                                    const isExpanded = expandedQuarters.includes(q);
                                    const qBudget = projects.reduce((total, p) => {
                                        const projectTotalMonths = p.months?.length || 1;
                                        const avgMonthlyBudget = p.budget / projectTotalMonths;
                                        const monthsInThisQuarter = (p.months || []).filter(m => {
                                            if (q === 1) return m >= 1 && m <= 3;
                                            if (q === 2) return m >= 4 && m <= 6;
                                            if (q === 3) return m >= 7 && m <= 9;
                                            if (q === 4) return m >= 10 && m <= 12;
                                            return false;
                                        }).length || (p.quarter === q ? 1 : 0);
                                        return total + Math.round(avgMonthlyBudget * monthsInThisQuarter);
                                    }, 0);

                                    return (
                                        <div key={q} className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden shadow-sm hover:shadow-md transition-all duration-300">
                                            <div
                                                onClick={() => toggleQuarter(q)}
                                                className="w-full flex items-center justify-between px-6 py-5 hover:bg-slate-50/50 transition-colors cursor-pointer"
                                                role="button"
                                                tabIndex={0}
                                                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") toggleQuarter(q); }}
                                            >
                                                <div className="flex items-center gap-4">
                                                    <div className={cn("h-12 w-12 rounded-2xl bg-gradient-to-br flex items-center justify-center text-white font-extrabold text-sm shadow-lg", quarterColors[q - 1])}>
                                                        Q{q}
                                                    </div>
                                                    <div className="text-left">
                                                        <p className="text-sm font-black text-slate-900 uppercase tracking-wide">{quarterLabels[q - 1]}</p>
                                                        <p className="text-xs font-bold text-slate-400 mt-0.5">
                                                            {projects.length} โครงการ · งบประมาณ ฿{qBudget.toLocaleString()}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-4">
                                                    {!isViewer && (
                                                        <div
                                                            onClick={(e) => { e.stopPropagation(); openAddProjectModal({ quarter: q as 1 | 2 | 3 | 4 }); }}
                                                            className="h-8 w-8 flex items-center justify-center rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-600 hover:text-white transition-all duration-300 group/btn shadow-sm"
                                                        >
                                                            <Plus className="w-4 h-4 group-hover/btn:scale-110" />
                                                        </div>
                                                    )}
                                                    <ChevronDown className={cn("w-5 h-5 text-slate-300 transition-transform duration-500", isExpanded && "rotate-180 text-blue-500")} />
                                                </div>
                                            </div>
                                            {isExpanded && (
                                                <div className="divide-y divide-slate-50 border-t border-slate-50 animate-fade-in">
                                                    {projects.length > 0 ? (
                                                        projects.map(p => {
                                                            const projectTotalMonths = p.months?.length || 1;
                                                            const monthsInThisQuarter = (p.months || []).filter(m => {
                                                                if (q === 1) return m >= 1 && m <= 3;
                                                                if (q === 2) return m >= 4 && m <= 6;
                                                                if (q === 3) return m >= 7 && m <= 9;
                                                                if (q === 4) return m >= 10 && m <= 12;
                                                                return false;
                                                            });
                                                            return (
                                                                <ProjectRow
                                                                    key={p.id}
                                                                    project={p}
                                                                    onClick={() => setSelectedProject(p)}
                                                                    onEdit={handleEditClick}
                                                                    allocatedBudget={Math.round((p.budget / projectTotalMonths) * monthsInThisQuarter.length)}
                                                                    isViewer={isViewer}
                                                                    targetMonths={monthsInThisQuarter}
                                                                />
                                                            );
                                                        })
                                                    ) : (
                                                        <div className="py-12 text-center text-slate-400 text-xs font-bold uppercase tracking-widest">ยังไม่มีการเตรียมโครงการสำหรับไตรมาสนี้</div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {viewMode === "department" && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                {departments.map(dept => {
                                    const projects = byDept[dept.name] || [];
                                    const dc = getDeptStyle(dept.name);
                                    const deptBudget = projects.reduce((s, p) => s + p.budget, 0);
                                    return (
                                        <div key={dept.id} className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden shadow-sm hover:shadow-md transition-all duration-300">
                                            <div className="px-6 py-5 border-b border-slate-50 flex items-center justify-between bg-slate-50/30">
                                                <div className="flex items-center gap-3">
                                                    <div className={cn("h-3 w-3 rounded-full shadow-sm", dc.dot)} />
                                                    <div>
                                                        <p className="text-sm font-black text-slate-900">{dept.name}</p>
                                                        <p className="text-[11px] font-bold text-slate-400 mt-0.5">{projects.length} โครงการ · ฿{deptBudget.toLocaleString()}</p>
                                                    </div>
                                                </div>
                                                {!isViewer && (
                                                    <button
                                                        onClick={() => openAddProjectModal({ department: dept.name, departmentId: dept.id })}
                                                        className="h-8 w-8 flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-blue-600 hover:border-blue-200 transition-all shadow-sm"
                                                    >
                                                        <Plus className="w-4 h-4" />
                                                    </button>
                                                )}
                                            </div>
                                            <div className="divide-y divide-slate-50">
                                                {projects.length > 0 ? (
                                                    projects.map(p => (
                                                        <ProjectRow key={p.id} project={p} onClick={() => setSelectedProject(p)} onEdit={handleEditClick} showDept={false} isViewer={isViewer} />
                                                    ))
                                                ) : (
                                                    <div className="py-8 text-center text-[10px] font-bold text-slate-300 uppercase tracking-widest leading-loose">ยังไม่มีโครงการที่ลงทะเบียนในหน่วยงานนี้</div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {viewMode === "list" && (
                            <div className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden shadow-sm hover:shadow-md transition-all duration-300">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-100 bg-slate-50/50">
                                                <th className="text-center px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em] w-12">ที่</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">โครงการ</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">ช่วงเดือนที่จัด</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">หน่วยงาน</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">สังกัด</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">ประเภทโครงการ</th>
                                                <th className="text-right px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">งบประมาณ</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">ผู้รับผิดชอบ</th>
                                                <th className="text-left px-4 py-4 text-[10px] font-black text-slate-500 uppercase tracking-[0.1em]">สถานะ</th>
                                                <th className="px-4 py-4 w-12 text-center text-slate-300">#</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-50">
                                            {filteredProjects.length > 0 ? (
                                                filteredProjects.map((p, index) => {
                                                    const StatusIcon = statusIcons[p.status] || Circle;
                                                    return (
                                                        <tr key={p.id} className="hover:bg-slate-50/50 transition-colors group cursor-pointer" onClick={() => setSelectedProject(p)}>
                                                            <td className="px-4 py-4 text-center font-black text-slate-400 text-xs text-center border-r border-slate-50">
                                                                {p.projectNumber || (index + 1)}
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <p className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-2 text-sm leading-tight" title={p.name}>{p.name}</p>
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <div className="flex flex-wrap gap-1 max-w-[120px]">
                                                                    {p.months.map(m => (
                                                                        <span
                                                                            key={m}
                                                                            className={cn(
                                                                                "text-[9px] font-black px-1.5 py-0.5 rounded-md",
                                                                                p.completedMonths?.includes(m)
                                                                                    ? "bg-green-500 text-white shadow-sm"
                                                                                    : "bg-slate-50 text-slate-400 border border-slate-100"
                                                                            )}
                                                                        >
                                                                            {THAI_MONTHS_SHORT[m - 1]}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <span className="text-[10px] font-extrabold text-slate-500 bg-slate-100 px-2 py-1 rounded-md line-clamp-1" title={p.department}>{p.department}</span>
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <span className="text-[10px] font-bold text-slate-500 line-clamp-1" title={p.subDepartment}>{p.subDepartment || "-"}</span>
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <span className="text-[10px] font-bold text-slate-500 line-clamp-1" title={p.projectType}>{p.projectType || "-"}</span>
                                                            </td>
                                                            <td className="px-4 py-4 text-right font-black text-slate-700">
                                                                ฿{p.budget.toLocaleString()}
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <span className="text-[11px] font-black text-slate-600 line-clamp-1 text-left" title={p.lead}>{p.lead}</span>
                                                            </td>
                                                            <td className="px-4 py-4">
                                                                <span className={cn("inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-lg border transition-all",
                                                                    p.status === "in_progress" && p.months.length > 0 && p.months.every(m => p.completedMonths?.includes(m))
                                                                        ? "bg-green-100 text-green-700 border-green-200"
                                                                        : annualPlanStatusStyles[p.status]
                                                                )}>
                                                                    {p.status === "in_progress" && p.months.length > 0 && p.months.every(m => p.completedMonths?.includes(m)) ? (
                                                                        <>
                                                                            <CheckCircle2 className="w-3 h-3" />
                                                                            เสร็จสิ้น
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <StatusIcon className="w-3 h-3" />
                                                                            {annualPlanStatusLabels[p.status]}
                                                                        </>
                                                                    )}
                                                                </span>
                                                            </td>
                                                            <td className="px-4 py-4 w-12 text-center text-slate-300 group-hover:text-blue-400">
                                                                <Eye className="w-4 h-4 mx-auto" />
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            ) : (
                                                <tr>
                                                    <td colSpan={6} className="py-20 text-center text-slate-400 text-xs font-bold uppercase tracking-widest">ไม่พบข้อมุลที่ตรงกับการค้นหา</td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                    </div>
                </div>
            )}

            {/* Selected Project Modal */}
            {selectedProject && (
                <div className="fixed inset-0 bg-[#0f172a]/80 backdrop-blur-md z-[9999] flex items-center justify-center p-4 animate-in fade-in duration-300" onClick={() => setSelectedProject(null)}>
                    <div className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-300" onClick={e => e.stopPropagation()}>
                        <div className={cn("px-6 pt-4 pb-5 relative text-white", quarterColors[selectedProject.quarter - 1])}>
                            <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full -mr-12 -mt-12 blur-2xl" />
                            <div className="relative z-10 flex items-start justify-between">
                                <div className="flex-1">
                                    <span className="inline-block px-3 py-1 bg-white/20 backdrop-blur-md rounded-xl text-[10px] font-black uppercase tracking-widest">Q{selectedProject.quarter} · {quarterLabels[selectedProject.quarter - 1]}</span>
                                    <h2 className="text-xl font-black mt-2.5 leading-tight">{selectedProject.name}</h2>
                                    <div className="flex items-center gap-2 mt-1.5 opacity-80">
                                        <Users className="w-3.5 h-3.5" />
                                        <p className="text-sm font-bold uppercase tracking-wider">{selectedProject.department}</p>
                                    </div>
                                </div>
                                <button onClick={() => setSelectedProject(null)} className="h-10 w-10 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded-2xl transition-all">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 px-8 pt-6 pb-8 space-y-6 overflow-y-auto">
                            <div className="flex items-center justify-between">
                                <span className={cn("inline-flex items-center gap-2 text-xs font-black px-4 py-2 rounded-2xl border shadow-sm transition-all",
                                    selectedProject.status === "in_progress" && selectedProject.months.length > 0 && selectedProject.months.every(m => selectedProject.completedMonths?.includes(m))
                                        ? "bg-green-100 text-green-700 border-green-200"
                                        : annualPlanStatusStyles[selectedProject.status]
                                )}>
                                    {selectedProject.status === "in_progress" && selectedProject.months.length > 0 && selectedProject.months.every(m => selectedProject.completedMonths?.includes(m)) ? (
                                        <>
                                            <CheckCircle2 className="w-4 h-4" />
                                            ดำเนินการเสร็จสิ้น
                                        </>
                                    ) : (
                                        <>
                                            {(() => { const Icon = statusIcons[selectedProject.status]; return <Icon className="w-4 h-4" />; })()}
                                            {annualPlanStatusLabels[selectedProject.status]}
                                        </>
                                    )}
                                </span>
                                {!isViewer && (
                                    <div className="flex gap-2">
                                        <button
                                            onClick={() => { handleEditClick(selectedProject); setSelectedProject(null); }}
                                            className="h-10 px-4 bg-slate-50 border border-slate-100 rounded-xl text-xs font-bold text-blue-600 hover:bg-blue-50 transition-all"
                                        >
                                            แก้ไข
                                        </button>
                                        <button
                                            onClick={() => handleDeleteProject(selectedProject.id, selectedProject.name)}
                                            className="h-10 px-4 bg-rose-50 border border-rose-100 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-100 transition-all"
                                        >
                                            ลบ
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div className="space-y-4">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                    <div className="h-px flex-1 bg-slate-100" /> รายละเอียดโครงการ <div className="h-px flex-1 bg-slate-100" />
                                </div>
                                <p className="text-sm font-medium text-slate-700 leading-relaxed bg-slate-50 p-6 rounded-3xl border border-dashed border-slate-200">{selectedProject.description || "โครงการนี้ไม่มีรายละเอียดระบุไว้"}</p>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-slate-50/50 p-5 rounded-[2rem] border border-slate-100">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">งบประมาณที่ต้องการใช้(วงเงิน)</p>
                                    <p className="text-xl font-black text-slate-900">฿{selectedProject.budget.toLocaleString()}</p>
                                </div>
                                <div className="bg-slate-50/50 p-5 rounded-[2rem] border border-slate-100">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">รับผิดชอบ</p>
                                    <p className="text-xl font-black text-slate-900 truncate">{selectedProject.lead}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-emerald-50/50 p-5 rounded-[2rem] border border-emerald-100">
                                    <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-2">เป้าหมายผู้เข้าร่วม</p>
                                    <p className="text-xl font-black text-slate-900">{selectedProject.targetPax || 0} คน</p>
                                </div>
                                <div className="bg-emerald-50/50 p-5 rounded-[2rem] border border-emerald-100">
                                    <p className="text-[10px] font-black text-emerald-600 uppercase tracking-widest mb-2">ผู้เข้าร่วมจริง</p>
                                    <p className="text-xl font-black text-slate-900">{selectedProject.actualPax || 0} คน</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-2">
                                    <div className="h-px flex-1 bg-slate-100" /> ช่วงเวลาดำเนินงาน <div className="h-px flex-1 bg-slate-100" />
                                </div>
                                <div className="flex flex-wrap justify-center gap-2">
                                    {selectedProject.months.map(m => (
                                        <div
                                            key={m}
                                            className={cn(
                                                "px-4 py-2 rounded-[1.25rem] text-xs font-black transition-all border-2",
                                                selectedProject.completedMonths?.includes(m)
                                                    ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-500/20 scale-105"
                                                    : "bg-white border-slate-100 text-slate-400"
                                            )}
                                        >
                                            {THAI_MONTHS_SHORT[m - 1]}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <div className="flex justify-between text-[11px] font-black uppercase tracking-widest text-slate-500 mb-3">
                                    <span>งบประมาณที่ใช้จริง (รวมงบสมทบ)</span>
                                    <span>ใช้ไป {Math.round(((selectedProject.budgetUsed + (selectedProject.actualBudgetExternal || 0)) / (selectedProject.budget || 1)) * 100)}%</span>
                                </div>
                                <div className="relative h-4 w-full bg-slate-100 rounded-full overflow-hidden border border-white">
                                    <div
                                        className="absolute top-0 left-0 h-full bg-blue-600/90 rounded-full transition-all duration-1000 ease-out"
                                        style={{ width: `${Math.min(100, ((selectedProject.budgetUsed + (selectedProject.actualBudgetExternal || 0)) / (selectedProject.budget || 1)) * 100)}%` }}
                                    />
                                </div>
                                <div className="flex justify-between mt-2 px-1">
                                    <div className="space-y-0.5">
                                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">งบภายใน</p>
                                        <p className="text-xs font-black text-slate-700">฿{selectedProject.budgetUsed?.toLocaleString() || "0"}</p>
                                    </div>
                                    <div className="space-y-0.5 text-right">
                                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">งบสมทบภายนอก</p>
                                        <p className="text-xs font-black text-emerald-600">฿{selectedProject.actualBudgetExternal?.toLocaleString() || "0"}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modals for Add Project / Year */}
            {showAddProject && (
                <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-[#0f172a]/60 backdrop-blur-sm animate-in fade-in duration-300">
                    <div className="bg-white rounded-[2.5rem] w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
                        <div className="px-8 py-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/30">
                            <h3 className="text-xl font-black text-slate-900">{editingProject ? "แก้ไขโครงการ" : "เพิ่มโครงการประจำปีใหม่"}</h3>
                            <button onClick={() => setShowAddProject(false)} className="h-10 w-10 flex items-center justify-center rounded-2xl bg-white border border-slate-200 text-slate-400 hover:text-slate-900 transition-all"><X className="w-5 h-5" /></button>
                        </div>
                        <form onSubmit={handleAddProject} className="p-8 space-y-6 max-h-[70vh] overflow-y-auto">
                            <div className="space-y-6">
                                <div>
                                    <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">ชื่อโครงการ</label>
                                    <input
                                        required
                                        value={addFormData.name}
                                        onChange={e => setAddFormData({ ...addFormData, name: e.target.value })}
                                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold focus:bg-white focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 outline-none transition-all"
                                        placeholder="ระบุชื่อโครงการ..."
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">หน่วยงาน</label>
                                        <select
                                            value={addFormData.departmentId}
                                            onChange={e => {
                                                const dId = e.target.value;
                                                const dObj = departments.find(d => d.id === dId);
                                                setAddFormData({
                                                    ...addFormData,
                                                    departmentId: dId,
                                                    department: dObj?.name || "",
                                                    subDepartment: dObj?.subDepts[0] || ""
                                                });
                                            }}
                                            className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none cursor-pointer"
                                        >
                                            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">สังกัด</label>
                                        <select
                                            value={addFormData.subDepartment}
                                            onChange={e => setAddFormData({ ...addFormData, subDepartment: e.target.value })}
                                            className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none cursor-pointer"
                                        >
                                            {departments.find(d => d.id === addFormData.departmentId)?.subDepts.map(sd => (
                                                <option key={sd} value={sd}>{sd}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">ประเภทโครงการ</label>
                                    <select
                                        value={addFormData.projectType}
                                        onChange={e => setAddFormData({ ...addFormData, projectType: e.target.value })}
                                        className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none cursor-pointer"
                                    >
                                        {PROJECT_TYPE_OPTIONS.map(opt => (
                                            <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">งบประมาณจัดสรร (฿)</label>
                                        <input
                                            type="number"
                                            step="any"
                                            required
                                            value={addFormData.budget || ""}
                                            onChange={e => setAddFormData({ ...addFormData, budget: Number(e.target.value) || 0 })}
                                            className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none"
                                            placeholder="ระบุงบประมาณ..."
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">ผู้รับผิดชอบ</label>
                                        <UserPicker
                                            required
                                            year={selectedYear || undefined}
                                            value={addFormData.lead}
                                            onChange={lead => setAddFormData({ ...addFormData, lead })}
                                            unit={addFormData.department}
                                            subUnit={addFormData.subDepartment}
                                            inputClassName="py-3"
                                            placeholder="พิมพ์ค้นหาชื่อหัวหน้าโครงการ..."
                                        />
                                    </div>
                                </div>
                                {editingProject && (
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">ลำดับโครงการ (ที่)</label>
                                            <input
                                                value={addFormData.projectNumber}
                                                onChange={e => setAddFormData({ ...addFormData, projectNumber: e.target.value })}
                                                className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:bg-white focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all"
                                                placeholder="เช่น 4, 10, 2.1..."
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-2">เอกสารประกาศ</label>
                                            <input
                                                value={addFormData.announcementDoc}
                                                onChange={e => setAddFormData({ ...addFormData, announcementDoc: e.target.value })}
                                                className="w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3 text-sm font-bold outline-none focus:bg-white focus:ring-4 focus:ring-blue-500/5 focus:border-blue-500 transition-all"
                                                placeholder="ชื่อเอกสารประกาศ..."
                                            />
                                        </div>
                                    </div>
                                )}
                                <div>
                                    <label className="block text-[11px] font-black text-slate-500 uppercase tracking-widest mb-3 text-center">ระยะเวลาดำเนินงาน (เลือกได้หลายเดือน)</label>
                                    <div className="grid grid-cols-6 gap-2">
                                        {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                                            <button
                                                key={m}
                                                type="button"
                                                onClick={() => toggleMonth(m)}
                                                className={cn(
                                                    "h-10 rounded-full text-[13px] font-semibold transition-all border",
                                                    addFormData.months.includes(m) ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-500/20" : "bg-white border-slate-200 text-slate-600 hover:border-slate-200"
                                                )}
                                            >
                                                {THAI_MONTHS_SHORT[m - 1]}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="w-full py-4 bg-slate-900 text-white rounded-[1.5rem] font-bold text-sm shadow-xl shadow-slate-900/10 hover:bg-black transition-all active:scale-[0.98] mt-4 flex items-center justify-center gap-2"
                            >
                                {isSubmitting && <Loader className="w-4 h-4 animate-spin" />}
                                {editingProject ? "ยืนยันการแก้ไข" : "สร้างโครงการ"}
                            </button>
                        </form>
                    </div>
                </div>
            )}

        </div>
    );
}

/* ─── Premium Reusable Project Row ─── */
function ProjectRow({
    project: p,
    onClick,
    onEdit,
    showDept = true,
    allocatedBudget,
    isViewer,
    targetMonths
}: {
    project: AnnualProject;
    onClick: () => void;
    onEdit?: (p: AnnualProject) => void;
    showDept?: boolean;
    allocatedBudget?: number;
    isViewer?: boolean;
    targetMonths?: number[];
}) {
    const checkMonths = targetMonths && targetMonths.length > 0 ? targetMonths : p.months;
    const isReadyForComplete = p.status === "in_progress" && checkMonths.length > 0 && checkMonths.every(m => p.completedMonths?.includes(m));
    const dc = getDeptStyle(p.department);
    const StatusIcon = isReadyForComplete ? CheckCircle2 : (statusIcons[p.status] || Circle);
    const displayBudget = allocatedBudget ?? p.budget;
    const totalSpent = (p.budgetUsed || 0) + (p.actualBudgetExternal || 0);
    const pct = p.budget > 0 ? Math.round((totalSpent / p.budget) * 100) : 0;

    return (
        <div className="group relative">
            <div
                onClick={onClick}
                className="w-full flex items-center gap-6 px-6 py-4 hover:bg-slate-50/80 transition-all text-left relative z-10 cursor-pointer"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onClick(); }}
            >
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                        <p className="text-sm font-bold text-slate-800 truncate transition-colors group-hover:text-blue-600 group-hover:translate-x-1 duration-300">{p.name}</p>
                        {p.isUnplanned && (
                            <span className="shrink-0 text-[9px] font-black px-2 py-0.5 bg-orange-100 text-orange-700 border border-orange-200 rounded-md uppercase tracking-tight">โครงการนอกแผนงาน</span>
                        )}
                    </div>
                    <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        {showDept && (
                            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-lg border border-slate-100 bg-white shadow-sm">
                                <div className={cn("h-1.5 w-1.5 rounded-full", dc?.dot)} />
                                <span className="text-[10px] font-black text-slate-600 uppercase tracking-tighter">{p.department}</span>
                            </div>
                        )}
                        <div className="flex items-center gap-1.5 bg-blue-50/50 px-2.5 py-1 rounded-[10px] border border-blue-100/30 shadow-sm transition-all group-hover:bg-blue-50/80">
                            <CalendarDays className="w-3 h-3 text-blue-400/70" />
                            <div className="flex items-center gap-0.5 min-w-[60px]">
                                {checkMonths.length === 12 ? (
                                    <span className="text-[10px] font-black text-blue-600 uppercase tracking-tighter">ตลอดทั้งปี (12 เดือน)</span>
                                ) : checkMonths.length > 4 ? (
                                    <span className="text-[10px] font-black text-blue-600 uppercase tracking-tighter">
                                        {THAI_MONTHS_SHORT[checkMonths[0] - 1]} - {THAI_MONTHS_SHORT[checkMonths[checkMonths.length - 1] - 1]} ({checkMonths.length} เดือน)
                                    </span>
                                ) : (
                                    checkMonths.map((m, idx) => (
                                        <React.Fragment key={m}>
                                            <span
                                                className={cn(
                                                    "text-[9px] font-black px-1.5 py-0.5 rounded-md transition-all",
                                                    p.completedMonths?.includes(m)
                                                        ? "bg-blue-600 text-white shadow-sm ring-1 ring-blue-500/50"
                                                        : "text-slate-500 bg-slate-100/50"
                                                )}
                                            >
                                                {THAI_MONTHS_SHORT[m - 1]}
                                            </span>
                                            {idx < checkMonths.length - 1 && <span className="text-[8px] text-slate-300 mx-0.5">•</span>}
                                        </React.Fragment>
                                    ))
                                )}
                            </div>
                        </div>
                        <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 uppercase tracking-widest bg-slate-50 px-2 py-0.5 rounded-md">
                            <Users className="w-3 h-3" /> {p.lead}
                        </span>
                        {p.subDepartment && (
                            <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1 uppercase tracking-widest bg-slate-50 px-2 py-0.5 rounded-md">
                                <Layers className="w-3 h-3" /> {p.subDepartment}
                            </span>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-6 flex-shrink-0">
                    <div className="text-right hidden sm:block">
                        <p className="text-xs font-black text-slate-900 leading-none">฿{displayBudget.toLocaleString()}</p>
                        <div className="w-16 bg-slate-100 rounded-full h-1 mt-2.5 overflow-hidden">
                            <div
                                className={cn("h-full rounded-full transition-all duration-1000", pct >= 80 ? "bg-rose-500" : pct >= 50 ? "bg-amber-500" : "bg-blue-500")}
                                style={{ width: `${Math.min(100, pct)}%` }}
                            />
                        </div>
                    </div>
                    <span className={cn("hidden lg:inline-flex items-center gap-1.5 text-[9px] font-black px-2.5 py-1 rounded-xl border-2 uppercase tracking-widest shadow-sm transition-all",
                        isReadyForComplete
                            ? "bg-green-100 text-green-700 border-green-200"
                            : annualPlanStatusStyles[p.status]
                    )}>
                        {isReadyForComplete ? (
                            <>
                                <CheckCircle2 className="w-3 h-3" />
                                เสร็จสิ้น
                            </>
                        ) : (
                            <>
                                <StatusIcon className="w-3 h-3" />
                                {annualPlanStatusLabels[p.status]}
                            </>
                        )}
                    </span>
                    {!isViewer && (
                        <button
                            onClick={(e) => { e.stopPropagation(); onEdit?.(p); }}
                            className="p-2 text-slate-300 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all opacity-0 group-hover:opacity-100 translate-x-2 group-hover:translate-x-0"
                        >
                            <Edit className="w-4 h-4" />
                        </button>
                    )}
                    <ChevronRight className="w-5 h-5 text-slate-200 group-hover:text-blue-300 group-hover:translate-x-1 transition-all duration-300" />
                </div>
            </div>
            <div className="absolute left-0 top-0 bottom-0 w-1 bg-blue-500 scale-y-0 group-hover:scale-y-100 transition-transform duration-300" />
        </div>
    );
}
