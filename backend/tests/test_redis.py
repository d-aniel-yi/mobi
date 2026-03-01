import redis
import sys

try:
    # Try to connect to Redis
    r = redis.Redis(host='localhost', port=6379)
    if r.ping():
        print("Successfully connected to Redis!")
        sys.exit(0)
    else:
        print("Connection failed!")
        sys.exit(1)
except Exception as e:
    print(f"Error connecting to Redis: {e}")
    sys.exit(1) 