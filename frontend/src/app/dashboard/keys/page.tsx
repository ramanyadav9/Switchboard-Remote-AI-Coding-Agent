"use client";

import { useCallback, useEffect, useState } from "react";
import { keys, models as modelsApi } from "@/lib/api";
import { useToast } from "@/components/toast";
import { copyToClipboard } from "@/lib/clipboard";
import { Icon } from "@/components/icon";
import { cx } from "@/lib/cx";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { Dialog, Segmented } from "@/components/ui/overlay";
import { EmptyState, Notice, Skeleton } from "@/components/ui/feedback";
import { CodeBlock } from "@/components/code-block";
import { serverDate } from "@/lib/time";

type SnippetMode = "chat" | "stt" | "realtime";
type SnippetLang = "curl" | "python" | "node";

function CodeSnippets({ apiKey }: { apiKey: string }) {
  const [mode, setMode] = useState<SnippetMode>("chat");
  const [lang, setLang] = useState<SnippetLang>("curl");
  const [modelName, setModelName] = useState("your-model");

  useEffect(() => {
    modelsApi.list()
      .then((res: { data?: { id: string }[] }) => { const id = res?.data?.[0]?.id; if (id) setModelName(id); })
      .catch(() => {});
  }, []);

  const BASE_URL = typeof window !== "undefined" ? window.location.origin : "https://your-server";
  const WS_URL = BASE_URL.replace(/^http/, "ws");

  const snippets: Record<SnippetMode, Record<SnippetLang, string>> = {
    chat: {
      curl: `curl ${BASE_URL}/v1/chat/completions \\
  -H "Authorization: Bearer ${apiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${modelName}",
    "messages": [{"role": "user", "content": "Hello!"}]
  }'`,
      python: `from openai import OpenAI

client = OpenAI(
    base_url="${BASE_URL}/v1",
    api_key="${apiKey}"
)

response = client.chat.completions.create(
    model="${modelName}",
    messages=[{"role": "user", "content": "Hello!"}]
)
print(response.choices[0].message.content)`,
      node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${BASE_URL}/v1",
  apiKey: "${apiKey}",
});

const response = await client.chat.completions.create({
  model: "${modelName}",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(response.choices[0].message.content);`,
    },
    stt: {
      curl: `# Transcribe an audio file
curl ${BASE_URL}/v1/audio/transcriptions \\
  -H "Authorization: Bearer ${apiKey}" \\
  -F file=@audio.wav \\
  -F model=whisper-large-v3-turbo`,
      python: `from openai import OpenAI

client = OpenAI(
    base_url="${BASE_URL}/v1",
    api_key="${apiKey}"
)

with open("audio.wav", "rb") as f:
    transcript = client.audio.transcriptions.create(
        model="whisper-large-v3-turbo",
        file=f
    )
print(transcript.text)`,
      node: `import OpenAI from "openai";
import fs from "fs";

const client = new OpenAI({
  baseURL: "${BASE_URL}/v1",
  apiKey: "${apiKey}",
});

const transcript = await client.audio.transcriptions.create({
  model: "whisper-large-v3-turbo",
  file: fs.createReadStream("audio.wav"),
});
console.log(transcript.text);`,
    },
    realtime: {
      curl: `# WebSocket real-time transcription
# Connect with your API key as token:
# ${WS_URL}/ws/transcribe?token=${apiKey}

# Test with websocat:
echo '{"action":"stop"}' | websocat \\
  "${WS_URL}/ws/transcribe?token=${apiKey}"`,
      python: `import asyncio
import websockets
import pyaudio

API_KEY = "${apiKey}"
WS_URL = f"${WS_URL}/ws/transcribe?token={API_KEY}"

async def live_transcribe():
    async with websockets.connect(WS_URL) as ws:
        print("Connected. Speak into your mic...")

        # Capture mic audio
        pa = pyaudio.PyAudio()
        stream = pa.open(format=pyaudio.paInt16,
                         channels=1, rate=16000,
                         input=True, frames_per_buffer=4096)

        async def send_audio():
            while True:
                data = stream.read(4096, exception_on_overflow=False)
                await ws.send(data)
                await asyncio.sleep(0.1)

        async def recv_text():
            async for msg in ws:
                import json
                result = json.loads(msg)
                if result.get("text"):
                    print(f">> {result['text']}")

        await asyncio.gather(send_audio(), recv_text())

asyncio.run(live_transcribe())`,
      node: `// Real-time transcription via WebSocket
const WebSocket = require("ws");

const API_KEY = "${apiKey}";
const ws = new WebSocket(
  \`${WS_URL}/ws/transcribe?token=\${API_KEY}\`
);

ws.on("open", () => {
  console.log("Connected. Send audio binary frames...");

  // Example: read audio file in chunks
  const fs = require("fs");
  const stream = fs.createReadStream("audio.wav", {
    highWaterMark: 4096,
  });
  stream.on("data", (chunk) => ws.send(chunk));
  stream.on("end", () => {
    ws.send(JSON.stringify({ action: "stop" }));
  });
});

ws.on("message", (data) => {
  const msg = JSON.parse(data.toString());
  if (msg.text) console.log(">>", msg.text);
  if (msg.type === "done") ws.close();
});`,
    },
  };

  const code = snippets[mode][lang];

  return (
    <div className="mt-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          ariaLabel="Snippet type"
          size="sm"
          value={mode}
          onChange={setMode}
          items={[
            { value: "chat", label: "LLM chat" },
            { value: "stt", label: "Transcription" },
            { value: "realtime", label: "Real-time STT" },
          ]}
        />
        <Segmented
          ariaLabel="Language"
          size="sm"
          value={lang}
          onChange={setLang}
          items={[
            { value: "curl", label: "cURL" },
            { value: "python", label: "Python" },
            { value: "node", label: "Node.js" },
          ]}
        />
      </div>
      <CodeBlock code={code} lang={lang} maxHeight={320} className="mb-0 mt-3" />
    </div>
  );
}

type KeyRow = { id: string; name: string; key_prefix: string; models_allowed: string[]; status: string; created_at: string };

function createdLabel(k: KeyRow) {
  return `${k.status !== "active" ? "Revoked" : "Created"} ${serverDate(k.created_at).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })}`;
}

function StatusBadge({ status }: { status: string }) {
  return status === "active"
    ? <Badge tone="success" dot>Active</Badge>
    : <Badge tone="error" dot>Revoked</Badge>;
}

function ModelChips({ models }: { models: string[] }) {
  if (!models.length) return <span className="text-[13px] text-fg-3">All models</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {models.map((m) => <Badge key={m} tone="neutral">{m}</Badge>)}
    </div>
  );
}

