"use client";
// การแจ้งเตือน: turn on notifications for this device (Web Push), test them, and choose per event
// whether to get them on devices and/or by email (email by default only when no device has them on).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, BellOff, BellRing, Loader2, Mail, Smartphone, Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import { cn } from "@/lib/utils";
import {
    apiErrorMessage, fetchNotifySettings, saveNotifyPrefs, sendTestPush, subscribePush, unsubscribePush,
    type NotifyChannel, type NotifySettings,
} from "@/lib/api";

function keyBytes(base64: string) {
    const pad = "=".repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function deviceName(ua: string | null) {
    if (!ua) return "อุปกรณ์";
    const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "อุปกรณ์";
    const app = /EdgA?\//.test(ua) ? "Edge" : /Chrome\//.test(ua) && !/Edg/.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
    return app ? `${os} · ${app}` : os;
}
const EMAIL_LABEL: Record<NotifyChannel["email"], string> = { fallback: "เมื่อไม่มีเครื่องรับ", always: "ทุกครั้ง", never: "ไม่ส่ง" };

type Env = { supported: boolean; ios: boolean; standalone: boolean; permission: NotificationPermission | "unsupported" };
function readEnv(): Env {
    if (typeof window === "undefined") return { supported: false, ios: false, standalone: false, permission: "unsupported" };
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    return { supported, ios, standalone, permission: supported ? Notification.permission : "unsupported" };
}

export function NotificationsCard() {
    const [data, setData] = useState<NotifySettings | null>(null);
    const [env, setEnv] = useState<Env>({ supported: false, ios: false, standalone: false, permission: "unsupported" });
    const [myEndpoint, setMyEndpoint] = useState<string | null>(null);
    const [busy, setBusy] = useState<"" | "on" | "off" | "test" | "prefs">("");

    /** Server settings, this browser's support, and this device's subscription (if any). */
    const fetchAll = useCallback(async () => {
        const ev = readEnv();
        let endpoint: string | null = null;
        if (ev.supported) {
            const reg = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
            const sub = await reg?.pushManager.getSubscription().catch(() => null);
            endpoint = sub?.endpoint ?? null;
        }
        const settings = await fetchNotifySettings().catch(e => { toast.error(apiErrorMessage(e, "โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ")); return null; });
        return { ev, endpoint, settings };
    }, []);
    const apply = useCallback((r: Awaited<ReturnType<typeof fetchAll>>) => {
        setEnv(r.ev);
        setMyEndpoint(r.endpoint);
        if (r.settings) setData(r.settings);
    }, []);
    const load = useCallback(() => fetchAll().then(apply), [fetchAll, apply]);
    useEffect(() => { fetchAll().then(apply); }, [fetchAll, apply]);

    const onHere = !!myEndpoint && !!data?.devices.some(d => d.endpoint === myEndpoint);

    const turnOn = async () => {
        if (!data?.publicKey) { toast.error("ระบบยังไม่ได้ตั้งค่าการแจ้งเตือน (ติดต่อผู้ดูแลระบบ)"); return; }
        setBusy("on");
        try {
            const permission = await Notification.requestPermission();
            setEnv(e => ({ ...e, permission }));
            if (permission !== "granted") { toast.error("ยังไม่ได้อนุญาตการแจ้งเตือน — เปิดได้ในการตั้งค่าของเครื่อง"); return; }
            const reg = await navigator.serviceWorker.register("/sw.js");
            await navigator.serviceWorker.ready;
            let sub = await reg.pushManager.getSubscription();
            if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) });
            await subscribePush(sub.toJSON());
            setMyEndpoint(sub.endpoint);
            toast.success("เปิดการแจ้งเตือนบนเครื่องนี้แล้ว");
            await load();
        } catch (e) { toast.error(apiErrorMessage(e, "เปิดการแจ้งเตือนไม่สำเร็จ")); }
        finally { setBusy(""); }
    };
    const turnOff = async () => {
        setBusy("off");
        try {
            const reg = await navigator.serviceWorker.getRegistration("/");
            const sub = await reg?.pushManager.getSubscription();
            if (sub) { await unsubscribePush({ endpoint: sub.endpoint }); await sub.unsubscribe(); }
            setMyEndpoint(null);
            toast.success("ปิดการแจ้งเตือนบนเครื่องนี้แล้ว");
            await load();
        } catch (e) { toast.error(apiErrorMessage(e, "ปิดการแจ้งเตือนไม่สำเร็จ")); }
        finally { setBusy(""); }
    };
    const test = async () => {
        setBusy("test");
        try { const r = await sendTestPush(); toast.success(`ส่งแจ้งเตือนทดสอบไปที่ ${r.devices} เครื่องแล้ว`); }
        catch (e) { toast.error(apiErrorMessage(e, "ส่งแจ้งเตือนทดสอบไม่สำเร็จ")); }
        finally { setBusy(""); }
    };
    const removeDevice = async (id: string) => {
        try { await unsubscribePush({ id }); await load(); toast.success("นำเครื่องออกแล้ว"); }
        catch (e) { toast.error(apiErrorMessage(e, "นำเครื่องออกไม่สำเร็จ")); }
    };
    const setPref = async (key: string, patch: Partial<NotifyChannel>) => {
        if (!data) return;
        const prefs = { ...data.prefs, [key]: { ...data.prefs[key], ...patch } };
        setData({ ...data, prefs });
        setBusy("prefs");
        try { await saveNotifyPrefs(prefs); }
        catch (e) { toast.error(apiErrorMessage(e, "บันทึกไม่สำเร็จ")); void load(); }
        finally { setBusy(""); }
    };

    const groups = useMemo(() => {
        const g = new Map<string, NotifySettings["events"]>();
        data?.events.forEach(ev => g.set(ev.group, [...(g.get(ev.group) ?? []), ev]));
        return [...g.entries()];
    }, [data]);

    const needsHomeScreen = env.ios && !env.standalone;

    return (
        <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
            <div className="px-6 sm:px-8 py-6 border-b border-slate-100 bg-slate-50/50 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg">
                    <Bell className="w-5 h-5 text-white" />
                </div>
                <div>
                    <h2 className="text-lg font-bold text-slate-800">การแจ้งเตือน</h2>
                    <p className="text-xs text-slate-500">แจ้งเมื่อมีเอกสารรอคุณ หรือมีความคืบหน้าของงานคุณ</p>
                </div>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
                {!data ? (
                    <p className="flex items-center gap-2 text-sm text-slate-400"><Loader2 className="w-4 h-4 animate-spin" />กำลังโหลด…</p>
                ) : (<>
                    {/* This device */}
                    <div className="rounded-2xl border border-slate-200 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center gap-3">
                            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center", onHere ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-400")}>
                                {onHere ? <BellRing className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="font-bold text-slate-800">เครื่องนี้: {onHere ? "เปิดการแจ้งเตือนแล้ว" : "ยังไม่ได้เปิดการแจ้งเตือน"}</p>
                                <p className="text-xs text-slate-500">
                                    {!env.supported ? (needsHomeScreen ? "บน iPhone/iPad ต้องเพิ่มเว็บนี้ไปที่หน้าจอโฮม แล้วเปิดจากไอคอนก่อน" : "เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน")
                                        : env.permission === "denied" ? "เครื่องนี้ปิดการแจ้งเตือนของเว็บนี้ไว้ — เปิดได้ที่การตั้งค่าของเครื่อง/เบราว์เซอร์"
                                            : "แจ้งเตือนจะเด้งแม้ไม่ได้เปิดแอปอยู่"}
                                </p>
                            </div>
                            {env.supported && (onHere ? (
                                <div className="flex gap-2">
                                    <button onClick={test} disabled={!!busy} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
                                        {busy === "test" ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}ทดสอบ
                                    </button>
                                    <button onClick={turnOff} disabled={!!busy} className="px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60">ปิด</button>
                                </div>
                            ) : env.permission !== "denied" && (
                                <button onClick={turnOn} disabled={!!busy} className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60">
                                    {busy === "on" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}เปิดการแจ้งเตือนบนเครื่องนี้
                                </button>
                            ))}
                        </div>
                        {needsHomeScreen && (
                            <p className="mt-3 rounded-xl bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-blue-800">
                                วิธีเปิดบน iPhone: เปิดเว็บนี้ใน Safari → กดปุ่มแชร์ → &quot;เพิ่มไปยังหน้าจอโฮม&quot; → เปิดจากไอคอน → กลับมาที่หน้านี้แล้วกด &quot;เปิดการแจ้งเตือน&quot; (iOS 16.4 ขึ้นไป)
                            </p>
                        )}
                    </div>

                    {/* All my devices */}
                    {data.devices.length > 0 && (
                        <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">เครื่องที่รับการแจ้งเตือน ({data.devices.length})</p>
                            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100">
                                {data.devices.map(d => (
                                    <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                                        <Smartphone className="w-4 h-4 text-slate-400 shrink-0" />
                                        <span className="min-w-0 flex-1 truncate text-slate-700">{deviceName(d.userAgent)}{d.endpoint === myEndpoint ? " (เครื่องนี้)" : ""}</span>
                                        <span className="text-xs text-slate-400">{new Date(d.createdAt).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })}</span>
                                        {d.endpoint !== myEndpoint && (
                                            <button onClick={() => removeDevice(d.id)} aria-label="นำเครื่องนี้ออก" className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"><Trash2 className="w-4 h-4" /></button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {/* What to get */}
                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">เรื่องที่ต้องการรับ</p>
                        <div className="rounded-2xl border border-slate-100 overflow-hidden">
                            <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_110px_170px] gap-3 px-4 py-2 bg-slate-50 text-[11px] font-bold text-slate-500">
                                <span>เรื่อง</span><span className="text-center">แจ้งบนเครื่อง</span><span>อีเมล</span>
                            </div>
                            {groups.map(([group, events]) => (
                                <div key={group}>
                                    <p className="px-4 pt-3 pb-1 text-[11px] font-black text-blue-600">{group}</p>
                                    {events.map(ev => {
                                        const p = data.prefs[ev.key];
                                        return (
                                            <div key={ev.key} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px_170px] gap-2 sm:gap-3 items-center px-4 py-2.5 border-t border-slate-50">
                                                <span className="text-sm text-slate-700">{ev.label}</span>
                                                <label className="flex items-center gap-2 sm:justify-center text-xs text-slate-500">
                                                    <input type="checkbox" checked={p.push} onChange={e => setPref(ev.key, { push: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                                                    <span className="sm:hidden">แจ้งบนเครื่อง</span>
                                                </label>
                                                <label className="flex items-center gap-2 text-xs text-slate-500">
                                                    <Mail className="w-3.5 h-3.5 sm:hidden" />
                                                    <select value={p.email} onChange={e => setPref(ev.key, { email: e.target.value as NotifyChannel["email"] })}
                                                        className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-400">
                                                        {(Object.keys(EMAIL_LABEL) as NotifyChannel["email"][]).map(k => <option key={k} value={k}>อีเมล: {EMAIL_LABEL[k]}</option>)}
                                                    </select>
                                                </label>
                                            </div>
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                        <p className="mt-2 text-xs text-slate-400">
                            {data.email ? `อีเมลจะส่งไปที่ ${data.email}` : "ยังไม่มีอีเมลในโปรไฟล์ — ใส่อีเมลด้านบนเพื่อรับแจ้งทางอีเมล"} · &quot;เมื่อไม่มีเครื่องรับ&quot; = ส่งอีเมลเฉพาะตอนที่ไม่มีเครื่องไหนรับการแจ้งเตือนได้
                        </p>
                    </div>
                </>)}
            </div>
        </div>
    );
}
