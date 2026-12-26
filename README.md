![Image Made Easier Banner](banner.jpg)

# Image Made Easier (IME) for SillyTavern

*(Formerly **Auto Appearance Tagger**)*

An all-in-one Stable Diffusion workflow extension for SillyTavern. **IME** combines an **in-browser character appearance tagger** (YOLO face detection + WD Tagger running inside a disposable Web Worker) with a **single-LLM-call Auto Image Generation** pipeline—giving you consistent character appearances and automatic scene images without extra LLM calls or a Python backend.

---

## ✨ What's New in v1.5.0
- **Renamed to Image Made Easier (IME)** with a single flattened settings drawer (no nested submenus).
- **Auto Image Generation (Single-LLM-Call):** Piggybacks a hidden Danbooru `<pic prompt="..." type="...">` tag onto your normal RP reply, strips it cleanly from chat/context/swipes, and fires SillyTavern's native `/sd`.
- **Ephemeral Web Worker (`tagger-worker.js`):** Runs WD Tagger & YOLO off the main thread and terminates immediately after tagging to free RAM/VRAM.
- **Quick-Edit Character Appearance Tags:** New **Tags** icon right next to the **Camera** icon to view, edit, and save `#sd_character_prompt` (with **Shareable** toggle) in one click.
- **Per-Message Generate & Edit Scene Tags:** New icons beside the message edit button to re-roll any scene or open the **Edit Scene Tags** modal with 1-click clothing/state preset chips (`nude`, `towel`, `bathrobe`, etc.).
- **Global Artist / Style / LoRA Suffix:** Set static artist tags, quality tags, or LoRAs once in settings to append them automatically to every generation without burning LLM context.
- **Tuned Age Slider & Permanent-Traits Cleanup:** Strips outfits, poses, and expressions from the character prefix, and caps `StS_Age_Slider_Illustrious_v1` at `2.0` for mature characters to prevent old-age artifacts.
- **Persistent Settings + Reset Default:** Migrated the tagger LLM prompt from `localStorage` to SillyTavern's `extensionSettings` with **Reset Default** buttons.

---

## 🎯 Features

### 1. Auto Appearance Tagger
- **100% In-Browser AI:** Runs YOLO (anime face detection) and WD Tagger (`ViT`, `ViT-Large`, or `EVA v3`) via WebAssembly inside a disposable Web Worker. No external Python server required.
- **Smart Image Scraping:** Automatically gathers images from the Avatar, Creator Notes, First Message, Alternate Greetings, and Lorebooks.
- **ADetailer-Style Face Cropping & 70% Frequency Filter:** Crops the largest face to 448×448 for facial detail while dropping one-off poses, outfits, and backgrounds.
- **Permanent-Traits-Only LLM Cleanup:** Merges visual tags with the character card description to keep only permanent physical traits (hair, eyes, skin, build, archetype, permanent accessories).
- **Automatic Age Slider LoRA:** Maps character age to `StS_Age_Slider_Illustrious_v1` weights (Young Adult `0.8–1.2`, Adult `1.2–1.6`, Mature `1.6–2.0`).

### 2. Auto Image Generation
- **Zero Extra LLM Calls:** Generates scene prompts in the same pass as your RP message via a lean `<pic prompt="..." type="...">` ghost tag.
- **Clothing Continuity & POV Rules:** Instructs the LLM to maintain the current outfit/undressed state across turns instead of snapping back to the character card default.
- **SDXL Aspect Ratio Presets:** Maps `<pic type="...">` (`portrait`, `closeup`, `square`, `landscape`, `scene`) directly to clean SDXL resolutions.
- **Flexible Output & Triggers:** Choose **Separate Image Message** or **Inline Gallery**; trigger on **Every message**, **Every N messages**, **Scene change**, or **Manual only**; toggle per-chat or per-character kill switches anytime.
- **VRAM-Friendly Queue:** Cancellable countdown delay (default `5000 ms`) and concurrency cap (default `1`) so swiping, editing, or regenerating cancels pending renders.

---

