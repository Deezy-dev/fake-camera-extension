// Activation Panel for Fake Camera Extension
// STRICT SUBSCRIPTION SYSTEM - Standalone activation panel
// Users without valid keys are completely blocked

console.log('[FCE-ActivationPanel] Loading activation panel system...');

// Activation panel state
let activationPanelShown = false;
let userID = null;
let accessInfo = null;

// Generate unique user ID based on device characteristics
function generateUserID() {
    try {
        const characteristics = [
            navigator.userAgent || '',
            navigator.language || '',
            navigator.platform || '',
            navigator.hardwareConcurrency || 1,
            navigator.maxTouchPoints || 0,
            screen.width || 0,
            screen.height || 0,
            screen.colorDepth || 0,
            screen.pixelDepth || 0,
            Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        ].join('|');
        
        let hash = 0;
        for (let i = 0; i < characteristics.length; i++) {
            const char = characteristics.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        
        return Math.abs(hash).toString(36).toUpperCase().substring(0, 8);
    } catch (error) {
        return Date.now().toString(36).toUpperCase();
    }
}

// Check user access with backend
async function checkUserAccess() {
    try {
        console.log('[FCE-ActivationPanel] Checking access for user:', userID);
        
        const response = await fetch(`${window.location.origin}/api/check_access?user_id=${userID}`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' }
        });
        
        if (response.ok) {
            const data = await response.json();
            console.log('[FCE-ActivationPanel] Access check result:', data);
            accessInfo = data;
            return data;
        } else {
            console.log('[FCE-ActivationPanel] Access check failed with status:', response.status);
            accessInfo = { has_access: false, reason: 'api_error' };
            return accessInfo;
        }
    } catch (error) {
        console.log('[FCE-ActivationPanel] Error checking user access:', error);
        accessInfo = { has_access: false, reason: 'network_error' };
        return accessInfo;
    }
}

