// Service Worker for Fake Camera Extension
// Cross-browser compatible - Chrome, Firefox, Edge
// Handles CSP-bypassing injection using scripting API
// Now includes subscription management

// Import browser polyfill if available (for Firefox compatibility)
try {
    if (typeof importScripts !== 'undefined') {
        importScripts('browser-polyfill.js');
    }
} catch (e) {
    // Polyfill already loaded or not needed
}

// Use unified browser API (chrome/browser)
const browserAPI = (typeof browser !== 'undefined') ? browser : chrome;

// Subscription system configuration
const SUBSCRIPTION_CONFIG = {
    SERVER_URL: 'https://deezy.pythonanywhere.com', // Production server
    STORAGE_KEY_USER_ID: 'fce_user_id',
    STORAGE_KEY_ACCESS_STATUS: 'fce_access_status',
    STORAGE_KEY_ACTIVATION_KEY: 'fce_activation_key'
};

// Enhanced device and browser information collection (Service Worker compatible)
async function getDeviceInfo() {
    try {
        // Get browser info
        const browserInfo = await browserAPI.runtime.getBrowserInfo?.() || {
            name: browserAPI.runtime.getManifest().version_name || 'Unknown',
            version: 'Unknown'
        };
        
        // Get platform info  
        const platformInfo = await browserAPI.runtime.getPlatformInfo?.() || {
            os: 'Unknown',
            arch: 'Unknown'
        };
        
        // Enhanced user agent parsing - service worker safe
        const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
        const deviceName = getDeviceName(userAgent);
        const browserName = getBrowserName(userAgent);
        const osName = getOSName(userAgent);
        
        // Get language and timezone safely
        let language = 'Unknown';
        let timezone = 'Unknown';
        
        if (typeof navigator !== 'undefined' && navigator.language) {
            language = navigator.language;
        }
        
        try {
            if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
                timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            }
        } catch (e) {
            timezone = 'Unknown';
        }
        
        return {
            userAgent: userAgent,
            browserName: browserName,
            browserVersion: browserInfo.version || extractVersionFromUA(userAgent, browserName),
            deviceName: deviceName,
            osName: osName || platformInfo.os,
            osArch: platformInfo.arch,
            language: language,
            timezone: timezone,
            // Screen info will be collected from content script when available
            screen: {
                width: 0,
                height: 0,
                colorDepth: 0
            }
        };
    } catch (error) {
        console.log('[FCE-SW] Error collecting device info:', error);
        return {
            userAgent: 'Unknown',
            browserName: 'Unknown',
            browserVersion: 'Unknown',
            deviceName: 'Unknown Device',
            osName: 'Unknown OS',
            osArch: 'Unknown',
            language: 'Unknown',
            timezone: 'Unknown',
            screen: { width: 0, height: 0, colorDepth: 0 }
        };
    }
}

// Enhanced device info collection with screen data from content script
async function getEnhancedDeviceInfo(tabId) {
    const baseInfo = await getDeviceInfo();
    
    // Try to get screen info from active tab's content script
    try {
        const screenInfo = await browserAPI.tabs.sendMessage(tabId, {
            type: 'GET_SCREEN_INFO'
        });
        
        if (screenInfo && screenInfo.success) {
            baseInfo.screen = screenInfo.data;
        }
    } catch (error) {
        console.log('[FCE-SW] Could not get screen info from content script:', error.message);
    }
    
    return baseInfo;
}

function getDeviceName(userAgent) {
    // Mobile devices
    if (/iPhone/i.test(userAgent)) return 'iPhone';
    if (/iPad/i.test(userAgent)) return 'iPad';
    if (/Android/i.test(userAgent)) {
        const match = userAgent.match(/Android[^;]*;\s*([^)]+)/);
        return match ? match[1].trim() : 'Android Device';
    }
    if (/Mobile/i.test(userAgent)) return 'Mobile Device';
    
    // Desktop
    if (/Macintosh/i.test(userAgent)) return 'Mac';
    if (/Windows/i.test(userAgent)) return 'Windows PC';
    if (/Linux/i.test(userAgent)) return 'Linux PC';
    if (/CrOS/i.test(userAgent)) return 'Chromebook';
    
    return 'Desktop Computer';
}

