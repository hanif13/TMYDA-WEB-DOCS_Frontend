# TMYDA-WEB-DOCS_Frontend — เว็บ 2: ระบบงานภายในกลุ่มฟิตยะตุลฮัก

เว็บสำหรับ **เจ้าหน้าที่** ใช้ทำงานเอกสาร อนุมัติ โครงการ การเงิน สมาชิก และจัดการเนื้อหาของเว็บไซต์หลัก (เว็บ 1)
ทุกข้อมูลมาจาก API กลาง `TMYDA-WEB-DOCS_Backend`

- ใช้งานจริง: **https://tmyda-web-docs-frontend.vercel.app**
- API: `https://api-docs.fityatulhaq.org`

> ⚠️ **Repo นี้เป็น public** ห้าม commit ไฟล์ `.env*`, รหัสผ่าน หรือข้อมูลส่วนบุคคล

---

## เทคโนโลยี
- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **next-auth 4** (Credentials) — เข้าสู่ระบบด้วยชื่อผู้ใช้/รหัสผ่านของ backend, session อายุตาม token (24 ชั่วโมง)
- **Tailwind CSS 4**, **lucide-react** (ไอคอน)
- เรียก API ผ่าน `src/lib/api.ts` (แนบ token และปีการทำงาน `X-Year` ให้อัตโนมัติ)

## โครงสร้างโฟลเดอร์
```
src/
  app/
    login/                    หน้าเข้าสู่ระบบ
    register/                 ลิงก์เก่า → ส่งต่อไปหน้าสมัครสมาชิกของเว็บ 1
    api/auth/[...nextauth]/   next-auth (ล็อกอินกับ backend)
    (dashboard)/              ทุกหน้าที่ต้องล็อกอิน (เมนูอยู่ใน components/layout/Sidebar.tsx)
  components/                 ส่วนประกอบที่ใช้ร่วมกัน (layout, ตาราง, ฟอร์ม …)
  config/permissions.ts       รายการสิทธิ์ทั้งหมดและชุดสิทธิ์ตามบทบาท
  lib/api.ts                  ฟังก์ชันเรียก API ทั้งหมด
  middleware.ts               กันหน้าที่ต้องล็อกอิน
next.config.ts                security headers ของทุกหน้า
vercel.json                   ให้ Vercel รันที่ภูมิภาค Singapore (sin1)
```

## เมนูและหน้าที่ของแต่ละหน้า
| กลุ่ม | หน้า | ทำอะไร |
|---|---|---|
| ทั่วไป | `/` Dashboard, `/calendar`, `/profile` | ภาพรวม ปฏิทินกิจกรรม โปรไฟล์และลายเซ็นของตัวเอง |
| เอกสาร | `/documents`, `/approvals`, `/registry` | ขอ/ร่างหนังสือ ส่งอนุมัติตามขั้น (หัวหน้าหน่วย → เลขา → การเงิน → ผอ.สำนัก → ผอ.กลุ่ม) ออกเลขหนังสือ ทะเบียนเอกสาร |
| โครงการ | `/annual-projects`, `/projects`, `/completed-projects`, `/committee` | แผนโครงการประจำปี จัดการโครงการ โครงการที่เสร็จสิ้น คณะกรรมการ |
| การเงิน | `/budget`, `/income-expense` | งบประมาณ รายรับ-รายจ่าย |
| กลุ่มงานสมาชิก | `/members` | ทะเบียนข้อมูลสมาชิกองค์กร |
| | `/website/members` | **บัญชีสมาชิกเว็บไซต์** — อนุมัติ/ไม่อนุมัติ/ระงับ/ยกเลิก ดูสลิปค่าบำรุง ตั้งเงื่อนไขการสมัคร และการล็อกเนื้อหาเมื่อค้างชำระ |
| | `/website/mailings` | เขียนและส่งอีเมลข่าวสารถึงสมาชิก (ส่งทดสอบถึงตัวเองได้ก่อน) |
| | `/website/email-templates` | **แก้ข้อความอีเมลอัตโนมัติ** ทุกประเภท พร้อมตัวอย่างและคืนค่าเริ่มต้น |
| สื่อประชาสัมพันธ์ | `/media-review`, `/media-review/calendar` | ส่งตรวจ/อนุมัติงานสื่อ ตารางลงสื่อ |
| เว็บไซต์หลัก | `/website/*` | หน้าแรก & แบนเนอร์ ข่าว ประกาศ เกี่ยวกับองค์กร ศูนย์เนื้อหาศาสนา เว็บบอร์ด หน้าอื่น ๆ |
| อื่น ๆ | `/transliteration` | คลังคำทับศัพท์ |
| ผู้ดูแล | `/users`, `/settings`, `/settings/years`, `/activity-logs` | ผู้ใช้และสิทธิ์ ตั้งค่า ปีการทำงาน ประวัติการใช้งาน |

