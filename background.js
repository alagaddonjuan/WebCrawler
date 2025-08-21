// This is the brain of the crawler, running as a service worker.
chrome.runtime.onInstalled.addListener(() => {
  // Create a Google Form at forms.google.com for your feedback
  const uninstallUrl = 'https://docs.google.com/forms/d/e/1FAIpQLSfgbiV7WQ7rt8c4dH4j1eYsuUvq-skMsSSdquxk8cG5mR5MCQ/viewform';
  chrome.runtime.setUninstallURL(uninstallUrl);
});
// --- Injected function that runs on the target page ---
function scrapePage(settings) {
    const toAbsoluteUrl = (url) => new URL(url, document.baseURI).href;
    const allExtractedData = [];
    
    // Check for error pages first
    const pageTitle = document.title.toLowerCase();
    const mainHeading = document.querySelector('h1');
    const mainHeadingText = mainHeading ? mainHeading.textContent.toLowerCase() : '';

    if (pageTitle.includes('404') || pageTitle.includes('not found') || mainHeadingText.includes('not found')) {
        return { extractedData: [], foundLinks: Array.from(document.querySelectorAll("a")).map(a => a.href) };
    }

    // --- NEW: Advanced Extraction Logic ---
    if (settings.action === 'extract_advanced') {
        // 1. Find all the container elements on the page
        const itemContainers = document.querySelectorAll(settings.container);

        // 2. Loop through each container to find the data inside it
        itemContainers.forEach(container => {
            const extractedItem = {}; // Create an object for this single item

            // 3. Loop through the fields the user defined
            settings.fields.forEach(field => {
                let element;
        // First, check if the container ITSELF matches the field's selector
        if (container.matches(field.selector)) {
            element = container;
        } else {
            // If not, THEN search for the element inside the container
            element = container.querySelector(field.selector);
        }
                if (element) {
                    // Check for common attributes first, otherwise get the text
                    if (element.hasAttribute('src')) {
                        extractedItem[field.name] = toAbsoluteUrl(element.getAttribute('src'));
                    } else if (element.hasAttribute('href')) {
                        extractedItem[field.name] = toAbsoluteUrl(element.getAttribute('href'));
                    } else {
                        extractedItem[field.name] = element.textContent.trim();
                    }
                } else {
                    extractedItem[field.name] = null; // Field not found in this container
                }
            });
            allExtractedData.push(extractedItem);
        });
    }

    // Always find all links on the page for the next level of crawling
    const foundLinks = Array.from(document.querySelectorAll("a")).map(a => a.href);

    return { extractedData: allExtractedData, foundLinks: foundLinks };
}


// --- CRAWLER STATE ---
let crawlState = 'stopped';
// ... (The rest of the file remains exactly the same as before) ...
let crawlQueue = [];
let visitedUrls = new Set();
let allExtractedData = [];
let crawlSettings = {};
let startingTabId = null;

// --- MESSAGE LISTENER ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'start-crawl') {
        startCrawl(message.settings);
        sendResponse({ status: "Crawl started" });
    } else if (message.type === 'pause-crawl') {
        crawlState = 'paused';
        sendResponse({ status: "Crawl paused" });
    } else if (message.type === 'resume-crawl') {
        crawlState = 'running';
        processQueue();
        sendResponse({ status: "Crawl resumed" });
    } else if (message.type === 'stop-crawl') {
        crawlState = 'stopped';
        sendResponse({ status: "Crawl stopped" });
    } else if (message.type === 'get-status') {
        sendResponse({
            state: crawlState,
            data: allExtractedData,
            queueLength: crawlQueue.length
        });
    }
    return true;
});

// --- MAIN CRAWL FUNCTION ---
async function startCrawl(settings) {
    updateAnalytics(settings);
    crawlState = 'running';
    crawlQueue = [];
    visitedUrls = new Set();
    allExtractedData = [];
    crawlSettings = settings;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
        crawlState = 'stopped';
        return;
    }
    startingTabId = tab.id;
    
    crawlQueue.push({ url: tab.url, depth: 0 });
    visitedUrls.add(tab.url);

    processQueue();
}

// --- QUEUE PROCESSOR ---
async function processQueue() {
    if (crawlState !== 'running') {
        if (crawlState === 'stopped') {
            sendMessageToPopup({ type: 'crawl-stopped', payload: allExtractedData });
        }
        return;
    }

    if (crawlQueue.length === 0) {
        crawlState = 'stopped';
        sendMessageToPopup({ type: 'crawl-complete', payload: allExtractedData });
        return;
    }

    const { url, depth } = crawlQueue.shift();

    sendMessageToPopup({ type: 'crawl-status', payload: `Crawling: ${url}` });

    try {
        await chrome.tabs.update(startingTabId, { url: url });
        
        await new Promise(resolve => {
            const listener = (tabId, changeInfo) => {
                if (tabId === startingTabId && changeInfo.status === 'complete') {
                    chrome.tabs.onUpdated.removeListener(listener);
                    // Add a small extra delay for dynamically loaded content
                    setTimeout(resolve, 500);
                }
            };
            chrome.tabs.onUpdated.addListener(listener);
        });

        const injectionResults = await chrome.scripting.executeScript({
            target: { tabId: startingTabId },
            function: scrapePage,
            args: [crawlSettings] // Pass the entire settings object
        });

        if (injectionResults && injectionResults[0] && injectionResults[0].result) {
            const { extractedData, foundLinks } = injectionResults[0].result;
            
            if (extractedData.length > 0) {
                allExtractedData.push(...extractedData);
            }
            
            if (depth < crawlSettings.depth) {
                for (const link of foundLinks) {
                    const absoluteLink = new URL(link, url).href;
                    if (!visitedUrls.has(absoluteLink)) {
                        if (crawlSettings.scope && new URL(absoluteLink).hostname !== new URL(url).hostname) {
                            continue;
                        }
                        visitedUrls.add(absoluteLink);
                        crawlQueue.push({ url: absoluteLink, depth: depth + 1 });
                    }
                }
            }
        }
    } catch (error) {
        console.error(`Failed to crawl ${url}:`, error);
    }
    
    setTimeout(processQueue, 2000);
}

async function updateAnalytics(settings) {
    const { totalCrawls = 0 } = await chrome.storage.local.get("totalCrawls");
    chrome.storage.local.set({ totalCrawls: totalCrawls + 1 });

    // Let's also count the most common HTML tags used in selectors
    const { tagCounts = {} } = await chrome.storage.local.get("tagCounts");
    const containerTag = settings.container.split(/[\s.#[>]/)[0] || 'element';
    tagCounts[containerTag] = (tagCounts[containerTag] || 0) + 1;

    settings.fields.forEach(field => {
        const fieldTag = field.selector.split(/[\s.#[>]/)[0] || 'element';
        tagCounts[fieldTag] = (tagCounts[fieldTag] || 0) + 1;
    });
    chrome.storage.local.set({ tagCounts });
}

// --- POPUP COMMUNICATION ---
function sendMessageToPopup(message) {
    chrome.runtime.sendMessage(message).catch(error => {});
}