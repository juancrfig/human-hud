# Durable store options for Local

Research for [What durable store options exist for Local?](https://github.com/juancrfig/human-hud/issues/4).
Does **not** pick a store. The pick is [Which durable store does Local use?](https://github.com/juancrfig/human-hud/issues/10).

**Human HUD** is a desktop website. **Demo** is the public deployment and already uses `localStorage`. **Local** is the operator’s private deployment and holds their real life data. One product, two stores.

This note lists stores a **browser-served desktop website** can actually persist to. A thin local companion (HTTP process or native shell) is included only because some durability/privacy goals cannot be met from the page alone.

## What “durable” and “private” mean here

Local is single-player and offline-capable in spirit: the operator’s Journey (Commitments of Effort, Arcs, progress as of a Selected date) lives on their machine, not on a Human HUD cloud.

Facts that apply to **every** origin-sandboxed browser store (`localStorage`, IndexedDB, Cache API, OPFS):

- Data is keyed by **origin** (scheme + host + port). `https://hud.example` and `http://127.0.0.1:5173` are different stores.
- Default mode is **best-effort**. The browser may evict the whole origin under disk pressure (LRU across origins). `navigator.storage.persist()` opts into **persistent** mode: the browser should evict only if the operator clears site data. Firefox prompts. Chrome/Edge/Safari decide silently from engagement (bookmark, install, notifications, use). A denied Chrome request can succeed later; there is no “turn persist off” API.
- **Clear site data**, a new browser profile, and private/incognito windows wipe the origin. Virus scanners and “cleaner” tools have been reported to delete OPFS-backed SQLite files without the app asking.
- Quota for IndexedDB / Cache / OPFS is large on desktop (Chromium: up to ~60% of disk per origin; Firefox: smaller of 10% of disk or 10 GiB best-effort, more if persistent). `localStorage` is ~5 MiB of strings. Writes past quota throw `QuotaExceededError`.
- Safari / WebKit still applies a **7-day cap** on script-writable storage (IndexedDB, `localStorage`, Cache, service workers, …) after seven days of Safari *use* without interaction on the origin. Local is desktop-only, but Safari on macOS is a real Local browser. Chromium and Firefox do not do this.
- Any script on the origin can read the store. An XSS, a malicious extension, or DevTools is a full read of plaintext origin storage.
- Chrome Sync does **not** sync IndexedDB / OPFS / `localStorage`. That is good for Local privacy and bad for accidental multi-machine backup.

`navigator.storage.estimate()` reports usage vs quota. It is padded on purpose (anti-fingerprinting) and is not a backup tool.

## How the web app talks to a store

Three shapes, not mutually exclusive:

1. **In-page APIs** — JS on the Local origin talks to a browser storage endpoint. No extra process.
2. **User-visible files** — the page asks the operator to pick a file or folder; the OS owns the bytes.
3. **Companion process** — a small program on loopback (or a native shell) owns a real file or SQLite database; the page uses `fetch` or IPC.

Encryption is a **layer** on any of those, not a store.

---

## 1. `localStorage` (Demo baseline, not a Local upgrade)

**What it is.** Synchronous string map on `window.localStorage`. Demo already uses it.

**How the app talks to it.** Direct property access on the main thread. Unavailable in workers.

**Durability.** Survives reloads. Best-effort with the rest of the origin. ~5 MiB (MDN: 5 MiB local + 5 MiB session). Synchronous writes can lose the last write on a crash; there is no transaction or `durability: "strict"` hint.

**Backup.** Opaque. The operator cannot copy a file. Export must be an app feature (download a JSON dump).

**Privacy.** Origin-scoped plaintext. Same XSS surface as IndexedDB, with a smaller blast radius only because the cap is small.

**Encryption.** Possible (store ciphertext strings) but clumsy; keys still live in JS unless the operator types a passphrase every session.

**Trade-off.** Fine for Demo sample data. Wrong size, wrong durability, and wrong backup story for the operator’s real life data.

---

## 2. IndexedDB

**What it is.** The standard structured store in every current desktop browser. Async, transactional, available in windows, workers, and service workers. Typical wrappers: [idb](https://github.com/jakearchibald/idb), Dexie. Those are APIs, not stores.

**How the app talks to it.** `indexedDB.open` / transactions from the Local origin. No extra headers, no picker, no process.

**Durability.** On the origin quota (gigabytes on desktop). Transactions can request `durability: "strict"` (flush before complete) or `"relaxed"` (faster, last commit may vanish on power loss). Chrome 121+ defaults to **relaxed**, matching other browsers. Request `navigator.storage.persist()` if Local must survive disk-pressure eviction.

**Backup.** Still inside the browser profile. The operator’s Time Machine / file copy of `Documents` will not include it unless they back up the whole profile. Human HUD would need an explicit export (JSON or a file the operator chooses).

**Privacy.** Same-origin plaintext. Not synced by the browser. Wiped by “clear site data”. Invisible in Finder/Explorer, which is quieter than a `life.sqlite` on the Desktop and worse for the operator who wants to *see* their archive.

**Encryption.** Web Crypto (`AES-GCM`) over record values; keep `CryptoKey` non-extractable in IndexedDB, or derive from a passphrase with PBKDF2/Argon2. Encryption hides bytes from disk imaging and from a casual DevTools glance at values — it does **not** hide them from XSS if the page can decrypt.

**Trade-off.** Least new machinery: one product, two adapters (Demo `localStorage`, Local IndexedDB), same static site. Weakest backup and weakest “this is *my* file” story. Good default if Local is served as a static site and the operator accepts in-app export.

---

## 3. Origin Private File System (OPFS)

**What it is.** A sandboxed filesystem for the origin (`navigator.storage.getDirectory()`). Baseline across Chrome, Edge, Firefox, Safari since March 2023. Files are **not** 1:1 with user-visible paths. Clearing site data deletes OPFS.

**How the app talks to it.** Async File System API on the main thread; `createSyncAccessHandle()` in a worker for in-place reads/writes (what SQLite uses). Secure context (HTTPS or localhost).

**Durability.** Same quota and persist()/eviction rules as IndexedDB. Worker sync handles can `flush()`. Official SQLite docs note OPFS databases can “mysteriously disappear” because of cleaners, scanners, or the browser — not because SQLite deletes them.

**Backup.** Same as IndexedDB: not a user-visible file. Need an export path (copy bytes out via a download or File System Access picker).

**Privacy.** Origin-private; no permission prompt. Faster than user-visible writes because Chrome skips Safe Browsing-style checks used for real disk files. Invisible to the operator.

**Encryption.** Encrypt file payloads with Web Crypto, or put an encrypted SQLite on top (option 4).

**Trade-off.** Better than IndexedDB when the natural model is files or a single database file. Same privacy/backup class as IndexedDB. The thing you actually want on OPFS for Journey-shaped data is usually SQLite, not ad-hoc files.

---

## 4. SQLite in WebAssembly on OPFS

**What it is.** Real SQLite compiled to WASM, persisted through an OPFS VFS.

Two serious implementations:

| Build | Persistence | Headers / threads | Notes |
| --- | --- | --- | --- |
| Official [`@sqlite.org/sqlite-wasm`](https://sqlite.org/wasm) | `opfs` VFS, `opfs-sahpool`, optional `kvvfs` on `localStorage` | `opfs` VFS needs **COOP/COEP** (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) so `SharedArrayBuffer` exists. `opfs-sahpool` does **not**. All durable OPFS VFSes run in a **Worker**, not the UI thread. | `kvvfs` is capped by `localStorage` (~5 MiB) — Demo-sized, not Local-sized. |
| [wa-sqlite](https://github.com/rhashimoto/wa-sqlite) | Several OPFS VFSes, including the Access Handle Pool that official `sahpool` follows | Often no COOP/COEP | More VFS experimentation; not the sqlite.org build. |

**How the app talks to it.** Load the WASM module in a worker; open `file:journey.db?vfs=opfs` (or install `opfs-sahpool` and use absolute paths). The UI talks to the worker over messages. COOP/COEP, if required, isolate the Local browsing context (no cross-origin embeds; other Local assets must be CORP-compatible).

**Durability.** SQLite transactions + OPFS flush. `sahpool` is fastest and exclusive (one connection; a second tab fails or must cooperatively pause). The `opfs` VFS can retry locks across tabs but is not desktop-grade multi-writer; Local is single-player, so exclusive is usually fine. WAL in WASM needs `PRAGMA locking_mode=exclusive` and does **not** add concurrency here.

**Backup.** The DB is an OPFS blob. Official API can export/import bytes (`VACUUM INTO`, `PoolUtil.exportFile` / `importDb`). The operator still needs a download or a user-visible file to actually back it up. Same eviction and “cleaner deleted my OPFS” risk as option 3.

**Privacy.** Same origin sandbox. Schema and rows are plaintext unless an encryption extension is compiled in.

**Encryption.**

- Application-level: encrypt sensitive columns before SQL (Web Crypto).
- Page-level: [SQLite Encryption Extension (SEE)](https://sqlite.org/see) can be built into official WASM (commercial). [SQLite3 Multiple Ciphers](https://github.com/utelle/SQLite3MultipleCiphers) has WASM recipes. SQLCipher has no first-party WASM; community builds exist.
- Key must come from a passphrase or from a companion that holds OS keychain material. A key stored next to the DB in OPFS is not encryption against the operator’s own browser.

**Trade-off.** Gives Journey relational queries, migrations, and a single-file mental model **without** a local server. Cost: WASM + worker + (sometimes) COOP/COEP, OPFS lock quirks, and backup still needs an explicit export. Fits “one static site, two stores” if Demo stays on `localStorage` and Local opens SQLite when the origin is the operator’s.

---

## 5. File System Access API (user-visible file or folder)

**What it is.** Chromium pickers: `showOpenFilePicker`, `showSaveFilePicker`, `showDirectoryPicker`. Returns a `FileSystemFileHandle` / `FileSystemDirectoryHandle` the page can read and write. **Not** in Firefox or Safari (they have OPFS only). Mozilla has historically opposed unfettered local-disk pickers.

**How the app talks to it.** A user gesture opens the picker. Handles are serializable: store them in IndexedDB and, on the next visit, `queryPermission` / `requestPermission`. Chrome can persist permissions after a prior grant in some cases; do not assume silent write access forever. Writes to the real disk go through extra safety checks and are slower than OPFS — fine for a small Journey database, poor for chatty page-sized updates if you rewrite a whole JSON file on every keystroke.

Fallback on Firefox/Safari: `<input type="file">` to load and `<a download>` to save. That is snapshot I/O, not a live handle.

**Durability.** The file lives where the operator put it (`Documents/human-hud/`, a USB disk, a Syncthing folder). It is **not** in the origin quota and is **not** deleted by “clear site data” or Safari’s 7-day cap. OS crash semantics apply (write to temp + rename if Human HUD implements it). The **handle** in IndexedDB can still vanish with the profile; the bytes remain.

**Backup.** This is the first option whose backup is the operator’s normal file backup. They can copy, diff, and version the file without an in-app exporter (an exporter is still polite).

**Privacy.** User-visible: other apps, cloud-backup clients, and anyone with the folder can read plaintext. That is worse against a shared family login and better against “the browser ate my life.” The origin cannot see the rest of the disk; only the picked subtree.

**Encryption.** Encrypt the file (Web Crypto or SQLCipher-on-WASM writing ciphertext bytes through the handle). A passphrase-protected `journey.sqlite` in Documents is a familiar “private Local” shape.

**Trade-off.** Best durability and backup **if** Local may assume Chromium, or if Human HUD accepts a degraded “open / save snapshot” path on Firefox/Safari. Weakest “just open the URL and it works” story: first run needs a picker. Conflicts with “one static site on GitHub Pages” only in that Local must remember a handle per machine.

A **directory** handle (not a single file) lets Human HUD keep `journey.sqlite`, `exports/`, and future Health/Money files together without a second picker.

---

## 6. Encrypted files / ciphertext blobs (a layer)

Not a third location — a discipline applied to options 2–5 and 7–8.

**How the app talks to it.** `crypto.subtle` (AES-GCM, non-extractable `CryptoKey`, PBKDF2). Or SQLite page encryption (SEE / Multiple Ciphers) when the store is SQLite.

**Durability / backup.** Same as the underlying store. Ciphertext exports are safer to put in cloud backup than plaintext Journey data.

**Privacy.**

| Attacker | Passphrase-derived key | Non-extractable key sitting in IndexedDB | Key in the same JSON as the data |
| --- | --- | --- | --- |
| Clear site data / eviction | Data gone unless file-backed | Data gone | Data gone |
| Disk image / other OS user | Protected | Weak (profile contains the key) | None |
| XSS / hostile script on origin | Protected until the operator unlocks | **None** — the page can decrypt | None |
| “Clear cookies” but file remains | File still locked | N/A | N/A |

For Local’s “more private than Demo” bar, **passphrase (or OS keychain via a companion)** is the only scheme that changes the XSS and disk-image story. Anything that auto-unlocks from origin storage is obfuscation.

**Trade-off.** Real privacy costs a lock screen and a forgotten-password story (Local has no account-recovery server — by design). Worth pairing with a user-visible file or a companion DB so a locked file is still backable.

---

## 7. Thin local HTTP server + on-disk SQLite (or files)

**What it is.** A small process the operator starts (`human-hud` CLI, docker compose, a systemd user unit) that listens on `127.0.0.1` and stores a real SQLite file (or a directory of JSON) next to the process. The website is still a website: static assets plus `fetch`.

Postgres-on-localhost is possible and strictly more moving parts than a single-player desktop HUD needs. Treat “a local server” as **SQLite on disk behind HTTP** unless Journey later needs a server-class engine.

**How the app talks to it.** `fetch('http://127.0.0.1:<port>/…')`. CORS: either serve the UI from the same origin as the API, or send ACAO for the UI origin. Binding **only** to loopback is the privacy control. Optional token in a local file so a tab on another origin cannot casually read the API.

**Durability.** Ordinary filesystem + SQLite. Independent of browser quota, persist(), Safari 7-day, and “clear site data.” Process crash ≠ data loss if writes are transactional.

**Backup.** Copy the file. Same as any desktop app.

**Privacy.** Data is off the origin. XSS in the static UI can still call the API **from that browser** if the operator has the server up — mitigate with a CSRF token, a loopback-only bind, and optionally a passphrase on the DB (SQLCipher). The store is not in DevTools → Application → IndexedDB. Remote Human HUD (Demo) cannot see it.

**Encryption.** SQLCipher / OS file permissions / disk encryption (FileVault, LUKS, BitLocker). The operator already has disk encryption on a modern desktop; that covers lost-laptop better than in-page AES.

**Trade-off.** Strongest durability and the cleanest “Local is closed to the world” story **without** becoming a native app. Cost: Local is no longer “open the GitHub Pages URL.” There is an install/run step. The pick ticket should treat that as a product decision, not a library decision.

A local server can still serve the **same** frontend bundle Demo uses; only the store adapter changes.

---

## 8. Thin native companion (Tauri / Electron / Wails)

**What it is.** The same UI in a WebView, plus OS APIs: unrestricted filesystem, SQLite (`rusqlite` / better-sqlite3), OS keychain.

**How the app talks to it.** IPC (`invoke`), not `fetch`. This is no longer “a desktop website” except that the UI is HTML.

**Durability / backup / privacy / encryption.** Same as any single-player desktop app. Keychain-backed keys beat in-page Web Crypto. No browser eviction.

**Trade-off.** Only justified if Local must feel like an installed app (auto-start, tray, OS file associations) or if File System Access + Firefox/Safari is unacceptable **and** a loopback server is also unacceptable. Heavier packaging (especially Electron). Two runtimes to test. Out of scope for “browser-served” unless the later pick explicitly accepts a companion.

---

## Options that are not Local stores

| Mechanism | Why not |
| --- | --- |
| `sessionStorage` | Tab-lifetime. |
| Cookies | Tiny, sent on every request if Local has any HTTP API. |
| Cache API | HTTP request/response pairs; eviction-oriented. |
| Web SQL | Removed. |
| Deprecated sandboxed File System / FileWriter | Chromium-only ancestor of OPFS. |
| DuckDB-WASM | Same persistence class as option 4 (OPFS); an analytics engine, not a smaller store. |
| PouchDB / RxDB / Automerge / Electric | Sync/CRDT stacks. Local is single-player with no Human HUD cloud on this map. |
| Browser extension `chrome.storage` | Would make Local an extension, not a website. |
| `file://` pages talking to the disk | Blocked; not a store. |

---

## Comparison (Local-shaped)

| Option | Durability vs Demo | Backup | Privacy vs other apps / clear-data | Encryption | How the page talks | Extra process | Desktop browser hole |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `localStorage` | Same as Demo | App export only | Origin; wiped with site data | Layer only | Sync JS | No | Cap + sync main thread |
| IndexedDB + `persist()` | Much larger; persist is heuristic | App export only | Origin; wiped with site data; Safari 7-day | Web Crypto layer | Async JS | No | persist() can silently fail |
| OPFS files | Same class as IDB; flushable | App export only | Origin; wiped with site data | Layer | `getDirectory()` / worker | No | Invisible files vanish with origin |
| SQLite WASM + OPFS | IDB-class + SQL transactions | Export bytes | Origin; wiped with site data | SEE / Multiple Ciphers / layer | Worker + VFS | No | COOP/COEP or exclusive locks |
| File System Access | OS file; survives clear-data | Ordinary file copy | Visible file; handle still in IDB | Layer or encrypted DB file | Pickers + stored handle | No | **No Firefox / Safari live write** |
| Loopback server + SQLite | OS file | Ordinary file copy | Off-origin; loopback bind | SQLCipher / disk crypto | `fetch` | Yes (HTTP) | Operator must run it |
| Native shell | OS file | Ordinary file copy | App data dir + keychain | Keychain + SQLCipher | IPC | Yes (app) | Not a website |

---

## What the pick should weigh (without weighing it here)

[Which durable store does Local use?](https://github.com/juancrfig/human-hud/issues/10) already frames the product constraint: one product, two stores; Local holds real life data and must be more secure and reliable than Demo.

Questions that research leaves open (they are product calls, not missing facts):

1. **May Local require Chromium**, or must Firefox/Safari write live to disk?
2. **May Local require a process** besides the browser (loopback server or native shell)?
3. **Is “survives Clear site data and Safari 7-day” mandatory**, or is `persist()` + in-app export enough?
4. **Is a passphrase unlock** acceptable for Local, or must the HUD open as easily as Demo?
5. **Must the operator see a file** they can copy, or is an in-app export enough?

Combinations that are coherent (still not a pick):

- Static Local + IndexedDB or SQLite-WASM, `persist()`, encrypted-at-rest optional, export-to-file required.
- Static Local + File System Access directory (Chromium), snapshot fallback elsewhere.
- Same UI + loopback SQLite, Demo unchanged.

Do not invent a third product. Demo stays on `localStorage`.

## Sources

- [MDN: Storage quotas and eviction criteria](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) (updated 2026-01-05)
- [MDN: Origin private file system](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system)
- [MDN: `showSaveFilePicker`](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)
- [web.dev: Storage for the web](https://web.dev/articles/storage-for-the-web)
- [web.dev: Persistent storage](https://web.dev/articles/persistent-storage) (`persist()` heuristics)
- [Chrome: IndexedDB durability default → `relaxed`](https://developer.chrome.com/blog/indexeddb-durability-mode-now-defaults-to-relaxed)
- [Chrome: File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access)
- [Chrome: Persistent permissions for File System Access](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api)
- [sqlite.org: WASM persistent storage / OPFS VFSes](https://sqlite.org/wasm/doc/trunk/persistence.md)
- [sqlite.org: WASM SEE](https://sqlite.org/wasm/doc/trunk/see.md)
- [PowerSync: current state of SQLite persistence on the web](https://powersync.com/blog/sqlite-persistence-on-the-web) (2025-11; encryption-extension landscape)
- [WebKit: 7-day cap on script-writable storage](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)
- [WICG File System Access](https://wicg.github.io/file-system-access/)
