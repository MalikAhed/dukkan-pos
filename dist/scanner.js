import { productKey } from "./data.js";
import { expandUpcE, shortUpcE, validRetailCheckDigit } from "./barcode-number.js";

const nativeFormats = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];
const readPrintedNumbers = false;

let decoder;
let decoderFailed = false;
let requestId = 0;
const pending = new Map();
let digitReader;
let digitReaderFailed = false;
let digitJob;
let preferredCamera = "";
const focusPreferences = new Map();

function cameraFocus(capabilities, settings) {
  const modes = capabilities.focusMode ?? [];
  const auto = ["continuous", "single-shot"].find(mode => modes.includes(mode));
  const { min, max, step } = capabilities.focusDistance ?? {};
  const singleShot = modes.includes("continuous") && modes.includes("single-shot")
    ? { auto: "continuous", mode: "single-shot" } : null;
  if (!auto || !modes.includes("manual") || !Number.isFinite(min) || min < 0 || !(max > min)) return singleShot;

  // Some webcam drivers expose a raw lens position through focusDistance.
  if (Number.isInteger(min) && Number.isInteger(max) && (step >= 1 || (!(step > 0) && max >= 10))) {
    const increment = step > 0 ? step : 1;
    const current = settings?.focusDistance;
    return { auto, mode: "manual", unit: "position", min, max, step: increment,
      preset: Number.isFinite(current) && current > min && current <= max ? current : min + (max - min) * 0.75 };
  }
  const increment = Number.isFinite(step) && step > 0 ? step : 0.01;
  const near = min + Math.max(0, Math.ceil((0.03 - min) / increment - 1e-8)) * increment;
  const limit = Math.min(max, Math.max(0.6, near + increment));
  if (limit < near) return singleShot;
  const far = near + Math.floor((limit - near) / increment + 1e-8) * increment;
  return { auto, mode: "manual", unit: "meters", min: near, max: Math.min(far, max), step: increment, preset: 0.15 };
}

function snapFocusDistance(range, distance) {
  const requested = Math.min(range.max, Math.max(range.min, distance));
  return Math.min(range.max, range.min + Math.round((requested - range.min) / range.step) * range.step);
}

function failDigitReader() {
  digitReaderFailed = true;
  digitReader?.terminate();
  digitReader = undefined;
  digitJob?.finish(null);
}

function warmDigitReader() {
  if (digitReader || digitReaderFailed) return;
  try {
    digitReader = new Worker(new URL("./barcode-digit-worker.js", import.meta.url), { type: "module" });
    digitReader.onmessage = ({ data }) => {
      if (data.failed) failDigitReader();
      else if (data.id === digitJob?.id) digitJob.finish(data.result);
    };
    digitReader.onerror = failDigitReader;
  } catch {
    failDigitReader();
  }
}

function readPrintedDigits(pixels, width, height, rescue) {
  const work = new Promise(resolve => {
    const id = ++requestId;
    const timer = setTimeout(failDigitReader, 3000);
    digitJob = {
      id,
      finish(result) {
        clearTimeout(timer);
        digitJob = undefined;
        resolve(result);
      },
    };
    try {
      digitReader.postMessage({ id, pixels, width, height, rescue }, [pixels]);
    } catch {
      failDigitReader();
    }
  });
  if (digitJob) digitJob.work = work;
  return work;
}

function failDecoder() {
  decoderFailed = true;
  decoder?.terminate();
  decoder = undefined;
  for (const id of pending.keys()) pending.get(id)(null);
}

export function warmBarcodeReader() {
  if (decoder || decoderFailed) return;
  try {
    decoder = new Worker(new URL("./decoder-worker.js", import.meta.url), { type: "module" });
    decoder.onmessage = ({ data }) => {
      if (data.failed) failDecoder();
      else pending.get(data.id)?.(data.results);
    };
    decoder.onerror = failDecoder;
  } catch {
    failDecoder();
  }
}

function decodeFrame(pixels, width, height, wide) {
  return new Promise(resolve => {
    const id = ++requestId;
    const timer = setTimeout(failDecoder, 5000);
    pending.set(id, result => {
      clearTimeout(timer);
      pending.delete(id);
      resolve(result);
    });
    try {
      decoder.postMessage({ id, pixels, width, height, wide }, [pixels]);
    } catch {
      failDecoder();
    }
  });
}

