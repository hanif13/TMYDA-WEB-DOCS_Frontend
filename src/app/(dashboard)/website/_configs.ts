// Field lists for each kind of website content managed with <ContentManager>.
import type { SiteContent } from "@/lib/api";
import type { ContentConfig, FieldDef, Option } from "./_content";
import { SITE_DEPARTMENTS } from "./_shared";

const opts = (values: string[]): Option[] => values.map(v => ({ value: v, label: v }));
const ACCESS: Option[] = [{ value: "public", label: "เปิดทุกคน" }, { value: "member", label: "เฉพาะสมาชิก" }];
const accessLabel = (v?: string) => (v === "member" ? "🔒 สมาชิก" : "เปิดทุกคน");
/** categories of an item (several allowed; older items have one in `category`) */
const cats = (i: SiteContent) => (i.data?.categories?.length ? i.data.categories : i.category ? [i.category] : []).join(", ");
const join = (...parts: (string | number | null | undefined)[]) => parts.filter(p => p !== null && p !== undefined && p !== "").join(" · ");

const slug: FieldDef = { path: "slug", label: "ลิงก์", kind: "text" };
const tone: FieldDef = { path: "data.tone", label: "สีปก (ใช้เมื่อไม่มีรูป)", kind: "tone" };
const cover: FieldDef = { path: "coverUrl", label: "รูปปก", kind: "image", half: true };

// ─── Articles (4 categories) ──────────────────────────────────
/**
 * ปิดไว้ก่อน (เนื้อหายังน้อย, 2026-11-23): ข้อมูลวิชาการ, ชีวประวัติบุคคลสำคัญ และรายการแนะนำ — same list as web 1
 * (fityatulhak-public/src/lib/content.ts). The editors stay in the code; remove a key here to show it again.
 */
export const HIDDEN_SECTIONS: string[] = ["academic", "biography", "recommended"];

export const ARTICLE_CATEGORIES = [
    { key: "academic", label: "ข้อมูลวิชาการ" },
    { key: "encyclopedia", label: "สาระน่ารู้ / บทความ" },
    { key: "biography", label: "ชีวประวัติบุคคลสำคัญ" },
    { key: "youth-advice", label: "คำแนะนำแด่เยาวชน / นาศีหัต" },
] as const;

function articleConfig(category: string): ContentConfig {
    const extra: FieldDef[] =
        category === "academic" ? [
            { path: "fileUrl", label: "ไฟล์ฉบับเต็ม (PDF · ดาวน์โหลดได้เฉพาะสมาชิก)", kind: "pdf", half: true },
            { path: "data.filePages", label: "จำนวนหน้าของไฟล์", kind: "number", half: true },
        ] : category === "biography" ? [
            { path: "data.era", label: "ช่วงชีวิต", kind: "text", placeholder: "เช่น ค.ศ. 980–1037", half: true },
        ] : [];
    return {
        type: "article", noun: "บทความ", category,
        categoryChoices: ARTICLE_CATEGORIES.filter(c => !HIDDEN_SECTIONS.includes(c.key)).map(c => ({ value: c.key, label: c.label })),
        fields: [
            { path: "title", label: "ชื่อบทความ", kind: "text", required: true },
            { path: "data.excerpt", label: "คำโปรย / บทคัดย่อ", kind: "textarea" },
            { path: "data.body", label: "เนื้อหา", kind: "longtext", hint: "เว้นบรรทัดว่างเพื่อขึ้นย่อหน้าใหม่" },
            { path: "data.author", label: "ผู้เขียน", kind: "text", half: true },
            { path: "date", label: "วันที่เผยแพร่", kind: "date", half: true },
            ...extra,
            { path: "data.readMinutes", label: "เวลาอ่าน (นาที)", kind: "number", half: true },
            { path: "data.topics", label: "หมวดหมู่ (ไม่บังคับ)", kind: "categories", catType: `article:${category}` },
            { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "article" },
            { path: "data.images", label: "อัลบั้มภาพ", kind: "images" },
            { path: "data.videoUrl", label: "ลิงก์วิดีโอ (Facebook หรือ YouTube)", kind: "text", placeholder: "https://…", hint: "แสดงเป็นตัวเล่นวิดีโอแทนรูปปก" },
            cover,
            { path: "data.icon", label: "ไอคอน (แสดงเมื่อไม่มีรูปปก · สีตามธีมเว็บ)", kind: "icon", half: true },
            slug,
        ],
        defaults: () => ({ data: { tone: category === "academic" ? "amber" : category === "encyclopedia" ? "sky" : category === "biography" ? "violet" : "pink", tags: [] } }),
        subtitle: i => join(`👁 ${(i.data.views ?? 0).toLocaleString("th-TH")}`, i.data.era, i.data.author, i.data.tags?.join(", "), i.fileUrl ? "📎 มีไฟล์ฉบับเต็ม" : ""),
        publicPath: i => `/knowledge/${category}/${i.slug}`,
    };
}
/** Article categories shown in web 2 (create, move, subcategory picker). */
export const VISIBLE_ARTICLE_CATEGORIES = ARTICLE_CATEGORIES.filter(c => !HIDDEN_SECTIONS.includes(c.key));