function getBrowserName(userAgent) {
    if (/Firefox/i.test(userAgent)) return 'Firefox';
    if (/Chrome/i.test(userAgent) && !/Edge/i.test(userAgent)) return 'Chrome';
    if (/Edge/i.test(userAgent)) return 'Edge';
    if (/Safari/i.test(userAgent) && !/Chrome/i.test(userAgent)) return 'Safari';
    if (/Opera/i.test(userAgent)) return 'Opera';
    return 'Unknown Browser';
}

function getOSName(userAgent) {
    if (/Windows NT 10/i.test(userAgent)) return 'Windows 10/11';
    if (/Windows NT 6.3/i.test(userAgent)) return 'Windows 8.1';
    if (/Windows NT 6.2/i.test(userAgent)) return 'Windows 8';
    if (/Windows NT 6.1/i.test(userAgent)) return 'Windows 7';
    if (/Windows/i.test(userAgent)) return 'Windows';
    if (/Mac OS X (\d+[._]\d+)/i.test(userAgent)) {
        const match = userAgent.match(/Mac OS X (\d+[._]\d+)/i);
        return `macOS ${match[1].replace('_', '.')}`;
    }
    if (/iPhone OS (\d+[._]\d+)/i.test(userAgent)) {
        const match = userAgent.match(/iPhone OS (\d+[._]\d+)/i);
        return `iOS ${match[1].replace('_', '.')}`;
    }
    if (/Android (\d+\.\d+)/i.test(userAgent)) {
        const match = userAgent.match(/Android (\d+\.\d+)/i);
        return `Android ${match[1]}`;
    }
    if (/Linux/i.test(userAgent)) return 'Linux';
    if (/CrOS/i.test(userAgent)) return 'Chrome OS';
    return 'Unknown OS';
}

function extractVersionFromUA(userAgent, browserName) {
    const patterns = {
        'Chrome': /Chrome\/(\d+\.\d+)/,
        'Firefox': /Firefox\/(\d+\.\d+)/,
        'Edge': /Edge\/(\d+\.\d+)/,
        'Safari': /Version\/(\d+\.\d+)/,
        'Opera': /Opera\/(\d+\.\d+)/
    };
    
    const pattern = patterns[browserName];
    if (pattern) {
        const match = userAgent.match(pattern);
        return match ? match[1] : 'Unknown';
    }
    return 'Unknown';
}

console.log('[FCE-SW] Service worker starting...');

// Track injected tabs to avoid duplicate injections
const injectedTabs = new Set();

