// Ephemeral Web Worker for Auto Appearance Tagger ONNX inference.
// Terminating this worker immediately destroys the WASM heap and returns RAM to the OS.

let wdSession = null;
let yoloSession = null;
let tagNames = [];

async function downloadAndVerify(url, cacheName) {
    if (typeof caches !== 'undefined') {
        const cache = await caches.open(cacheName);
        const cached = await cache.match(url);
        if (cached) {
            const buf = await cached.arrayBuffer();
            const firstByte = new Uint8Array(buf, 0, 1)[0];
            if (firstByte !== 0x3C && firstByte !== 0x7B) return buf;
            await cache.delete(url);
        }
        const response = await fetch(url);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const buf = await response.arrayBuffer();
        const firstByte = new Uint8Array(buf, 0, 1)[0];
        if (firstByte === 0x3C || firstByte === 0x7B) throw new Error('Download blocked. Use local import.');
        await cache.put(url, new Response(buf));
        return buf;
    }

    const response = await fetch(url);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const buf = await response.arrayBuffer();
    const firstByte = new Uint8Array(buf, 0, 1)[0];
    if (firstByte === 0x3C || firstByte === 0x7B) throw new Error('Download blocked. Use local import.');
    return buf;
}

async function handleInit({ currentModel, doFaceCrop, localModelFile, localYoloFile }) {
    self.postMessage({ type: 'status', text: 'Loading ONNX Runtime...' });
    if (!self.ort) {
        importScripts('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.19.0/dist/ort.min.js');
    }
    const ort = self.ort;
    if (!ort) throw new Error('Failed to load ONNX Runtime.');

    const providers = self.navigator?.gpu ? ['webgpu', 'wasm'] : ['wasm'];
    ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.19.0/dist/';
    ort.env.wasm.proxy = false;

    if (doFaceCrop) {
        self.postMessage({ type: 'status', text: 'Fetching Anime Face Detector...' });
        const yoloUrl = 'https://huggingface.co/deepghs/anime_face_detection/resolve/main/face_detect_v1.4_n/model.onnx';
        try {
            let yoloBuf = localYoloFile
                ? await localYoloFile.arrayBuffer()
                : await downloadAndVerify(yoloUrl, 'cl-yolo-face-cache');
            yoloSession = await ort.InferenceSession.create(new Uint8Array(yoloBuf), { executionProviders: providers });
            yoloBuf = null; // Free raw buffer before loading large WD model
        } catch (e) {
            throw new Error('Could not download Anime Face Detector. Please use Import.');
        }
    }

    let modelBuf = null;
    if (localModelFile) {
        self.postMessage({ type: 'status', text: 'Reading local WD Tagger...' });
        modelBuf = await localModelFile.arrayBuffer();
    } else {
        const modelUrl = `https://huggingface.co/${currentModel}/resolve/main/model.onnx`;
        self.postMessage({ type: 'status', text: 'Fetching WD Tagger...' });
        try {
            modelBuf = await downloadAndVerify(modelUrl, `cl-onnx-cache-${currentModel.replace(/\//g, '-')}`);
        } catch (e) {
            throw new Error('Could not download WD Tagger. Please use Import.');
        }
    }

    let tagsUrl = 'https://huggingface.co/SmilingWolf/wd-vit-tagger-v3/resolve/main/selected_tags.csv';
    if (currentModel.includes('eva')) tagsUrl = 'https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3/resolve/main/selected_tags.csv';
    else if (currentModel.includes('vit-large')) tagsUrl = 'https://huggingface.co/SmilingWolf/wd-vit-large-tagger-v3/resolve/main/selected_tags.csv';

    self.postMessage({ type: 'status', text: 'Initializing WD Tagger...' });
    wdSession = await ort.InferenceSession.create(new Uint8Array(modelBuf), { executionProviders: providers });
    modelBuf = null; // Free raw buffer immediately after session creation

    const tagsResponse = await fetch(tagsUrl);
    if (!tagsResponse.ok) throw new Error('Failed to fetch tags CSV (HTTP ' + tagsResponse.status + ')');
    const tagsText = await tagsResponse.text();
    tagNames = tagsText.trim().split('\n').slice(1).map(line => line.split(',')[1]);

    return { hasYolo: Boolean(yoloSession) };
}

