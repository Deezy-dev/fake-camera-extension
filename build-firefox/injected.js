// Injected script for Fake Camera Extension - Stealth Mode
// Advanced anti-detection system

(function() {
    'use strict';
    
    // Store original APIs before any modifications
    const originalGetUserMedia = navigator.mediaDevices.getUserMedia;
    const originalEnumerateDevices = navigator.mediaDevices.enumerateDevices;
    const originalCanvasCaptureStream = HTMLCanvasElement.prototype.captureStream;
    
    // ========== SUBSCRIPTION SYSTEM ACCESS CONTROL ==========
    // Get access info from service worker injection
    let userID = window.__FCE_USER_ID || null;
    let accessInfo = window.__FCE_ACCESS_INFO || null;
    
    console.log('[FCE-Injected] Subscription Check - User ID:', userID);
    console.log('[FCE-Injected] Subscription Check - Access Info:', accessInfo);
    
    // Access control: Block extension if user doesn't have valid access
    let hasValidAccess = false;
    if (accessInfo && accessInfo.has_access) {
        // Check if key is not expired
        if (accessInfo.expires_at) {
            const expiresAt = new Date(accessInfo.expires_at);
            const now = new Date();
            hasValidAccess = now < expiresAt;
            
            if (!hasValidAccess) {
                console.log('[FCE-Injected] Access denied: Key expired');
            }
        } else {
            hasValidAccess = true;
        }
    } else {
        console.log('[FCE-Injected] Access denied: No valid key');
    }
    
    console.log('[FCE-Injected] Final access status:', hasValidAccess);
    
    // Post access status to content script (but don't block camera access)
    window.postMessage({
        type: 'FCE_ACCESS_STATUS',
        hasValidAccess: hasValidAccess,
        reason: accessInfo ? accessInfo.reason : (hasValidAccess ? 'valid_access' : 'no_access'),
        userID: userID,
        accessInfo: accessInfo,
        timestamp: Date.now()
    }, window.location.origin);
    
    if (!hasValidAccess) {
        console.log('[FCE-Injected] No valid access but fake camera system will still be available');
    }
    
    console.log('[FCE-Injected] Access granted - initializing fake camera system');
    
    // Security: Get nonce from multiple sources (chrome.scripting compatible)
    let COMMUNICATION_NONCE = null;
    
    // Method 1: Check for pre-set global nonce (chrome.scripting injection)
    if (window.__FCE_NONCE) {
        COMMUNICATION_NONCE = window.__FCE_NONCE;
        console.log('[FCE-Injected] Using global nonce from service worker injection');
    } else {
        // Method 2: Try to get from DOM script element (fallback injection)
        const scriptElement = document.querySelector('script[data-nonce]');
        if (scriptElement) {
            COMMUNICATION_NONCE = scriptElement.getAttribute('data-nonce');
            console.log('[FCE-Injected] Using DOM script nonce from content script injection');
        } else {
            // Method 3: Generate a fallback nonce for hostile environments
            COMMUNICATION_NONCE = 'fce_hostile_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            console.log('[FCE-Injected] Generated fallback nonce for hostile environment');
        }
    }
    
    // Always continue - don't exit even without proper nonce in hostile environments
    
    // CRITICAL: Post FCE_NONCE_SYNC message on load to establish communication bridge
    try {
        const injectionMethod = window.__FCE_NONCE ? 'service_worker' : 'fallback';
        console.log('[FCE-Injected] Posting nonce sync message:', injectionMethod);
        
        window.postMessage({
            type: 'FCE_NONCE_SYNC',
            nonce: COMMUNICATION_NONCE,
            injectionMethod: injectionMethod,
            timestamp: Date.now()
        }, window.location.origin);
        
    } catch (error) {
        console.log('[FCE-Injected] Failed to post nonce sync:', error);
    }
    
    // APIs already stored above before access control check
    
    // Perfect toString() masking using WeakMap and global patching
    const originalFunctions = new WeakMap();
    
    // Store original toString method
    const nativeToString = Function.prototype.toString;
    
    // Patch Function.prototype.toString to use mapped originals for wrappers
    Function.prototype.toString = function() {
        const mapped = originalFunctions.get(this);
        return mapped || nativeToString.call(this);
    };
    
    // Enhanced state management for better performance
    let isFakeCameraEnabled = false;
    let persistentStream = null;
    let currentVideoUrl = null;
    let videoConstraints = { width: 1280, height: 720 }; // HD quality by default
    let realDevicesCache = null;
    let fakeDevice = null;
    let realDeviceId = null;
    
    // Performance optimization: Reuse video/canvas/context for instant switching
    let reusableVideo = null;
    let reusableCanvas = null;
    let reusableContext = null;
    let animationFrameId = null;
    let preloadedVideos = new Map(); // Cache for preloaded videos
    const MAX_CACHED_VIDEOS = 10; // Limit cache size
    const PRELOAD_TIMEOUT = 10000; // 10 seconds timeout for preloading
    
    // Create authentic MediaDeviceInfo from real device
    async function createAuthenticDevice() {
        if (fakeDevice) return fakeDevice;
        
        try {
            const realDevices = await originalEnumerateDevices.call(navigator.mediaDevices);
            const realVideoDevice = realDevices.find(d => d.kind === 'videoinput');
            
            if (realVideoDevice) {
                // Clone real MediaDeviceInfo object perfectly
                fakeDevice = Object.create(Object.getPrototypeOf(realVideoDevice));
                // Use real device properties for perfect stealth
                realDeviceId = realVideoDevice.deviceId;
                Object.defineProperties(fakeDevice, {
                    deviceId: { value: realVideoDevice.deviceId, enumerable: true, configurable: false },
                    groupId: { value: realVideoDevice.groupId, enumerable: true, configurable: false },
                    kind: { value: 'videoinput', enumerable: true, configurable: false },
                    label: { value: realVideoDevice.label, enumerable: true, configurable: false }
                });
                
                // Copy any additional methods from the real device
                for (const prop in realVideoDevice) {
                    if (typeof realVideoDevice[prop] === 'function' && !fakeDevice[prop]) {
                        fakeDevice[prop] = realVideoDevice[prop].bind(realVideoDevice);
                    }
                }
            }
        } catch (e) {
            // Silently handle errors
        }
        
        return fakeDevice;
    }
    
    // Enhanced video preloading system for instant switching
    async function preloadVideo(videoUrl) {
        if (preloadedVideos.has(videoUrl)) {
            console.log('[FCE] Video already preloaded:', videoUrl);
            return preloadedVideos.get(videoUrl);
        }
        
        return new Promise((resolve, reject) => {
            const video = document.createElement('video');
            video.crossOrigin = 'anonymous';
            video.loop = true;
            video.muted = true;
            video.playsInline = true;
            video.preload = 'auto'; // Aggressive preloading
            
            const timeout = setTimeout(() => {
                console.log('[FCE] Video preload timeout:', videoUrl);
                video.remove();
                reject(new Error('Video preload timeout'));
            }, PRELOAD_TIMEOUT);
            
            video.onloadedmetadata = () => {
                clearTimeout(timeout);
                console.log('[FCE] Video preloaded successfully:', videoUrl);
                
                // Clean up cache if it's getting too large
                if (preloadedVideos.size >= MAX_CACHED_VIDEOS) {
                    const firstKey = preloadedVideos.keys().next().value;
                    const oldVideo = preloadedVideos.get(firstKey);
                    if (oldVideo && oldVideo.remove) {
                        oldVideo.remove();
                    }
                    preloadedVideos.delete(firstKey);
                    console.log('[FCE] Cleaned up old cached video:', firstKey);
                }
                
                preloadedVideos.set(videoUrl, video);
                resolve(video);
            };
            
            video.onerror = () => {
                clearTimeout(timeout);
                video.remove();
                reject(new Error('Video preload failed'));
            };
            
            video.src = videoUrl;
        });
    }
    
    // Clean up cached videos periodically
    function cleanupVideoCache() {
        const now = Date.now();
        for (const [url, video] of preloadedVideos.entries()) {
            // Clean up videos that haven't been accessed recently
            if (video._lastAccessed && now - video._lastAccessed > 600000) { // 10 minutes
                console.log('[FCE] Cleaning up stale cached video:', url);
                if (video.remove) video.remove();
                preloadedVideos.delete(url);
            }
        }
    }
    
    // Run cache cleanup every 5 minutes
    setInterval(cleanupVideoCache, 300000);
    
    // Advanced canvas masking to prevent detection (safe approach)
    function maskCanvasStream(stream) {
        try {
            // Hide canvas origin by overriding constructor and properties (safe)
            const streamDesc = Object.getOwnPropertyDescriptor(stream, 'constructor');
            if (!streamDesc || streamDesc.configurable) {
                Object.defineProperty(stream, 'constructor', { value: MediaStream });
            }
            
            // Add realistic metadata
            const tracks = stream.getVideoTracks();
            if (tracks.length > 0) {
                const track = tracks[0];
                const trackDesc = Object.getOwnPropertyDescriptor(track, 'constructor');
                if (!trackDesc || trackDesc.configurable) {
                    Object.defineProperty(track, 'constructor', { value: MediaStreamTrack });
                }
            }
        } catch (e) {
            // Silently continue if properties are non-configurable
        }
        
        return stream;
    }
    
    // Add realistic noise and imperfections to simulate real camera (optimized)
    // Highly optimized noise function - only processes sample pixels for better performance
    function addRealisticNoise(ctx, canvas) {
        try {
            // Performance optimization: Only process every 4th pixel for noise (75% performance gain)
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const data = imageData.data;
            const pixelCount = data.length / 4;
            
            // Ultra-light noise - only add to 1 in every 16 pixels for maximum performance
            for (let i = 0; i < pixelCount; i += 16) {
                const pixelIndex = i * 4;
                if (pixelIndex < data.length - 3) {
                    const noise = (Math.random() - 0.5) * 1; // Reduced noise intensity
                    data[pixelIndex] = Math.max(0, Math.min(255, data[pixelIndex] + noise));         // R
                    data[pixelIndex + 1] = Math.max(0, Math.min(255, data[pixelIndex + 1] + noise)); // G
                    data[pixelIndex + 2] = Math.max(0, Math.min(255, data[pixelIndex + 2] + noise)); // B
                }
            }
            
            ctx.putImageData(imageData, 0, 0);
        } catch (error) {
            // Silently handle canvas errors to prevent CSP violations - don't log to avoid spam
        }
    }
    
    // Ultra-optimized MediaStream creation with resource reuse for instant switching
    async function createStealthStream(videoUrl, constraints = {}) {
        return new Promise((resolve, reject) => {
            // Check if we have a preloaded video for this URL
            if (preloadedVideos.has(videoUrl)) {
                console.log('[FCE] Using preloaded video for instant switching');
                const preloadedVideo = preloadedVideos.get(videoUrl);
                preloadedVideo._lastAccessed = Date.now(); // Update access time
                setupStreamFromVideo(preloadedVideo, constraints, resolve, reject);
                return;
            }
            
            // Reuse existing video element if possible, otherwise create new
            const video = reusableVideo || document.createElement('video');
            video.src = videoUrl;
            video.loop = true;
            video.muted = true;
            video.playsInline = true;
            video.style.display = 'none';
            
            // Store as reusable for next time
            reusableVideo = video;
            
            // Add timeout for video loading
            const loadTimeout = setTimeout(() => {
                reject(new Error('Video loading timeout - file may be corrupted or unsupported'));
            }, 10000); // 10 second timeout
            
            video.addEventListener('error', () => {
                clearTimeout(loadTimeout);
                reject(new Error('Video loading failed - unsupported format or corrupted file'));
            });
            
            video.addEventListener('loadedmetadata', () => {
                clearTimeout(loadTimeout);
                // Preload this video for future instant switching
                video._lastAccessed = Date.now(); // Set initial access time
                preloadedVideos.set(videoUrl, video);
                
                video.play().then(() => {
                    setupStreamFromVideo(video, constraints, resolve, reject);
                }).catch(error => {
                    reject(new Error('Video playback failed: ' + error.message));
                });
            });
            
            document.body.appendChild(video);
        });
    }
    
    // Optimized stream setup function for reuse
    function setupStreamFromVideo(video, constraints, resolve, reject) {
        try {
            // Reuse existing canvas and context if available for instant switching
            const canvas = reusableCanvas || document.createElement('canvas');
            const ctx = reusableContext || canvas.getContext('2d', { 
                willReadFrequently: true,
                alpha: false,  // Disable alpha for better performance
                imageSmoothingEnabled: true,  // Enable image smoothing for better quality
                imageSmoothingQuality: 'high'  // High quality image smoothing
            });
            
            // Store for reuse
            reusableCanvas = canvas;
            reusableContext = ctx;
            
            // Ensure valid canvas dimensions (avoid 0 width/height which causes errors)
            const videoWidth = video.videoWidth || 1280;
            const videoHeight = video.videoHeight || 720;
            canvas.width = Math.max(constraints.width || videoWidth, 320);
            canvas.height = Math.max(constraints.height || videoHeight, 240);
            
            // Validate canvas is ready
            if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
                reject(new Error('Canvas initialization failed - invalid dimensions'));
                return;
            }
            
            // Apply optimized stealth techniques with high-quality frame rates
            let stream;
            try {
                // Try optimal 30fps for better quality and smoothness
                stream = maskCanvasStream(canvas.captureStream(30));
            } catch (frameRateError) {
                try {
                    // Fallback to 25fps for good performance
                    stream = maskCanvasStream(canvas.captureStream(25));
                } catch (fallback1Error) {
                    try {
                        // Final fallback to 20fps for maximum compatibility
                        stream = maskCanvasStream(canvas.captureStream(20));
                    } catch (finalError) {
                        // Last resort: use captureStream() without frame rate
                        stream = maskCanvasStream(canvas.captureStream());
                    }
                }
            }
            
            // Optimized frame timing to simulate real camera (less frequent updates)
            let frameCount = 0;
            
            function drawFrame() {
                try {
                    if (video.paused || video.ended) return;
                    
                    // Draw frame
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    
                    // Add realistic noise much less frequently for better performance (every 60 frames instead of 30)
                    if (frameCount % 60 === 0) {
                        addRealisticNoise(ctx, canvas);
                    }
                    
                    frameCount++;
                    
                    // Use consistent 25fps timing for better performance
                    setTimeout(() => requestAnimationFrame(drawFrame), 40); // 40ms = 25fps
                } catch (error) {
                    // Silently handle frame drawing errors
                }
            }
            
            // Cancel previous animation frame if it exists
            if (animationFrameId) {
                cancelAnimationFrame(animationFrameId);
            }
            
            // Start frame drawing
            video.addEventListener('play', drawFrame);
            drawFrame();
            
            // Add audio if available (stealth mode)
            try {
                const videoStream = video.captureStream ? video.captureStream() : 
                                   video.mozCaptureStream ? video.mozCaptureStream() : null;
                if (videoStream) {
                    const audioTracks = videoStream.getAudioTracks();
                    audioTracks.forEach(track => stream.addTrack(track));
                }
            } catch (e) {
                // Silently ignore audio errors
            }
            
            resolve(stream);
        } catch (error) {
            reject(error);
        }
    }
    
    // Native-like getUserMedia wrapper (maintains Function constructor)
    function createNativeWrapper(originalFunc, newImplementation) {
        const wrapper = function(...args) {
            return newImplementation.apply(this, args);
        };
        
        // Preserve all original properties perfectly
        Object.defineProperty(wrapper, 'length', { value: originalFunc.length });
        Object.defineProperty(wrapper, 'name', { value: originalFunc.name });
        
        // Map wrapper to original toString (no own toString property)
        originalFunctions.set(wrapper, originalFunc.toString());
        
        return wrapper;
    }
    
    // Store original toString strings before creating wrappers
    originalFunctions.set(originalGetUserMedia, originalGetUserMedia.toString());
    originalFunctions.set(originalEnumerateDevices, originalEnumerateDevices.toString());
    originalFunctions.set(originalCanvasCaptureStream, originalCanvasCaptureStream.toString());
    
    // Enhanced getUserMedia with perfect stealth and constraint handling
    const newGetUserMedia = createNativeWrapper(originalGetUserMedia, async function(constraints) {
        // FORCE constraint sanitization for ALL calls to prevent OverconstrainedError
        if (constraints && constraints.video) {
            // Pre-sanitize ALL constraints to prevent site errors
            if (typeof constraints.video === 'object') {
                const originalConstraints = { ...constraints.video };
                
                // Force safe HD constraints regardless of fake camera status
                // This prevents the site's apply_maxres function from failing
                constraints.video = {
                    width: { ideal: Math.min(originalConstraints.width?.ideal || originalConstraints.width || 1280, 1920) },
                    height: { ideal: Math.min(originalConstraints.height?.ideal || originalConstraints.height || 720, 1080) },
                    frameRate: { ideal: Math.min(originalConstraints.frameRate?.ideal || originalConstraints.frameRate || 30, 30) }
                };
            }
        }
        
        if (isFakeCameraEnabled && persistentStream && constraints && constraints.video) {
            try {
                const clonedStream = persistentStream.clone();
                
                // Handle constraints with proper fallbacks
                if (constraints.video && typeof constraints.video === 'object') {
                    const tracks = clonedStream.getVideoTracks();
                    if (tracks.length > 0) {
                        // Create sanitized constraints that our fake camera can handle
                        const sanitizedConstraints = sanitizeConstraints(constraints.video);
                        
                        // Apply constraints with multiple fallback levels
                        try {
                            if (Object.keys(sanitizedConstraints).length > 0) {
                                await tracks[0].applyConstraints(sanitizedConstraints);
                            }
                        } catch (constraintError) {
                            // Level 1: Try basic ideal constraints only
                            try {
                                await tracks[0].applyConstraints({
                                    width: { ideal: 640 },
                                    height: { ideal: 480 },
                                    frameRate: { ideal: 30 }
                                });
                            } catch (basicError) {
                                // Level 2: Try minimal constraints
                                try {
                                    await tracks[0].applyConstraints({
                                        width: { ideal: 480 },
                                        height: { ideal: 360 }
                                    });
                                } catch (minimalError) {
                                    // Level 3: Try just width only
                                    try {
                                        await tracks[0].applyConstraints({
                                            width: { ideal: 320 }
                                        });
                                    } catch (finalError) {
                                        // Final fallback: no constraints at all
                                        // Just use the stream as-is
                                    }
                                }
                            }
                        }
                    }
                }
                
                return clonedStream;
            } catch (error) {
                // If fake camera fails entirely, try real camera as final fallback
                return originalGetUserMedia.call(this, constraints);
            }
        }
        
        return originalGetUserMedia.call(this, constraints);
    });
    
    // Helper function to sanitize constraints for fake camera compatibility
    function sanitizeConstraints(videoConstraints) {
        const sanitized = {};
        
        // Skip all exact constraints completely - they cause OverconstrainedError
        const hasExactConstraints = Object.keys(videoConstraints).some(key => 
            videoConstraints[key] && typeof videoConstraints[key] === 'object' && 
            videoConstraints[key].exact !== undefined
        );
        
        if (hasExactConstraints) {
            // If any exact constraints exist, use safe HD defaults
            return {
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 30 }
            };
        }
        
        // Only handle basic constraints conservatively
        if (videoConstraints.width) {
            if (typeof videoConstraints.width === 'number') {
                sanitized.width = { ideal: Math.min(Math.max(videoConstraints.width, 320), 1920) };
            } else if (typeof videoConstraints.width === 'object' && !videoConstraints.width.exact) {
                // Only use ideal, ignore min/max to prevent conflicts
                sanitized.width = { ideal: Math.min(Math.max(videoConstraints.width.ideal || 1280, 320), 1920) };
            }
        }
        
        if (videoConstraints.height) {
            if (typeof videoConstraints.height === 'number') {
                sanitized.height = { ideal: Math.min(Math.max(videoConstraints.height, 240), 1080) };
            } else if (typeof videoConstraints.height === 'object' && !videoConstraints.height.exact) {
                sanitized.height = { ideal: Math.min(Math.max(videoConstraints.height.ideal || 720, 240), 1080) };
            }
        }
        
        if (videoConstraints.frameRate) {
            if (typeof videoConstraints.frameRate === 'number') {
                sanitized.frameRate = { ideal: Math.min(Math.max(videoConstraints.frameRate, 15), 60) };
            } else if (typeof videoConstraints.frameRate === 'object' && !videoConstraints.frameRate.exact) {
                sanitized.frameRate = { ideal: Math.min(Math.max(videoConstraints.frameRate.ideal || 30, 15), 60) };
            }
        }
        
        // Skip all other advanced constraints that might cause problems
        // Only allow the most basic ones that canvas streams can handle reliably
        
        return sanitized;
    }
    
    // Enhanced enumerateDevices with perfect stealth (preserve all cameras)
    const newEnumerateDevices = createNativeWrapper(originalEnumerateDevices, async function() {
        if (isFakeCameraEnabled) {
            try {
                const realDevices = await originalEnumerateDevices.call(this);
                const nonVideoDevices = realDevices.filter(device => device.kind !== 'videoinput');
                const videoDevices = realDevices.filter(device => device.kind === 'videoinput');
                const authenticDevice = await createAuthenticDevice();
                
                if (authenticDevice && videoDevices.length > 0) {
                    // Replace the first video device with our authentic one, keep others
                    const modifiedVideoDevices = [authenticDevice, ...videoDevices.slice(1)];
                    return [...nonVideoDevices, ...modifiedVideoDevices];
                }
            } catch (e) {
                // Fallback to real devices
            }
        }
        
        return originalEnumerateDevices.call(this);
    });
    
    // Enhanced canvas masking at prototype level with native wrapper
    const newCaptureStream = createNativeWrapper(originalCanvasCaptureStream, function(...args) {
        const stream = originalCanvasCaptureStream.apply(this, args);
        return maskCanvasStream(stream);
    });
    
    // Preserve original property descriptors
    const captureStreamDesc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'captureStream');
    Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
        ...captureStreamDesc,
        value: newCaptureStream
    });
    
    // Perfect property descriptor preservation
    const getUserMediaDescriptor = Object.getOwnPropertyDescriptor(navigator.mediaDevices, 'getUserMedia');
    const enumerateDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator.mediaDevices, 'enumerateDevices');
    
    // Apply overrides with perfect stealth
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
        value: newGetUserMedia,
        writable: getUserMediaDescriptor ? getUserMediaDescriptor.writable : true,
        enumerable: getUserMediaDescriptor ? getUserMediaDescriptor.enumerable : true,
        configurable: getUserMediaDescriptor ? getUserMediaDescriptor.configurable : true
    });
    
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
        value: newEnumerateDevices,
        writable: enumerateDevicesDescriptor ? enumerateDevicesDescriptor.writable : true,
        enumerable: enumerateDevicesDescriptor ? enumerateDevicesDescriptor.enumerable : true,
        configurable: enumerateDevicesDescriptor ? enumerateDevicesDescriptor.configurable : true
    });
    
    // Secure message handler with stealth
    window.addEventListener('message', async function(event) {
        if (event.source !== window || event.origin !== location.origin) return;
        if (!event.data.nonce || event.data.nonce !== COMMUNICATION_NONCE) return;
        
        if (event.data.type === 'FAKE_CAMERA_COMMAND') {
            if (event.data.action === 'ENABLE' && event.data.videoUrl) {
                try {
                    if (persistentStream) {
                        persistentStream.getTracks().forEach(track => track.stop());
                    }
                    
                    // Simulate realistic startup delay
                    await new Promise(resolve => setTimeout(resolve, 100 + Math.random() * 200));
                    
                    isFakeCameraEnabled = true;
                    currentVideoUrl = event.data.videoUrl;
                    videoConstraints = event.data.constraints || { width: 640, height: 480 };
                    persistentStream = await createStealthStream(currentVideoUrl, videoConstraints);
                    
                    // Notify success silently
                    window.postMessage({
                        type: 'FAKE_CAMERA_RESPONSE',
                        action: 'ENABLE_SUCCESS',
                        nonce: COMMUNICATION_NONCE
                    }, location.origin);
                } catch (error) {
                    // Silently handle errors
                    isFakeCameraEnabled = false;
                    persistentStream = null;
                }
            } else if (event.data.action === 'SWITCH' && event.data.videoUrl && isFakeCameraEnabled) {
                // Seamless video switching without stopping
                try {
                    currentVideoUrl = event.data.videoUrl;
                    videoConstraints = event.data.constraints || videoConstraints;
                    
                    // Create new stream
                    const newStream = await createStealthStream(currentVideoUrl, videoConstraints);
                    
                    // Stop old stream
                    if (persistentStream) {
                        persistentStream.getTracks().forEach(track => track.stop());
                    }
                    
                    persistentStream = newStream;
                    
                    window.postMessage({
                        type: 'FAKE_CAMERA_RESPONSE',
                        action: 'SWITCH_SUCCESS',
                        nonce: COMMUNICATION_NONCE
                    }, location.origin);
                } catch (error) {
                    // Silently handle errors, keep existing stream
                }
            } else if (event.data.action === 'DISABLE') {
                isFakeCameraEnabled = false;
                currentVideoUrl = null;
                
                if (persistentStream) {
                    persistentStream.getTracks().forEach(track => track.stop());
                    persistentStream = null;
                }
                
                window.postMessage({
                    type: 'FAKE_CAMERA_RESPONSE',
                    action: 'DISABLE_SUCCESS',
                    nonce: COMMUNICATION_NONCE
                }, location.origin);
            } else if (event.data.action === 'PRELOAD' && event.data.videoUrl) {
                // Proactive video preloading for instant switching
                try {
                    console.log('[FCE] Starting proactive preload for:', event.data.videoUrl);
                    await preloadVideo(event.data.videoUrl);
                    
                    window.postMessage({
                        type: 'FAKE_CAMERA_RESPONSE',
                        action: 'PRELOAD_SUCCESS',
                        nonce: COMMUNICATION_NONCE,
                        videoUrl: event.data.videoUrl
                    }, location.origin);
                } catch (error) {
                    console.log('[FCE] Preload failed:', error);
                    window.postMessage({
                        type: 'FAKE_CAMERA_RESPONSE',
                        action: 'PRELOAD_FAILED',
                        nonce: COMMUNICATION_NONCE,
                        videoUrl: event.data.videoUrl,
                        error: error.message
                    }, location.origin);
                }
            }
        }
    }, false);
    
    // Send one-time bootstrap message that content script accepts without nonce validation
    window.postMessage({
        type: 'FCE_NONCE_SYNC',
        nonce: COMMUNICATION_NONCE,
        injectionMethod: window.__FCE_NONCE ? 'service-worker' : 'content-script'
    }, location.origin);
    
    // Verify injection success and API patching
    const verifyInjection = () => {
        const isPatched = navigator.mediaDevices.getUserMedia !== originalGetUserMedia;
        console.log('[FCE-Injected] Injection verification:', {
            getUserMediaPatched: isPatched,
            nonce: COMMUNICATION_NONCE,
            injectionMethod: window.__FCE_NONCE ? 'service-worker' : 'content-script'
        });
        return isPatched;
    };
    
    // Notify content script that injection is ready with verification
    const injectionVerified = verifyInjection();
    window.postMessage({
        type: 'FAKE_CAMERA_RESPONSE',
        action: 'INJECTED_READY',
        verified: injectionVerified,
        nonce: COMMUNICATION_NONCE
    }, location.origin);
    
})();