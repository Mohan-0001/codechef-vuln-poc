# 👻 codechef-vuln-poc

<div align="center">

![Banner](https://img.shields.io/badge/Type-Proof%20of%20Concept-red?style=for-the-badge&logo=googlechrome&logoColor=white)
![Status](https://img.shields.io/badge/Status-Responsible%20Disclosure-orange?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)
![Manifest](https://img.shields.io/badge/Manifest-V3-green?style=for-the-badge&logo=googlechrome)
![AI](https://img.shields.io/badge/AI-DeepSeek%20via%20OpenRouter-purple?style=for-the-badge)

**A proof-of-concept Chrome extension that exposes CodeChef's client-side contest vulnerability —
auto-solves problems via DeepSeek AI and injects code directly into the ACE editor.**

*Built for responsible disclosure. Not for cheating.*

[🚨 The Vulnerability](#-the-vulnerability) · [⚙️ How It Works](#%EF%B8%8F-how-it-works) · [🗺️ Architecture](#%EF%B8%8F-full-pipeline-architecture) · [🛡️ Mitigation](#%EF%B8%8F-suggested-mitigations) · [🚀 Setup](#-setup--installation)

</div>

---

## ⚠️ Disclaimer

> **This project is purely a security research / proof-of-concept.**
> It was built to responsibly disclose a real vulnerability in online competitive programming platforms — not to enable academic dishonesty or cheating in any contest.
> The author does **not** endorse or encourage misuse of this tool.
> Use it only in your own accounts, in non-competitive environments, for learning purposes.

---

## 🎯 What Is This?

Online coding platforms like CodeChef run their contest interfaces **entirely on the client side** — the problem statement is in the DOM, the code editor is an ACE instance in the browser, and there is no sandboxing, behavioral monitoring, or extension detection during contests.

This PoC exploits that fact end-to-end:

1. **Reads** the problem statement directly from the DOM
2. **Detects** the selected programming language
3. **Reads** any existing boilerplate code from the ACE editor
4. **Sends** everything to DeepSeek via OpenRouter API
5. **Streams** the AI-generated solution back in real time
6. **Injects** the code directly into the ACE editor — silently, without a single copy-paste

All triggered with a single keyboard shortcut: **`Ctrl + G`**

---

## 🚨 The Vulnerability

CodeChef contests — especially those used for:
- 🎓 College internal assessments
- 💼 Campus placement screening rounds
- 📊 Rating-based shortlisting

...have **no client-side protection** against browser extensions manipulating the DOM.

| Attack Surface | Status |
|---|---|
| DOM problem statement is publicly readable | ✅ Exploitable |
| ACE editor instance accessible via `window` / DOM | ✅ Exploitable |
| No extension detection or CSP blocking | ✅ Exploitable |
| No clipboard / paste event anomaly detection | ✅ Exploitable |
| No keystroke timing / behavioral analysis | ✅ Exploitable |
| Server-side code originality check | ❌ Not present |

This means a tool can read the problem, generate a solution, and write it to the editor — and the platform cannot distinguish it from a human solving the problem manually.

---

## 🗺️ Full Pipeline Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        BROWSER (codechef.com)                           │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │                        content.js                                │   │
│  │                                                                  │   │
│  │   User presses Ctrl+G                                            │   │
│  │         │                                                        │   │
│  │         ▼                                                        │   │
│  │   ┌─────────────────┐    ┌──────────────────┐                   │   │
│  │   │ extractProblem  │    │  detectLanguage   │                   │   │
│  │   │   Text()        │    │  ()               │                   │   │
│  │   │                 │    │                   │                   │   │
│  │   │ DOM scraping    │    │ Scans dropdowns   │                   │   │
│  │   │ KaTeX parsing   │    │ & buttons for     │                   │   │
│  │   │ Noise removal   │    │ lang keywords     │                   │   │
│  │   └────────┬────────┘    └────────┬──────────┘                  │   │
│  │            │                      │                              │   │
│  │            ▼                      ▼                              │   │
│  │   ┌─────────────────────────────────────────┐                   │   │
│  │   │           readEditorCode()               │                   │   │
│  │   │                                          │                   │   │
│  │   │  Method 1: editorEl.env.editor           │                   │   │
│  │   │  Method 2: ace.edit(el) global           │                   │   │
│  │   │  Method 3: .ace_text-layer DOM scrape    │                   │   │
│  │   └────────────────────┬─────────────────────┘                  │   │
│  │                        │                                         │   │
│  │                        ▼                                         │   │
│  │   chrome.runtime.sendMessage({ action: "solve", ... })          │   │
│  │                        │                                         │   │
│  └────────────────────────┼─────────────────────────────────────── ┘   │
│                           │                                             │
│  ┌────────────────────────┼──────────────────────────────────────────┐ │
│  │               background.js (Service Worker)                      │ │
│  │                        │                                          │ │
│  │                        ▼                                          │ │
│  │   chrome.storage.local.get(openrouterApiKey)                     │ │
│  │                        │                                          │ │
│  │                        ▼                                          │ │
│  │   ┌──────────────────────────────────────────┐                   │ │
│  │   │         buildSystemPrompt(language)       │                   │ │
│  │   │  + buildUserMessage(problemText, code)    │                   │ │
│  │   └──────────────────┬───────────────────────┘                   │ │
│  │                      │                                            │ │
│  │                      ▼                                            │ │
│  │   POST https://openrouter.ai/api/v1/chat/completions             │ │
│  │   model: deepseek/deepseek-v3-exp                                │ │
│  │   stream: true                                                   │ │
│  │                      │                                            │ │
│  │                      ▼                                            │ │
│  │   ┌──────────────────────────────────────────┐                   │ │
│  │   │        SSE Stream Reader                 │                   │ │
│  │   │  ReadableStream → TextDecoder → chunks   │                   │ │
│  │   │  Parse "data: {...}" lines               │                   │ │
│  │   │  Accumulate fullText                     │                   │ │
│  │   │  → sendMessage(stream_chunk) per chunk   │                   │ │
│  │   └──────────────────┬───────────────────────┘                   │ │
│  │                      │                                            │ │
│  └──────────────────────┼────────────────────────────────────────── ┘ │
│                          │                                              │
│  ┌───────────────────────┼─────────────────────────────────────────┐   │
│  │               content.js (stream listener)                      │   │
│  │                       │                                         │   │
│  │                       ▼                                         │   │
│  │   ┌──────────────────────────────────────────┐                  │   │
│  │   │       injectCodeIntoEditor(code)          │                  │   │
│  │   │                                          │                  │   │
│  │   │  Method 1: editorEl.env.editor.setValue  │                  │   │
│  │   │  Method 2: ace.edit(el).setValue         │                  │   │
│  │   │  Method 3: execCommand insertText        │                  │   │
│  │   │  Fallback: navigator.clipboard.write     │                  │   │
│  │   └──────────────────────────────────────────┘                  │   │
│  │                                                                  │   │
│  │              ✅ Code appears in editor — LIVE                    │   │
│  └──────────────────────────────────────────────────────────────── ┘   │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## ⚙️ How It Works

### File-by-File Breakdown

---

### 📄 `manifest.json` — The Entry Gate

Declares the extension's identity, permissions, and injection rules.

```json
"permissions": ["activeTab", "storage"],
"host_permissions": ["https://openrouter.ai/*"],
"content_scripts": [{ "matches": ["*://*.codechef.com/*"], "js": ["content.js"] }]
```

- Manifest V3 compliant
- Injects `content.js` on every CodeChef page at `document_idle`
- Stores API key securely in `chrome.storage.local` (never hardcoded)

---

### 🕵️ `content.js` — The Intelligence Layer

The most complex file. Runs directly on the CodeChef page and orchestrates everything.

**① Problem Extraction**
```
DOM Clone
  → Remove: nav, header, footer, scripts, ads, modals, buttons
  → Resolve: KaTeX math annotations → readable text
  → Format: <pre> blocks → fenced code blocks
  → Normalize: whitespace, blank lines, UI noise
  → Truncate: to 20,000 chars (~4,000 tokens)
```

**② Language Detection**
Tries layered CSS selectors targeting CodeChef's language dropdown. Falls back to scanning all buttons on the page for known language keywords (`java`, `python`, `c++`, etc.). Defaults to `java`.

**③ Editor Code Reading — 3 Fallback Methods**
```
Method 1: editorEl.env.editor.getValue()       ← ACE DOM instance
Method 2: ace.edit(el).getValue()              ← Global ACE object
Method 3: .ace_line elements → join("\n")      ← DOM text scraping
```

**④ Real-time Streaming Injection**
Listens for `stream_chunk` messages from the background worker and calls `injectCodeIntoEditor()` on every chunk — so code appears to type itself into the editor live.

**⑤ Keyboard Shortcuts**
| Shortcut | Action |
|---|---|
| `Ctrl + G` | Trigger AI solve via DeepSeek |
| `Shift + E` | Manually copy selected text as editor code override |

---

### ⚡ `background.js` — The API Bridge

Runs as a Manifest V3 service worker. Handles all network calls.

```
Message received: { action: "solve", provider, problemText, language, editorCode }
  │
  ├── Load API key from chrome.storage.local
  ├── Build system prompt (language-aware)
  ├── Build user message (problem + boilerplate)
  ├── POST to OpenRouter (stream: true)
  ├── SSE ReadableStream → chunk-by-chunk decode
  ├── sendMessage("stream_chunk") per delta
  └── Return final stripped code in sendResponse
```

**Auto-retry on 429:** Parses `retryDelay` from error body, waits, retries up to 2 times automatically.

**Code fence stripping:** Removes ` ```java ` and ` ``` ` wrappers from LLM output before injection.

---

### 🧠 `systemPrompt.js` — The Grandmaster Prompt

The engineering behind reliable AI output. Key directives:

- 🔍 **Internal verification** — model must trace through sample I/O before outputting anything
- 📐 **Complexity targeting** — O(N) or O(N log N) for N ≤ 10⁵
- 🔒 **Signature respect** — never modify boilerplate method signatures
- ⚡ **Java Fast I/O** — `BufferedReader`, `StringTokenizer`, `PrintWriter`
- 🚫 **No fluff** — raw compilable code only, no markdown, no explanation
- 🛡️ **Overflow prevention** — use `long` where necessary
- 🎯 **Exact output match** — must match sample I/O to the character

---

### 🎨 `popup.html` + `popup.js` — The Settings UI

A clean dark-themed popup for API key management.

- Saves OpenRouter API key to `chrome.storage.local`
- Shows configuration status on open
- Styled with a `#0f172a` dark slate theme, monospace font inputs

---

## 🚦 Flow Decision Chart

```
User on codechef.com presses Ctrl+G
            │
            ▼
    Is API key set?
    ┌──── NO ────┐
    │            │
    ▼            ▼
Show error    Extract problem text from DOM
              │
              ▼
         Detect language
              │
              ▼
         Read ACE editor boilerplate
              │
              ▼
    Was Shift+E used to override?
    ┌──── YES ────────── NO ────┐
    │                           │
    ▼                           ▼
Use copied text          Use ACE editor code
              │
              ▼
    Send to background worker
              │
              ▼
    Call OpenRouter SSE stream
              │
              ▼
    Chunks arriving?
    ┌──── YES ──────── DONE ────┐
    │                           │
    ▼                           ▼
Inject chunk           Strip code fences
into ACE editor        sendResponse({ code })
(live streaming)              │
                              ▼
                   injectCodeIntoEditor(final)
                              │
                   ┌────── Success? ──────┐
                   │                      │
                   ▼                      ▼
           ✅ Code in editor     📋 Copy to clipboard
```

---

## 🛡️ Suggested Mitigations

For CodeChef and similar platforms to address this class of vulnerability:

| Mitigation | Difficulty | Impact |
|---|---|---|
| Detect `setValue()` calls on ACE editor via MutationObserver | Medium | High |
| Flag abnormally fast code appearance (< 2s for 50+ lines) | Low | Medium |
| Randomize problem variants per user session | High | Very High |
| Code similarity scoring against known LLM output patterns | High | High |
| Proctored mode: disable extensions via `--disable-extensions` flag guidance | Low | Medium |
| Keystroke velocity / entropy behavioral analysis | High | High |
| Content Security Policy headers blocking extension scripts | Medium | Medium |

---

## 🚀 Setup & Installation

> ⚠️ For research/educational use only. Run this on your own account.

### Prerequisites
- Google Chrome / Chromium
- An [OpenRouter](https://openrouter.ai) account and API key
- Access to a CodeChef account

### Steps

**1. Clone the repo**
```bash
git clone https://github.com/yourusername/codechef-vuln-poc.git
cd codechef-vuln-poc
```

**2. Load in Chrome**
```
chrome://extensions  →  Enable Developer Mode  →  Load Unpacked  →  Select folder
```

**3. Configure API Key**
```
Click extension icon  →  Paste your OpenRouter API key  →  Save
```

**4. Test on CodeChef**
```
Open any CodeChef problem  →  Press Ctrl+G  →  Watch code generate live
```

---

## 📁 Project Structure

```
codechef-vuln-poc/
├── manifest.json       # Extension config, permissions, injection rules
├── content.js          # DOM scraping, language detection, editor injection
├── background.js       # Service worker, OpenRouter API, SSE streaming
├── systemPrompt.js     # AI system prompt (exported as ES module)
├── popup.html          # Settings UI markup + styles
├── popup.js            # API key save/load logic
└── README.md           # You are here
```

---

## 🔬 Technical Stack

| Component | Technology |
|---|---|
| Extension Platform | Chrome Extensions Manifest V3 |
| Content Layer | Vanilla JS (IIFE), DOM APIs |
| Background Worker | ES Module Service Worker |
| AI Provider | OpenRouter API |
| AI Model | `deepseek/deepseek-v3-exp` |
| Code Editor Target | ACE Editor |
| Streaming | Server-Sent Events (SSE) |
| Storage | `chrome.storage.local` |

---

## 🙏 Acknowledgements

This project was built by a self-learner deeply influenced by the free developer education community:

- **Piyush Garg** — for deep dives into backend and system design
- **Hitesh Choudhary** — for grounding in real-world JavaScript
- **Harkirat Singh** — for pushing the bar on full-stack thinking

And to **CodeChef** — for building a platform that has shaped millions of Indian developers. This disclosure comes with respect and the hope that it makes the platform stronger.

---

## 📬 Responsible Disclosure

This vulnerability was discovered and documented for the purpose of responsible disclosure. If you are a security engineer at CodeChef or a similar platform and want to discuss mitigations, feel free to open an issue or reach out directly.

---

<div align="center">

**Built with curiosity. Disclosed with responsibility.**

⭐ Star this repo if you found it insightful · 🍴 Fork it to explore further

</div>