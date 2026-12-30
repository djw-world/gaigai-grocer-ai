# GitHub Package Registry (GHCR) Workflow Setup Guide

This document describes how Docker container images for **GaiGai Grocer** (`gaigai-grocer-ai`) are built and published to **GitHub Container Registry (`ghcr.io`)**, mirroring the pipeline used in `djw-world/home`.

---

## 1. Overview & Architecture

The deployment pipeline consists of a reusable workflow [`.github/workflows/publish-to-ghcr.yml`](../.github/workflows/publish-to-ghcr.yml) and its integration into the manual release pipeline [`.github/workflows/release.yml`](../.github/workflows/release.yml).

```mermaid
graph TD
    subgraph "Triggers"
        A["release.yml (verify + npm version + git tag)"] -->|workflow_call| C[publish-to-ghcr.yml]
        B["GitHub Actions UI (workflow_dispatch)"] -->|manual trigger| C
    end

    subgraph "Execution Flow in publish-to-ghcr.yml"
        C --> D["Checkout Repository (released tag or selected ref)"]
        D --> E["Resolve Tag & Namespace (GHCR_NAMESPACE || repository_owner)"]
        E --> F["Login to ghcr.io (secrets.GITHUB_TOKEN)"]
        F --> G["Build & Push Image with Buildx & GHA Layer Caching"]
        G --> H["Published: ghcr.io/<namespace>/gaigai-grocer-ai:<tag> (+ :latest)"]
    end
```

---

## 2. GitHub Secrets & Repository Variables

### Secrets Configuration
**GHCR requires zero custom secrets.** Authentication uses GitHub Actions' built-in ephemeral `secrets.GITHUB_TOKEN`.

### Repository Variables (`vars.GHCR_NAMESPACE`)
To publish under a custom namespace or organization rather than the repository owner, configure a Repository Variable on GitHub:

1. Open **Settings → Secrets and variables → Actions → Variables**.
2. Click **New repository variable**.
3. Name: `GHCR_NAMESPACE`
4. Value: e.g. `djw-world`

> [!NOTE]
> If `GHCR_NAMESPACE` is omitted or empty, the workflow falls back to `${{ github.repository_owner }}`.
> Both namespace and image name are automatically lowercased to satisfy GHCR naming rules.

---

## 3. GitHub Actions Workflow Permissions

The workflows declare explicit least-privilege permissions (`contents: write` in `release-tag`, and `packages: write` + `contents: read` in `publish-to-ghcr.yml`).

If your repository or organization restricts workflow token scopes, verify:
1. **Settings → Actions → General → Workflow permissions** → **Read and write permissions** (or allow workflows to create/push packages in Organization Package settings).

---

## 4. Workflows Description

### A. Reusable & Manual Workflow: `.github/workflows/publish-to-ghcr.yml`

| Input Name | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `image_name` | `string` | No | Docker image name (defaults to `gaigai-grocer-ai`). |
| `image_tag` | `string` | No | Optional override tag (e.g. `1.0.1` or `v1.0.1`; leading `v` is stripped). If omitted, resolves from the latest `v*` git tag, then `package.json` version, then `latest`. |
| `ref` | `string` | No | (`workflow_call` only) Git ref/tag/SHA to check out and build. |

Highlights:
- **Buildx & GHA Cache**: Uses `docker/setup-buildx-action@v3` and `docker/build-push-action@v6` with GitHub Actions layer caching (`cache-from: type=gha`, `cache-to: type=gha,mode=max`).
- **Dual Tagging**: Pushes `<version>` and `:latest` for stable releases. Prerelease tags containing `-` (e.g. `1.0.1-0`) push only the prerelease tag without overwriting `:latest`.

### B. Release Pipeline: `.github/workflows/release.yml`

1. Runs `npm ci`, `npm run typecheck`, `npm run lint`, and `npm test`.
2. Bumps root `package.json` and all npm workspaces (`shared`, `server`, `client`) via `npm version`, commits `chore(release): v<version>`, creates annotated tag `v<version>`, and pushes commits + tags.
3. Calls `.github/workflows/publish-to-ghcr.yml` with the exact released version and git tag ref.

---

## 5. How to Run

### Option A: Automated Release (Recommended)
1. Go to **Actions → Release App**.
2. Click **Run workflow** on `main`.
3. Choose `release_type` (`major`, `minor`, `patch`, or `prerelease`).
4. The workflow validates the codebase, bumps versions, pushes the git tag, and publishes `ghcr.io/djw-world/gaigai-grocer-ai:<version>` (plus `:latest` for stable releases).

### Option B: Manual Image Build & Push
1. Go to **Actions → Publish to GHCR**.
2. Click **Run workflow**.
3. Optionally specify `image_name` or `image_tag`.

---

## 6. Pulling the Image (TrueNAS SCALE / Docker Compose)

If the GHCR package is private, log in with a GitHub PAT (`read:packages` scope):

```bash
echo "$GHCR_PAT" | docker login ghcr.io -u <github-username> --password-stdin
```

Then pull and start with Docker Compose:

```bash
docker compose pull
docker compose up -d
```

To pin a specific release version:

```bash
IMAGE_TAG=1.0.1 docker compose pull
IMAGE_TAG=1.0.1 docker compose up -d
```

---

## 7. Troubleshooting

### `denied: installation not allowed to Create organization package`
- Verify **Settings → Actions → General → Workflow permissions** allows write permissions, and check `djw-world` Organization Settings → Packages to allow workflows to create/publish packages.

### `invalid reference format: repository name must be lowercase`
- The workflow automatically lowercases both `GHCR_NAMESPACE` / `github.repository_owner` and `image_name` via `tr '[:upper:]' '[:lower:]'`.
