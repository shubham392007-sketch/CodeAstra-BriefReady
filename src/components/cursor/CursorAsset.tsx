import React from "react";
import { CursorAssetConfig } from "./cursorConfig";

interface CursorAssetProps {
  asset: CursorAssetConfig;
  size: number;
}

export const CursorAsset: React.FC<CursorAssetProps> = ({ asset, size }) => {
  return (
    <div
      style={{
        width: size,
        height: size,
        transform: `translate(${-asset.hotspotX * 100}%, ${-asset.hotspotY * 100}%)`,
      }}
      className="pointer-events-none select-none"
    >
      <img
        src={asset.src}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
        className="block select-none pointer-events-none"
      />
    </div>
  );
};
