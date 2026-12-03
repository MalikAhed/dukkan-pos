"""Build the small browser digit classifier. Requires Pillow and NumPy.

Pass font paths as arguments, including OCR-B and several sans/mono fonts.
Training renders individual glyphs, including letters for the rejection class.
"""
from pathlib import Path
import base64
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

rng = np.random.default_rng(4701)
characters = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghkmnpqrstuvwxyz%/"

def sample(font, character):
    glyph = Image.new("L", (96, 96))
    ImageDraw.Draw(glyph).text((17, 7), character, font=font, fill=255)
    glyph = glyph.transform(
        glyph.size, Image.Transform.AFFINE,
        (1, rng.uniform(-0.19, 0.19), 0, rng.uniform(-0.10, 0.10), 1, 0),
        Image.Resampling.BILINEAR,
    )
    glyph = glyph.rotate(rng.uniform(-9, 9), resample=Image.Resampling.BILINEAR)
    if rng.random() < 0.25:
        glyph = glyph.filter(ImageFilter.MaxFilter(3))
    width, height = glyph.crop(glyph.getbbox()).size
    glyph = glyph.crop(glyph.getbbox()).resize(
        (max(4, round(width * rng.uniform(0.27, 0.97))),
         max(7, round(height * rng.uniform(0.29, 0.98)))),
        Image.Resampling.BOX,
    )
    if rng.random() < 0.7:
        glyph = glyph.filter(ImageFilter.GaussianBlur(rng.uniform(0.18, 0.95)))
    binary = np.asarray(glyph) > rng.uniform(58, 174)
    ys, xs = np.where(binary)
    if not len(xs):
        return sample(font, character)
    glyph = Image.fromarray(binary[ys.min():ys.max()+1, xs.min():xs.max()+1].astype("uint8") * 255)
    width, height = glyph.size
    pixels = np.asarray(glyph.resize((12, 16), Image.Resampling.BOX)).ravel() / 255
    return np.r_[pixels, min(1, width / height)]

fonts = [ImageFont.truetype(path, 58) for path in sys.argv[1:]]
if len(fonts) < 2:
    sys.exit("Pass OCR-B and other OpenType or TrueType font paths.")
features, labels = [], []
for font in fonts:
    for index, character in enumerate(characters):
        for _ in range(120 if index < 10 else 25):
            features.append(sample(font, character))
            labels.append(min(index, 10))

x = np.array(features, dtype=np.float32)
y = np.eye(11, dtype=np.float32)[labels]
validation, train = np.split(rng.permutation(len(x)), [len(x) // 8])
w1 = rng.normal(0, 0.10, (193, 48)).astype("float32")
b1 = np.zeros(48, dtype="float32")
w2 = rng.normal(0, 0.15, (48, 11)).astype("float32")
b2 = np.zeros(11, dtype="float32")
parameters = [w1, b1, w2, b2]
momentum = [np.zeros_like(param) for param in parameters]
velocity = [np.zeros_like(param) for param in parameters]
step = 0
for epoch in range(42):
    for batch in np.array_split(rng.permutation(train), max(1, len(train) // 96)):
        step += 1
        inputs = x[batch]
        hidden = np.maximum(0, inputs @ w1 + b1)
        logits = hidden @ w2 + b2
        probabilities = np.exp(logits - logits.max(axis=1, keepdims=True))
        error = (probabilities / probabilities.sum(axis=1, keepdims=True) - y[batch]) / len(batch)
        back = (error @ w2.T) * (hidden > 0)
        gradients = [inputs.T @ back, back.sum(axis=0), hidden.T @ error, error.sum(axis=0)]
        rate = 0.002 * (1 - 0.78 * epoch / 42)
        for param, mean, variance, gradient in zip(parameters, momentum, velocity, gradients):
            mean[:] = 0.9 * mean + 0.1 * gradient
            variance[:] = 0.999 * variance + 0.001 * gradient ** 2
            param -= rate * (mean / (1 - 0.9 ** step)) / (np.sqrt(variance / (1 - 0.999 ** step)) + 1e-7)
    if epoch % 10 == 0 or epoch == 41:
        predictions = (np.maximum(0, x[validation] @ w1 + b1) @ w2 + b2).argmax(axis=1)
        print(epoch + 1, "validation accuracy", np.mean(predictions == y[validation].argmax(axis=1)), flush=True)

destination = Path(__file__).resolve().parents[1] / "dist" / "barcode-digit-model.js"
with destination.open("w") as output:
    output.write("// Quantized 193 → 48 → 11 digit classifier from scripts/train-barcode-digits.py.\n")
    output.write("const decode = value => Int8Array.from(atob(value), byte => byte.charCodeAt(0));\n")
    for name, param in zip(("hiddenWeights", "hiddenBias", "outputWeights", "outputBias"), (w1.T, b1, w2.T, b2)):
        scale = max(float(abs(param).max()) / 127, 1e-6)
        encoded = base64.b64encode(np.rint(param / scale).astype("int8").tobytes()).decode()
        output.write(f'export const {name} = decode("{encoded}");\n')
        output.write(f"export const {name}Scale = {scale:.9g};\n")
