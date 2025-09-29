// Content script for Fake Camera Extension - Version Pop-up avec Switch rapides
// Interface isolée pour éviter les conflits CSS
// LOADS ACTIVATION PANEL FIRST - Extension functionality blocked until activation

// Security: Generate random nonce for secure communication (may be updated by service worker)
let COMMUNICATION_NONCE = crypto.randomUUID();

// Track nonce synchronization state
let nonceSynchronized = false;

// Subscription system state - controlled by activation-panel.js
let subscriptionVerified = false;
let functionalityBlocked = true; // Start blocked until activation panel allows extension

// Load activation panel script first
const activationScript = document.createElement('script');
activationScript.src = chrome.runtime.getURL('activation-panel.js');
activationScript.onload = () => {
    console.log('[FCE] Activation panel script loaded');
};
document.head.appendChild(activationScript);

// Listen for activation panel messages
window.addEventListener('message', function(event) {
    if (event.source !== window || event.origin !== location.origin) return;
    
    if (event.data.type === 'FCE_ACTIVATION_SUCCESS') {
        console.log('[FCE] Activation successful - unlocking extension functionality');
        subscriptionVerified = true;
        functionalityBlocked = false;
        window.fceBlocked = false;
        
        // Allow normal extension functionality after successful activation
        setTimeout(() => {
            initiateExtensionIfNeeded();
        }, 1000);
    }
}, false);

// REMOVED: showStrictActivationPanel - now in activation-panel.js

// REMOVED: All activation panel functions moved to activation-panel.js

// FIXED: Enhanced message listener with proper error handling

// FIXED: Enhanced message listener with proper error handling
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    try {
        if (message.type === 'FCE_NONCE_UPDATE') {
            console.log('[FCE] Updating nonce from service worker for unified communication');
            COMMUNICATION_NONCE = message.nonce;
            nonceSynchronized = true;
            sendResponse({ success: true, timestamp: Date.now() });
        }
    } catch (error) {
        console.log('[FCE] Error handling runtime message:', error);
        sendResponse({ success: false, error: error.message });
    }
    
    // Return true to indicate we will send a response asynchronously
    return true;
});

// FIXED: Request MAIN world injection with robust error handling and retry logic
function injectScript() {
    const maxRetries = 3;
    const baseDelay = 1000; // 1 second base delay
    
    function attemptInjection(retryCount = 0) {
        try {
            console.log(`[FCE] Requesting MAIN world injection from service worker (attempt ${retryCount + 1}/${maxRetries})`);
            
            // Set up timeout for the request
            const timeoutId = setTimeout(() => {
                console.log('[FCE] Service worker request timed out, trying fallback');
                injectScriptFallback();
            }, 5000); // 5 second timeout
            
            chrome.runtime.sendMessage({
                type: 'REQUEST_MAIN_WORLD_INJECTION'
            }, (response) => {
                clearTimeout(timeoutId);
                
                // Check for runtime errors
                if (chrome.runtime.lastError) {
                    console.log('[FCE] Runtime error:', chrome.runtime.lastError.message);
                    
                    if (retryCount < maxRetries - 1) {
                        // Exponential backoff retry
                        const delay = baseDelay * Math.pow(2, retryCount);
                        console.log(`[FCE] Retrying injection in ${delay}ms`);
                        setTimeout(() => attemptInjection(retryCount + 1), delay);
                        return;
                    } else {
                        console.log('[FCE] Max retries reached, using fallback');
                        injectScriptFallback();
                        return;
                    }
                }
                
                if (response && response.success) {
                    console.log('[FCE] MAIN world injection successful');
                } else {
                    console.log('[FCE] MAIN world injection failed:', response?.error);
                    
                    if (retryCount < maxRetries - 1) {
                        const delay = baseDelay * Math.pow(2, retryCount);
                        setTimeout(() => attemptInjection(retryCount + 1), delay);
                    } else {
                        injectScriptFallback();
                    }
                }
            });
            
        } catch (error) {
            console.log('[FCE] Error requesting injection from service worker:', error);
            
            if (retryCount < maxRetries - 1) {
                const delay = baseDelay * Math.pow(2, retryCount);
                setTimeout(() => attemptInjection(retryCount + 1), delay);
            } else {
                injectScriptFallback();
            }
        }
    }
    
    attemptInjection();
}

