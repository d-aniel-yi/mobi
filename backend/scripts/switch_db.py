#!/usr/bin/env python3
"""
Database Switching Utility

This script helps switch between SQLite and PostgreSQL databases by updating
the .env file and ensuring the target database is properly initialized.

Usage:
    python switch_db.py [sqlite|postgresql]
"""

import os
import sys
import re
import subprocess
from pathlib import Path

def get_project_root():
    """Get the project root directory"""
    current_file = Path(__file__).resolve()
    return current_file.parent

def update_env_file(db_type):
    """
    Update the DB_TYPE value in the .env file
    
    Args:
        db_type (str): The database type to switch to ('sqlite' or 'postgresql')
    
    Returns:
        bool: True if successful, False otherwise
    """
    env_path = os.path.join(get_project_root(), '.env')
    
    if not os.path.exists(env_path):
        print(f"Error: .env file not found at {env_path}")
        return False
    
    # Read the current .env file
    with open(env_path, 'r') as f:
        env_content = f.read()
    
    # Update the DB_TYPE value
    db_type_pattern = re.compile(r'^DB_TYPE=.*$', re.MULTILINE)
    if db_type_pattern.search(env_content):
        # Replace existing DB_TYPE
        new_env_content = db_type_pattern.sub(f'DB_TYPE={db_type}', env_content)
    else:
        # Add DB_TYPE if it doesn't exist
        new_env_content = env_content + f'\nDB_TYPE={db_type}\n'
    
    # Write the updated content back to the .env file
    with open(env_path, 'w') as f:
        f.write(new_env_content)
    
    return True

def switch_to_sqlite():
    """Switch to SQLite database"""
    print("Switching to SQLite database...")
    
    if update_env_file('sqlite'):
        print("Updated .env file to use SQLite")
        
        # Check if SQLite database exists
        sqlite_db = os.path.join(get_project_root(), 'metrostudio.db')
        if not os.path.exists(sqlite_db):
            print("SQLite database file does not exist. Creating it...")
            try:
                # Apply migrations to create the SQLite database
                subprocess.run([sys.executable, os.path.join(get_project_root(), 'apply_migrations.py')], check=True)
                print("SQLite database created successfully")
            except subprocess.CalledProcessError:
                print("Failed to create SQLite database. Please run 'python apply_migrations.py' manually")
                return False
        
        print("\nSuccessfully switched to SQLite database!")
        return True
    
    return False

def switch_to_postgresql():
    """Switch to PostgreSQL database"""
    print("Switching to PostgreSQL database...")
    
    if update_env_file('postgresql'):
        print("Updated .env file to use PostgreSQL")
        
        # Initialize PostgreSQL database
        print("Checking PostgreSQL database...")
        try:
            # Run the PostgreSQL initialization script
            subprocess.run([sys.executable, os.path.join(get_project_root(), 'init_postgresql.py')], check=True)
            print("\nSuccessfully switched to PostgreSQL database!")
            return True
        except subprocess.CalledProcessError:
            print("Failed to initialize PostgreSQL database")
            print("Please run 'python init_postgresql.py' manually")
            return False
    
    return False

def main():
    """Main function"""
    print("=" * 50)
    print("Mobi Database Switching Utility")
    print("=" * 50)
    
    if len(sys.argv) < 2:
        print("\nUsage: python switch_db.py [sqlite|postgresql]")
        print("\nOptions:")
        print("  sqlite      - Switch to SQLite database (default for development)")
        print("  postgresql  - Switch to PostgreSQL database")
        return
    
    db_type = sys.argv[1].lower()
    
    if db_type == 'sqlite':
        switch_to_sqlite()
    elif db_type == 'postgresql':
        switch_to_postgresql()
    else:
        print(f"Unknown database type: {db_type}")
        print("Supported types: sqlite, postgresql")

if __name__ == "__main__":
    main() 