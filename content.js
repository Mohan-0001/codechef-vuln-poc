(function () {
    function detectLanguage() {
        const selectors = [
            '[class*="language-selector"] span',
            '[class*="LanguageSelector"] span',
            'button[class*="lang"] span',
            '[data-testid="language-dropdown"]',
            'select[class*="lang"]',
        ];

        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el) {
                const text = el.textContent.trim().toLowerCase();
                if (text) return text;
            }
        }

        const allButtons = document.querySelectorAll("button, [role='button']");
        const langKeywords = [
            "java",
            "python",
            "c++",
            "cpp",
            "c#",
            "javascript",
            "ruby",
            "go",
            "rust",
            "kotlin",
            "swift",
        ];
        for (const btn of allButtons) {
            const txt = btn.textContent.trim().toLowerCase();
            for (const kw of langKeywords) {
                if (txt === kw || txt.startsWith(kw + " ")) return kw;
            }
        }

        return "java";
    }

    const MAX_PROBLEM_CHARS = 20000;

    function extractProblemText() {
        const selectors = [
            '[class*="_problemBody"]',
            '[class*="problem-statement"]',
            '[class*="ProblemBody"]',
            '[class*="problem-body"]',
            ".problem-statement",
            "#problem-statement",
            "main",
            '[role="main"]',
        ];

        let container = null;
        for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (el && el.innerHTML.length > 100) {
                container = el;
                break;
            }
        }
        if (!container) container = document.body;

        const clone = container.cloneNode(true);

        const junkSelectors = [
            "script", "style", "svg", "iframe", "video", "audio", "canvas",
            "noscript", "link", "meta",
            ".ace_editor", "[class*='ace_']",
            "[hidden]", "[aria-hidden='true']",
            "nav", "header", "footer", "aside",
            "[class*='nav']", "[class*='Nav']",
            "[class*='header']", "[class*='Header']",
            "[class*='footer']", "[class*='Footer']",
            "[class*='sidebar']", "[class*='Sidebar']",
            "[class*='breadcrumb']", "[class*='Breadcrumb']",
            "[class*='advertisement']", "[class*='ad-']", "[class*='Ad']",
            "[class*='banner']", "[class*='Banner']",
            "[class*='cookie']", "[class*='Cookie']",
            "[class*='modal']", "[class*='Modal']",
            "[class*='tooltip']", "[class*='Tooltip']",
            "[class*='dropdown-menu']",
            "[class*='social']", "[class*='share']", "[class*='Share']",
            "[class*='comment']", "[class*='Comment']",
            "form", "select", "button", "[role='button']",
            "input:not([type='hidden'])",
            "img", "picture", "figure",
        ];
        clone.querySelectorAll(junkSelectors.join(", "))
            .forEach((el) => el.remove());

        clone.querySelectorAll(".katex").forEach((katex) => {
            const annotation = katex.querySelector("annotation");
            if (annotation) {
                katex.replaceWith(document.createTextNode(annotation.textContent));
            } else {
                const mathml = katex.querySelector(".katex-mathml");
                if (mathml) {
                    katex.replaceWith(document.createTextNode(mathml.textContent));
                }
            }
        });

        clone.querySelectorAll("pre").forEach((pre) => {
            const marker = `\n\`\`\`\n${pre.textContent.trim()}\n\`\`\`\n`;
            pre.replaceWith(document.createTextNode(marker));
        });

        let text = clone.innerText || clone.textContent || "";

        text = text
            .replace(/[ \t]+/g, " ")
            .replace(/\n{3,}/g, "\n\n")
            .replace(/^\s+|\s+$/gm, "")
            .replace(/^\s*\n/gm, "\n")
            .trim();

        text = text
            .split("\n")
            .filter((line) => {
                const l = line.trim();
                if (l.length === 0) return true;
                if (l.length <= 3 && !/^\d+$/.test(l) && !/^[=\-*#>]/.test(l)) return false;
                return true;
            })
            .join("\n");

        if (text.length > MAX_PROBLEM_CHARS) {
            text = text.substring(0, MAX_PROBLEM_CHARS) + "\n\n[...truncated]";
            console.warn(
                `[CodeChef Solver] Problem text truncated from ${text.length} to ${MAX_PROBLEM_CHARS} chars`
            );
        }

        return text;
    }

    function readEditorCode() {
        const editorEl =
            document.querySelector(".ace_editor") ||
            document.querySelector('[class*="editor"]');

        if (editorEl && editorEl.env && editorEl.env.editor) {
            return editorEl.env.editor.getValue();
        }

        if (typeof ace !== "undefined") {
            const editors = document.querySelectorAll(".ace_editor");
            for (const el of editors) {
                try {
                    const inst = ace.edit(el);
                    if (inst) return inst.getValue();
                } catch (_) { }
            }
        }

        const textLayer = document.querySelector(".ace_text-layer");
        if (textLayer) {
            const lines = textLayer.querySelectorAll(".ace_line");
            let editorText = Array.from(lines)
                .map((line) => line.textContent)
                .join("\n");
            console.log(`Editor text ${editorText}`);
            return editorText;
        }

        return "";
    }

    function injectCodeIntoEditor(code) {
        const editorEl =
            document.querySelector(".ace_editor") ||
            document.querySelector('[class*="editor"]');

        if (editorEl && editorEl.env && editorEl.env.editor) {
            const editor = editorEl.env.editor;
            editor.setValue(code, -1);
            editor.clearSelection();
            return true;
        }

        if (typeof ace !== "undefined") {
            const editors = document.querySelectorAll(".ace_editor");
            for (const el of editors) {
                const editorInstance = ace.edit(el);
                if (editorInstance) {
                    editorInstance.setValue(code, -1);
                    editorInstance.clearSelection();
                    return true;
                }
            }
        }

        const textLayer = document.querySelector(".ace_text-layer");
        if (textLayer) {
            const textarea = document.querySelector(".ace_text-input");
            if (textarea) {
                textarea.focus();
                document.execCommand("selectAll", false, null);
                document.execCommand("insertText", false, code);
                return true;
            }
        }

        return false;
    }

    let copiedEditorCode = "";

    const SHORTCUT_MAP = {
        g: { provider: "openrouter", label: "DeepSeek" },
    };

    function triggerSolve(provider, label) {
        console.log(`⏳ [${label}] Extracting problem & generating solution...`);

        const problemText = extractProblemText();
        const language = detectLanguage();
        const existingCode = readEditorCode();

        const finalEditorCode = (copiedEditorCode && copiedEditorCode.length>0) ? copiedEditorCode : existingCode;

        console.log(`[CodeChef Solver] Provider: ${label}`);
        console.log("[CodeChef Solver] Detected language:", language);
        console.log("[CodeChef Solver] Problem text length:", problemText.length);
        console.log("[CodeChef Solver] Existing editor code length:", existingCode.length);
        console.log("[CodeChef Solver] Copied editor code length:", copiedEditorCode.length);
        console.log("[CodeChef Solver] Final chosen editor code length:", finalEditorCode.length);

        chrome.runtime.sendMessage(
            {
                action: "solve",
                provider: provider,
                problemText: problemText,
                language: language,
                editorCode: finalEditorCode,
            },
            function (response) {
                if (chrome.runtime.lastError) {
                    console.error("[CodeChef Solver] Error:", chrome.runtime.lastError);
                    console.log("❌ Extension error — check console");
                    return;
                }

                if (response && response.error) {
                    console.error("[CodeChef Solver] API Error:", response.error);
                    console.log(`❌ [${label}] ${response.error}`);
                    return;
                }

                if (response && response.code) {
                    const injected = injectCodeIntoEditor(response.code);
                    if (injected) {
                        console.log(`✅ [${label}] Solution injected!`);
                    } else {
                        navigator.clipboard
                            .writeText(response.code)
                            .then(() => {
                                console.log("📋 Copied to clipboard (editor not found)");
                            })
                            .catch(() => {
                                console.log("❌ Could not inject or copy code");
                                console.log("[CodeChef Solver] Generated code:\n", response.code);
                            });
                    }
                } else {
                    console.log("❌ No code received from AI");
                }
            }
        );
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === "stream_chunk") {
            if (message.code) {
                injectCodeIntoEditor(message.code);
            }
        }
    });

    document.addEventListener(
        "keydown",
        function (e) {
            if (e.shiftKey && e.key.toLowerCase() === "e") {
                const selectedText = window.getSelection().toString();
                if (selectedText.trim()) {
                    copiedEditorCode = selectedText;
                    console.log(`✅ Copied ${copiedEditorCode.length} characters of code!`);
                    console.log("[CodeChef Solver] Copied code via Shift+E, length:", copiedEditorCode.length);
                } else {
                    console.log("⚠️ No text selected to copy.");
                }
                return;
            }

            if (!(e.shiftKey || e.ctrlKey || e.metaKey)) return;

            const mapping = SHORTCUT_MAP[e.key.toLowerCase()];
            if (mapping) {
                e.preventDefault();
                e.stopPropagation();
                triggerSolve(mapping.provider, mapping.label);
            }
        },
        true
    );

    console.log("[CodeChef Solver] Content script loaded — Ctrl+G (DeepSeek) & Shift+E (Copy Selection)");
})();
