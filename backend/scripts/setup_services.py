import os
import sys
import argparse
import asyncio

# Add the current directory to the Python path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app.services.service_manager import service_manager
from apply_migrations import run_migrations
from make_admin import promote_to_admin


async def setup_services(admin_username: str = None):
    """
    Set up the background services system:
    1. Apply database migrations
    2. Promote a user to admin (if specified)
    3. Initialize service manager
    4. Print service status
    
    Args:
        admin_username: Optional username to promote to admin
    """
    # Step 1: Apply migrations
    print("=== Step 1: Applying database migrations ===")
    success = run_migrations()
    if not success:
        print("Failed to apply migrations. Aborting setup.")
        return False
    
    # Step 2: Promote admin (if specified)
    if admin_username:
        print(f"\n=== Step 2: Promoting user '{admin_username}' to admin ===")
        success = promote_to_admin(admin_username)
        if not success:
            print("Failed to promote user to admin. Continuing setup...")
    
    # Step 3: Initialize service manager
    print("\n=== Step 3: Initializing service manager ===")
    try:
        await service_manager.initialize()
        print("Service manager initialized successfully.")
    except Exception as e:
        print(f"Error initializing service manager: {e}")
        return False
    
    # Step 4: Print service status
    print("\n=== Step 4: Registered services ===")
    services = service_manager.get_service_configs()
    if not services:
        print("No services registered.")
    else:
        for service in services:
            status = "ENABLED" if service["enabled"] else "DISABLED"
            print(f"- {service['name']}: {service['description']} [{status}]")
    
    print("\nSetup completed successfully.")
    print("\nTo manage services via the API, use the following endpoints:")
    print("- GET /api/v1/services: List all services")
    print("- PATCH /api/v1/services/{service_name}: Enable/disable a service")
    print("- POST /api/v1/services/run/{service_name}: Run a service immediately")
    
    return True


def main():
    """Command-line utility to set up the background services system."""
    parser = argparse.ArgumentParser(description="Set up the background services system")
    parser.add_argument("--admin", help="Username to promote to admin", default=None)
    
    args = parser.parse_args()
    
    # Run the async function
    success = asyncio.run(setup_services(args.admin))
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main() 