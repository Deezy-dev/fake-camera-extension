#!/usr/bin/env python3
"""
Development server for Fake Camera Extension
Hosts extension files and provides testing interface
Now uses shared api_router.py for all logic
"""

import os
import mimetypes
import json
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from database import db

class ExtensionHandler(BaseHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        # Import the router
        from api_router import router
        self.router = router
        super().__init__(*args, **kwargs)
    
    def end_headers(self):
        # Add CORS headers for development
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        
        # Disable caching for development
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        
        # Call parent method to properly end headers
        super().end_headers()

    def do_GET(self):
        self._handle_request('GET')

    def do_POST(self):
        self._handle_request('POST')

    def do_OPTIONS(self):
        self._handle_request('OPTIONS')

    def do_HEAD(self):
        self._handle_request('HEAD')
    
    # BaseHTTPRequestHandler gives us full control
    
    def _handle_request(self, method):
        """Handle requests using the shared router"""
        # Extract request info
        parsed_path = urlparse(self.path)
        path = parsed_path.path
        query_string = parsed_path.query
        
        # Extract headers
        headers = {}
        for header_name, header_value in self.headers.items():
            headers[header_name] = header_value
        
        # Extract body for POST requests
        body_bytes = b''
        if method == 'POST':
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length > 0:
                body_bytes = self.rfile.read(content_length)
        
        # Get client IP
        client_ip = self.client_address[0]
        
        # Route using the shared router
        status_code, response_headers, response_body = self.router.route(
            method=method,
            path=path,
            query_string=query_string,
            headers=headers,
            body_bytes=body_bytes,
            client_ip=client_ip
        )
        
        # Send response
        self.send_response(status_code)
        
        # Send headers (CORS will be added by end_headers)
        for header_name, header_value in response_headers.items():
            if header_name not in ['Access-Control-Allow-Origin', 'Access-Control-Allow-Methods', 'Access-Control-Allow-Headers']:
                self.send_header(header_name, header_value)
        
        self.end_headers()
        
        # Send body
        if isinstance(response_body, str):
            response_body = response_body.encode('utf-8')
        self.wfile.write(response_body)

    def log_message(self, format, *args):
        """Custom logging to show requests clearly"""
        print(f"[SERVER] {self.address_string()} - {format % args}")

def run_server():
    """Start the development server"""
    host = '0.0.0.0'
    port = 5000
    
    print(f"🎥 Fake Camera Extension Development Server")
    print(f"📡 Starting server at http://{host}:{port}")
    print(f"📁 Serving extension files and installation interface")
    print(f"🌐 Access via: http://localhost:{port}")
    print(f"🔧 CORS enabled for development")
    print(f"⚡ Cache disabled for development")
    print("=" * 60)
    
    try:
        server = HTTPServer((host, port), ExtensionHandler)
        print(f"✅ Server successfully started!")
        print(f"🚀 Ready to serve extension files...")
        server.serve_forever()
    except KeyboardInterrupt:
        print(f"\n🛑 Server stopped by user")
    except Exception as e:
        print(f"❌ Server error: {e}")

if __name__ == '__main__':
    run_server()