export const articleConfigs = Object.fromEntries(ARTICLE_CATEGORIES.map(c => [c.key, articleConfig(c.key)])) as Record<string, ContentConfig>;

// ─── Courses ──────────────────────────────────────────────────
export const courseConfig: ContentConfig = {
    type: "course", noun: "หลักสูตร", sortable: true,
    fields: [
        { path: "title", label: "ชื่อหลักสูตร", kind: "text", required: true },
        { path: "data.tagline", label: "ชื่อรอง/คำขวัญ", kind: "text", placeholder: "เช่น จุดประกายการเปลี่ยนแปลง", half: true },
        { path: "data.access", label: "ใครเข้าดูรายละเอียดได้", kind: "select", options: ACCESS, required: true, half: true, hint: "เฉพาะสมาชิก: คนทั่วไปเห็นแค่ชื่อและสรุปสั้น ๆ" },
        { path: "data.summary", label: "นิยาม/สรุปหลักสูตร", kind: "textarea", hint: "แสดงให้ทุกคนเห็น" },
        { path: "data.audience", label: "กลุ่มเป้าหมาย", kind: "text", placeholder: "เช่น ม.3–ม.5 อายุ 15–17 ปี", half: true },
        { path: "data.duration", label: "ระยะเวลา", kind: "text", placeholder: "เช่น 3 วัน 2 คืน", half: true },
        { path: "data.organizer", label: "ผู้จัด", kind: "text", half: true },
        { path: "data.seats", label: "จำนวนที่รับ / ความถี่", kind: "text", placeholder: "เช่น ปีละ 1 ครั้ง", half: true },

        { path: "_h_intro", label: "ที่มาและเป้าหมาย", kind: "heading", hint: "ส่วนนี้ลงไปแสดงเฉพาะผู้มีสิทธิ์ดู" },
        { path: "data.background", label: "ความเป็นมา", kind: "longtext" },
        { path: "data.objectives", label: "วัตถุประสงค์", kind: "lines" },
        {
            path: "data.outcomes", label: "ผลลัพธ์ที่คาดหวัง (แยกระดับ)", kind: "rows",
            columns: [
                { key: "level", label: "ระดับ", width: "sm:col-span-3", placeholder: "เช่น ระดับเยี่ยม" },
                { key: "items", label: "ผลลัพธ์", kind: "lines", width: "sm:col-span-9" },
            ],
            blank: () => ({ level: "", items: [] }),
        },

        { path: "_h_stages", label: "หลักสูตร (ขั้น/ส่วนของหลักสูตร)", kind: "heading" },
        {
            path: "data.stages", label: "ขั้นของหลักสูตร", kind: "rows",
            columns: [
                { key: "title", label: "ชื่อขั้น", width: "sm:col-span-8" },
                { key: "arabic", label: "ชื่อภาษาอาหรับ", width: "sm:col-span-4" },
                { key: "description", label: "คำอธิบาย", kind: "textarea" },
                { key: "outcome", label: "ผลลัพธ์", width: "sm:col-span-12" },
            ],
            blank: () => ({ title: "", arabic: "", description: "", outcome: "" }),
        },
        {
            path: "data.outline", label: "เค้าโครงกิจกรรม (ก่อน/ช่วง/หลังค่าย)", kind: "rows",
            columns: [
                { key: "phase", label: "ช่วง", width: "sm:col-span-3", placeholder: "เช่น ก่อนค่าย" },
                { key: "items", label: "กิจกรรม", kind: "lines", width: "sm:col-span-9" },
            ],
            blank: () => ({ phase: "", items: [] }),
        },
        {
            path: "data.schedule", label: "ตารางกิจกรรม", kind: "rows",
            columns: [
                { key: "day", label: "วัน", width: "sm:col-span-3", placeholder: "วันที่ 1" },
                { key: "title", label: "ชุดกิจกรรม", width: "sm:col-span-5" },
                { key: "stage", label: "ขั้นของหลักสูตร", width: "sm:col-span-4" },
                { key: "items", label: "ช่วงเวลา: รายการ (บรรทัดละช่วง เช่น หลังอัสรี: นะศีหะฮฺ …)", kind: "lines" },
                { key: "outcome", label: "ผลลัพธ์ของวัน", width: "sm:col-span-12" },
            ],
            blank: () => ({ day: "", title: "", stage: "", items: [], outcome: "" }),
        },

        { path: "_h_nasihat", label: "นะศีหะฮฺและกิจกรรม", kind: "heading" },
        {
            path: "data.nasihat", label: "นะศีหะฮฺ", kind: "rows",
            columns: [
                { key: "day", label: "วัน", width: "sm:col-span-3" },
                { key: "time", label: "ช่วงเวลา", width: "sm:col-span-3" },
                { key: "title", label: "หัวข้อ", width: "sm:col-span-6" },
                { key: "body", label: "รายละเอียด", kind: "longtext" },
            ],
            blank: () => ({ day: "", time: "", title: "", body: "" }),
        },
        {
            path: "data.activities", label: "กิจกรรม", kind: "rows",
            columns: [
                { key: "day", label: "วัน", width: "sm:col-span-3" },
                { key: "time", label: "ช่วงเวลา", width: "sm:col-span-3" },
                { key: "title", label: "ชื่อกิจกรรม", width: "sm:col-span-6" },
                { key: "body", label: "รายละเอียด", kind: "longtext" },
            ],
            blank: () => ({ day: "", time: "", title: "", body: "" }),
        },
        {
            path: "data.halaqah", label: "หะละเกาะฮฺ", kind: "rows",
            columns: [
                { key: "title", label: "หัวข้อ", width: "sm:col-span-6" },
                { key: "reading", label: "เนื้อหาที่ศึกษา", width: "sm:col-span-6", placeholder: "เช่น สูเราะฮฺ อัลบะเกาะเราะฮฺ 28–39" },
                { key: "body", label: "รายละเอียด", kind: "longtext" },
            ],
            blank: () => ({ title: "", reading: "", body: "" }),
        },

        { path: "_h_identity", label: "สโลแกน พันธกิจ และอนาชีด", kind: "heading" },
        { path: "data.sloganArabic", label: "สโลแกน (ภาษาอาหรับ)", kind: "textarea", half: true },
        { path: "data.sloganMeaning", label: "ความหมายสโลแกน", kind: "textarea", half: true },
        { path: "data.sloganSource", label: "ที่มา", kind: "text", placeholder: "เช่น สูเราะฮฺ อาลิอิมรอน : 110", half: true },
        { path: "data.mission", label: "พันธกิจ", kind: "text", half: true },
        { path: "data.anthemArabic", label: "อนาชีด (ภาษาอาหรับ)", kind: "longtext", half: true },
        { path: "data.anthemMeaning", label: "ความหมายอนาชีด", kind: "longtext", half: true },
        {
            path: "data.anasheed", label: "อนาชีดอื่น ๆ (เนื้อร้องพร้อมความหมาย)", kind: "rows",
            columns: [
                { key: "title", label: "ชื่ออนาชีด" },
                { key: "lyrics", label: "เนื้อร้อง/ความหมาย (ขึ้นบรรทัดใหม่ตามท่อน)", kind: "longtext" },
            ],
            blank: () => ({ title: "", lyrics: "" }),
        },

        { path: "_h_more", label: "เนื้อหาอื่น ๆ", kind: "heading" },
        {
            path: "data.sections", label: "หัวข้อเพิ่มเติม (เนื้อหาเสริม แนวทางการใช้หลักสูตร ฯลฯ)", kind: "rows",
            columns: [
                { key: "title", label: "หัวข้อ" },
                { key: "body", label: "เนื้อหา", kind: "longtext" },
            ],
            blank: () => ({ title: "", body: "" }),
        },
        { path: "data.instructors", label: "วิทยากร/ผู้รับผิดชอบ", kind: "lines", half: true },
        { path: "data.level", label: "ระดับ (ถ้ามี)", kind: "text", half: true },
        {
            path: "data.documents", label: "เอกสารประกอบ", kind: "rows",
            columns: [
                { key: "name", label: "ชื่อเอกสาร", width: "sm:col-span-5" },
                { key: "access", label: "สิทธิ์", kind: "select", options: ACCESS, width: "sm:col-span-3" },
                { key: "url", label: "ลิงก์ไฟล์ (ถ้ามี)", width: "sm:col-span-4" },
            ],
            blank: () => ({ name: "", access: "member", url: "" }),
        },
        { path: "data.applyUrl", label: "ลิงก์สมัคร (ถ้ามี)", kind: "text", placeholder: "https://…" },
        { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "course" },
        cover, tone, slug,
    ],
    defaults: () => ({ data: { tone: "blue", access: "member", modules: [], instructors: [], documents: [] } }),
    subtitle: i => join(i.data.access === "member" ? "เฉพาะสมาชิก" : "", i.data.duration, i.data.audience),
    publicPath: i => `/about/courses/${i.slug}`,
};

