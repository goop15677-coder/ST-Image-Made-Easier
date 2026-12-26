<div align="center">

![Image Made Easier Banner](banner.jpg)

# Image Made Easier (IME) for SillyTavern

*(Formerly **Auto Appearance Tagger**)*

**Consistent character appearances + automatic scene images in SillyTavern — zero extra LLM calls, zero Python backends.**

![Version](https://img.shields.io/badge/version-1.5.0-blue?style=for-the-badge)
![SillyTavern](https://img.shields.io/badge/SillyTavern-Extension-7c3aed?style=for-the-badge)
![Runtime](https://img.shields.io/badge/AI-In--Browser%20WASM-0ea5e9?style=for-the-badge)
![Pipeline](https://img.shields.io/badge/AutoGen-Single%20LLM%20Call-10b981?style=for-the-badge)

[Features](#-features) • [Installation](#-installation) • [How to Use](#-how-to-use) • [Configuration](#-configuration) • [Limitations](#-limitations) • [Roadmap](#-roadmap) • [Credits](#-credits)

</div>

---

> [!IMPORTANT]
> **Prerequisite:** SillyTavern's built-in **Image Generation** extension must be enabled and connected to a working backend (Forge Neo, A1111, ComfyUI, etc.) so `/sd` works normally.

<details>
<summary><b>✨ What's New in v1.5.0 (Click to expand)</b></summary>

- **Renamed to Image Made Easier (IME)** with a single flattened settings drawer (no nested submenus).
- **Auto Image Generation (Single-LLM-Call):** Piggybacks a hidden Danbooru `<pic prompt="..." type="...">` tag onto your normal RP reply, strips it cleanly from chat/context/swipes, and fires SillyTavern's native `/sd`.
- **Ephemeral Web Worker (`tagger-worker.js`):** Runs WD Tagger & YOLO off the main thread and terminates immediately after tagging to free RAM/VRAM.
- **Quick-Edit Character Appearance Tags:** New **Tags** icon beside the **Camera** icon to view, edit, and save `#sd_character_prompt` (with **Shareable** toggle) in one click.
- **Per-Message Generate & Edit Scene Tags:** New icons beside the edit message button to re-roll any scene or open the **Edit Scene Tags** modal with 1-click clothing/state preset chips (`nude`, `towel`, `bathrobe`, etc.).
- **Global Artist / Style / LoRA Suffix:** Set static artist tags, quality tags, or LoRAs once in settings to append them automatically to every generation without burning LLM context.
- **Tuned Age Slider & Permanent-Traits Cleanup:** Strips outfits, poses, and expressions from the character prefix, and caps `StS_Age_Slider_Illustrious_v1` at `2.0` for mature characters to avoid old-age artifacts.
- **Persistent Settings + Reset Default:** Migrated the tagger LLM prompt from `localStorage` to SillyTavern's `extensionSettings` with **Reset Default** buttons.

</details>

---

## 🎯 Features

### 1. Auto Appearance Tagger
| Capability | How It Works |
| :--- | :--- |
| **100% In-Browser AI** | Runs YOLO (anime face detection) and WD Tagger (`ViT`, `ViT-Large`, or `EVA v3`) via WebAssembly inside a disposable Web Worker that terminates after tagging to free RAM/VRAM. |
| **Smart Image Scraping** | Pulls images from the Avatar, Creator Notes, First Message, Alternate Greetings, and Lorebooks—with checkboxes to skip banners or memes. |
| **Face Crop & 70% Filter** | ADetailer-style 448×448 face cropping for facial detail, combined with a 70% frequency filter to drop one-off outfits, poses, and backgrounds. |
| **Permanent-Traits LLM Cleanup** | Merges visual tags with the character card to output *only* permanent physical traits (hair, eyes, skin, build, archetype, permanent accessories). |
| **Tuned Age Slider LoRA** | Automatically maps character age to `StS_Age_Slider_Illustrious_v1` weights (Young Adult `0.8–1.2`, Adult `1.2–1.6`, Mature `1.6–2.0`). |
| **Quick-Edit Tags Button** | Dedicated **Tags** icon right next to the **Camera** icon to tweak `#sd_character_prompt` and toggle **Shareable** anytime. |

### 2. Auto Image Generation
| Capability | How It Works |
| :--- | :--- |
| **Zero Extra LLM Calls** | Injects a lean `<pic prompt="..." type="...">` rule into your active RP reply, strips the ghost tag cleanly from chat/context/swipes, and fires `/sd`. |
| **Per-Message Controls** | Click **Edit Scene Tags** or **Generate** beside any message's edit button to tweak tags, apply 1-click clothing/state chips, or re-roll the image. |
| **Global Style / LoRA Suffix** | Paste static artist tags, quality tags, or LoRAs once in settings to append them to every image without wasting LLM context. |
| **Clothing Continuity & POV** | Keeps the current outfit or undressed state across turns instead of snapping back to the character card default. |
| **SDXL Aspect Ratio Presets** | Maps `<pic type="...">` (`portrait`, `closeup`, `square`, `landscape`, `scene`) directly to clean SDXL resolutions. |
| **VRAM-Friendly Queue** | Cancellable countdown delay (default `5000 ms`), concurrency cap (default `1`), flexible triggers, and per-chat / per-character kill switches. |

---

## 🚀 Installation

1. Open SillyTavern and go to **Extensions → Install extension**.
2. Paste this repository URL: `https://github.com/goop15677-coder/ST-Image-Made-Easier`
3. Click **Install** and hard-refresh SillyTavern (**Ctrl + Shift + R**).

> [!TIP]
> Existing installs pointing to `ST-Appearance-Tagger` remain compatible via GitHub redirect and preserve your saved settings.

---

## 🛠 How to Use

### Step 1 — Extract Character Appearance Tags
1. Select a character and click the **Camera** icon next to the Delete (Skull) button. Click the **Tags** icon beside it anytime to quick-edit saved appearance tags directly.

<p align="center">
  <img src="camera-button.png" alt="Camera and Character Tags Buttons" width="420" />
</p>

2. Uncheck any banners, memes, or extra characters, then click **Process Selected Images**.

<p align="center">
  <img src="image-selection.png" alt="Image Selection" width="760" />
</p>

3. Watch the worker detect the face, crop it, and extract raw tags in real time.

<p align="center">
  <img src="ui-preview.png" alt="UI Preview" width="760" />
</p>

4. Review the raw tags → click **Send to LLM** → review the final permanent traits and click **Save to Character**.

### Step 2 — Roleplay with Auto Image Generation
1. Open **Extensions → Image Made Easier (IME)**, scroll past the divider to **Auto Image Generation**, and enable it.
2. *(Optional)* Paste your preferred artist tags, quality tags, or LoRAs into **Global Artist / Style / LoRA Suffix**.
3. Chat normally—images generate automatically after each reply. Use the **Edit Scene Tags** and **Generate** buttons beside the message edit icon to tweak tags, apply clothing preset chips, or re-roll any scene on the fly.

<p align="center">
  <img src="message-buttons.png" alt="Message Generate and Edit Scene Tags Buttons" width="760" />
</p>

---

## ⚙ Configuration

Inside **Extensions → Image Made Easier (IME)**, you can:
- Switch Tagger models (`ViT`, `ViT-Large`, `EVA v3`), tune WD/YOLO confidence thresholds, or import local `.onnx` models if HuggingFace is blocked in your region.
- Customize both the **Tagger LLM Prompt Template** and **Scene Prompt Template** (saved to SillyTavern's `extensionSettings` with **Reset Default** buttons).
- Configure output mode (**Separate Image Message** or **Inline Gallery**), trigger frequency (**Every message**, **Every N**, **Scene change**, **Manual only**), SDXL aspect ratio presets, countdown delay, concurrency, and Global Style Suffix.

> [!NOTE]
> **Age Slider LoRA:** The default tagger prompt includes `<lora:StS_Age_Slider_Illustrious_v1:WEIGHT>`. If you don't have this LoRA installed, Forge/A1111 will simply ignore it—or you can edit/remove it directly in the **LLM Prompt Template** box.

---

## 🚧 Limitations

> [!WARNING]
> **Single-Character Cards Only:** IME is built for solo (one-character) cards. Multi-character cards will confuse both the face/tag scraper and the single Character Prefix injection, causing traits to bleed across characters or break. Multi-character card support is not planned.

- **Group Chats:** Not currently supported (fairly straightforward to add, so it may be implemented if requested).
- **LLM Instruction Following:** Auto-tagging depends on your active LLM outputting valid `<pic>` tags. Smaller or heavily quantized models may occasionally skip or malform tags—use the per-message **Edit Scene Tags** or **Generate** buttons whenever that happens.
- **First-Run Model Download:** In-browser ONNX models (WD Tagger + YOLO) download once from HuggingFace on first use unless imported locally.

---

## 🗺 Roadmap

- [ ] **Dedicated Dress / Outfit Tracker** — Hard state pinning to lock current clothing (or undressed states) across long roleplays without relying solely on LLM memory.
- [ ] **Style / Checkpoint Preset Switcher** — One-click presets for swapping Global Artist / Style / LoRA suffixes and negative prompts.
- [ ] **Smart `img2img` Continuity** — Denoise-controlled follow-ups for subtle expression and pose shifts within the same scene.
- [ ] **Group Chat Support *(if requested)*** — Per-character prefix routing for SillyTavern group chats.

---

## 🙏 Credits

- Created by **goop15677-coder**.
- **WD Tagger Models:** [SmilingWolf](https://huggingface.co/SmilingWolf)
- **Anime Face Detection (YOLO):** [deepghs](https://huggingface.co/deepghs)
- **Screenshot Mascot:** **"Roe"** character card by **Quixote** (on WyvernChat).
- Special thanks to the **SillyTavern** community.