## 📋 Prerequisites
- SillyTavern's built-in **Image Generation** extension must be enabled and connected to a working backend (Forge Neo, A1111, ComfyUI, etc.) so `/sd` works normally.

## 🚀 Installation
1. Open SillyTavern and go to **Extensions → Install extension**.
2. Paste this repository URL: `https://github.com/goop15677-coder/ST-Image-Made-Easier` *(Existing installs from `ST-Appearance-Tagger` remain compatible via GitHub redirect and keep saved settings.)*
3. Click **Install** and hard-refresh SillyTavern (**Ctrl + Shift + R**).

---

## 🛠 How to Use

### Step 1: Extract Character Appearance Tags
1. Select a character and click the **Camera** icon next to the Delete (Skull) button. You can also click the **Tags** icon beside it anytime to quick-edit saved appearance tags directly.

![Camera and Character Tags Buttons](camera-button.png)

2. Uncheck any banners, memes, or extra characters, then click **Process Selected Images**.

![Image Selection](image-selection.png)

3. Watch the worker detect the face, crop it, and extract raw tags in real time.

![UI Preview](ui-preview.png)

4. Review the raw tags → click **Send to LLM** → review the final permanent traits and click **Save to Character**.

### Step 2: Roleplay with Auto Image Generation
1. Open **Extensions → Image Made Easier (IME)**, scroll past the divider to **Auto Image Generation**, and enable it.
2. *(Optional)* Paste your preferred artist tags, quality tags, or LoRAs into **Global Artist / Style / LoRA Suffix**.
3. Chat normally—images generate automatically after each reply. Use the **Edit Scene Tags** and **Generate** buttons beside the message edit icon to tweak tags, apply clothing preset chips, or re-roll any scene on the fly.

![Message Generate and Edit Scene Tags Buttons](message-buttons.png)

---

## ⚙ Configuration & Tips
Inside **Extensions → Image Made Easier (IME)**, you can:
- Switch Tagger models (`ViT`, `ViT-Large`, `EVA v3`), tune WD/YOLO thresholds, or import local `.onnx` models if HuggingFace is blocked in your region.
- Customize both the **Tagger LLM Prompt Template** and **Scene Prompt Template** (both saved to SillyTavern's `extensionSettings` with **Reset Default** buttons).
- Adjust output mode, trigger frequency, SDXL aspect ratio presets, countdown delay, concurrency, and Global Style Suffix.
- **Note on Age Slider LoRA:** The default tagger prompt includes `<lora:StS_Age_Slider_Illustrious_v1:WEIGHT>`. If you don't have this LoRA installed, Forge/A1111 will simply ignore it—or you can edit/remove it directly in the **LLM Prompt Template** box.

---

## 🚧 Limitations
- **Single-Character Cards Only:** IME is built for solo (one-character) cards. Multi-character cards will confuse both the face/tag scraper and the single Character Prefix injection, causing traits to bleed across characters or break. Multi-character card support is not planned.
- **Group Chats:** Not currently supported (fairly straightforward to add, so it may be implemented if requested).
- **LLM Instruction Following:** Auto-tagging depends on your active LLM outputting valid `<pic>` tags. Smaller or heavily quantized models may occasionally skip or malform tags—when that happens, use the per-message **Edit Scene Tags** or **Generate** buttons.
- **First-Run Model Download:** In-browser ONNX models (WD Tagger + YOLO) download once from HuggingFace on first use unless imported locally.

## 🗺 Planned Features
- **Dedicated Dress / Outfit Tracker:** Hard state pinning to lock current clothing (or undressed states) across long roleplays without relying solely on LLM memory.
- **Style / Checkpoint Preset Switcher:** One-click presets for swapping Global Artist / Style / LoRA suffixes and negative prompts.
- **Smart `img2img` Continuity:** Denoise-controlled follow-ups for subtle expression and pose shifts within the same scene.
- **Group Chat Support *(if requested)*:** Per-character prefix routing for SillyTavern group chats.

---

## Credits
Created by **goop15677-coder**.
Special thanks to **SmilingWolf** for the WD Tagger models, **deepghs** for the anime face detection model, and the **SillyTavern** community.
