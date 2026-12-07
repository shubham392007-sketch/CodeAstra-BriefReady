import coffeeMugImg from "../../../Coffee Mug.png";
import fountainPenImg from "../../../Fountain Pen.png";
import highlighterImg from "../../../Highlighter.png";
import lightBulbImg from "../../../Light Bulb.png";
import markerImg from "../../../Marker.png";
import mouseImg from "../../../Mouse.png";
import paperAirplaneImg from "../../../Paper Airplane.png";
import paperClipImg from "../../../Paper clip.png";
import pencilImg from "../../../Pencil.png";
import stylusImg from "../../../Stylus.png";
import usbDriveImg from "../../../USB Drive.png";

export type CursorAssetKey =
  | "pencil"
  | "fountainPen"
  | "highlighter"
  | "marker"
  | "lightBulb"
  | "paperAirplane"
  | "mouse"
  | "stylus"
  | "paperClip"
  | "coffeeMug"
  | "usbDrive";

export interface CursorAssetConfig {
  key: CursorAssetKey;
  src: string;
  alt: string;
  /** Fraction (0..1) from left edge where the pointer tip / hotspot sits */
  hotspotX: number;
  /** Fraction (0..1) from top edge where the pointer tip / hotspot sits */
  hotspotY: number;
}

export const CURSOR_SIZES = {
  defaultDesktop: 80,
  smallDesktop: 62,
  hoverScale: 1.12,
  clickScale: 0.84,
} as const;

export const CURSOR_ASSETS: Record<CursorAssetKey, CursorAssetConfig> = {
  pencil: {
    key: "pencil",
    src: pencilImg,
    alt: "3D Pencil Cursor",
    hotspotX: 0.14,
    hotspotY: 0.11,
  },
  fountainPen: {
    key: "fountainPen",
    src: fountainPenImg,
    alt: "3D Fountain Pen Cursor",
    hotspotX: 0.08,
    hotspotY: 0.08,
  },
  highlighter: {
    key: "highlighter",
    src: highlighterImg,
    alt: "3D Highlighter Cursor",
    hotspotX: 0.14,
    hotspotY: 0.12,
  },
  marker: {
    key: "marker",
    src: markerImg,
    alt: "3D Marker Cursor",
    hotspotX: 0.12,
    hotspotY: 0.11,
  },
  lightBulb: {
    key: "lightBulb",
    src: lightBulbImg,
    alt: "3D Light Bulb Cursor",
    hotspotX: 0.18,
    hotspotY: 0.16,
  },
  paperAirplane: {
    key: "paperAirplane",
    src: paperAirplaneImg,
    alt: "3D Paper Airplane Cursor",
    hotspotX: 0.15,
    hotspotY: 0.19,
  },
  mouse: {
    key: "mouse",
    src: mouseImg,
    alt: "3D Computer Mouse Cursor",
    hotspotX: 0.25,
    hotspotY: 0.24,
  },
  stylus: {
    key: "stylus",
    src: stylusImg,
    alt: "3D Stylus Cursor",
    hotspotX: 0.17,
    hotspotY: 0.17,
  },
  paperClip: {
    key: "paperClip",
    src: paperClipImg,
    alt: "3D Paper Clip Cursor",
    hotspotX: 0.22,
    hotspotY: 0.22,
  },
  coffeeMug: {
    key: "coffeeMug",
    src: coffeeMugImg,
    alt: "3D Coffee Mug Cursor",
    hotspotX: 0.28,
    hotspotY: 0.34,
  },
  usbDrive: {
    key: "usbDrive",
    src: usbDriveImg,
    alt: "3D USB Drive Cursor",
    hotspotX: 0.16,
    hotspotY: 0.18,
  },
};

/**
 * Centralized page-to-cursor mapping for all implemented routes.
 */
export const ROUTE_CURSOR_MAP: Record<string, CursorAssetKey> = {
  "/": "paperAirplane",
  "/features": "mouse",
  "/how-it-works": "paperClip",
  "/use-cases": "fountainPen",
  "/product-tour": "stylus",
  "/pricing": "usbDrive",
  "/resources": "highlighter",

  // Company
  "/about": "fountainPen",
  "/mission": "pencil",

  // Trust & Security
  "/security": "mouse",
  "/privacy-data-protection": "paperClip",
  "/data-handling": "usbDrive",
  "/ai-transparency": "highlighter",
  "/data-retention": "marker",
  "/status": "lightBulb",

  // Legal
  "/privacy": "stylus",
  "/terms": "fountainPen",
  "/cookies": "coffeeMug",
  "/acceptable-use": "pencil",
  "/refund-policy": "paperClip",
  "/ai-disclaimer": "marker",

  // Auth routes use the 3D Stylus pointer
  "/login": "stylus",
  "/signup": "stylus",
  "/forgot-password": "stylus",
  "/reset-password": "stylus",
  "/verify-email": "stylus",

  // Phase 1 & 2 App (entire working app uses the 3D USB Drive pointer)
  "/app/dashboard": "usbDrive",
  "/app/projects": "usbDrive",
  "/app/history": "usbDrive",
  "/app/exports": "usbDrive",
  "/app/settings": "usbDrive",
  "/app/workspace": "usbDrive",
  "/app/clarifications": "usbDrive",
  "/app/brief": "usbDrive",

  // Phase 3 App
  "/app/documents": "usbDrive",
  "/app/templates": "usbDrive",
  "/app/pdf-editor": "usbDrive",
  "/app/versions": "usbDrive",
  "/app/team": "usbDrive",
};
