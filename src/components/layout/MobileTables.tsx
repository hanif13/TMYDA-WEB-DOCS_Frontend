"use client";

import { useEffect } from "react";

/**
 * Phones show tables as cards (see globals.css). This copies each column heading onto its cells
 * (data-label) so the card rows keep their labels. Nothing is added or removed from the data.
 */
export function MobileTables() {
    useEffect(() => {
        const label = () => {
            document.querySelectorAll<HTMLTableElement>("main table").forEach(table => {
                const heads = Array.from(table.querySelectorAll<HTMLElement>("thead th")).map(h => (h.textContent || "").trim());
                if (!heads.length) return;
                table.querySelectorAll<HTMLTableRowElement>("tbody tr").forEach(tr => {
                    Array.from(tr.children).forEach((td, i) => {
                        const el = td as HTMLElement;
                        if (heads[i] && el.dataset.label !== heads[i]) el.dataset.label = heads[i];
                    });
                });
            });
        };
        label();
        const mo = new MutationObserver(() => label());
        mo.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });
        return () => mo.disconnect();
    }, []);
    return null;
}
