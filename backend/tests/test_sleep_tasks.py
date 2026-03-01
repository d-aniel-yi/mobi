import requests
import os
import json
import sys
import time

# --- Configuration ---
BACKEND_URL = "http://localhost:8000"
TASKS_ENDPOINT = f"{BACKEND_URL}/api/tasks"
# If your tasks endpoint requires authentication:
LOGIN_ENDPOINT = f"{BACKEND_URL}/api/v1/auth/token"
USERNAME = os.getenv("TEST_USERNAME")
PASSWORD = os.getenv("TEST_PASSWORD")

NUM_TASKS = 5
SLEEP_DURATION = 5
# ---------------------

def run_test():
    if not USERNAME or not PASSWORD:
        print("ERROR: Please set TEST_USERNAME and TEST_PASSWORD environment variables.")
        sys.exit(1)

    session = requests.Session()
    access_token = None

    # --- Login Section (Enabled) ---
    print(f"Attempting login as {USERNAME}...")
    try:
        login_data = {"username": USERNAME, "password": PASSWORD}
        # --- TEMPORARY DEBUG PRINTS --- 
        print(f"DEBUG: Script using Username: '{USERNAME}'")
        # print(f"DEBUG: Script using Password: '{PASSWORD}'") # Uncomment cautiously for debug
        # --- END DEBUG PRINTS ---
        response = session.post(LOGIN_ENDPOINT, data=login_data)
        response.raise_for_status() # Raise exception for bad status codes
        access_token = response.json().get("access_token")
        if not access_token:
            print("ERROR: Login successful but no access token received.")
            sys.exit(1)
        print("Login successful.")
        # Add token to session headers for subsequent requests
        session.headers.update({"Authorization": f"Bearer {access_token}"})
    except requests.exceptions.RequestException as e:
        print(f"ERROR: Login failed: {e}")
        if hasattr(e, 'response') and e.response is not None:
            try:
                print(f"Response body: {e.response.json()}")
            except json.JSONDecodeError:
                print(f"Response body: {e.response.text}")
        sys.exit(1)
    # ---------------------------

    print(f"Submitting {NUM_TASKS} sleep tasks ({SLEEP_DURATION}s each)...")
    task_ids = []

    for i in range(NUM_TASKS):
        task_payload = {
            "task_type": "sleep", # IMPORTANT: Needs to be registered in TASK_MAPPING
            "image_ids": [], # Not needed for sleep, but required by schema
            "params": {"duration": SLEEP_DURATION}
        }
        try:
            # This POST request will now include the Authorization header
            response = session.post(TASKS_ENDPOINT, json=task_payload)
            response.raise_for_status()
            task_info = response.json()
            task_id = task_info.get("task_id")
            task_ids.append(task_id)
            print(f"  Submitted task {i+1}: {task_id}")
            time.sleep(0.05) # Small delay between submissions

        except requests.exceptions.RequestException as e:
            print(f"ERROR: Failed to submit task {i+1}: {e}")
            if hasattr(e, 'response') and e.response is not None:
                try:
                    print(f"Response body: {e.response.json()}")
                except json.JSONDecodeError:
                    print(f"Response body: {e.response.text}")
            # Continue submitting others if one fails? Or exit?
        except Exception as e:
             print(f"ERROR: Unexpected error submitting task {i+1}: {e}")

    print("\nAll tasks submitted.")
    print("Monitor the Celery worker logs.")
    print("Expected behavior: 'Sleeping...' messages appear quickly,")
    print(f"followed by 'Awake!' messages appearing about {SLEEP_DURATION}s later, also quickly.")
    print("\nTask IDs submitted:")
    for tid in task_ids:
        print(f"- {tid}")

if __name__ == "__main__":
    # IMPORTANT: Register the task in the router mapping!
    print("Reminder: Ensure 'sleep': sleep_task is added to TASK_MAPPING in backend/app/routers/tasks.py")
    run_test() 