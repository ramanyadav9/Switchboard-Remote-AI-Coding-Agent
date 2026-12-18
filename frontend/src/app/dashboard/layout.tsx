"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { auth } from "@/lib/api";
import { AppShell, NavItem, NavSection, PageBody, ShellLoading, SidebarHeader, UserCard } from "@/components/shell/app-shell";
import { IconButton } from "@/components/ui/button";
import { MenuItem, MenuSeparator } from "@/components/ui/overlay";

const mainNav = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/dashboard/keys", label: "API Keys", icon: "vpn_key" },
  { href: "/dashboard/playground", label: "Playground", icon: "terminal" },
  { href: "/dashboard/docs", label: "Docs", icon: "description" },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<{ email: string; tier: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) { router.push("/login"); return; }
    auth.me()
      .then(setUser)
      .catch(() => { localStorage.removeItem("token"); router.push("/login"); })
      .finally(() => setLoading(false));
  }, [router]);

  function logout() {
    localStorage.removeItem("token");
    router.push("/login");
  }

  if (loading) return <ShellLoading label="Opening the developer dashboard…" />;

  const close = () => setSidebarOpen(false);

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col">
      <SidebarHeader
        href="/dashboard"
        trailing={<IconButton icon="close" label="Close sidebar" className="md:hidden" onClick={close} />}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <NavSection title="Developer">
          {mainNav.map((item) => (
            <NavItem
              key={item.href}
              href={item.href}
              icon={item.icon}
              label={item.label}
              active={pathname === item.href}
              onClick={close}
            />
          ))}
        </NavSection>
        <NavSection title="Workspace" className="mt-6">
          <NavItem href="/chat" icon="chat" label="Back to chat" onClick={close} />
        </NavSection>
      </div>
      <UserCard email={user?.email} tier={user?.tier} onLogout={logout}>
        <MenuItem icon="chat" href="/chat">Open chat</MenuItem>
        <MenuItem icon="settings" href="/chat/settings">Settings</MenuItem>
        <MenuSeparator />
      </UserCard>
    </div>
  );

  return (
    <AppShell sidebar={sidebar} drawerOpen={sidebarOpen} onDrawerChange={setSidebarOpen}>
      <PageBody width="wide">{children}</PageBody>
    </AppShell>
  );
}
