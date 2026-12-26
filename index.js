import { initAutoImageGen } from './autogen.js';
jQuery(async () => {
    const context = SillyTavern.getContext();
    
    let currentModel = localStorage.getItem('cl_tagger_model') || 'SmilingWolf/wd-vit-tagger-v3';
    let currentThreshold = parseFloat(localStorage.getItem('cl_tagger_threshold') || '0.35');
    let currentYoloThresh = parseFloat(localStorage.getItem('cl_tagger_yolo_thresh') || '0.5');
    let localModelFile = null;
    let localYoloFile = null;

    // --- 1. SETTINGS UI INJECTION ---
    const settingsHtml = `
        <div class="auto-appearance-tagger-settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>Image Made Easier (IME)</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <label>Model Selection:</label>
                    <select id="cl-tagger-model" class="text_pole" style="width: 100%; margin-bottom: 10px;">
                        <option value="SmilingWolf/wd-vit-tagger-v3">WD ViT v3 (Fast - ~378MB)</option>
                        <option value="SmilingWolf/wd-vit-large-tagger-v3">WD ViT Large v3 (Accurate - ~1.2GB)</option>
                        <option value="SmilingWolf/wd-eva02-large-tagger-v3">WD EVA v3 (Best - ~1.5GB)</option>
                    </select>
                    
                    <label>WD Confidence Threshold: <span id="cl-tagger-thresh-val">${currentThreshold}</span></label>
                    <input type="range" id="cl-tagger-thresh" min="0.05" max="0.9" step="0.05" value="${currentThreshold}" style="width: 100%; margin-bottom: 10px;">
                    
                    <label style="display:flex; align-items:center; gap:8px; margin-bottom: 5px;">
                        <input type="checkbox" id="cl-tagger-face-crop" checked>
                        YOLO Face Crop (ADetailer style)
                    </label>
                    
                    <label style="margin-left: 24px; font-size: 0.9em;">YOLO Confidence: <span id="cl-yolo-thresh-val">${currentYoloThresh}</span></label>
                    <input type="range" id="cl-yolo-thresh" min="0.1" max="0.9" step="0.05" value="${currentYoloThresh}" style="width: calc(100% - 24px); margin-left: 24px; margin-bottom: 10px;">

                    <hr>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 5px;">
                        <label for="cl-llm-prompt-template" style="margin:0;">LLM Prompt Template (Use {{description}} and {{rawTags}}):</label>
                        <button id="cl-llm-prompt-reset" type="button" class="menu_button" style="width:auto; padding:2px 8px; font-size:0.85em;">Reset Default</button>
                    </div>
                    <textarea id="cl-llm-prompt-template" class="text_pole" style="width: 100%; height: 150px; margin-bottom: 10px; font-family: monospace; font-size: 12px;"></textarea>
                    
                    <hr>
                    <div style="margin-bottom: 10px;">
                        <label style="display:block; margin-bottom: 5px;">Import Local Models (Bypasses Network):</label>
                        <input type="file" id="cl-file-wd" accept=".onnx" style="display:none;">
                        <button id="cl-btn-wd" class="menu_button" style="width:100%; margin-bottom: 5px;">Import WD Tagger (.onnx)</button>
                        <small id="cl-status-wd" style="display:block; color: #aaa; margin-bottom: 10px;">No local WD model loaded.</small>

                        <input type="file" id="cl-file-yolo" accept=".onnx" style="display:none;">
                        <button id="cl-btn-yolo" class="menu_button" style="width:100%; margin-bottom: 5px;">Import Anime Face Detector (.onnx)</button>
                        <small id="cl-status-yolo" style="display:block; color: #aaa;">No local YOLO model loaded.</small>
                    </div>
                    
                    <button id="cl-clear-cache" class="menu_button" style="width: 100%; margin-top: 10px; background: #d32f2f; color: white;">Clear Model Cache</button>
                </div>
            </div>
        </div>
    `;

    setTimeout(() => {
        const container = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
        if (container && !document.getElementById('cl-tagger-settings-wrapper')) {
            const wrapper = document.createElement('div');
            wrapper.id = 'cl-tagger-settings-wrapper';
            wrapper.innerHTML = settingsHtml;
            container.appendChild(wrapper);
            initAutoImageGen(context, wrapper.querySelector('.inline-drawer-content'));

            const modelSelect = document.getElementById('cl-tagger-model');
            modelSelect.value = currentModel;
            modelSelect.addEventListener('change', (e) => { currentModel = e.target.value; localStorage.setItem('cl_tagger_model', currentModel); });
            document.getElementById('cl-tagger-thresh').addEventListener('input', (e) => { currentThreshold = parseFloat(e.target.value); localStorage.setItem('cl_tagger_threshold', currentThreshold); document.getElementById('cl-tagger-thresh-val').innerText = currentThreshold; });
            document.getElementById('cl-yolo-thresh').addEventListener('input', (e) => { currentYoloThresh = parseFloat(e.target.value); localStorage.setItem('cl_tagger_yolo_thresh', currentYoloThresh); document.getElementById('cl-yolo-thresh-val').innerText = currentYoloThresh; });

            document.getElementById('cl-btn-wd').addEventListener('click', () => document.getElementById('cl-file-wd').click());
            document.getElementById('cl-file-wd').addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    localModelFile = file;
                    document.getElementById('cl-status-wd').innerText = `Ready (loads on demand): ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
                    document.getElementById('cl-status-wd').style.color = '#4caf50';
                }
            });

            document.getElementById('cl-btn-yolo').addEventListener('click', () => document.getElementById('cl-file-yolo').click());
            document.getElementById('cl-file-yolo').addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    localYoloFile = file;
                    document.getElementById('cl-status-yolo').innerText = `Ready (loads on demand): ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)`;
                    document.getElementById('cl-status-yolo').style.color = '#4caf50';
                }
            });

            const promptTemplateInput = document.getElementById('cl-llm-prompt-template');
            const defaultPromptTemplate = `SYSTEM OVERRIDE: STOP ROLEPLAYING. Do NOT write story text or <pic> tags.

Extract ONLY permanent facial and body-defining Danbooru tags for this character from their description and the Raw Tags below.

STRICT RULES:
1. KEEP ONLY: hair (color, length, style, bangs), eyes (color, shape), skin tone, build/body type, breast/hip/thigh proportions, permanent facial features (freckles, moles, scars, makeup style), species traits (horns, ears, tail), archetype/age descriptors (e.g. milf, gyaru, mature_female, petite, tomboy), and permanent accessories (glasses, earrings, hairbands, necklaces).
2. REMOVE ALL: 1girl, 1boy, solo, solo_focus, pov, looking_at_viewer, expressions (smile, blush, open_mouth, closed_mouth, tears, frown), poses, hands/gestures, clothing, underwear, backgrounds, lighting, camera angles, and rating tags (general, sensitive, explicit).
3. FORMAT: Use lowercase underscore_separated Danbooru tags separated by commas.
4. AGE LORA: Append at the very end: <lora:StS_Age_Slider_Illustrious_v1:WEIGHT> (Child <10: -5.0 to -4.0 | Teen 13-17: -3.0 to -0.5 | Young Adult 18-25: 0.8 to 1.2 (18 = 1.0) | Adult 26-34: 1.2 to 1.6 | Mature/MILF 35-45: 1.6 to 2.0 (max 2.0; higher looks old); unknown = 1.0).

EXAMPLES:
- Gyaru: gyaru, dark_skin, tan, blonde_hair, pink_hair, two-tone_hair, long_hair, brown_eyes, eyelashes, pink_eyeshadow, pink_lips, large_breasts, curvy, long_fingernails, pink_nails, <lora:StS_Age_Slider_Illustrious_v1:1.3>
- Mature woman: milf, mature_female, black_hair, wavy_hair, blue_eyes, fair_skin, beauty_mark, large_breasts, wide_hips, thick_thighs, earrings, necklace, <lora:StS_Age_Slider_Illustrious_v1:1.9>
- Athletic tomboy: petite, short_hair, brown_hair, messy_hair, amber_eyes, tanned_skin, slender, small_breasts, abs, scar, round_eyewear, <lora:StS_Age_Slider_Illustrious_v1:1.2>

Output ONLY the comma-separated tag list. No intro, no quotes.

Character Description:
{{description}}

Raw Tags:
{{rawTags}}`;
            
            const getTaggerSettings = () => {
                const ctx = SillyTavern.getContext();
                if (!ctx.extensionSettings.auto_appearance_tagger) {
                    ctx.extensionSettings.auto_appearance_tagger = {};
                }
                return ctx.extensionSettings.auto_appearance_tagger;
            };
            const saveTaggerSettings = () => {
                const ctx = SillyTavern.getContext();
                if (typeof ctx.saveSettingsDebounced === 'function') {
                    ctx.saveSettingsDebounced();
                }
            };

            localStorage.removeItem('cl_llm_prompt');

            const taggerCfg = getTaggerSettings();
            promptTemplateInput.value = taggerCfg.llmPromptTemplate || defaultPromptTemplate;
            promptTemplateInput.addEventListener('input', (e) => {
                getTaggerSettings().llmPromptTemplate = e.target.value;
                saveTaggerSettings();
            });

            document.getElementById('cl-llm-prompt-reset')?.addEventListener('click', () => {
                promptTemplateInput.value = defaultPromptTemplate;
                getTaggerSettings().llmPromptTemplate = defaultPromptTemplate;
                localStorage.removeItem('cl_llm_prompt');
                saveTaggerSettings();
                window.toastr?.info('Tagger LLM prompt reset to default.');
            });

            document.getElementById('cl-clear-cache').addEventListener('click', async () => {
                const cacheKeys = await caches.keys();
                for (const key of cacheKeys) { if (key.startsWith('cl-onnx-cache-') || key.startsWith('cl-yolo')) await caches.delete(key); }
                if (window.toastr) toastr.success("Caches cleared!");
            });
        }
    }, 3000);

    const extractImages = (text) => {
        if (!text) return [];
        const urls = new Set();
        let match;
        const mdRegex = /!\[.*?\]\((.*?)\)/gi;
        while ((match = mdRegex.exec(text)) !== null) urls.add(match[1]);
        const htmlRegex = /<img[^>]+src=["']([^"']+)["']/gi;
        while ((match = htmlRegex.exec(text)) !== null) urls.add(match[1]);
        const rawRegex = /https?:\/\/[^\s"']+?\.(?:png|jpg|jpeg|webp|gif)/gi;
        while ((match = rawRegex.exec(text)) !== null) urls.add(match[0]);
        return Array.from(urls).map(u => u.trim()).filter(u => u.startsWith('http'));
    };

    const loadScript = (src) => new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve();
        const s = document.createElement('script');
        s.src = src;
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
    });

    const downloadAndVerify = async (url, cacheName) => {
        const cache = await caches.open(cacheName);
        let cached = await cache.match(url);
        if (cached) {
            const buf = await cached.arrayBuffer();
            const firstByte = new Uint8Array(buf.slice(0, 1))[0];
            if (firstByte !== 0x3C && firstByte !== 0x7B) return buf;
            await cache.delete(url);
        }
        const response = await fetch(url);
        if (!response.ok) throw new Error("HTTP " + response.status);
        const buf = await response.arrayBuffer();
        const firstByte = new Uint8Array(buf.slice(0, 1))[0];
        if (firstByte === 0x3C || firstByte === 0x7B) throw new Error("Download blocked. Use local import.");
        await cache.put(url, new Response(buf));
        return buf;
    };

    const runTagger = async (imageUrls, context) => {
        const loadingHtml = `
            <style>
                .cl-tag-row { margin-bottom: 6px; font-family: monospace; font-size: 12px; }
                .cl-tag-header { display: flex; justify-content: space-between; color: #ccc; margin-bottom: 2px; }
                .cl-tag-bar-bg { width: 100%; height: 6px; background: #333; border-radius: 3px; overflow: hidden; }
                .cl-tag-bar { height: 100%; width: 100%; transform: scaleX(0); transform-origin: left; transition: transform 0.6s cubic-bezier(0.4, 0, 0.2, 1); border-radius: 3px; will-change: transform; }
                
                .cl-pane { display: flex; flex-direction: column; background:#111; border-radius:8px; padding:10px; position: relative; overflow: hidden; box-sizing: border-box; transition: opacity 0.5s ease-in-out; transform: translateZ(0); }
                .cl-canvas-container { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
                
                #cl-pane-left { width: 100%; transition: width 0.5s ease-in-out; will-change: width; }
                #cl-pane-right { width: 0px; opacity: 0; padding: 0; border: none; transition: width 0.5s ease-in-out, opacity 0.5s ease-in-out; will-change: width, opacity; }
                
                #cl-tags-container-left { width: 100%; transition: width 0.5s ease-in-out; will-change: width; }
                #cl-tags-container-right { width: 0px; opacity: 0; transition: width 0.5s ease-in-out, opacity 0.5s ease-in-out; will-change: width, opacity; }

                .cl-split #cl-pane-left, .cl-split #cl-tags-container-left { width: 50%; }
                .cl-split #cl-pane-right { width: 50%; opacity: 1; padding: 10px; border: 2px solid #ff9900; }
                .cl-split #cl-tags-container-right { width: 50%; opacity: 1; }
            </style>
            
            <div style="display:flex; flex-direction:column; width: 100%; gap: 15px; height: 75vh;">
                <div id="cl-init-view" style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding: 20px; height: 100%;">
                    <i class="fa-solid fa-spinner fa-spin" style="font-size: 40px; color: #4a9eff; margin-bottom: 20px;"></i>
                    <h3 id="cl-loading-text" style="margin:0;">Initializing...</h3>
                    <p id="cl-loading-subtext" style="color:#aaa; margin-top:10px;">Please wait.</p>
                </div>

                <div id="cl-live-view" style="display:none; flex-direction:column; gap:15px; height: 100%;">
                    
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <h3 id="cl-live-title" style="margin:0; color:#fff;">Processing Image 1 of 1</h3>
                        <span id="cl-global-progress" style="color:#4a9eff; font-weight:bold;">0%</span>
                    </div>
                    
                    <div id="cl-image-row" style="display:flex; gap: 10px; flex: 1; min-height: 0; overflow: hidden;">
                        <div id="cl-pane-left" class="cl-pane">
                            <span style="position:absolute; top:10px; left:10px; font-size:12px; background:rgba(0,0,0,0.7); padding:2px 8px; border-radius:4px; color:#fff; z-index:2;">Original Image</span>
                            <div class="cl-canvas-container">
                                <canvas id="cl-canvas-orig" style="max-width:100%; max-height:100%; object-fit:contain;"></canvas>
                            </div>
                        </div>
                        <div id="cl-pane-right" class="cl-pane" style="flex-shrink: 0;">
                            <span style="position:absolute; top:10px; left:10px; font-size:12px; background:rgba(0,0,0,0.7); padding:2px 8px; border-radius:4px; color:#ff9900; white-space:nowrap; z-index:2;">Face Crop</span>
                            <div class="cl-canvas-container">
                                <canvas id="cl-canvas-crop" style="max-width:100%; max-height:100%; object-fit:contain;"></canvas>
                            </div>
                        </div>
                    </div>
                    
                    <div id="cl-tags-row" style="display:flex; gap: 10px; height: 35%; overflow: hidden;">
                        <div id="cl-tags-container-left" style="background:#1a1a1a; padding:15px; border-radius:8px; overflow-y:auto; box-sizing: border-box; flex-shrink: 0; touch-action: pan-y;">
                            <b style="color:#4a9eff; font-size:14px; display:block; margin-bottom:10px;">Top 8 Full Image Tags</b>
                            <div id="cl-tags-left"></div>
                        </div>
                        
                        <div id="cl-tags-container-right" style="background:#1a1a1a; border-radius:8px; overflow-y:auto; box-sizing: border-box; flex-shrink: 0; touch-action: pan-y;">
                            <div style="padding: 15px; height: 100%; box-sizing: border-box; display:flex; flex-direction:column;">
                                <b style="color:#ff9900; font-size:14px; display:block; margin-bottom:10px; white-space:nowrap;">Top 8 Face Crop Tags</b>
                                <div id="cl-tags-right" style="flex:1; overflow-y:auto;"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        const loadPopup = new context.Popup(loadingHtml, context.POPUP_TYPE.TEXT, '', { okButton: false, cancelButton: false, wide: true, allowVerticalScrolling: false });
        loadPopup.show();

        const sleep = (ms) => new Promise(r => setTimeout(r, ms));

        const renderAnimatedTags = (containerId, tagsArray, color) => {
            const container = document.getElementById(containerId);
            if (tagsArray.length === 0) {
                container.innerHTML = '<span style="color:#777; font-size:12px;">No tags found.</span>';
                return;
            }
            
            let html = '';
            tagsArray.slice(0, 8).forEach((t, i) => {
                const delay = Math.min(i * 20, 200); 
                html += `
                    <div class="cl-tag-row">
                        <div class="cl-tag-header">
                            <span>${t.tag}</span>
                            <span>${(t.score * 100).toFixed(1)}%</span>
                        </div>
                        <div class="cl-tag-bar-bg">
                            <div class="cl-tag-bar" style="background: ${color}; transition-delay: ${delay}ms;" data-scale="${t.score}"></div>
                        </div>
                    </div>
                `;
            });
            container.innerHTML = html;
            
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    container.querySelectorAll('.cl-tag-bar').forEach(bar => {
                        bar.style.transform = `scaleX(${bar.getAttribute('data-scale')})`;
                    });
                });
            });
        };

        let worker = null;
        const pendingWorkerCalls = new Map();
        let nextReqId = 1;

        const callWorker = (payload, transfer = []) => new Promise((resolve, reject) => {
            if (!worker) return reject(new Error('Tagger worker is not running.'));
            const id = nextReqId++;
            pendingWorkerCalls.set(id, { resolve, reject });
            worker.postMessage({ id, ...payload }, transfer);
        });

        const unloadWorker = async () => {
            if (!worker) return;
            const w = worker;
            try {
                await Promise.race([
                    callWorker({ type: 'dispose' }).catch(() => {}),
                    sleep(1500),
                ]);
            } finally {
                w.terminate();
                worker = null;
                for (const { reject } of pendingWorkerCalls.values()) {
                    reject(new Error('Tagger worker terminated.'));
                }
                pendingWorkerCalls.clear();
                console.log('[Auto-Tagger] ONNX worker terminated and RAM released.');
            }
        };

        try {
            worker = new Worker(new URL('./tagger-worker.js', import.meta.url));
            worker.onmessage = (e) => {
                const msg = e.data || {};
                if (msg.type === 'status') {
                    const sub = document.getElementById('cl-loading-subtext');
                    if (sub) sub.innerText = msg.text;
                    return;
                }
                const entry = pendingWorkerCalls.get(msg.id);
                if (!entry) return;
                pendingWorkerCalls.delete(msg.id);
                if (msg.ok) entry.resolve(msg.data);
                else entry.reject(new Error(msg.error || 'Worker inference error.'));
            };
            worker.onerror = (err) => {
                const message = err?.message || 'ONNX worker crashed.';
                for (const { reject } of pendingWorkerCalls.values()) reject(new Error(message));
                pendingWorkerCalls.clear();
            };

            const doFaceCrop = document.getElementById('cl-tagger-face-crop').checked;
            const { hasYolo } = await callWorker({
                type: 'init',
                currentModel,
                doFaceCrop,
                localModelFile,
                localYoloFile,
            });

            document.getElementById('cl-init-view').style.display = 'none';
            document.getElementById('cl-live-view').style.display = 'flex';

            let allTags = {};

            const processImageToTags = async (imgElement, isCrop = false) => {
                const canvas = document.createElement('canvas');
                canvas.width = 448; canvas.height = 448;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(imgElement, 0, 0, 448, 448);

                const rgba = ctx.getImageData(0, 0, 448, 448).data;
                const { tags: currentViewTags } = await callWorker(
                    { type: 'runWd', rgbaBuffer: rgba.buffer, threshold: currentThreshold },
                    [rgba.buffer],
                );

                for (const { tag, score } of currentViewTags) {
                    if (!allTags[tag]) allTags[tag] = { score: 0, count: 0 };
                    const finalScore = isCrop ? Math.min(score * 1.1, 0.99) : score;
                    allTags[tag].score += finalScore;
                    allTags[tag].count += 1;
                }
                return currentViewTags;
            };

            for (let i = 0; i < imageUrls.length; i++) {
                document.getElementById('cl-live-title').innerText = `Processing Image ${i + 1} of ${imageUrls.length}`;
                document.getElementById('cl-global-progress').innerText = `${Math.round((i / imageUrls.length) * 100)}%`;

                document.getElementById('cl-image-row').classList.remove('cl-split');
                document.getElementById('cl-tags-row').classList.remove('cl-split');

                document.getElementById('cl-tags-left').innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
                document.getElementById('cl-tags-right').innerHTML = '';

                const response = await fetch(imageUrls[i]);
                const blob = await response.blob();
                const imageUrl = URL.createObjectURL(blob);

                try {
                    const img = document.createElement('img');
                    img.src = imageUrl;
                    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; });

                    const displayCanvas = document.getElementById('cl-canvas-orig');
                    const displayCtx = displayCanvas.getContext('2d');
                    displayCanvas.width = img.width;
                    displayCanvas.height = img.height;

                    displayCtx.clearRect(0, 0, img.width, img.height);
                    displayCtx.drawImage(img, 0, 0, img.width, img.height);

                    await sleep(500);

                    const fullTags = await processImageToTags(img, false);
                    renderAnimatedTags('cl-tags-left', fullTags, '#4a9eff');

                    await sleep(1000);

                    if (doFaceCrop && hasYolo) {
                        const yoloCanvas = document.createElement('canvas');
                        yoloCanvas.width = 640; yoloCanvas.height = 640;
                        const yoloCtx = yoloCanvas.getContext('2d');
                        yoloCtx.drawImage(img, 0, 0, 640, 640);
                        const yoloRgba = yoloCtx.getImageData(0, 0, 640, 640).data;

                        const { bestBox } = await callWorker(
                            { type: 'runYolo', rgbaBuffer: yoloRgba.buffer, yoloThresh: currentYoloThresh },
                            [yoloRgba.buffer],
                        );

                        if (bestBox) {
                            const scaleX = img.width / 640; const scaleY = img.height / 640;
                            const cx = bestBox.x * scaleX; const cy = bestBox.y * scaleY;
                            const bw = bestBox.w * scaleX; const bh = bestBox.h * scaleY;

                            const px = Math.max(0, cx - bw / 2 - (bw * 0.1));
                            const py = Math.max(0, cy - bh / 2 - (bh * 0.1));
                            const pw = Math.min(img.width - px, bw * 1.2);
                            const ph = Math.min(img.height - py, bh * 1.2);

                            displayCtx.strokeStyle = '#ff0000';
                            displayCtx.lineWidth = Math.max(2, img.width / 200);
                            displayCtx.strokeRect(px, py, pw, ph);
                            displayCtx.fillStyle = '#ff0000';
                            displayCtx.font = `bold ${Math.max(14, img.width / 40)}px Arial`;
                            displayCtx.fillText(`Face ${(bestBox.conf * 100).toFixed(0)}%`, px, py - 8);

                            await sleep(600);

                            document.getElementById('cl-image-row').classList.add('cl-split');
                            document.getElementById('cl-tags-row').classList.add('cl-split');

                            document.getElementById('cl-tags-right').innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100%;"><i class="fa-solid fa-spinner fa-spin fa-2x" style="color:#ff9900;"></i></div>';

                            const cropCanvas = document.getElementById('cl-canvas-crop');
                            cropCanvas.width = 400; cropCanvas.height = 400;
                            const cropCtx = cropCanvas.getContext('2d');
                            cropCtx.drawImage(img, px, py, pw, ph, 0, 0, 400, 400);

                            await sleep(800);

                            const cropTags = await processImageToTags(cropCanvas, true);
                            renderAnimatedTags('cl-tags-right', cropTags, '#ff9900');

                            await sleep(1200);
                        } else {
                            displayCtx.fillStyle = 'red'; displayCtx.font = `bold ${Math.max(14, img.width / 40)}px Arial`;
                            displayCtx.fillText("No Face Detected", 20, 40);
                            await sleep(1000);
                        }
                    }
                } finally {
                    URL.revokeObjectURL(imageUrl);
                }
            }

            document.getElementById('cl-global-progress').innerText = '100%';
            document.getElementById('cl-live-title').innerText = 'Unloading models & freeing RAM...';
            await unloadWorker();
            document.getElementById('cl-live-title').innerText = 'Processing Complete!';
            await sleep(600);

            let finalTags = [];
            const minAppearances = Math.max(2, Math.ceil(imageUrls.length * 0.7));
            
            for (const [label, data] of Object.entries(allTags)) {
                const avgScore = data.score / data.count;
                if (data.count >= minAppearances) {
                    const weight = (data.count * 2) + avgScore;
                    finalTags.push({ label, count: data.count, avgScore: avgScore, weight: weight });
                }
            }

            finalTags.sort((a, b) => b.weight - a.weight);
            const tagString = finalTags.map(t => t.label).join(', ');

            loadPopup.completeAffirmative();

            const resultHtml = `
                <div style="display:flex; flex-direction:column; gap:15px;">
                    <h3 style="margin:0;">Review Raw Tags</h3>
                    <p style="margin:0; color:#aaa;">Found ${finalTags.length} tags.</p>
                    <textarea id="cl-raw-tags-text" class="text_pole" style="width:100%; height:200px; font-family:monospace;">${tagString}</textarea>
                </div>
            `;
            const resultPopup = new context.Popup(resultHtml, context.POPUP_TYPE.TEXT, '', { okButton: 'Send to LLM', cancelButton: 'Cancel', wide: true });
            
            // Save the value BEFORE the popup is destroyed
            let rawTagsForLLM = tagString;
            resultPopup.onClosing = function() {
                const el = document.getElementById('cl-raw-tags-text');
                if (el) rawTagsForLLM = el.value;
                return true;
            };

            if (await resultPopup.show() === context.POPUP_RESULT.AFFIRMATIVE) {
                
                const llmLoadingHtml = `
                    <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; padding: 30px;">
                        <i class="fa-solid fa-spinner fa-spin" style="font-size: 40px; color: #4a9eff; margin-bottom: 20px;"></i>
                        <h3 style="margin:0;">Asking LLM to refine tags...</h3>
                        <p style="color:#aaa; margin-top:10px; text-align:center;">Combining visual data with the character description.</p>
                    </div>
                `;
                const llmLoadPopup = new context.Popup(llmLoadingHtml, context.POPUP_TYPE.TEXT, '', { okButton: false, cancelButton: false });
                llmLoadPopup.show();

                const character = context.characters[context.characterId];
                const description = character.description || "No description provided.";
                
                const callLLM = async () => {
                    let template = SillyTavern.getContext().extensionSettings?.auto_appearance_tagger?.llmPromptTemplate;
                    if (!template || template.trim() === '') {
                        template = "SYSTEM OVERRIDE: STOP ROLEPLAYING. Do NOT write story text or <pic> tags.\n\nExtract ONLY permanent facial and body-defining Danbooru tags for this character from their description and the Raw Tags below.\n\nSTRICT RULES:\n1. KEEP ONLY: hair (color, length, style, bangs), eyes (color, shape), skin tone, build/body type, breast/hip/thigh proportions, permanent facial features (freckles, moles, scars, makeup style), species traits (horns, ears, tail), archetype/age descriptors (e.g. milf, gyaru, mature_female, petite, tomboy), and permanent accessories (glasses, earrings, hairbands, necklaces).\n2. REMOVE ALL: 1girl, 1boy, solo, solo_focus, pov, looking_at_viewer, expressions (smile, blush, open_mouth, closed_mouth, tears, frown), poses, hands/gestures, clothing, underwear, backgrounds, lighting, camera angles, and rating tags (general, sensitive, explicit).\n3. FORMAT: Use lowercase underscore_separated Danbooru tags separated by commas.\n4. AGE LORA: Append at the very end: <lora:StS_Age_Slider_Illustrious_v1:WEIGHT> (Child <10: -5.0 to -4.0 | Teen 13-17: -3.0 to -0.5 | Young Adult 18-25: 0.8 to 1.2 (18 = 1.0) | Adult 26-34: 1.2 to 1.6 | Mature/MILF 35-45: 1.6 to 2.0 (max 2.0; higher looks old); unknown = 1.0).\n\nEXAMPLES:\n- Gyaru: gyaru, dark_skin, tan, blonde_hair, pink_hair, two-tone_hair, long_hair, brown_eyes, eyelashes, pink_eyeshadow, pink_lips, large_breasts, curvy, long_fingernails, pink_nails, <lora:StS_Age_Slider_Illustrious_v1:1.3>\n- Mature woman: milf, mature_female, black_hair, wavy_hair, blue_eyes, fair_skin, beauty_mark, large_breasts, wide_hips, thick_thighs, earrings, necklace, <lora:StS_Age_Slider_Illustrious_v1:1.9>\n- Athletic tomboy: petite, short_hair, brown_hair, messy_hair, amber_eyes, tanned_skin, slender, small_breasts, abs, scar, round_eyewear, <lora:StS_Age_Slider_Illustrious_v1:1.2>\n\nOutput ONLY the comma-separated tag list. No intro, no quotes.\n\nCharacter Description:\n{{description}}\n\nRaw Tags:\n{{rawTags}}";
                    }
                    
                    const finalPrompt = template
                        .replace(/{{description}}/g, description)
                        .replace(/{{rawTags}}/g, rawTagsForLLM);

                    console.log("=== SENDING TO LLM ===");
                    console.log(finalPrompt);

                    try {
                        // generateQuietPrompt(prompt, skip_wi, skip_char)
                        // skip_wi = true (don't inject world info)
                        // skip_char = true (don't inject character card)
                        window.__aatTaggerRunning = true;
                        window.__aatUpdatePromptInjection?.();
                        let res;
                        try {
                            res = await context.generateQuietPrompt(finalPrompt, true, true);
                        } finally {
                            window.__aatTaggerRunning = false;
                            window.__aatUpdatePromptInjection?.();
                        }
                        
                        if (!res || res.trim() === '') return "ERROR: LLM returned empty output. Click Regenerate.";
                        
                        // Strip thinking blocks and quotes
                        res = res.replace(/<\|channel>thought[\s\S]*?<channel\|>/g, '');
                        res = res.trim();
                        if (res.startsWith('"') && res.endsWith('"')) res = res.slice(1, -1);
                        return res;
                    } catch (e) {
                        console.error("LLM Error:", e);
                        return "ERROR: " + e.message;
                    }
                };

                const firstResult = await callLLM();
                llmLoadPopup.completeAffirmative();

                const finalReviewHtml = `
                    <div style="display:flex; flex-direction:column; gap:15px;">
                        <h3 style="margin:0;">Final Character Tags</h3>
                        <p style="margin:0; color:#aaa;">Review the LLM's refined output before saving.</p>
                        <textarea id="cl-final-tags-text" class="text_pole" style="width:100%; height:200px; font-family:monospace;">${firstResult}</textarea>
                    </div>
                `;
                const finalReviewPopup = new context.Popup(finalReviewHtml, context.POPUP_TYPE.TEXT, '', { okButton: 'Save to Character', cancelButton: 'Close', wide: true });
                
                let finalPromptText = firstResult;
                finalReviewPopup.onClosing = function() {
                    const el = document.getElementById('cl-final-tags-text');
                    if (el) finalPromptText = el.value;
                    return true;
                };

                // Add Regenerate Button
                $(finalReviewPopup.dlg).find('.popup-controls').prepend(`<button id="cl-regenerate-btn" class="menu_button" style="margin-right: 10px; background: #4a9eff; color: white; width: 120px;">Regenerate</button>`);
                
                $(finalReviewPopup.dlg).find('#cl-regenerate-btn').on('click', async function() {
                    const btn = $(this);
                    btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin"></i> Rerolling...');
                    document.getElementById('cl-final-tags-text').value = "Generating...";
                    
                    const newResult = await callLLM();
                    document.getElementById('cl-final-tags-text').value = newResult;
                    finalPromptText = newResult;
                    
                    btn.prop('disabled', false).html('Regenerate');
                });

                if (await finalReviewPopup.show() === context.POPUP_RESULT.AFFIRMATIVE) {
                    // 1. Update the text area
                    const prefixInput = document.getElementById('sd_character_prompt');
                    if (prefixInput) {
                        prefixInput.value = finalPromptText;
                        // Trigger both input and change events so ST saves it to the active session
                        $(prefixInput).trigger('input').trigger('change');
                        
                        // 2. Automatically check the "Shareable" box so it saves to the card
                        const shareCheckbox = document.getElementById('sd_character_prompt_share');
                        if (shareCheckbox && !shareCheckbox.checked) {
                            shareCheckbox.checked = true;
                            $(shareCheckbox).trigger('change');
                        }

                        if (window.toastr) toastr.success("Saved to Character Prefix & marked Shareable!");
                    } else {
                        if (window.toastr) toastr.error("Could not find the Character Prefix input. Is Image Generation enabled?");
                    }
                }
            }

        } catch (err) {
            console.error(err);
            loadPopup.completeCancelled();
            if (window.toastr) toastr.error(err.message || "Failed to run ONNX model. Check console.");
        } finally {
            await unloadWorker();
        }
    };

    const openTaggerPopup = async () => {
        try {
            const context = SillyTavern.getContext();
            const character = context.characters[context.characterId];
            if (!character) return;

            // Scrape the modern V2/V3 data object AND the lorebook, ignoring legacy root arrays
            const scrapeString = JSON.stringify(character.data || character) + JSON.stringify(character.character_book || {});
            const foundUrls = [ `/characters/${character.avatar}`, ...extractImages(scrapeString) ];
            let imagesHtml = '';
            
            foundUrls.forEach((url, index) => {
                const displayUrl = url.startsWith('http') && !url.includes('127.0.0.1') ? `/proxy/${encodeURIComponent(url)}` : url;
                imagesHtml += `
                    <div class="cl-img-wrapper selected" data-url="${displayUrl}" style="position: relative; display: inline-block; border-radius: 8px; overflow: hidden; border: 3px solid #4a9eff; width: 100px; height: 100px; background: #222; cursor: pointer; transition: all 0.2s;" onclick="this.classList.toggle('selected'); this.style.borderColor = this.classList.contains('selected') ? '#4a9eff' : '#444'; this.querySelector('.cl-img-overlay i').className = this.classList.contains('selected') ? 'fa-solid fa-check-circle' : 'fa-solid fa-times-circle'; this.querySelector('.cl-img-overlay i').style.color = this.classList.contains('selected') ? '#4a9eff' : '#ff6b6b';">
                        <div class="cl-img-loader" style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #4a9eff; z-index: 2;"><i class="fa-solid fa-spinner fa-spin"></i></div>
                        <div class="cl-img-overlay" style="position: absolute; top: 4px; right: 4px; z-index: 5;"><i class="fa-solid fa-check-circle" style="color: #4a9eff; font-size: 24px; text-shadow: 0 1px 4px rgba(0,0,0,0.9);"></i></div>
                        <img src="${displayUrl}" style="width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 0.3s;" onload="this.closest('.cl-img-wrapper').querySelector('.cl-img-loader').style.display='none'; this.style.opacity=1;" onerror="this.closest('.cl-img-wrapper').querySelector('.cl-img-loader').innerHTML='<i class=\\'fa-solid fa-triangle-exclamation\\' style=\\'color:#ff6b6b; font-size:24px;\\'></i>'; this.style.display='none';">
                    </div>`;
            });

            const popup = new context.Popup(`
                <div style="display:flex; flex-direction:column; gap:15px;">
                    <h3 style="margin:0;">Select Images to Process</h3>
                    <p style="margin:0; color:#aaa;">Found ${foundUrls.length} images. Click to toggle.</p>
                    <div style="display:flex; flex-wrap: wrap; gap:10px; overflow-y:auto; max-height: 40vh;">${imagesHtml}</div>
                </div>`, context.POPUP_TYPE.TEXT, '', { okButton: 'Process Selected Images', cancelButton: 'Cancel', wide: true });

            let selectedUrls = [];
            popup.onClosing = function() {
                selectedUrls = [];
                $(popup.dlg).find('.cl-img-wrapper.selected').each(function() { selectedUrls.push($(this).attr('data-url')); });
                return true;
            };

            if (await popup.show() === context.POPUP_RESULT.AFFIRMATIVE) {
                if (selectedUrls.length > 0) runTagger(selectedUrls, context);
                else if (window.toastr) toastr.warning("No images selected!");
            }
        } catch (err) {
            console.error(err);
            if (window.toastr) toastr.error("Failed to open popup. Check console.");
        }
    };

    const openEditCharTagsPopup = async () => {
        const context = SillyTavern.getContext();
        const prefixInput = document.getElementById('sd_character_prompt');
        const shareCheckbox = document.getElementById('sd_character_prompt_share');

        if (!prefixInput) {
            window.toastr?.error("Could not find Character Prefix input. Is Image Generation enabled?");
            return;
        }

        const charName = context.name2 || 'Character';
        const currentTags = prefixInput.value || '';
        const isShared = shareCheckbox ? shareCheckbox.checked : true;

        const container = document.createElement('div');
        container.style.cssText = 'display:flex; flex-direction:column; gap:10px; min-width:340px;';
        container.innerHTML = `
            <h3 style="margin:0;">Appearance Tags: ${charName}</h3>
            <small style="color:#aaa;">Permanent face/body tags sent as the Character Prefix for every image of ${charName}.</small>
            <textarea id="cl-quick-char-tags" class="text_pole" rows="6" style="width:100%; font-family:monospace; font-size:12px;"></textarea>
            <label style="display:flex; align-items:center; gap:8px;">
                <input type="checkbox" id="cl-quick-char-share">
                Shareable (save to character card)
            </label>
        `;

        const textEl = container.querySelector('#cl-quick-char-tags');
        const shareEl = container.querySelector('#cl-quick-char-share');
        textEl.value = currentTags;
        shareEl.checked = isShared;

        const popup = new context.Popup(container, context.POPUP_TYPE.CONFIRM, '', {
            okButton: 'Save Tags',
            cancelButton: 'Cancel',
            wide: true,
        });

        const result = await popup.show();
        if (result === context.POPUP_RESULT.AFFIRMATIVE) {
            prefixInput.value = textEl.value.trim();
            $(prefixInput).trigger('input').trigger('change');

            if (shareCheckbox && shareCheckbox.checked !== shareEl.checked) {
                shareCheckbox.checked = shareEl.checked;
                $(shareCheckbox).trigger('change');
            }
            window.toastr?.success(`Saved appearance tags for ${charName}!`);
        }
    };

    const injectButton = () => {
        const deleteBtn = document.getElementById('delete_button');
        if (deleteBtn && !document.getElementById('cl_auto_tagger_btn')) {
            const btn = document.createElement('div');
            btn.id = 'cl_auto_tagger_btn';
            btn.className = 'menu_button fa-solid fa-camera interactable';
            btn.title = 'Auto-Extract Appearance Tags';
            btn.style.cursor = 'pointer';
            btn.style.display = 'flex';
            deleteBtn.parentElement.insertBefore(btn, deleteBtn);
            btn.addEventListener('click', openTaggerPopup);
            console.log("[Auto-Tagger] Camera button injected!");
        }
        if (deleteBtn && !document.getElementById('cl_edit_char_tags_btn')) {
            const editTagsBtn = document.createElement('div');
            editTagsBtn.id = 'cl_edit_char_tags_btn';
            editTagsBtn.className = 'menu_button fa-solid fa-tags interactable';
            editTagsBtn.title = 'Edit Character Appearance Tags';
            editTagsBtn.style.cursor = 'pointer';
            editTagsBtn.style.display = 'flex';
            deleteBtn.parentElement.insertBefore(editTagsBtn, deleteBtn);
            editTagsBtn.addEventListener('click', openEditCharTagsPopup);
            console.log("[Auto-Tagger] Edit Character Tags button injected!");
        }
    };

    const observer = new MutationObserver(() => {
        if (document.getElementById('delete_button')) {
            injectButton();
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    injectButton(); 
});
