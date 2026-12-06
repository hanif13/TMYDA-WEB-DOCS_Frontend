import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";

const authOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req: any) {
        if (!credentials?.username || !credentials?.password) return null;

        try {
          const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

          // The backend sees this server (Vercel), not the person signing in; with the shared secret
          // it limits wrong passwords per real visitor instead of for all staff together.
          const secret = process.env.PROXY_SHARED_SECRET;
          const h = req?.headers ?? {};
          const get = (k: string) => (typeof h.get === "function" ? h.get(k) : h[k]) as string | undefined;
          const ip = (get("x-real-ip") || get("x-forwarded-for")?.split(",")[0] || "").trim();
          const proxy: Record<string, string> = secret && ip && ip.length <= 64 ? { "X-Proxy-Client-IP": ip, "X-Proxy-Secret": secret } : {};

          const res = await fetch(`${apiUrl}/api/auth/login`, {
            method: "POST",
            body: JSON.stringify({
              username: credentials.username,
              password: credentials.password
            }),
            headers: { "Content-Type": "application/json", ...proxy },
          });

          const data = await res.json();

          if (res.ok && data.user) {
            return {
              ...data.user,
              accessToken: data.token,
            };
          }
          return null;
        } catch (error) {
          console.error("NextAuth authorize error:", error);
          return null;
        }
      },
    }),
  ],
  // Try multiple sources for the secret
  secret: process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET,
  // debug logs tokens and session data — local development only
  debug: process.env.NODE_ENV === "development",
  // same lifetime as the backend token (24h); a longer session would only hold an expired token
  session: { strategy: "jwt" as const, maxAge: 24 * 60 * 60 },
  callbacks: {
    async jwt({ token, user, trigger, session }: any) {
      if (user) {
        token.user = user;
        token.accessToken = user.accessToken;
      }
      // The portal reloads the rights of the working year (role/permissions/unit are per year).
      // Display only — the API re-checks every request against the X-Year header.
      // after a password change the API returns a new token (older ones stop working)
      if (trigger === "update" && typeof session?.accessToken === "string" && session.accessToken) {
        token.accessToken = session.accessToken;
      }
      if (trigger === "update" && session?.yearAccess && token.user) {
        const y = session.yearAccess;
        token.user = {
          ...token.user,
          role: y.role, permissions: y.permissions, department: y.department, subDepartment: y.subDepartment,
          workingYear: y.year, yearAccess: y.access,
        };
      }
      return token;
    },
    async session({ session, token }: any) {
      session.user = token.user;
      session.accessToken = token.accessToken;
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
};

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
