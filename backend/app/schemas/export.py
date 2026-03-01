from pydantic import BaseModel
from typing import List, Dict, Literal

class ExportOptions(BaseModel):
    rawImages: bool = False
    svgOverlays: bool = False
    figureContours: bool = False
    measurementSummary: bool = False

class ExportRequest(BaseModel):
    selected_ids: List[str]
    options: ExportOptions

class LabelExportRequest(BaseModel):
    selected_ids: List[str]
    export_format: Literal[
        "yolo",
        "coco",
        "pascal_voc",
        "yolo_seg",
        "coco_seg",
        "voc_seg",
        "sam",
    ] = "yolo"
    label_class_ids: List[str]
    split_ratios: Dict[str, int] = {"train": 70, "val": 20, "test": 10}
    image_format: Literal["original", "png", "jpeg"] = "original"
