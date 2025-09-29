#!/usr/bin/env python3
"""
API Router - Core logic extracted from server.py
Handles all routing, API endpoints, and user management
Can be used by both HTTP server and WSGI applications
"""

import os
import mimetypes
import json
from urllib.parse import urlparse, parse_qs
from database import db

class APIRouter:
    """Router that handles all application logic from server.py"""
    
    def __init__(self):
        self.db = db
    
    def route(self, method, path, query_string="", headers=None, body_bytes=b"", client_ip="127.0.0.1"):
        """
        Main routing function that processes requests and returns responses
        Returns: (status_code, headers_dict, body_bytes)
        """
        headers = headers or {}
        
        try:
            # Parse request
            parsed_path = urlparse(path)
            path_only = parsed_path.path
            query_params = parse_qs(query_string)
            
            # Parse JSON body for POST requests
            request_data = {}
            if method == 'POST' and body_bytes:
                try:
                    request_data = json.loads(body_bytes.decode('utf-8'))
                except (json.JSONDecodeError, UnicodeDecodeError):
                    return self._json_response({"error": "Invalid JSON"}, 400)
            
            # Handle OPTIONS (CORS preflight)
            if method == 'OPTIONS':
                return self._cors_response()
            
            # Route requests exactly like server.py
            if path_only == '/' or path_only == '/index.html':
                return self._serve_index_page()
            
            elif path_only == '/admin' or path_only == '/admin.html':
                return self._serve_admin_dashboard()
            
            elif path_only.startswith('/api/'):
                return self._handle_api_request(path_only, method, query_params, request_data, headers, client_ip)
            
            else:
                # Serve extension files
                extension_files = ['manifest.json', 'content.js', 'injected.js', 'panel.css', 'sw.js', 'browser-polyfill.js', 'activation-panel.js']
                filename = path_only.lstrip('/')
                
                if (filename in extension_files or 
                    filename.startswith('build-') or 
                    filename in ['build.py', 'INSTALLATION.md']):
                    return self._serve_extension_file(filename)
                
                # 404 for everything else
                return self._html_response("<h1>File not found</h1>", 404)
        
        except Exception as e:
            # Error handling like server.py
            if path.startswith('/api/'):
                return self._json_response({"error": str(e)}, 500)
            else:
                error_html = f"<h1>Server Error</h1><p>{str(e)}</p>"
                return self._html_response(error_html, 500)
    
    def _handle_api_request(self, path, method, query_params, request_data, headers, client_ip):
        """Handle API requests - exactly like server.py"""
        try:
            if path == '/api/register' and method == 'POST':
                return self._api_register_user(request_data, headers, client_ip)
            
            elif path == '/api/check_access':
                return self._api_check_access(query_params)
            
            elif path == '/api/request_key' and method == 'POST':
                return self._api_request_key(request_data)
            
            elif path == '/api/activate_key' and method == 'POST':
                return self._api_activate_key(request_data)
            
            elif path == '/api/admin/pending_requests':
                return self._api_get_pending_requests()
            
            elif path == '/api/admin/recent_generations':
                return self._api_get_recent_key_generations()
            
            elif path == '/api/admin/generate_key' and method == 'POST':
                return self._api_admin_generate_key(request_data)
            
            elif path == '/api/admin/users':
                return self._api_get_all_users()
            
            elif path == '/api/admin/edit_user' and method == 'POST':
                return self._api_admin_edit_user(request_data)
            
            elif path == '/api/admin/delete_user' and method == 'POST':
                return self._api_admin_delete_user(request_data)
            
            else:
                return self._json_response({"error": "API endpoint not found"}, 404)
                
        except Exception as e:
            return self._json_response({"error": str(e)}, 500)
    
    def _api_register_user(self, data, headers, client_ip):
        """Register a new user - copied from server.py"""
        user_id = data.get('user_id')
        if not user_id:
            user_id = self.db.generate_user_id()
        
        user_agent = data.get('user_agent') or headers.get('User-Agent', '')
        
        # Extract enhanced device information
        device_info = {
            'browser_name': data.get('browser_name', ''),
            'browser_version': data.get('browser_version', ''),
            'device_name': data.get('device_name', ''),
            'os_name': data.get('os_name', ''),
            'os_arch': data.get('os_arch', ''),
            'language': data.get('language', ''),
            'timezone': data.get('timezone', ''),
            'screen_resolution': data.get('screen_resolution', ''),
            'color_depth': data.get('color_depth', 0)
        }
        
        print(f"[ROUTER] Registering user {user_id} with device info: {device_info['device_name']} - {device_info['browser_name']} on {device_info['os_name']}")
        
        success = self.db.register_user(user_id, user_agent, client_ip, device_info)
        
        if success:
            return self._json_response({
                "success": True,
                "user_id": user_id,
                "message": f"User registered successfully - {device_info['device_name']}"
            })
        else:
            return self._json_response({
                "success": True,  # Still success even if user exists (updated info)
                "user_id": user_id,
                "message": f"User info updated - {device_info['device_name']}"
            })
    
    def _api_check_access(self, params):
        """Check user access status - copied from server.py"""
        user_id = params.get('user_id', [''])[0]
        if not user_id:
            return self._json_response({"error": "user_id required"}, 400)
            
        # Update last seen
        self.db.update_user_last_seen(user_id)
        
        access_info = self.db.check_user_access(user_id)
        return self._json_response(access_info)
    
    def _api_request_key(self, data):
        """Request activation key - copied from server.py"""
        user_id = data.get('user_id')
        if not user_id:
            return self._json_response({"error": "user_id required"}, 400)
        
        # Extract request context information
        request_context = data.get('request_info', {})
        if request_context:
            print(f"[ROUTER] Automatic key generation for user {user_id}: {request_context.get('device_name', 'Unknown')} using {request_context.get('browser_name', 'Unknown browser')}")
        else:
            print(f"[ROUTER] Automatic key generation for user {user_id} (no context info)")
            
        # Use the new automatic key generation function
        activation_key = self.db.request_and_generate_key(user_id, request_context)
        
        if activation_key:
            device_info = f" from {request_context.get('device_name', 'device')}" if request_context else ""
            print(f"[ROUTER] ✅ Key automatically generated for {user_id}: {activation_key}")
            return self._json_response({
                "success": True,
                "activation_key": activation_key,
                "message": f"Activation key generated automatically{device_info}. Use this key to activate your access."
            })
        else:
            # Check if user already has access
            access_info = self.db.check_user_access(user_id)
            if access_info.get("has_access"):
                return self._json_response({
                    "success": False,
                    "message": "You already have an active key. No new key needed."
                })
            else:
                return self._json_response({
                    "success": False,
                    "message": "Failed to generate activation key. Please try again or contact support."
                })
    
    def _api_activate_key(self, data):
        """Activate user key - copied from server.py"""
        user_id = data.get('user_id')
        activation_key = data.get('activation_key')
        
        if not user_id or not activation_key:
            return self._json_response({"error": "user_id and activation_key required"}, 400)
            
        success = self.db.activate_key(user_id, activation_key)
        
        if success:
            return self._json_response({
                "success": True,
                "message": "Key activated successfully"
            })
        else:
            return self._json_response({
                "success": False,
                "message": "Invalid or expired activation key"
            })
    
    def _api_get_pending_requests(self):
        """Get pending key requests for admin - copied from server.py"""
        requests = self.db.get_pending_requests()
        return self._json_response({"requests": requests})
    
    def _api_get_recent_key_generations(self):
        """Get recent automatic key generations - copied from server.py"""
        try:
            generations = self.db.get_recent_key_generations()
            return self._json_response({"generations": generations})
        except Exception as e:
            print(f"Error getting recent key generations: {e}")
            return self._json_response({"error": str(e)}, 500)
    
    def _api_admin_generate_key(self, data):
        """Admin generate key for user - copied from server.py"""
        user_id = data.get('user_id')
        if not user_id:
            return self._json_response({"error": "user_id required"}, 400)
            
        activation_key = self.db.generate_key_for_user(user_id)
        
        if activation_key:
            return self._json_response({
                "success": True,
                "activation_key": activation_key,
                "message": "Key generated successfully"
            })
        else:
            return self._json_response({
                "success": False,
                "message": "Failed to generate key"
            })
    
    def _api_get_all_users(self):
        """Get all users with their keys for admin - copied from server.py"""
        users = self.db.get_all_users_with_keys()
        return self._json_response({"users": users})
    
    def _api_admin_edit_user(self, data):
        """Admin edit user status"""
        user_id = data.get('user_id')
        status = data.get('status')
        
        if not user_id:
            return self._json_response({"error": "user_id required"}, 400)
        if not status or status not in ['active', 'inactive', 'expired']:
            return self._json_response({"error": "valid status required (active/inactive/expired)"}, 400)
            
        success = self.db.update_user_status(user_id, status)
        
        if success:
            return self._json_response({
                "success": True,
                "message": f"User {user_id} status updated to {status}"
            })
        else:
            return self._json_response({
                "success": False,
                "message": "Failed to update user status"
            })
    
    def _api_admin_delete_user(self, data):
        """Admin delete user and all their keys"""
        user_id = data.get('user_id')
        
        if not user_id:
            return self._json_response({"error": "user_id required"}, 400)
            
        success = self.db.delete_user_and_keys(user_id)
        
        if success:
            return self._json_response({
                "success": True,
                "message": f"User {user_id} and all associated keys deleted"
            })
        else:
            return self._json_response({
                "success": False,
                "message": "Failed to delete user"
            })
    
    def _serve_index_page(self):
        """Serve the main index page - copied from server.py"""
        html_content = """
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>🎥 Fake Camera Extension - Development Server</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            color: white;
            padding: 20px;
        }
        
        .container {
            max-width: 1200px;
            margin: 0 auto;
        }
        
        .header {
            text-align: center;
            margin-bottom: 50px;
        }
        
        .title {
            font-size: 3rem;
            margin-bottom: 20px;
            text-shadow: 0 2px 10px rgba(0,0,0,0.3);
        }
        
        .subtitle {
            font-size: 1.2rem;
            opacity: 0.9;
            margin-bottom: 30px;
        }
        
        .status-card {
            background: rgba(255, 255, 255, 0.1);
            border-radius: 15px;
            padding: 30px;
            margin: 20px 0;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
        }
        
        .status-indicator {
            display: inline-block;
            width: 12px;
            height: 12px;
            background: #2ecc71;
            border-radius: 50%;
            margin-right: 10px;
            animation: pulse 2s infinite;
        }
        
        @keyframes pulse {
            0% { opacity: 1; }
            50% { opacity: 0.5; }
            100% { opacity: 1; }
        }
        
        .grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
            gap: 20px;
            margin-bottom: 30px;
        }
        
        .download-btn {
            display: inline-block;
            background: rgba(255, 255, 255, 0.2);
            color: white;
            padding: 12px 24px;
            border-radius: 8px;
            text-decoration: none;
            margin: 5px;
            transition: all 0.3s ease;
            border: 1px solid rgba(255, 255, 255, 0.3);
        }
        
        .download-btn:hover {
            background: rgba(255, 255, 255, 0.3);
            transform: translateY(-2px);
        }
        
        .admin-link {
            background: rgba(52, 152, 219, 0.3);
            border: 1px solid rgba(52, 152, 219, 0.5);
        }
        
        .admin-link:hover {
            background: rgba(52, 152, 219, 0.5);
        }
        
        .success {
            color: #2ecc71;
            font-weight: bold;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1 class="title">🎥 Fake Camera Extension</h1>
            <p class="subtitle">Development Server - Chrome Extension for Camera Replacement</p>
        </div>
        
        <div class="status-card">
            <h2><span class="status-indicator"></span>Development Server Active</h2>
            <p>All extension files are being served and ready for installation</p>
            <p><strong>🔗 Admin Dashboard:</strong> <a href="/admin" class="admin-link">Manage subscriptions and activation keys</a></p>
        </div>
        
        <div class="grid">
            <div class="status-card">
                <h3>📱 Installation Instructions</h3>
                <h4>Method 1: Load Unpacked Extension</h4>
                <p>1. Open Chrome and go to chrome://extensions/</p>
                <p>2. Enable "Developer mode" (top right toggle)</p>
                <p>3. Click "Load unpacked"</p>
                <p>4. Select the folder containing the downloaded extension files</p>
                <p>5. The extension will be installed and ready to use</p>
                
                <h4 style="margin-top: 20px;">Method 2: Direct File Download</h4>
                <a href="/manifest.json" class="download-btn">📄 manifest.json</a>
                <a href="/content.js" class="download-btn">📄 content.js</a>
                <a href="/injected.js" class="download-btn">📄 injected.js</a>
                <a href="/panel.css" class="download-btn">📄 panel.css</a>
                <a href="/sw.js" class="download-btn">📄 sw.js</a>
            </div>
            
            <div class="status-card">
                <h3>🎯 Target Websites</h3>
                <p><strong>webcamtests.com</strong><br>Primary target for camera testing</p>
                <p><strong>idnvui.vfsglobal.com</strong><br>VFS Global visa application portal</p>
            </div>
        </div>
        
        <div class="status-card">
            <h3>🌐 Multi-Browser Support</h3>
            <p>Download extension packages for different browsers:</p>
            <a href="/build-chrome/manifest.json" class="download-btn">📱 Chrome Extension</a>
            <a href="/build-firefox/manifest.json" class="download-btn">🦊 Firefox Extension</a>
            <a href="/build-edge/manifest.json" class="download-btn">🌐 Edge Extension</a>
        </div>
    </div>
</body>
</html>
        """
        return self._html_response(html_content)
    
    def _serve_admin_dashboard(self):
        """Serve admin dashboard - copied HTML from server.py"""
        # Use the complete admin dashboard HTML from server.py
        html_content = """
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Admin Dashboard - Fake Camera Extension</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; 
            background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%); 
            min-height: 100vh; color: white; padding: 20px;
        }
        .container { max-width: 1400px; margin: 0 auto; }
        .header { text-align: center; margin-bottom: 40px; }
        .header h1 { font-size: 2.5rem; margin-bottom: 10px; color: #3498db; }
        .stats-grid { 
            display: grid; 
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); 
            gap: 20px; margin-bottom: 40px; 
        }
        .stat-card { 
            background: rgba(255, 255, 255, 0.1); 
            border-radius: 12px; padding: 20px; text-align: center; 
            backdrop-filter: blur(10px); 
        }
        .stat-card h3 { font-size: 2rem; color: #3498db; margin-bottom: 10px; }
        .tab-buttons { 
            display: flex; gap: 10px; margin-bottom: 30px; 
            justify-content: center; 
        }
        .tab-button { 
            padding: 12px 24px; background: rgba(255, 255, 255, 0.1); 
            color: white; border: none; border-radius: 8px; 
            cursor: pointer; transition: all 0.3s ease; 
        }
        .tab-button.active, .tab-button:hover { background: #3498db; }
        .tab-content { display: none; }
        .tab-content.active { display: block; }
        .table-container { 
            background: rgba(255, 255, 255, 0.05); 
            border-radius: 12px; padding: 20px; overflow-x: auto; 
        }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { padding: 12px; text-align: left; border-bottom: 1px solid rgba(255, 255, 255, 0.1); }
        th { background: rgba(255, 255, 255, 0.1); font-weight: 600; }
        .status-active { color: #2ecc71; font-weight: bold; }
        .status-pending { color: #f39c12; font-weight: bold; }
        .status-expired { color: #e74c3c; font-weight: bold; }
        .btn { 
            padding: 8px 16px; border: none; border-radius: 6px; 
            cursor: pointer; font-size: 14px; transition: all 0.3s ease; 
        }
        .btn-primary { background: #3498db; color: white; }
        .btn-primary:hover { background: #2980b9; }
        .btn-success { background: #2ecc71; color: white; }
        .btn-success:hover { background: #27ae60; }
        .btn-danger { background: #e74c3c; color: white; }
        .btn-danger:hover { background: #c0392b; }
        .btn-warning { background: #f39c12; color: white; }
        .btn-warning:hover { background: #e67e22; }
        .btn-small { padding: 4px 8px; font-size: 12px; margin: 0 2px; }
        .alert { 
            padding: 15px; margin: 10px 0; border-radius: 8px; 
            border-left: 4px solid; 
        }
        .alert-success { 
            background: rgba(46, 204, 113, 0.1); 
            border-color: #2ecc71; color: #2ecc71; 
        }
        .alert-error { 
            background: rgba(231, 76, 60, 0.1); 
            border-color: #e74c3c; color: #e74c3c; 
        }
        .loading { text-align: center; padding: 20px; color: #3498db; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔐 Admin Dashboard</h1>
            <p>Fake Camera Extension - Subscription Management</p>
        </div>
        
        <div class="stats-grid" id="stats">
            <div class="stat-card">
                <h3 id="total-users">-</h3>
                <p>Total Users</p>
            </div>
            <div class="stat-card">
                <h3 id="pending-requests">-</h3>
                <p>Pending Requests</p>
            </div>
            <div class="stat-card">
                <h3 id="active-subscriptions">-</h3>
                <p>Active Subscriptions</p>
            </div>
            <div class="stat-card">
                <h3 id="expired-keys">-</h3>
                <p>Expired Keys</p>
            </div>
        </div>
        
        <div class="tab-buttons">
            <button class="tab-button active" onclick="showTab('recent')">Recent Generations</button>
            <button class="tab-button" onclick="showTab('pending')">Pending Requests</button>
            <button class="tab-button" onclick="showTab('users')">All Users</button>
        </div>
        
        <div id="recent" class="tab-content active">
            <div class="table-container">
                <h2>🔑 Recent Key Generations</h2>
                <p>Automatically generated keys in the last 7 days</p>
                <div id="recent-loading" class="loading">Loading...</div>
                <div id="recent-table-container"></div>
            </div>
        </div>
        
        <div id="pending" class="tab-content">
            <div class="table-container">
                <h2>📋 Pending Key Requests</h2>
                <p>Requests awaiting manual approval</p>
                <div id="pending-loading" class="loading">Loading...</div>
                <div id="pending-table-container"></div>
            </div>
        </div>
        
        <div id="users" class="tab-content">
            <div class="table-container">
                <h2>👥 All Users & Subscriptions</h2>
                <div id="users-loading" class="loading">Loading...</div>
                <div id="users-table-container"></div>
            </div>
        </div>
        
        <div id="alerts"></div>
    </div>

    <script>
        let currentTab = 'recent';
        
        function showTab(tabName) {
            document.querySelectorAll('.tab-content').forEach(tab => {
                tab.classList.remove('active');
            });
            document.querySelectorAll('.tab-button').forEach(btn => {
                btn.classList.remove('active');
            });
            
            document.getElementById(tabName).classList.add('active');
            event.target.classList.add('active');
            currentTab = tabName;
            
            if (tabName === 'recent') {
                loadRecentGenerations();
            } else if (tabName === 'pending') {
                loadPendingRequests();
            } else if (tabName === 'users') {
                loadAllUsers();
            }
        }
        
        function showAlert(message, type = 'success') {
            const alerts = document.getElementById('alerts');
            const alert = document.createElement('div');
            alert.className = `alert alert-${type}`;
            alert.textContent = message;
            alerts.appendChild(alert);
            
            setTimeout(() => {
                alerts.removeChild(alert);
            }, 5000);
        }
        
        async function apiCall(endpoint, options = {}) {
            try {
                const response = await fetch(endpoint, {
                    headers: {
                        'Content-Type': 'application/json',
                        ...options.headers
                    },
                    ...options
                });
                return await response.json();
            } catch (error) {
                showAlert('API Error: ' + error.message, 'error');
                return null;
            }
        }
        
        async function loadPendingRequests() {
            document.getElementById('pending-loading').style.display = 'block';
            document.getElementById('pending-table-container').innerHTML = '';
            
            const data = await apiCall('/api/admin/pending_requests');
            
            if (data && data.requests) {
                document.getElementById('pending-loading').style.display = 'none';
                renderPendingRequestsTable(data.requests);
            }
        }
        
        async function loadRecentGenerations() {
            document.getElementById('recent-loading').style.display = 'block';
            document.getElementById('recent-table-container').innerHTML = '';
            
            const data = await apiCall('/api/admin/recent_generations');
            
            if (data && data.generations) {
                document.getElementById('recent-loading').style.display = 'none';
                renderRecentGenerationsTable(data.generations);
            }
        }

        async function loadAllUsers() {
            document.getElementById('users-loading').style.display = 'block';
            document.getElementById('users-table-container').innerHTML = '';
            
            const data = await apiCall('/api/admin/users');
            
            if (data && data.users) {
                document.getElementById('users-loading').style.display = 'none';
                renderUsersTable(data.users);
            }
        }
        
        function renderRecentGenerationsTable(generations) {
            if (generations.length === 0) {
                document.getElementById('recent-table-container').innerHTML = '<p>No recent key generations found.</p>';
                return;
            }
            
            let html = `
                <table>
                    <thead>
                        <tr>
                            <th>User ID</th>
                            <th>Device</th>
                            <th>Browser</th>
                            <th>Generated Key</th>
                            <th>Generated At</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            
            generations.forEach(gen => {
                html += `
                    <tr>
                        <td>${gen.user_id}</td>
                        <td>${gen.device_name || 'Unknown'}</td>
                        <td>${gen.browser_name || 'Unknown'}</td>
                        <td><code>${gen.activation_key}</code></td>
                        <td>${new Date(gen.created_at).toLocaleString()}</td>
                        <td><span class="status-${gen.status}">${gen.status}</span></td>
                    </tr>
                `;
            });
            
            html += '</tbody></table>';
            document.getElementById('recent-table-container').innerHTML = html;
        }
        
        function renderPendingRequestsTable(requests) {
            if (requests.length === 0) {
                document.getElementById('pending-table-container').innerHTML = '<p>No pending requests found.</p>';
                return;
            }
            
            let html = `
                <table>
                    <thead>
                        <tr>
                            <th>User ID</th>
                            <th>Device</th>
                            <th>Requested At</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            
            requests.forEach(req => {
                html += `
                    <tr>
                        <td>${req.user_id}</td>
                        <td>${req.device_name || 'Unknown'}</td>
                        <td>${new Date(req.requested_at).toLocaleString()}</td>
                        <td><button class="btn btn-success" onclick="generateKey('${req.user_id}')">Generate Key</button></td>
                    </tr>
                `;
            });
            
            html += '</tbody></table>';
            document.getElementById('pending-table-container').innerHTML = html;
        }
        
        function renderUsersTable(users) {
            if (users.length === 0) {
                document.getElementById('users-table-container').innerHTML = '<p>No users found.</p>';
                return;
            }
            
            let html = `
                <table>
                    <thead>
                        <tr>
                            <th>User ID</th>
                            <th>Device</th>
                            <th>Keys</th>
                            <th>Last Seen</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
            `;
            
            users.forEach(user => {
                html += `
                    <tr>
                        <td>${user.user_id}</td>
                        <td>${user.device_name || 'Unknown'}</td>
                        <td>${user.key_count || 0}</td>
                        <td>${user.last_seen ? new Date(user.last_seen).toLocaleString() : 'Never'}</td>
                        <td><span class="status-${user.access_status}">${user.access_status || 'inactive'}</span></td>
                        <td>
                            <button class="btn btn-warning btn-small" onclick="editUser('${user.user_id}')">✏️ Edit</button>
                            <button class="btn btn-success btn-small" onclick="generateUserKey('${user.user_id}')">🔑 New Key</button>
                            <button class="btn btn-danger btn-small" onclick="deleteUser('${user.user_id}')">🗑️ Delete</button>
                        </td>
                    </tr>
                `;
            });
            
            html += '</tbody></table>';
            document.getElementById('users-table-container').innerHTML = html;
        }
        
        async function generateKey(userId) {
            const data = await apiCall('/api/admin/generate_key', {
                method: 'POST',
                body: JSON.stringify({ user_id: userId })
            });
            
            if (data && data.success) {
                showAlert(`Key generated successfully: ${data.activation_key}`, 'success');
                loadPendingRequests(); // Refresh the table
            } else {
                showAlert(data ? data.message : 'Failed to generate key', 'error');
            }
        }
        
        async function generateUserKey(userId) {
            if (confirm(`Generate a new activation key for user ${userId}?`)) {
                const data = await apiCall('/api/admin/generate_key', {
                    method: 'POST',
                    body: JSON.stringify({ user_id: userId })
                });
                
                if (data && data.success) {
                    showAlert(`New key generated for ${userId}: ${data.activation_key}`, 'success');
                    loadAllUsers(); // Refresh the users table
                } else {
                    showAlert(data ? data.message : 'Failed to generate key', 'error');
                }
            }
        }
        
        async function editUser(userId) {
            // Simple edit - toggle between active/inactive status
            const newStatus = prompt(`Enter new status for user ${userId} (active/inactive/expired):`, 'active');
            if (newStatus && ['active', 'inactive', 'expired'].includes(newStatus.toLowerCase())) {
                const data = await apiCall('/api/admin/edit_user', {
                    method: 'POST',
                    body: JSON.stringify({ 
                        user_id: userId,
                        status: newStatus.toLowerCase()
                    })
                });
                
                if (data && data.success) {
                    showAlert(`User ${userId} status updated to ${newStatus}`, 'success');
                    loadAllUsers(); // Refresh the users table
                } else {
                    showAlert(data ? data.message : 'Failed to update user', 'error');
                }
            } else if (newStatus !== null) {
                showAlert('Invalid status. Use: active, inactive, or expired', 'error');
            }
        }
        
        async function deleteUser(userId) {
            if (confirm(`Are you sure you want to delete user ${userId}? This will remove all their keys and cannot be undone.`)) {
                const data = await apiCall('/api/admin/delete_user', {
                    method: 'POST',
                    body: JSON.stringify({ user_id: userId })
                });
                
                if (data && data.success) {
                    showAlert(`User ${userId} deleted successfully`, 'success');
                    loadAllUsers(); // Refresh the users table
                } else {
                    showAlert(data ? data.message : 'Failed to delete user', 'error');
                }
            }
        }
        
        // Load initial data
        loadRecentGenerations();
    </script>
</body>
</html>
        """
        return self._html_response(html_content)
    
    def _serve_extension_file(self, filename):
        """Serve extension files - copied from server.py"""
        try:
            full_path = os.path.join(os.getcwd(), filename)
            
            if os.path.exists(full_path):
                with open(full_path, 'rb') as f:
                    content = f.read()
                
                content_type, _ = mimetypes.guess_type(filename)
                if not content_type:
                    if filename.endswith('.json'):
                        content_type = 'application/json'
                    elif filename.endswith('.js'):
                        content_type = 'application/javascript'
                    elif filename.endswith('.css'):
                        content_type = 'text/css'
                    elif filename.endswith('.md'):
                        content_type = 'text/markdown'
                    else:
                        content_type = 'application/octet-stream'
                
                headers = {
                    'Content-Type': content_type,
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Pragma': 'no-cache',
                    'Expires': '0'
                }
                return (200, headers, content)
            else:
                return self._html_response(f'<h1>File not found: {filename}</h1>', 404)
                
        except Exception as e:
            return self._html_response(f'<h1>File error: {str(e)}</h1>', 500)
    
    def _json_response(self, data, status_code=200):
        """Return JSON response"""
        content = json.dumps(data).encode('utf-8')
        headers = {
            'Content-Type': 'application/json'
        }
        return (status_code, headers, content)
    
    def _html_response(self, html, status_code=200):
        """Return HTML response"""
        if isinstance(html, str):
            html = html.encode('utf-8')
        headers = {
            'Content-Type': 'text/html; charset=utf-8'
        }
        return (status_code, headers, html)
    
    def _cors_response(self):
        """Return CORS preflight response"""
        headers = {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        }
        return (200, headers, b'')

# Global router instance
router = APIRouter()