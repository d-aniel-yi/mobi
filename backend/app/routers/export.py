import io
import zipfile
import csv
import base64
import logging
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from typing import List
import os
import datetime
from PIL import Image as PILImage
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.schemas.export import ExportRequest, LabelExportRequest
from app.db.database import get_db
from app.db import models
from app.crud import crud_image, crud_label_class
from app.core.config import get_settings
from app.services.auth import get_current_user
from app.services.label_export_service import LabelExportService

logger = logging.getLogger(__name__)
router = APIRouter()

def create_svg_content(image: models.Image, measurements: List[models.Measurement], image_path: str) -> str:
    """Generates an SVG string for the given measurements, converting TIFFs and embedding the base image."""
    
    # Read and Base64 encode the image, converting TIFFs to PNGs
    try:
        if image.mime_type in ['image/tiff', 'image/tif']:
            with PILImage.open(image_path) as img:
                with io.BytesIO() as buffer:
                    img.save(buffer, format="PNG")
                    image_data = buffer.getvalue()
            image_mime_type = 'image/png' # The data is now PNG
        else:
            with open(image_path, "rb") as f:
                image_data = f.read()
            image_mime_type = image.mime_type or 'image/png'

        base64_image = base64.b64encode(image_data).decode('utf-8')
        image_href = f"data:{image_mime_type};base64,{base64_image}"
    except FileNotFoundError:
        # If the image can't be found, we can't create a useful SVG.
        return f'<svg width="{image.width}" height="{image.height}" xmlns="http://www.w3.org/2000/svg"><text x="10" y="20" fill="red">Error: Base image not found.</text></svg>'
    except Exception as e:
        # Catch other potential errors from Pillow or file system
        logger.error(f"Error processing image for SVG embedding: {e}")
        return f'<svg width="{image.width}" height="{image.height}" xmlns="http://www.w3.org/2000/svg"><text x="10" y="20" fill="red">Error: Could not process image file.</text></svg>'

    # Basic SVG structure.
    svg_header = f'<svg width="{image.width}" height="{image.height}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">'
    svg_image = f'<image xlink:href="{image_href}" x="0" y="0" width="{image.width}" height="{image.height}" />'
    svg_footer = '</svg>'
    
    # Group all measurement paths together
    paths_group = '<g id="measurements" stroke-width="4" fill-opacity="0.3">'
    
    for m in measurements:
        if not m.points or len(m.points) == 0:
            continue # Skip measurements with no points

        points_str = " ".join([f"{p['x']},{p['y']}" for p in m.points])
        
        # Handle different measurement types
        if m.measurement_type in ['polygon', 'rectangle']:
            paths_group += f'<polygon points="{points_str}" stroke="{m.color or "red"}" fill="{m.color or "red"}" />'
        elif m.measurement_type in ['path', 'distance', 'angle', 'edge_path']:
            paths_group += f'<polyline points="{points_str}" stroke="{m.color or "blue"}" fill="none" />'
        else:
            # Optionally handle other types or log them
            logger.warning(f"Skipping SVG render for unhandled measurement type: {m.measurement_type}")

        # Add the measurement label if it exists and is visible
        if m.is_label_visible:
            # --- Label Drawing Logic (inspired by MeasurementLabelRenderer.tsx) ---
            font_size = 16
            padding = 5
            offset_x = 10
            offset_y = -20 # Place label above the anchor point
            line_height = font_size * 1.2

            # 1. Prepare text content
            line1 = m.label or f"Figure"
            precision = 1 if m.unit == '°' else (2 if (m.value is not None and m.value % 1 != 0) else 0)
            line2 = f"{m.value:.{precision}f} {m.unit}" if m.value is not None else ""

            # 2. Estimate background size
            # Using a heuristic: average character width is ~0.6 * font_size
            line1_width = len(line1) * font_size * 0.6
            line2_width = len(line2) * font_size * 0.6
            max_width = max(line1_width, line2_width)
            
            rect_width = max_width + padding * 2
            rect_height = (line_height * 2) + padding if line1 and line2 else line_height + padding * 2
            
            # 3. Determine position
            # Use first point as the anchor
            anchor_x, anchor_y = m.points[0]['x'], m.points[0]['y']
            text_x = anchor_x + offset_x
            text_y = anchor_y + offset_y
            
            rect_x = text_x - padding
            rect_y = text_y - line_height - padding

            # 4. Generate SVG elements
            label_group = '<g class="measurement-label">'
            # Background rect
            label_group += f'<rect x="{rect_x}" y="{rect_y}" width="{rect_width}" height="{rect_height}" rx="5" ry="5" fill="rgba(0,0,0,0.7)" />'
            # Text element with two lines
            label_group += f'<text x="{text_x}" y="{text_y}" fill="#FFFFFF" font-family="sans-serif" font-size="{font_size}px" paint-order="stroke" stroke="#000000" stroke-width="1px" stroke-linecap="butt" stroke-linejoin="miter">'
            label_group += f'<tspan font-weight="bold">{line1}</tspan>'
            label_group += f'<tspan x="{text_x}" dy="{line_height}">{line2}</tspan>'
            label_group += '</text>'
            label_group += '</g>'
            paths_group += label_group
            # --- End Label Drawing Logic ---

    
    paths_group += '</g>'
        
    return svg_header + svg_image + paths_group + svg_footer

