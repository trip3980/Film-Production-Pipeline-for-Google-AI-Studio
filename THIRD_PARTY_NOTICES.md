# Third-Party Software Notices & Open-Source Attribution

This document contains licensing, copyright, and attribution notices for open-source projects, tools, libraries, model architectures, and architectural references integrated into or referenced by this project.

---

## 1. Ultimate Vocal Remover GUI (UVR5)
- **Project Name**: Ultimate Vocal Remover GUI
- **Purpose**: Reference architecture and workflow model for GUI-based source separation, stem routing, and audio preprocessing
- **Source URL**: https://github.com/Anjok07/ultimatevocalremovergui
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Referenced only (independent clean-room greenfield implementation; zero copied proprietary code)
- **Model-Weight Handling**: None bundled; external model weights must be explicitly user-supplied or fetched with verified hashes
- **Required Attribution**: Copyright (c) 2022-2026 Anjok07 and the Ultimate Vocal Remover developers
- **Verification Status**: Verified clean reference boundary
- **Notes**: OpenStem and Google Flow Feature-Film Studio are independent implementations with zero official affiliation, certification, or endorsement by the original UVR developers.

---

## 2. audio-separator
- **Project Name**: audio-separator
- **Purpose**: Python audio separation backend bridge for UVR, MDX-Net, VR Arch, and Demucs architectures
- **Source URL**: https://github.com/nomadkaraoke/python-audio-separator
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Referenced / delegated external host integration
- **Model-Weight Handling**: None bundled; downloaded via user-verified checksums only
- **Required Attribution**: Copyright (c) 2023-2026 nomadkaraoke and audio-separator contributors
- **Verification Status**: Verified external integration interface
- **Notes**: Backend executed only when local Python environment and dependencies pass system readiness checks.

---

## 3. Demucs
- **Project Name**: Demucs (Hybrid Transformer Source Separation)
- **Purpose**: High-fidelity music source separation (drums, bass, vocals, other)
- **Source URL**: https://github.com/facebookresearch/demucs
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Referenced / external backend runner
- **Model-Weight Handling**: None bundled; weights fetched strictly on-demand with checksum verification
- **Required Attribution**: Copyright (c) Meta Platforms, Inc. and affiliates
- **Verification Status**: Verified interface specification
- **Notes**: Dedicated separation lane invoked only when PyTorch and torch-audio backend checks succeed.

---

## 4. FFmpeg
- **Project Name**: FFmpeg
- **Purpose**: Audio/video transcoding, muxing, demuxing, probing, waveform analysis, and fallback format conversion
- **Source URL**: https://ffmpeg.org
- **License**: LGPL v2.1+ / GPL v2+ (depending on build flags)
- **Bundled / Called Externally / Referenced Only**: Called externally via system path or packaged binary
- **Model-Weight Handling**: Not applicable (traditional media processor; non-neural DSP)
- **Required Attribution**: Copyright (c) 2000-2026 the FFmpeg developers
- **Verification Status**: Verified system binary detection
- **Notes**: FFmpeg fallback filtering is strictly non-AI and never labeled as neural separation.

---

## 5. PyTorch
- **Project Name**: PyTorch
- **Purpose**: Deep learning tensor computation and neural network model execution engine
- **Source URL**: https://github.com/pytorch/pytorch
- **License**: Modified BSD License
- **Bundled / Called Externally / Referenced Only**: External environment dependency
- **Model-Weight Handling**: Executes weights passed via supported separation backends
- **Required Attribution**: Copyright (c) 2016-present Meta Platforms, Inc. and affiliates
- **Verification Status**: Verified hardware detection capability
- **Notes**: CUDA and MPS hardware acceleration capability dynamically probed at runtime.

---