### แก้ข้อความอีเมลอัตโนมัติ
เมนู **กลุ่มงานสมาชิก → อีเมลอัตโนมัติ (เทมเพลต)**
1. เลือกประเภทอีเมล (ยืนยันอีเมล, อนุมัติแล้ว, ไม่อนุมัติ, ระงับบัญชี, ยกเลิกสมาชิก ฯลฯ)
2. แก้หัวเรื่อง หัวข้อ เนื้อความ ข้อความบนปุ่ม และหมายเหตุ — ดูตัวอย่างด้านขวาได้ทันที
3. ใช้ตัวแปรได้ เช่น `{name}` ชื่อสมาชิก, `{reason}` เหตุผล (ย่อหน้าที่ตัวแปรว่างจะถูกซ่อนเอง)
4. กด **บันทึก** — อีเมลฉบับต่อไปใช้ข้อความใหม่ทันที · กด **คืนค่าเริ่มต้น** เพื่อกลับไปใช้ข้อความเดิม
- ลิงก์ของปุ่มระบบกำหนดให้ แก้ได้เฉพาะข้อความ · ต้องมีสิทธิ์ `site_members.edit` จึงบันทึกได้

## สิทธิ์
- บทบาท `SUPER_ADMIN`, `ADMIN`, `FINANCE`, `VIEWER` และสิทธิ์ย่อย `ระบบ.view / ระบบ.edit` (ดู `src/config/permissions.ts`)
- เมนูที่ไม่มีสิทธิ์จะถูกซ่อน และ backend ตรวจสิทธิ์ซ้ำทุกคำขอ (ซ่อนเมนูอย่างเดียวไม่ใช่การป้องกัน)
- สิทธิ์แยกตามปีการทำงาน — เปลี่ยนปีได้ที่แถบด้านบน

## ติดตั้งและรันบนเครื่อง
```bash
npm install
# สร้างไฟล์ .env.local ตามตารางด้านล่าง
npm run dev          # http://localhost:3000 (ต้องรัน backend ที่ localhost:4000 ด้วย)
```
| คำสั่ง | ความหมาย |
|---|---|
| `npm run dev` | รันแบบพัฒนา |
| `npm run build` / `npm start` | build และรันแบบใช้งานจริง |
| `npm run lint` | ตรวจโค้ด |
| `npx tsc --noEmit` | ตรวจ type |

### ตัวแปรสภาพแวดล้อม
| ตัวแปร | คำอธิบาย |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL ของ backend (ไม่ต้องมี `/api`) เช่น `http://localhost:4000` |
| `NEXTAUTH_SECRET` (หรือ `AUTH_SECRET`) | กุญแจเข้ารหัส session — สุ่มยาว ๆ ห้ามเปิดเผย |
| `NEXTAUTH_URL` | URL ของเว็บนี้ เช่น `http://localhost:3000` |
| `NEXT_PUBLIC_PUBLIC_SITE_URL` | URL ของเว็บ 1 (ลิงก์ "ดูหน้าเว็บ" และหน้าสมัครสมาชิก) |
| `PROXY_SHARED_SECRET` | รหัสลับเดียวกับใน Railway — ส่ง IP จริงของผู้เข้าสู่ระบบให้ API (ไม่ตั้ง = ไม่ส่ง; ห้ามขึ้นต้นด้วย `NEXT_PUBLIC_`) |

## ความปลอดภัย
- Security headers ทุกหน้า (`next.config.ts`): ห้ามเว็บอื่นฝังหน้านี้ใน iframe (`frame-ancestors 'self'`), `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS, ไม่มี `X-Powered-By`
- token อยู่ใน session ที่เข้ารหัสของ next-auth (cookie httpOnly) และหมดอายุตาม backend
- ตัวอย่างอีเมลแสดงใน iframe แบบ `sandbox` (สคริปต์ในอีเมลรันไม่ได้)
- ตรวจแพ็กเกจที่มีช่องโหว่ด้วย `npm audit --omit=dev`

## การ Deploy
- **Vercel** project `tmyda-web-docs-frontend` deploy อัตโนมัติเมื่อ push ไป branch `main` (ภูมิภาค sin1)
- ตั้งตัวแปรข้างบนใน Vercel → Settings → Environment Variables
- เมื่อเพิ่มโดเมนใหม่ให้เว็บนี้ ต้องเพิ่มโดเมนนั้นใน `CORS_ORIGIN` ของ backend ด้วย
- Repo นี้มี branch เดียวคือ `main`
