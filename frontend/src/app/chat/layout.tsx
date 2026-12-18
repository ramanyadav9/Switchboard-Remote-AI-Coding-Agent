"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { auth, conversations, usage } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";
import { AppShell, NavItem, NavSection, PageBody, ShellLoading, SidebarHeader, UserCard } from "@/components/shell/app-shell";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Dialog, MenuItem, MenuSeparator, Popover } from "@/components/ui/overlay";
import { Kbd } from "@/components/ui/surface";
import { serverDate } from "@/lib/time";
import { CONVERSATIONS_CHANGED } from "@/components/chat/parts";

type Conv = {
  id: string;
  title: string | null;
  model: string;
  mode: string;
  message_count: number;
  updated_at: string;
};

function relativeTime(iso: string): string {
  const diff = Date.now() - serverDate(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return serverDate(iso).toLocaleDateString();
}

function groupConversations(convs: Conv[]): { label: string; items: Conv[] }[] {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86400000;
  const weekStart = todayStart - 7 * 86400000;

  const groups: Record<string, Conv[]> = { Today: [], Yesterday: [], "Previous 7 days": [], Older: [] };

  for (const c of convs) {
    const t = serverDate(c.updated_at).getTime();
    if (t >= todayStart) groups["Today"].push(c);
    else if (t >= yesterdayStart) groups["Yesterday"].push(c);
    else if (t >= weekStart) groups["Previous 7 days"].push(c);
    else groups["Older"].push(c);
  }

  return Object.entries(groups)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}

// Pages under /chat that are not conversations; they get the padded page body.
const PAGE_ROUTES = ["/chat/settings", "/chat/skills", "/chat/research", "/chat/agents"];
const RESERVED = ["agents", "settings", "skills", "research"];

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();
  const [user, setUser] = useState<{ email: string; tier: string } | null>(null);
  const [convList, setConvList] = useState<Conv[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [usageData, setUsageData] = useState<{ requests_today: number; tokens_today: number } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [switchingAgent, setSwitchingAgent] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadConversations = useCallback(() => {
    conversations.list()
      .then((list) => { setConvList(list); setListLoaded(true); })
      .catch(() => {
        setListLoaded(true);
        toast("Couldn't load your chats. Check your connection and reload the page.", "error");
      });
  }, [toast]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) { router.push("/login"); return; }
    auth.me()
      .then(setUser)
      .catch(() => { localStorage.removeItem("token"); router.push("/login"); })
      .finally(() => setLoading(false));
    loadConversations();
    usage.stats(1).then(setUsageData).catch(() => {});
  }, [router, loadConversations]);

  useEffect(() => {
    loadConversations();
  }, [pathname, loadConversations]);

  // A conversation page announces finished replies (the backend may have renamed the chat).
  useEffect(() => {
    const onChanged = () => loadConversations();
    window.addEventListener(CONVERSATIONS_CHANGED, onChanged);
    return () => window.removeEventListener(CONVERSATIONS_CHANGED, onChanged);
  }, [loadConversations]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey) {
        if (e.key === "n" || e.key === "N") {
          e.preventDefault();
          handleNewChat();
        }
        if (e.key === "k" || e.key === "K") {
          e.preventDefault();
          if (window.matchMedia("(min-width: 768px)").matches) searchInputRef.current?.focus();
          else setSidebarOpen(true);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  function logout() {
    localStorage.removeItem("token");
    router.push("/login");
  }

  async function handleNewChat() {
    setSidebarOpen(false);
    try {
      const conv = await conversations.create();
      router.push(`/chat/${conv.id}`);
    } catch {
      toast("Couldn't start a new chat. Try again.", "error");
    }
  }

  async function handleAgent() {
    // If viewing an existing plain chat, switch THAT conversation to
    // agent mode (keeps its history). Otherwise start a fresh agent session.
    if (switchingAgent) return;
    const m = pathname.match(/^\/chat\/([^/]+)$/);
    const currentId = m && !RESERVED.includes(m[1]) ? m[1] : null;
    setSwitchingAgent(true);
    try {
      if (currentId) {
        await conversations.update(currentId, { mode: "agent" });
        loadConversations();
        router.push(`/chat/agent/${currentId}`);
      } else {
        const conv = await conversations.create({ mode: "agent" });
        router.push(`/chat/agent/${conv.id}`);
      }
      setSidebarOpen(false);
    } catch {
      toast("Couldn't switch to agent mode. Try again.", "error");
    } finally {
      setSwitchingAgent(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    const { id } = deleteTarget;
    setDeleting(true);
    try {
      await conversations.delete(id);
      loadConversations();
      if (pathname === `/chat/${id}` || pathname === `/chat/agent/${id}`) router.push("/chat");
      setDeleteTarget(null);
      toast("Chat deleted", "success");
    } catch {
      toast("Couldn't delete the chat. Try again.", "error");
    } finally {
      setDeleting(false);
    }
  }

  async function confirmRename() {
    if (!renameTarget || renaming) return;
    const title = renameValue.trim();
    if (!title) return;
    setRenaming(true);
    try {
      await conversations.update(renameTarget.id, { title });
      setConvList((prev) => prev.map((c) => (c.id === renameTarget.id ? { ...c, title } : c)));
      setRenameTarget(null);
      toast("Chat renamed", "success");
    } catch {
      toast("Couldn't rename the chat. Try again.", "error");
    } finally {
      setRenaming(false);
    }
  }

  if (loading) return <ShellLoading />;

  const filteredConvs = searchQuery
    ? convList.filter((c) => (c.title || "").toLowerCase().includes(searchQuery.toLowerCase()))
    : convList;
  const groups = groupConversations(filteredConvs);
  const closeDrawer = () => setSidebarOpen(false);
  const isPage = PAGE_ROUTES.some((r) => pathname.startsWith(r));

  const sidebar = (
    <div className="flex h-full min-h-0 flex-col">
      <SidebarHeader
        trailing={<IconButton icon="close" label="Close sidebar" className="md:hidden" onClick={closeDrawer} />}
      />

      <div className="flex shrink-0 gap-2 px-4 pb-4">
        <Button variant="primary" icon="add" className="flex-1" onClick={handleNewChat}>
          New chat
        </Button>
        <Button
          variant="secondary"
          icon="terminal"
          loading={switchingAgent}
          onClick={handleAgent}
          title="Switch the current chat to agent mode, or start a new agent session"
        >
          Agent
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        <NavSection>
          <NavItem href="/chat" icon="chat" label="Chat" active={pathname === "/chat"} onClick={closeDrawer} />
          <NavItem href="/chat/agents" icon="terminal" label="Agents" active={pathname.startsWith("/chat/agents")} onClick={closeDrawer} />
          <NavItem href="/chat/research" icon="science" label="Research" active={pathname.startsWith("/chat/research")} onClick={closeDrawer} />
          <NavItem href="/chat/skills" icon="psychology" label="Skills" active={pathname.startsWith("/chat/skills")} onClick={closeDrawer} />
          <NavItem href="/dashboard" icon="dashboard" label="API Dashboard" onClick={closeDrawer} />
          <NavItem href="/chat/settings" icon="settings" label="Settings" active={pathname.startsWith("/chat/settings")} onClick={closeDrawer} />
        </NavSection>

        <div className="mt-5 px-4">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[12.5px] font-medium text-fg-3">Chats</span>
            <span className="hidden items-center gap-1 text-[12px] text-fg-4 md:flex"><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span>
          </div>
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats"
            icon="search"
            inputSize="sm"
            aria-label="Search chats"
            className="rounded-full bg-surface"
          />
        </div>

        <div className="mt-2 px-3">
          {!listLoaded && (
            <div className="space-y-2 px-2 pt-2" aria-hidden>
              {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9" />)}
            </div>
          )}
          {listLoaded && convList.length === 0 && (
            <p className="px-3 py-6 text-center text-[13px] leading-relaxed text-fg-3">
              Your chats will appear here.
            </p>
          )}
          {searchQuery && filteredConvs.length === 0 && convList.length > 0 && (
            <p className="px-3 py-6 text-center text-[13px] text-fg-3">No chats match &ldquo;{searchQuery}&rdquo;</p>
          )}
          {groups.map((group) => (
            <div key={group.label} className="mt-3">
              <div className="px-2.5 pb-1 text-[12px] font-medium text-fg-4">{group.label}</div>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((conv) => {
                  const isAgent = conv.mode === "agent";
                  const convPath = isAgent ? `/chat/agent/${conv.id}` : `/chat/${conv.id}`;
                  const isActive = pathname === convPath || pathname === `/chat/${conv.id}` || pathname === `/chat/agent/${conv.id}`;
                  const title = conv.title || "New conversation";
                  const menuOpen = menuFor === conv.id;
                  return (
                    <li key={conv.id} className="group relative">
                      <Link
                        href={convPath}
                        onClick={closeDrawer}
                        aria-current={isActive ? "page" : undefined}
                        className={cx(
                          "flex items-center gap-2.5 rounded-xl py-2 pl-2.5 pr-10 transition-colors duration-150",
                          isActive
                            ? "bg-surface text-fg shadow-sm dark:bg-surface-3 dark:shadow-none"
                            : "text-fg-2 hover:bg-[color-mix(in_srgb,var(--surface)_60%,transparent)] hover:text-fg dark:hover:bg-surface-2",
                        )}
                      >
                        <Icon
                          name={isAgent ? "terminal" : "chat_bubble"}
                          size={15}
                          className={isActive ? "text-fg" : "text-fg-3"}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] leading-snug">{title}</span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-fg-3">
                            {isAgent && <span>Agent</span>}
                            {isAgent && <span aria-hidden>·</span>}
                            <span className="truncate">{conv.model?.split("-")[0]}</span>
                            <span aria-hidden>·</span>
                            <span className="shrink-0">{relativeTime(conv.updated_at)}</span>
                          </span>
                        </span>
                      </Link>
                      <div
                        className={cx(
                          "absolute right-1.5 top-1/2 -translate-y-1/2 transition-opacity",
                          menuOpen ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100",
                        )}
                      >
                        <Popover
                          open={menuOpen}
                          onOpenChange={(v) => setMenuFor(v ? conv.id : null)}
                          align="end"
                          width={180}
                          trigger={(p) => (
                            <IconButton {...p} icon="more_horiz" label={`Options for ${title}`} size="sm" />
                          )}
                        >
                          <MenuItem
                            icon="edit"
                            onClick={() => { setMenuFor(null); setRenameValue(conv.title || ""); setRenameTarget({ id: conv.id, title }); }}
                          >
                            Rename
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem
                            icon="delete"
                            danger
                            onClick={() => { setMenuFor(null); setDeleteTarget({ id: conv.id, title }); }}
                          >
                            Delete
                          </MenuItem>
                        </Popover>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <UserCard email={user?.email} tier={user?.tier} onLogout={logout}>
        {usageData && (
          <>
            <div className="px-2.5 pb-2 pt-1.5">
              <div className="text-[12px] font-medium text-fg-3">Today</div>
              <div className="mt-1 flex items-baseline gap-3 text-[13px] text-fg-2">
                <span><span className="font-semibold text-fg tabular">{usageData.requests_today.toLocaleString()}</span> requests</span>
                <span><span className="font-semibold text-fg tabular">{usageData.tokens_today.toLocaleString()}</span> tokens</span>
              </div>
            </div>
            <MenuSeparator />
          </>
        )}
        <MenuItem icon="settings" href="/chat/settings" onClick={closeDrawer}>Settings</MenuItem>
        <MenuItem icon="dashboard" href="/dashboard" onClick={closeDrawer}>API Dashboard</MenuItem>
        <MenuSeparator />
      </UserCard>
    </div>
  );

  return (
    <AppShell
      sidebar={sidebar}
      drawerOpen={sidebarOpen}
      onDrawerChange={setSidebarOpen}
      mobileAction={<IconButton icon="edit_square" label="New chat" onClick={handleNewChat} />}
    >
      {isPage ? <PageBody>{children}</PageBody> : children}

      <Dialog
        open={!!deleteTarget}
        onClose={() => !deleting && setDeleteTarget(null)}
        dismissible={!deleting}
        icon="delete"
        tone="danger"
        size="sm"
        title="Delete this chat?"
        description={
          <>
            <span className="font-medium text-fg">&ldquo;{deleteTarget?.title}&rdquo;</span>{" "}and all of its messages will be
            permanently removed. This can&rsquo;t be undone.
          </>
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={deleting} data-autofocus>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete} loading={deleting}>
              {deleting ? "Deleting…" : "Delete chat"}
            </Button>
          </>
        }
      />

      <Dialog
        open={!!renameTarget}
        onClose={() => !renaming && setRenameTarget(null)}
        dismissible={!renaming}
        icon="edit"
        size="sm"
        title="Rename chat"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameTarget(null)} disabled={renaming}>Cancel</Button>
            <Button variant="primary" onClick={confirmRename} loading={renaming} disabled={!renameValue.trim()}>
              Save name
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => { e.preventDefault(); confirmRename(); }}>
          <label htmlFor="rename-input" className="sr-only">Chat name</label>
          <Input
            id="rename-input"
            data-autofocus
            value={renameValue}
            maxLength={120}
            onChange={(e) => setRenameValue(e.target.value)}
            placeholder={renameTarget?.title}
          />
        </form>
      </Dialog>
    </AppShell>
  );
}
