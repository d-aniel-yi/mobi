import asyncio
import argparse
import os
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.services.scale_detection_service import ScaleDetectionService
from app.core.config import get_settings


async def test_scale_detection(image_path: str = None):
    """
    Test the scale detection service with a sample image or all images.
    
    Args:
        image_path: Optional path to a specific image to test. If None, tests all images.
    """
    # Initialize service
    service = ScaleDetectionService()
    
    # Get database session
    db = SessionLocal()
    
    try:
        if image_path:
            # Test on a specific image
            if not os.path.exists(image_path):
                print(f"Error: Image not found at {image_path}")
                return
                
            # Process image
            print(f"Processing image: {image_path}")
            scale_data = await service._process_image(image_path)
            
            if scale_data:
                print(f"Scale detected: {scale_data['pixels']} pixels = {scale_data['value']} {scale_data['unit']}")
            else:
                print("No scale detected in image.")
        else:
            # Test with all images in the database
            print("Running scale detection service on all images without scale...")
            result = await service.process(db)
            print(f"Service processed {result['processed']} images, successfully set scale for {result['successful']} images.")
    except Exception as e:
        print(f"Error testing scale detection: {e}")
    finally:
        db.close()


def main():
    """
    Command-line utility to test scale detection.
    """
    parser = argparse.ArgumentParser(description="Test scale detection service")
    parser.add_argument("--image", help="Path to a specific image to test", default=None)
    
    args = parser.parse_args()
    
    # Run the async function
    asyncio.run(test_scale_detection(args.image))


if __name__ == "__main__":
    main() 