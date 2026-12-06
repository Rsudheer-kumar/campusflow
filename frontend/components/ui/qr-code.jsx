"use client";
import React, { useMemo } from "react";
import qrcode from "qrcode-generator";

export function generateQRMatrix(text) {
  const qr = qrcode(0, "M");
  const bytes = new TextEncoder().encode(text);
  qr.addData(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""), "Byte");
  qr.make();
  const count = qr.getModuleCount();
  return Array.from({ length: count }, (_, row) =>
    Array.from({ length: count }, (_, column) => Number(qr.isDark(row, column)))
  );
}

export function QRCode({ value, size = 180, className = "" }) {
  const matrix = useMemo(() => {
    if (!value) return [];
    try {
      return generateQRMatrix(String(value));
    } catch {
      return [];
    }
  }, [value]);

  if (!matrix || matrix.length === 0) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center bg-surface-2 border border-border rounded text-xs text-muted ${className}`}
      >
        QR Unavailable
      </div>
    );
  }

  const moduleCount = matrix.length;
  const cellSize = 10;
  const quietZone = 4;
  const totalDim = (moduleCount + quietZone * 2) * cellSize;

  return (
    <svg
      viewBox={`0 0 ${totalDim} ${totalDim}`}
      width={size}
      height={size}
      className={`rounded-lg bg-[#FAF8F5] p-2 shadow-sm ${className}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR Code for ${value}`}
    >
      {matrix.map((row, r) =>
        row.map((cell, c) => {
          if (cell !== 1) return null;
          const x = (c + quietZone) * cellSize;
          const y = (r + quietZone) * cellSize;
          return (
            <rect
              key={`${r}-${c}`}
              x={x}
              y={y}
              width={cellSize}
              height={cellSize}
              fill="#1C1714"
            />
          );
        })
      )}
    </svg>
  );
}