// Show strict activation panel that CANNOT be closed without valid key
function showStrictActivationPanel(accessInfo) {
    if (activationPanelShown) return;
    activationPanelShown = true;
    
    console.log('[FCE-ActivationPanel] Showing STRICT activation panel - no close button');
    
    // Remove any existing panels
    removeActivationPanel();
    
    const activationPanel = document.createElement('div');
    activationPanel.id = 'fce-strict-activation-panel';
    activationPanel.innerHTML = `
        <div class="fce-activation-overlay"></div>
        <div class="fce-activation-content">
            <div class="fce-activation-header">
                <h3>🔐 Fake Camera Extension</h3>
                <p><strong>ACTIVATION REQUIRED</strong></p>
                <p class="fce-no-close-warning">⚠️ This panel cannot be closed without a valid activation key</p>
            </div>
            
            <div class="fce-user-info">
                <label>Your User ID:</label>
                <div class="fce-user-id">
                    <code>${userID}</code>
                    <button onclick="copyUserID()" title="Copy ID">📋</button>
                </div>
            </div>
            
            <div class="fce-status-info">
                <div class="fce-status-inactive">
                    Status: ${getStatusMessage(accessInfo.reason)}
                </div>
            </div>
            
            <div class="fce-activation-section">
                <div class="fce-request-section">
                    <button id="fce-request-key-btn" class="fce-btn-primary">
                        Request Activation Key
                    </button>
                    <div id="fce-request-status" class="fce-request-status"></div>
                </div>
                
                <div class="fce-input-section">
                    <label for="fce-activation-input">Enter Activation Key:</label>
                    <div class="fce-input-group">
                        <input type="text" id="fce-activation-input" placeholder="XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX" maxlength="32">
                        <button id="fce-activate-btn" class="fce-btn-success">Activate</button>
                    </div>
                    <div id="fce-activation-status" class="fce-activation-status"></div>
                </div>
                
                <div class="fce-instructions">
                    <h4>How to get an activation key:</h4>
                    <ol>
                        <li>Copy your User ID above</li>
                        <li>Click "Request Activation Key"</li>
                        <li>Contact the administrator with your ID</li>
                        <li>Enter the activation key you receive</li>
                    </ol>
                    <p><strong>Note:</strong> This panel cannot be closed without a valid activation key.</p>
                </div>
            </div>
            
            <div class="fce-activation-footer">
                <button id="fce-refresh-status-btn" class="fce-btn-secondary">Refresh Status</button>
            </div>
        </div>
    `;
    
    // Add styles for the strict panel
    const style = document.createElement('style');
    style.textContent = `
        #fce-strict-activation-panel {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            z-index: 2147483647 !important;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
        }
        
        .fce-activation-overlay {
            position: absolute !important;
            top: 0 !important;
            left: 0 !important;
            width: 100% !important;
            height: 100% !important;
            background: rgba(0, 0, 0, 0.95) !important;
            backdrop-filter: blur(15px) !important;
        }
        
        .fce-activation-content {
            position: relative !important;
            width: 500px !important;
            max-width: 90vw !important;
            max-height: 80vh !important;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
            border-radius: 16px !important;
            box-shadow: 0 20px 40px rgba(0,0,0,0.5) !important;
            color: white !important;
            overflow: hidden !important;
            padding: 30px !important;
            text-align: left !important;
            border: 3px solid #ff6b6b !important;
        }
        
        .fce-activation-header {
            text-align: center !important;
            margin-bottom: 30px !important;
        }
        
        .fce-activation-header h3 {
            margin: 0 0 10px 0 !important;
            font-size: 1.8em !important;
            font-weight: 600 !important;
        }
        
        .fce-activation-header p {
            margin: 0 0 10px 0 !important;
            font-size: 1.1em !important;
            color: #ff6b6b !important;
            font-weight: bold !important;
        }
        
        .fce-no-close-warning {
            font-size: 0.9em !important;
            color: #ffeb3b !important;
            font-weight: normal !important;
            background: rgba(255, 235, 59, 0.2) !important;
            padding: 8px !important;
            border-radius: 6px !important;
            border: 1px solid #ffeb3b !important;
        }
        
        .fce-user-info {
            margin-bottom: 20px !important;
        }
        
        .fce-user-info label {
            display: block !important;
            margin-bottom: 8px !important;
            font-weight: 600 !important;
        }
        
        .fce-user-id {
            display: flex !important;
            align-items: center !important;
            gap: 10px !important;
            background: rgba(0,0,0,0.3) !important;
            padding: 12px !important;
            border-radius: 8px !important;
        }
        
        .fce-user-id code {
            flex: 1 !important;
            background: none !important;
            color: #fff !important;
            font-family: monospace !important;
            font-size: 1.1em !important;
            font-weight: bold !important;
        }
        
        .fce-user-id button {
            background: rgba(255,255,255,0.2) !important;
            border: none !important;
            padding: 8px !important;
            border-radius: 4px !important;
            color: white !important;
            cursor: pointer !important;
            font-size: 1em !important;
        }
        
        .fce-status-inactive {
            padding: 12px !important;
            border-radius: 8px !important;
            font-weight: 600 !important;
            background: rgba(220, 53, 69, 0.3) !important;
            border: 1px solid #dc3545 !important;
            margin-bottom: 20px !important;
        }
        
        .fce-activation-section {
            margin-bottom: 20px !important;
        }
        
        .fce-request-section {
            margin-bottom: 20px !important;
        }
        
        .fce-input-section {
            margin-bottom: 20px !important;
        }
        
        .fce-input-section label {
            display: block !important;
            margin-bottom: 8px !important;
            font-weight: 600 !important;
        }
        
        .fce-input-group {
            display: flex !important;
            gap: 10px !important;
        }
        
        .fce-input-group input {
            flex: 1 !important;
            padding: 12px !important;
            border: none !important;
            border-radius: 8px !important;
            background: rgba(255,255,255,0.9) !important;
            color: #333 !important;
            font-family: monospace !important;
            font-size: 0.9em !important;
        }
        
        .fce-btn-primary, .fce-btn-success, .fce-btn-secondary {
            padding: 12px 20px !important;
            border: none !important;
            border-radius: 8px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            font-size: 0.9em !important;
            transition: all 0.2s !important;
        }
        
        .fce-btn-primary {
            background: #007bff !important;
            color: white !important;
            width: 100% !important;
        }
        
        .fce-btn-primary:hover {
            background: #0056b3 !important;
        }
        
        .fce-btn-success {
            background: #28a745 !important;
            color: white !important;
        }
        
        .fce-btn-success:hover {
            background: #1e7e34 !important;
        }
        
        .fce-btn-secondary {
            background: rgba(255,255,255,0.2) !important;
            color: white !important;
            width: 100% !important;
        }
        
        .fce-btn-secondary:hover {
            background: rgba(255,255,255,0.3) !important;
        }
        
        .fce-request-status, .fce-activation-status {
            margin-top: 10px !important;
            padding: 8px !important;
            border-radius: 6px !important;
            font-size: 0.9em !important;
            display: none !important;
        }
        
        .fce-request-status.show, .fce-activation-status.show {
            display: block !important;
        }
        
        .fce-request-status.success, .fce-activation-status.success {
            background: rgba(40, 167, 69, 0.3) !important;
            border: 1px solid #28a745 !important;
        }
        
        .fce-request-status.error, .fce-activation-status.error {
            background: rgba(220, 53, 69, 0.3) !important;
            border: 1px solid #dc3545 !important;
        }
        
        .fce-instructions {
            background: rgba(0,0,0,0.3) !important;
            padding: 15px !important;
            border-radius: 8px !important;
            margin: 20px 0 !important;
        }
        
        .fce-instructions h4 {
            margin-bottom: 10px !important;
            font-size: 1em !important;
        }
        
        .fce-instructions ol {
            margin-left: 20px !important;
            margin-bottom: 10px !important;
        }
        
        .fce-instructions li {
            margin-bottom: 5px !important;
            font-size: 0.9em !important;
        }
        
        .fce-instructions p {
            margin: 0 !important;
            font-size: 0.9em !important;
            color: #ffeb3b !important;
            font-weight: bold !important;
        }
        
        .fce-activation-footer {
            text-align: center !important;
        }
    `;
    
    document.head.appendChild(style);
    document.body.appendChild(activationPanel);
    
    // Setup event listeners for the activation panel
    setupActivationEventListeners();
    
    // CRITICAL: Make panel unremovable by overriding removal attempts
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.type === 'childList') {
                mutation.removedNodes.forEach((node) => {
                    if (node.id === 'fce-strict-activation-panel' && !window.fceActivationPanelAllowRemoval) {
                        // Re-add the panel if it was removed and user still doesn't have access
                        console.log('[FCE-ActivationPanel] Panel removed without permission - re-adding');
                        setTimeout(() => {
                            if (!document.getElementById('fce-strict-activation-panel')) {
                                showStrictActivationPanel(accessInfo);
                            }
                        }, 100);
                    }
                });
            }
        });
    });
    observer.observe(document.body, { childList: true });
    
    console.log('[FCE-ActivationPanel] STRICT activation panel shown - cannot be closed');
}

