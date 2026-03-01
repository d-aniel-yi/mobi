"""Service layer for background task queue management."""

from .worker import celery_app

__all__ = ['celery_app']
