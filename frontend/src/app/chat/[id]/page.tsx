"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { conversations, chatStream, skills as skillsApi, research as researchApi, search as searchApi } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { Markdown } from "@/components/markdown";
import { LoadingState, Notice } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/surface";
import { Button } from "@/components/ui/button";
import { ChatWelcome } from "@/components/chat/welcome";
import {
  AssistantHeader, announceConversationsChanged, Caret, ComposerChip, ComposerShell, CopyMessage, JumpToLatest, ModelSelector,
  SearchIndicator, SendButton, ThinkingBlock, TypingIndicator, UserBubble, useAutoGrow, useNearBottom, extractSources, isErrorText,
} from "@/components/chat/parts";

type Message = { id?: string; role: string; content: string; thinking?: string; message_type?: string; interrupted?: boolean };

function parseThinkTags(text: string) {
  // Tolerate leading whitespace/newlines the model may emit before <think>.
  const t = text.replace(/^\s+/, "");
  const match = t.match(/^<think>([\s\S]*?)<\/think>\s*([\s\S]*)$/);
  if (match) return { thinking: match[1].trim(), content: match[2].trim() };
  const open = t.match(/^<think>([\s\S]*)$/);
  if (open) return { thinking: open[1].trim(), content: "" };
  return { thinking: "", content: text };
}


/* ---- Main page ---- */

