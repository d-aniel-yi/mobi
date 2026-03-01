"""
This service will handle the logic for exporting labeled data into formats
suitable for machine learning model training (e.g., YOLO, COCO, Pascal VOC).
"""
import io
import os
import zipfile
import random
import logging
import yaml
import json
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import List, Dict, Tuple, Literal
from PIL import Image as PILImage

from sqlalchemy.orm import Session, joinedload

from app.db import models
from app.core.config import get_settings

logger = logging.getLogger(__name__)

def convert_to_yolo_format(box: List[Dict[str, float]], img_width: int, img_height: int) -> Tuple[float, float, float, float]:
    """Converts a bounding box from corner points to YOLO format (center_x, center_y, width, height), normalized."""
    x_coords = [p['x'] for p in box]
    y_coords = [p['y'] for p in box]
    
    x_min, x_max = min(x_coords), max(x_coords)
    y_min, y_max = min(y_coords), max(y_coords)

    dw = 1.0 / img_width
    dh = 1.0 / img_height
    
    x_center = (x_min + x_max) / 2.0
    y_center = (y_min + y_max) / 2.0
    width = x_max - x_min
    height = y_max - y_min

    return (x_center * dw, y_center * dh, width * dw, height * dh)

def convert_to_coco_format(box: List[Dict[str, float]]) -> Tuple[float, float, float, float]:
    """Converts a bounding box from corner points to COCO format (x_min, y_min, width, height)."""
    x_coords = [p['x'] for p in box]
    y_coords = [p['y'] for p in box]
    
    x_min, x_max = min(x_coords), max(x_coords)
    y_min, y_max = min(y_coords), max(y_coords)
    
    width = x_max - x_min
    height = y_max - y_min
    
    return (x_min, y_min, width, height)

def convert_to_pascal_voc_format(box: List[Dict[str, float]]) -> Tuple[int, int, int, int]:
    """Converts a bounding box from corner points to Pascal VOC format (xmin, ymin, xmax, ymax)."""
    x_coords = [p['x'] for p in box]
    y_coords = [p['y'] for p in box]
    
    x_min, x_max = min(x_coords), max(x_coords)
    y_min, y_max = min(y_coords), max(y_coords)
    
    return (int(x_min), int(y_min), int(x_max), int(y_max))

