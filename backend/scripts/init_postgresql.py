#!/usr/bin/env python3
"""
PostgreSQL Database Initialization Script

This script creates the PostgreSQL database and applies schema migrations.
Run this script before starting the application with PostgreSQL for the first time.

Usage:
    python init_postgresql.py
"""

import os
import sys
import psycopg2
from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT
import time
from app.core.config import get_settings
from apply_migrations import run_migrations

def create_postgresql_database():
    """
    Create the PostgreSQL database if it doesn't exist.
    """
    settings = get_settings()
    
    if settings.DB_TYPE.lower() != "postgresql":
        print("Warning: DB_TYPE is not set to 'postgresql' in your .env file.")
        choice = input("Do you want to proceed with PostgreSQL initialization anyway? (y/n): ")
        if choice.lower() != 'y':
            print("Aborting initialization.")
            return False
    
    print(f"Creating PostgreSQL database '{settings.POSTGRES_DB}'...")
    
    try:
        # Connect to PostgreSQL server
        conn = psycopg2.connect(
            host=settings.POSTGRES_SERVER,
            port=settings.POSTGRES_PORT,
            user=settings.POSTGRES_USER,
            password=settings.POSTGRES_PASSWORD,
            # Connect to 'postgres' database to create our application database
            dbname="postgres"
        )
        
        conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
        
        cursor = conn.cursor()
        
        # Check if database already exists
        cursor.execute(f"SELECT 1 FROM pg_catalog.pg_database WHERE datname = '{settings.POSTGRES_DB}'")
        exists = cursor.fetchone()
        
        # Create database if it doesn't exist
        if not exists:
            cursor.execute(f"CREATE DATABASE {settings.POSTGRES_DB}")
            print(f"Database '{settings.POSTGRES_DB}' created successfully")
        else:
            print(f"Database '{settings.POSTGRES_DB}' already exists")
        
        # Create schema if specified
        if settings.POSTGRES_SCHEMA:
            # Connect to the application database
            cursor.close()
            conn.close()
            
            conn = psycopg2.connect(
                host=settings.POSTGRES_SERVER,
                port=settings.POSTGRES_PORT,
                user=settings.POSTGRES_USER,
                password=settings.POSTGRES_PASSWORD,
                dbname=settings.POSTGRES_DB
            )
            conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT)
            cursor = conn.cursor()
            
            # Check if schema exists
            cursor.execute(f"SELECT 1 FROM information_schema.schemata WHERE schema_name = '{settings.POSTGRES_SCHEMA}'")
            schema_exists = cursor.fetchone()
            
            if not schema_exists:
                cursor.execute(f"CREATE SCHEMA {settings.POSTGRES_SCHEMA}")
                print(f"Schema '{settings.POSTGRES_SCHEMA}' created successfully")
            else:
                print(f"Schema '{settings.POSTGRES_SCHEMA}' already exists")
        
        cursor.close()
        conn.close()
        
        return True
    except Exception as e:
        print(f"Error creating PostgreSQL database: {e}")
        return False

if __name__ == "__main__":
    try:
        print("---------------------------------------------")
        print("Mobi PostgreSQL Database Initialization")
        print("---------------------------------------------")
        
        if create_postgresql_database():
            # Wait a moment to ensure the database is ready
            time.sleep(1)
            
            # Apply migrations
            print("\nApplying database migrations...")
            if run_migrations():
                print("\nPostgreSQL database initialized successfully!")
                print("\nMake sure your .env file has:")
                print("DB_TYPE=postgresql")
                print(f"POSTGRES_USER={get_settings().POSTGRES_USER}")
                print(f"POSTGRES_PASSWORD=<your-password>")
                print(f"POSTGRES_SERVER={get_settings().POSTGRES_SERVER}")
                print(f"POSTGRES_PORT={get_settings().POSTGRES_PORT}")
                print(f"POSTGRES_DB={get_settings().POSTGRES_DB}")
            else:
                print("\nFailed to apply migrations. Database structure may be incomplete.")
        else:
            print("\nFailed to initialize PostgreSQL database.")
    except Exception as e:
        print(f"\nUnexpected error: {e}")
        sys.exit(1) 