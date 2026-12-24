import assert from "node:assert/strict";
import { describe, test } from "node:test";
import QRCode from "qrcode";
import { loadJsQrReader, pastedPath, scannedPath, type Frame } from "../src/lib/qr";

const origin = "https://gamenight.example";

/** A QR code as a camera frame: the same colours and margin as the invite page draws it. */
function frame(text: string, scale = 6): Frame {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const margin = 2;
  const side = (modules.size + margin * 2) * scale;
  const data = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const mx = Math.floor(x / scale) - margin;
      const my = Math.floor(y / scale) - margin;
      const dark = mx >= 0 && my >= 0 && mx < modules.size && my < modules.size && modules.get(my, mx);
      const i = (y * side + x) * 4;
      data.set(dark ? [0x1c, 0x16, 0x12, 255] : [255, 255, 255, 255], i);
    }
  return { data, width: side, height: side };
}

describe("scannedPath", () => {
  test("a group invite", () => {
    assert.equal(scannedPath(`${origin}/join/ab12cd`, origin), "/join/ab12cd");
    assert.equal(scannedPath(`${origin}/join/ab12cd/`, origin), "/join/ab12cd");
  });
  test("a friend's add-me code", () => {
    assert.equal(scannedPath(`${origin}/friends?add=ali_4b`, origin), "/friends?add=ali_4b");
  });
  test("another site's link keeps only the GameNight path", () => {
    assert.equal(scannedPath("https://elsewhere.example/join/ab12cd", origin), "/join/ab12cd");
  });
  test("anything else is refused", () => {
    assert.equal(scannedPath(`${origin}/groups/123`, origin), null);
    assert.equal(scannedPath(`${origin}/friends?add=x`, origin), null);
    assert.equal(scannedPath(`${origin}/join/AB-12`, origin), null);
    assert.equal(scannedPath("WIFI:S:home;T:WPA;P:secret;;", origin), null);
  });
});

describe("pastedPath", () => {
  test("a bare link", () => assert.equal(pastedPath(` ${origin}/join/ab12cd \n`, origin), "/join/ab12cd"));
  test("a link inside a share-sheet sentence", () => {
    assert.equal(pastedPath(`Join Hostel 4B on GameNight: ${origin}/join/ab12cd.`, origin), "/join/ab12cd");
  });
  test("text without a link", () => assert.equal(pastedPath("join my group", origin), null));
});

describe("jsQR fallback reader", () => {
  test("reads the invite QR code the app draws", async () => {
    const read = await loadJsQrReader();
    assert.equal(read(frame(`${origin}/join/ab12cd`)), `${origin}/join/ab12cd`);
    assert.equal(read(frame(`${origin}/friends?add=ali_4b`, 4)), `${origin}/friends?add=ali_4b`);
  });
  test("a frame without a code reads nothing", async () => {
    const read = await loadJsQrReader();
    const blank = { data: new Uint8ClampedArray(200 * 200 * 4).fill(255), width: 200, height: 200 };
    assert.equal(read(blank), null);
  });
});
