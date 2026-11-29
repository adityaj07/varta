const WORKSPACE_SLUG_MAX_LENGTH = 80;

export function slugifyWorkspaceName(name: string): string {
  const normalized = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return (normalized || "workspace").slice(0, WORKSPACE_SLUG_MAX_LENGTH);
}

export function workspaceSlugCandidate(baseSlug: string, attempt: number): string {
  if (attempt <= 1) return baseSlug;

  const suffix = `-${attempt}`;
  return `${baseSlug.slice(0, WORKSPACE_SLUG_MAX_LENGTH - suffix.length)}${suffix}`;
}
