// Auto Image Generation module for ST-Appearance-Tagger
// Portable except for appendMediaToMessage (required for live inline gallery updates).
// Single-LLM-call workflow: RP reply + <pic prompt="..." type="..."> ghost tag ->
// strip from chat/swipes/context -> cancellable delay -> ST native /sd (no 2nd LLM call).

import { appendMediaToMessage } from '../../../../script.js';

const SETTINGS_KEY = 'auto_appearance_tagger_autogen';
const PROMPT_KEY = 'aat-auto-image-gen';
const CHAT_DISABLED_KEY = 'aatAutoGenDisabled';

// SillyTavern numeric constants (script.js): IN_CHAT = 1, SYSTEM = 0
const PROMPT_POS_IN_CHAT = 1;
const PROMPT_ROLE_SYSTEM = 0;

const OUTPUT_MODE = {
    NEW_MESSAGE: 'new_message',
    INLINE: 'inline',
};

const TRIGGER_MODE = {
    EVERY: 'every',
    EVERY_N: 'every_n',
    SCENE_CHANGE: 'scene_change',
    MANUAL: 'manual',
};

const DEFAULT_SCENE_TEMPLATE = `Do not break character. Write your normal roleplay response first.
At the very end of your response, append ONE <pic prompt="..." type="..."> tag depicting the final visual moment using concise, high-impact Danbooru tags.

STRICT RULES:
- CLOTHING CONTINUITY (HIGHEST PRIORITY): Check recent chat history for what she is ACTUALLY wearing right now. Never revert to her character card's default outfit if she undressed, changed, or is in a towel/bathrobe/underwear/nude. Keep exact state tags (nude, topless, bottomless, towel, bathrobe, underwear, wet, unbuttoned, partially undressed) until the story explicitly shows her dressing again.
- Do NOT include quality tags, artist tags, LoRAs, or permanent physical traits (hair, eyes, body type, age, permanent jewelry)—those are added automatically.
- Keep tags lean and concrete: prefer 2-4 real visible props/backgrounds (e.g., stove, wooden table, tv in front, window in background, curtains, skyline) and sharp framing/focus cues (from behind, looking back, close-up, feet out of frame, low angle, from above, ass focus, pov hand).
- Do NOT add tags for a separate male/user character (1boy, man, male, couple) unless the scene is an explicit wide 3rd-person shot showing both bodies.
- Rare emphasis allowed: wrap at most ONE crucial scene detail in (tag:1.3) to (tag:1.6) if the model tends to miss it.

3-TIER POV & COUNT RULE (start Line 1 with the right tier):
1. SOLO / OBJECT / SELF-TOUCH (alone, walking, reading, cooking, holding a cup) -> start with: 1girl, solo (NO pov)
2. SITTING BESIDE, TALKING, OR GESTURING AT VIEWER (sitting close, tea/dinner together, pointing, waving) -> start with: 1girl, solo, looking at viewer (NO pov)
3. DIRECT FRONT-ON / INTIMATE CONTACT WITH VIEWER (lap pillow, headpat, holding hands, hug, kiss, feeding, straddling, on top, explicit intimacy) -> start with: 1girl, solo_focus, pov (add pov hand if viewer's hand enters frame)

TYPE RULE:
- portrait: vertical solo standing/sitting or dynamic low/high angle
- closeup: tight upper-body/face or intense close contact
- square: balanced seated, table, or lap-pillow framing
- landscape: wide outdoor/room scenery
- scene: wide multi-character or broad action shot

Format prompt="..." in 5 crisp lines:
Line 1 - COUNT, POV & CAMERA/FOCUS (tier tags + crop + angle/focus)
Line 2 - LOCATION & PROPS (indoors/outdoors, time, 2-4 concrete objects)
Line 3 - CLOTHING (exact current state from recent RP; omit old clothes if undressed/towel/nude)
Line 4 - ACTION & MOTION (active pose, key body parts/props in use, trembling/motion lines)
Line 5 - EXPRESSION (3-6 sharp face/emotion/breath cues)

Example 1 (Tier 1 - Solo kitchen, concrete props, NO pov):
<pic prompt="1girl, solo, standing, cowboy shot, head tilt,
indoors, kitchen, night, stove, window in background,
white apron, shirt, shorts, bare thighs,
holding spatula, cooking, steam, looking down,
slight smile, calm, focused" type="portrait">

Example 2 (Tier 2 - Cozy table, looking at viewer, NO pov):
<pic prompt="1girl, solo, upper body, from side, looking at viewer,
indoors, living room, night, wooden table, tea cup, lamp,
cardigan, off shoulder, blouse,
sitting, leaning forward, holding cup, chin rest,
smug, half-closed eyes, blush, slight smile" type="square">

Example 3 (Tier 3 - Close contact, dynamic angle, WITH pov):
<pic prompt="1girl, solo_focus, pov, pov hand, close-up, from below, looking at viewer,
indoors, bedroom, night, bed, crumpled sheets, moonlight,
oversized shirt, unbuttoned, (off shoulder:1.3),
leaning forward, trembling, motion lines, holding wrist,
heavy breathing, blush, open mouth, upturned eyes, sweat" type="closeup">

Example 4 (Tier 3 - Looking back / rear framing, WITH pov):
<pic prompt="1girl, solo_focus, pov, from behind, looking back, looking at viewer, feet out of frame,
indoors, living room, night, sofa, tv in front, dim lighting,
oversized sweater, shorts,
kneeling on sofa, arching back, gripping cushion,
smug, half-closed eyes, smirk, blush" type="square">`;

const SCENE_CHANGE_ADDENDUM = `\n\nTRIGGER RULE: Only append a <pic ...> tag if the location, outfit, pose, or visual scene changed significantly from the previous turn; otherwise omit the <pic> tag completely.`;

