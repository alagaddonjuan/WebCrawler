document.addEventListener('DOMContentLoaded', () => {
    // --- UI Element References (Complete & Corrected) ---
    const ui = {
        selectors: {
            container: document.getElementById('containerSelector'),
            fieldsContainer: document.getElementById('fields-container'),
            crawlDepth: document.getElementById('crawlDepth'),
            scopeToggle: document.getElementById('scopeToggle')
        },
        buttons: {
            addField: document.getElementById('addFieldBtn'),
            startCrawl: document.getElementById('startCrawlBtn'),
            pauseCrawl: document.getElementById('pauseCrawlBtn'),
            resumeCrawl: document.getElementById('resumeCrawlBtn'),
            stopCrawl: document.getElementById('stopCrawlBtn'),
            exportJson: document.getElementById('exportJsonBtn'),
            exportCsv: document.getElementById('exportCsvBtn'),
            clearData: document.getElementById('clearData'),
            closeModal: document.getElementById('close-modal-btn'),
            helpIcon: document.getElementById('help-icon'),
            feedbackBtn: document.getElementById('feedbackBtn')
        },
        display: {
            statusText: document.getElementById('statusText'),
            data: document.getElementById('data'),
            activeControls: document.getElementById('active-controls'),
            tutorialModal: document.getElementById('tutorial-modal')
        },
        other: {
            darkModeToggle: document.getElementById('darkModeToggle')
        }
    };

    ui.buttons.feedbackBtn.addEventListener('click', async () => {
    const { totalCrawls = 0, tagCounts = {} } = await chrome.storage.local.get(["totalCrawls", "tagCounts"]);
    
    let body = "Hello, I have some feedback for the Web Crawler extension.\n\n";
    body += "--- Anonymous Usage Data ---\n";
    body += `Total crawls initiated: ${totalCrawls}\n`;
    body += `Selector tags used: ${JSON.stringify(tagCounts)}\n\n`;
    body += "--------------------------\n";

    const mailtoUrl = `mailto:info@q4globalltd.com?subject=Feedback for Web Crawler&body=${encodeURIComponent(body)}`;
    window.open(mailtoUrl, '_blank');
});

    // --- Dynamic Field Management ---
    let fieldCount = 0;
    function addField(name = '', selector = '') {
        fieldCount++;
        const fieldRow = document.createElement('div');
        fieldRow.classList.add('field-row');
        fieldRow.setAttribute('id', `field-row-${fieldCount}`);
        
        fieldRow.innerHTML = `
            <input type="text" placeholder="Field Name (e.g., Title)" value="${name}" class="field-name">
            <input type="text" placeholder="CSS Selector (e.g., h2)" value="${selector}" class="field-selector">
            <button class="remove-field-btn" data-row-id="${fieldCount}">-</button>
        `;
        
        ui.selectors.fieldsContainer.appendChild(fieldRow);

        fieldRow.querySelector('.remove-field-btn').addEventListener('click', (e) => {
            const rowId = e.target.getAttribute('data-row-id');
            document.getElementById(`field-row-${rowId}`).remove();
        });
    }

    // --- UI State Management ---
    function updateUiForState(state, data = [], queueLength = 0) {
        switch (state) {
            case 'running':
                ui.display.statusText.textContent = `Crawling... (${queueLength} pages in queue)`;
                ui.buttons.startCrawl.style.display = 'none';
                ui.display.activeControls.style.display = 'grid';
                ui.buttons.pauseCrawl.style.display = 'block';
                ui.buttons.resumeCrawl.style.display = 'none';
                if (data.length > 0) {
                    ui.display.data.textContent = JSON.stringify(data, null, 2);
                }
                break;
            case 'paused':
                ui.display.statusText.textContent = `Paused. (${queueLength} pages remaining)`;
                ui.buttons.startCrawl.style.display = 'none';
                ui.display.activeControls.style.display = 'grid';
                ui.buttons.pauseCrawl.style.display = 'none';
                ui.buttons.resumeCrawl.style.display = 'block';
                break;
            case 'stopped':
            default:
                ui.display.statusText.textContent = 'Ready to crawl.';
                if (data.length > 0) {
                   ui.display.statusText.textContent = `Crawl complete! Found ${data.length} items.`;
                   ui.display.data.textContent = JSON.stringify(data, null, 2);
                }
                ui.buttons.startCrawl.style.display = 'block';
                ui.display.activeControls.style.display = 'none';
                break;
        }
    }

    // --- Data Export Functions ---
    function exportToCsv() {
        const jsonData = ui.display.data.textContent;
        if (!jsonData || jsonData.trim().length <= 2) {
            alert('Nothing to export!');
            return;
        }
        try {
            const dataArray = JSON.parse(jsonData);
            if (!Array.isArray(dataArray) || dataArray.length === 0) {
                alert('No valid data to export as CSV.');
                return;
            }

            const headers = Object.keys(dataArray[0]);
            let csvContent = "data:text/csv;charset=utf-8,";
            csvContent += headers.join(",") + "\r\n";

            dataArray.forEach(obj => {
                const row = headers.map(header => {
                    const value = String(obj[header] || "").replace(/"/g, '""');
                    return `"${value}"`;
                }).join(",");
                csvContent += row + "\r\n";
            });

            const encodedUri = encodeURI(csvContent);
            const link = document.createElement("a");
            link.setAttribute("href", encodedUri);
            link.setAttribute("download", "crawled-data.csv");
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (error) {
            alert('Could not parse data for CSV export.');
            console.error("CSV Export Error:", error);
        }
    }

    function exportToJson() {
        const data = ui.display.data.textContent;
        if (data && data.trim().length > 2) {
            const blob = new Blob([data], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'crawled-data.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } else {
            alert('Nothing to export!');
        }
    }
    
    // --- EVENT LISTENERS ---
    
    // Tutorial Modal Listeners
    ui.buttons.helpIcon.addEventListener('click', () => ui.display.tutorialModal.classList.remove('hidden'));
    ui.buttons.closeModal.addEventListener('click', () => ui.display.tutorialModal.classList.add('hidden'));
    ui.display.tutorialModal.addEventListener('click', (e) => {
        if (e.target === ui.display.tutorialModal) {
            ui.display.tutorialModal.classList.add('hidden');
        }
    });

    // Main Control Listeners
    ui.buttons.addField.addEventListener('click', () => addField());
    ui.buttons.startCrawl.addEventListener('click', () => {
        const fields = [];
        const fieldRows = document.querySelectorAll('.field-row');
        fieldRows.forEach(row => {
            const name = row.querySelector('.field-name').value.trim();
            const selector = row.querySelector('.field-selector').value.trim();
            if (name && selector) {
                fields.push({ name, selector });
            }
        });
        const crawlSettings = {
            action: 'extract_advanced',
            container: ui.selectors.container.value.trim(),
            fields: fields,
            depth: parseInt(ui.selectors.crawlDepth.value, 10),
            scope: ui.selectors.scopeToggle.checked
        };
        if (!crawlSettings.container || crawlSettings.fields.length === 0) {
            alert("Please specify a container selector and at least one field to extract.");
            return;
        }
        chrome.runtime.sendMessage({ type: 'start-crawl', settings: crawlSettings });
        updateUiForState('running');
    });
    
    ui.buttons.pauseCrawl.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'pause-crawl' });
        updateUiForState('paused');
    });

    ui.buttons.resumeCrawl.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'resume-crawl' });
        updateUiForState('running');
    });

    ui.buttons.stopCrawl.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'stop-crawl' });
        updateUiForState('stopped');
    });

    // Listener for messages from background script
    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === 'crawl-status') {
            ui.display.statusText.textContent = message.payload;
        } else if (message.type === 'crawl-complete' || message.type === 'crawl-stopped') {
            updateUiForState('stopped', message.payload);
        }
    });
    
    // Data Management Listeners
    ui.buttons.clearData.addEventListener("click", () => {
        ui.display.data.textContent = '[]'; // Set to empty array for consistency
    });
    ui.buttons.exportJson.addEventListener('click', exportToJson);
    ui.buttons.exportCsv.addEventListener('click', exportToCsv);


    // --- Initialization Logic ---
    (async () => {
        // Upgraded Dark Mode Logic
        const { darkMode: savedDarkMode } = await chrome.storage.local.get("darkMode");
        
        let isDarkMode;
        if (savedDarkMode === true || savedDarkMode === false) {
            isDarkMode = savedDarkMode; // Use saved preference
        } else {
            isDarkMode = window.matchMedia('(prefers-color-scheme: dark)').matches; // Use system default
        }

        if (isDarkMode) {
            document.body.setAttribute("data-theme", "dark");
            ui.other.darkModeToggle.checked = true;
        }

        // Add listener for manual toggling
        ui.other.darkModeToggle.addEventListener("change", () => {
            const manualDarkMode = ui.other.darkModeToggle.checked;
            document.body.setAttribute("data-theme", manualDarkMode ? "dark" : "light");
            chrome.storage.local.set({ darkMode: manualDarkMode }); // Save manual choice
        });
        
        // Check for an ongoing crawl when the popup opens
        const response = await chrome.runtime.sendMessage({ type: 'get-status' });
        if (response) {
            updateUiForState(response.state, response.data, response.queueLength);
        }

        // Add default fields on startup
        addField('Title', 'h1');
        addField('Description', 'p');
    })();
});