class LabelExportService:
    def __init__(self, db: Session, user: models.User):
        self.db = db
        self.user = user
        self.settings = get_settings()

    def create_yolo_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"]
    ) -> io.BytesIO:
        """
        Creates a YOLO-formatted dataset from the provided images and labels,
        and returns it as a zip archive in memory.
        """
        zip_buffer = io.BytesIO()
        
        class_id_to_index = {cls.id: i for i, cls in enumerate(label_classes)}
        
        image_list = list(images)
        random.shuffle(image_list)
        
        total_images = len(image_list)
        train_end = int(total_images * (split_ratios.get('train', 70) / 100))
        val_end = train_end + int(total_images * (split_ratios.get('val', 20) / 100))
        
        splits = {
            "train": image_list[:train_end],
            "val": image_list[train_end:val_end],
            "test": image_list[val_end:]
        }

        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for split_name, image_split in splits.items():
                if not image_split: continue

                logger.info(f"Processing {len(image_split)} images for the '{split_name}' split.")

                for image in image_split:
                    image_path_on_disk = os.path.join(self.settings.UPLOAD_DIR, image.path)
                    if not os.path.exists(image_path_on_disk):
                        logger.warning(f"Image file not found for {image.original_filename}, skipping.")
                        continue
                    
                    base_filename, _ = os.path.splitext(image.original_filename)
                    
                    img_data_buffer = io.BytesIO()
                    new_extension = ""

                    if image_format == "original":
                        with open(image_path_on_disk, 'rb') as f:
                            img_data_buffer.write(f.read())
                        _, new_extension = os.path.splitext(image.original_filename)
                    else:
                        pil_img = PILImage.open(image_path_on_disk)
                        # Ensure image is in a mode that can be saved as JPEG
                        if image_format.lower() == 'jpeg' and pil_img.mode in ('RGBA', 'P'):
                           pil_img = pil_img.convert('RGB')
                        pil_img.save(img_data_buffer, format=image_format.upper())
                        new_extension = f".{image_format.lower()}"

                    img_data_buffer.seek(0)
                    new_filename = f"{base_filename}{new_extension}"
                    zip_arc_path_img = os.path.join("images", split_name, new_filename)
                    zipf.writestr(zip_arc_path_img, img_data_buffer.getvalue())

                    yolo_labels = []
                    measurements_for_image = [m for m in image.measurements if m.label_class_id in class_id_to_index and m.measurement_type == 'rectangle']
                    
                    for m in measurements_for_image:
                        if len(m.points) == 4:
                            class_index = class_id_to_index.get(m.label_class_id)
                            yolo_box = convert_to_yolo_format(m.points, image.width, image.height)
                            yolo_labels.append(f"{class_index} {' '.join(map(str, yolo_box))}")
                    
                    if yolo_labels:
                        label_filename = f"{base_filename}.txt"
                        zip_arc_path_label = os.path.join("labels", split_name, label_filename)
                        zipf.writestr(zip_arc_path_label, "\n".join(yolo_labels))

            dataset_yaml = {
                "path": "../dataset",
                "train": os.path.join("images", "train"),
                "val": os.path.join("images", "val"),
                "test": os.path.join("images", "test"),
                "names": {i: cls.name for i, cls in enumerate(label_classes)}
            }
            zipf.writestr("dataset.yaml", yaml.dump(dataset_yaml, default_flow_style=False))

        zip_buffer.seek(0)
        return zip_buffer

    # --- Helper geometry functions for polygons ---
    @staticmethod
    def _polygon_bbox(points: List[Dict[str, float]]) -> Tuple[float, float, float, float]:
        xs = [p["x"] for p in points]
        ys = [p["y"] for p in points]
        x_min, x_max = min(xs), max(xs)
        y_min, y_max = min(ys), max(ys)
        return x_min, y_min, x_max - x_min, y_max - y_min

    @staticmethod
    def _polygon_area(points: List[Dict[str, float]]) -> float:
        area = 0.0
        n = len(points)
        if n < 3:
            return 0.0
        for i in range(n):
            x1, y1 = points[i]["x"], points[i]["y"]
            x2, y2 = points[(i + 1) % n]["x"], points[(i + 1) % n]["y"]
            area += x1 * y2 - x2 * y1
        return abs(area) / 2.0

    @staticmethod
    def _normalize_polygon(points: List[Dict[str, float]], w: int, h: int) -> List[float]:
        out: List[float] = []
        if w <= 0 or h <= 0:
            return out
        for p in points:
            nx = max(0.0, min(1.0, p["x"] / float(w)))
            ny = max(0.0, min(1.0, p["y"] / float(h)))
            out.extend([nx, ny])
        # Ensure closedness is not required in YOLO-Seg (most implementations don't repeat first point)
        return out

    def _iter_images_by_split(
        self,
        images: List[models.Image],
        split_ratios: Dict[str, int],
    ) -> Dict[str, List[models.Image]]:
        image_list = list(images)
        random.shuffle(image_list)
        total_images = len(image_list)
        train_end = int(total_images * (split_ratios.get("train", 70) / 100))
        val_end = train_end + int(total_images * (split_ratios.get("val", 20) / 100))
        return {
            "train": image_list[:train_end],
            "val": image_list[train_end:val_end],
            "test": image_list[val_end:],
        }

    def create_yolo_seg_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"],
    ) -> io.BytesIO:
        """YOLO segmentation dataset: per image .txt with class and normalized polygon coords."""
        zip_buffer = io.BytesIO()
        class_id_to_index = {cls.id: i for i, cls in enumerate(label_classes)}
        splits = self._iter_images_by_split(images, split_ratios)

        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for split_name, split_images in splits.items():
                if not split_images:
                    continue
                for image in split_images:
                    image_path_on_disk = os.path.join(self.settings.UPLOAD_DIR, image.path)
                    if not os.path.exists(image_path_on_disk):
                        logger.warning(f"Image file not found for {image.original_filename}, skipping.")
                        continue

                    base_filename, _ = os.path.splitext(image.original_filename)
                    # Write image
                    img_data_buffer = io.BytesIO()
                    new_extension = ""
                    if image_format == "original":
                        with open(image_path_on_disk, 'rb') as f:
                            img_data_buffer.write(f.read())
                        _, new_extension = os.path.splitext(image.original_filename)
                    else:
                        pil_img = PILImage.open(image_path_on_disk)
                        if image_format.lower() == 'jpeg' and pil_img.mode in ('RGBA', 'P'):
                            pil_img = pil_img.convert('RGB')
                        pil_img.save(img_data_buffer, format=image_format.upper())
                        new_extension = f".{image_format.lower()}"
                    img_data_buffer.seek(0)
                    new_filename = f"{base_filename}{new_extension}"
                    zipf.writestr(os.path.join("images", split_name, new_filename), img_data_buffer.getvalue())

                    # Write labels
                    yolo_lines: List[str] = []
                    for m in image.measurements:
                        if m.label_class_id not in class_id_to_index:
                            continue
                        if m.measurement_type not in ("polygon", "edge_polygon"):
                            continue
                        if not m.points or len(m.points) < 3:
                            continue
                        cls_idx = class_id_to_index[m.label_class_id]
                        coords = self._normalize_polygon(m.points, image.width, image.height)
                        if len(coords) >= 6:
                            yolo_lines.append(f"{cls_idx} " + " ".join(map(str, coords)))
                    if yolo_lines:
                        zipf.writestr(os.path.join("labels", split_name, f"{base_filename}.txt"), "\n".join(yolo_lines))

            dataset_yaml = {
                "path": "../dataset",
                "train": os.path.join("images", "train"),
                "val": os.path.join("images", "val"),
                "test": os.path.join("images", "test"),
                "names": {i: cls.name for i, cls in enumerate(label_classes)},
            }
            zipf.writestr("dataset.yaml", yaml.dump(dataset_yaml, default_flow_style=False))

        zip_buffer.seek(0)
        return zip_buffer

    def create_coco_seg_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"],
    ) -> io.BytesIO:
        """COCO segmentation dataset with polygon segmentations."""
        zip_buffer = io.BytesIO()
        class_id_to_index = {cls.id: i for i, cls in enumerate(label_classes)}
        splits = self._iter_images_by_split(images, split_ratios)

        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for split_name, split_images in splits.items():
                if not split_images:
                    continue

                coco_data = {
                    "info": {
                        "description": f"Mobi Export - {split_name.title()} Split (Segmentation)",
                        "version": "1.0",
                        "year": datetime.now().year,
                        "contributor": "Mobi App",
                        "date_created": datetime.now().isoformat(),
                    },
                    "licenses": [],
                    "images": [],
                    "annotations": [],
                    "categories": [],
                }
                for i, cls in enumerate(label_classes):
                    coco_data["categories"].append({"id": i + 1, "name": cls.name, "supercategory": "object"})

                annotation_id = 1

                for image_idx, image in enumerate(split_images):
                    image_path_on_disk = os.path.join(self.settings.UPLOAD_DIR, image.path)
                    if not os.path.exists(image_path_on_disk):
                        logger.warning(f"Image file not found: {image_path_on_disk}")
                        continue

                    base_filename = os.path.splitext(image.original_filename)[0]
                    if image_format == "original":
                        new_filename = image.original_filename
                        with open(image_path_on_disk, 'rb') as f:
                            img_data = f.read()
                    else:
                        ext = "png" if image_format == "png" else "jpg"
                        new_filename = f"{base_filename}.{ext}"
                        with PILImage.open(image_path_on_disk) as pil_img:
                            img_data_buffer = io.BytesIO()
                            pil_img.save(img_data_buffer, format=image_format.upper())
                            img_data = img_data_buffer.getvalue()

                    zipf.writestr(os.path.join("images", split_name, new_filename), img_data)

                    image_id = image_idx + 1
                    coco_data["images"].append({
                        "id": image_id,
                        "width": image.width,
                        "height": image.height,
                        "file_name": new_filename,
                    })

                    for m in image.measurements:
                        if m.label_class_id not in class_id_to_index:
                            continue
                        if m.measurement_type not in ("polygon", "edge_polygon"):
                            continue
                        if not m.points or len(m.points) < 3:
                            continue
                        class_index = class_id_to_index[m.label_class_id]
                        # segmentation in pixels [x1,y1,x2,y2,...]
                        seg: List[float] = []
                        for p in m.points:
                            seg.extend([float(p["x"]), float(p["y"])])
                        bbox = list(self._polygon_bbox(m.points))
                        area = self._polygon_area(m.points)
                        coco_data["annotations"].append({
                            "id": annotation_id,
                            "image_id": image_id,
                            "category_id": class_index + 1,
                            "segmentation": [seg],
                            "bbox": bbox,
                            "area": float(area),
                            "iscrowd": 0,
                        })
                        annotation_id += 1

                annotations_filename = f"annotations/instances_{split_name}.json"
                zipf.writestr(annotations_filename, json.dumps(coco_data, indent=2))

        zip_buffer.seek(0)
        return zip_buffer

    def create_voc_segmentation_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"],
    ) -> io.BytesIO:
        """Pascal VOC-like segmentation dataset: per-image class mask PNGs.
        We output class index per pixel using simple polygon rasterization."""
        from PIL import Image as PILImageMod, ImageDraw

        zip_buffer = io.BytesIO()
        class_id_to_index = {cls.id: i + 1 for i, cls in enumerate(label_classes)}  # 0 reserved for background
        splits = self._iter_images_by_split(images, split_ratios)

        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for split_name, split_images in splits.items():
                if not split_images:
                    continue

                split_filenames: List[str] = []
                for image in split_images:
                    image_path_on_disk = os.path.join(self.settings.UPLOAD_DIR, image.path)
                    if not os.path.exists(image_path_on_disk):
                        logger.warning(f"Image file not found: {image_path_on_disk}")
                        continue

                    base_filename = os.path.splitext(image.original_filename)[0]
                    # Write RGB image (as in VOC JPEGImages)
                    if image_format == "original":
                        with open(image_path_on_disk, 'rb') as f:
                            img_data = f.read()
                        new_filename = image.original_filename
                    else:
                        ext = "png" if image_format == "png" else "jpg"
                        new_filename = f"{base_filename}.{ext}"
                        with PILImage.open(image_path_on_disk) as pil_img:
                            img_buf = io.BytesIO()
                            pil_img.save(img_buf, format=image_format.upper())
                            img_data = img_buf.getvalue()
                    zipf.writestr(os.path.join("JPEGImages", new_filename), img_data)
                    split_filenames.append(base_filename)

                    # Create class mask image (mode=L)
                    mask = PILImageMod.new("L", (image.width, image.height), color=0)
                    draw = ImageDraw.Draw(mask)
                    for m in image.measurements:
                        if m.label_class_id not in class_id_to_index:
                            continue
                        if m.measurement_type not in ("polygon", "edge_polygon"):
                            continue
                        if not m.points or len(m.points) < 3:
                            continue
                        cls_idx = class_id_to_index[m.label_class_id]
                        polygon_xy = [(p["x"], p["y"]) for p in m.points]
                        draw.polygon(polygon_xy, fill=cls_idx)
                    # Save mask
                    mask_buf = io.BytesIO()
                    mask.save(mask_buf, format="PNG")
                    mask_buf.seek(0)
                    zipf.writestr(os.path.join("SegmentationClass", f"{base_filename}.png"), mask_buf.getvalue())

                # Simple split file
                zipf.writestr(f"ImageSets/Main/{split_name}.txt", "\n".join(split_filenames))

        zip_buffer.seek(0)
        return zip_buffer

    def create_sam_labels_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"],
    ) -> io.BytesIO:
        """
        SAM-style labels export. We will export per-image JSON with the following structure:
        {
          "image": {"file_name", "width", "height"},
          "annotations": [
            {"class": <name>, "polygon": [x1,y1,x2,y2,...]} or
            {"class": <name>, "bbox": [x_min,y_min,x_max,y_max]} for rectangles
          ]
        }
        And a top-level classes file mapping index->name for convenience.
        This is a pragmatic export to interop with common SAM finetuning scripts expecting polygon arrays.
        """
        zip_buffer = io.BytesIO()
        class_id_to_index = {cls.id: i for i, cls in enumerate(label_classes)}
        class_index_to_name = {i: cls.name for i, cls in enumerate(label_classes)}
        splits = self._iter_images_by_split(images, split_ratios)

        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            # Write classes mapping
            zipf.writestr("classes.json", json.dumps(class_index_to_name, indent=2))

            for split_name, split_images in splits.items():
                if not split_images:
                    continue
                for image in split_images:
                    image_path_on_disk = os.path.join(self.settings.UPLOAD_DIR, image.path)
                    if not os.path.exists(image_path_on_disk):
                        logger.warning(f"Image file not found for {image.original_filename}, skipping.")
                        continue

                    base_filename, _ = os.path.splitext(image.original_filename)
                    # Write image into images/<split>/
                    img_buf = io.BytesIO()
                    if image_format == "original":
                        with open(image_path_on_disk, 'rb') as f:
                            img_buf.write(f.read())
                        _, new_ext = os.path.splitext(image.original_filename)
                    else:
                        pil_img = PILImage.open(image_path_on_disk)
                        if image_format.lower() == 'jpeg' and pil_img.mode in ('RGBA', 'P'):
                            pil_img = pil_img.convert('RGB')
                        pil_img.save(img_buf, format=image_format.upper())
                        new_ext = f".{image_format.lower()}"
                    img_buf.seek(0)
                    new_filename = f"{base_filename}{new_ext}"
                    zipf.writestr(os.path.join("images", split_name, new_filename), img_buf.getvalue())

                    # Build SAM-style annotations JSON per image
                    annotations: List[Dict[str, object]] = []
                    for m in image.measurements:
                        if m.label_class_id not in class_id_to_index:
                            continue
                        if m.measurement_type in ("polygon", "edge_polygon") and m.points and len(m.points) >= 3:
                            seg: List[float] = []
                            for p in m.points:
                                seg.extend([float(p["x"]), float(p["y"])])
                            annotations.append({
                                "type": "polygon",
                                "class": class_index_to_name[class_id_to_index[m.label_class_id]],
                                "class_index": class_id_to_index[m.label_class_id],
                                "points": seg,
                            })
                        elif m.measurement_type == "rectangle" and m.points and len(m.points) == 4:
                            x_min = min(p['x'] for p in m.points)
                            y_min = min(p['y'] for p in m.points)
                            x_max = max(p['x'] for p in m.points)
                            y_max = max(p['y'] for p in m.points)
                            annotations.append({
                                "type": "bbox",
                                "class": class_index_to_name[class_id_to_index[m.label_class_id]],
                                "class_index": class_id_to_index[m.label_class_id],
                                "bbox": [float(x_min), float(y_min), float(x_max), float(y_max)],
                            })

                    per_image_json = {
                        "image": {
                            "file_name": new_filename,
                            "width": image.width,
                            "height": image.height,
                        },
                        "annotations": annotations,
                    }
                    json_arc = os.path.join("labels", split_name, f"{base_filename}.json")
                    zipf.writestr(json_arc, json.dumps(per_image_json, indent=2))

        zip_buffer.seek(0)
        return zip_buffer

    def create_coco_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"]
    ) -> io.BytesIO:
        """
        Creates a COCO-formatted dataset from the provided images and labels,
        and returns it as a zip archive in memory.
        """
        zip_buffer = io.BytesIO()
        
        class_id_to_index = {cls.id: i for i, cls in enumerate(label_classes)}
        
        image_list = list(images)
        random.shuffle(image_list)
        
        total_images = len(image_list)
        train_end = int(total_images * (split_ratios.get('train', 70) / 100))
        val_end = train_end + int(total_images * (split_ratios.get('val', 20) / 100))
        
        splits = {
            "train": image_list[:train_end],
            "val": image_list[train_end:val_end],
            "test": image_list[val_end:]
        }

        # COCO format requires unique IDs for images and annotations
        annotation_id = 1
        
        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            for split_name, split_images in splits.items():
                if not split_images:
                    continue
                    
                # Create COCO annotation structure for this split
                coco_data = {
                    "info": {
                        "description": f"Mobi Export - {split_name.title()} Split",
                        "version": "1.0",
                        "year": datetime.now().year,
                        "contributor": "Mobi App",
                        "date_created": datetime.now().isoformat()
                    },
                    "licenses": [],
                    "images": [],
                    "annotations": [],
                    "categories": []
                }
                
                # Add categories
                for i, cls in enumerate(label_classes):
                    coco_data["categories"].append({
                        "id": i + 1,  # COCO categories start at 1
                        "name": cls.name,
                        "supercategory": "object"
                    })
                
                for image_idx, image in enumerate(split_images):
                    settings = self.settings
                    image_path = os.path.join(settings.UPLOAD_DIR, image.path)
                    
                    if not os.path.exists(image_path):
                        logger.warning(f"Image file not found: {image_path}")
                        continue
                    
                    # Determine filename and format
                    base_filename = os.path.splitext(image.original_filename)[0]
                    if image_format == "original":
                        new_filename = image.original_filename
                        with open(image_path, 'rb') as f:
                            img_data = f.read()
                    else:
                        ext = "png" if image_format == "png" else "jpg"
                        new_filename = f"{base_filename}.{ext}"
                        with PILImage.open(image_path) as pil_img:
                            img_data_buffer = io.BytesIO()
                            pil_img.save(img_data_buffer, format=image_format.upper())
                            img_data = img_data_buffer.getvalue()
                    
                    # Add image to zip
                    zip_arc_path_img = os.path.join("images", split_name, new_filename)
                    zipf.writestr(zip_arc_path_img, img_data)
                    
                    # Add image info to COCO data
                    image_id = image_idx + 1
                    coco_data["images"].append({
                        "id": image_id,
                        "width": image.width,
                        "height": image.height,
                        "file_name": new_filename
                    })
                    
                    # Process measurements (annotations)
                    measurements_for_image = [m for m in image.measurements if m.label_class_id in class_id_to_index and m.measurement_type == 'rectangle']
                    
                    for m in measurements_for_image:
                        if len(m.points) == 4:
                            class_index = class_id_to_index.get(m.label_class_id)
                            coco_box = convert_to_coco_format(m.points)
                            
                            coco_data["annotations"].append({
                                "id": annotation_id,
                                "image_id": image_id,
                                "category_id": class_index + 1,  # COCO categories start at 1
                                "bbox": list(coco_box),
                                "area": coco_box[2] * coco_box[3],  # width * height
                                "iscrowd": 0
                            })
                            annotation_id += 1
                
                # Save annotations file for this split
                annotations_filename = f"annotations/instances_{split_name}.json"
                zipf.writestr(annotations_filename, json.dumps(coco_data, indent=2))

        zip_buffer.seek(0)
        return zip_buffer

    def create_pascal_voc_dataset(
        self,
        images: List[models.Image],
        label_classes: List[models.LabelClass],
        split_ratios: Dict[str, int],
        image_format: Literal["original", "png", "jpeg"]
    ) -> io.BytesIO:
        """
        Creates a Pascal VOC-formatted dataset from the provided images and labels,
        and returns it as a zip archive in memory.
        """
        zip_buffer = io.BytesIO()
        
        class_id_to_name = {cls.id: cls.name for cls in label_classes}
        
        image_list = list(images)
        random.shuffle(image_list)
        
        total_images = len(image_list)
        train_end = int(total_images * (split_ratios.get('train', 70) / 100))
        val_end = train_end + int(total_images * (split_ratios.get('val', 20) / 100))
        
        splits = {
            "train": image_list[:train_end],
            "val": image_list[train_end:val_end],
            "test": image_list[val_end:]
        }

        with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
            # Create ImageSets directory structure
            for split_name, split_images in splits.items():
                if not split_images:
                    continue
                
                split_filenames = []
                
                for image in split_images:
                    settings = self.settings
                    image_path = os.path.join(settings.UPLOAD_DIR, image.path)
                    
                    if not os.path.exists(image_path):
                        logger.warning(f"Image file not found: {image_path}")
                        continue
                    
                    # Determine filename and format
                    base_filename = os.path.splitext(image.original_filename)[0]
                    if image_format == "original":
                        new_filename = image.original_filename
                        with open(image_path, 'rb') as f:
                            img_data = f.read()
                    else:
                        ext = "png" if image_format == "png" else "jpg"
                        new_filename = f"{base_filename}.{ext}"
                        with PILImage.open(image_path) as pil_img:
                            img_data_buffer = io.BytesIO()
                            pil_img.save(img_data_buffer, format=image_format.upper())
                            img_data = img_data_buffer.getvalue()
                    
                    # Add image to zip
                    zip_arc_path_img = os.path.join("JPEGImages", new_filename)
                    zipf.writestr(zip_arc_path_img, img_data)
                    
                    split_filenames.append(base_filename)
                    
                    # Create XML annotation for this image
                    measurements_for_image = [m for m in image.measurements if m.label_class_id in class_id_to_name and m.measurement_type == 'rectangle']
                    
                    # Create Pascal VOC XML annotation
                    annotation = ET.Element("annotation")
                    
                    # Folder
                    folder_elem = ET.SubElement(annotation, "folder")
                    folder_elem.text = "JPEGImages"
                    
                    # Filename
                    filename_elem = ET.SubElement(annotation, "filename")
                    filename_elem.text = new_filename
                    
                    # Source
                    source = ET.SubElement(annotation, "source")
                    database = ET.SubElement(source, "database")
                    database.text = "Mobi Export"
                    
                    # Size
                    size = ET.SubElement(annotation, "size")
                    width = ET.SubElement(size, "width")
                    width.text = str(image.width)
                    height = ET.SubElement(size, "height")
                    height.text = str(image.height)
                    depth = ET.SubElement(size, "depth")
                    depth.text = "3"  # Assume RGB images
                    
                    # Segmented
                    segmented = ET.SubElement(annotation, "segmented")
                    segmented.text = "0"
                    
                    # Objects
                    for m in measurements_for_image:
                        if len(m.points) == 4:
                            class_name = class_id_to_name.get(m.label_class_id)
                            voc_box = convert_to_pascal_voc_format(m.points)
                            
                            obj = ET.SubElement(annotation, "object")
                            
                            name = ET.SubElement(obj, "name")
                            name.text = class_name
                            
                            pose = ET.SubElement(obj, "pose")
                            pose.text = "Unspecified"
                            
                            truncated = ET.SubElement(obj, "truncated")
                            truncated.text = "0"
                            
                            difficult = ET.SubElement(obj, "difficult")
                            difficult.text = "0"
                            
                            bndbox = ET.SubElement(obj, "bndbox")
                            xmin = ET.SubElement(bndbox, "xmin")
                            xmin.text = str(voc_box[0])
                            ymin = ET.SubElement(bndbox, "ymin")
                            ymin.text = str(voc_box[1])
                            xmax = ET.SubElement(bndbox, "xmax")
                            xmax.text = str(voc_box[2])
                            ymax = ET.SubElement(bndbox, "ymax")
                            ymax.text = str(voc_box[3])
                    
                    # Save XML annotation
                    xml_filename = f"Annotations/{base_filename}.xml"
                    xml_str = ET.tostring(annotation, encoding='unicode')
                    zipf.writestr(xml_filename, xml_str)
                
                # Create split file
                split_file_content = "\n".join(split_filenames)
                zipf.writestr(f"ImageSets/Main/{split_name}.txt", split_file_content)

        zip_buffer.seek(0)
        return zip_buffer