@router.post("/package")
async def export_package(
    request: ExportRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    selected_ids = request.selected_ids
    options = request.options
    if not selected_ids:
        raise HTTPException(status_code=400, detail="No items selected for export.")

    all_image_ids = set()
    user_id = str(current_user.id)
    
    for item_id in selected_ids:
        if 'folder-' in item_id:
            folder_path = item_id.replace('folder-', '', 1)
            if folder_path == 'root':
                folder_path = ''
            
            images_in_folder = crud_image.get_images_by_folder(db, user_id=user_id, folder_path=folder_path)
            for img in images_in_folder:
                all_image_ids.add(str(img.id))
        else:
            all_image_ids.add(item_id)
            
    if not all_image_ids:
        raise HTTPException(status_code=404, detail="No images found for the selected items.")

    images_to_export = db.query(models.Image).options(
        selectinload(models.Image.measurements)
    ).filter(
        models.Image.id.in_(list(all_image_ids)),
        or_(
            models.Image.user_id == user_id,
            models.Image.id.in_(
                db.query(models.SharedImageAccess.image_id)
                .filter(
                    models.SharedImageAccess.user_id == user_id,
                    models.SharedImageAccess.image_id.in_(list(all_image_ids))
                )
            )
        ),
        models.Image.is_deleted == False
    ).all()

    timestamp = datetime.datetime.now().strftime("%Y%m%d")
    zip_filename = f"export_{timestamp}.zip"

    zip_buffer = io.BytesIO()
    settings = get_settings()

    with zipfile.ZipFile(zip_buffer, 'w', zipfile.ZIP_DEFLATED) as zipf:
        if options.rawImages:
            for image in images_to_export:
                image_path = os.path.join(settings.UPLOAD_DIR, image.path)
                if os.path.exists(image_path):
                    zipf.write(image_path, arcname=image.path)
                else:
                    logger.warning(f"Image file not found for {image.original_filename} at {image_path}")
        
        all_measurements_for_summary = []

        for image in images_to_export:
            measurements = image.measurements
            if not measurements: continue

            all_measurements_for_summary.extend(measurements)

            if options.svgOverlays:
                raw_image_path = os.path.join(settings.UPLOAD_DIR, image.path)
                svg_content = create_svg_content(image, measurements, raw_image_path)
                svg_filename = f"{os.path.splitext(image.original_filename)[0]}.svg"
                zipf.writestr(svg_filename, svg_content)

            if options.figureContours:
                contour_csv_buffer = io.StringIO()
                writer = csv.writer(contour_csv_buffer)
                writer.writerow(['measurement_label', 'point_index', 'x', 'y'])
                for m in measurements:
                    label = m.label or f"unlabeled_{str(m.id)[:8]}"
                    for i, point in enumerate(m.points):
                        writer.writerow([label, i, point['x'], point['y']])
                
                contour_csv_filename = f"{os.path.splitext(image.original_filename)[0]}_contours.csv"
                zipf.writestr(contour_csv_filename, contour_csv_buffer.getvalue())

        if options.measurementSummary and all_measurements_for_summary:
            summary_csv_buffer = io.StringIO()
            writer = csv.writer(summary_csv_buffer)
            writer.writerow(['image_filename', 'type', 'label', 'value', 'unit'])
            for m in all_measurements_for_summary:
                writer.writerow([m.image.original_filename, m.measurement_type, m.label, m.value, m.unit])
            
            zipf.writestr("measurement_summary.csv", summary_csv_buffer.getvalue())

    zip_buffer.seek(0)
    
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename={zip_filename}"}
    )