export default function KeysPage() {
  const [keyList, setKeyList] = useState<KeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [newSttEngine, setNewSttEngine] = useState("sensevoice");
  const [newSttLang, setNewSttLang] = useState("auto");
  const [newSttTarget, setNewSttTarget] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [keyCopied, setKeyCopied] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [revokeTarget, setRevokeTarget] = useState<{ id: string; name: string } | null>(null);
  const [revoking, setRevoking] = useState(false);
  const { toast } = useToast();

  // Stable handlers: Dialog re-runs its focus effect whenever onClose changes identity.
  const closeCreate = useCallback(() => setShowCreate(false), []);
  const closeCreated = useCallback(() => setCreatedKey(null), []);
  const closeRevoke = useCallback(() => setRevokeTarget(null), []);

  function loadKeys() {
    keys.list().then(setKeyList).catch(() => {}).finally(() => setLoading(false));
  }

  useEffect(() => { loadKeys(); }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const result = await keys.create(newKeyName, {
        stt_engine: newSttEngine,
        stt_language: newSttLang,
        stt_target_language: newSttTarget || null,
      });
      setCreatedKey(result.key);
      setNewKeyName("");
      setShowCreate(false);
      loadKeys();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to create key", "error");
    } finally {
      setCreating(false);
    }
  }

  // Confirmation now happens in the revoke dialog (was window.confirm).
  async function handleRevoke(id: string) {
    setRevoking(true);
    try {
      await keys.revoke(id);
      toast("Key revoked", "success");
      loadKeys();
      setRevokeTarget(null);
    } catch {
      toast("Failed to revoke key", "error");
    } finally {
      setRevoking(false);
    }
  }

  function copyKey() {
    if (!createdKey) return;
    copyToClipboard(createdKey);
    setKeyCopied(true);
    setTimeout(() => setKeyCopied(false), 2000);
  }

  const filteredKeys = searchQuery
    ? keyList.filter((k) => k.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : keyList;
  const activeCount = keyList.filter((k) => k.status === "active").length;

  const revokeButton = (k: KeyRow) =>
    k.status === "active" ? (
      <Button variant="danger-ghost" size="sm" icon="link_off" onClick={() => setRevokeTarget({ id: k.id, name: k.name })}>
        Revoke
      </Button>
    ) : (
      <Button variant="ghost" size="sm" icon="delete" disabled title="Deleting revoked keys isn't available yet">
        Delete
      </Button>
    );

  return (
    <div>
      <PageHeader
        title="API Keys"
        description="Manage authentication keys for your Switchboard environments."
        actions={
          <Button variant="primary" icon="add" onClick={() => { setShowCreate(true); setCreatedKey(null); }}>
            Create key
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
      {/* Keys list */}
      <Card padded={false} className="overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <CardHeader
            title="Keys"
            description={loading ? "Loading…" : `${activeCount} active of ${keyList.length} total`}
          />
          <div className="w-full sm:w-[260px]">
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              icon="search"
              inputSize="sm"
              placeholder="Search keys"
              aria-label="Search keys"
              type="text"
            />
          </div>
        </div>

        {loading ? (
          <div className="space-y-3 border-t border-line p-5 sm:px-6" aria-label="Loading keys">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}
          </div>
        ) : filteredKeys.length === 0 ? (
          <div className="border-t border-line">
            {searchQuery ? (
              <EmptyState compact icon="search" title="No keys match your search" description={`Nothing is named like “${searchQuery}”.`} />
            ) : (
              <EmptyState
                icon="vpn_key"
                title="No API keys yet"
                description="Create one to get started. You'll use it as the Bearer token for /v1 requests."
                action={
                  <Button variant="primary" icon="add" onClick={() => { setShowCreate(true); setCreatedKey(null); }}>
                    Create key
                  </Button>
                }
              />
            )}
          </div>
        ) : (
          <>
            {/* Desktop / tablet table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-y border-line bg-surface-2 text-[12.5px] text-fg-3">
                    <th scope="col" className="px-6 py-2.5 font-medium">Name</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Key prefix</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Allowed models</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                    <th scope="col" className="px-6 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-[14px]">
                  {filteredKeys.map((k) => (
                    <tr key={k.id} className={cx("transition-colors hover:bg-surface-2/60", k.status !== "active" && "opacity-60")}>
                      <td className="px-6 py-3.5">
                        <div className={cx("font-medium text-fg", k.status !== "active" && "line-through decoration-fg-3")}>{k.name}</div>
                        <div className="mt-0.5 text-[12.5px] text-fg-3">{createdLabel(k)}</div>
                      </td>
                      <td className="px-3 py-3.5">
                        <code className="code-surface rounded-md px-1.5 py-0.5 text-[12.5px]">{k.key_prefix}</code>
                      </td>
                      <td className="px-3 py-3.5"><ModelChips models={k.models_allowed} /></td>
                      <td className="px-3 py-3.5"><StatusBadge status={k.status} /></td>
                      <td className="px-6 py-3.5 text-right">{revokeButton(k)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-line border-t border-line md:hidden">
              {filteredKeys.map((k) => (
                <li key={k.id} className={cx("flex flex-col gap-3 px-5 py-4", k.status !== "active" && "opacity-60")}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className={cx("truncate font-medium text-fg", k.status !== "active" && "line-through decoration-fg-3")}>{k.name}</div>
                      <div className="mt-0.5 text-[12.5px] text-fg-3">{createdLabel(k)}</div>
                    </div>
                    <StatusBadge status={k.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="code-surface rounded-md px-1.5 py-0.5 text-[12.5px]">{k.key_prefix}</code>
                    <ModelChips models={k.models_allowed} />
                  </div>
                  <div>{revokeButton(k)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {/* Guidance */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            icon="shield"
            title="Security best practices"
            description="Never expose your live API keys in client-side code. Use environment variables and proxy requests through your backend. Rotate keys periodically or if you suspect a leak."
          />
          <div className="mt-4 pl-12">
            <ButtonLink href="/dashboard/docs#authentication" variant="secondary" size="sm" iconRight="arrow_forward">
              Read documentation
            </ButtonLink>
          </div>
        </Card>
        <Card>
          <CardHeader
            icon="tune"
            title="Need finer control?"
            description="Enterprise plans include IP whitelisting, usage quotas per key, and detailed audit logs."
          />
          <div className="mt-4 pl-12">
            <Button variant="secondary" size="sm">Upgrade plan</Button>
          </div>
        </Card>
      </div>
      </div>

      {/* Create key */}
      <Dialog
        open={showCreate && !createdKey}
        onClose={closeCreate}
        dismissible={!creating}
        icon="vpn_key"
        size="lg"
        title="Create API key"
        description="Name the key after where it will be used. You'll see the full key once, right after it's created."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreate(false)} disabled={creating}>Cancel</Button>
            <Button variant="primary" type="submit" form="create-key-form" loading={creating}>
              {creating ? "Creating…" : "Create key"}
            </Button>
          </>
        }
      >
        <form id="create-key-form" onSubmit={handleCreate} className="flex flex-col gap-5">
          <Field label="Key name" required hint="For example production-web or staging-backend.">
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="e.g. production-web, staging-backend"
                required
                data-autofocus
              />
            )}
          </Field>

          <fieldset className="rounded-2xl border border-line bg-surface-2/50 p-4">
            <legend className="flex items-center gap-2 px-1 text-[13px] font-medium text-fg">
              <Icon name="graphic_eq" size={14} className="text-fg-3" />
              Speech-to-text defaults
            </legend>
            <div className="mt-1 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Engine">
                <Segmented
                  ariaLabel="Engine"
                  size="sm"
                  value={newSttEngine}
                  onChange={setNewSttEngine}
                  className="w-full [&>button]:flex-1 [&>button]:justify-center"
                  items={[
                    { value: "sensevoice", label: "SenseVoice" },
                    { value: "whisper", label: "Whisper" },
                  ]}
                />
              </Field>
              <Field label="Language">
                {({ id }) => (
                  <Select id={id} value={newSttLang} onChange={(e) => setNewSttLang(e.target.value)}>
                    <option value="auto">Auto-detect</option>
                    <option value="en">English</option>
                    <option value="hi">Hindi</option>
                    <option value="mr">Marathi</option>
                    <option value="ja">Japanese</option>
                    <option value="zh">Chinese</option>
                    <option value="ko">Korean</option>
                    <option value="es">Spanish</option>
                    <option value="fr">French</option>
                    <option value="de">German</option>
                    <option value="ar">Arabic</option>
                  </Select>
                )}
              </Field>
              <Field label="Translate to">
                {({ id }) => (
                  <Select id={id} value={newSttTarget} onChange={(e) => setNewSttTarget(e.target.value)}>
                    <option value="">None</option>
                    <option value="en">English</option>
                    <option value="hi">Hindi</option>
                    <option value="mr">Marathi</option>
                    <option value="es">Spanish</option>
                    <option value="fr">French</option>
                    <option value="de">German</option>
                  </Select>
                )}
              </Field>
            </div>
          </fieldset>
        </form>
      </Dialog>

      {/* Save the new key: only closes through the explicit button */}
      <Dialog
        open={!!createdKey}
        onClose={closeCreated}
        dismissible={false}
        hideClose
        icon="info"
        size="xl"
        title="Save your new API key"
        description="For security reasons, this key won't be shown again. Please copy it immediately."
        footer={
          <Button variant="primary" icon="check" onClick={() => setCreatedKey(null)}>
            I&apos;ve saved my key
          </Button>
        }
      >
        {createdKey && (
          <>
            <div className="code-surface flex items-center gap-3 rounded-xl py-1.5 pl-4 pr-1.5">
              <code className="min-w-0 flex-1 truncate text-[14px]" title={createdKey}>{createdKey}</code>
              <Button variant={keyCopied ? "subtle" : "primary"} size="sm" icon={keyCopied ? "check" : "content_copy"} onClick={copyKey}>
                {keyCopied ? "Copied" : "Copy key"}
              </Button>
            </div>
            <Notice tone="warning" className="mt-3">
              Store it in a secret manager or environment variable, not in client-side code.
            </Notice>
            <div className="mt-6 text-[13px] font-medium text-fg">Try it now</div>
            <p className="mt-0.5 text-[13px] text-fg-3">These snippets already include your new key.</p>
            <CodeSnippets apiKey={createdKey} />
          </>
        )}
      </Dialog>

      {/* Revoke confirmation */}
      <Dialog
        open={!!revokeTarget}
        onClose={closeRevoke}
        dismissible={!revoking}
        icon="link_off"
        tone="danger"
        size="sm"
        title="Revoke this key?"
        description={
          <>
            Apps using <span className="font-medium text-fg">{revokeTarget?.name}</span> will stop working immediately.
            This cannot be undone.
          </>
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setRevokeTarget(null)} disabled={revoking} data-autofocus>Cancel</Button>
            <Button variant="danger" loading={revoking} onClick={() => revokeTarget && handleRevoke(revokeTarget.id)}>
              Revoke key
            </Button>
          </>
        }
      />
    </div>
  );
}
