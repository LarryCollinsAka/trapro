"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const navigation = [
    { label: "Dashboard", href: "/", icon: "◫" },
    { label: "Search", href: "/search", icon: "⌕" },
    { label: "Terminology", href: "/terminology", icon: "▤" },
    { label: "Legal Sources", href: "/legal-sources", icon: "▧" },
    { label: "Extraction", href: "/extraction", icon: "⇧" },
];

interface AppShellProps {
    title: string;
    description?: string;
    children: ReactNode;
    userLabel?: string;
    roleLabel?: string;
    onLogout?: () => void;
    loggingOut?: boolean;
}

// Shared layout for all authenticated TRAPRO workspaces.
export default function AppShell({
    title,
    description,
    children,
    userLabel,
    roleLabel,
    onLogout,
    loggingOut = false,
}: AppShellProps) {
    const pathname = usePathname();

    return (
        <div className="min-h-screen bg-[#f5f7fb] text-[#172033] md:flex">
            <aside className="flex w-full flex-col bg-[#101c35] text-white md:fixed md:inset-y-0 md:w-[250px]">
                <div className="border-b border-white/10 px-6 py-6">
                    <Link href="/" className="block">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#356df3] text-xl font-bold">
                                T
                            </div>
                            <div>
                                <p className="text-lg font-semibold">TRAPRO</p>
                                <p className="text-[10px] tracking-widest text-blue-200">
                                    LEGAL KNOWLEDGE
                                </p>
                            </div>
                        </div>
                    </Link>
                </div>

                <div className="px-4 py-5">
                    <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                        Workspace
                    </p>

                    <nav className="space-y-1">
                        {navigation.map((item) => {
                            const active =
                                item.href === "/"
                                    ? pathname === "/"
                                    : pathname === item.href ||
                                      pathname.startsWith(`${item.href}/`);

                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition ${
                                        active
                                            ? "bg-[#263e65] font-semibold text-white"
                                            : "text-slate-300 hover:bg-white/10 hover:text-white"
                                    }`}
                                >
                                    <span className="w-5 text-center text-lg">
                                        {item.icon}
                                    </span>
                                    {item.label}
                                    {active && (
                                        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-blue-300" />
                                    )}
                                </Link>
                            );
                        })}
                    </nav>
                </div>

                <div className="mt-auto border-t border-white/10 p-5">
                    <p className="text-xs text-slate-400">Jurisdiction</p>
                    <p className="mt-1 text-sm font-medium">Cameroon</p>
                    <p className="mt-4 text-[10px] text-slate-500">
                        TRAPRO Legal Knowledge Platform
                    </p>
                </div>
            </aside>

            <main className="min-w-0 flex-1 md:ml-[250px]">
                <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-[#e7eaf0] bg-white/95 px-5 py-4 backdrop-blur md:px-8">
                    <div>
                        <p className="text-xs text-[#778196]">
                            Legal Knowledge Platform / Workspace
                        </p>
                        <h1 className="mt-1 text-xl font-semibold">{title}</h1>
                        {description && (
                            <p className="mt-1 text-sm text-[#778196]">
                                {description}
                            </p>
                        )}
                    </div>

                    {userLabel && (
                        <div className="flex items-center gap-3">
                            <div className="hidden text-right sm:block">
                                <p className="text-sm font-semibold">{userLabel}</p>
                                <p className="text-xs text-[#778196]">
                                    {roleLabel || "User"}
                                </p>
                            </div>

                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#edf3ff] font-semibold text-[#356df3]">
                                {userLabel.charAt(0).toUpperCase()}
                            </div>

                            {onLogout && (
                                <button
                                    onClick={onLogout}
                                    disabled={loggingOut}
                                    className="rounded-lg border border-[#e7eaf0] px-3 py-2 text-xs font-medium text-[#536078] hover:bg-slate-50 disabled:opacity-50"
                                >
                                    {loggingOut ? "Signing out..." : "Sign out"}
                                </button>
                            )}
                        </div>
                    )}
                </header>

                <div className="mx-auto max-w-[1500px] p-5 md:p-8">
                    {children}
                </div>
            </main>
        </div>
    );
}
