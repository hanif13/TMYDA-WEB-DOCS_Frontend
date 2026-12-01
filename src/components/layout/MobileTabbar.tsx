"use client";

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useEffect, useMemo, useState } from 'react';
import { Ellipsis, FileText, Globe, LayoutGrid, Megaphone, Settings, Users, Wallet, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hasPermission } from '@/config/permissions';
import { navGroups } from './Sidebar';

// Short tab label + icon for each work group (keyed by the group label used in the sidebar)
const GROUP_TAB: Record<string, { short: string; icon: React.ElementType }> = {
    'หลัก': { short: 'หลัก', icon: LayoutGrid },
    'กลุ่มงานเลขานุการ': { short: 'เลขานุการ', icon: FileText },
    'กลุ่มงานการเงินและบัญชี': { short: 'การเงิน', icon: Wallet },
    'กลุ่มงานสมาชิก': { short: 'สมาชิก', icon: Users },
    'กลุ่มงานสื่อและประชาสัมพันธ์': { short: 'สื่อ', icon: Megaphone },
    'จัดการเว็บไซต์หลัก': { short: 'เว็บไซต์', icon: Globe },
    'ระบบ': { short: 'ระบบ', icon: Settings },
};
const MAX_TABS = 5;

/**
 * Phone bottom bar: one tab per work group. Tapping a tab opens a bottom sheet that lists that group's pages.
 * When there are more than 5 groups, the first 4 get a tab and the rest sit under "อื่น ๆ".
 */
export function MobileTabbar() {
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const { data: session } = useSession();
    const user = session?.user as any;
    const role = user?.role || 'VIEWER';
    const perms: string[] = user?.permissions || [];

    const groups = useMemo(() => navGroups
        .map(g => ({
            ...g,
            items: g.items.filter(it => {
                if (role === 'SUPER_ADMIN') return true;
                const need: string[] = Array.isArray(it.permission) ? it.permission : [it.permission];
                return need.some(p => hasPermission(perms, p));
            }),
        }))
        .filter(g => g.items.length > 0), [role, perms.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

    const [open, setOpen] = useState<string | null>(null); // group label, or '__more'
    const [badges, setBadges] = useState<Record<string, number>>({});

    useEffect(() => { setOpen(null); }, [pathname]);
    useEffect(() => {
        if (open) { document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }
    }, [open]);
    useEffect(() => {
        if (!session?.user) return;
        let alive = true;
        (async () => {
            const api = await import('@/lib/api');
            const [inbox, media, returned] = await Promise.all([
                api.fetchInboxCount().then(r => r.count).catch(() => 0),
                api.fetchMediaReviewCount().then(r => r.count).catch(() => 0),
                api.fetchReturnedCount().then(r => r.count).catch(() => 0),
            ]);
            if (alive) setBadges({ '/approvals': inbox, '/media-review': media, '/documents?tab=pending': returned });
        })();
        return () => { alive = false; };
    }, [session, pathname]);

    const fullPath = pathname + (searchParams.toString() ? '?' + searchParams.toString() : '');
    const allHrefs = groups.flatMap(g => g.items.map(i => i.href));
    const activeHref = allHrefs.filter(h => !h.includes('?'))
        .filter(h => pathname === h || (h !== '/' && pathname.startsWith(h + '/')))
        .sort((a, b) => b.length - a.length)[0];
    const isItemActive = (href: string) => href.includes('?') ? fullPath === href : href === activeHref;
    const groupActive = (g: typeof groups[number]) => g.items.some(i => isItemActive(i.href));

    const needMore = groups.length > MAX_TABS;
    const tabGroups = needMore ? groups.slice(0, MAX_TABS - 1) : groups;
    const moreGroups = needMore ? groups.slice(MAX_TABS - 1) : [];
    const moreActive = moreGroups.some(groupActive);
    const cols = tabGroups.length + (needMore ? 1 : 0);

    const badgeOf = (g: typeof groups[number]) => g.items.reduce((n, i) => n + (badges[i.href] || 0), 0);

    const Row = ({ item }: { item: typeof groups[number]['items'][number] }) => {
        const on = isItemActive(item.href);
        const n = badges[item.href] || 0;
        return (
            <Link href={item.href} className={cn('flex min-h-[52px] items-center gap-3 rounded-xl px-3', on ? 'bg-blue-50 text-blue-700' : 'text-slate-700 active:bg-slate-50')}>
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', on ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                    <item.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1 text-[15px] font-medium leading-snug">{item.name}</span>
                {n > 0 && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">{n}</span>}
            </Link>
        );
    };

    const sheetGroups = open === '__more' ? moreGroups : groups.filter(g => g.label === open);
    const sheetTitle = open === '__more' ? 'งานอื่น ๆ' : open;

    return (
        <>
            {open && (
                <div className="md:hidden fixed inset-0 z-40">
                    <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(null)} />
                    <div role="dialog" aria-label={sheetTitle ?? ''} className="absolute inset-x-0 bottom-0 max-h-[80dvh] overflow-y-auto rounded-t-3xl bg-white px-3 pb-[calc(env(safe-area-inset-bottom,0px)+5rem)] pt-2 shadow-2xl">
                        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-300" />
                        <div className="flex items-center justify-between px-3 pb-2">
                            <h2 className="text-lg font-bold text-slate-900">{sheetTitle}</h2>
                            <button type="button" aria-label="ปิด" onClick={() => setOpen(null)} className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500"><X className="h-5 w-5" /></button>
                        </div>
                        {sheetGroups.map(g => (
                            <div key={g.label} className="pb-1">
                                {open === '__more' && <p className="px-3 pb-1 pt-3 text-xs font-semibold text-slate-400">{g.label}</p>}
                                {g.items.map(it => <Row key={it.href} item={it} />)}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <nav aria-label="กลุ่มงาน" className="md:hidden fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)]">
                <ul className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                    {tabGroups.map(g => {
                        const t = GROUP_TAB[g.label] ?? { short: g.label, icon: LayoutGrid };
                        const on = open ? open === g.label : groupActive(g);
                        const n = badgeOf(g);
                        return (
                            <li key={g.label}>
                                <button type="button" aria-haspopup="dialog" aria-expanded={open === g.label} onClick={() => setOpen(open === g.label ? null : g.label)}
                                    className={cn('relative flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[11px]', on ? 'font-semibold text-blue-600' : 'text-slate-400')}>
                                    {on && <span aria-hidden className="absolute top-0 h-[3px] w-8 rounded-b bg-blue-600" />}
                                    <t.icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={1.8} />
                                    {t.short}
                                    {n > 0 && <span className="absolute right-[22%] top-2 min-w-[16px] rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-4 text-white">{n}</span>}
                                </button>
                            </li>
                        );
                    })}
                    {needMore && (
                        <li>
                            <button type="button" aria-haspopup="dialog" aria-expanded={open === '__more'} onClick={() => setOpen(open === '__more' ? null : '__more')}
                                className={cn('relative flex h-16 w-full flex-col items-center justify-center gap-0.5 text-[11px]', (open ? open === '__more' : moreActive) ? 'font-semibold text-blue-600' : 'text-slate-400')}>
                                {(open ? open === '__more' : moreActive) && <span aria-hidden className="absolute top-0 h-[3px] w-8 rounded-b bg-blue-600" />}
                                <Ellipsis aria-hidden className="h-[22px] w-[22px]" strokeWidth={1.8} />
                                อื่น ๆ
                            </button>
                        </li>
                    )}
                </ul>
            </nav>
        </>
    );
}
