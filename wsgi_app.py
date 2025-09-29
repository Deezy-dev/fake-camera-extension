#!/usr/bin/env python3
"""
WSGI Application for Fake Camera Extension
Uses the same router as server.py to ensure identical functionality
"""

import os
import sys

# Add the project directory to Python path
# Detect environment (Replit vs PythonAnywhere)
if os.path.exists('/home/deezy/fake-camera-extension'):
    project_home = '/home/deezy/fake-camera-extension'
else:
    project_home = os.getcwd()  # Use current directory (Replit)

if project_home not in sys.path:
    sys.path = [project_home] + sys.path

# Change to project directory only if it exists
if os.path.exists(project_home):
    os.chdir(project_home)

from api_router import router

def application(environ, start_response):
    """WSGI application that uses the same router as server.py"""
    
    # Extract request information
    method = environ['REQUEST_METHOD']
    path = environ['PATH_INFO']
    query_string = environ.get('QUERY_STRING', '')
    
    # Extract headers
    headers = {}
    for key, value in environ.items():
        if key.startswith('HTTP_'):
            header_name = key[5:].replace('_', '-').title()
            headers[header_name] = value
        elif key in ['CONTENT_TYPE', 'CONTENT_LENGTH']:
            header_name = key.replace('_', '-').title()
            headers[header_name] = value
    
    # Extract client IP
    client_ip = environ.get('REMOTE_ADDR', '127.0.0.1')
    
    # Extract request body
    body_bytes = b''
    content_length_str = environ.get('CONTENT_LENGTH', '0')
    content_length = int(content_length_str) if content_length_str else 0
    if content_length > 0:
        try:
            body_bytes = environ['wsgi.input'].read(content_length)
        except Exception:
            body_bytes = b''
    
    # Route the request using the same router as server.py
    status_code, response_headers, response_body = router.route(
        method=method,
        path=path,
        query_string=query_string,
        headers=headers,
        body_bytes=body_bytes,
        client_ip=client_ip
    )
    
    # Add CORS headers (like server.py end_headers)
    response_headers['Access-Control-Allow-Origin'] = '*'
    response_headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    response_headers['Access-Control-Allow-Headers'] = 'Content-Type'
    
    # Add cache control headers (like server.py end_headers)
    if 'Cache-Control' not in response_headers:
        response_headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        response_headers['Pragma'] = 'no-cache'
        response_headers['Expires'] = '0'
    
    # Convert headers to WSGI format
    header_list = [(name, value) for name, value in response_headers.items()]
    
    # Determine status string
    status_map = {
        200: '200 OK',
        400: '400 Bad Request',
        404: '404 Not Found',
        500: '500 Internal Server Error'
    }
    status_string = status_map.get(status_code, f'{status_code} Unknown')
    
    # Start response
    start_response(status_string, header_list)
    
    # Return response body
    if isinstance(response_body, str):
        response_body = response_body.encode('utf-8')
    
    return [response_body]

# For debugging
if __name__ == '__main__':
    from wsgiref.simple_server import make_server
    print("Starting WSGI test server on localhost:8001...")
    server = make_server('localhost', 8001, application)
    server.serve_forever()