"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarRange, ChevronLeft, Ellipsis, Footprints, SunMedium, Utensils } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Today", icon: SunMedium },
  { href: "/plan", label: "Plan", icon: CalendarRange },
  { href: "/log", label: "Log", icon: Footprints },
  { href: "/fuel", label: "Fuel", icon: Utensils },
  { href: "/more", label: "More", icon: Ellipsis },
];

/** Screens opened from More. They get a Back bar that returns to More. */
const MORE_SUBSCREENS: Record<string, string> = { "/body": "Body", "/progress": "Progress" };

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const subTitle = MORE_SUBSCREENS[pathname.replace(/\/$/, "")];
  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg">
      <main className={cn("safe-pb px-4", subTitle ? "pt-0" : "pt-[max(0.75rem,env(safe-area-inset-top))]")}>
        {subTitle ? (
          <div className="sticky top-0 z-30 -mx-4 mb-3 border-b border-border bg-background/95 px-2 pt-[max(0.25rem,env(safe-area-inset-top))] backdrop-blur">
            <Link
              href="/more"
              aria-label="Back to More"
              className="-ml-0 inline-flex min-h-12 min-w-12 items-center gap-1 rounded-full pr-4 pl-2 text-base font-medium text-primary active:bg-muted"
            >
              <ChevronLeft className="size-6" />
              More
            </Link>
            <span className="sr-only">{subTitle}</span>
          </div>
        ) : null}
        {children}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-lg border-t border-border bg-background/95 backdrop-blur">
        <ul className="grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {ITEMS.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : item.href === "/more"
                  ? pathname.startsWith("/more") || Boolean(subTitle)
                  : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={cn(
                    "flex h-14 flex-col items-center justify-center gap-0.5 text-[11px]",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <Icon className="size-5" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
