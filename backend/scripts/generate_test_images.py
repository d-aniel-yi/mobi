import os
from PIL import Image, ImageDraw, ImageFont
import colorsys
import time

# --- Configuration ---
BASE_DIR = "test_images"
COUNTS = [10, 100, 1000]
IMAGE_SIZE = (100, 100)  # Width, Height in pixels
FONT_SIZE = 30
# Use a basic font if available, otherwise Pillow's default
try:
    # Common paths for Arial - adjust if needed or use Pillow's default
    FONT_PATH = "C:/Windows/Fonts/arial.ttf" 
    FONT = ImageFont.truetype(FONT_PATH, FONT_SIZE)
except IOError:
    print(f"Warning: Font not found at {FONT_PATH}. Using Pillow's default font.")
    try:
        FONT = ImageFont.load_default()
    except IOError:
         print("Error: Default font not found either. Cannot add text.")
         FONT = None

# --- Helper Function ---
def generate_image(number, total, size, font):
    """Generates a unique colored image with text."""
    # Generate distinct colors using HSV color space
    hue = number / total
    saturation = 0.8
    value = 0.9
    rgb_float = colorsys.hsv_to_rgb(hue, saturation, value)
    bg_color = tuple(int(c * 255) for c in rgb_float)
    
    # Determine text color (black or white) based on background brightness
    brightness = sum(bg_color) / 3
    text_color = (0, 0, 0) if brightness > 128 else (255, 255, 255)

    # Create image
    img = Image.new('RGB', size, color=bg_color)
    draw = ImageDraw.Draw(img)

    # Add text if font is available
    if font:
        text = str(number)
        # Calculate text position for centering (approximate)
        try: # Newer Pillow versions
             bbox = draw.textbbox((0,0), text, font=font)
             text_width = bbox[2] - bbox[0]
             text_height = bbox[3] - bbox[1]
        except AttributeError: # Older Pillow versions
             text_width, text_height = draw.textsize(text, font=font)
             
        text_x = (size[0] - text_width) / 2
        text_y = (size[1] - text_height) / 2
        draw.text((text_x, text_y), text, fill=text_color, font=font)

    return img

# --- Main Generation Logic ---
if __name__ == "__main__":
    start_time = time.time()
    print(f"Starting test image generation in '{BASE_DIR}'...")

    if not os.path.exists(BASE_DIR):
        os.makedirs(BASE_DIR)
        print(f"Created base directory: '{BASE_DIR}'")

    total_generated = 0
    for count in COUNTS:
        subdir_name = f"{count}_images"
        subdir_path = os.path.join(BASE_DIR, subdir_name)

        if not os.path.exists(subdir_path):
            os.makedirs(subdir_path)
            print(f"\nCreated subdirectory: '{subdir_path}'")
        else:
            print(f"\nDirectory '{subdir_path}' already exists. Skipping creation.")
            # Optional: Add logic here to skip generation if files exist?
            # For now, it will overwrite existing files if run again.
        
        print(f"Generating {count} images in '{subdir_path}'...")
        count_start_time = time.time()
        
        for i in range(1, count + 1):
            img = generate_image(i, count, IMAGE_SIZE, FONT)
            # Pad number for consistent sorting (e.g., 001, 010, 100)
            num_digits = len(str(count))
            filename = f"image_{i:0{num_digits}d}.png" 
            filepath = os.path.join(subdir_path, filename)
            img.save(filepath, "PNG")
            total_generated += 1

            # Print progress indicator occasionally
            if i % (count // 10 if count >= 10 else 1) == 0 or i == count:
                 print(f"  Generated {i}/{count}...", end='\r') # Use '\r' to overwrite line
        
        count_end_time = time.time()
        print(f"\n  Finished generating {count} images in {count_end_time - count_start_time:.2f} seconds.")

    end_time = time.time()
    print(f"\nCompleted generating {total_generated} images total in {end_time - start_time:.2f} seconds.")