// Subscription Management Functions
async function generateUserID() {
    // Generate a unique user ID using crypto API
    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function getUserID() {
    // Get or create user ID
    try {
        const result = await browserAPI.storage.local.get([SUBSCRIPTION_CONFIG.STORAGE_KEY_USER_ID]);
        let userID = result[SUBSCRIPTION_CONFIG.STORAGE_KEY_USER_ID];
        
        if (!userID) {
            userID = await generateUserID();
            await browserAPI.storage.local.set({ [SUBSCRIPTION_CONFIG.STORAGE_KEY_USER_ID]: userID });
            console.log('[FCE-SW] Generated new user ID:', userID);
            
            // User will be registered with enhanced info when they visit target sites
        }
        
        return userID;
    } catch (error) {
        console.log('[FCE-SW] Error getting user ID:', error);
        return null;
    }
}

async function registerUser(userID, tabId = null) {
    try {
        // Collect enhanced device information with screen data if possible
        const deviceInfo = tabId ? await getEnhancedDeviceInfo(tabId) : await getDeviceInfo();
        console.log('[FCE-SW] Collected device info:', deviceInfo);
        
        const registrationData = {
            user_id: userID,
            user_agent: deviceInfo.userAgent,
            browser_name: deviceInfo.browserName,
            browser_version: deviceInfo.browserVersion,
            device_name: deviceInfo.deviceName,
            os_name: deviceInfo.osName,
            os_arch: deviceInfo.osArch,
            language: deviceInfo.language,
            timezone: deviceInfo.timezone,
            screen_resolution: `${deviceInfo.screen.width}x${deviceInfo.screen.height}`,
            color_depth: deviceInfo.screen.colorDepth
        };
        
        console.log('[FCE-SW] Registering user with enhanced data:', registrationData);
        
        const response = await fetch(`${SUBSCRIPTION_CONFIG.SERVER_URL}/api/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(registrationData)
        });
        
        if (!response.ok) {
            throw new Error(`Server responded with ${response.status}: ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('[FCE-SW] User registration result:', data);
        return data.success;
    } catch (error) {
        console.log('[FCE-SW] Error registering user:', error);
        return false;
    }
}

async function checkUserAccess(userID) {
    try {
        const response = await fetch(`${SUBSCRIPTION_CONFIG.SERVER_URL}/api/check_access?user_id=${userID}`);
        const data = await response.json();
        
        // Store access status in local storage
        await browserAPI.storage.local.set({ 
            [SUBSCRIPTION_CONFIG.STORAGE_KEY_ACCESS_STATUS]: data 
        });
        
        console.log('[FCE-SW] Access check result:', data);
        return data;
    } catch (error) {
        console.log('[FCE-SW] Error checking access:', error);
        return { has_access: false, reason: 'network_error' };
    }
}

async function requestActivationKey(userID) {
    try {
        // Get current device info for the request
        const deviceInfo = await getDeviceInfo();
        
        const requestData = {
            user_id: userID,
            request_info: {
                browser_name: deviceInfo.browserName,
                device_name: deviceInfo.deviceName,
                os_name: deviceInfo.osName,
                timestamp: new Date().toISOString(),
                user_agent: deviceInfo.userAgent
            }
        };
        
        console.log('[FCE-SW] Requesting activation key with device info:', requestData);
        
        const response = await fetch(`${SUBSCRIPTION_CONFIG.SERVER_URL}/api/request_key`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestData)
        });
        
        if (!response.ok) {
            throw new Error(`Server responded with ${response.status}: ${response.statusText}`);
        }
        
        const data = await response.json();
        console.log('[FCE-SW] Key request result:', data);
        return data;
    } catch (error) {
        console.log('[FCE-SW] Error requesting key:', error);
        return { success: false, message: 'Network error: ' + error.message };
    }
}

async function activateKey(userID, activationKey) {
    try {
        const response = await fetch(`${SUBSCRIPTION_CONFIG.SERVER_URL}/api/activate_key`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                user_id: userID, 
                activation_key: activationKey 
            })
        });
        
        const data = await response.json();
        
        if (data.success) {
            // Store activation key locally
            await browserAPI.storage.local.set({ 
                [SUBSCRIPTION_CONFIG.STORAGE_KEY_ACTIVATION_KEY]: activationKey 
            });
            
            // Refresh access status
            await checkUserAccess(userID);
        }
        
        console.log('[FCE-SW] Key activation result:', data);
        return data;
    } catch (error) {
        console.log('[FCE-SW] Error activating key:', error);
        return { success: false, message: 'Network error' };
    }
}