## 6. ONNX Runtime
- **Project Name**: ONNX Runtime
- **Purpose**: Cross-platform, high-performance scoring engine for Open Neural Network Exchange models
- **Source URL**: https://github.com/microsoft/onnxruntime
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: External execution provider
- **Model-Weight Handling**: None bundled; weights verified by SHA-256 integrity checks
- **Required Attribution**: Copyright (c) Microsoft Corporation
- **Verification Status**: Verified execution backend detection
- **Notes**: Supports DirectML, CoreML, CUDA, and CPU execution providers.

---

## 7. Basic Pitch
- **Project Name**: Basic Pitch (Spotify Audio-to-MIDI)
- **Purpose**: Lightweight audio-to-MIDI polyphonic transcription
- **Source URL**: https://github.com/spotify/basic-pitch
- **License**: Apache License, Version 2.0
- **Bundled / Called Externally / Referenced Only**: External backend integration
- **Model-Weight Handling**: None bundled in frontend; loaded via host backend
- **Required Attribution**: Copyright 2022-2026 Spotify AB
- **Verification Status**: Verified MIDI laboratory interface
- **Notes**: MIDI extraction results populated only after verified disk write passes.

---

## 8. Electron
- **Project Name**: Electron
- **Purpose**: Cross-platform desktop application packaging and native OS window management
- **Source URL**: https://github.com/electron/electron
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Packaged desktop runtime framework
- **Model-Weight Handling**: None bundled in repository source
- **Required Attribution**: Copyright (c) Electron contributors / OpenJS Foundation
- **Verification Status**: Verified desktop target framework
- **Notes**: Node.js and Chromium sandboxed integration.

---

## 9. React & React DOM
- **Project Name**: React
- **Purpose**: Declarative component-based user interface rendering
- **Source URL**: https://github.com/facebook/react
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Bundled in client web application
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) Meta Platforms, Inc. and affiliates
- **Verification Status**: Verified production dependency (`^19.0.1`)
- **Notes**: Drives deterministic state updates across workstation views.

---

## 10. Vite
- **Project Name**: Vite
- **Purpose**: Frontend development server and static build bundler
- **Source URL**: https://github.com/vitejs/vite
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Build-time tooling
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) VoidZero Inc. and Vite contributors
- **Verification Status**: Verified build pipeline
- **Notes**: Generates single-page application static bundles with portable relative paths (`base: './'`).

---

## 11. storytold/craft-libs & storytold/artcraft
- **Project Name**: craft-libs (ArtCraft Ecosystem)
- **Purpose**: Desktop application shell contract, atomic settings, Backstage, and rational-time editorial interchange
- **Source URL**: https://github.com/storytold/craft-libs
- **License**: MIT OR Apache-2.0 (pinned revision `3d15e59494bf4c97e7a4d7455c7fd1e5fa4fc69f`)
- **Bundled / Called Externally / Referenced Only**: TypeScript shell in `src/craft/`; Rust workspace in `desktop/Cargo.toml`
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) 2026 ArtCraft Team and the craft-libs contributors
- **Verification Status**: Verified contract integration
- **Notes**: Implements `window.flowcraft` / `window.flowStudio` bridge, 52-command registry, and rational-time NLE sync.

---

## 12. NoJuanNobody/scriptcraft
- **Project Name**: scriptcraft
- **Purpose**: Architectural reference for strict one-way layered screenplay geometry, metrics, and Fountain formatting
- **Source URL**: https://github.com/NoJuanNobody/scriptcraft
- **License**: MIT OR Apache-2.0
- **Bundled / Called Externally / Referenced Only**: Architectural pattern reference (pure domain separation in `src/lib/scriptcraft/`)
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) NoJuanNobody and scriptcraft contributors
- **Verification Status**: Verified domain logic
- **Notes**: Zero invented npm packages; implemented via pure TypeScript modules.

---

## 13. Mozilla PDF.js (`pdfjs-dist`)
- **Project Name**: PDF.js
- **Purpose**: Low-memory client-side PDF document rendering and image slice extraction
- **Source URL**: https://github.com/mozilla/pdf.js
- **License**: Apache License, Version 2.0
- **Bundled / Called Externally / Referenced Only**: Lazy-loaded dynamic import in client bundle
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) Mozilla and individual contributors
- **Verification Status**: Verified runtime library (`^6.5.438`)
- **Notes**: Powers Reference Sheet PDF-to-plate extraction.