export class CameraScanner {
  constructor(video, aim, handlers) {
    this.video = video;
    this.aim = aim;
    this.handlers = handlers;
    this.barcode = this.createCapture();
    this.digits = this.createCapture();
    this.session = 0;
    this.scanVersion = 0;
    this.isPaused = false;
    this.native = null;
    this.lastSeen = null;
    this.devicesChanged = () => this.updateCameras(this.session);
  }

  createCapture() {
    const canvas = document.createElement("canvas");
    return { canvas, context: canvas.getContext("2d", { willReadFrequently: true }) };
  }

  set paused(value) {
    if (value === this.isPaused) return;
    this.isPaused = value;
    this.scanVersion++;
    this.digitCandidate = null;
  }

  resetCode() {
    this.lastSeen = null;
    this.digitCandidate = null;
    this.frame = 0;
  }

  async start(deviceId = preferredCamera) {
    this.stop();
    const session = this.session;
    this.handlers.state("starting");
    this.initializeDecoder();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("insecure");
      const media = navigator.mediaDevices;
      const video = {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      };
      let stream;
      try {
        stream = await media.getUserMedia({
          audio: false,
          video: deviceId ? { ...video, facingMode: undefined, deviceId: { exact: deviceId } } : video,
        });
      } catch (error) {
        if (session !== this.session) return;
        if (error.name !== "OverconstrainedError" && !(deviceId && error.name === "NotFoundError")) throw error;
        if (preferredCamera === deviceId) preferredCamera = "";
        stream = await media.getUserMedia({ video: deviceId ? video : true, audio: false });
      }
      if (session !== this.session) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      this.track = stream.getVideoTracks()[0];
      this.cameraId = this.track.getSettings?.().deviceId ?? deviceId;
      media.addEventListener?.("devicechange", this.devicesChanged);
      this.track.addEventListener("ended", () => {
        if (session !== this.session) return;
        this.stop();
        this.handlers.error("انقطع اتصال الكاميرا.");
      });
      this.video.srcObject = stream;
      await this.video.play();
      if (session !== this.session) return;
      this.initializeCameraControls(this.track);
      this.handlers.state("live", this.controls.torchSupported);
      this.reportFocus();
      this.frame = 0;
      this.digitFrame = 0;
      this.barcode.last = this.digits.last = -Infinity;
      this.barcode.time = 0;
      this.schedule(session);
      this.updateCameras(session);
    } catch (error) {
      if (session !== this.session) return;
      this.stop();
      const messages = {
        insecure: "لتشغيل الكاميرا، افتح التطبيق عبر HTTPS أو على localhost.",
        NotAllowedError: "اسمح باستخدام الكاميرا من إعدادات المتصفح.",
        NotFoundError: "لم نجد كاميرا متاحة.",
        NotReadableError: "الكاميرا مشغولة. أغلق التطبيق الذي يستخدمها وحاول مجدداً.",
      };
      this.handlers.error(messages[error.message] ?? messages[error.name] ?? "تعذّر تشغيل الكاميرا.");
    }
  }

  initializeDecoder() {
    warmBarcodeReader();
    if (readPrintedNumbers) warmDigitReader();
    if (!this.nativeCheck) {
      this.nativeCheck = (async () => {
        try {
          if (!globalThis.BarcodeDetector) return;
          const supported = await BarcodeDetector.getSupportedFormats();
          const formats = nativeFormats.filter(format => supported.includes(format));
          if (formats.length) this.native = new BarcodeDetector({ formats });
        } catch {
          this.native = null;
        }
      })();
    }
  }

  initializeCameraControls(track) {
    const capabilities = track.getCapabilities?.() ?? {};
    const focus = cameraFocus(capabilities, track.getSettings?.());
    const torchSupported = capabilities.torch === true || capabilities.torch?.includes?.(true) === true;
    const options = {};
    if (focus || capabilities.focusMode?.includes("continuous")) options.focusMode = focus?.auto ?? "continuous";
    if (capabilities.exposureMode?.includes("continuous")) options.exposureMode = "continuous";
    const saved = focusPreferences.get(this.cameraId);
    const controls = this.controls = {
      track, focus, torchSupported, options, locked: false, distance: null,
      position: focus?.mode === "manual" ? snapFocusDistance(focus, saved?.position ?? focus.preset) : null,
      pending: Promise.resolve(),
    };
    if (Object.keys(options).length) {
      controls.pending = track.applyConstraints({ advanced: [options] }).catch(() => {});
    }
    if (focus && saved?.locked) this.setFocusLocked(true);
  }

  stop({ forgetBarcode = false } = {}) {
    this.session += 1;
    this.scanVersion++;
    this.digitCandidate = null;
    this.accepting = null;
    if (forgetBarcode) this.lastSeen = null;
    if (this.handle !== undefined) {
      if (this.video.cancelVideoFrameCallback) this.video.cancelVideoFrameCallback(this.handle);
      else cancelAnimationFrame(this.handle);
      this.handle = undefined;
    }
    this.stream?.getTracks().forEach(track => track.stop());
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.devicesChanged);
    this.stream = null;
    this.track = null;
    this.controls = null;
    this.video.srcObject = null;
    this.handlers.state("off");
  }

  async updateCameras(session) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (session !== this.session || !this.track) return;
      const cameras = devices.filter(device => device.kind === "videoinput" && device.deviceId);
      this.handlers.cameras?.(cameras, this.cameraId);
    } catch {
      // Enumeration can be unavailable even when the active camera works.
    }
  }

  switchCamera(deviceId) {
    if (!deviceId || deviceId === this.cameraId) return;
    preferredCamera = deviceId;
    return this.start(deviceId);
  }

  changeCameraOptions(change, failedMessage) {
    const controls = this.controls;
    if (!controls) return Promise.resolve(false);
    const job = controls.pending.then(async () => {
      if (controls !== this.controls) return false;
      const { options, locked, distance, rememberFocus } = change(controls);
      try {
        await this.applyCameraOptions(controls, options, rememberFocus || locked);
      } catch {
        if (controls === this.controls) {
          await this.applyCameraOptions(controls, controls.options, controls.locked).catch(() => {});
          if (controls === this.controls) this.handlers.error(failedMessage);
        }
        return false;
      }
      if (controls !== this.controls) return false;
      controls.options = options;
      controls.locked = locked;
      controls.distance = distance;
      if (rememberFocus) {
        if (distance !== null) controls.position = distance;
        focusPreferences.set(this.cameraId, { locked, position: controls.position });
      }
      return true;
    });
    controls.pending = job;
    return job;
  }

  async applyCameraOptions({ track, focus }, options, verifyFocus) {
    const { focusMode, focusDistance, ...other } = options;
    const verify = () => {
      const settings = track.getSettings?.();
      if (settings?.focusMode !== focusMode) return false;
      if (focusDistance === undefined) return true;
      return Number.isFinite(settings.focusDistance)
        && Math.abs(settings.focusDistance - focusDistance) <= Math.max(0.002, focus.step / 2);
    };
    if (verifyFocus) {
      const required = { focusMode: { exact: focusMode } };
      if (focusDistance !== undefined) required.focusDistance = { exact: focusDistance };
      if (Object.keys(other).length) required.advanced = [other];
      try {
        await track.applyConstraints(required);
        if (verify()) return;
      } catch {
        // Older implementations can accept the same image settings in an advanced set.
      }
    }
    await track.applyConstraints({ advanced: [options] });
    if (verifyFocus && !verify()) throw new Error("Camera did not apply focus settings");
  }

  reportFocus() {
    const { focus, locked, distance, position } = this.controls ?? {};
    this.handlers.focus?.(focus ? { ...focus, locked, distance, position } : null);
  }

  setFocusDistance(value) {
    if (value !== null && (!Number.isFinite(value) || this.controls?.focus?.mode !== "manual")) return;
    return this.setFocusLocked(value !== null, value);
  }

  async setFocusLocked(locked, value = this.controls?.position) {
    const controls = this.controls;
    if (!controls?.focus) return;
    const { focus } = controls;
    const distance = locked && focus.mode === "manual" ? snapFocusDistance(focus, value) : null;
    await this.changeCameraOptions(camera => {
      const options = { ...camera.options, focusMode: locked ? focus.mode : focus.auto };
      if (distance === null) delete options.focusDistance;
      else options.focusDistance = distance;
      return { options, locked, distance, rememberFocus: true };
    }, locked ? "تعذّر تثبيت التركيز بهذه الكاميرا." : "تعذّر إعادة التركيز التلقائي.");
    if (controls === this.controls) this.reportFocus();
  }

  async toggleTorch() {
    const controls = this.controls;
    if (!controls?.torchSupported) return false;
    await this.changeCameraOptions(camera => ({
      options: { ...camera.options, torch: !camera.options.torch },
      locked: camera.locked,
      distance: camera.distance,
    }), "تعذّر تشغيل فلاش الكاميرا.");
    return controls === this.controls && Boolean(controls.options.torch);
  }

  schedule(session) {
    if (session !== this.session) return;
    const next = now => {
      if (session !== this.session) return;
      if (!this.isPaused && !this.accepting && this.video.readyState >= 2) {
        const barcodeInterval = this.lastSeen ? 66 : this.barcode.time > 14 ? 48 : 30;
        if (this.native || decoder) this.runReader(this.barcode, now, barcodeInterval, () => this.readBarcode());
        if (readPrintedNumbers && digitReader && !digitJob) this.runReader(this.digits, now, this.lastSeen ? 240 : 110, () => this.readDigits(now));
        if (decoderFailed && !this.native && (!readPrintedNumbers || digitReaderFailed)) {
          this.stop();
          this.handlers.error("تعذّر تحميل قارئ الباركود. أعد تحميل الصفحة.");
          return;
        }
      }
      this.schedule(session);
    };
    this.handle = this.video.requestVideoFrameCallback ? this.video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
  }

  async runReader(reader, now, interval, read) {
    if (reader.busy || now - reader.last < interval) return;
    reader.busy = true;
    reader.last = now;
    const version = this.scanVersion;
    const started = performance.now();
    try {
      const value = await read();
      if (version === this.scanVersion && !this.isPaused) await this.observe(value, reader, now);
    } catch {
      if (version === this.scanVersion) this.handlers.error("تعذّرت قراءة الكاميرا.");
    } finally {
      reader.time = performance.now() - started;
      reader.busy = false;
    }
  }

  capture({ canvas, context }, wide, printed = false) {
    const { videoWidth: sourceWidth, videoHeight: sourceHeight } = this.video;
    const displayWidth = this.video.clientWidth;
    const displayHeight = this.video.clientHeight;
    const scale = Math.max(displayWidth / sourceWidth, displayHeight / sourceHeight);
    if (!scale || !Number.isFinite(scale)) return false;
    const cropWidth = this.aim.clientWidth;
    const cropHeight = this.aim.clientHeight;
    const taller = Math.min(displayHeight * 0.78, Math.max(cropHeight * 2.5, cropWidth * 0.55));
    const width = Math.min(sourceWidth, Math.round(cropWidth / scale));
    const height = Math.min(sourceHeight, Math.round((wide ? taller : cropHeight) / scale));
    if (!width || !height) return false;
    const ratio = Math.min(1, (printed ? 920 : wide ? 1120 : 840) / Math.max(width, height), printed ? 520 / Math.min(width, height) : 1);
    const outputWidth = Math.round(width * ratio);
    const outputHeight = Math.round(height * ratio);
    if (canvas.width !== outputWidth) canvas.width = outputWidth;
    if (canvas.height !== outputHeight) canvas.height = outputHeight;
    context.drawImage(this.video, (sourceWidth - width) / 2, (sourceHeight - height) / 2, width, height, 0, 0, outputWidth, outputHeight);
    return true;
  }

  async readBarcode() {
    const wide = ++this.frame % 3 === 0;
    if (!this.capture(this.barcode, wide)) return;
    return this.decodeBarcodeCapture(this.barcode, wide, this.scanVersion);
  }

  async decodeBarcodeCapture({ canvas, context }, wide, version) {
    if (this.native) {
      try {
        const results = await this.native.detect(canvas);
        const result = results[0];
        const value = result?.rawValue?.trim();
        if (value && value.length <= 120) {
          if (result.format !== "upc_e") return value;
          const expanded = expandUpcE(value);
          return expanded ? { value: expanded, alternate: value } : { value, alternate: shortUpcE(value) };
        }
      } catch {
        this.native = null;
      }
    }
    if ((version !== undefined && version !== this.scanVersion) || !decoder) return;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data.buffer;
    const result = await decodeFrame(pixels, canvas.width, canvas.height, wide);
    const code = result?.[0];
    const value = code?.value?.trim();
    if (value && value.length <= 120) {
      return code.format === "UPCE" ? { value, alternate: shortUpcE(value) } : value;
    }
  }

  async readPhoto(file) {
    this.initializeDecoder();
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const capture = this.createCapture();
      const { canvas, context } = capture;
      const scale = Math.min(1, 1440 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (!readPrintedNumbers) return await this.decodeBarcodeCapture(capture, true);
      const readings = [this.decodeBarcodeCapture(capture, true), this.readPhotoDigits(capture)];
      return await Promise.any(readings.map(async reading => {
        const result = await reading;
        if (!result) throw new Error("No barcode");
        return result;
      })).catch(() => null);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async readPhotoDigits({ canvas, context }) {
    while (digitJob) await digitJob.work;
    if (!digitReader) return;
    const { width, height } = canvas;
    const pixels = context.getImageData(0, 0, width, height).data.buffer;
    const result = await readPrintedDigits(pixels, width, height, true);
    if (!result || result.confidence < 0.94) return;
    const { barcode, checked } = this.printedBarcode(result);
    if (checked || await this.handlers.knownCode?.(result.value)) return barcode;
    if (result.marks && result.compact && result.confidence >= 0.98) return result.value;
  }

  printedBarcode({ value, outerDigits }) {
    const expanded = value.length === 8 ? expandUpcE(value) : "";
    const checked = validRetailCheckDigit(value);
    const upcE = validRetailCheckDigit(expanded) && (outerDigits || !checked);
    return { barcode: upcE ? { value: expanded, alternate: value } : value, checked: checked || upcE };
  }

  holdCode(value, now, reader) {
    this.lastSeen = { key: productKey(value), at: now, readers: new Set([reader]), misses: new Map() };
  }

  async readDigits(now) {
    const frame = this.digitFrame++;
    const wide = frame % 3 !== 0;
    if (!this.capture(this.digits, wide, true)) return;
    const { canvas, context } = this.digits;
    const version = this.scanVersion;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data.buffer;
    const result = await readPrintedDigits(pixels, canvas.width, canvas.height, wide);
    if (version !== this.scanVersion || !result) return;
    const { value, marks, compact, confidence, centered } = result;
    const standardLength = [8, 12, 13, 14].includes(value.length);
    const { barcode, checked } = this.printedBarcode(result);
    if (checked && confidence >= 0.96 && (marks || value.length >= 12)) return barcode;

    const previous = this.digitCandidate;
    const same = previous?.value === value && now - previous.at < 1000;
    const count = same ? previous.count + 1 : 1;
    const candidate = { value, count, at: now, known: same && previous.known };
    this.digitCandidate = candidate;
    if (checked && count >= 2) return barcode;
    if (compact && marks && !standardLength && count >= 2 && confidence >= 0.93) return value;
    if (compact && count >= 3 && confidence >= 0.97 && (marks || (!standardLength && centered && value.length >= 4))) return value;
    if (count === 2) candidate.known = await this.handlers.knownCode?.(value);
    if (candidate.known) return value;
  }

  async observe(result, reader, now) {
    const previous = this.lastSeen;
    if (!result) {
      if (!previous) return;
      if (reader === this.barcode && this.frame % 3 !== 0) return;
      previous.misses.set(reader, (previous.misses.get(reader) ?? 0) + 1);
      if (now - previous.at >= 550 && [...previous.readers].every(source =>
        (previous.misses.get(source) ?? 0) >= 2 || (source === this.digits && digitReaderFailed)
        || (source === this.barcode && decoderFailed && !this.native)
      )) this.lastSeen = null;
      return;
    }
    const { value, alternate } = typeof result === "string" ? { value: result } : result;
    const key = productKey(value);
    if (key === previous?.key) {
      previous.at = Math.max(previous.at, now);
      previous.readers.add(reader);
      previous.misses.set(reader, 0);
      return;
    }
    this.holdCode(value, now, reader);
    this.scanVersion++;
    this.digitCandidate = null;
    const accepting = {};
    this.accepting = accepting;
    try {
      await this.handlers.code(value, alternate);
    } finally {
      if (this.accepting === accepting) this.accepting = null;
    }
  }
}
