"use client";
// Private files (documents, finance receipts, signatures) open only for signed-in staff. <img>, <iframe>
// and new tabs cannot send the login token, so the API gives this browser a cookie for /files.
// Asked again whenever the login token changes (sign-in, password change).
import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { API_BASE_URL } from "@/lib/api";

export function FileSessionSync() {
    const { data: session } = useSession();
    const token = (session as any)?.accessToken as string | undefined;

    useEffect(() => {
        if (!token) return;
        fetch(`${API_BASE_URL}/api/auth/file-session`, {
            method: "POST",
            credentials: "include",
            headers: { Authorization: `Bearer ${token}` },
        }).catch(() => { /* files fall back to a login message; nothing else depends on this */ });
    }, [token]);

    return null;
}