---

## 14. Lucide Icons (`lucide-react`)
- **Project Name**: Lucide Icons
- **Purpose**: Consistent vector iconography across workstation controls and rails
- **Source URL**: https://github.com/lucide-icons/lucide
- **License**: ISC License
- **Bundled / Called Externally / Referenced Only**: Bundled in client bundle
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) Lucide Contributors
- **Verification Status**: Verified UI component dependency (`^0.546.0`)
- **Notes**: Accessible icons across all panels.

---

## 15. Google Gen AI SDK (`@google/genai`)
- **Project Name**: Google Gen AI SDK
- **Purpose**: Client-side TypeScript SDK for Gemini API reference enrichment and prompt polishing
- **Source URL**: https://github.com/googleapis/js-genai
- **License**: Apache License, Version 2.0
- **Bundled / Called Externally / Referenced Only**: Bundled optional runtime SDK
- **Model-Weight Handling**: Cloud inference only; zero local model weights
- **Required Attribution**: Copyright (c) Google LLC
- **Verification Status**: Verified SDK dependency (`^3.8.0`)
- **Notes**: Isolated strictly to `src/craft/craftAiCore.ts`; zero API keys required for offline core workstation features.

---

## 16. Tauri
- **Project Name**: Tauri
- **Purpose**: Native OS webview host binary packaging for Windows, macOS, and Linux
- **Source URL**: https://github.com/tauri-apps/tauri
- **License**: MIT OR Apache-2.0
- **Bundled / Called Externally / Referenced Only**: Desktop wrapper configured in `.github/workflows/release-desktop.yml`
- **Model-Weight Handling**: Not applicable
- **Required Attribution**: Copyright (c) Tauri Programme within The Commons Conservancy
- **Verification Status**: Verified desktop compilation target
- **Notes**: Provides native menus, tray, and native file system dialogs without bundling Chromium.

---

## 17. Three.js (`three`)
- **Project Name**: Three.js
- **Purpose**: Lazy-loaded WebGL 3D Storyboard & Blueprint Stage (`SceneStoryboardStageWorkspace`), hollow extruded multi-room floorplans, damped `OrbitControls`, planar `TransformControls`, and procedural 3D road/barrio/townscape/skyline worlds
- **Source URL**: https://github.com/mrdoob/three.js
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Lazy-loaded dynamic import in client bundle (`^0.185.0`)
- **Model-Weight Handling**: Not applicable (deterministic procedural 3D geometry and PBR materials)
- **Required Attribution**: Copyright (c) 2010-2026 Three.js authors
- **Verification Status**: Verified lazy-loaded production dependency
- **Notes**: Zero initial entry-bundle overhead; includes software-WebGL (`SwiftShader`) on-demand rendering safeguards.

---

## 18. Code Frames (`code-frames`)
- **Project Name**: Code Frames (Procedural Multiplane Anime Environment Reference)
- **Purpose**: Architectural and mathematical reference for deterministic 31-parameter weather vectors, crown-envelope botanical silhouettes, layered harmonic wind sway, and painted multiplane sky/horizon/tree depth layers
- **Source URL**: https://github.com/code-frames/code-frames
- **License**: MIT License
- **Bundled / Called Externally / Referenced Only**: Referenced / clean-room adapted in `src/lib/animeenv/` (zero Remotion dependencies, zero bundled weights)
- **Model-Weight Handling**: Not applicable (100% deterministic HTML5 2D Canvas math using `mulberry32` / `splitmix32`)
- **Required Attribution**: Copyright (c) 2026 Code Frames contributors
- **Verification Status**: Verified deterministic clean-room adaptation
- **Notes**: Pillow-shot clips emit pure silent `24 fps` video streams (`0` audio tracks) in compliance with post-production sound separation.