// Listen for navigation to target websites
browserAPI.webNavigation.onCommitted.addListener(async (details) => {
    // Only inject on main frame navigation to target sites
    if (details.frameId !== 0) return;
    
    const url = details.url;
    const tabId = details.tabId;
    
    // Check if this is a target website
    const isTarget = url.includes('webcamtests.com') || 
                    url.includes('vfsglobal.com');
    
    if (!isTarget) return;
    
    console.log('[FCE-SW] Target website detected:', url);
    
    try {
        // Wait a moment for the page to stabilize
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // ========== SUBSCRIPTION SYSTEM INTEGRATION ==========
        // Get or create user ID
        const userID = await getUserID();
        if (!userID) {
            console.log('[FCE-SW] Failed to get user ID, blocking extension');
            return;
        }
        
        // Register user with enhanced device info including screen data from this tab
        await registerUser(userID, tabId);
        
        // Check user access
        const accessInfo = await checkUserAccess(userID);
        console.log('[FCE-SW] User access status:', accessInfo);
        
        // First, set a global nonce for communication
        const nonce = `fce_sw_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        // Set global variables for the injected script
        await browserAPI.scripting.executeScript({
            target: { tabId: tabId },
            func: (nonce, userID, accessInfo) => { 
                window.__FCE_NONCE = nonce;
                window.__FCE_USER_ID = userID;
                window.__FCE_ACCESS_INFO = accessInfo;
            },
            args: [nonce, userID, accessInfo],
            world: 'MAIN'
        });
        
        // FIXED: Send the nonce and access info to content script with retry logic
        let messageSent = false;
        for (let retry = 0; retry < 3 && !messageSent; retry++) {
            try {
                await browserAPI.tabs.sendMessage(tabId, {
                    type: 'FCE_NONCE_UPDATE',
                    nonce: nonce,
                    userID: userID,
                    accessInfo: accessInfo,
                    attempt: retry + 1
                });
                messageSent = true;
            } catch (error) {
                console.log(`[FCE-SW] Message send attempt ${retry + 1} failed:`, error.message);
                if (retry < 2) {
                    await new Promise(resolve => setTimeout(resolve, 500 * (retry + 1)));
                }
            }
        }
        
        // Always inject the script - access control will be handled inside the extension
        await browserAPI.scripting.executeScript({
            target: { tabId: tabId },
            files: ['injected.js'],
            world: 'MAIN'
        });
        
        injectedTabs.add(tabId);
        console.log('[FCE-SW] Successfully injected with subscription system for tab:', tabId);
        console.log('[FCE-SW] User ID:', userID, 'Has Access:', accessInfo.has_access);
        
    } catch (error) {
        console.log('[FCE-SW] Injection failed for tab:', tabId, error);
    }
});

// FIXED: Enhanced message listener with robust error handling and retry logic
browserAPI.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'REQUEST_MAIN_WORLD_INJECTION') {
        const tabId = sender.tab?.id;
        
        if (!tabId) {
            console.log('[FCE-SW] No tab ID provided');
            sendResponse({ success: false, error: 'No tab ID' });
            return false;
        }
        
        // Handle injection asynchronously with proper error handling
        (async () => {
            try {
                console.log('[FCE-SW] Processing manual injection request for tab:', tabId);
                
                // First, set a global nonce for communication
                const nonce = `fce_manual_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                
                // Execute script injection with timeout protection
                await Promise.race([
                    browserAPI.scripting.executeScript({
                        target: { tabId: tabId },
                        func: (nonce) => { window.__FCE_NONCE = nonce; },
                        args: [nonce],
                        world: 'MAIN'
                    }),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('Nonce injection timeout')), 5000))
                ]);
                
                // Send the nonce to content script with retry logic
                let nonceSent = false;
                for (let retry = 0; retry < 3 && !nonceSent; retry++) {
                    try {
                        await browserAPI.tabs.sendMessage(tabId, {
                            type: 'FCE_NONCE_UPDATE',
                            nonce: nonce,
                            attempt: retry + 1
                        });
                        nonceSent = true;
                    } catch (error) {
                        console.log(`[FCE-SW] Nonce send attempt ${retry + 1} failed:`, error.message);
                        if (retry < 2) {
                            await new Promise(resolve => setTimeout(resolve, 1000 * (retry + 1)));
                        }
                    }
                }
                
                // Inject the main script with timeout protection
                await Promise.race([
                    browserAPI.scripting.executeScript({
                        target: { tabId: tabId },
                        files: ['injected.js'],
                        world: 'MAIN'
                    }),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('Script injection timeout')), 10000))
                ]);
                
                injectedTabs.add(tabId);
                sendResponse({ 
                    success: true, 
                    nonceSent: nonceSent,
                    timestamp: Date.now()
                });
                console.log('[FCE-SW] Manual injection with unified nonce successful for tab:', tabId);
                
            } catch (error) {
                console.log('[FCE-SW] Manual injection failed for tab:', tabId, error.message);
                sendResponse({ 
                    success: false, 
                    error: error.message,
                    timestamp: Date.now()
                });
            }
        })();
        
        // Return true to indicate we will send a response asynchronously
        return true;
    }
    
    // ========== SUBSCRIPTION SYSTEM MESSAGE HANDLERS ==========
    if (message.type === 'REQUEST_ACTIVATION_KEY') {
        (async () => {
            try {
                const userID = await getUserID();
                if (!userID) {
                    sendResponse({ success: false, message: 'Failed to get user ID' });
                    return;
                }
                
                const result = await requestActivationKey(userID);
                sendResponse(result);
            } catch (error) {
                sendResponse({ success: false, message: error.message });
            }
        })();
        return true;
    }
    
    if (message.type === 'ACTIVATE_KEY') {
        (async () => {
            try {
                const userID = await getUserID();
                if (!userID) {
                    sendResponse({ success: false, message: 'Failed to get user ID' });
                    return;
                }
                
                const { activationKey } = message;
                if (!activationKey) {
                    sendResponse({ success: false, message: 'Activation key required' });
                    return;
                }
                
                const result = await activateKey(userID, activationKey);
                sendResponse(result);
            } catch (error) {
                sendResponse({ success: false, message: error.message });
            }
        })();
        return true;
    }
    
    if (message.type === 'CHECK_ACCESS') {
        (async () => {
            try {
                const userID = await getUserID();
                if (!userID) {
                    sendResponse({ has_access: false, reason: 'no_user_id' });
                    return;
                }
                
                const accessInfo = await checkUserAccess(userID);
                sendResponse(accessInfo);
            } catch (error) {
                sendResponse({ has_access: false, reason: 'error', error: error.message });
            }
        })();
        return true;
    }
    
    if (message.type === 'GET_USER_ID') {
        (async () => {
            try {
                const userID = await getUserID();
                sendResponse({ success: true, userID: userID });
            } catch (error) {
                sendResponse({ success: false, error: error.message });
            }
        })();
        return true;
    }
    
    if (message.type === 'VERIFY_ACCESS_IMMEDIATE') {
        (async () => {
            try {
                console.log('[FCE-SW] Immediate access verification requested');
                
                // Get or create user ID
                const userID = await getUserID();
                if (!userID) {
                    console.log('[FCE-SW] Failed to get user ID for immediate verification');
                    sendResponse({ 
                        success: false, 
                        userID: null,
                        accessInfo: { has_access: false, reason: 'no_user_id' }
                    });
                    return;
                }
                
                // Check user access
                const accessInfo = await checkUserAccess(userID);
                console.log('[FCE-SW] Immediate access check result:', accessInfo);
                
                sendResponse({ 
                    success: true, 
                    userID: userID,
                    accessInfo: accessInfo
                });
            } catch (error) {
                console.log('[FCE-SW] Error in immediate access verification:', error);
                sendResponse({ 
                    success: false, 
                    userID: null,
                    accessInfo: { has_access: false, reason: 'verification_error' }
                });
            }
        })();
        return true;
    }
    
    // Return false for unhandled message types
    return false;
});

// Clean up when tabs are closed
browserAPI.tabs.onRemoved.addListener((tabId) => {
    injectedTabs.delete(tabId);
});

// Handle extension startup/install
browserAPI.runtime.onStartup.addListener(() => {
    console.log('[FCE-SW] Extension startup');
    injectedTabs.clear();
});

browserAPI.runtime.onInstalled.addListener(() => {
    console.log('[FCE-SW] Extension installed/updated');
    injectedTabs.clear();
});

// Keep service worker alive for reliability
let keepAliveInterval;

function keepServiceWorkerAlive() {
    keepAliveInterval = setInterval(() => {
        // Simple operation to keep SW alive
        console.log('[FCE-SW] Keepalive ping');
    }, 20000); // Every 20 seconds
}

function stopKeepAlive() {
    if (keepAliveInterval) {
        clearInterval(keepAliveInterval);
        keepAliveInterval = null;
    }
}

// Start keepalive
keepServiceWorkerAlive();

// Handle SW termination
self.addEventListener('beforeunload', () => {
    stopKeepAlive();
});

console.log('[FCE-SW] Service worker initialized successfully');