// Setup event listeners for activation panel
function setupActivationEventListeners() {
    const requestBtn = document.getElementById('fce-request-key-btn');
    if (requestBtn) {
        requestBtn.addEventListener('click', requestActivationKey);
    }
    
    const activateBtn = document.getElementById('fce-activate-btn');
    if (activateBtn) {
        activateBtn.addEventListener('click', () => {
            const input = document.getElementById('fce-activation-input');
            if (input && input.value.trim()) {
                activateKey(input.value.trim());
            }
        });
    }
    
    const refreshBtn = document.getElementById('fce-refresh-status-btn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            checkUserAccess().then(data => {
                if (data.has_access) {
                    handleSuccessfulActivation();
                }
            });
        });
    }
    
    const input = document.getElementById('fce-activation-input');
    if (input) {
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                activateBtn.click();
            }
        });
    }
}

// Global function for copying user ID
window.copyUserID = function() {
    if (navigator.clipboard && userID) {
        navigator.clipboard.writeText(userID).then(() => {
            console.log('[FCE-ActivationPanel] User ID copied to clipboard');
        });
    }
}

// Request activation key
async function requestActivationKey() {
    const statusDiv = document.getElementById('fce-request-status');
    const btn = document.getElementById('fce-request-key-btn');
    
    if (!statusDiv || !btn) return;
    
    btn.disabled = true;
    btn.textContent = 'Requesting...';
    statusDiv.className = 'fce-request-status show';
    statusDiv.textContent = 'Generating activation key...';
    
    try {
        const response = await fetch(`${window.location.origin}/api/request_key`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                user_id: userID,
                request_info: {
                    device_name: navigator.platform || 'Unknown',
                    browser_name: navigator.userAgent.includes('Chrome') ? 'Chrome' : 'Browser',
                    browser_version: navigator.userAgent,
                    os_name: navigator.platform,
                    language: navigator.language,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    screen_resolution: `${screen.width}x${screen.height}`,
                    color_depth: screen.colorDepth
                }
            })
        });
        
        const data = await response.json();
        
        if (data.success && data.activation_key) {
            statusDiv.className = 'fce-request-status show success';
            statusDiv.innerHTML = `
                <strong>Key Generated:</strong><br>
                <code style="background: rgba(255,255,255,0.2); padding: 4px; border-radius: 4px; font-family: monospace;">${data.activation_key}</code><br>
                <small>Copy this key and use it to activate your access.</small>
            `;
            
            const input = document.getElementById('fce-activation-input');
            if (input) {
                input.value = data.activation_key;
            }
        } else {
            statusDiv.className = 'fce-request-status show error';
            statusDiv.textContent = data.message || 'Failed to generate activation key';
        }
    } catch (error) {
        statusDiv.className = 'fce-request-status show error';
        statusDiv.textContent = 'Error requesting activation key: ' + error.message;
    }
    
    btn.disabled = false;
    btn.textContent = 'Request Activation Key';
}

