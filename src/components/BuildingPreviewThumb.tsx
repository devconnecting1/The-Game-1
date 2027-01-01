import React, { useMemo } from 'react';
import {
  renderBuildingPreviewDataUrl,
  renderFurniturePreviewDataUrl,
  type BuildingPreviewRequest,
  type FurniturePreviewRequest,
} from '../game/buildingPreviewRenderer';

interface BuildingPreviewThumbProps extends BuildingPreviewRequest {
  alt: string;
  className?: string;
}

/**
 * Renders a crisp comic-outlined isometric 3D preview straight from the real
 * building geometry (cached PNG data URL — zero extra WebGL contexts).
 */
export const BuildingPreviewThumb: React.FC<BuildingPreviewThumbProps> = ({
  kind,
  level,
  towerType,
  resourceKind,
  size = 240,
  alt,
  className = 'w-full h-full object-contain',
}) => {
  const src = useMemo(
    () =>
      renderBuildingPreviewDataUrl({
        kind,
        level,
        towerType,
        resourceKind,
        size,
      }),
    [kind, level, towerType, resourceKind, size]
  );

  if (!src) return null;
  return <img src={src} alt={alt} draggable={false} className={className} />;
};

interface FurniturePreviewThumbProps extends FurniturePreviewRequest {
  alt: string;
  className?: string;
}

/**
 * Renders a cached comic-outlined isometric 3D preview straight from the real
 * interior furniture parts of Cozinha Real or Abrigo 1–4.
 */
export const FurniturePreviewThumb: React.FC<FurniturePreviewThumbProps> = ({
  kind,
  level,
  furnId,
  size = 160,
  alt,
  className = 'w-full h-full object-contain',
}) => {
  const src = useMemo(
    () =>
      renderFurniturePreviewDataUrl({
        kind,
        level,
        furnId,
        size,
      }),
    [kind, level, furnId, size]
  );

  if (!src) return null;
  return <img src={src} alt={alt} draggable={false} className={className} />;
};
