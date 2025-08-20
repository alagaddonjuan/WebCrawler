// Get references to all UI elements
const downloadMp3Btn = document.getElementById("downloadMp3");
const extractLinksButton = document.getElementById("extractLinks");
const extractImagesButton = document.getElementById("extractImages");
const extractTextButton = document.getElementById("extractText");
const extractCustomButton = document.getElementById("extractCustom");
const clearDataButton = document.getElementById("clearData");
const customSelectorInput = document.getElementById("customSelector");
const dataOutput = document.getElementById("data");
const loadingSpinner = document.getElementById("loading");
const darkModeToggle = document.getElementById("darkModeToggle");
// New button references
const saveDataButton = document.getElementById("saveData");
const exportDataButton = document.getElementById("exportData");


// --- Injected function that runs on the target page ---
function scrapePage(action, selector) {
    const toAbsoluteUrl = (url) => new URL(url, document.baseURI).href;
    try {
        switch (action) {
            case 'download_mp3':
                const mp3Links = Array.from(document.querySelectorAll('a[href$=".mp3"]'));
                if (mp3Links.length > 0) {
                    const url = toAbsoluteUrl(mp3Links[0].href);
                    return { type: 'download', payload: { url: url, filename: url.substring(url.lastIndexOf('/') + 1) } };
                }
                return null;
            case 'extract_links':
                return { type: 'extract', payload: Array.from(document.querySelectorAll("a")).map(a => a.href) };
            case 'extract_images':
                return { type: 'extract', payload: Array.from(document.querySelectorAll("img")).map(img => toAbsoluteUrl(img.src)) };
            case 'extract_text':
                const texts = Array.from(document.querySelectorAll("p, li, h1, h2, h3, span, div")).map(el => el.textContent.trim()).filter(text => text.length > 10);
                return { type: 'extract', payload: [...new Set(texts)] };
            case 'extract_custom':
                if (!selector) return null;
                return { type: 'extract', payload: Array.from(document.querySelectorAll(selector)).map(el => el.textContent.trim()) };
            default:
                return null;
        }
    } catch (e) {
        return null;
    }
}


// --- Core Popup Functions ---

function startDownload(downloadInfo) {
    if (!downloadInfo || !downloadInfo.url) {
        dataOutput.textContent = "Error: Could not get a valid download link.";
        return;
    }
    alert("Download started!"); // Use alert for quick feedback
    chrome.downloads.download({ 
        url: downloadInfo.url,
        filename: downloadInfo.filename
    });
}

function executeScraping(action, selector = "") {
    loadingSpinner.style.display = 'block';
    dataOutput.textContent = ''; 

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (!tabs || tabs.length === 0) {
            loadingSpinner.style.display = 'none';
            return;
        }
        chrome.scripting.executeScript({
            target: { tabId: tabs[0].id },
            function: scrapePage,
            args: [action, selector]
        }, (injectionResults) => {
            loadingSpinner.style.display = 'none';
            if (!injectionResults || !injectionResults[0] || !injectionResults[0].result) {
                dataOutput.textContent = "Could not find any data on the page.";
                return;
            }
            const result = injectionResults[0].result;
            if (result.type === 'download') {
                startDownload(result.payload);
            } else if (result.type === 'extract') {
                if (result.payload && result.payload.length > 0) {
                    dataOutput.textContent = JSON.stringify(result.payload, null, 2);
                } else {
                    dataOutput.textContent = "No data found for that request.";
                }
            }
        });
    });
}

// --- New Functions for Save/Export ---

function saveData() {
    const data = dataOutput.textContent;
    if (data && data.trim().length > 0) {
        chrome.storage.local.set({ 'savedCrawledData': data }, () => {
            alert('Data saved!');
        });
    } else {
        alert('Nothing to save!');
    }
}

function exportData() {
    const data = dataOutput.textContent;
    if (data && data.trim().length > 0) {
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'extracted-data.json';
        a.click();
        URL.revokeObjectURL(url);
    } else {
        alert('Nothing to export!');
    }
}


// --- Event Listeners and Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    // Restore Dark Mode
    chrome.storage.local.get("darkMode", (result) => {
        if (result.darkMode) {
            darkModeToggle.checked = true;
            document.body.setAttribute("data-theme", "dark");
        }
    });
    darkModeToggle.addEventListener("change", () => {
        const isDarkMode = darkModeToggle.checked;
        document.body.setAttribute("data-theme", isDarkMode ? "dark" : "light");
        chrome.storage.local.set({ darkMode: isDarkMode });
    });
    
    // Restore saved data
    chrome.storage.local.get('savedCrawledData', (result) => {
        if (result.savedCrawledData) {
            dataOutput.textContent = result.savedCrawledData;
        }
    });
    
    // Attach all button click listeners
    downloadMp3Btn.addEventListener("click", () => executeScraping('download_mp3'));
    extractLinksButton.addEventListener("click", () => executeScraping('extract_links'));
    extractImagesButton.addEventListener("click", () => executeScraping('extract_images'));
    extractTextButton.addEventListener("click", () => executeScraping('extract_text'));
    extractCustomButton.addEventListener("click", () => {
        const selector = customSelectorInput.value.trim();
        if (selector) {
            executeScraping('extract_custom', selector);
        } else {
            alert("Please enter a CSS selector.");
        }
    });
    clearDataButton.addEventListener("click", () => {
        dataOutput.textContent = '';
        // Also clear the saved data from storage
        chrome.storage.local.remove('savedCrawledData');
    });
    saveDataButton.addEventListener("click", saveData);
    exportDataButton.addEventListener("click", exportData);
});