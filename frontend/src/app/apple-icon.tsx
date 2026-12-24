import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon for iPhones: the die mark on the night colour. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#161426" }}>
        <svg width="120" height="120" viewBox="0 0 40 40">
<rect x="2" y="2" width="36" height="36" rx="9" fill="#d9d8e3" />
          <circle cx="12" cy="12" r="3.6" fill="#161426" />
          <circle cx="20" cy="20" r="3.6" fill="#161426" />
          <circle cx="28" cy="28" r="3.6" fill="#161426" />
        </svg>
      </div>
    ),
    size,
  );
}
