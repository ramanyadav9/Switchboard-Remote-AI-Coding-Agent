"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";
import { Button, IconButton } from "@/components/ui/button";
import { Field, Select, Switch, Textarea } from "@/components/ui/field";
import { Badge, Card, CardHeader, Kbd, PageHeader, StatusDot } from "@/components/ui/surface";
import { Segmented } from "@/components/ui/overlay";
import { EmptyState, Notice, Spinner } from "@/components/ui/feedback";
import { CopyButton } from "@/components/code-block";
import { Markdown } from "@/components/markdown";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

type Tab = "chat" | "stt";
type Message = { role: string; content: string; thinking?: string };

function authHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function parseThinkTags(text: string): { thinking: string; content: string } {
  const match = text.match(/^<think>([\s\S]*?)<\/think>\s*([\s\S]*)$/);
  if (match) return { thinking: match[1].trim(), content: match[2].trim() };
  const openMatch = text.match(/^<think>([\s\S]*)$/);
  if (openMatch) return { thinking: openMatch[1].trim(), content: "" };
  return { thinking: "", content: text };
}

function ThinkingBlock({ content, isStreaming }: { content: string; isStreaming?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open || !!isStreaming}
        className="inline-flex items-center gap-1.5 rounded-full py-0.5 text-[13px] text-fg-3 transition-colors hover:text-fg"
      >
        {isStreaming ? (
          <Spinner size={13} />
        ) : (
          <Icon name="chevron_right" size={14} className={cx("transition-transform", open && "rotate-90")} />
        )}
        {isStreaming ? "Thinking..." : open ? "Hide thinking" : "Thought for a moment"}
        {!isStreaming && <span className="text-fg-4">({content.length} chars)</span>}
      </button>
      {(open || isStreaming) && (
        <div className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[13px] leading-relaxed text-fg-3">
          {content}
          {isStreaming && <span className="ml-0.5 inline-block h-3.5 w-1 animate-pulse rounded-sm bg-fg-3 align-middle" />}
        </div>
      )}
    </div>
  );
}

function AssistantHeader({ model }: { model?: string }) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-fg-2">
        <Icon name="smart_toy" size={13} />
      </span>
      <span className="text-[13px] font-medium text-fg-2">Assistant</span>
      {model && <Badge tone="outline" className="min-w-0 max-w-[220px]"><span className="min-w-0 truncate">{model}</span></Badge>}
    </div>
  );
}

function Caret() {
  return <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-fg align-middle" aria-hidden />;
}

function PanelLabel({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-fg-2">
      <Icon name={icon} size={14} className="text-fg-3" />
      {children}
    </div>
  );
}

export default function PlaygroundPage() {
  const [tab, setTab] = useState<Tab>("chat");
  const [configOpen, setConfigOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Playground"
        description="Try models and speech-to-text against your gateway, with your own account."
        actions={
          <>
            <Segmented
              ariaLabel="Playground"
              value={tab}
              onChange={setTab}
              items={[
                { value: "chat", label: "Chat", icon: "forum" },
                { value: "stt", label: "Speech-to-Text", icon: "graphic_eq" },
              ]}
            />
            {/* Mobile config toggle (only for chat tab) */}
            {tab === "chat" && (
              <IconButton
                icon="tune"
                label="Model configuration"
                variant="secondary"
                className="md:hidden"
                active={configOpen}
                onClick={() => setConfigOpen(!configOpen)}
              />
            )}
          </>
        }
      />

      {tab === "chat" ? <ChatPlayground configOpen={configOpen} setConfigOpen={setConfigOpen} /> : <SttPlayground />}
    </div>
  );
}

