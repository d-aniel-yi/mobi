#!/bin/bash

# Set Python's multiprocessing start method to spawn to avoid CUDA fork issues
export PYTHONPATH=${PYTHONPATH}:$(pwd)
export PYTHONMP_START="spawn"

# Start Celery workers with correct pool settings
celery -A app.services.task_queue.worker worker --loglevel=info --concurrency=4 --pool=prefork 