// ─── Camps ────────────────────────────────────────────────────
const CAMP_STATUS: Option[] = [{ value: "upcoming", label: "กำลังจะจัด" }, { value: "past", label: "จัดไปแล้ว" }];
export const campConfig: ContentConfig = {
    type: "camp", noun: "ค่าย/กิจกรรม",
    fields: [
        { path: "title", label: "ชื่อค่าย/กิจกรรม", kind: "text", required: true },
        { path: "data.status", label: "สถานะ", kind: "select", options: CAMP_STATUS, required: true, half: true },
        { path: "date", label: "วันเริ่ม (ใช้เรียงลำดับ)", kind: "date", half: true },
        { path: "data.dateText", label: "วันที่ที่แสดงบนเว็บ", kind: "text", placeholder: "เช่น 26–30 ธันวาคม 2569", half: true },
        { path: "data.applyBy", label: "ปิดรับสมัคร", kind: "text", placeholder: "เช่น 15 ธันวาคม 2569", half: true },
        { path: "data.location", label: "สถานที่", kind: "text", half: true },
        { path: "data.participants", label: "ผู้เข้าร่วม", kind: "text", half: true },
        { path: "data.summary", label: "รายละเอียดโดยย่อ", kind: "textarea" },
        { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "camp" },
        { path: "data.objectives", label: "วัตถุประสงค์", kind: "lines" },
        {
            path: "data.schedule", label: "กำหนดการ", kind: "rows",
            columns: [
                { key: "day", label: "วัน/ช่วง", width: "sm:col-span-3", placeholder: "วันที่ 1" },
                { key: "items", label: "กิจกรรม", kind: "lines", width: "sm:col-span-9" },
            ],
            blank: () => ({ day: "", items: [] }),
        },
        { path: "data.applyUrl", label: "ลิงก์สมัคร (ถ้ามี)", kind: "text", placeholder: "https://…" },
        cover,
        { path: "data.images", label: "ภาพบรรยากาศ", kind: "images", half: true },
        tone, slug,
    ],
    defaults: () => ({ data: { tone: "green", status: "upcoming", objectives: [], schedule: [], images: [] } }),
    subtitle: i => join(i.data.status === "upcoming" ? "🟢 กำลังจะจัด" : "จัดไปแล้ว", i.data.dateText, i.data.location),
    publicPath: i => `/news/camps/${i.slug}`,
    filter: { path: "data.status", label: "สถานะ", options: CAMP_STATUS },
};

