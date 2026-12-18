"use client";

import { useEffect, useState, useCallback } from "react";
import { auth, userSettings, providers } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon, type IconName } from "@/components/icon";
import { cx } from "@/lib/cx";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { Field, Input, Select, Switch, Textarea } from "@/components/ui/field";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { Dialog } from "@/components/ui/overlay";
import { LoadingState, Spinner } from "@/components/ui/feedback";

type ProviderTemplate = {
  name: string;
  base_url: string;
  icon: string;
  hint: string;
};

type ProviderEntry = {
  id: string;
  provider: string;
  name: string;
  base_url: string;
  api_key_masked: string;
  models: string[];
  is_enabled: boolean;
  created_at: string;
};

type ModelEntry = {
  id: string;
  provider: string;
  name: string;
};

function providerIcon(name?: string): IconName {
  if (!name) return "smart_toy";
  return name as IconName;
}

function IconTile({ name }: { name: IconName }) {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2">
      <Icon name={name} size={18} />
    </span>
  );
}

/* ================================================
   Provider row
   ================================================ */
function ProviderCard({
  entry,
  templateIcon,
  onToggle,
  onRefresh,
  onUpdate,
  onDelete,
}: {
  entry: ProviderEntry;
  templateIcon?: string;
  onToggle: () => void;
  onRefresh: () => void;
  onUpdate: (data: { api_key?: string; base_url?: string; name?: string }) => Promise<void>;
  onDelete: () => void | Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [editKey, setEditKey] = useState("");
  const [editName, setEditName] = useState(entry.name);
  const [editBaseUrl, setEditBaseUrl] = useState(entry.base_url);
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [removing, setRemoving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const data: { api_key?: string; base_url?: string; name?: string } = {};
      if (editKey) data.api_key = editKey;
      if (editName !== entry.name) data.name = editName;
      if (editBaseUrl !== entry.base_url) data.base_url = editBaseUrl;
      await onUpdate(data);
      setEditing(false);
      setEditKey("");
    } finally {
      setSaving(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    try {
      await onDelete();
    } finally {
      setRemoving(false);
      setConfirmDelete(false);
    }
  }

  return (
    <div className="px-5 py-5 sm:px-6">
      <div className={cx("transition-opacity", !entry.is_enabled && "opacity-60")}>
        {/* Header row */}
        <div className="flex items-start gap-3">
          <IconTile name={providerIcon(templateIcon)} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[15px] font-semibold text-fg">{entry.name}</span>
              {!entry.is_enabled && <Badge tone="outline">Off</Badge>}
            </div>
            <p className="mt-0.5 truncate text-[13px] text-fg-3">
              API key <span className="text-fg-2">{showKey ? entry.api_key_masked : entry.api_key_masked}</span>
            </p>
          </div>
          <div className="pt-2" title={entry.is_enabled ? "Disable provider" : "Enable provider"}>
            <Switch
              checked={entry.is_enabled}
              onChange={() => onToggle()}
              label={entry.is_enabled ? `Disable ${entry.name}` : `Enable ${entry.name}`}
            />
          </div>
        </div>

        {/* Models */}
        {entry.models && entry.models.length > 0 ? (
          <div className="mt-3 flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto sm:pl-[52px]">
            {entry.models.map((m) => (
              <Badge key={m} tone="neutral" className="max-w-full">
                <span className="truncate">{m}</span>
              </Badge>
            ))}
          </div>
        ) : (
          <p className="mt-3 flex items-center gap-1.5 text-[13px] text-error sm:pl-[52px]">
            <Icon name="warning" size={14} />
            No models found. Check your API key.
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="mt-3 flex flex-wrap items-center gap-1 sm:pl-[46px]">
        <Button size="sm" variant="ghost" icon="refresh" loading={refreshing} onClick={handleRefresh}>
          Refresh models
        </Button>
        <Button
          size="sm"
          variant={editing ? "subtle" : "ghost"}
          icon="edit"
          aria-expanded={editing}
          onClick={() => { setEditing(!editing); setConfirmDelete(false); }}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="danger-ghost"
          icon="delete"
          onClick={() => { setConfirmDelete(true); setEditing(false); }}
        >
          Remove
        </Button>
      </div>

      {/* Inline edit form */}
      {editing && (
        <div className="mt-4 space-y-4 rounded-xl border border-line bg-surface-2 p-4 sm:ml-[52px]">
          <Field label="Display name">
            {({ id }) => <Input id={id} value={editName} onChange={(e) => setEditName(e.target.value)} />}
          </Field>
          <Field label="New API key" hint="Leave blank to keep the current key.">
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type={showKey ? "text" : "password"}
                value={editKey}
                onChange={(e) => setEditKey(e.target.value)}
                placeholder="Enter new API key"
                autoComplete="off"
                trailing={
                  <IconButton
                    size="sm"
                    icon={showKey ? "visibility_off" : "visibility"}
                    label={showKey ? "Hide key" : "Show key"}
                    onClick={() => setShowKey(!showKey)}
                  />
                }
              />
            )}
          </Field>
          <Field label="Base URL">
            {({ id }) => <Input id={id} value={editBaseUrl} onChange={(e) => setEditBaseUrl(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" loading={saving} onClick={handleSave}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setEditKey(""); }}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        dismissible={!removing}
        size="sm"
        tone="danger"
        icon="delete"
        title="Remove this provider?"
        description={
          <>
            <span className="font-medium text-fg">{entry.name}</span> and its stored API key will be removed. Its
            models will no longer appear in the model picker.
          </>
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={removing}>
              Cancel
            </Button>
            <Button variant="danger" icon="delete" loading={removing} onClick={handleRemove}>
              Remove provider
            </Button>
          </>
        }
      />
    </div>
  );
}

/* ================================================
   Add provider form
   ================================================ */
function AddProviderForm({
  templateKey,
  template,
  onAdd,
  onCancel,
}: {
  templateKey: string;
  template: ProviderTemplate;
  onAdd: (data: { provider: string; api_key: string; base_url?: string; name?: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [apiKey, setApiKey] = useState("");
  const [customName, setCustomName] = useState("");
  const [baseUrl, setBaseUrl] = useState(template.base_url || "");
  const [showKey, setShowKey] = useState(false);
  const [adding, setAdding] = useState(false);
  const isCustom = templateKey === "custom";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    try {
      await onAdd({
        provider: templateKey,
        api_key: apiKey,
        ...(customName ? { name: customName } : {}),
        ...(isCustom || baseUrl !== template.base_url ? { base_url: baseUrl } : {}),
      });
    } finally {
      setAdding(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-line bg-surface-2 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <IconTile name={providerIcon(template.icon)} />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-fg">Connect {template.name}</p>
            <p className="text-[13px] text-fg-3">Paste a key from your {template.name} account.</p>
          </div>
        </div>
        <IconButton icon="close" label="Cancel" size="sm" onClick={onCancel} />
      </div>

      <Field label="API key" required>
        {({ id }) => (
          <Input
            id={id}
            type={showKey ? "text" : "password"}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={template.hint || "Enter your API key"}
            autoComplete="off"
            required
            autoFocus
            trailing={
              <IconButton
                size="sm"
                icon={showKey ? "visibility_off" : "visibility"}
                label={showKey ? "Hide key" : "Show key"}
                onClick={() => setShowKey(!showKey)}
              />
            }
          />
        )}
      </Field>

      {isCustom && (
        <Field label="Base URL" required>
          {({ id }) => (
            <Input
              id={id}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.example.com/v1"
              required
            />
          )}
        </Field>
      )}

      <Field label="Display name" aside={<span className="text-[12px] text-fg-3">Optional</span>}>
        {({ id }) => (
          <Input id={id} value={customName} onChange={(e) => setCustomName(e.target.value)} placeholder={template.name} />
        )}
      </Field>

      <div className="flex flex-wrap gap-2 pt-1">
        <Button type="submit" variant="primary" icon="link" loading={adding} disabled={adding || !apiKey}>
          {adding ? "Connecting…" : "Connect"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/* ================================================
   Settings page
   ================================================ */
export default function SettingsPage() {
  const { toast } = useToast();

  /* ---- auth ---- */
  const [email, setEmail] = useState("");

  /* ---- user settings ---- */
  const [displayName, setDisplayName] = useState("");
  const [defaultModel, setDefaultModel] = useState("");
  const [defaultTemp, setDefaultTemp] = useState(0.7);
  const [defaultPrompt, setDefaultPrompt] = useState("");
  const [crossChatMemory, setCrossChatMemory] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsSaving, setSettingsSaving] = useState(false);

  /* ---- models ---- */
  const [allModels, setAllModels] = useState<ModelEntry[]>([]);

  /* ---- providers ---- */
  const [templates, setTemplates] = useState<Record<string, ProviderTemplate>>({});
  const [providerList, setProviderList] = useState<ProviderEntry[]>([]);
  const [providersLoading, setProvidersLoading] = useState(true);
  const [addingProvider, setAddingProvider] = useState<string | null>(null);

  /* ---- load everything ---- */
  const loadProviders = useCallback(() => {
    providers.list()
      .then(setProviderList)
      .catch(() => toast("Failed to load providers", "error"))
      .finally(() => setProvidersLoading(false));
  }, [toast]);

  const loadModels = useCallback(() => {
    providers.allModels()
      .then(setAllModels)
      .catch(() => {});
  }, []);

  useEffect(() => {
    auth.me()
      .then((u: { email: string }) => setEmail(u.email))
      .catch(() => {});

    userSettings.get()
      .then((s: { display_name?: string; default_model?: string; default_temperature?: number; default_system_prompt?: string; cross_chat_memory?: boolean }) => {
        if (s.display_name) setDisplayName(s.display_name);
        if (s.default_model) setDefaultModel(s.default_model);
        if (s.default_temperature !== undefined) setDefaultTemp(s.default_temperature);
        if (s.default_system_prompt) setDefaultPrompt(s.default_system_prompt);
        setCrossChatMemory(!!s.cross_chat_memory);
      })
      .catch(() => toast("Failed to load settings", "error"))
      .finally(() => setSettingsLoading(false));

    providers.templates()
      .then(setTemplates)
      .catch(() => toast("Failed to load provider templates", "error"));

    loadProviders();
    loadModels();
  }, [toast, loadProviders, loadModels]);

  /* ---- save profile + chat defaults ---- */
  async function handleSaveSettings() {
    setSettingsSaving(true);
    try {
      await userSettings.update({
        display_name: displayName || undefined,
        default_model: defaultModel || undefined,
        default_temperature: defaultTemp,
        default_system_prompt: defaultPrompt || undefined,
        cross_chat_memory: crossChatMemory,
      });
      toast("Settings saved", "success");
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to save settings", "error");
    } finally {
      setSettingsSaving(false);
    }
  }

  /* ---- cross-chat memory toggle (applies immediately) ---- */
  async function toggleCrossChatMemory() {
    const next = !crossChatMemory;
    setCrossChatMemory(next);
    try {
      await userSettings.update({ cross_chat_memory: next });
      toast(next ? "Cross-chat memory on" : "Cross-chat memory off", "success");
    } catch {
      setCrossChatMemory(!next); // revert on failure
      toast("Failed to update memory setting", "error");
    }
  }

  /* ---- provider actions ---- */
  async function handleAddProvider(data: { provider: string; api_key: string; base_url?: string; name?: string }) {
    try {
      await providers.add(data);
      toast("Provider connected", "success");
      setAddingProvider(null);
      loadProviders();
      loadModels();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to add provider", "error");
      throw err; // re-throw so the form keeps the adding state
    }
  }

  async function handleToggle(entry: ProviderEntry) {
    try {
      await providers.update(entry.id, { is_enabled: !entry.is_enabled });
      toast(entry.is_enabled ? "Provider disabled" : "Provider enabled", "success");
      loadProviders();
      loadModels();
    } catch {
      toast("Failed to toggle provider", "error");
    }
  }

  async function handleRefresh(id: string) {
    try {
      await providers.refresh(id);
      toast("Models refreshed", "success");
      loadProviders();
      loadModels();
    } catch {
      toast("Failed to refresh models", "error");
    }
  }

  async function handleUpdateProvider(id: string, data: { api_key?: string; base_url?: string; name?: string }) {
    try {
      await providers.update(id, data);
      toast("Provider updated", "success");
      loadProviders();
      loadModels();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to update provider", "error");
      throw err;
    }
  }

  async function handleDeleteProvider(id: string) {
    try {
      await providers.delete(id);
      toast("Provider removed", "success");
      loadProviders();
      loadModels();
    } catch {
      toast("Failed to remove provider", "error");
    }
  }

  /* ---- build icon map from templates ---- */
  const iconMap: Record<string, string> = {};
  for (const [key, tmpl] of Object.entries(templates)) {
    iconMap[key] = tmpl.icon;
  }

  /* ---- template keys for the grid ---- */
  const templateKeys = Object.keys(templates);

  /* ---- group models by provider for the Default Model picker (local first) ---- */
  const NON_CHAT_MODEL = /embed|moderation|ocr|-tts|transcribe|realtime|-fim/i;
  const localModelNames = allModels.filter((m) => m.provider === "local").map((m) => m.id);
  const modelGroups = (() => {
    const byProv = new Map<string, ModelEntry[]>();
    for (const m of allModels.filter((m) => !NON_CHAT_MODEL.test(m.id))) {
      if (!byProv.has(m.provider)) byProv.set(m.provider, []);
      byProv.get(m.provider)!.push(m);
    }
    const order = ["local", ...[...byProv.keys()].filter((k) => k !== "local").sort()];
    return order.filter((k) => byProv.has(k)).map((k) => ({
      key: k,
      label: k === "local" ? "Switchboard" : byProv.get(k)![0].name || k,
      items: byProv.get(k)!,
    }));
  })();

  const header = (
    <PageHeader
      title="Settings"
      description="Your profile, chat defaults and connected AI providers."
      actions={
        <ButtonLink href="/chat" variant="ghost" icon="arrow_back">
          Back to chat
        </ButtonLink>
      }
    />
  );

  if (settingsLoading) {
    return (
      <>
        {header}
        <Card padded={false}>
          <LoadingState label="Loading settings…" />
        </Card>
      </>
    );
  }

  return (
    <>
      {header}

      <div className="flex flex-col gap-6">
        {/* Profile */}
        <Card as="section">
          <CardHeader icon="person" title="Profile" description="How you appear in conversations." />
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Display name">
              {({ id }) => (
                <Input
                  id={id}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional"
                />
              )}
            </Field>
            <Field label="Email">
              {({ id }) => (
                <Input id={id} value={email} readOnly className="cursor-not-allowed bg-surface-2 text-fg-3" />
              )}
            </Field>
          </div>
        </Card>

        {/* Chat defaults */}
        <Card as="section">
          <CardHeader icon="tune" title="Chat defaults" description="Starting parameters for new conversations." />
          <div className="mt-5 flex flex-col gap-5">
            <Field label="Default model">
              {({ id }) => (
                <Select id={id} value={defaultModel} onChange={(e) => setDefaultModel(e.target.value)}>
                  <option value="">Select a model</option>
                  {modelGroups.map((g) => (
                    <optgroup key={g.key} label={g.label}>
                      {g.items.map((m) => (
                        <option key={`${g.key}:${m.id}`} value={m.id}>{m.id}</option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              )}
            </Field>

            <Field
              label="Temperature"
              aside={
                <span className="inline-flex h-6 min-w-10 items-center justify-center rounded-full bg-surface-2 px-2 text-[12px] font-medium text-fg-2 tabular">
                  {defaultTemp.toFixed(1)}
                </span>
              }
            >
              {({ id }) => (
                <div>
                  <input
                    id={id}
                    type="range"
                    min="0"
                    max="2"
                    step="0.1"
                    value={defaultTemp}
                    onChange={(e) => setDefaultTemp(parseFloat(e.target.value))}
                    className="h-6 w-full cursor-pointer accent-primary"
                  />
                  <div className="mt-1 flex justify-between text-[12px] text-fg-3">
                    <span>Precise (0)</span>
                    <span>Creative (2)</span>
                  </div>
                </div>
              )}
            </Field>

            <Field label="Default system prompt">
              {({ id }) => (
                <Textarea
                  id={id}
                  value={defaultPrompt}
                  onChange={(e) => setDefaultPrompt(e.target.value)}
                  className="min-h-[96px] resize-y"
                  rows={3}
                  placeholder="Instructions the model should follow by default"
                />
              )}
            </Field>
          </div>
        </Card>

        {/* Save profile + chat defaults */}
        <div className="-mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
          <p className="text-[13px] text-fg-3">Saves your profile and chat defaults.</p>
          <Button variant="primary" icon="save" loading={settingsSaving} onClick={handleSaveSettings}>
            {settingsSaving ? "Saving…" : "Save settings"}
          </Button>
        </div>

        {/* Memory */}
        <Card as="section">
          <CardHeader
            icon="psychology"
            title="Cross-chat memory"
            description={
              <>
                Let a chat recall relevant summaries from your other conversations, so you don&rsquo;t have to repeat
                context. When off, each chat only remembers itself.
              </>
            }
            actions={
              <div className="pt-1" title={crossChatMemory ? "Turn off cross-chat memory" : "Turn on cross-chat memory"}>
                <Switch checked={crossChatMemory} onChange={() => toggleCrossChatMemory()} label="Cross-chat memory" />
              </div>
            }
          />
        </Card>

        {/* AI providers */}
        <Card as="section" padded={false} className="overflow-hidden">
          <div className="p-5 sm:p-6">
            <CardHeader
              icon="hub"
              title="AI providers"
              description="Connect external AI services. API keys are encrypted at rest."
            />
          </div>

          <div className="divide-y divide-line border-t border-line">
            {/* Switchboard (built-in) — always present */}
            <div className="flex items-start gap-3 px-5 py-5 sm:px-6">
              <IconTile name="bolt" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-semibold text-fg">Switchboard</span>
                  <Badge tone="success" dot>Always on</Badge>
                </div>
                <p className="mt-0.5 break-words text-[13px] text-fg-2">
                  {localModelNames.length ? localModelNames.join(", ") : "Built-in model on your hardware"}
                </p>
                <p className="mt-0.5 text-[13px] text-fg-3">No API key needed</p>
              </div>
            </div>

            {/* Connected providers */}
            {providersLoading ? (
              <div className="flex items-center justify-center gap-2 px-5 py-6 text-[13px] text-fg-3">
                <Spinner size={14} />
                Loading providers…
              </div>
            ) : (
              providerList.map((entry) => (
                <ProviderCard
                  key={entry.id}
                  entry={entry}
                  templateIcon={iconMap[entry.provider]}
                  onToggle={() => handleToggle(entry)}
                  onRefresh={() => handleRefresh(entry.id)}
                  onUpdate={(data) => handleUpdateProvider(entry.id, data)}
                  onDelete={() => handleDeleteProvider(entry.id)}
                />
              ))
            )}

            {/* Add provider — template list or form */}
            <div className="px-5 py-5 sm:px-6">
              {addingProvider && templates[addingProvider] ? (
                <AddProviderForm
                  templateKey={addingProvider}
                  template={templates[addingProvider]}
                  onAdd={handleAddProvider}
                  onCancel={() => setAddingProvider(null)}
                />
              ) : (
                <>
                  <p className="text-[14px] font-medium text-fg">Add a provider</p>
                  <p className="mt-0.5 text-[13px] text-fg-3">Pick a service to connect with your own API key.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {templateKeys.map((key) => {
                      const tmpl = templates[key];
                      return (
                        <Button
                          key={key}
                          variant="secondary"
                          size="sm"
                          icon={providerIcon(tmpl.icon)}
                          className="h-9"
                          onClick={() => setAddingProvider(key)}
                        >
                          {tmpl.name}
                        </Button>
                      );
                    })}
                    {/* Custom option if not already in templates */}
                    {!templates["custom"] && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="settings_ethernet"
                        className="h-9"
                        onClick={() => {
                          setTemplates((prev) => ({
                            ...prev,
                            custom: { name: "Custom", base_url: "", icon: "settings_ethernet", hint: "Enter your API key" },
                          }));
                          setAddingProvider("custom");
                        }}
                      >
                        Custom
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
