import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// PNG version of icon.svg for Safari and iOS home screens
export default function AppleIcon() {
  const line = "#f7f5f0";
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#166534",
        }}
      >
        <div
          style={{
            position: "relative",
            width: 124,
            height: 101,
            display: "flex",
            border: `11px solid ${line}`,
            borderRadius: 6,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 45,
              top: 0,
              width: 11,
              height: 79,
              background: line,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: 17,
              top: 6,
              width: 67,
              height: 67,
              borderRadius: 9999,
              border: `11px solid ${line}`,
            }}
          />
        </div>
      </div>
    ),
    size
  );
}
