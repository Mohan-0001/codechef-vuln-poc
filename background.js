import SYSTEM_PROMPT from './systemPrompt.js';

const PROVIDERS = {
    openrouter: {
        url: "https://openrouter.ai/api/v1/chat/completions",
        model: "deepseek/deepseek-v3.2-exp",
        storageKey: "openrouterApiKey",
        name: "DeepSeek (OpenRouter)",
    },
};

const MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_MS = 5000;

function buildSystemPrompt(language) {
    return `${SYSTEM_PROMPT}

Language: ${language}
Boilerplate code is already provided - complete it. Return ONLY raw code, no markdown.`;
}

function buildUserMessage(problemText, editorCode) {
    const codeSection =
        editorCode && editorCode.trim().length > 10
            ? `\n\n---\n\nHere is the existing code in the editor (boilerplate/template):\n\n${editorCode}`
            : "";
    return `Here is the problem statement:\n\n${problemText}${codeSection}`;
}

function parseRetryDelay(errorBody) {
    try {
        const json = JSON.parse(errorBody);
        const details = json?.error?.details;
        if (Array.isArray(details)) {
            for (const d of details) {
                if (d.retryDelay) {
                    const secs = parseFloat(d.retryDelay);
                    if (!isNaN(secs)) return secs * 1000;
                }
            }
        }
    } catch (_) { }
    return DEFAULT_RETRY_DELAY_MS;
}

async function fetchWithRetry(url, options, retries = MAX_RETRIES) {
    for (let attempt = 0; attempt <= retries; attempt++) {
        const response = await fetch(url, options);

        if (response.status === 429 && attempt < retries) {
            const errBody = await response.text();
            const delayMs = parseRetryDelay(errBody);
            console.warn(
                `[CodeChef Solver] 429 rate-limited — retrying in ${(delayMs / 1000).toFixed(1)}s (attempt ${attempt + 1}/${retries})...`
            );
            await new Promise((r) => setTimeout(r, delayMs));
            continue;
        }

        return response;
    }
}

async function callOpenRouter(apiKey, problemText, language, editorCode, tabId) {
    const userMsg = buildUserMessage(problemText, editorCode);
    console.log(`this is actual editor code ${userMsg}`);
    console.log(`[CodeChef Solver] OpenRouter input: ~${userMsg.length} chars`);

    const response = await fetchWithRetry(PROVIDERS.openrouter.url, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://codechef.com",
            "X-Title": "CodeChef Auto-Solver",
        },
        body: JSON.stringify({
            model: PROVIDERS.openrouter.model,
            messages: [
                { role: "system", content: buildSystemPrompt(language) },
                { role: "user", content: userMsg },
            ],
            temperature: 0.1,
            max_tokens: 4096,
            stream: true,
        }),
    });

    if (!response.ok) {
        const errBody = await response.text();
        throw new Error(`OpenRouter API ${response.status}: ${errBody}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let fullText = "";

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');

            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const dataStr = line.slice(6).trim();
                    if (dataStr === '[DONE]') continue;

                    try {
                        const data = JSON.parse(dataStr);
                        const content = data.choices?.[0]?.delta?.content || "";
                        if (content) {
                            fullText += content;
                            if (tabId) {
                                chrome.tabs.sendMessage(tabId, {
                                    action: "stream_chunk",
                                    code: stripCodeFences(fullText)
                                }).catch(() => { });
                            }
                        }
                    } catch (e) {
                    }
                }
            }
        }
    } finally {
        reader.releaseLock();
    }

    return stripCodeFences(fullText.trim());
}

function stripCodeFences(code) {
    return code
        .replace(/^```[\w]*\n?/gm, "")
        .replace(/\n?```$/gm, "")
        .trim();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action !== "solve") return false;

    const provider = message.provider;
    const config = PROVIDERS[provider];

    if (!config) {
        sendResponse({ error: `Unknown provider: ${provider}` });
        return true;
    }

    (async () => {
        try {
            const result = await chrome.storage.local.get([config.storageKey]);
            const apiKey = result[config.storageKey];

            if (!apiKey) {
                sendResponse({
                    error: `No ${config.name} API key set — click the extension icon to configure it.`,
                });
                return;
            }

            console.log(`[CodeChef Solver] Calling ${config.name} for ${message.language} solution...`);

            const tabId = sender.tab ? sender.tab.id : null;
            console.log(`this is something: ${message.editorCode}`);
            const code = await callOpenRouter(apiKey, message.problemText, message.language, message.editorCode, tabId);

            if (!code) {
                sendResponse({ error: "LLM returned an empty response." });
                return;
            }

            console.log(`[CodeChef Solver] Got ${config.name} solution, length: ${code.length}`);
            sendResponse({ code });
        } catch (err) {
            console.error(`[CodeChef Solver] ${config.name} Error:`, err);
            sendResponse({ error: err.message || "Unknown error occurred." });
        }
    })();

    return true;
});

console.log("[CodeChef Solver] Background service worker loaded (OpenRouter - DeepSeek).");
