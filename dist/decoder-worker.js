import { prepareZXingModule, readBarcodes } from "./vendor/zxing/reader/index.js";

const ready = prepareZXingModule({
  overrides: { locateFile: (name) => new URL("./vendor/zxing/reader/" + name, import.meta.url).href },
  fireImmediately: true,
});

const fastFormats = ["EANUPC", "Code128", "Code39", "DataBar", "QRCode", "DataMatrix"];
const formats = [...fastFormats, "Code93", "ITF", "Codabar"];

function brightenBarcode(image) {
  const pixels = image.data;
  const histogram = new Uint32Array(256);
  const luminance = index => (77 * pixels[index] + 150 * pixels[index + 1] + 29 * pixels[index + 2]) >> 8;
  for (let i = 0; i < pixels.length; i += 32) histogram[luminance(i)]++;
  const limit = Math.ceil(pixels.length / 32 * 0.03);
  let dark = 0;
  let light = 255;
  for (let count = histogram[dark]; count < limit && dark < 255;) count += histogram[++dark];
  for (let count = histogram[light]; count < limit && light > 0;) count += histogram[--light];
  const range = light - dark;
  if (range < 14 || range > 140) return false;
  const scale = 255 / range;
  for (let i = 0; i < pixels.length; i += 4) {
    const gray = (luminance(i) - dark) * scale;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
  }
  return true;
}

self.onmessage = async ({ data }) => {
  try {
    await ready;
    const image = { data: new Uint8ClampedArray(data.pixels), width: data.width, height: data.height };
    const options = {
      formats: data.wide ? formats : fastFormats,
      maxNumberOfSymbols: 1,
      tryHarder: data.wide,
      tryRotate: data.wide,
      tryInvert: data.wide,
      tryDownscale: false,
      textMode: "Plain",
    };
    let results = await readBarcodes(image, options);
    if (!results.length && data.wide && Math.min(image.width, image.height) <= 480 && brightenBarcode(image)) {
      results = await readBarcodes(image, options);
    }
    self.postMessage({ id: data.id, results: results.filter(result => result.isValid).map(result => ({ value: result.text, format: result.format })) });
  } catch {
    self.postMessage({ id: data.id, failed: true });
  }
};
