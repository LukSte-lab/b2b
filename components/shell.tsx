"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarRange, Ellipsis, Footprints, SunMedium, Utensils } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Today", icon: SunMedium },
  { href: "/plan", label: "Plan", icon: CalendarRange },
  { href: "/log", label: "Log", icon: Footprints },
  { href: "/fuel", label: "Fuel", icon: Utensils },
  { href: "/more", label: "More", icon: Ellipsis },
];

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="mx-auto min-h-dvh w-full max-w-lg">
      <main className="safe-pb px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-lg border-t border-border bg-background/95 backdrop-blur">
        <ul className="grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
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
