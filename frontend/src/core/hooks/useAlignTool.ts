import { useState, useEffect, useCallback } from 'react';
import { useToolContext } from '@core/components/layout/Layout';
import { Point } from '@app-types/image';

export interface AlignToolParams {
    canvas: SVGElement | null;
    scale: number;
    position: Point;
    applyRotation: (angle: number) => void;
    currentRotationAngle: number;
}

export interface AlignToolResult {
    isDrawing: boolean;
    startPoint: Point | null;
    endPoint: Point | null;
    isAlignToolActive: boolean;
    isConfirmationOpen: boolean;
    horizontalAngle: number;
    verticalAngle: number;
    confirmRotation: (alignment: 'horizontal' | 'vertical') => void;
    cancelRotation: () => void;
}

export const useAlignTool = ({ canvas, scale, position, applyRotation, currentRotationAngle }: AlignToolParams): AlignToolResult => {
    const { activeToolType, rotateToolMode } = useToolContext();
    const [isDrawing, setIsDrawing] = useState(false);
    const [startPoint, setStartPoint] = useState<Point | null>(null);
    const [endPoint, setEndPoint] = useState<Point | null>(null);

    const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
    const [horizontalAngle, setHorizontalAngle] = useState(0);
    const [verticalAngle, setVerticalAngle] = useState(0);

    const isAlignToolActive = activeToolType === 'rotate' && rotateToolMode === 'align';

    const getMousePosition = useCallback((event: MouseEvent): Point | null => {
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left - position.x) / scale,
            y: (event.clientY - rect.top - position.y) / scale,
        };
    }, [canvas, scale, position]);

    const handleMouseDown = useCallback((event: MouseEvent) => {
        if (!isAlignToolActive) return;
        const pos = getMousePosition(event);
        if (pos) {
            setIsDrawing(true);
            setStartPoint(pos);
            setEndPoint(pos);
        }
    }, [isAlignToolActive, getMousePosition]);

    const handleMouseMove = useCallback((event: MouseEvent) => {
        if (!isDrawing || !isAlignToolActive) return;
        const pos = getMousePosition(event);
        if (pos) {
            setEndPoint(pos);
        }
    }, [isDrawing, isAlignToolActive, getMousePosition]);

    const handleMouseUp = useCallback(() => {
        if (!isDrawing || !isAlignToolActive || !startPoint || !endPoint) return;

        if (startPoint.x !== endPoint.x || startPoint.y !== endPoint.y) {
            // `angleInViewDegrees` is calculated in a Y-down screen coordinate system, where positive is CW.
            const angleInViewDegrees = Math.atan2(endPoint.y - startPoint.y, endPoint.x - startPoint.x) * (180 / Math.PI);

            // `currentRotationAngle` is stored as CCW-positive to match the backend.
            // To find the feature's true angle in the backend's CCW system, we must subtract the view's CW angle.
            const trueFeatureAngleCCW = currentRotationAngle - angleInViewDegrees;

            // To make this feature horizontal (0 deg), the backend must rotate the original image to an absolute
            // angle that is the negative of the feature's true angle.
            const horizontalTargetAngle = -trueFeatureAngleCCW;

            // To make the feature vertical, we adjust by 90 degrees from the horizontal target.
            const verticalTargetAngle = horizontalTargetAngle + 90;

            // Utility to wrap the angle to the range [-180, 180]
            const normalizeAngle = (angle: number): number => {
                let normalized = angle % 360;
                if (normalized > 180) {
                    normalized -= 360;
                } else if (normalized <= -180) {
                    normalized += 360;
                }
                return normalized;
            };
            
            setHorizontalAngle(normalizeAngle(horizontalTargetAngle));
            setVerticalAngle(normalizeAngle(verticalTargetAngle));
            setIsConfirmationOpen(true);
        }

        setIsDrawing(false);
        setStartPoint(null);
        setEndPoint(null);
    }, [isDrawing, isAlignToolActive, startPoint, endPoint, currentRotationAngle]);

    const confirmRotation = (alignment: 'horizontal' | 'vertical') => {
        const angleToApply = alignment === 'horizontal' ? horizontalAngle : verticalAngle;
        applyRotation(angleToApply);
        setIsConfirmationOpen(false);
    };

    const cancelRotation = () => {
        setIsConfirmationOpen(false);
    };

    useEffect(() => {
        if (!canvas) return;

        canvas.addEventListener('mousedown', handleMouseDown);
        canvas.addEventListener('mousemove', handleMouseMove);
        canvas.addEventListener('mouseup', handleMouseUp);
        canvas.addEventListener('mouseleave', handleMouseUp);

        return () => {
            canvas.removeEventListener('mousedown', handleMouseDown);
            canvas.removeEventListener('mousemove', handleMouseMove);
            canvas.removeEventListener('mouseup', handleMouseUp);
            canvas.removeEventListener('mouseleave', handleMouseUp);
        };
    }, [canvas, handleMouseDown, handleMouseMove, handleMouseUp]);

    return {
        isDrawing,
        startPoint,
        endPoint,
        isAlignToolActive,
        isConfirmationOpen,
        horizontalAngle,
        verticalAngle,
        confirmRotation,
        cancelRotation,
    };
}; 