// FIXED: CSP-compliant fallback injection (no inline scripts)
function injectScriptFallback() {
    try {
        console.log('[FCE] Service worker injection failed, using CSP-compliant fallback');
        // Only use event-based communication to avoid CSP violations
        setupEventBasedInjection();
    } catch (error) {
        console.log('[FCE] All CSP-compliant injection methods failed:', error);
    }
}

// REMOVED: This function violated CSP by injecting inline scripts
// All script injection now handled by service worker via chrome.scripting API

// REMOVED: This function violated CSP by injecting inline scripts
// Using only CSP-compliant event-based communication

// Event-based injection as final fallback
function setupEventBasedInjection() {
    try {
        // Use CustomEvent as a CSP-safe communication method
        const injectionEvent = new CustomEvent('fce-injection-ready', {
            detail: { nonce: COMMUNICATION_NONCE }
        });
        
        document.dispatchEvent(injectionEvent);
        console.log('[FCE] Event-based injection fallback activated');
    } catch (error) {
        console.log('[FCE] All injection methods exhausted:', error);
    }
}

// OPTIMIZED: Enhanced state management with cleanup tracking
let videoSlots = {
    slot1: { file: null, url: null, name: '', preview: null },
    slot2: { file: null, url: null, name: '', preview: null },
    slot3: { file: null, url: null, name: '', preview: null }
};
let currentActiveSlot = null;
let isActive = false;

// Performance optimization: Track resources for cleanup
const resourceCleanup = {
    intervals: new Set(),
    observers: new Set(),
    timeouts: new Set(),
    blobUrls: new Set()
};

// OPTIMIZED: Automatic cleanup to prevent memory leaks
function scheduleResourceCleanup() {
    // Clean up blob URLs older than 10 minutes
    resourceCleanup.blobUrls.forEach(url => {
        if (url.created && Date.now() - url.created > 600000) {
            URL.revokeObjectURL(url.url);
            resourceCleanup.blobUrls.delete(url);
        }
    });
    
    // Clean up old registry entries
    if (window.fceSlotRegistry) {
        Object.keys(window.fceSlotRegistry).forEach(key => {
            const entry = window.fceSlotRegistry[key];
            if (entry.timestamp && Date.now() - entry.timestamp > 1800000) { // 30 minutes
                delete window.fceSlotRegistry[key];
            }
        });
    }
}

// Run cleanup every 5 minutes
setInterval(scheduleResourceCleanup, 300000);

// Listen for messages from injected script with security validation and error handling
window.addEventListener('message', function(event) {
    try {
        if (event.source !== window) return;
        if (event.origin !== location.origin) return;
        
        // Handle one-time nonce synchronization bootstrap (no nonce validation)
        if (event.data?.type === 'FCE_NONCE_SYNC' && !nonceSynchronized) {
            console.log('[FCE] Bootstrap nonce sync from injected script:', event.data.injectionMethod);
            COMMUNICATION_NONCE = event.data.nonce;
            nonceSynchronized = true;
            return;
        }
        
        // Regular message validation (requires nonce)
        if (!event.data || !event.data.nonce || event.data.nonce !== COMMUNICATION_NONCE) return;
        
        if (event.data.type === 'FAKE_CAMERA_RESPONSE') {
            handleInjectedResponse(event.data);
        }
    } catch (error) {
        console.log('[FCE] Error handling message:', error);
    }
}, false);