const DEFAULT_SETTINGS = {
    enabled: false, // Off by default so existing Auto Appearance Tagger users aren't disrupted
    outputMode: OUTPUT_MODE.NEW_MESSAGE,
    triggerMode: TRIGGER_MODE.EVERY,
    everyN: 2,
    useTypeResolution: true,
    defaultType: 'portrait',
    resolutionPresets: {
        portrait:  { width: 768,  height: 1344 },
        landscape: { width: 1344, height: 768 },
        closeup:   { width: 832,  height: 1216 },
        scene:     { width: 1344, height: 768 },
        square:    { width: 1024, height: 1024 },
    },
    queueConcurrency: 1,
    generationDelayMs: 5000,
    promptInjectionEnabled: true,
    promptTemplate: DEFAULT_SCENE_TEMPLATE,
    styleSuffix: '',
    promptDepth: 1,
    disabledCharacters: {},
    debug: false,
};

const PIC_TAG_REGEX_SOURCE = String.raw`<(?:(?:pic|image)|(?:(?:portrait|landscape|closeup|scene|square)(?=[^>]*\b(?:pic|image)\b)))\b[^>]*?\sprompt=(?:\\"([^>]*?)\\"|\\'([^>]*?)\\'|"([^>]*?)"|'([^>]*?)'|"([^>"]*?)(?=<\/(?:pic|image)>))(?=\s*(?:[\w-]+\s*=|\/?>|<\/(?:pic|image)>))[^>]*\/?>(?:\s*<\/(?:pic|image)>)?`;

