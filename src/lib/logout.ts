import { signOut } from "next-auth/react";

/**
 * Sign out and go to this site's /login. A NextAuth redirect would use NEXTAUTH_URL, which can
 * point at another domain (it did: docs.fityatulhaq.org after that domain was removed → 404).
 */
export async function logout() {
    try {
        // drop the cookie that opens private files in this browser
        const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
        await fetch(`${api}/api/auth/file-session`, { method: "DELETE", credentials: "include" }).catch(() => {});
        await signOut({ redirect: false });
    } finally {
        window.location.assign("/login");
    }
}
