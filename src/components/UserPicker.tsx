"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, UserRound, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DirectoryUser, fetchUserDirectory } from "@/lib/api";

// Searchable drop-down of system users. Only names in the list can be chosen (no free text);
// an old typed name that is not a user is shown as it is until someone picks a user instead.

const cache = new Map<string, Promise<DirectoryUser[]>>();
function loadDirectory(year?: number) {
    const key = String(year ?? "");
    if (!cache.has(key)) {
        const p = fetchUserDirectory(year).catch(err => { cache.delete(key); throw err; });
        cache.set(key, p);
    }
    return cache.get(key)!;
}

type Props = {
    value: string;
    onChange: (name: string) => void;
    year?: number;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
    className?: string;
    /** classes for the text box, so each form keeps its own look */
    inputClassName?: string;
    /** only people placed in this unit (and sub-unit, when given) in that year */
    unit?: string;
    subUnit?: string;
};

export default function UserPicker({ value, onChange, year, placeholder = "พิมพ์เพื่อค้นหาชื่อผู้ใช้งาน...", required, disabled, className, inputClassName, unit, subUnit }: Props) {
    const [users, setUsers] = useState<DirectoryUser[] | null>(null);
    const [error, setError] = useState(false);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [active, setActive] = useState(0);
    const [box, setBox] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
    const wrapRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const listId = useId();

    useEffect(() => {
        let alive = true;
        loadDirectory(year).then(u => { if (alive) { setUsers(u); setError(false); } }).catch(() => { if (alive) setError(true); });
        return () => { alive = false; };
    }, [year]);

    const current = value.trim();
    const scopeUnit = unit?.trim() || "";
    const scopeSub = scopeUnit ? subUnit?.trim() || "" : "";
    // people of the chosen unit / sub-unit only
    const inScope = useMemo(() => {
        if (!users) return null;
        if (!scopeUnit) return users;
        return users.filter(u => u.department === scopeUnit && (!scopeSub || u.subDepartment === scopeSub));
    }, [users, scopeUnit, scopeSub]);
    const isUser = !current || !users || users.some(u => u.name === current);
    const isKnown = !current || !inScope || inScope.some(u => u.name === current);
    const scopeLabel = [scopeUnit, scopeSub].filter(Boolean).join(" · ");

    const matches = useMemo(() => {
        if (!inScope) return [];
        const q = query.trim().toLowerCase();
        const words = q.split(/\s+/).filter(Boolean);
        return inScope.filter(u => {
            const hay = `${u.name} ${u.position ?? ""} ${u.department ?? ""}`.toLowerCase();
            return words.every(w => hay.includes(w));
        }).slice(0, 50);
    }, [inScope, query]);

    // the list is drawn in a portal so modals with overflow:hidden do not cut it off
    const place = () => {
        const r = wrapRef.current?.getBoundingClientRect();
        if (!r) return;
        const up = window.innerHeight - r.bottom < 280 && r.top > window.innerHeight - r.bottom;
        setBox({ left: r.left, top: up ? r.top : r.bottom, width: r.width, up });
    };
    useEffect(() => {
        if (!open) return;
        place();
        const onMove = () => place();
        window.addEventListener("resize", onMove);
        window.addEventListener("scroll", onMove, true);
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (wrapRef.current?.contains(t) || listRef.current?.contains(t)) return;
            setOpen(false);
        };
        document.addEventListener("mousedown", onDown);
        return () => {
            window.removeEventListener("resize", onMove);
            window.removeEventListener("scroll", onMove, true);
            document.removeEventListener("mousedown", onDown);
        };
    }, [open]);

    useEffect(() => {
        listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
    }, [active]);

    const openList = () => {
        if (disabled) return;
        setQuery("");
        setActive(0);
        setOpen(true);
    };
    const choose = (u: DirectoryUser) => {
        onChange(u.name);
        setOpen(false);
        setQuery("");
        inputRef.current?.blur();
    };

    const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!open && (e.key === "ArrowDown" || e.key === "Enter")) { e.preventDefault(); openList(); return; }
        if (!open) return;
        if (e.key === "ArrowDown") { e.preventDefault(); setActive(a => Math.min(a + 1, matches.length - 1)); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
        else if (e.key === "Enter") { e.preventDefault(); if (matches[active]) choose(matches[active]); }
        else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); }
    };

    const list = open && box && typeof document !== "undefined" ? createPortal(
        <ul
            ref={listRef}
            id={listId}
            role="listbox"
            style={{ position: "fixed", left: box.left, width: Math.max(box.width, 260), ...(box.up ? { bottom: window.innerHeight - box.top + 6 } : { top: box.top + 6 }) }}
            className="z-[9999] max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
        >
            {error ? (
                <li className="px-3 py-3 text-xs font-bold text-rose-500">โหลดรายชื่อไม่สำเร็จ ลองใหม่อีกครั้ง</li>
            ) : !users ? (
                <li className="px-3 py-3 text-xs font-bold text-slate-400">กำลังโหลดรายชื่อ...</li>
            ) : matches.length === 0 ? (
                <li className="px-3 py-3 text-xs font-bold text-slate-400">
                    {inScope?.length === 0 && scopeLabel
                        ? `ยังไม่มีผู้ใช้งานใน ${scopeLabel} — ให้ผู้ดูแลระบบกำหนดสังกัดของผู้ใช้ในปีนี้ก่อน`
                        : "ไม่พบชื่อนี้ — เลือกได้เฉพาะผู้ใช้งานที่มีบัญชีในระบบ"}
                </li>
            ) : (<>
                {scopeLabel && <li aria-hidden className="px-3 pb-1 pt-1.5 text-[11px] font-bold text-slate-400">เฉพาะ {scopeLabel} · {inScope?.length ?? 0} คน</li>}
                {matches.map((u, i) => (
                <li
                    key={u.id}
                    role="option"
                    aria-selected={u.name === current}
                    data-index={i}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={e => { e.preventDefault(); choose(u); }}
                    className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left",
                        i === active ? "bg-blue-50" : "hover:bg-slate-50",
                    )}
                >
                    <UserRound className={cn("h-4 w-4 shrink-0", u.inYear ? "text-blue-500" : "text-slate-300")} />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-slate-800">{u.name}</span>
                        {(u.position || u.department) && (
                            <span className="block truncate text-[11px] font-medium text-slate-400">
                                {[u.position, u.department].filter(Boolean).join(" · ")}
                            </span>
                        )}
                    </span>
                    {u.name === current && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
                </li>
            ))}
            </>)}
        </ul>,
        document.body,
    ) : null;

    return (
        <div className={cn("relative", className)}>
            <div ref={wrapRef} className="relative">
                {open && <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />}
                <input
                    ref={inputRef}
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-autocomplete="list"
                    autoComplete="off"
                    required={required}
                    disabled={disabled}
                    placeholder={open && current ? current : placeholder}
                    value={open ? query : value}
                    onFocus={openList}
                    onClick={() => { if (!open) openList(); }}
                    onChange={e => { setQuery(e.target.value); setActive(0); if (!open) setOpen(true); }}
                    onKeyDown={onKey}
                    // inline so the room for the icons wins over any padding class passed in
                    style={{ paddingRight: "3.5rem", ...(open ? { paddingLeft: "2.5rem" } : {}) }}
                    className={cn(
                        "w-full bg-slate-50 border border-slate-100 rounded-2xl px-5 py-3.5 text-sm font-bold outline-none focus:border-blue-500 transition-all",
                        inputClassName,
                        !isKnown && !open && "border-amber-300 bg-amber-50/60",
                    )}
                />
                <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1">
                    {current && !disabled && !required && (
                        <button
                            type="button"
                            aria-label="ล้างชื่อ"
                            onMouseDown={e => { e.preventDefault(); onChange(""); setOpen(false); }}
                            className="rounded-lg p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-500"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                    <ChevronDown className={cn("pointer-events-none h-4 w-4 text-slate-400 transition-transform", open && "rotate-180")} />
                </div>
            </div>
            {!isKnown && !open && (
                <p className="mt-1.5 text-[11px] font-bold text-amber-600">
                    {isUser ? `ชื่อนี้ไม่ได้อยู่ใน ${scopeLabel} — เลือกใหม่จากรายชื่อ` : "ชื่อเดิมนี้ไม่ใช่ผู้ใช้งานในระบบ — หากแก้ไข ต้องเลือกจากรายชื่อ"}
                </p>
            )}
            {list}
        </div>
    );
}