@router.post("/labels")
async def export_labels(
    request: LabelExportRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    logger.info(f"Received label export request from user {current_user.id} for {len(request.selected_ids)} items.")
    
    all_image_ids = set()
    user_id = str(current_user.id)
    
    for item_id in request.selected_ids:
        if 'folder-' in item_id:
            folder_path = item_id.replace('folder-', '', 1)
            if folder_path == 'root': folder_path = ''
            images_in_folder = crud_image.get_images_by_folder(db, user_id=user_id, folder_path=folder_path)
            for img in images_in_folder:
                all_image_ids.add(str(img.id))
        else:
            all_image_ids.add(item_id)
            
    if not all_image_ids:
        raise HTTPException(status_code=404, detail="No images found for the selected items.")

    images_to_export = db.query(models.Image).options(
        selectinload(models.Image.measurements).selectinload(models.Measurement.label_class)
    ).filter(
        models.Image.id.in_(list(all_image_ids)),
        models.Image.user_id == user_id,
        models.Image.is_deleted == False
    ).all()
    
    label_classes_to_export = crud_label_class.get_label_classes_by_ids(db, class_ids=request.label_class_ids, user_id=current_user.id)
    if len(label_classes_to_export) != len(request.label_class_ids):
        raise HTTPException(status_code=404, detail="One or more requested label classes not found or not owned by user.")

    export_service = LabelExportService(db, current_user)
    
    if request.export_format == "yolo":
        dataset_buffer = export_service.create_yolo_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format
        )
        format_name = "yolo"
    elif request.export_format == "coco":
        dataset_buffer = export_service.create_coco_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format
        )
        format_name = "coco"
    elif request.export_format == "pascal_voc":
        dataset_buffer = export_service.create_pascal_voc_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format
        )
        format_name = "pascal_voc"
    elif request.export_format == "yolo_seg":
        dataset_buffer = export_service.create_yolo_seg_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format,
        )
        format_name = "yolo_seg"
    elif request.export_format == "coco_seg":
        dataset_buffer = export_service.create_coco_seg_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format,
        )
        format_name = "coco_seg"
    elif request.export_format == "voc_seg":
        dataset_buffer = export_service.create_voc_segmentation_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format,
        )
        format_name = "voc_seg"
    elif request.export_format == "sam":
        dataset_buffer = export_service.create_sam_labels_dataset(
            images=images_to_export,
            label_classes=label_classes_to_export,
            split_ratios=request.split_ratios,
            image_format=request.image_format,
        )
        format_name = "sam"
    else:
        raise HTTPException(status_code=400, detail=f"Export format '{request.export_format}' is not supported.")

    timestamp = datetime.datetime.now().strftime("%Y%m%d")
    zip_filename = f"{format_name}_dataset_{timestamp}.zip"
    
    return StreamingResponse(
        dataset_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename={zip_filename}"}
    )