// Scoped error isolation for VFS Global hostile environment
function setupHostileEnvironmentProtection() {
    // Only apply protection on VFS Global domains
    const isVFSGlobal = window.location.hostname.includes('vfsglobal.com');
    
    if (!isVFSGlobal) {
        // On other sites, only suppress specific extension-related errors
        window.addEventListener('error', function(event) {
            if (event.message && (
                event.message.includes('Eo.runtime.connect') ||
                event.message.includes('chrome.runtime') && event.message.includes('connect')
            )) {
                console.log('[FCE] Suppressed extension API error:', event.message);
                event.preventDefault();
                return false;
            }
        }, true);
        return;
    }
    
    // Full protection for VFS Global hostile environment
    console.log('[FCE] Activating full hostile environment protection for VFS Global');
    
    window.addEventListener('error', function(event) {
        if (event.message && (
            event.message.includes('chrome.runtime') ||
            event.message.includes('Eo.runtime') ||
            event.message.includes('runtime.connect') ||
            event.message.includes('addListener') ||
            event.message.includes('disconnected port') ||
            event.message.includes('Extension context invalidated')
        )) {
            console.log('[FCE] Suppressed VFS hostile website error:', event.message);
            event.preventDefault();
            return false;
        }
    }, true);
    
    window.addEventListener('unhandledrejection', function(event) {
        if (event.reason && event.reason.message && (
            event.reason.message.includes('chrome.runtime') ||
            event.reason.message.includes('Eo.runtime') ||
            event.reason.message.includes('runtime.connect') ||
            event.reason.message.includes('addListener') ||
            event.reason.message.includes('OverconstrainedError')
        )) {
            console.log('[FCE] Suppressed VFS promise rejection:', event.reason.message);
            event.preventDefault();
            return false;
        }
    }, true);
    
    document.addEventListener('securitypolicyviolation', function(event) {
        console.log('[FCE] VFS CSP violation:', event.violatedDirective);
    }, true);
}

// Initialize hostile environment protection immediately
setupHostileEnvironmentProtection();

function handleInjectedResponse(data) {
    const status = document.getElementById('fce-status');
    if (!status) return;
    
    switch (data.action) {
        case 'ENABLE_SUCCESS':
            updateStatus('success', 'Caméra fake active ✓');
            updateSwitchButtons(true);
            // Enable stop button
            const stopBtn = document.getElementById('fce-stop-fake');
            if (stopBtn) {
                stopBtn.disabled = false;
            }
            break;
        case 'SWITCH_SUCCESS':
            updateStatus('success', `Switched to ${videoSlots[currentActiveSlot].name}`);
            updateActiveSlotUI();
            // Enable stop button
            const stopBtn2 = document.getElementById('fce-stop-fake');
            if (stopBtn2) {
                stopBtn2.disabled = false;
            }
            break;
        case 'DISABLE_SUCCESS':
            updateStatus('info', 'Caméra réelle active');
            updateSwitchButtons(false);
            // Disable stop button
            const stopBtn3 = document.getElementById('fce-stop-fake');
            if (stopBtn3) {
                stopBtn3.disabled = true;
            }
            break;
        case 'INJECTED_READY':
            // Silently handle injection ready
            break;
    }
}

// NO LONGER NEEDED - All UI moved to persistent popup to avoid VFS conflicts
// This function is kept empty for compatibility but does nothing
function createMainPanel() {
    console.log('[FCE] Main panel creation skipped - using popup-only UI for VFS compatibility');
}