// ─── Books ────────────────────────────────────────────────────
export const bookConfig: ContentConfig = {
    type: "book", noun: "หนังสือ", sortable: true,
    fields: [
        { path: "title", label: "ชื่อหนังสือ", kind: "text", required: true },
        { path: "data.author", label: "ผู้เขียน", kind: "text", half: true },
        { path: "data.publisher", label: "สำนักพิมพ์", kind: "text", half: true },
        { path: "data.access", label: "สิทธิ์ดาวน์โหลด", kind: "select", options: ACCESS, required: true, half: true },
        { path: "data.year", label: "ปีที่พิมพ์ (พ.ศ.)", kind: "number", half: true },
        { path: "data.pages", label: "จำนวนหน้า", kind: "number", half: true },
        { path: "data.categories", label: "หมวดหนังสือ", kind: "categories", catType: "book" },
        { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "book" },
        { path: "data.summary", label: "เรื่องย่อ", kind: "textarea" },
        { path: "data.toc", label: "สารบัญ", kind: "lines" },
        { path: "coverUrl", label: "ภาพปกหนังสือ", kind: "image", half: true, hint: "square" },
        { path: "fileUrl", label: "ไฟล์หนังสือ (PDF)", kind: "pdf", half: true },
        { path: "data.fileLink", label: "หรือวางลิงก์ไฟล์ (Google Drive)", kind: "text", half: true, placeholder: "https://drive.google.com/file/d/…",
            hint: "ใช้แทนการอัปโหลด ประหยัดพื้นที่เว็บ · ตั้งค่าแชร์ใน Drive เป็น “ทุกคนที่มีลิงก์ดูได้” · ถ้ามีทั้งสองอย่าง ระบบใช้ไฟล์ที่อัปโหลด" },
        tone, slug,
    ],
    defaults: () => ({ data: { tone: "green", access: "public", toc: [] } }),
    subtitle: i => join(i.data.author, cats(i), accessLabel(i.data.access), i.fileUrl ? "📎 มีไฟล์" : i.data.fileLink ? "🔗 ลิงก์ Drive" : "ยังไม่มีไฟล์"),
    categories: { type: "book", label: "หมวดหนังสือ" },
    publicPath: i => `/knowledge/books/${i.slug}`,
    filter: { path: "data.access", label: "สิทธิ์", options: ACCESS },
};

