"use client";

import { useEffect, useState, useCallback } from "react";
import { skills } from "@/lib/api";
import { useToast } from "@/components/toast";
import { Icon, type IconName } from "@/components/icon";
import { cx } from "@/lib/cx";
import { copyToClipboard } from "@/lib/clipboard";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/surface";
import { Dialog, Segmented } from "@/components/ui/overlay";
import { EmptyState, Skeleton } from "@/components/ui/feedback";
import { serverDate } from "@/lib/time";

type Skill = {
  id: string;
  name: string;
  description: string;
  content: string;
  category: string;
  usage_count?: number;
  created_at: string;
};

const CATEGORIES = ["general", "coding", "writing", "analysis", "research"] as const;
type Category = (typeof CATEGORIES)[number];

const CATEGORY_ICONS: Record<Category, IconName> = {
  general: "auto_awesome",
  coding: "code",
  writing: "edit_note",
  analysis: "bar_chart",
  research: "science",
};

function categoryOf(category: string): Category {
  return CATEGORIES.includes(category as Category) ? (category as Category) : "general";
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function CategoryBadge({ category }: { category: string }) {
  const cat = categoryOf(category);
  return (
    <Badge tone="neutral" icon={CATEGORY_ICONS[cat]}>
      {capitalize(cat)}
    </Badge>
  );
}

export default function SkillsPage() {
  const [skillList, setSkillList] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Skill | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState<string>("all");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Skill | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form state
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formContent, setFormContent] = useState("");
  const [formCategory, setFormCategory] = useState<string>("general");

  const { toast } = useToast();

  const loadSkills = useCallback(() => {
    skills
      .list()
      .then((data: Skill[]) => setSkillList(Array.isArray(data) ? data : []))
      .catch(() => toast("Failed to load skills", "error"))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    loadSkills();
  }, [loadSkills]);

  function resetForm() {
    setFormName("");
    setFormDescription("");
    setFormContent("");
    setFormCategory("general");
    setEditing(null);
    setShowForm(false);
  }

  function openCreate() {
    resetForm();
    setShowForm(true);
  }

  function openEdit(skill: Skill) {
    setFormName(skill.name);
    setFormDescription(skill.description);
    setFormContent(skill.content);
    setFormCategory(skill.category || "general");
    setEditing(skill);
    setShowForm(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await skills.update(editing.id, {
          name: formName,
          description: formDescription,
          content: formContent,
          category: formCategory,
        });
        toast("Skill updated", "success");
      } else {
        await skills.create({
          name: formName,
          description: formDescription,
          content: formContent,
          category: formCategory,
        });
        toast("Skill created", "success");
      }
      resetForm();
      loadSkills();
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "Failed to save skill", "error");
    } finally {
      setSaving(false);
    }
  }

  // Confirmation now happens in the delete dialog (replaces window.confirm).
  async function handleDelete(id: string) {
    setDeleting(true);
    try {
      await skills.delete(id);
      toast("Skill deleted", "success");
      if (expandedId === id) setExpandedId(null);
      setDeleteTarget(null);
      loadSkills();
    } catch {
      toast("Failed to delete skill", "error");
    } finally {
      setDeleting(false);
    }
  }

  const filtered = skillList.filter((s) => {
    const matchesSearch =
      !searchQuery ||
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = filterCategory === "all" || s.category === filterCategory;
    return matchesSearch && matchesCategory;
  });

  const isFiltered = !!searchQuery || filterCategory !== "all";

  return (
    <>
      <PageHeader
        title="Skills"
        description="Reusable prompt templates for the tasks you repeat."
        actions={
          <Button variant="primary" icon="add" onClick={openCreate}>
            New skill
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        {/* Search and filter */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="hidden min-w-0 overflow-x-auto sm:block">
            <Segmented
              ariaLabel="Filter by category"
              value={filterCategory}
              onChange={setFilterCategory}
              items={[
                { value: "all", label: "All" },
                ...CATEGORIES.map((c) => ({ value: c, label: capitalize(c) })),
              ]}
            />
          </div>
          <div className="flex w-full items-center gap-2 md:w-auto">
            <div className="w-[150px] shrink-0 sm:hidden">
              <Select
                aria-label="Filter by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="all">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {capitalize(c)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="min-w-0 flex-1 md:w-[240px] md:flex-none">
              <Input
                icon="search"
                type="text"
                aria-label="Search skills"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search skills"
              />
            </div>
          </div>
        </div>

        {!loading && (
          <p className="-mb-2 text-[13px] text-fg-3" aria-live="polite">
            {filtered.length} {filtered.length === 1 ? "skill" : "skills"}
            {isFiltered && " match your filters"}
          </p>
        )}

        {/* Skills grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading skills">
            {[0, 1, 2, 3].map((i) => (
              <Card key={i}>
                <div className="flex items-start gap-3">
                  <Skeleton className="h-9 w-9 rounded-xl" />
                  <div className="flex-1 space-y-2.5">
                    <Skeleton className="h-4 w-1/2 rounded-md" />
                    <Skeleton className="h-3.5 w-full rounded-md" />
                    <Skeleton className="h-3.5 w-2/3 rounded-md" />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <Card padded={false}>
            <EmptyState
              icon={isFiltered ? "search" : "auto_awesome"}
              title={isFiltered ? "No skills match your filters" : "No skills yet"}
              description={
                isFiltered
                  ? "Try a different search term or category."
                  : "Save a prompt you use often, then reuse it in any chat."
              }
              action={
                isFiltered ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="close"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterCategory("all");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" icon="add" onClick={openCreate}>
                    Create your first skill
                  </Button>
                )
              }
            />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((skill) => {
              const isExpanded = expandedId === skill.id;
              const cat = categoryOf(skill.category || "general");
              return (
                <Card
                  key={skill.id}
                  padded={false}
                  className={cx(
                    "overflow-hidden transition-shadow duration-150",
                    isExpanded ? "md:col-span-2 shadow-sm" : "hover:shadow-sm",
                  )}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : skill.id)}
                    className="flex w-full items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-surface-2"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-fg-2">
                      <Icon name={CATEGORY_ICONS[cat]} size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 truncate text-[15px] font-semibold text-fg">{skill.name}</span>
                        <CategoryBadge category={skill.category || "general"} />
                      </span>
                      <span className="mt-1 line-clamp-2 block text-[13.5px] leading-relaxed text-fg-3">
                        {skill.description}
                      </span>
                      <span className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-fg-3">
                        {skill.usage_count !== undefined && (
                          <span className="inline-flex items-center gap-1 tabular">
                            <Icon name="bar_chart" size={13} />
                            {skill.usage_count} uses
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Icon name="schedule" size={13} />
                          {serverDate(skill.created_at).toLocaleDateString("en-US", {
                            month: "short",
                            day: "2-digit",
                            year: "numeric",
                          })}
                        </span>
                      </span>
                    </span>
                    <Icon
                      name="expand_more"
                      size={18}
                      className={cx("mt-1 text-fg-3 transition-transform duration-200", isExpanded && "rotate-180")}
                    />
                  </button>

                  {isExpanded && (
                    <div className="space-y-4 border-t border-line px-5 py-4">
                      <div>
                        <p className="mb-2 text-[13px] font-medium text-fg-2">Prompt template</p>
                        <pre className="max-h-[360px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-2 p-4 text-[13.5px] leading-relaxed text-fg-2">
                          {skill.content}
                        </pre>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="content_copy"
                          onClick={async (e) => {
                            e.stopPropagation();
                            // Fallback-capable helper: navigator.clipboard is missing on plain-HTTP origins.
                            const ok = await copyToClipboard(skill.content);
                            toast(ok ? "Copied to clipboard" : "Couldn't copy. Select the text and copy it manually.", ok ? "success" : "error");
                          }}
                        >
                          Copy
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon="edit"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(skill);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-ghost"
                          icon="delete"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(skill);
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        {/* Info */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader
              icon="lightbulb"
              title="Skill ideas"
              description={
                <>
                  Make skills for recurring work: code reviews, summaries, data analysis, email drafts or translation.
                  Use {"{placeholders}"} for the parts that change.
                </>
              }
            />
          </Card>
          <Card>
            <CardHeader
              icon="integration_instructions"
              title="API access"
              description="Skills are available through the REST API. Reference one by ID in a chat completion to apply its template from code."
            />
          </Card>
        </div>
      </div>

      {/* Create / edit */}
      <Dialog
        open={showForm}
        onClose={resetForm}
        dismissible={!saving}
        size="lg"
        icon={editing ? "edit" : "auto_awesome"}
        title={editing ? "Edit skill" : "New skill"}
        description="A named prompt you can reuse in any conversation."
        footer={
          <>
            <Button variant="ghost" onClick={resetForm} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" form="skill-form" loading={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create skill"}
            </Button>
          </>
        }
      >
        <form id="skill-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Name" required>
              {({ id }) => (
                <Input
                  id={id}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Code review"
                  required
                  autoFocus
                  data-autofocus
                />
              )}
            </Field>
            <Field label="Category">
              {({ id }) => (
                <Select id={id} value={formCategory} onChange={(e) => setFormCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {capitalize(c)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <Field label="Description" required>
            {({ id }) => (
              <Input
                id={id}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="What this skill does, in one line"
                required
              />
            )}
          </Field>

          <Field label="Prompt template" required hint={<>Use {"{variable}"} placeholders for content that changes.</>}>
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                rows={8}
                className="resize-y"
                placeholder={`e.g. Review the following code for bugs, performance issues, and best practices:\n\n{code}`}
                required
              />
            )}
          </Field>
        </form>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        dismissible={!deleting}
        size="sm"
        tone="danger"
        icon="delete"
        title="Delete this skill?"
        description={
          <>
            <span className="font-medium text-fg">{deleteTarget?.name}</span> will be removed. This cannot be undone.
          </>
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="danger"
              icon="delete"
              loading={deleting}
              onClick={() => deleteTarget && handleDelete(deleteTarget.id)}
            >
              Delete skill
            </Button>
          </>
        }
      />
    </>
  );
}
