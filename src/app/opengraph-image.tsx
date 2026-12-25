import { ImageResponse } from "next/og";

export const alt = "Register Referral: setiap referral tercatat sekali";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Gambar pratinjau tautan (Open Graph / X), dibuat saat build. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#eef1f4", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ width: 64, height: 64, borderRadius: 16, background: "#1d4e89", color: "white", fontSize: 40, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>R</div>
            <div style={{ fontSize: 34, fontWeight: 700, color: "#16202c" }}>Register Referral</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 78, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2, color: "#16202c", maxWidth: 760 }}>Setiap referral tercatat sekali.</div>
            <div style={{ marginTop: 24, fontSize: 30, color: "#536173", maxWidth: 760 }}>Panel internal pencatatan data member tanpa data ganda.</div>
          </div>
        </div>
        <div style={{ width: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: 280, height: 280, borderRadius: 64, background: "linear-gradient(150deg,#2a62b0,#10233f)", color: "white", fontSize: 180, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
            R
            <div style={{ position: "absolute", top: 50, right: 46, width: 56, height: 12, borderRadius: 6, background: "#e0a526" }} />
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
