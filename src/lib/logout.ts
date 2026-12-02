import { signOut } from "next-auth/react";

/**
 * Sign out and go to this site's /login. A NextAuth redirect would use NEXTAUTH_URL, which can
 * point at another domain (it did: docs.fityatulhaq.org after that domain was removed → 404).
 */
export async function logout() {
    try {
        await signOut({ redirect: false });
    } finally {
        window.location.assign("/login");
    }
}
