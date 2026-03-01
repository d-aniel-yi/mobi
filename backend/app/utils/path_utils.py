import re

def normalize_relative_path(path: str) -> str:
    """
    Normalize relative path to ensure consistent format:
    - Use forward slashes only
    - Remove leading/trailing slashes  
    - Clean up multiple consecutive slashes
    - Return empty string for root level
    """
    if not path or not isinstance(path, str):
        return ""
    
    # Convert backslashes to forward slashes
    normalized = path.replace("\\", "/")
    
    # Remove leading slash
    normalized = normalized.lstrip("/")
    
    # Remove trailing slash
    normalized = normalized.rstrip("/")
    
    # Clean up multiple consecutive slashes
    normalized = re.sub(r'/+', '/', normalized)
    
    return normalized 