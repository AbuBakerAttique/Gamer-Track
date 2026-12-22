import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon for iPhones: the ball mark on deep indigo. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b0d1a" }}>
        <svg width="120" height="120" viewBox="0 0 40 40">
          <circle cx="20" cy="20" r="20" fill="#7a4dff" />
          <path d="M20 11l9 6.5-3.5 10.5h-11L11 17.5z" fill="#0b0d1a" />
        </svg>
      </div>
    ),
    size,
  );
}