// ─── Videos ───────────────────────────────────────────────────
export const videoConfig: ContentConfig = {
    type: "video", noun: "วิดีโอ",
    fields: [
        { path: "title", label: "ชื่อวิดีโอ", kind: "text", required: true },
        { path: "data.youtubeUrl", label: "ลิงก์วิดีโอ (YouTube หรือ Facebook)", kind: "text", placeholder: "https://www.youtube.com/watch?v=… หรือ https://www.facebook.com/…/videos/…", hint: "วางลิงก์วิดีโอจาก YouTube หรือ Facebook (โพสต์วิดีโอ / Reels) เพื่อแสดงตัวเล่นบนเว็บ" },
        { path: "data.description", label: "คำอธิบาย", kind: "textarea" },
        { path: "data.program", label: "รายการ / ตอน", kind: "program" },
        { path: "data.categories", label: "หมวดหมู่", kind: "categories", catType: "video", hint: "หมวดกว้าง ๆ เช่น เยาวชน หัวใจ อัลกุรอาน" },
        { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "video" },
        { path: "data.duration", label: "ความยาว", kind: "text", placeholder: "เช่น 12:30", half: true },
        { path: "data.access", label: "สิทธิ์การดู", kind: "select", options: ACCESS, required: true, half: true },
        { path: "date", label: "วันที่เผยแพร่", kind: "date", half: true },
        { path: "coverUrl", label: "ภาพตัวอย่าง (YouTube ไม่ใส่ก็ได้ ระบบดึงภาพให้ · Facebook ควรใส่)", kind: "image" },
        tone, slug,
    ],
    defaults: () => ({ data: { tone: "red", access: "public" } }),
    categories: { type: "video", label: "หมวดหมู่" },
    programs: true,
    subtitle: i => join(i.data.program, i.data.episode && `ตอน ${i.data.episode}`, cats(i), i.data.duration, accessLabel(i.data.access), i.data.youtubeUrl ? (/facebook\.com|fb\.watch/.test(i.data.youtubeUrl) ? "▶ ลิงก์ Facebook" : "▶ ลิงก์ YouTube") : "ยังไม่มีลิงก์วิดีโอ"),
    publicPath: i => `/knowledge/videos/${i.slug}`,
    filter: { path: "data.access", label: "สิทธิ์", options: ACCESS },
};