// Create comprehensive popup with video management AND switching controls
function createVideoPopup() {
    const popup = document.createElement('div');
    popup.id = 'fce-video-popup';
    popup.className = 'fce-reset';
    popup.innerHTML = `
        <div class="fce-popup-content">
            <div class="fce-popup-header">
                <h2 class="fce-popup-title">🎥 Fake Camera Extension</h2>
                <button class="fce-close-btn" id="fce-close-popup">×</button>
            </div>
            
            <!-- Status and Control Section -->
            <div class="fce-control-section">
                <div id="fce-status" class="fce-status fce-info">Prêt - Uploadez vos vidéos</div>
                
                <div class="fce-switch-section">
                    <div class="fce-section-title">🎬 Videos Switch</div>
                    <div class="fce-switch-grid">
                        <button class="fce-switch-btn" id="fce-switch-1" data-slot="slot1" disabled>
                            <div class="fce-slot-number">1</div>
                            <div class="fce-slot-name">Vide</div>
                        </button>
                        <button class="fce-switch-btn" id="fce-switch-2" data-slot="slot2" disabled>
                            <div class="fce-slot-number">2</div>
                            <div class="fce-slot-name">Vide</div>
                        </button>
                        <button class="fce-switch-btn" id="fce-switch-3" data-slot="slot3" disabled>
                            <div class="fce-slot-number">3</div>
                            <div class="fce-slot-name">Vide</div>
                        </button>
                    </div>
                    
                    <div class="fce-button-group">
                        <button id="fce-stop-fake" class="fce-btn fce-btn-stop" disabled>
                            ⏹️ Stop Fake Camera
                        </button>
                    </div>
                </div>
            </div>
            
            <!-- Video Upload Management Section -->
            <div class="fce-upload-section">
                <div class="fce-section-title">📁 Upload Management</div>
                
                <!-- Slot 1 -->
                <div class="fce-slot-config" data-slot="slot1">
                    <div class="fce-slot-header">
                        <span class="fce-slot-label">Slot 1</span>
                        <input type="file" id="fce-file-1" accept="video/*" style="display: none;">
                        <label for="fce-file-1" class="fce-btn fce-btn-upload">📤 Upload</label>
                        <button class="fce-btn fce-btn-clear" onclick="clearSlot('slot1')">🗑️</button>
                    </div>
                    <div class="fce-slot-info" id="fce-slot1-info">Aucune vidéo</div>
                    <div class="fce-slot-preview" id="fce-slot1-preview"></div>
                </div>
                
                <!-- Slot 2 -->
                <div class="fce-slot-config" data-slot="slot2">
                    <div class="fce-slot-header">
                        <span class="fce-slot-label">Slot 2</span>
                        <input type="file" id="fce-file-2" accept="video/*" style="display: none;">
                        <label for="fce-file-2" class="fce-btn fce-btn-upload">📤 Upload</label>
                        <button class="fce-btn fce-btn-clear" onclick="clearSlot('slot2')">🗑️</button>
                    </div>
                    <div class="fce-slot-info" id="fce-slot2-info">Aucune vidéo</div>
                    <div class="fce-slot-preview" id="fce-slot2-preview"></div>
                </div>
                
                <!-- Slot 3 -->
                <div class="fce-slot-config" data-slot="slot3">
                    <div class="fce-slot-header">
                        <span class="fce-slot-label">Slot 3</span>
                        <input type="file" id="fce-file-3" accept="video/*" style="display: none;">
                        <label for="fce-file-3" class="fce-btn fce-btn-upload">📤 Upload</label>
                        <button class="fce-btn fce-btn-clear" onclick="clearSlot('slot3')">🗑️</button>
                    </div>
                    <div class="fce-slot-info" id="fce-slot3-info">Aucune vidéo</div>
                    <div class="fce-slot-preview" id="fce-slot3-preview"></div>
                </div>
            </div>
            
            <!-- Help Section -->
            <div class="fce-help-section">
                <div class="fce-section-title">💡 Instructions</div>
                <ol class="fce-help-list">
                    <li>Uploadez vos vidéos dans les slots</li>
                    <li>Cliquez sur un slot pour activer cette vidéo</li>
                    <li>Changez de vidéo en cliquant sur d'autres slots</li>
                    <li>Utilisez "Stop" pour revenir à la vraie caméra</li>
                </ol>
            </div>
        </div>
    `;
    
    document.body.appendChild(popup);
    
    // Initialize controls
    initializePopupControls();
    
    // Make popup draggable
    makeDraggable(popup);
    
    return popup;
}