export function initAutoImageGen(initialContext, parentContainer) {
    if (!parentContainer || document.getElementById('aat-autogen-section')) return;

    const getCtx = () => (window.SillyTavern?.getContext?.() || initialContext);

    function getSettings() {
        const ctx = getCtx();
        const store = ctx.extensionSettings || (ctx.extensionSettings = {});
        if (!store[SETTINGS_KEY]) {
            store[SETTINGS_KEY] = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
        } else {
            const cfg = store[SETTINGS_KEY];
            for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
                if (cfg[k] === undefined) {
                    cfg[k] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
                }
            }
        }
        return store[SETTINGS_KEY];
    }

    function saveSettings() {
        const ctx = getCtx();
        if (typeof ctx.saveSettingsDebounced === 'function') ctx.saveSettingsDebounced();
    }

    function debugLog(...args) {
        if (getSettings().debug) console.log('[AAT-AutoGen]', ...args);
    }

    // ── Chat / Character scope helpers ───────────────────────────────────────
    function getCurrentCharKey() {
        const ctx = getCtx();
        if (ctx.groupId || ctx.characterId === undefined || ctx.characterId === null) return '';
        const ch = ctx.characters?.[ctx.characterId];
        return ch?.avatar || '';
    }

    function isChatDisabled() {
        return Boolean(getCtx().chatMetadata?.[CHAT_DISABLED_KEY]);
    }

    function setChatDisabled(disabled) {
        const ctx = getCtx();
        if (!ctx.chatMetadata) return;
        if (disabled) ctx.chatMetadata[CHAT_DISABLED_KEY] = true;
        else delete ctx.chatMetadata[CHAT_DISABLED_KEY];
        try {
            if (typeof ctx.saveMetadata === 'function') ctx.saveMetadata();
            else if (typeof ctx.saveMetadataDebounced === 'function') ctx.saveMetadataDebounced();
        } catch (err) {
            console.warn('[AAT-AutoGen] saveMetadata failed:', err);
        }
    }

    function isCharDisabled() {
        const key = getCurrentCharKey();
        if (!key) return false;
        return Boolean(getSettings().disabledCharacters?.[key]);
    }

    function setCharDisabled(disabled) {
        const key = getCurrentCharKey();
        if (!key) return;
        const cfg = getSettings();
        cfg.disabledCharacters = cfg.disabledCharacters || {};
        if (disabled) cfg.disabledCharacters[key] = true;
        else delete cfg.disabledCharacters[key];
        saveSettings();
    }

    function isStandaloneImageMessage(msg) {
        if (!msg) return false;
        const hasMedia = Array.isArray(msg.extra?.media) && msg.extra.media.length > 0;
        const emptyText = !String(msg.mes || '').trim();
        return hasMedia && emptyText;
    }

    function countRpAiMessages() {
        const chat = getCtx().chat || [];
        let count = 0;
        for (const m of chat) {
            if (!m || m.is_user || m.is_system || isStandaloneImageMessage(m)) continue;
            count++;
        }
        return count;
    }

    function isActiveForCurrentContext() {
        const cfg = getSettings();
        return Boolean(cfg.enabled && !isChatDisabled() && !isCharDisabled());
    }

    function shouldInjectPromptForNextTurn() {
        const cfg = getSettings();
        if (!isActiveForCurrentContext() || !cfg.promptInjectionEnabled || !cfg.promptTemplate?.trim()) {
            return false;
        }
        if (cfg.triggerMode === TRIGGER_MODE.EVERY_N) {
            const n = Math.max(2, parseInt(cfg.everyN, 10) || 2);
            const nextAiNumber = countRpAiMessages() + 1;
            return nextAiNumber % n === 0;
        }
        return true;
    }

    window.__aatUpdatePromptInjection = updatePromptInjection;

    function updatePromptInjection() {
        const ctx = getCtx();
        if (typeof ctx.setExtensionPrompt !== 'function') return;
        if (window.__aatTaggerRunning) {
            ctx.setExtensionPrompt(PROMPT_KEY, '', PROMPT_POS_IN_CHAT, 0, false, PROMPT_ROLE_SYSTEM);
            return;
        }
        const cfg = getSettings();

        if (shouldInjectPromptForNextTurn()) {
            let promptText = cfg.promptTemplate.trim();
            if (cfg.triggerMode === TRIGGER_MODE.SCENE_CHANGE) {
                promptText += SCENE_CHANGE_ADDENDUM;
            }
            ctx.setExtensionPrompt(
                PROMPT_KEY,
                promptText,
                PROMPT_POS_IN_CHAT,
                cfg.promptDepth ?? 1,
                false,
                PROMPT_ROLE_SYSTEM,
            );
            debugLog('Prompt injection active (mode:', cfg.triggerMode, ')');
        } else {
            ctx.setExtensionPrompt(PROMPT_KEY, '', PROMPT_POS_IN_CHAT, 0, false, PROMPT_ROLE_SYSTEM);
            debugLog('Prompt injection cleared.');
        }
    }

    // ── Tag parsing & ghost-tag stripping ────────────────────────────────────
    function getPicRegex() {
        return new RegExp(PIC_TAG_REGEX_SOURCE, 'gi');
    }

    function cleanScenePrompt(raw) {
        return String(raw || '')
            .replace(/\r?\n+/g, ', ')
            .replace(/\s+/g, ' ')
            .replace(/\s*,\s*(?:,\s*)+/g, ', ')
            .replace(/^[,\s]+|[,\s]+$/g, '');
    }

    function extractPromptFromMatch(match) {
        for (let i = 1; i <= 5; i++) {
            if (typeof match?.[i] === 'string' && match[i].trim().length > 0) {
                return cleanScenePrompt(match[i]);
            }
        }
        return '';
    }

    function extractImageType(tagString) {
        if (typeof tagString !== 'string') return null;
        const tagName = tagString.match(/^<\s*(portrait|landscape|closeup|scene|square)\b/i);
        if (tagName) return tagName[1].toLowerCase();
        const attr = tagString.match(/\btype\s*=\s*\\?["'](\w+)\\?["']/i);
        if (attr) return attr[1].toLowerCase();
        const beforePrompt = tagString.split(/\sprompt=/i)[0] || '';
        const bare = beforePrompt.match(/\b(portrait|landscape|closeup|scene|square)\b/i);
        return bare ? bare[1].toLowerCase() : null;
    }

    function normalizeImageType(imageType) {
        const cfg = getSettings();
        const presets = cfg.resolutionPresets || DEFAULT_SETTINGS.resolutionPresets;
        return imageType && presets[imageType] ? imageType : (cfg.defaultType || 'portrait');
    }

    function appendStyleSuffix(promptStr) {
        const suffix = (getSettings().styleSuffix || '').trim().replace(/^,+|,+$/g, '').trim();
        const base = (promptStr || '').trim().replace(/,+$/g, '').trim();
        if (!suffix) return base;
        if (!base) return suffix;
        if (base.toLowerCase().includes(suffix.toLowerCase())) return base;
        return `${base}, ${suffix}`;
    }

    function resolveDimensions(imageType, overrideWidth = null, overrideHeight = null) {
        const w = parseInt(overrideWidth, 10);
        const h = parseInt(overrideHeight, 10);
        if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
            return { width: w, height: h, type: normalizeImageType(imageType) };
        }
        const cfg = getSettings();
        if (!cfg.useTypeResolution) return null;
        const presets = cfg.resolutionPresets || DEFAULT_SETTINGS.resolutionPresets;
        const type = normalizeImageType(imageType);
        const dims = presets[type] || DEFAULT_SETTINGS.resolutionPresets.portrait;
        return { width: dims.width, height: dims.height, type };
    }

    function hoistPicsFromThink(text) {
        const str = String(text || '');
        if (!/<\/think>/i.test(str)) return str;
        const m = str.match(/(?:<think>[\s\S]*?<\/think>|^[\s\S]*?<\/think>)/i);
        if (!m) return str;
        const block = m[0];
        const rx = getPicRegex();
        const rescued = block.match(rx) || [];
        if (rescued.length === 0) return str;
        const cleanedBlock = block.replace(rx, '').trimEnd();
        return str.replace(block, cleanedBlock + '\n' + rescued.join('\n') + '\n');
    }

    function extractAndStripPicTags(rawText) {
        const hoisted = hoistPicsFromThink(rawText);
        const matches = [...hoisted.matchAll(getPicRegex())];
        const tags = [];
        for (const match of matches) {
            const originalTag = match[0];
            const prompt = extractPromptFromMatch(match);
            if (!prompt) continue;
            tags.push({
                originalTag,
                prompt,
                type: normalizeImageType(extractImageType(originalTag)),
            });
        }
        if (tags.length === 0) return { tags: [], strippedText: rawText };

        let stripped = hoisted;
        for (const t of tags) stripped = stripped.replace(t.originalTag, '');
        stripped = stripped.replace(/\n{3,}/g, '\n\n').trimEnd();
        return { tags, strippedText: stripped };
    }

    function getSavedTagsForMessage(msg) {
        if (!msg?.extra) return [];
        const swipeId = typeof msg.swipe_id === 'number' ? msg.swipe_id : 0;
        const bySwipe = msg.extra.aatSceneTagsBySwipe?.[swipeId];
        if (Array.isArray(bySwipe) && bySwipe.length > 0) return bySwipe;
        if (Array.isArray(msg.extra.aatSceneTags) && msg.extra.aatSceneTags.length > 0) return msg.extra.aatSceneTags;
        return [];
    }

    function saveTagsOnMessage(msg, tags) {
        if (!msg) return;
        msg.extra = msg.extra || {};
        const clean = tags.map(({ prompt, type }) => ({ prompt, type }));
        const swipeId = typeof msg.swipe_id === 'number' ? msg.swipe_id : 0;
        msg.extra.aatSceneTags = clean;
        msg.extra.aatSceneTagsBySwipe = msg.extra.aatSceneTagsBySwipe || {};
        msg.extra.aatSceneTagsBySwipe[swipeId] = clean;
    }

    // ── Queue & smart-cancel timers (8 GB VRAM safety) ───────────────────────
    const pendingTimers = new Set();
    const busySwipeMessages = new Set();
    const jobQueue = [];
    let runningCount = 0;
    let generationEpoch = 0;

    function cancelAllPending(reason = 'cancelled') {
        generationEpoch++;
        if (pendingTimers.size > 0) {
            for (const id of pendingTimers) clearTimeout(id);
            pendingTimers.clear();
            debugLog('Cancelled pending delay timer(s):', reason);
        }
        if (jobQueue.length > 0) {
            for (const job of jobQueue.splice(0)) job.resolve?.(null);
            debugLog('Cleared queued image jobs:', reason);
        }
    }

    function getSdCommand() {
        const cmds = getCtx().SlashCommandParser?.commands;
        if (cmds?.sd && typeof cmds.sd.callback === 'function') return cmds.sd;
        if (cmds?.imagine && typeof cmds.imagine.callback === 'function') return cmds.imagine;
        return null;
    }

    function enqueueJob(job) {
        return new Promise((resolve) => {
            jobQueue.push({ ...job, resolve });
            drainQueue();
        });
    }

    function drainQueue() {
        const maxRunning = Math.max(1, Math.min(4, parseInt(getSettings().queueConcurrency, 10) || 1));
        while (runningCount < maxRunning && jobQueue.length > 0) {
            const job = jobQueue.shift();
            runningCount++;
            executeJob(job).finally(() => {
                runningCount = Math.max(0, runningCount - 1);
                drainQueue();
            });
        }
    }

    async function executeJob({ prompt, imageType, width, height, outputMode, epoch, manual, resolve }) {
        try {
            if (!manual && epoch !== generationEpoch) {
                resolve?.(null);
                return;
            }
            const cmd = getSdCommand();
            if (!cmd) {
                window.toastr?.warning('Enable SillyTavern Image Generation and confirm /sd works.');
                resolve?.(null);
                return;
            }

            const isSeparate = outputMode === OUTPUT_MODE.NEW_MESSAGE;
            const cmdArgs = {
                quiet: isSeparate ? 'false' : 'true',
                processing: 'minimal',
                extend: 'false',
            };

            const dims = resolveDimensions(imageType, width, height);
            if (dims) {
                cmdArgs.width = String(dims.width);
                cmdArgs.height = String(dims.height);
            }

            const ctxBefore = getCtx();
            const chatLenBefore = (ctxBefore.chat || []).length;

            // Prefix with "char, " so ST's native generateFreeModePrompt pulls
            // #sd_character_prompt + #sd_character_negative_prompt (and drops "char," if empty).
            let sdPrompt = `char, ${prompt}`;
            sdPrompt = appendStyleSuffix(sdPrompt);
            debugLog('Invoking /sd:', { cmdArgs, sdPrompt });
            const imageUrl = await cmd.callback(cmdArgs, sdPrompt);

            if (!imageUrl || typeof imageUrl !== 'string' || !imageUrl.trim()) {
                resolve?.(null);
                return;
            }

            // On standalone /sd messages, keep clean scene title on 1-on-1 chats and save dimensions
            // so future gallery swipes preserve aspect ratio instead of falling back to ST defaults.
            if (isSeparate) {
                const ctxAfter = getCtx();
                const isSingleChar = ctxAfter.characterId !== undefined && ctxAfter.characterId !== null && !ctxAfter.groupId;
                const lastMsg = ctxAfter.chat?.[ctxAfter.chat.length - 1];
                if (ctxAfter.chat.length > chatLenBefore && lastMsg && isStandaloneImageMessage(lastMsg)) {
                    if (isSingleChar) {
                        lastMsg.extra.title = prompt;
                        if (lastMsg.extra.media?.[0]) lastMsg.extra.media[0].title = prompt;
                    }
                    if (dims && lastMsg.extra.media?.[0]) {
                        lastMsg.extra.media[0].aatType = dims.type;
                        lastMsg.extra.media[0].aatWidth = dims.width;
                        lastMsg.extra.media[0].aatHeight = dims.height;
                    }
                    if (typeof ctxAfter.saveChat === 'function') await ctxAfter.saveChat();
                }
            }

            resolve?.({ url: imageUrl, dims });
        } catch (err) {
            console.error('[AAT-AutoGen] Image generation failed:', err);
            window.toastr?.error(`Image generation error: ${err?.message || err}`);
            resolve?.(null);
        }
    }

    async function runTagsForMessage(messageId, tags, { manual = false, epoch = generationEpoch } = {}) {
        const cfg = getSettings();
        const outputMode = cfg.outputMode || OUTPUT_MODE.NEW_MESSAGE;

        for (const { prompt, type } of tags) {
            if (!manual && epoch !== generationEpoch) return;
            const result = await enqueueJob({ prompt, imageType: type, outputMode, epoch, manual });
            if (!result?.url || typeof result.url !== 'string' || !result.url.trim()) {
                console.warn('[AAT-AutoGen] /sd returned empty imageUrl:', result);
                continue;
            }

            if (outputMode === OUTPUT_MODE.INLINE) {
                const ctx = getCtx();
                const msg = ctx.chat?.[messageId];
                if (!msg || msg.is_user) {
                    console.warn('[AAT-AutoGen] Inline target message missing:', messageId);
                    continue;
                }
                msg.extra = msg.extra || {};
                if (!Array.isArray(msg.extra.media)) msg.extra.media = [];
                if (!msg.extra.media.some(m => m.url === result.url)) {
                    const entry = {
                        type: 'image',
                        url: result.url,
                        title: prompt,
                        source: 'generated',
                    };
                    if (result.dims) {
                        entry.aatType = result.dims.type;
                        entry.aatWidth = result.dims.width;
                        entry.aatHeight = result.dims.height;
                    }
                    msg.extra.media.push(entry);
                }
                msg.extra.media_display = 'gallery';
                msg.extra.media_index = msg.extra.media.length - 1;
                msg.extra.inline_image = true;
                msg.extra.title = prompt;
                const msgEl = window.jQuery(`.mes[mesid="${messageId}"]`);
                if (msgEl.length && typeof appendMediaToMessage === 'function') {
                    appendMediaToMessage(msg, msgEl);
                } else {
                    console.warn('[AAT-AutoGen] Could not render inline media:', { mesId: messageId, elFound: msgEl.length });
                }
                if (typeof ctx.saveChat === 'function') await ctx.saveChat();
            }
        }
    }

    // ── Capture-phase gallery '>' interceptor (preserves dimensions on swipe) ─
    async function onGallerySwipeRight(e) {
        const swipeBtn = e.target?.closest?.('.mes_img_swipe_right');
        if (!swipeBtn) return;
        const mesEl = swipeBtn.closest('.mes[mesid]');
        if (!mesEl) return;

        const messageId = Number(mesEl.getAttribute('mesid'));
        const ctx = getCtx();
        const msg = Number.isInteger(messageId) ? ctx.chat?.[messageId] : null;
        const media = msg?.extra?.media;
        if (!Array.isArray(media) || media.length === 0) return;

        const mediaIndex = (typeof msg.extra.media_index === 'number' && msg.extra.media_index >= 0 && msg.extra.media_index < media.length)
            ? msg.extra.media_index
            : media.length - 1;

        // Only intercept when on the last slide (where '>' triggers a new generation)
        if (mediaIndex < media.length - 1) return;

        const selectedMedia = media[mediaIndex];
        if (!selectedMedia) return;

        const savedTags = getSavedTagsForMessage(msg);
        const selectedClean = cleanScenePrompt(selectedMedia.title || '');
        const matchedTag = savedTags.find(t => cleanScenePrompt(t.prompt) === selectedClean) || null;

        // Leave unrelated manual/wand images untouched
        const isTracked = Boolean(selectedMedia.aatType || selectedMedia.aatWidth || selectedMedia.aatHeight || matchedTag);
        if (!isTracked) return;

        const imageType = selectedMedia.aatType || matchedTag?.type || null;
        const dims = resolveDimensions(imageType, selectedMedia.aatWidth, selectedMedia.aatHeight);
        // If neither stored dimensions nor <pic type> aspect override applies, let ST swipe natively
        if (!dims) return;

        const prompt = cleanScenePrompt(String(selectedMedia.title || matchedTag?.prompt || '').replace(/^char\s*,\s*/i, ''));
        if (!prompt) return;

        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        if (busySwipeMessages.has(messageId)) {
            window.toastr?.info('Image swipe already generating for this message.');
            return;
        }

        busySwipeMessages.add(messageId);
        cancelAllPending('gallery swipe clicked');
        swipeBtn.classList.add('fa-fade');
        const imgEl = mesEl.querySelector('.mes_media_container .mes_img, .mes_media_container .mes_video');
        if (imgEl) imgEl.classList.add('fa-fade');

        try {
            debugLog('Intercepted gallery swipe right with preserved dimensions:', { messageId, dims, prompt });
            const result = await enqueueJob({
                prompt,
                imageType: dims.type,
                width: dims.width,
                height: dims.height,
                outputMode: OUTPUT_MODE.INLINE,
                manual: true,
            });
            if (!result?.url || typeof result.url !== 'string' || !result.url.trim()) {
                console.warn('[AAT-AutoGen] Swipe /sd returned empty imageUrl:', result);
                return;
            }

            const freshCtx = getCtx();
            const freshMsg = freshCtx.chat?.[messageId];
            if (!freshMsg) return;
            freshMsg.extra = freshMsg.extra || {};
            if (!Array.isArray(freshMsg.extra.media)) freshMsg.extra.media = [];

            freshMsg.extra.media.push({
                type: 'image',
                url: result.url,
                title: prompt,
                source: 'generated',
                aatType: dims.type,
                aatWidth: dims.width,
                aatHeight: dims.height,
            });
            freshMsg.extra.media_display = 'gallery';
            freshMsg.extra.media_index = freshMsg.extra.media.length - 1;
            freshMsg.extra.inline_image = true;
            freshMsg.extra.title = prompt;

            const $freshEl = window.jQuery(`.mes[mesid="${messageId}"]`);
            if ($freshEl.length && typeof appendMediaToMessage === 'function') {
                appendMediaToMessage(freshMsg, $freshEl);
            }
            if (typeof freshCtx.saveChat === 'function') await freshCtx.saveChat();
        } finally {
            busySwipeMessages.delete(messageId);
            swipeBtn.classList.remove('fa-fade');
            if (imgEl) imgEl.classList.remove('fa-fade');
        }
    }

    // ── Incoming AI message handler ──────────────────────────────────────────
    async function handleIncomingMessage() {
        const ctx = getCtx();
        const chat = ctx.chat || [];
        const messageId = chat.length - 1;
        const msg = chat[messageId];

        if (!msg || msg.is_user || msg.is_system || isStandaloneImageMessage(msg)) {
            updatePromptInjection();
            return;
        }

        if (!isActiveForCurrentContext()) return;

        const { tags, strippedText } = extractAndStripPicTags(msg.mes);
        updatePromptInjection();
        if (tags.length === 0) return;

        saveTagsOnMessage(msg, tags);

        if (strippedText !== msg.mes) {
            msg.mes = strippedText;
            if (Array.isArray(msg.swipes) && typeof msg.swipe_id === 'number') {
                msg.swipes[msg.swipe_id] = strippedText;
            }
            if (typeof ctx.updateMessageBlock === 'function') ctx.updateMessageBlock(messageId, msg);
            if (typeof ctx.saveChat === 'function') await ctx.saveChat();
        }

        syncMessageButtons();

        const cfg = getSettings();
        if (cfg.triggerMode === TRIGGER_MODE.MANUAL) {
            debugLog('Manual mode: saved scene tags without auto-generating.');
            return;
        }

        const delayMs = Math.max(0, parseInt(cfg.generationDelayMs, 10) || 0);
        const epoch = generationEpoch;
        const msgRef = msg;

        const timerId = setTimeout(async () => {
            pendingTimers.delete(timerId);
            if (epoch !== generationEpoch || !isActiveForCurrentContext()) return;

            const currentCtx = getCtx();
            const currentMsg = currentCtx.chat?.[messageId];
            if (!currentMsg || currentMsg !== msgRef || currentMsg.is_user) return;

            await runTagsForMessage(messageId, tags, { manual: false, epoch });
        }, delayMs);

        pendingTimers.add(timerId);
    }

    // ── Edit Scene Tags Popup ────────────────────────────────────────────────
    async function openEditTagsPopup(mesId) {
        const ctx = getCtx();
        const msg = ctx.chat?.[mesId];
        if (!msg) return;
        const tags = getSavedTagsForMessage(msg);
        const current = tags[0] || { prompt: '', type: getSettings().defaultType || 'portrait' };

        const presets = ['nude', 'topless', 'bottomless', 'towel', 'naked_towel', 'bathrobe', 'underwear', 'unbuttoned', 'wet'];
        const chipsHtml = presets
            .map(t => `<button type="button" class="menu_button aat-quick-chip" data-tag="${t}" style="width:auto; padding:2px 8px; font-size:0.8em;">+${t}</button>`)
            .join(' ');

        const html = `
            <div style="display:flex; flex-direction:column; gap:10px;">
                <h3 style="margin:0;">Edit Scene Tags</h3>
                <div style="display:flex; align-items:center; gap:8px;">
                    <label for="aat-edit-type" style="white-space:nowrap;"><b>Aspect / Type:</b></label>
                    <select id="aat-edit-type" class="text_pole" style="flex:1;">
                        <option value="portrait">portrait (768×1344)</option>
                        <option value="closeup">closeup (832×1216)</option>
                        <option value="square">square (1024×1024)</option>
                        <option value="landscape">landscape (1344×768)</option>
                        <option value="scene">scene (1344×768)</option>
                    </select>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">
                    <span style="font-size:0.82em; color:#aaa;">Quick add:</span>
                    ${chipsHtml}
                </div>
                <textarea id="aat-edit-prompt" class="text_pole" rows="6" style="width:100%; font-family:monospace; font-size:12px;"></textarea>
                <small style="color:#aaa;">Updating tags also updates the active inline slide metadata so future &gt; swipes keep your changes.</small>
            </div>
        `;

        const popup = new ctx.Popup(html, ctx.POPUP_TYPE.TEXT, '', {
            okButton: 'Save & Generate',
            cancelButton: 'Cancel',
            wide: true,
        });

        let editedPrompt = current.prompt;
        let editedType = current.type || 'portrait';
        let saveOnly = false;

        popup.onClosing = () => {
            const pEl = document.getElementById('aat-edit-prompt');
            const tEl = document.getElementById('aat-edit-type');
            if (pEl) editedPrompt = cleanScenePrompt(pEl.value);
            if (tEl) editedType = tEl.value;
            return true;
        };

        const controls = window.jQuery(popup.dlg).find('.popup-controls');
        const saveBtn = window.jQuery('<button type="button" class="menu_button" style="width:auto; padding:0 12px;">Save Only</button>');
        saveBtn.on('click', () => {
            saveOnly = true;
            popup.completeAffirmative();
        });
        controls.prepend(saveBtn);

        setTimeout(() => {
            const pEl = document.getElementById('aat-edit-prompt');
            const tEl = document.getElementById('aat-edit-type');
            if (pEl) pEl.value = current.prompt || '';
            if (tEl) tEl.value = normalizeImageType(current.type);
            popup.dlg.querySelectorAll('.aat-quick-chip').forEach((chip) => {
                chip.addEventListener('click', () => {
                    if (!pEl) return;
                    const tag = chip.getAttribute('data-tag');
                    const parts = pEl.value.split(',').map(s => s.trim()).filter(Boolean);
                    if (!parts.some(p => p.toLowerCase() === tag.toLowerCase())) {
                        parts.push(tag);
                        pEl.value = parts.join(', ');
                    }
                    pEl.focus();
                });
            });
        }, 0);

        const result = await popup.show();
        if (result !== ctx.POPUP_RESULT.AFFIRMATIVE) return;
        if (!editedPrompt) {
            window.toastr?.warning('Scene prompt cannot be empty.');
            return;
        }

        const freshCtx = getCtx();
        const freshMsg = freshCtx.chat?.[mesId];
        if (!freshMsg) return;

        const updatedTags = [{ prompt: editedPrompt, type: normalizeImageType(editedType) }, ...tags.slice(1)];
        saveTagsOnMessage(freshMsg, updatedTags);

        // Keep active inline media slide synced so '>' swipes reuse the edited prompt + dimensions
        if (Array.isArray(freshMsg.extra?.media) && freshMsg.extra.media.length > 0) {
            const idx = (typeof freshMsg.extra.media_index === 'number' && freshMsg.extra.media_index >= 0 && freshMsg.extra.media_index < freshMsg.extra.media.length)
                ? freshMsg.extra.media_index
                : freshMsg.extra.media.length - 1;
            const slide = freshMsg.extra.media[idx];
            if (slide) {
                slide.title = editedPrompt;
                const dims = resolveDimensions(editedType);
                if (dims) {
                    slide.aatType = dims.type;
                    slide.aatWidth = dims.width;
                    slide.aatHeight = dims.height;
                }
            }
            freshMsg.extra.title = editedPrompt;
        }

        if (typeof freshCtx.saveChat === 'function') await freshCtx.saveChat();
        syncMessageButtons();

        if (saveOnly) {
            window.toastr?.success('Scene tags updated.');
            return;
        }

        cancelAllPending('manual edit & generate');
        await runTagsForMessage(mesId, [updatedTags[0]], { manual: true });
    }

    // ── 1-Click Per-Message Quick Generate Button ────────────────────────────
    function syncMessageButtons() {
        const ctx = getCtx();
        const chat = ctx.chat || [];
        document.querySelectorAll('#chat .mes[mesid]').forEach((mesEl) => {
            const mesId = parseInt(mesEl.getAttribute('mesid'), 10);
            const msg = Number.isInteger(mesId) ? chat[mesId] : null;
            const existing = mesEl.querySelector('.aat-autogen-btn');
            const existingEdit = mesEl.querySelector('.aat-autogen-edit-btn');

            if (!msg || msg.is_user || msg.is_system || isStandaloneImageMessage(msg)) {
                if (existing) existing.remove();
                if (existingEdit) existingEdit.remove();
                return;
            }

            const tags = getSavedTagsForMessage(msg);
            if (tags.length === 0) {
                if (existing) existing.remove();
                if (existingEdit) existingEdit.remove();
                return;
            }

            const tooltip = `Generate scene image (${tags[0].type}): ${tags[0].prompt}`;
            if (existing) {
                existing.title = tooltip;
                return;
            }

            const buttonsBar = mesEl.querySelector('.mes_buttons');
            if (!buttonsBar) return;

            const btn = document.createElement('div');
            btn.className = 'mes_button fa-solid fa-image interactable aat-autogen-btn';
            btn.title = tooltip;
            btn.style.cursor = 'pointer';
            btn.addEventListener('click', async (e) => {
                e.preventDefault();
                e.stopPropagation();
                const freshCtx = getCtx();
                const freshMsg = freshCtx.chat?.[mesId];
                const freshTags = getSavedTagsForMessage(freshMsg);
                if (freshTags.length === 0) {
                    window.toastr?.warning('No saved scene tags found on this message.');
                    return;
                }
                cancelAllPending('manual button clicked');
                btn.style.opacity = '0.45';
                try {
                    await runTagsForMessage(mesId, freshTags, { manual: true });
                } finally {
                    btn.style.opacity = '';
                }
            });

            const editBtn = document.createElement('div');
            editBtn.className = 'mes_button fa-solid fa-pen-to-square interactable aat-autogen-edit-btn';
            editBtn.title = `Edit scene tags (${tags[0].type})`;
            editBtn.style.cursor = 'pointer';
            editBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openEditTagsPopup(mesId);
            });

            const extraBtn = buttonsBar.querySelector('.extraMesButtonsHint');
            if (extraBtn) {
                buttonsBar.insertBefore(btn, extraBtn);
                buttonsBar.insertBefore(editBtn, btn);
            } else {
                buttonsBar.prepend(btn);
                buttonsBar.prepend(editBtn);
            }
        });
    }

    // ── Settings UI (Collapsible Sub-Section inside Auto Appearance Tagger) ──
    const section = document.createElement('div');
    section.id = 'aat-autogen-section';
    section.style.marginTop = '12px';
    section.innerHTML = `
        <hr style="margin: 14px 0 10px 0;">
        <div style="font-size: 1.05em; margin-bottom: 8px;"><b>Auto Image Generation</b></div>
                <label style="display:flex; align-items:center; gap:8px; margin-bottom: 6px;">
                    <input type="checkbox" id="aat-ag-enabled">
                    <b>Enable Auto Image Generation</b>
                </label>

                <label style="display:flex; align-items:center; gap:8px; margin-bottom: 4px; color: #ff6b6b;">
                    <input type="checkbox" id="aat-ag-chat-disabled">
                    Disable for THIS chat only
                </label>

                <label id="aat-ag-char-row" style="display:flex; align-items:center; gap:8px; margin-bottom: 10px; color: #ff9f43;">
                    <input type="checkbox" id="aat-ag-char-disabled">
                    <span id="aat-ag-char-label">Disable for THIS character</span>
                </label>

                <label style="display:block; margin-bottom: 3px;">Output Mode:</label>
                <select id="aat-ag-output-mode" class="text_pole" style="width: 100%; margin-bottom: 8px;">
                    <option value="new_message">Separate Image Message (native /sd, like Wand)</option>
                    <option value="inline">Inline in RP Message (media gallery)</option>
                </select>

                <label style="display:block; margin-bottom: 3px;">Trigger Frequency:</label>
                <select id="aat-ag-trigger-mode" class="text_pole" style="width: 100%; margin-bottom: 6px;">
                    <option value="every">Every AI message</option>
                    <option value="every_n">Every N AI messages</option>
                    <option value="scene_change">Only when scene changes (LLM decides)</option>
                    <option value="manual">Manual only (strip tags + 1-click button)</option>
                </select>

                <div id="aat-ag-every-n-row" style="display:none; align-items:center; gap:8px; margin-bottom: 8px;">
                    <label for="aat-ag-every-n" style="flex:1;">Generate every N AI messages:</label>
                    <input type="number" id="aat-ag-every-n" class="text_pole" min="2" max="20" step="1" style="width: 70px;">
                </div>

                <label style="display:flex; align-items:center; gap:8px; margin-bottom: 10px;">
                    <input type="checkbox" id="aat-ag-use-type-res">
                    Use &lt;pic type&gt; SDXL aspect ratios (off = ST sliders)
                </label>

                <div style="display:flex; gap:10px; margin-bottom: 10px;">
                    <div style="flex:1;">
                        <label for="aat-ag-delay" style="display:block; font-size:0.9em;">Delay (ms):</label>
                        <input type="number" id="aat-ag-delay" class="text_pole" min="0" max="30000" step="500" style="width:100%;">
                    </div>
                    <div style="width: 95px;">
                        <label for="aat-ag-concurrency" style="display:block; font-size:0.9em;">Concurrency:</label>
                        <input type="number" id="aat-ag-concurrency" class="text_pole" min="1" max="4" step="1" style="width:100%;">
                    </div>
                </div>
                <small style="display:block; color:#aaa; margin-bottom:10px;">
                    Keep concurrency at 1 &amp; delay at 5000 ms on 8 GB VRAM. Swiping, regenerating, or sending a new message cancels the countdown automatically.
                </small>

                <label style="display:flex; align-items:center; gap:8px; margin-bottom: 6px;">
                    <input type="checkbox" id="aat-ag-inject-enabled">
                    Inject Scene Tagging Rules (System, Depth 1)
                </label>

                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                    <label for="aat-ag-template">Scene Prompt Template:</label>
                    <button id="aat-ag-reset-template" type="button" class="menu_button" style="width:auto; padding:2px 8px; font-size:0.85em;">Reset Default</button>
                </div>
                <textarea id="aat-ag-template" class="text_pole" rows="8" style="width:100%; font-family:monospace; font-size:12px; margin-bottom:6px;"></textarea>
                <div class="flex-container flexFlowColumn" style="margin-top:8px;">
                    <label for="aat-ag-style-suffix"><small><b>Global Artist / Style / LoRA Suffix</b> (auto-appended to every generated image):</small></label>
                    <textarea id="aat-ag-style-suffix" class="text_pole" rows="2" placeholder="@puri \(wettypeach\), (@taiyang yu:0.7), @hintobento, (@riz:1.5), <lora:name:1>"></textarea>
                </div>
                <small style="display:block; color:#aaa;">
                    Tip: Uncheck <b>Image Generation → Chat Message Visibility → Slash Command</b> so separate image messages stay out of LLM context.
                </small>
    `;
    parentContainer.appendChild(section);

    function syncUI() {
        const cfg = getSettings();
        document.getElementById('aat-ag-enabled').checked = Boolean(cfg.enabled);
        document.getElementById('aat-ag-chat-disabled').checked = isChatDisabled();

        const charKey = getCurrentCharKey();
        const charRow = document.getElementById('aat-ag-char-row');
        const charChk = document.getElementById('aat-ag-char-disabled');
        if (charKey) {
            charRow.style.display = 'flex';
            charChk.checked = isCharDisabled();
            const name = getCtx().characters?.[getCtx().characterId]?.name || charKey;
            document.getElementById('aat-ag-char-label').textContent = `Disable for THIS character (${name})`;
        } else {
            charRow.style.display = 'none';
        }

        document.getElementById('aat-ag-output-mode').value = cfg.outputMode || OUTPUT_MODE.NEW_MESSAGE;
        document.getElementById('aat-ag-trigger-mode').value = cfg.triggerMode || TRIGGER_MODE.EVERY;
        document.getElementById('aat-ag-every-n-row').style.display = cfg.triggerMode === TRIGGER_MODE.EVERY_N ? 'flex' : 'none';
        document.getElementById('aat-ag-every-n').value = cfg.everyN || 2;
        document.getElementById('aat-ag-use-type-res').checked = Boolean(cfg.useTypeResolution);
        document.getElementById('aat-ag-delay').value = cfg.generationDelayMs ?? 5000;
        document.getElementById('aat-ag-concurrency').value = cfg.queueConcurrency || 1;
        document.getElementById('aat-ag-inject-enabled').checked = Boolean(cfg.promptInjectionEnabled);
        document.getElementById('aat-ag-template').value = cfg.promptTemplate || '';
        const styleSuffixEl = document.getElementById('aat-ag-style-suffix');
        if (styleSuffixEl) styleSuffixEl.value = cfg.styleSuffix || '';
    }

    document.getElementById('aat-ag-enabled').addEventListener('change', (e) => {
        getSettings().enabled = e.target.checked;
        if (!e.target.checked) cancelAllPending('disabled globally');
        updatePromptInjection();
        saveSettings();
    });

    document.getElementById('aat-ag-chat-disabled').addEventListener('change', (e) => {
        setChatDisabled(e.target.checked);
        if (e.target.checked) cancelAllPending('chat disabled');
        updatePromptInjection();
    });

    document.getElementById('aat-ag-char-disabled').addEventListener('change', (e) => {
        setCharDisabled(e.target.checked);
        if (e.target.checked) cancelAllPending('character disabled');
        updatePromptInjection();
    });

    document.getElementById('aat-ag-output-mode').addEventListener('change', (e) => {
        getSettings().outputMode = e.target.value;
        saveSettings();
    });

    document.getElementById('aat-ag-trigger-mode').addEventListener('change', (e) => {
        getSettings().triggerMode = e.target.value;
        syncUI();
        updatePromptInjection();
        saveSettings();
    });

    document.getElementById('aat-ag-every-n').addEventListener('input', (e) => {
        const val = Math.max(2, Math.min(20, parseInt(e.target.value, 10) || 2));
        getSettings().everyN = val;
        updatePromptInjection();
        saveSettings();
    });

    document.getElementById('aat-ag-use-type-res').addEventListener('change', (e) => {
        getSettings().useTypeResolution = e.target.checked;
        saveSettings();
    });

    document.getElementById('aat-ag-delay').addEventListener('input', (e) => {
        getSettings().generationDelayMs = Math.max(0, Math.min(30000, parseInt(e.target.value, 10) || 0));
        saveSettings();
    });

    document.getElementById('aat-ag-concurrency').addEventListener('input', (e) => {
        getSettings().queueConcurrency = Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 1));
        saveSettings();
    });

    document.getElementById('aat-ag-inject-enabled').addEventListener('change', (e) => {
        getSettings().promptInjectionEnabled = e.target.checked;
        updatePromptInjection();
        saveSettings();
    });

    document.getElementById('aat-ag-template').addEventListener('input', (e) => {
        getSettings().promptTemplate = e.target.value;
        updatePromptInjection();
        saveSettings();
    });
    document.getElementById('aat-ag-style-suffix')?.addEventListener('input', (e) => {
        getSettings().styleSuffix = e.target.value;
        saveSettings();
    });

    document.getElementById('aat-ag-reset-template').addEventListener('click', () => {
        getSettings().promptTemplate = DEFAULT_SCENE_TEMPLATE;
        document.getElementById('aat-ag-template').value = DEFAULT_SCENE_TEMPLATE;
        updatePromptInjection();
        saveSettings();
        window.toastr?.info('Scene prompt template reset to 4-line default.');
    });

    // Capture phase beats ST's native bubble handler on the last slide
    document.addEventListener('click', onGallerySwipeRight, true);

    // ── Event listeners ──────────────────────────────────────────────────────
    const ctx = getCtx();
    const es = ctx.eventSource;
    const ev = ctx.eventTypes || ctx.event_types || {};

    if (es && typeof es.on === 'function') {
        es.on(ev.CHAT_CHANGED || 'chat_id_changed', () => {
            cancelAllPending('chat changed');
            syncUI();
            updatePromptInjection();
            setTimeout(syncMessageButtons, 150);
        });
        es.on(ev.GENERATION_STARTED || 'generation_started', (type, _params, dryRun) => {
            if (dryRun || type === 'quiet') return;
            cancelAllPending(`new LLM generation started (${type || 'normal'})`);
        });
        es.on(ev.MESSAGE_SWIPED || 'message_swiped', () => {
            cancelAllPending('message swiped');
            setTimeout(syncMessageButtons, 100);
        });
        es.on(ev.MESSAGE_DELETED || 'message_deleted', () => {
            cancelAllPending('message deleted');
            updatePromptInjection();
        });
        es.on(ev.CHARACTER_MESSAGE_RENDERED || 'character_message_rendered', () => setTimeout(syncMessageButtons, 50));
        es.on(ev.MESSAGE_RECEIVED || 'message_received', handleIncomingMessage);
    }

    syncUI();
    updatePromptInjection();
    setTimeout(syncMessageButtons, 300);
    console.log('[AAT-AutoGen] Module initialized.');
}
