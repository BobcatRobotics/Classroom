# 043 — Student-installed editor extensions

Status: **Accepted and implemented** — 2026-12-18

## Context

Students need to add editor features beyond the Java and WPILib extensions
baked into the workspace image. The VSCodium web image already uses Open VSX
for its Extensions view, and CodeRunner's workspace startup reconciles only
the managed Java/WPILib extensions while preserving other installed extension
directories and manifest entries.

## Decision

- Keep the Extensions view on the Open VSX registry.
- Keep extension storage in each student's persistent workspace home.
- Reconcile only the explicitly managed extension IDs from the image; do not
  overwrite or remove student-installed extensions.
- Assert during the workspace image build that the base editor still points
  to the Open VSX gallery and item endpoints.
- Document how students install extensions and the gallery/compatibility
  limits.

Do not point VSCodium at Microsoft's Visual Studio Marketplace. VSCodium is a
non-Microsoft product, and [Microsoft's Marketplace terms](https://aka.ms/vsmarketplace-ToU)
restrict its offerings to Visual Studio products and services. Open VSX is the
supported gallery; some Marketplace-only extensions will therefore not be
available in the Extensions view.

## Consequences

- Students can search for and install extensions published to Open VSX without
  changing the image or asking an operator to rebuild it.
- Installed extensions remain in that student's workspace home across project
  changes and container restarts.
- Extensions are third-party code. They can access that student's project and
  workspace settings, use the workspace container's network access, and
  consume its resources. They run in the per-student workspace container, not
  in the shared control plane.
- Some extensions are not available on Open VSX or are incompatible with a
  browser-based editor.

## Verification

The base image's `product.json` was checked for the Open VSX service and item
URLs. Running `codium-server --install-extension usernamehw.errorlens` in the
base image installed version `3.30.0` from the configured gallery. Existing
extension-reconciliation tests verify that unrelated student-installed
extensions and their files survive managed-extension updates.