function RangeField({
  label, value, min, max, step, onChange, width = "w-14",
}: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: string) => void; width?: string;
}) {
  const id = `range-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[13px] font-medium text-fg">{label}</label>
        <span className={cx("rounded-lg border border-line bg-surface px-2 py-0.5 text-center text-[13px] text-fg-2 tabular", width)}>{value}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full accent-fg"
      />
    </div>
  );
}

function ChatPlayground({ configOpen, setConfigOpen }: { configOpen: boolean; setConfigOpen: (v: boolean) => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState("");
  const [streamingThinking, setStreamingThinking] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  const [maxLength, setMaxLength] = useState(2048);
  const [topP, setTopP] = useState(1.0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/v1/models`, { headers: authHeaders() });
        const data = await res.json();
        const ids: string[] = (data?.data || []).map((m: { id: string }) => m.id).filter(Boolean);
        if (ids.length) { setModels(ids); setModel(ids[0]); }
      } catch { /* keep default */ }
    })();
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streaming, streamingThinking]);

  async function send() {
    if (!input.trim() || loading) return;

    const userMsg: Message = { role: "user", content: input };
    const systemMsgs: { role: string; content: string }[] = systemPrompt
      ? [{ role: "system", content: systemPrompt }]
      : [];
    const allMessages = [...messages, userMsg];
    setMessages(allMessages);
    setInput("");
    setLoading(true);
    setStreaming("");
    setStreamingThinking("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`${API_BASE}/v1/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          model,
          messages: [...systemMsgs, ...allMessages.map(m => ({ role: m.role, content: m.content }))],
          stream: true,
          temperature,
          max_tokens: maxLength,
          top_p: topP,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: res.statusText }));
        setMessages([...allMessages, { role: "assistant", content: `Error: ${err.detail || "Request failed"}` }]);
        setLoading(false);
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No stream");

      const decoder = new TextDecoder();
      let buffer = "";
      let rawContent = "";
      let rawThinking = "";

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
          if (data === "[DONE]") break;
          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta;
            if (delta?.content) rawContent += delta.content;
            if (delta?.reasoning_content) rawThinking += delta.reasoning_content;

            const tp = parseThinkTags(rawContent);
            const thinking = rawThinking || tp.thinking;
            const content = tp.content;
            if (thinking) setStreamingThinking(thinking);
            if (content) setStreaming(content);
            else if (rawContent && tp.thinking) setStreaming("");
          } catch { /* skip */ }
        }
      }

      const tp = parseThinkTags(rawContent);
      const finalThinking = rawThinking || tp.thinking;
      const finalContent = tp.content || rawContent;

      setMessages([...allMessages, {
        role: "assistant",
        content: finalContent || "No response",
        thinking: finalThinking || undefined,
      }]);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        const msg = err instanceof Error ? err.message : "Unknown error";
        setMessages([...allMessages, { role: "assistant", content: `Error: ${msg}` }]);
      }
    } finally {
      setStreaming("");
      setStreamingThinking("");
      setLoading(false);
      abortRef.current = null;
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function clearChat() {
    setMessages([]);
    setStreaming("");
    setStreamingThinking("");
  }

  return (
    <Card padded={false} className="relative flex h-[calc(100dvh-15rem)] min-h-[520px] overflow-hidden md:h-[calc(100dvh-17rem)]">
      {/* Mobile config overlay */}
      {configOpen && (
        <div className="animate-overlay-in fixed inset-0 z-40 bg-[var(--overlay)] md:hidden" onClick={() => setConfigOpen(false)} aria-hidden />
      )}

      {/* Left Panel — Model Configuration */}
      <aside
        aria-label="Model configuration"
        className={cx(
          configOpen ? "fixed inset-y-0 left-0 z-50 flex w-[300px] max-w-[85vw] bg-surface shadow-lg" : "hidden",
          "flex-col gap-5 overflow-y-auto border-r border-line p-5",
          "md:static md:z-auto md:flex md:w-[300px] md:max-w-none md:shrink-0 md:bg-surface-2/50 md:shadow-none",
        )}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-fg">
            <Icon name="tune" size={16} className="text-fg-3" />
            Model configuration
          </div>
          <IconButton icon="close" label="Close configuration" size="sm" className="md:hidden" onClick={() => setConfigOpen(false)} />
        </div>

        {/* Model selector */}
        <Field label="Model">
          {({ id }) => (
            <Select id={id} value={model} onChange={(e) => setModel(e.target.value)} disabled={models.length === 0}>
              {models.length === 0 && <option value="">No models available</option>}
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          )}
        </Field>

        {/* System Prompt */}
        <Field label="System prompt" hint="Sent before your messages on every request.">
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={4}
              className="resize-none"
              placeholder="You are a helpful AI assistant..."
            />
          )}
        </Field>

        <RangeField label="Temperature" min={0} max={2} step={0.1} value={temperature} onChange={(v) => setTemperature(parseFloat(v))} />
        <RangeField label="Max Length" min={256} max={8192} step={256} value={maxLength} onChange={(v) => setMaxLength(parseInt(v))} width="w-16" />
        <RangeField label="Top P" min={0} max={1} step={0.05} value={topP} onChange={(v) => setTopP(parseFloat(v))} />

        {messages.length > 0 && (
          <Button variant="ghost" size="sm" icon="delete" onClick={clearChat} className="mt-auto self-center">
            Clear conversation
          </Button>
        )}
      </aside>

      {/* Right Panel — Chat Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-auto px-4 py-6 sm:px-6" aria-live="polite">
          {messages.length === 0 && !streaming && !streamingThinking && !loading && (
            <div className="grid h-full place-items-center">
              <EmptyState
                icon="forum"
                title="Send a message to start chatting"
                description="Replies stream straight from /v1/chat/completions using the configuration on the left."
              />
            </div>
          )}
          <div className="mx-auto flex max-w-[760px] flex-col gap-6">
            {messages.map((m, i) => (
              <div key={i} className="animate-fade-in">
                {m.role === "user" ? (
                  <div className="flex justify-end">
                    <div className="max-w-[min(85%,640px)] whitespace-pre-wrap break-words rounded-3xl rounded-br-lg bg-surface-3 px-4 py-2.5 text-[15px] leading-relaxed text-fg">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div className="min-w-0">
                    <AssistantHeader model={model} />
                    {m.thinking && <ThinkingBlock content={m.thinking} />}
                    {m.content.startsWith("Error: ") ? (
                      <Notice tone="error" title="The request failed">{m.content.slice(7)}</Notice>
                    ) : (
                      <Markdown text={m.content} />
                    )}
                  </div>
                )}
              </div>
            ))}
            {(streaming || streamingThinking) && (
              <div className="min-w-0 animate-fade-in">
                <AssistantHeader model={model} />
                {streamingThinking && (
                  <ThinkingBlock content={streamingThinking} isStreaming={!streaming} />
                )}
                {streaming && <Markdown text={streaming} streaming />}
              </div>
            )}
            {loading && !streaming && !streamingThinking && (
              <div className="flex items-center gap-2 text-[13px] text-fg-3 animate-fade-in">
                <Spinner size={14} />
                Waiting for the model…
              </div>
            )}
          </div>
        </div>

        {/* Input area */}
        <div className="border-t border-line p-3 sm:p-4">
          <div className="mx-auto max-w-[760px]">
            <div className="flex items-center gap-1.5 rounded-2xl border border-line bg-surface py-1.5 pl-4 pr-1.5 transition-colors focus-within:border-line-strong">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
                className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-fg placeholder:text-fg-4 focus:outline-none"
                placeholder="Enter a prompt..."
                aria-label="Prompt"
                disabled={loading}
              />
              <IconButton icon="attach_file" label="Attach file" size="md" />
              {loading ? (
                <IconButton icon="stop" label="Stop generating" variant="primary" onClick={stop} />
              ) : (
                <IconButton icon="send" label="Send" variant="primary" onClick={send} disabled={!input.trim()} />
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-fg-4">
              <span>Direct API · /v1/chat/completions</span>
              <span aria-hidden>&middot;</span>
              <span className="inline-flex items-center gap-1"><Kbd>Enter</Kbd> to send</span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

type SttMode = "live" | "record" | "upload";

function SttPlayground() {
  const [mode, setMode] = useState<SttMode>("live");
  const [file, setFile] = useState<File | null>(null);
  const [transcript, setTranscript] = useState("");
  const [translated, setTranslated] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [liveTranslation, setLiveTranslation] = useState("");
  const [detectedLang, setDetectedLang] = useState("");
  const [detectedEmotion, setDetectedEmotion] = useState("");
  const [loading, setLoading] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [recording, setRecording] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [sttEngine, setSttEngine] = useState<"sensevoice" | "whisper">("sensevoice");
  const [translateEnabled, setTranslateEnabled] = useState(false);
  const [targetLang, setTargetLang] = useState("en");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  function formatTime(s: number) {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  }

  const WS_BASE = API_BASE.replace(/^http/, "ws");
  const audioCtxRef = useRef<AudioContext | null>(null);

  async function startLive() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;

      const token = localStorage.getItem("token") || "";
      let wsUrl = `${WS_BASE}/ws/transcribe?token=${token}&engine=${sttEngine}&language=auto`;
      if (translateEnabled) wsUrl += `&target_language=${targetLang}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        setLiveActive(true);
        setLiveTranscript("");
        setLiveTranslation("");
        setDetectedLang("");
        setDetectedEmotion("");
        setRecordingTime(0);
        timerRef.current = setInterval(() => setRecordingTime((t) => t + 1), 1000);

        if (sttEngine === "sensevoice") {
          const ctx = new AudioContext({ sampleRate: 16000 });
          audioCtxRef.current = ctx;
          await ctx.audioWorklet.addModule("/pcm-processor.js");
          const source = ctx.createMediaStreamSource(stream);
          const worklet = new AudioWorkletNode(ctx, "pcm-processor");
          worklet.port.onmessage = (e: MessageEvent) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(new Uint8Array(e.data));
            }
          };
          source.connect(worklet);
          worklet.connect(ctx.destination);
        } else {
          const recorder = new MediaRecorder(stream);
          recorderRef.current = recorder;
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
              e.data.arrayBuffer().then((buf) => ws.send(new Uint8Array(buf)));
            }
          };
          recorder.start(250);
        }
      };

      ws.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if ((msg.type === "partial" || msg.type === "final") && msg.text) {
            if (sttEngine === "sensevoice") {
              setLiveTranscript((prev) => prev ? prev + " " + msg.text : msg.text);
            } else {
              setLiveTranscript(msg.text);
            }
            if (msg.language) setDetectedLang(msg.language);
            if (msg.emotion) setDetectedEmotion(msg.emotion);
            if (msg.translation) setLiveTranslation(msg.translation);
          }
        } catch { /* ignore */ }
      };

      ws.onerror = () => setLiveTranscript((prev) => prev + "\n[Connection error]");
      ws.onclose = () => setLiveActive(false);
    } catch {
      setLiveTranscript("Error: Microphone access denied");
    }
  }

  function stopLive() {
    recorderRef.current?.stop();
    audioCtxRef.current?.close();
    audioCtxRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: "stop" }));
      setTimeout(() => wsRef.current?.close(), 1000);
    }
    if (timerRef.current) clearInterval(timerRef.current);
    setLiveActive(false);
    setRecordingTime(0);
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType });
        setFile(new File([blob], "recording.webm", { type: recorder.mimeType }));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      setRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => setRecordingTime((t) => t + 1), 1000);
    } catch {
      setTranscript("Error: Microphone access denied");
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    setRecording(false);
    if (timerRef.current) clearInterval(timerRef.current);
    setRecordingTime(0);
  }

  async function doTranslate(text: string) {
    if (!text.trim()) return;
    setTranslating(true);
    try {
      const res = await fetch(`${API_BASE}/me/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ text, target_language: targetLang }),
      });
      const data = await res.json();
      setTranslated(data.translated || "");
    } catch {
      setTranslated("[Translation failed]");
    } finally {
      setTranslating(false);
    }
  }

  async function transcribe() {
    if (!file || loading) return;
    setLoading(true);
    setTranscript("");
    setTranslated("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("model", "whisper-large-v3-turbo");
      const res = await fetch(`${API_BASE}/v1/audio/transcriptions`, {
        method: "POST",
        headers: authHeaders(),
        body: formData,
      });
      const data = await res.json();
      const text = data.text || "No transcription returned";
      setTranscript(text);
      if (translateEnabled && text) await doTranslate(text);
    } catch (err: unknown) {
      setTranscript(`Error: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setLoading(false);
    }
  }


  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      {/* Settings */}
      <Card className="flex flex-col gap-5">
        <Field label="Input">
          <Segmented
            ariaLabel="Input mode"
            value={mode}
            onChange={setMode}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
            items={[
              { value: "live", label: "Live", icon: "stream" },
              { value: "record", label: "Record", icon: "mic" },
              { value: "upload", label: "Upload", icon: "upload_file" },
            ]}
          />
        </Field>

        <div className="border-t border-line" />

        {/* Config: model */}
        <Field label="STT model" hint={sttEngine === "sensevoice" ? "Fast streaming, emotion detection" : "Accurate batch, 99 languages"}>
          <Segmented
            ariaLabel="STT model"
            value={sttEngine}
            onChange={setSttEngine}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
            items={[
              { value: "sensevoice", label: "SenseVoice" },
              { value: "whisper", label: "Whisper" },
            ]}
          />
        </Field>

        <div className="border-t border-line" />

        {/* Config: translate */}
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-fg">Translate after transcription</div>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-fg-3">Auto-detect language, optionally translate via LLM</p>
            </div>
            <Switch checked={translateEnabled} onChange={setTranslateEnabled} label="Translate after transcription" />
          </div>
          {translateEnabled && (
            <Field label="Translate to">
              {({ id }) => (
                <Select id={id} value={targetLang} onChange={(e) => setTargetLang(e.target.value)}>
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="mr">Marathi</option>
                  <option value="es">Spanish</option>
                  <option value="fr">French</option>
                  <option value="de">German</option>
                  <option value="ja">Japanese</option>
                  <option value="zh">Chinese</option>
                  <option value="ar">Arabic</option>
                  <option value="ko">Korean</option>
                </Select>
              )}
            </Field>
          )}
        </div>
      </Card>

      <div className="flex min-w-0 flex-col gap-4">
        {mode === "live" && (
          <Card className="flex flex-col gap-5">
            <CardHeader
              title="Live transcription"
              actions={liveActive && (
                <Badge tone="error">
                  <StatusDot tone="error" pulse />
                  Live {formatTime(recordingTime)}
                </Badge>
              )}
            />
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={liveActive ? stopLive : startLive}
                aria-label={liveActive ? "Stop live transcription" : "Start live transcription"}
                className={cx(
                  "grid h-16 w-16 shrink-0 place-items-center rounded-full shadow-md transition-[transform,background-color] duration-150 hover:scale-[1.03] active:scale-95",
                  liveActive ? "bg-error text-on-error" : "bg-primary text-on-primary",
                )}
              >
                <Icon name={liveActive ? "stop" : "stream"} size={26} />
              </button>
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-fg">{liveActive ? "Listening & transcribing..." : "Start live transcription"}</div>
                <div className="mt-0.5 text-[13px] text-fg-3">{liveActive ? "Auto-detects language per phrase — switch anytime" : "Speak in any language, switch mid-conversation"}</div>
              </div>
            </div>
            <div>
              {(detectedLang || detectedEmotion) && (
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[12.5px] text-fg-3">
                  {detectedLang && (
                    <span className="inline-flex items-center gap-1.5">
                      Language <Badge tone="info">{detectedLang}</Badge>
                    </span>
                  )}
                  {detectedEmotion && (
                    <span className="inline-flex items-center gap-1.5">
                      Emotion <Badge tone="warning">{detectedEmotion}</Badge>
                    </span>
                  )}
                </div>
              )}
              <div aria-live="polite" className="min-h-[120px] whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-4 text-[14px] leading-relaxed text-fg">
                {liveTranscript || <span className="text-fg-4">{liveActive ? "Waiting for speech..." : "Transcript will appear here..."}</span>}
                {liveActive && <Caret />}
              </div>
            </div>
            {liveTranslation && (
              <div className="animate-fade-in">
                <PanelLabel icon="translate">Translation ({targetLang.toUpperCase()})</PanelLabel>
                <div className="whitespace-pre-wrap rounded-xl border border-line-strong bg-surface p-4 text-[14px] leading-relaxed text-fg">
                  {liveTranslation}
                  {liveActive && <Caret />}
                </div>
              </div>
            )}
            {liveTranscript && !liveActive && (
              <div className="flex flex-wrap items-center gap-2">
                <CopyButton text={liveTranscript} label="Copy" className="border border-line" />
                {translateEnabled && !translated && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="translate"
                    onClick={() => doTranslate(liveTranscript)}
                    disabled={translating}
                    loading={translating}
                  >
                    {translating ? "Translating..." : `Translate to ${targetLang.toUpperCase()}`}
                  </Button>
                )}
              </div>
            )}
            {translated && !liveActive && (
              <div className="animate-fade-in">
                <PanelLabel icon="translate">Translation ({targetLang.toUpperCase()})</PanelLabel>
                <div className="whitespace-pre-wrap rounded-xl border border-line-strong bg-surface p-4 text-[14px] leading-relaxed text-fg">{translated}</div>
              </div>
            )}
          </Card>
        )}

        {mode === "record" && (
          <Card className="flex flex-col gap-5">
            <CardHeader title="Record then transcribe" description="Record a clip, then send it to Whisper in one request." />
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={recording ? stopRecording : startRecording}
                aria-label={recording ? "Stop recording" : "Start recording"}
                className={cx(
                  "relative grid h-16 w-16 shrink-0 place-items-center rounded-full shadow-md transition-[transform,background-color] duration-150 hover:scale-[1.03] active:scale-95",
                  recording ? "bg-error text-on-error" : "bg-primary text-on-primary",
                )}
              >
                {recording && <span className="absolute inset-0 animate-ping rounded-full bg-error opacity-25" aria-hidden />}
                <Icon name={recording ? "stop" : "mic"} size={26} className="relative" />
              </button>
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium text-fg">
                  {recording ? (
                    <span className="flex items-center gap-2"><StatusDot tone="error" pulse />Recording... <span className="tabular">{formatTime(recordingTime)}</span></span>
                  ) : file ? file.name : "Click to record"}
                </div>
                <div className="mt-0.5 text-[13px] text-fg-3">{recording ? "Click stop, then transcribe" : "Record audio, then send to Whisper"}</div>
              </div>
            </div>
            <Button variant="primary" block onClick={transcribe} disabled={!file || loading || recording} loading={loading}>
              {loading ? "Transcribing..." : "Transcribe"}
            </Button>
          </Card>
        )}

        {mode === "upload" && (
          <Card className="flex flex-col gap-5">
            <CardHeader title="Upload audio file" description="Pick a recording from your device to transcribe." />
            <label className="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-surface-2 px-4 py-10 text-center transition-colors hover:bg-surface-3 focus-within:border-fg">
              <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] || null)} className="sr-only" />
              <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-surface text-fg-2">
                <Icon name="upload_file" size={20} />
              </span>
              <span className="max-w-full truncate text-[14px] font-medium text-fg">{file ? file.name : "Click to select an audio file"}</span>
              <span className="text-[12.5px] text-fg-3">{file ? "Click to choose a different file" : "Audio files only"}</span>
            </label>
            <Button variant="primary" block onClick={transcribe} disabled={!file || loading} loading={loading}>
              {loading ? "Transcribing..." : "Transcribe"}
            </Button>
          </Card>
        )}

        {/* Transcript + Translation (record/upload) */}
        {transcript && mode !== "live" && (
          <Card className="flex animate-fade-in flex-col gap-4">
            <div>
              <PanelLabel icon="description">Transcript</PanelLabel>
              <div className="whitespace-pre-wrap rounded-xl border border-line bg-surface-2 p-4 text-[14px] leading-relaxed text-fg">{transcript}</div>
            </div>
            {translated && (
              <div>
                <PanelLabel icon="translate">Translation ({targetLang.toUpperCase()})</PanelLabel>
                <div className="whitespace-pre-wrap rounded-xl border border-line-strong bg-surface p-4 text-[14px] leading-relaxed text-fg">{translated}</div>
              </div>
            )}
            {translating && (
              <div className="flex items-center gap-2 text-[13px] text-fg-3">
                <Spinner size={14} />
                Translating...
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