export default function ConversationPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const id = params.id as string;

  const [messages, setMessages] = useState<Message[]>([]);
  const [title, setTitle] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [selectedModel, setSelectedModel] = useState("");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [streamThinking, setStreamThinking] = useState("");
  const [chatMode, setChatMode] = useState<"chat" | "search" | "research">("chat");
  const [researchProgress, setResearchProgress] = useState<{ status: string; round: number; sources: number } | null>(null);
  const [searchPhase, setSearchPhase] = useState<"idle" | "searching" | "reading" | "answering">("idle");
  const [searchResults, setSearchResults] = useState<{ title: string; url: string }[]>([]);
  const [showSkills, setShowSkills] = useState(false);
  const [skillsList, setSkillsList] = useState<{ id: string; name: string; content: string; category: string }[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const promptApplied = useRef(false);
  const pendingSend = useRef<string | null>(null);
  const nearBottom = useNearBottom(scrollRef, !loading);
  useAutoGrow(taRef, input, 220);

  useEffect(() => {
    conversations
      .get(id)
      .then((data) => {
        const m = data.model || "";
        setModel(m);
        setSelectedModel(m);
        setTitle(data.title || null);
        setMessages(
          (data.messages || [])
            .filter((m: { role: string; message_type?: string }) =>
              // Hide agent tool activity in plain chat view
              m.role !== "tool" && m.message_type !== "tool_call"
            )
            .map(
              (m: { id: string; role: string; content: string; thinking?: string; message_type?: string; interrupted?: boolean }) => ({
                id: m.id,
                role: m.role,
                content: m.content,
                thinking: m.thinking || undefined,
                message_type: m.message_type || "text",
                interrupted: m.interrupted || undefined,
              })
            )
        );
        if (!promptApplied.current) {
          const prompt = searchParams.get("prompt");
          if (prompt && (data.messages || []).length === 0) {
            // From the chat home: send straight away. Otherwise just prefill.
            if (searchParams.get("send") === "1") pendingSend.current = prompt;
            else setInput(prompt);
          }
          promptApplied.current = true;
        }
      })
      .catch(() => {
        setLoadError(true);
        toast("Couldn't load this conversation.", "error");
      })
      .finally(() => setLoading(false));
  }, [id, searchParams, toast]);

  useEffect(() => {
    if (loading || !pendingSend.current) return;
    const text = pendingSend.current;
    pendingSend.current = null;
    send(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Only auto-scroll if already near the bottom, so scrolling up to read isn't fought.
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (near) el.scrollTo({ top: el.scrollHeight });
  }, [messages, streamContent, streamThinking]);

  // When a response finishes (streaming ends), snap to the end so the new complete
  // answer is fully visible — even if the user scrolled up while it was generating.
  useEffect(() => {
    if (streaming) return;
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, 120);
    return () => clearTimeout(t);
  }, [streaming]);

  // After a reply: refresh the sidebar, and pick up the title the backend gives a new chat.
  function afterReply() {
    announceConversationsChanged();
    if (!title) conversations.get(id).then((d) => setTitle(d.title || null)).catch(() => {});
  }

  async function send(textOverride?: string) {
    const text = textOverride ?? input;
    if (!text.trim() || streaming) return;
    const userMsg: Message = { role: "user", content: text };
    const updated = [...messages, userMsg];
    setMessages(updated);
    if (textOverride === undefined) setInput("");
    setStreaming(true);
    setStreamContent("");
    setStreamThinking("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await chatStream({
        conversation_id: id,
        content: userMsg.content,
        ...(selectedModel && selectedModel !== model ? { model: selectedModel } : {}),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        const errMsg = err.detail || err.text || "Request failed";
        toast(`Error: ${errMsg}`, "error");
        setMessages([
          ...updated,
          { role: "assistant", content: `Error: ${errMsg}` },
        ]);
        setStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";
      let rawContent = "";
      let rawThinking = "";
      let lastFlush = 0;

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          try {
            const msg = JSON.parse(data);
            if (msg.type === "token") {
              if (msg.content) rawContent += msg.content;
              if (msg.reasoning) rawThinking += msg.reasoning;

              // Throttle to ~15fps — re-parsing the whole message each token lags long answers.
              const now = Date.now();
              if (now - lastFlush > 66) {
                lastFlush = now;
                const parsed = parseThinkTags(rawContent);
                const thinking = rawThinking || parsed.thinking;
                const content = parsed.content;
                if (thinking) setStreamThinking(thinking);
                if (content) setStreamContent(content);
                else if (rawContent && parsed.thinking) setStreamContent("");
              }
            } else if (msg.type === "done") {
              const parsed = parseThinkTags(rawContent);
              const finalThinking = rawThinking || parsed.thinking;
              const finalContent = parsed.content || rawContent;
              setMessages([
                ...updated,
                {
                  role: "assistant",
                  content: finalContent || "No response",
                  thinking: finalThinking || undefined,
                },
              ]);
              setStreamContent("");
              setStreamThinking("");
            } else if (msg.type === "error") {
              toast(`Stream error: ${msg.text}`, "error");
              setMessages([
                ...updated,
                { role: "assistant", content: `Error: ${msg.text}` },
              ]);
              setStreamContent("");
              setStreamThinking("");
            }
          } catch {
            /* skip malformed */
          }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        toast(`Error: ${msg}`, "error");
        setMessages([
          ...updated,
          { role: "assistant", content: `Error: ${msg}` },
        ]);
      }
      setStreamContent("");
      setStreamThinking("");
    } finally {
      afterReply();
      setStreaming(false);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
    if (streamContent || streamThinking) {
      const parsed = parseThinkTags(streamContent);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: parsed.content || streamContent || "",
          thinking: streamThinking || parsed.thinking || undefined,
          interrupted: true,
        },
      ]);
    }
    setStreamContent("");
    setStreamThinking("");
    setStreaming(false);
  }

  async function sendResearch() {
    if (!input.trim() || streaming) return;
    const query = input.trim();
    const userMsg: Message = { role: "user", content: `🔍 **Research:** ${query}` };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput("");
    setStreaming(true);
    setResearchProgress({ status: "planning", round: 0, sources: 0 });

    try {
      const { id: researchId } = await researchApi.start(query, id);
      const res = await researchApi.stream(researchId);
      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(trimmed.slice(6));
            setResearchProgress({ status: data.status, round: data.round || 0, sources: data.sources || 0 });
            if (data.status === "done" && data.report) {
              setMessages([...updated, { role: "assistant", content: data.report }]);
            } else if (data.status === "failed") {
              setMessages([...updated, { role: "assistant", content: `Research failed: ${data.report || "Unknown error"}` }]);
            }
          } catch { /* skip */ }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Research failed";
      setMessages([...updated, { role: "assistant", content: `Error: ${msg}` }]);
      toast(msg, "error");
    } finally {
      afterReply();
      setStreaming(false);
      setResearchProgress(null);
    }
  }

  async function sendWithSearch() {
    if (!input.trim() || streaming) return;
    const query = input.trim();
    const userMsg: Message = { role: "user", content: query };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput("");
    setStreaming(true);
    setStreamContent("");
    setStreamThinking("");
    setSearchPhase("searching");
    setSearchResults([]);

    try {
      const { results } = await searchApi.web(query, 5);
      setSearchPhase("reading");
      setSearchResults(results.map((r: { title: string; url: string }) => ({ title: r.title, url: r.url })));
      await new Promise((r) => setTimeout(r, 800));
      setSearchPhase("answering");
      const searchContext = results.map((r: { title: string; url: string; snippet: string }, i: number) =>
        `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`
      ).join("\n\n");

      const searchPrompt = `Answer this question using the search results below. Cite sources inline with [1], [2], etc. If the results don't contain enough info, say so.\n\nQuestion: ${query}\n\nSearch Results:\n${searchContext}`;

      const controller = new AbortController();
      abortRef.current = controller;

      const res = await chatStream({
        conversation_id: id,
        content: searchPrompt,
        display_content: query,
        model: selectedModel || undefined,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        setMessages([...updated, { role: "assistant", content: `Error: ${err.detail || "Search failed"}` }]);
        setStreaming(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");
      const decoder = new TextDecoder();
      let buffer = "";
      let rawContent = "";
      let rawThinking = "";
      let lastFlush = 0;

      while (true) {
        if (controller.signal.aborted) break;
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const data = trimmed.slice(6);
          try {
            const msg = JSON.parse(data);
            if (msg.type === "token") {
              if (msg.content) rawContent += msg.content;
              if (msg.reasoning) rawThinking += msg.reasoning;
              const now = Date.now();
              if (now - lastFlush > 66) {
                lastFlush = now;
                const parsed = parseThinkTags(rawContent);
                if (rawThinking || parsed.thinking) setStreamThinking(rawThinking || parsed.thinking);
                if (parsed.content) setStreamContent(parsed.content);
              }
            } else if (msg.type === "done") {
              const parsed = parseThinkTags(rawContent);
              const sourcesFooter = "\n\n---\n**Sources:**\n" + results.map((r: { title: string; url: string }, i: number) =>
                `[${i + 1}] [${r.title}](${r.url})`
              ).join("\n");
              setMessages([...updated, {
                role: "assistant",
                content: (parsed.content || rawContent || "No response") + sourcesFooter,
                thinking: rawThinking || parsed.thinking || undefined,
              }]);
              setStreamContent("");
              setStreamThinking("");
            } else if (msg.type === "error") {
              setMessages([...updated, { role: "assistant", content: `Error: ${msg.text}` }]);
            }
          } catch { /* skip */ }
        }
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const msg = err instanceof Error ? err.message : "Search failed";
        setMessages([...updated, { role: "assistant", content: `Error: ${msg}` }]);
        toast(msg, "error");
      }
    } finally {
      afterReply();
      setStreaming(false);
      setStreamContent("");
      setStreamThinking("");
      setSearchPhase("idle");
      setSearchResults([]);
      abortRef.current = null;
    }
  }

  function loadSkills() {
    skillsApi.list().then(setSkillsList).catch(() => {});
  }

  function insertSkill(content: string) {
    setInput((prev) => prev + content);
    setShowSkills(false);
    requestAnimationFrame(() => taRef.current?.focus());
  }

  function submit() {
    if (chatMode === "research") sendResearch();
    else if (chatMode === "search") sendWithSearch();
    else send();
  }

  function pickPreset(prompt: string) {
    setInput(prompt);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(prompt.length, prompt.length);
    });
  }

  if (loading) return <LoadingState label="Loading conversation…" />;

  const placeholder =
    chatMode === "research" ? "What would you like to research?" : chatMode === "search" ? "Search the web…" : "Message Switchboard…";
  const empty = messages.length === 0 && !streaming;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="hidden min-w-0 truncate text-[15px] font-medium text-fg sm:block">{title || "New conversation"}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {selectedModel && selectedModel !== model && <Badge tone="info">Model override active</Badge>}
          <ModelSelector
            value={selectedModel}
            align="end"
            onChange={(m) => {
              const prev = model;
              setSelectedModel(m);
              setModel(m); // update the badge + subsequent sends
              conversations.update(id, { model: m }).catch(() => {
                setSelectedModel(prev); setModel(prev); // revert if it didn't persist
                toast("Couldn't switch model — please retry", "error");
              });
            }}
          />
        </div>
      </div>

      {/* Messages */}
      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} className="h-full overflow-y-auto px-4 sm:px-6">
          <div className="mx-auto w-full max-w-[760px] py-8">
            {loadError && (
              <Notice
                tone="error"
                title="This conversation didn't load"
                action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => window.location.reload()}>Reload</Button>}
              >
                Check that the gateway is reachable, then reload.
              </Notice>
            )}

            {empty && !loadError && (
              <ChatWelcome onPick={pickPreset} compact title="Start the conversation" subtitle="Type below, or pick a starting point." />
            )}

            <div className="flex flex-col gap-8">
              {messages.map((m, i) => (
                <div key={m.id || i} className="animate-fade-in">
                  {m.role === "user" ? (
                    <UserBubble actions={<CopyMessage text={m.content} />}><Markdown text={m.content} /></UserBubble>
                  ) : isErrorText(m.content) ? (
                    <div>
                      <AssistantHeader />
                      <Notice tone="error" title="The reply didn't come through">
                        {m.content.replace(/^(Error: |Research failed: )/, "")}
                      </Notice>
                    </div>
                  ) : (
                    <div className="group/msg">
                      <AssistantHeader />
                      {m.thinking && <ThinkingBlock content={m.thinking} />}
                      {m.content && <Markdown text={m.content} sources={extractSources(m.content)} />}
                      <div className="mt-2 flex items-center gap-1">
                        {m.content && <CopyMessage text={m.content} />}
                        {m.interrupted && (
                          <span className="inline-flex items-center gap-1.5 px-2 text-[12.5px] text-fg-3">
                            <Icon name="stop_circle" size={14} />
                            Stopped by you
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {/* Streaming */}
              {streaming && (streamContent || streamThinking) && (
                <div className="animate-fade-in">
                  <AssistantHeader />
                  {streamThinking && <ThinkingBlock content={streamThinking} isStreaming={!streamContent} />}
                  {streamContent && (
                    <>
                      <Markdown text={streamContent} streaming />
                      <Caret />
                    </>
                  )}
                </div>
              )}

              {streaming && !streamContent && !streamThinking && (
                searchPhase !== "idle" ? (
                  <SearchIndicator phase={searchPhase} results={searchResults} />
                ) : !researchProgress ? (
                  <div>
                    <AssistantHeader />
                    <TypingIndicator />
                  </div>
                ) : null
              )}
            </div>
          </div>
        </div>
        {!nearBottom && !empty && (
          <JumpToLatest onClick={() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" })} />
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6 sm:pb-5">
        <div className="mx-auto w-full max-w-[760px]">
          {/* Research progress */}
          {researchProgress && (
            <div className="mb-3 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs" role="status" aria-live="polite">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-2 text-fg-2">
                <Icon name="science" size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium capitalize text-fg">{researchProgress.status}…</div>
                <div className="text-[12.5px] text-fg-3">
                  {researchProgress.round > 0 ? `Round ${researchProgress.round} of 5` : "Planning the research"}
                  {researchProgress.sources > 0 && ` · ${researchProgress.sources} sources read`}
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-fg transition-[width] duration-500"
                    style={{ width: `${Math.max(8, Math.min(100, (researchProgress.round / 5) * 100))}%` }}
                  />
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={stop}>Cancel</Button>
            </div>
          )}

          <ComposerShell
            above={
              showSkills && (
                <div className="animate-scale-in absolute bottom-full left-0 right-0 z-20 mb-2 max-h-[280px] overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-lg">
                  <div className="flex items-center justify-between px-2.5 pb-1 pt-1.5">
                    <span className="text-[12.5px] font-medium text-fg-3">Skills</span>
                    <span className="text-[12px] text-fg-4">Esc to close</span>
                  </div>
                  {skillsList.length === 0 ? (
                    <p className="px-2.5 py-3 text-[13px] text-fg-3">No skills yet. Create prompt templates on the Skills page.</p>
                  ) : (
                    skillsList.map((skill) => (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => insertSkill(skill.content)}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 text-fg-2">
                          <Icon name="psychology" size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] font-medium text-fg">{skill.name}</span>
                          <span className="block truncate text-[12.5px] text-fg-3">{skill.content.slice(0, 80)}</span>
                        </span>
                        {skill.category && <Badge>{skill.category}</Badge>}
                      </button>
                    ))
                  )}
                </div>
              )
            }
            toolbar={
              <>
                <ComposerChip
                  icon="psychology"
                  label="Skills"
                  active={showSkills}
                  title="Skills (prompt templates)"
                  onClick={() => { if (!showSkills) loadSkills(); setShowSkills(!showSkills); }}
                />
                <ComposerChip
                  icon="search"
                  label="Search"
                  active={chatMode === "search"}
                  title="Web search mode"
                  onClick={() => setChatMode(chatMode === "search" ? "chat" : "search")}
                />
                <ComposerChip
                  icon="travel_explore"
                  label="Research"
                  active={chatMode === "research"}
                  title="Deep research mode"
                  onClick={() => setChatMode(chatMode === "research" ? "chat" : "research")}
                />
                <ComposerChip
                  icon="terminal"
                  label="Agent"
                  title="Switch to Agent Mode"
                  onClick={async () => {
                    try { await conversations.update(id, { mode: "agent" }); } catch {}
                    router.push(`/chat/agent/${id}`);
                  }}
                />
                <div className="flex-1" />
                {streaming ? (
                  <SendButton mode="stop" onClick={stop} />
                ) : (
                  <SendButton
                    mode="send"
                    onClick={submit}
                    disabled={!input.trim()}
                    icon={chatMode === "research" ? "travel_explore" : chatMode === "search" ? "search" : "arrow_upward"}
                    label={chatMode === "research" ? "Start research" : chatMode === "search" ? "Search the web" : "Send message"}
                  />
                )}
              </>
            }
          >
            <label htmlFor="composer" className="sr-only">{placeholder}</label>
            <textarea
              id="composer"
              ref={taRef}
              value={input}
              onChange={(e) => {
                const val = e.target.value;
                setInput(val);
                if (val.endsWith("/")) { loadSkills(); setShowSkills(true); }
                else if (showSkills && !val.includes("/")) setShowSkills(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
                if (e.key === "Escape") setShowSkills(false);
              }}
              rows={1}
              placeholder={placeholder}
              className="block max-h-[220px] w-full resize-none bg-transparent px-5 pb-2 pt-4 text-[15px] leading-relaxed text-fg placeholder:text-fg-4 focus:outline-none"
            />
          </ComposerShell>
          <p className="mt-2 text-center text-[12px] text-fg-4">
            {chatMode === "search" && <span className="font-medium text-fg-3">Web search is on · </span>}
            {chatMode === "research" && <span className="font-medium text-fg-3">Deep research is on · </span>}
            Enter to send · Shift + Enter for a new line · Type / for skills
          </p>
        </div>
      </div>
    </div>
  );
}
