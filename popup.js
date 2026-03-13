const groqKeyInput = document.getElementById("groqKey");
const saveBtn = document.getElementById("saveBtn");
const statusEl = document.getElementById("status");

chrome.storage.local.get(["openrouterApiKey"], (result) => {
    if (result.openrouterApiKey) {
        groqKeyInput.value = result.openrouterApiKey;
        showStatus(`✅ OpenRouter configured`, "configured");
    }
});

saveBtn.addEventListener("click", () => {
    const openrouterKey = groqKeyInput.value.trim();

    if (!openrouterKey) {
        showStatus("⚠️ Enter an OpenRouter API key", "error");
        return;
    }

    chrome.storage.local.set({ openrouterApiKey: openrouterKey }, () => {
        showStatus(`✅ OpenRouter key saved!`, "success");
    });
});

function showStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = "status " + type;
}
