import os
import socket
import logging
from celery import Celery
from celery.signals import worker_process_init, worker_init
from ...core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

celery_app = Celery(
    "tasks",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
    include=['app.services.task_queue.tasks', 'app.services.task_queue.gpu_sam_tasks']
)

# Optional configuration, see: https://docs.celeryq.dev/en/stable/userguide/configuration.html
celery_app.conf.update(
    task_track_started=True,
    result_expires=3600, # Keep results for 1 hour
    broker_connection_retry_on_startup=True,
    # Add these settings to fix Windows issues
    enable_utc=True,
    timezone='UTC',
    accept_content=['json'],
    task_serializer='json',
    result_serializer='json',

    # Define queues
    task_queues={
        'celery': { # Default queue
            'exchange': 'celery',
            'routing_key': 'celery',
        },
        'gpu_sam_queue': {
            'exchange': 'gpu_sam_queue',
            'routing_key': 'gpu_sam_queue',
        }
    },
    task_default_queue='celery', # Default queue for tasks not explicitly routed

    # Route SAM GPU tasks to the dedicated queue
    task_routes={
        'gpu_sam_tasks.*': {'queue': 'gpu_sam_queue'},
    }
)

# Signal handlers
@worker_process_init.connect
def worker_process_init_handler(**kwargs):
    """
    Runs when a worker process starts.
    We set an environment variable to help detect when we're running in a Celery worker.
    """
    os.environ['CELERY_WORKER_PROCESS'] = '1'
    logger.info(f"Celery worker process {os.getpid()} initialized.")

@worker_init.connect
def worker_init_handler(**kwargs):
    """Runs when a worker starts."""
    hostname = socket.gethostname()
    logger.info(f"Celery worker initialized on {hostname}")

# Optional: Autodiscover tasks
# celery_app.autodiscover_tasks(["app.services.task_queue.tasks"]) 