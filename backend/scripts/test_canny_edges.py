import cv2
import argparse
import os
import numpy as np # OpenCV depends on numpy

def test_canny(image_path, low_threshold=50, high_threshold=150, output_path=None):
    """
    Loads an image, applies Canny edge detection, and displays/saves the result.

    Args:
        image_path (str): Path to the input image.
        low_threshold (int): Lower threshold for Canny.
        high_threshold (int): Higher threshold for Canny.
        output_path (str, optional): Path to save the edge map image.
                                     If None, displays the image instead.
    """
    # --- Input Validation ---
    if not os.path.exists(image_path):
        print(f"Error: Input image not found at '{image_path}'")
        return

    # --- Load Image ---
    try:
        image = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)
        if image is None:
            print(f"Error: Could not load image from '{image_path}'. Check file format/integrity.")
            return
        print(f"Image loaded successfully: {image_path} (Shape: {image.shape})")
    except Exception as e:
        print(f"Error loading image '{image_path}': {e}")
        return

    # --- Apply Gaussian Blur (Denoise) ---
    print("Applying Gaussian Blur (5x5 kernel)...")
    blurred_image = cv2.GaussianBlur(image, (5, 5), 0)

    # --- Apply Canny Edge Detection ---
    print(f"Applying Canny with thresholds: Low={low_threshold}, High={high_threshold}")
    try:
        edges = cv2.Canny(blurred_image, low_threshold, high_threshold)
        print(f"Canny edge detection completed. Edge map shape: {edges.shape}")
    except Exception as e:
        print(f"Error applying Canny edge detection: {e}")
        return

    # --- Output ---
    if output_path:
        try:
            # Ensure output directory exists
            output_dir = os.path.dirname(output_path)
            if output_dir and not os.path.exists(output_dir):
                os.makedirs(output_dir, exist_ok=True)
                print(f"Created output directory: {output_dir}")

            cv2.imwrite(output_path, edges)
            print(f"Edge map saved successfully to: {output_path}")
        except Exception as e:
            print(f"Error saving edge map to '{output_path}': {e}")
    else:
        print("Displaying original (grayscale) and edge map images. Press any key to close.")
        # Display side-by-side if possible, otherwise separate windows
        cv2.imshow('Original Grayscale', image)
        cv2.imshow('Canny Edges', edges)
        cv2.waitKey(0)
        cv2.destroyAllWindows()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test Canny edge detection on an image.")
    parser.add_argument("image_path", help="Path to the input image file.")
    parser.add_argument("--low", type=int, default=50, help="Lower threshold for Canny (default: 50).")
    parser.add_argument("--high", type=int, default=150, help="Higher threshold for Canny (default: 150).")
    parser.add_argument("-o", "--output", help="Optional path to save the resulting edge map image instead of displaying it.")

    args = parser.parse_args()

    test_canny(args.image_path, args.low, args.high, args.output) 