import React from 'react';
import { BaseFigure } from '@core/components/measurements/figures/BaseFigure';
import MeasurementLabelRenderer from '@core/components/measurements/MeasurementLabelRenderer';
import { calculateArcParams } from '@core/utils/geometry';
import type { Point } from '@app-types/image';

class AngleFigure extends BaseFigure {
  protected renderSegments(): React.ReactNode {
    const {
      points
    } = this.measurement;

    if (points.length < 3) {
        if (points.length === 2) {
            const p1 = points[0];
            const vertex = points[1];
            const lineProps = this.getCommonLineProps();
            return (
                <polyline
                    points={`${p1.x},${p1.y} ${vertex.x},${vertex.y}`}
                    fill="none"
                    {...lineProps}
                />
            );
        }
        return null;
    }
    
    const vertex = points[1];
    const p1 = points[0];
    const p3 = points[2];

    const lineProps = this.getCommonLineProps();
    const ARC_RADIUS = 25;

    let arcPathD: string | null = null;
    const arcParams = calculateArcParams(p1, vertex, p3, ARC_RADIUS);

    if (arcParams) {
      const { arcP1, arcP3, largeArcFlag, sweepFlag } = arcParams;
      arcPathD = `M ${vertex.x} ${vertex.y} L ${arcP1.x} ${arcP1.y} A ${ARC_RADIUS} ${ARC_RADIUS} 0 ${largeArcFlag} ${sweepFlag} ${arcP3.x} ${arcP3.y} Z`;
    }

    return (
      <React.Fragment>
        <polyline
          points={`${p1.x},${p1.y} ${vertex.x},${vertex.y}`}
          fill="none"
          {...lineProps}
        />
        
        <polyline
          points={`${vertex.x},${vertex.y} ${p3.x},${p3.y}`}
          fill="none"
          {...lineProps}
        />

        {arcPathD && (
          <path
            d={arcPathD}
            fill="rgba(0, 100, 255, 0.3)"
            stroke="none"
          />
        )}
      </React.Fragment>
    );
  }

  protected renderLabel(): React.ReactNode | null {
    const {
      points,
      value,
      id
    } = this.measurement;

    if (points.length < 3 || value == null) return null;

    const anchor = points[1];
    
    const labelProps = this.getLabelRendererProps(anchor);
    return <MeasurementLabelRenderer key={`${id}-label`} {...labelProps} />;
  }
}

export default AngleFigure;