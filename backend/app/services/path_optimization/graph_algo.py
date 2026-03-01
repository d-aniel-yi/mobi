from __future__ import annotations
"""Pixel‑graph shortest‑path algorithms (Dijkstra & A*).

This module is intentionally **detached from OpenCV** – the only requirement is
NumPy.  Visual debugging is done via a callback so the core stays headless.
"""
from typing import Callable, Dict, List, Tuple, Optional
import heapq
import numpy as np

from .geometry_utils import PointInt, euclidean

CostFn = Callable[[int, int], float]  # cost(y, x) in ROI coords
DebugFn = Callable[[str, dict], None]  # debug(event_name, payload)

__all__ = [
    "dijkstra_shortest_path",
    "astar_shortest_path",
]

# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _get_neighbors(y: int, x: int, height: int, width: int):
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            ny, nx = y + dy, x + dx
            if 0 <= ny < height and 0 <= nx < width:
                yield ny, nx


def _reconstruct(pred: Dict[Tuple[int, int], Tuple[int, int] | None], tgt: Tuple[int, int]):
    out = []
    node = tgt
    while node is not None:
        out.append(node)
        node = pred[node]
    return out[::-1]

# ---------------------------------------------------------------------------
# Dijkstra core (heuristic = 0) used by both algorithms
# ---------------------------------------------------------------------------

def _generic_search(
    start: Tuple[int, int],
    goal: Tuple[int, int],
    *,
    height: int,
    width: int,
    cost_fn: CostFn,
    heuristic_fn: Callable[[int, int], float],
    debug: Optional[DebugFn] = None,
):
    dist: Dict[Tuple[int, int], float] = {start: 0.0}
    pred: Dict[Tuple[int, int], Tuple[int, int] | None] = {start: None}
    pq: List[Tuple[float, Tuple[int, int]]] = [(heuristic_fn(*start), start)]
    visited = set()

    while pq:
        f, node = heapq.heappop(pq)
        if node in visited:
            continue
        visited.add(node)
        if node == goal:
            return _reconstruct(pred, goal), dist[goal]
        y, x = node
        for ny, nx in _get_neighbors(y, x, height, width):
            if (ny, nx) in visited:
                continue
            g = dist[node] + cost_fn(ny, nx)
            if g < dist.get((ny, nx), float("inf")):
                dist[(ny, nx)] = g
                pred[(ny, nx)] = node
                f = g + heuristic_fn(ny, nx)
                heapq.heappush(pq, (f, (ny, nx)))
    return None, float("inf")


# ---------------------------------------------------------------------------
# Public helpers
# ---------------------------------------------------------------------------

def dijkstra_shortest_path(
    edge_map_roi: np.ndarray,
    start_roi: PointInt,
    end_roi: PointInt,
    base_cost: float,
):
    h, w = edge_map_roi.shape

    def cost(y: int, x: int):
        return (1.0 - edge_map_roi[y, x]) ** 2 + base_cost

    return _generic_search(
        start_roi,
        end_roi,
        height=h,
        width=w,
        cost_fn=cost,
        heuristic_fn=lambda _y, _x: 0.0,
    )


def astar_shortest_path(
    edge_map_roi: np.ndarray,
    start_roi: PointInt,
    end_roi: PointInt,
    base_cost: float,
    heuristic_weight: float = 1.0,
):
    h, w = edge_map_roi.shape

    def cost(y: int, x: int):
        return (1.0 - edge_map_roi[y, x]) ** 2 + base_cost

    tgt_y, tgt_x = end_roi
    return _generic_search(
        start_roi,
        end_roi,
        height=h,
        width=w,
        cost_fn=cost,
        heuristic_fn=lambda y, x: heuristic_weight * euclidean((x, y), (tgt_x, tgt_y)),
    )
