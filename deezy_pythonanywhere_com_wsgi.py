#!/usr/bin/env python3
"""
WSGI application for Fake Camera Extension on PythonAnywhere
Uses the same logic as server.py through the shared api_router
"""

import os
import sys

# Add the project directory to Python path - UPDATED FOR YOUR PYTHONANYWHERE PATH
project_home = '/home/deezy/fake-camera-extension'
if project_home not in sys.path:
    sys.path = [project_home] + sys.path

# Change to project directory to ensure relative paths work
os.chdir(project_home)

# Import the WSGI application that uses the same router as server.py
from wsgi_app import application

# For debugging
if __name__ == '__main__':
    from wsgiref.simple_server import make_server
    print("Starting WSGI test server on localhost:8000...")
    server = make_server('localhost', 8000, application)
    server.serve_forever()