// Activate key
async function activateKey(key) {
    const statusDiv = document.getElementById('fce-activation-status');
    const btn = document.getElementById('fce-activate-btn');
    
    if (!statusDiv || !btn) return;
    
    btn.disabled = true;
    btn.textContent = 'Activating...';
    statusDiv.className = 'fce-activation-status show';
    statusDiv.textContent = 'Activating key...';
    
    try {
        const response = await fetch(`${window.location.origin}/api/activate_key`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                user_id: userID,
                activation_key: key
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            statusDiv.className = 'fce-activation-status show success';
            statusDiv.textContent = 'Key activated successfully! Access granted...';
            
            // Key activated successfully - allow panel removal and notify main extension
            setTimeout(() => {
                handleSuccessfulActivation();
            }, 1500);
        } else {
            statusDiv.className = 'fce-activation-status show error';
            statusDiv.textContent = data.message || 'Invalid activation key';
        }
    } catch (error) {
        statusDiv.className = 'fce-activation-status show error';
        statusDiv.textContent = 'Error activating key: ' + error.message;
    }
    
    btn.disabled = false;
    btn.textContent = 'Activate';
}

// Handle successful activation
function handleSuccessfulActivation() {
    console.log('[FCE-ActivationPanel] Key activated successfully - removing panel and allowing extension');
    
    // Allow panel removal
    window.fceActivationPanelAllowRemoval = true;
    
    // Remove the panel
    removeActivationPanel();
    
    // Notify content script that activation was successful
    window.postMessage({
        type: 'FCE_ACTIVATION_SUCCESS',
        userID: userID,
        timestamp: Date.now()
    }, window.location.origin);
    
    // Reset activation panel state
    activationPanelShown = false;
    
    console.log('[FCE-ActivationPanel] Panel removed - extension functionality unlocked');
}

// Remove activation panel (only when allowed)
function removeActivationPanel() {
    const panel = document.getElementById('fce-strict-activation-panel');
    if (panel) {
        panel.remove();
        activationPanelShown = false;
    }
}

// Get status message based on reason
function getStatusMessage(reason) {
    const messages = {
        'no_active_key': 'No activation key found',
        'expired_key': 'Activation key expired',
        'api_error': 'Server connection error',
        'network_error': 'Network connection error',
        'verification_failed': 'Access verification failed'
    };
    return messages[reason] || 'Access denied';
}

// Initialize activation panel system
async function initializeActivationPanel() {
    console.log('[FCE-ActivationPanel] Initializing activation panel system...');
    
    // Generate user ID
    userID = generateUserID();
    console.log('[FCE-ActivationPanel] Generated user ID:', userID);
    
    // Check access immediately
    const accessData = await checkUserAccess();
    
    if (!accessData.has_access) {
        console.log('[FCE-ActivationPanel] No valid access - showing activation panel');
        showStrictActivationPanel(accessData);
        return false; // Block extension functionality
    } else {
        console.log('[FCE-ActivationPanel] User has valid access - allowing extension');
        return true; // Allow extension functionality
    }
}

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeActivationPanel);
} else {
    initializeActivationPanel();
}

console.log('[FCE-ActivationPanel] Activation panel system loaded');