async function handleRunWd({ rgbaBuffer, threshold }) {
    const ort = self.ort;
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const pixels = 448 * 448;
    const floatData = new Float32Array(pixels * 3);
    for (let p = 0; p < pixels; p++) {
        const j = p * 4;
        const o = p * 3;
        floatData[o] = rgba[j + 2];
        floatData[o + 1] = rgba[j + 1];
        floatData[o + 2] = rgba[j];
    }

    const tensor = new ort.Tensor('float32', floatData, [1, 448, 448, 3]);
    let results = null;
    try {
        results = await wdSession.run({ [wdSession.inputNames[0]]: tensor });
        const scores = results[wdSession.outputNames[0]].data;
        const viewTags = [];
        for (let idx = 0; idx < scores.length; idx++) {
            const score = scores[idx];
            if (score > threshold && tagNames[idx]) {
                viewTags.push({ tag: tagNames[idx], score });
            }
        }
        viewTags.sort((a, b) => b.score - a.score);
        return { tags: viewTags };
    } finally {
        tensor.dispose?.();
        if (results) {
            for (const out of Object.values(results)) out?.dispose?.();
        }
    }
}

async function handleRunYolo({ rgbaBuffer, yoloThresh }) {
    if (!yoloSession) return { bestBox: null };
    const ort = self.ort;
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const plane = 640 * 640;
    const chwData = new Float32Array(3 * plane);
    for (let p = 0; p < plane; p++) {
        const j = p * 4;
        chwData[p] = rgba[j] / 255.0;
        chwData[plane + p] = rgba[j + 1] / 255.0;
        chwData[2 * plane + p] = rgba[j + 2] / 255.0;
    }

    const tensor = new ort.Tensor('float32', chwData, [1, 3, 640, 640]);
    let results = null;
    try {
        results = await yoloSession.run({ [yoloSession.inputNames[0]]: tensor });
        const yoloOutput = results[yoloSession.outputNames[0]].data;
        let bestBox = null;
        let maxArea = 0;
        for (let j = 0; j < 8400; j++) {
            const conf = yoloOutput[4 * 8400 + j];
            if (conf > yoloThresh) {
                const w = yoloOutput[2 * 8400 + j];
                const h = yoloOutput[3 * 8400 + j];
                const area = w * h;
                if (area > maxArea) {
                    maxArea = area;
                    bestBox = {
                        x: yoloOutput[0 * 8400 + j],
                        y: yoloOutput[1 * 8400 + j],
                        w,
                        h,
                        conf,
                    };
                }
            }
        }
        return { bestBox };
    } finally {
        tensor.dispose?.();
        if (results) {
            for (const out of Object.values(results)) out?.dispose?.();
        }
    }
}

async function handleDispose() {
    try {
        if (wdSession) {
            await wdSession.release?.();
            wdSession = null;
        }
    } catch (e) { /* ignore release error */ }
    try {
        if (yoloSession) {
            await yoloSession.release?.();
            yoloSession = null;
        }
    } catch (e) { /* ignore release error */ }
    tagNames = [];
    return { ok: true };
}

self.onmessage = async (e) => {
    const { id, type, ...payload } = e.data || {};
    try {
        let data;
        if (type === 'init') data = await handleInit(payload);
        else if (type === 'runWd') data = await handleRunWd(payload);
        else if (type === 'runYolo') data = await handleRunYolo(payload);
        else if (type === 'dispose') data = await handleDispose();
        else throw new Error('Unknown worker message type: ' + type);
        self.postMessage({ id, ok: true, data });
    } catch (err) {
        self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
};
