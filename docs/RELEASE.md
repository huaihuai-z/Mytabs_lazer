# Release checklist

A source candidate is distinct from a published binary. Keep the repository private until the rights and privacy checks are complete.

- [ ] Confirm redistribution rights for curated benchmark descriptions, inherited graphics, styles, fonts, templates and the sound bank. Replace or omit unverified material. Review third-party license notices for packaged dependencies.
- [ ] Check the staged file list and run node scripts/audit.mjs. No user library, build cache, account, local config, extracted game resource or signing material belongs in Git.
- [ ] Review dependency changes. Run the Windows workflow from a clean checkout and confirm the actual Electron smoke test passes. Enable private vulnerability reporting and branch protection on the host.
- [ ] Test a fresh profile, empty-state import, invalid file, save/reopen, previous manual rating, focus mix, scroll/zoom, display scaling, seek, looping, sustained notes, connected slides, shutdown and port conflict. Use authorized test material. Check for orphaned services.
- [ ] Update desktop/package.json, deno.jsonc and CHANGELOG.md together. Prepare release notes with limitations and migration instructions.
- [ ] Inspect the ZIP contents. If signing, sign before archiving, then regenerate SHA-256. Test the extracted download on a separate Windows account and verify its hash.
- [ ] Publish only after explicit maintainer approval. No workflow in this repository pushes tags or publishes releases. Keep the previous tested build and data backup for rollback.

## Windows handoff

On success the Windows workflow keeps a ZIP and its SHA-256 checksum as build artifacts. Download and unpack the workflow artifact, then attach the inner Windows ZIP and checksum to an approved release. Do not attach a failed job's staging directory. Confirm the extracted desktop launches without developer tools on a separate Windows account.

If the desktop test reports 0x80000003 before the main script, run an unmodified matching electron.exe --version on a standard Windows desktop. A matching failure isolates the runtime startup from the app. Do not disable the renderer sandbox or skip the test.