// ─── Youth Care Q&A ───────────────────────────────────────────
export const qaConfig: ContentConfig = {
    type: "qa", noun: "คำถาม-คำตอบ",
    fields: [
        { path: "title", label: "คำถาม", kind: "text", required: true },
        { path: "data.answer", label: "คำตอบของทีม Youth Care", kind: "longtext" },
        { path: "data.categories", label: "หมวดปัญหา", kind: "categories", catType: "qa" },
        { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "qa" },
        { path: "date", label: "วันที่ตอบ", kind: "date", half: true },
    ],
    defaults: () => ({ data: { answer: "", categories: [] } }),
    subtitle: i => join(cats(i), (i.data.answer || "").slice(0, 80)),
    categories: { type: "qa", label: "หมวดปัญหา" },
    publicPath: () => "/knowledge/qa",
};

// ─── Recommended links ────────────────────────────────────────
export const recommendedConfig: ContentConfig = {
    type: "recommended", noun: "รายการแนะนำ", sortable: true,
    fields: [
        { path: "title", label: "ชื่อรายการ", kind: "text", required: true },
        { path: "data.categories", label: "ประเภท", kind: "categories", catType: "recommended" },
        { path: "data.tags", label: "แท็ก", kind: "tags", tagType: "recommended" },
        { path: "data.source", label: "แหล่งที่มา", kind: "text", half: true },
        { path: "data.description", label: "คำอธิบาย", kind: "textarea" },
        { path: "data.url", label: "ลิงก์", kind: "text", placeholder: "https://…" },
    ],
    defaults: () => ({ data: { categories: [] } }),
    categories: { type: "recommended", label: "ประเภท" },
    subtitle: i => join(cats(i), i.data.source, i.data.url ? "🔗 มีลิงก์" : ""),
    publicPath: () => "/knowledge/recommended",
};

// ─── Committee & partners ─────────────────────────────────────
export const committeeConfig: ContentConfig = {
    type: "committee", noun: "กรรมการ", sortable: true,
    fields: [
        { path: "title", label: "ชื่อ-นามสกุล", kind: "text", required: true },
        { path: "data.position", label: "ตำแหน่ง", kind: "text", required: true, half: true },
        { path: "category", label: "หน่วยงาน", kind: "select", options: opts(SITE_DEPARTMENTS), required: true, half: true },
        { path: "coverUrl", label: "รูปถ่าย", kind: "image", half: true, hint: "square" },
        { path: "data.tone", label: "สีพื้นหลัง (ใช้เมื่อไม่มีรูป)", kind: "tone", half: true },
    ],
    defaults: () => ({ category: SITE_DEPARTMENTS[0], data: { tone: "blue", position: "" } }),
    subtitle: (i: SiteContent) => join(i.data.position, i.category),
    publicPath: () => "/about/committee",
    filter: { path: "category", label: "หน่วยงาน", options: opts(SITE_DEPARTMENTS) },
};

export const partnerConfig: ContentConfig = {
    type: "partner", noun: "พันธมิตร", sortable: true,
    fields: [
        { path: "title", label: "ชื่อองค์กร", kind: "text", required: true },
        { path: "data.categories", label: "ประเภท", kind: "categories", catType: "partner" },
        { path: "data.url", label: "เว็บไซต์", kind: "text", placeholder: "https://…", half: true },
        { path: "data.description", label: "ความร่วมมือ", kind: "textarea" },
        { path: "coverUrl", label: "โลโก้", kind: "image", half: true, hint: "square" },
    ],
    defaults: () => ({ data: { categories: [] } }),
    categories: { type: "partner", label: "ประเภท" },
    subtitle: i => join(cats(i), i.data.description),
    publicPath: () => "/partners",
};
