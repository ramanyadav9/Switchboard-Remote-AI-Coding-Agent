"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { conversations } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ChatWelcome } from "@/components/chat/welcome";
import { ComposerShell, SendButton, useAutoGrow } from "@/components/chat/parts";
import { ButtonLink } from "@/components/ui/button";

export default function ChatPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [creating, setCreating] = useState(false);
  const [input, setInput] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(taRef, input);

  // Opens a new conversation. With text, the conversation page sends it right away.
  async function openLine(text?: string) {
    if (creating) return;
    setCreating(true);
    try {
      const conv = await conversations.create();
      const prompt = text?.trim();
      router.push(prompt ? `/chat/${conv.id}?prompt=${encodeURIComponent(prompt)}&send=1` : `/chat/${conv.id}`);
    } catch {
      toast("Couldn't start a new chat. Try again.", "error");
      setCreating(false);
    }
  }

  function pick(prompt: string) {
    setInput(prompt);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(prompt.length, prompt.length);
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-8">
        <div className="flex min-h-full flex-col justify-center">
          <ChatWelcome onPick={pick} disabled={creating} />
        </div>
      </div>

      <div className="shrink-0 px-4 pb-4 pt-2 sm:px-8 sm:pb-6">
        <div className="mx-auto w-full max-w-[760px]">
          <form
            onSubmit={(e) => { e.preventDefault(); if (input.trim()) openLine(input); }}
          >
            <ComposerShell
              toolbar={
                <>
                  <ButtonLink href="/dashboard/playground" variant="ghost" size="sm" icon="science">Playground</ButtonLink>
                  <ButtonLink href="/chat/agents" variant="ghost" size="sm" icon="terminal">Agent console</ButtonLink>
                  <div className="flex-1" />
                  <SendButton mode="send" disabled={!input.trim() || creating} onClick={() => openLine(input)} />
                </>
              }
            >
              <label htmlFor="home-composer" className="sr-only">Message</label>
              <textarea
                id="home-composer"
                ref={taRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    if (input.trim()) openLine(input);
                  }
                }}
                rows={2}
                autoFocus
                disabled={creating}
                placeholder="Message Switchboard…"
                className="block max-h-[200px] w-full resize-none bg-transparent px-5 pb-2 pt-4 text-[15px] leading-relaxed text-fg placeholder:text-fg-4 focus:outline-none"
              />
            </ComposerShell>
          </form>
          <p className="mt-2.5 text-center text-[12px] text-fg-4">
            {creating ? "Opening a new chat…" : "Enter to send · Shift + Enter for a new line · Runs on your own hardware"}
          </p>
        </div>
      </div>
    </div>
  );
}