function initializePopupControls() {
    // File input handlers
    ['1', '2', '3'].forEach(num => {
        const fileInput = document.getElementById(`fce-file-${num}`);
        if (fileInput) {
            fileInput.addEventListener('change', (e) => handleFileUpload(e, `slot${num}`));
        }
    });
    
    // Switch button handlers
    ['1', '2', '3'].forEach(num => {
        const switchBtn = document.getElementById(`fce-switch-${num}`);
        if (switchBtn) {
            switchBtn.addEventListener('click', () => activateSlot(`slot${num}`));
        }
    });
    
    // Stop button handler
    const stopBtn = document.getElementById('fce-stop-fake');
    if (stopBtn) {
        stopBtn.addEventListener('click', stopFakeCamera);
    }
    
    // Close button handler
    const closeBtn = document.getElementById('fce-close-popup');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            const popup = document.getElementById('fce-video-popup');
            if (popup) {
                popup.remove();
            }
        });
    }
}

// Simplified file upload handling
function handleFileUpload(event, slotId) {
    const file = event.target.files[0];
    if (!file) return;
    
    // Create object URL for the video file
    const videoUrl = URL.createObjectURL(file);
    
    // Store video info
    videoSlots[slotId] = {
        file: file,
        url: videoUrl,
        name: file.name,
        preview: null
    };
    
    // Track blob URL for cleanup
    resourceCleanup.blobUrls.add({
        url: videoUrl,
        created: Date.now()
    });
    
    // Update UI
    updateSlotUI(slotId);
    updateSwitchButtons(false);
    
    console.log(`[FCE] Video uploaded to ${slotId}:`, file.name);
}

function updateSlotUI(slotId) {
    const slotNum = slotId.replace('slot', '');
    const info = document.getElementById(`fce-${slotId}-info`);
    const preview = document.getElementById(`fce-${slotId}-preview`);
    const switchBtn = document.getElementById(`fce-switch-${slotNum}`);
    
    if (!info || !preview || !switchBtn) return;
    
    const slot = videoSlots[slotId];
    if (slot.file && slot.url) {
        // Update info
        info.textContent = `${slot.name} (${(slot.file.size / (1024*1024)).toFixed(1)}MB)`;
        info.className = 'fce-slot-info fce-loaded';
        
        // Create preview
        preview.innerHTML = `
            <video class="fce-video-preview" muted>
                <source src="${slot.url}" type="${slot.file.type}">
            </video>
        `;
        
        // Update switch button
        switchBtn.disabled = false;
        switchBtn.querySelector('.fce-slot-name').textContent = slot.name.substring(0, 15) + (slot.name.length > 15 ? '...' : '');
    } else {
        // Clear slot
        info.textContent = 'Aucune vidéo';
        info.className = 'fce-slot-info';
        preview.innerHTML = '';
        
        switchBtn.disabled = true;
        switchBtn.querySelector('.fce-slot-name').textContent = 'Vide';
    }
}

function updateSwitchButtons(isActive) {
    ['1', '2', '3'].forEach(num => {
        const switchBtn = document.getElementById(`fce-switch-${num}`);
        if (switchBtn) {
            const slotId = `slot${num}`;
            const hasVideo = videoSlots[slotId].file !== null;
            
            switchBtn.disabled = !hasVideo;
            
            if (isActive && currentActiveSlot === slotId) {
                switchBtn.classList.add('fce-active');
            } else {
                switchBtn.classList.remove('fce-active');
            }
        }
    });
}

function updateActiveSlotUI() {
    updateSwitchButtons(true);
}

function clearSlot(slotId) {
    const slot = videoSlots[slotId];
    
    // Clean up blob URL
    if (slot.url) {
        URL.revokeObjectURL(slot.url);
    }
    
    // Clear slot data
    videoSlots[slotId] = {
        file: null,
        url: null,
        name: '',
        preview: null
    };
    
    // Update UI
    updateSlotUI(slotId);
    updateSwitchButtons(isActive);
    
    // If this was the active slot, stop fake camera
    if (currentActiveSlot === slotId && isActive) {
        stopFakeCamera();
    }
    
    console.log(`[FCE] Cleared ${slotId}`);
}

