# CookieBridge source build instructions

This archive is the human-readable source used to build the submitted Firefox XPI.
The extension itself is plain HTML/CSS/JavaScript; there is no minification, bundling,
transpilation, obfuscation, template engine, or remote code.

## Requirements

- Node.js 20 or newer

The extension build uses only Node.js built-in modules. `npm install` is **not** required
to reproduce the XPI, although the repository also contains optional test/site tooling.

## Reproduce the Firefox XPI

From the archive root:

```powershell
node scripts/build.mjs
```

The command writes:

```text
.build/firefox/               unpacked Firefox extension
.build/chromium/              unpacked Chromium extension
releases/1.0.1/CookieBridge-1.0.1-firefox-extension.xpi
releases/1.0.1/CookieBridge-1.0.1-chromium-extension.zip
```

To verify the Firefox result:

```powershell
node --test tests/*.test.mjs
npx web-ext lint --source-dir .build/firefox
```

The `npx` lint step needs network access to install `web-ext`; the build itself does not.

## What the build script does

`scripts/build.mjs`:

1. copies `src/shared`, `src/pages`, `src/glass`, `src/background`, and `src/icons`;
2. merges `src/manifest.base.json` with `src/manifest.firefox.json` (Firefox target)
   or `src/manifest.chromium.json` (Chromium target);
3. replaces the `__VERSION__` placeholder in `pages/options.html` with `package.json`'s
   version;
4. validates referenced files, MV3 CSP-safe external scripts, and the absence of
   `eval()` / `new Function()`;
5. writes the manifest and ZIP/XPI with deterministic timestamps.

No JavaScript or CSS is transformed. The only generated files are `manifest.json` and
the version string substitution; both resulting files are included in the XPI and can be
inspected directly.

The 1.0.1 source archive reproduces the submitted Firefox XPI with SHA256:

```text
3a3b08d6270dff63ab4eacf19c41aa88e83e937bc3a69468b86c20a8cd93d131
```

## Third-party code

`src/glass/*` is Qyin Liquid Glass 2.0.0, MIT, Copyright (c) 2026 Qyin24. The upstream
file headers are preserved. See `THIRD_PARTY_NOTICES.md` and `LICENSE`.

## What is not in this archive

- `.secrets/` (AMO/Cloudflare credentials)
- `.build/`, `node_modules/`, generated releases
- user cookies, WebDAV credentials, sync passphrases, or sync history
- the marketing website and deployment scripts

The `relay/` directory is included for the optional LAN + Cloudflare Tunnel setup;
it is a companion service and is not part of the signed XPI.
