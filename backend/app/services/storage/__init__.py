"""
Storage module for handling file system operations, uploads, and thumbnails.
This module is part of the service decomposition effort.
"""
from .upload_handler import UploadHandler
from .thumbnail import ThumbnailGenerator

__all__ = ['UploadHandler', 'ThumbnailGenerator'] 