function activateSlot(slotId) {
    const slot = videoSlots[slotId];
    if (!slot.file || !slot.url) {
        updateStatus('error', 'Pas de vidéo dans ce slot');
        return;
    }
    
    currentActiveSlot = slotId;
    
    // Send command to injected script
    window.postMessage({
        type: 'FAKE_CAMERA_COMMAND',
        action: isActive ? 'SWITCH' : 'ENABLE',
        videoUrl: slot.url,
        slotId: slotId,
        constraints: { width: 640, height: 480 },
        nonce: COMMUNICATION_NONCE
    }, window.location.origin);
    
    isActive = true;
    updateStatus('info', `Activation de ${slot.name}...`);
}

function stopFakeCamera() {
    window.postMessage({
        type: 'FAKE_CAMERA_COMMAND',
        action: 'DISABLE',
        nonce: COMMUNICATION_NONCE
    }, window.location.origin);
    
    isActive = false;
    currentActiveSlot = null;
    updateStatus('info', 'Arrêt de la caméra fake...');
}

function updateStatus(type, message) {
    const status = document.getElementById('fce-status');
    if (!status) return;
    
    status.className = `fce-status fce-${type}`;
    status.textContent = message;
    
    // Auto-hide success messages after 3 seconds
    if (type === 'success') {
        setTimeout(() => {
            if (status.textContent === message) {
                status.className = 'fce-status fce-info';
                status.textContent = 'Prêt';
            }
        }, 3000);
    }
}

// Make popup draggable
function makeDraggable(element) {
    let isDragging = false;
    let startX, startY, initialX, initialY;
    
    const header = element.querySelector('.fce-popup-header');
    if (!header) return;
    
    header.style.cursor = 'move';
    
    header.addEventListener('mousedown', (e) => {
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        
        const rect = element.getBoundingClientRect();
        initialX = rect.left;
        initialY = rect.top;
        
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        
        e.preventDefault();
    });
    
    function onMouseMove(e) {
        if (!isDragging) return;
        
        const deltaX = e.clientX - startX;
        const deltaY = e.clientY - startY;
        
        const newX = initialX + deltaX;
        const newY = initialY + deltaY;
        
        element.style.left = `${newX}px`;
        element.style.top = `${newY}px`;
        element.style.transform = 'none';
    }
    
    function onMouseUp() {
        isDragging = false;
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    }
}

// Global variable to track activation
let activationTriggered = false;

// Function to check and initiate popup creation
function initiateExtensionIfNeeded() {
    // STRICT SUBSCRIPTION CHECK - Only allow popup if user has valid access
    if (functionalityBlocked || !subscriptionVerified) {
        console.log('[FCE] Extension functionality blocked - no valid subscription');
        return;
    }
    
    if (window.fceBlocked) {
        console.log('[FCE] Extension blocked by subscription system');
        return;
    }
    
    if (!activationTriggered) {
        activationTriggered = true;
        
        // Wait for page to load, then create popup
        setTimeout(() => {
            try {
                // Double-check access before creating popup
                if (functionalityBlocked || !subscriptionVerified) {
                    console.log('[FCE] Access check failed during popup creation');
                    return;
                }
                
                // Remove any existing popup first
                const existingPopup = document.getElementById('fce-video-popup');
                if (existingPopup) {
                    existingPopup.remove();
                }
                
                // Create and show the popup
                createVideoPopup();
                console.log('[FCE] Extension popup created and ready');
            } catch (error) {
                console.log('[FCE] Error creating popup:', error);
            }
        }, 1000);
    }
}

// Initialize injection and popup when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        injectScript();
        initiateExtensionIfNeeded();
    });
} else {
    // DOM already ready
    injectScript();
    initiateExtensionIfNeeded();
}

// Also initialize on window load as backup
window.addEventListener('load', () => {
    if (!document.getElementById('fce-video-popup')) {
        initiateExtensionIfNeeded();
    }
});

console.log('[FCE] Content script loaded - Version Pop-up avec Switch rapides');