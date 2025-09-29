#!/usr/bin/env python3
"""
Database management for Fake Camera Extension Subscription System
SQLite database for storing users, activation keys, and subscription data
"""

import sqlite3
import uuid
import hashlib
import secrets
import threading
import time
import random
from datetime import datetime, timedelta
from typing import Optional, Dict, List, Tuple
import json
from contextlib import contextmanager

class SubscriptionDatabase:
    def __init__(self, db_path: str = "subscription.db"):
        self.db_path = db_path
        self._lock = threading.RLock()
        self.init_database()
    
    def get_connection(self) -> sqlite3.Connection:
        """Get database connection with optimized settings for high concurrency"""
        # Enhanced connection with better timeout and isolation
        conn = sqlite3.connect(
            self.db_path, 
            timeout=120.0,  # Increased timeout for heavy load
            check_same_thread=False,
            isolation_level=None  # Enable autocommit mode for better concurrency
        )
        conn.row_factory = sqlite3.Row
        
        # Enhanced SQLite settings optimized for PythonAnywhere production environment
        conn.execute("PRAGMA busy_timeout = 120000")     # 2 minute timeout for heavy load
        conn.execute("PRAGMA journal_mode = WAL")        # Write-Ahead Logging for concurrency
        conn.execute("PRAGMA synchronous = NORMAL")      # Balanced performance/safety
        conn.execute("PRAGMA cache_size = 20000")        # Larger cache (20MB) for production
        conn.execute("PRAGMA temp_store = MEMORY")       # Use memory for temp tables
        conn.execute("PRAGMA mmap_size = 268435456")     # 256MB memory-mapped I/O
        conn.execute("PRAGMA wal_autocheckpoint = 2000") # Less frequent checkpoints for performance
        conn.execute("PRAGMA read_uncommitted = 1")     # Allow dirty reads for better concurrency
        conn.execute("PRAGMA case_sensitive_like = 1")  # Improve LIKE performance
        conn.execute("PRAGMA optimize")                 # Enable query optimizer hints
        
        return conn
    
    @contextmanager
    def get_connection_context(self):
        """Context manager for database connections with enhanced retry and error handling"""
        max_retries = 10  # Increased retries for production environment
        base_delay = 0.1  # Start with smaller delay
        max_delay = 10    # Maximum delay
        
        for attempt in range(max_retries):
            conn = None
            try:
                conn = self.get_connection()
                # Enable WAL checkpoint on connection start for better consistency
                conn.execute("PRAGMA wal_checkpoint(PASSIVE)")
                yield conn
                if conn:
                    conn.close()
                break
            except sqlite3.OperationalError as e:
                if conn:
                    try:
                        conn.close()
                    except:
                        pass
                
                error_msg = str(e).lower()
                if attempt == max_retries - 1:
                    # Final attempt failed - log detailed error info
                    print(f"[DB ERROR] All {max_retries} connection attempts failed. Last error: {e}")
                    raise
                
                if any(keyword in error_msg for keyword in ["database is locked", "busy", "cannot commit"]):
                    # Intelligent backoff: exponential with jitter and backpressure
                    delay = min(base_delay * (2 ** attempt) + random.uniform(0, 0.5), max_delay)
                    print(f"[DB RETRY] Attempt {attempt + 1}/{max_retries} failed ({error_msg[:50]}...), retrying in {delay:.2f}s")
                    time.sleep(delay)
                    continue
                else:
                    # Non-recoverable error
                    print(f"[DB ERROR] Non-recoverable database error: {e}")
                    raise
            except Exception as e:
                if conn:
                    try:
                        conn.close()
                    except:
                        pass
                print(f"[DB ERROR] Unexpected database error: {e}")
                raise
    
    def execute_with_retry(self, query: str, params: tuple = (), fetch_one: bool = False, fetch_all: bool = False):
        """Execute database query with enhanced retry, connection management and transaction handling"""
        with self._lock:
            with self.get_connection_context() as conn:
                cursor = conn.cursor()
                
                # Begin explicit transaction for better consistency
                if not query.strip().upper().startswith('SELECT'):
                    cursor.execute("BEGIN IMMEDIATE")
                
                try:
                    cursor.execute(query, params)
                    
                    if fetch_one:
                        result = cursor.fetchone()
                    elif fetch_all:
                        result = cursor.fetchall()
                    else:
                        result = cursor.rowcount
                    
                    # Commit transaction if we started one
                    if not query.strip().upper().startswith('SELECT'):
                        cursor.execute("COMMIT")
                    
                    return result
                    
                except Exception as e:
                    # Rollback on error if we have a transaction
                    if not query.strip().upper().startswith('SELECT'):
                        try:
                            cursor.execute("ROLLBACK")
                        except:
                            pass  # Rollback may fail if connection is broken
                    raise
    
    def init_database(self):
        """Initialize database tables"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        # Users table - stores user unique IDs and enhanced device metadata
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT UNIQUE NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_seen TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                user_agent TEXT,
                ip_address TEXT,
                browser_name TEXT,
                browser_version TEXT,
                device_name TEXT,
                os_name TEXT,
                os_arch TEXT,
                language TEXT,
                timezone TEXT,
                screen_resolution TEXT,
                color_depth INTEGER
            )
        """)
        
        # Add new columns to existing users table if they don't exist
        new_columns = [
            ('browser_name', 'TEXT'),
            ('browser_version', 'TEXT'),
            ('device_name', 'TEXT'),
            ('os_name', 'TEXT'),
            ('os_arch', 'TEXT'),
            ('language', 'TEXT'),
            ('timezone', 'TEXT'),
            ('screen_resolution', 'TEXT'),
            ('color_depth', 'INTEGER')
        ]
        
        for column_name, column_type in new_columns:
            try:
                cursor.execute(f"ALTER TABLE users ADD COLUMN {column_name} {column_type}")
            except sqlite3.OperationalError as e:
                if "duplicate column name" not in str(e).lower():
                    print(f"Warning: Could not add column {column_name}: {e}")
        
        # Activation keys table - stores activation keys and their status
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS activation_keys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                activation_key TEXT UNIQUE NOT NULL,
                status TEXT DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                activated_at TIMESTAMP NULL,
                expires_at TIMESTAMP NULL,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        """)
        
        # Key requests table - stores requests for activation keys with context
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS key_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                requested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                processed BOOLEAN DEFAULT FALSE,
                processed_at TIMESTAMP NULL,
                request_context TEXT,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        """)
        
        # Add request_context column to existing key_requests table if it doesn't exist
        try:
            cursor.execute("ALTER TABLE key_requests ADD COLUMN request_context TEXT")
        except sqlite3.OperationalError as e:
            if "duplicate column name" not in str(e).lower():
                print(f"Warning: Could not add request_context column: {e}")
        
        # Activity log for tracking usage
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS activity_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                action TEXT NOT NULL,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                details TEXT,
                FOREIGN KEY (user_id) REFERENCES users (user_id)
            )
        """)
        
        conn.commit()
        conn.close()
    
    def generate_user_id(self) -> str:
        """Generate unique user ID"""
        return str(uuid.uuid4())
    
    def generate_activation_key(self) -> str:
        """Generate secure activation key"""
        # Generate a 32-character key
        return secrets.token_hex(16).upper()
    
    def register_user(self, user_id: str, user_agent: str = "", ip_address: str = "", 
                     device_info: Optional[Dict] = None) -> bool:
        """Register a new user with enhanced device information"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Extract device info or use defaults
            if device_info:
                browser_name = device_info.get('browser_name', '')
                browser_version = device_info.get('browser_version', '')
                device_name = device_info.get('device_name', '')
                os_name = device_info.get('os_name', '')
                os_arch = device_info.get('os_arch', '')
                language = device_info.get('language', '')
                timezone = device_info.get('timezone', '')
                screen_resolution = device_info.get('screen_resolution', '')
                color_depth = device_info.get('color_depth', 0)
            else:
                browser_name = browser_version = device_name = os_name = ''
                os_arch = language = timezone = screen_resolution = ''
                color_depth = 0
            
            cursor.execute("""
                INSERT INTO users (user_id, user_agent, ip_address, browser_name, 
                                 browser_version, device_name, os_name, os_arch, 
                                 language, timezone, screen_resolution, color_depth) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (user_id, user_agent, ip_address, browser_name, browser_version, 
                  device_name, os_name, os_arch, language, timezone, 
                  screen_resolution, color_depth))
            
            conn.commit()
            conn.close()
            
            # Log the registration with device info (after transaction commit)
            device_summary = f"{device_name} - {browser_name} on {os_name}" if device_info else "Basic info"
            self.log_activity(user_id, "user_registered", 
                            f"New user registered: {device_summary}")
            
            return True
        except sqlite3.IntegrityError:
            # User already exists - update their info if device_info is provided
            if device_info:
                self.update_user_device_info(user_id, device_info, ip_address)
            return False
    
    def update_user_device_info(self, user_id: str, device_info: dict, ip_address: str = ""):
        """Update user device information"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            cursor.execute("""
                UPDATE users SET 
                    browser_name = ?, browser_version = ?, device_name = ?, 
                    os_name = ?, os_arch = ?, language = ?, timezone = ?, 
                    screen_resolution = ?, color_depth = ?, last_seen = CURRENT_TIMESTAMP,
                    ip_address = CASE WHEN ? != '' THEN ? ELSE ip_address END
                WHERE user_id = ?
            """, (device_info.get('browser_name', ''), device_info.get('browser_version', ''),
                  device_info.get('device_name', ''), device_info.get('os_name', ''),
                  device_info.get('os_arch', ''), device_info.get('language', ''),
                  device_info.get('timezone', ''), device_info.get('screen_resolution', ''),
                  device_info.get('color_depth', 0), ip_address, ip_address, user_id))
            
            conn.commit()
            conn.close()
        except Exception as e:
            print(f"Error updating user device info: {e}")
    
    def get_user(self, user_id: str) -> Optional[Dict]:
        """Get user information"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        cursor.execute("SELECT * FROM users WHERE user_id = ?", (user_id,))
        row = cursor.fetchone()
        conn.close()
        
        if row:
            return dict(row)
        return None
    
    def request_activation_key(self, user_id: str, request_context: Optional[Dict] = None) -> bool:
        """Request an activation key for a user with context information"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Check if user exists
            if not self.get_user(user_id):
                return False
            
            # Check if there's already a pending request
            cursor.execute("""
                SELECT id FROM key_requests 
                WHERE user_id = ? AND processed = FALSE
            """, (user_id,))
            
            if cursor.fetchone():
                conn.close()
                return False  # Already has pending request
            
            # Prepare context information
            context_json = json.dumps(request_context) if request_context else None
            
            # Create new request with context
            cursor.execute("""
                INSERT INTO key_requests (user_id, request_context) VALUES (?, ?)
            """, (user_id, context_json))
            
            conn.commit()
            conn.close()
            
            # Log the request with context (after transaction commit)
            context_summary = ""
            if request_context:
                device_name = request_context.get('device_name', 'Unknown device')
                browser_name = request_context.get('browser_name', 'Unknown browser')
                context_summary = f" from {device_name} using {browser_name}"
            
            self.log_activity(user_id, "key_requested", f"User requested activation key{context_summary}")
            
            return True
        except Exception as e:
            print(f"Error requesting activation key: {e}")
            return False

    def request_and_generate_key(self, user_id: str, request_context: Optional[Dict] = None) -> Optional[str]:
        """Request and automatically generate an activation key for a user"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Check if user exists, if not create them
            if not self.get_user(user_id):
                # Register the user with available context info
                device_info = request_context or {}
                if not self.register_user(user_id, device_info=device_info):
                    return None
            
            # Check if user already has an active key
            access_info = self.check_user_access(user_id)
            if access_info.get("has_access"):
                return None  # User already has active access
            
            # Check if user already has a pending (unexpired) key
            cursor.execute("""
                SELECT activation_key FROM activation_keys 
                WHERE user_id = ? AND status = 'pending' AND expires_at > CURRENT_TIMESTAMP
                ORDER BY created_at DESC LIMIT 1
            """, (user_id,))
            
            existing_pending = cursor.fetchone()
            if existing_pending:
                return existing_pending[0]  # Return existing pending key
            
            # Check if there's already a pending request
            cursor.execute("""
                SELECT id FROM key_requests 
                WHERE user_id = ? AND processed = FALSE
            """, (user_id,))
            
            existing_request = cursor.fetchone()
            
            # Generate key
            activation_key = self.generate_activation_key()
            expires_at = datetime.now() + timedelta(days=30)  # 1 month expiration
            
            # Insert activation key
            cursor.execute("""
                INSERT INTO activation_keys (user_id, activation_key, expires_at)
                VALUES (?, ?, ?)
            """, (user_id, activation_key, expires_at))
            
            # Prepare context information
            context_json = json.dumps(request_context) if request_context else None
            
            # Create or update request record
            if not existing_request:
                cursor.execute("""
                    INSERT INTO key_requests (user_id, request_context, processed, processed_at) 
                    VALUES (?, ?, TRUE, CURRENT_TIMESTAMP)
                """, (user_id, context_json))
            else:
                # Mark existing request as processed
                cursor.execute("""
                    UPDATE key_requests 
                    SET processed = TRUE, processed_at = CURRENT_TIMESTAMP
                    WHERE user_id = ? AND processed = FALSE
                """, (user_id,))
            
            conn.commit()
            conn.close()
            
            # Log the automatic key generation (after transaction commit)
            context_summary = ""
            if request_context:
                device_name = request_context.get('device_name', 'Unknown device')
                browser_name = request_context.get('browser_name', 'Unknown browser')
                context_summary = f" from {device_name} using {browser_name}"
            
            self.log_activity(user_id, "key_auto_generated", f"Activation key automatically generated{context_summary}: {activation_key}")
            
            return activation_key
            
        except Exception as e:
            print(f"Error requesting and generating activation key: {e}")
            return None
    
    def generate_key_for_user(self, user_id: str) -> Optional[str]:
        """Generate and assign activation key to user"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Generate key
            activation_key = self.generate_activation_key()
            expires_at = datetime.now() + timedelta(days=30)  # 1 month expiration
            
            # Insert activation key
            cursor.execute("""
                INSERT INTO activation_keys (user_id, activation_key, expires_at)
                VALUES (?, ?, ?)
            """, (user_id, activation_key, expires_at))
            
            # Mark any pending requests as processed
            cursor.execute("""
                UPDATE key_requests 
                SET processed = TRUE, processed_at = CURRENT_TIMESTAMP
                WHERE user_id = ? AND processed = FALSE
            """, (user_id,))
            
            conn.commit()
            conn.close()
            
            # Log the key generation (after transaction commit)
            self.log_activity(user_id, "key_generated", f"Activation key generated: {activation_key}")
            
            return activation_key
        except Exception as e:
            print(f"Error generating activation key: {e}")
            return None
    
    def activate_key(self, user_id: str, activation_key: str) -> bool:
        """Activate a key for a user"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Check if key exists and is valid
            cursor.execute("""
                SELECT id, status, expires_at FROM activation_keys 
                WHERE user_id = ? AND activation_key = ?
            """, (user_id, activation_key))
            
            row = cursor.fetchone()
            if not row:
                conn.close()
                return False  # Key not found
            
            # Check if key is expired
            expires_at = datetime.fromisoformat(row['expires_at'])
            if datetime.now() > expires_at:
                conn.close()
                return False  # Key expired
            
            # Activate the key
            cursor.execute("""
                UPDATE activation_keys 
                SET status = 'active', activated_at = CURRENT_TIMESTAMP
                WHERE user_id = ? AND activation_key = ?
            """, (user_id, activation_key))
            
            conn.commit()
            conn.close()
            
            # Log the activation (after transaction commit)
            self.log_activity(user_id, "key_activated", f"Activation key activated: {activation_key}")
            
            return True
        except Exception as e:
            print(f"Error activating key: {e}")
            return False
    
    def check_user_access(self, user_id: str) -> Dict:
        """Check if user has valid access"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        # Get the most recent active key
        cursor.execute("""
            SELECT activation_key, status, activated_at, expires_at 
            FROM activation_keys 
            WHERE user_id = ? AND status = 'active'
            ORDER BY activated_at DESC 
            LIMIT 1
        """, (user_id,))
        
        row = cursor.fetchone()
        conn.close()
        
        if not row:
            return {
                "has_access": False,
                "reason": "no_active_key",
                "key": None,
                "expires_at": None
            }
        
        # Check if key is expired
        expires_at = datetime.fromisoformat(row['expires_at'])
        if datetime.now() > expires_at:
            # Mark key as expired
            self.expire_key(user_id, row['activation_key'])
            return {
                "has_access": False,
                "reason": "key_expired",
                "key": row['activation_key'],
                "expires_at": expires_at.isoformat()
            }
        
        return {
            "has_access": True,
            "reason": "valid_key",
            "key": row['activation_key'],
            "expires_at": expires_at.isoformat()
        }
    
    def expire_key(self, user_id: str, activation_key: str):
        """Mark a key as expired"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        cursor.execute("""
            UPDATE activation_keys 
            SET status = 'expired'
            WHERE user_id = ? AND activation_key = ?
        """, (user_id, activation_key))
        
        conn.commit()
        conn.close()
        
        # Log the expiration (after transaction commit)
        self.log_activity(user_id, "key_expired", f"Key expired: {activation_key}")
    
    def get_pending_requests(self) -> List[Dict]:
        """Get all pending key requests with enhanced user info for admin dashboard"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT kr.*, u.created_at as user_created_at, u.last_seen, u.user_agent,
                   u.browser_name, u.browser_version, u.device_name, u.os_name, u.os_arch,
                   u.language, u.timezone, u.screen_resolution, u.color_depth
            FROM key_requests kr
            JOIN users u ON kr.user_id = u.user_id
            WHERE kr.processed = FALSE
            ORDER BY kr.requested_at DESC
        """)
        
        rows = cursor.fetchall()
        conn.close()
        
        # Parse request context for each row
        results = []
        for row in rows:
            row_dict = dict(row)
            if row_dict.get('request_context'):
                try:
                    context = json.loads(row_dict['request_context'])
                    row_dict['request_context_parsed'] = context
                except json.JSONDecodeError:
                    row_dict['request_context_parsed'] = {}
            else:
                row_dict['request_context_parsed'] = {}
            results.append(row_dict)
        
        return results

    def get_recent_key_generations(self, limit: int = 50) -> List[Dict]:
        """Get recent automatic key generations with enhanced user info for admin dashboard"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT ak.*, kr.request_context, kr.requested_at, kr.processed_at,
                   u.created_at as user_created_at, u.last_seen, u.user_agent,
                   u.browser_name, u.browser_version, u.device_name, u.os_name, u.os_arch,
                   u.language, u.timezone, u.screen_resolution, u.color_depth,
                   al.timestamp as generation_timestamp, al.details as generation_details
            FROM activation_keys ak
            JOIN users u ON ak.user_id = u.user_id
            LEFT JOIN key_requests kr ON ak.user_id = kr.user_id AND kr.processed = TRUE
            LEFT JOIN activity_log al ON ak.user_id = al.user_id 
                AND al.action = 'key_auto_generated' 
                AND al.details LIKE '%' || ak.activation_key || '%'
            WHERE ak.created_at >= datetime('now', '-7 days')
            ORDER BY ak.created_at DESC
            LIMIT ?
        """, (limit,))
        
        rows = cursor.fetchall()
        conn.close()
        
        # Parse request context and organize data
        results = []
        for row in rows:
            row_dict = dict(row)
            
            # Parse request context if available
            if row_dict.get('request_context'):
                try:
                    context = json.loads(row_dict['request_context'])
                    row_dict['request_context_parsed'] = context
                except json.JSONDecodeError:
                    row_dict['request_context_parsed'] = {}
            else:
                row_dict['request_context_parsed'] = {}
            
            # Format generation details
            if row_dict.get('generation_details'):
                row_dict['is_auto_generated'] = 'key_auto_generated' in str(row_dict.get('generation_details', ''))
            else:
                row_dict['is_auto_generated'] = False
                
            results.append(row_dict)
        
        return results
    
    def get_all_users_with_keys(self) -> List[Dict]:
        """Get all users with enhanced device info and activation keys for admin dashboard"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT u.user_id, u.created_at, u.last_seen, u.user_agent, u.browser_name, 
                   u.browser_version, u.device_name, u.os_name, u.os_arch, u.language, 
                   u.timezone, u.screen_resolution, u.color_depth,
                   ak.activation_key, ak.status, ak.activated_at, ak.expires_at
            FROM users u
            LEFT JOIN activation_keys ak ON u.user_id = ak.user_id
            ORDER BY u.created_at DESC
        """)
        
        rows = cursor.fetchall()
        conn.close()
        
        return [dict(row) for row in rows]
    
    def log_activity(self, user_id: str, action: str, details: str = ""):
        """Log user activity"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            cursor.execute("""
                INSERT INTO activity_log (user_id, action, details)
                VALUES (?, ?, ?)
            """, (user_id, action, details))
            
            conn.commit()
            conn.close()
        except Exception as e:
            print(f"Error logging activity: {e}")
    
    def update_user_last_seen(self, user_id: str):
        """Update user's last seen timestamp"""
        conn = self.get_connection()
        cursor = conn.cursor()
        
        cursor.execute("""
            UPDATE users 
            SET last_seen = CURRENT_TIMESTAMP
            WHERE user_id = ?
        """, (user_id,))
        
        conn.commit()
        conn.close()
    
    def update_user_status(self, user_id: str, status: str) -> bool:
        """Update user status by updating their activation keys status"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Update activation keys status for the user
            cursor.execute("""
                UPDATE activation_keys 
                SET status = ?
                WHERE user_id = ?
            """, (status, user_id))
            
            # If setting to expired, also update expires_at to current time
            if status == 'expired':
                cursor.execute("""
                    UPDATE activation_keys 
                    SET expires_at = CURRENT_TIMESTAMP
                    WHERE user_id = ?
                """, (user_id,))
            
            conn.commit()
            affected_rows = cursor.rowcount
            conn.close()
            
            # Log the status change
            self.log_activity(user_id, "status_updated", f"Status changed to {status}")
            
            return affected_rows > 0
        except Exception as e:
            print(f"Error updating user status: {e}")
            return False
    
    def delete_user_and_keys(self, user_id: str) -> bool:
        """Delete user and all their activation keys"""
        try:
            conn = self.get_connection()
            cursor = conn.cursor()
            
            # Delete activation keys first (foreign key constraint)
            cursor.execute("DELETE FROM activation_keys WHERE user_id = ?", (user_id,))
            
            # Delete key requests
            cursor.execute("DELETE FROM key_requests WHERE user_id = ?", (user_id,))
            
            # Delete activity logs
            cursor.execute("DELETE FROM activity_log WHERE user_id = ?", (user_id,))
            
            # Delete user
            cursor.execute("DELETE FROM users WHERE user_id = ?", (user_id,))
            
            conn.commit()
            affected_rows = cursor.rowcount
            conn.close()
            
            # Log the deletion (this will fail if user is already deleted, but that's fine)
            try:
                self.log_activity(user_id, "user_deleted", f"User and all keys deleted")
            except:
                pass  # User already deleted, can't log
            
            return affected_rows > 0
        except Exception as e:
            print(f"Error deleting user: {e}")
            return False

# Global database instance
db = SubscriptionDatabase()