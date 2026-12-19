// Photorealistic Texture Loader + Auto Bump/Specular/Alpha-Key Processor
(() => {
  "use strict";

  function makeCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  // Generate grayscale bump map and optional wet-floor specular map from a photorealistic image
  function deriveMaps(img, repeatX, repeatY, maxAniso, makeSpecular) {
    const w = Math.min(img.width, 512);
    const h = Math.min(img.height, 512);

    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const srcData = ctx.getImageData(0, 0, w, h).data;

    // Bump canvas
    const bumpC = makeCanvas(w, h);
    const bctx = bumpC.getContext("2d");
    const bImg = bctx.createImageData(w, h);
    const bd = bImg.data;

    // Specular canvas (for wet floor tiles)
    let specC = null;
    let sImg = null;
    let sd = null;
    if (makeSpecular) {
      specC = makeCanvas(w, h);
      sImg = specC.getContext("2d").createImageData(w, h);
      sd = sImg.data;
    }

    for (let i = 0; i < srcData.length; i += 4) {
      const lum = srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114;
      // Enhance contrast for crisp 3D relief under flashlight
      const bVal = Math.max(0, Math.min(255, (lum - 110) * 1.85 + 128));
      bd[i] = bd[i + 1] = bd[i + 2] = bVal;
      bd[i + 3] = 255;

      if (sd) {
        // Darker damp stains & smooth tiles catch flashlight sheen; grout stays matte
        const sVal = lum < 38 ? 15 : lum < 95 ? 165 : 75;
        sd[i] = sd[i + 1] = sd[i + 2] = sVal;
        sd[i + 3] = 255;
      }
    }

    bctx.putImageData(bImg, 0, 0);
    if (specC) specC.getContext("2d").putImageData(sImg, 0, 0);

    const configure = (tex, aniso) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = aniso || 1;
      tex.needsUpdate = true;
      return tex;
    };

    // Downscale diffuse to 512px for fast GPU/CPU texture cache hits while staying crisp in dark lighting
    const diffC = makeCanvas(w, h);
    diffC.getContext("2d").drawImage(img, 0, 0, w, h);

    const map = configure(new THREE.CanvasTexture(diffC), maxAniso);
    const bumpMap = configure(new THREE.CanvasTexture(bumpC), 1);
    const specularMap = specC ? configure(new THREE.CanvasTexture(specC), 1) : null;

    return { map, bumpMap, specularMap };
  }

  // Split a photorealistic entity image into 3 articulated skeletal layers:
  //   torso (upper body + tattered gown, feathered at knees)
  //   legL  (left leg from hip/hem down to bare foot)
  //   legR  (right leg from hip/hem down to bare foot)
  // This enables true 60fps smooth independent leg-stepping with ZERO mirror-flip flicker!
  // Helper: split any 512x768 normalized horror canvas into 3 articulated skeletal layers (torso, legL, legR)
  function splitCanvasIntoRig(normC, splitRatioY = 0.67) {
    const CW = normC.width;
    const CH = normC.height;
    const normData = normC.getContext("2d").getImageData(0, 0, CW, CH).data;
    const splitY = Math.round(CH * splitRatioY);
    const featherY = 24;
    const midX = Math.round(CW * 0.5);
    const featherX = 14;

    const torsoC = makeCanvas(CW, CH);
    const legLC = makeCanvas(CW, CH);
    const legRC = makeCanvas(CW, CH);
    const tImg = torsoC.getContext("2d").createImageData(CW, CH);
    const lImg = legLC.getContext("2d").createImageData(CW, CH);
    const rImg = legRC.getContext("2d").createImageData(CW, CH);
    const td = tImg.data, ld = lImg.data, rd = rImg.data;

    for (let y = 0; y < CH; y++) {
      const torsoW = y <= splitY - featherY ? 1 : y >= splitY + featherY ? 0 : 1 - (y - (splitY - featherY)) / (featherY * 2);
      const legW = 1 - torsoW;
      for (let x = 0; x < CW; x++) {
        const i = (y * CW + x) * 4;
        const a = normData[i + 3];
        if (a === 0) continue;
        const r = normData[i], g = normData[i + 1], b = normData[i + 2];
        if (torsoW > 0.01) {
          td[i] = r; td[i + 1] = g; td[i + 2] = b; td[i + 3] = Math.round(a * torsoW);
        }
        if (legW > 0.01) {
          const leftMask = x <= midX - featherX ? 1 : x >= midX + featherX ? 0 : 1 - (x - (midX - featherX)) / (featherX * 2);
          const rightMask = 1 - leftMask;
          if (leftMask > 0.01) {
            ld[i] = r; ld[i + 1] = g; ld[i + 2] = b; ld[i + 3] = Math.round(a * legW * leftMask);
          }
          if (rightMask > 0.01) {
            rd[i] = r; rd[i + 1] = g; rd[i + 2] = b; rd[i + 3] = Math.round(a * legW * rightMask);
          }
        }
      }
    }
    torsoC.getContext("2d").putImageData(tImg, 0, 0);
    legLC.getContext("2d").putImageData(lImg, 0, 0);
    legRC.getContext("2d").putImageData(rImg, 0, 0);

    const mkTex = (canvas) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    };
    return {
      full: mkTex(normC),
      torso: mkTex(torsoC),
      legL: mkTex(legLC),
      legR: mkTex(legRC),
    };
  }

  // Clean border flood-fill cutout for a single panel of a 3-view character model sheet
  // Preserves bright interior details (white IV bags, eyes, head mirror) while removing light grid background!
  function cutoutModelSheetPanel(img, rx0, rx1, ry0, ry1, flipX = false, tintMode = "normal") {
    const sx = Math.round(img.width * rx0);
    const sy = Math.round(img.height * ry0);
    const sw = Math.max(8, Math.round(img.width * (rx1 - rx0)));
    const sh = Math.max(8, Math.round(img.height * (ry1 - ry0)));

    const c = makeCanvas(sw, sh);
    const ctx = c.getContext("2d");
    if (flipX) {
      ctx.translate(sw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    const imgData = ctx.getImageData(0, 0, sw, sh);
    const d = imgData.data;

    // Sample background color from the 4 corners of the cropped panel
    const samplePx = (px, py) => {
      const i = (py * sw + px) * 4;
      return [d[i], d[i + 1], d[i + 2]];
    };
    const corners = [
      samplePx(2, 2),
      samplePx(sw - 3, 2),
      samplePx(2, sh - 3),
      samplePx(sw - 3, sh - 3),
    ];
    const bgR = corners.reduce((s, p) => s + p[0], 0) / 4;
    const bgG = corners.reduce((s, p) => s + p[1], 0) / 4;
    const bgB = corners.reduce((s, p) => s + p[2], 0) / 4;

    const isBgLike = (idx) => {
      const r = d[idx], g = d[idx + 1], b = d[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC - minC;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
      return sat < 34 && lum > 112 && dist < 110;
    };

    // BFS flood fill from all 4 borders so interior white IV bags / eyes stay 100% intact!
    const bgMask = new Uint8Array(sw * sh);
    const queue = new Int32Array(sw * sh);
    let qHead = 0, qTail = 0;

    const trySeed = (x, y) => {
      const p = y * sw + x;
      if (bgMask[p]) return;
      if (isBgLike(p * 4)) {
        bgMask[p] = 1;
        queue[qTail++] = p;
      }
    };

    for (let x = 0; x < sw; x++) {
      trySeed(x, 0);
      trySeed(x, sh - 1);
    }
    for (let y = 0; y < sh; y++) {
      trySeed(0, y);
      trySeed(sw - 1, y);
    }

    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % sw;
      const y = (p - x) / sw;
      if (x > 0) trySeed(x - 1, y);
      if (x < sw - 1) trySeed(x + 1, y);
      if (y > 0) trySeed(x, y - 1);
      if (y < sh - 1) trySeed(x, y + 1);
    }

    // Apply alpha + soft 1px fringe decontamination + dark horror lighting grade
    let minX = sw, maxX = 0, minY = sh, maxY = 0;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const p = y * sw + x;
        const i = p * 4;
        if (bgMask[p]) {
          d[i + 3] = 0;
          continue;
        }
        // Check if bordering background for clean anti-aliased edge
        const adjBg =
          (x > 0 && bgMask[p - 1]) ||
          (x < sw - 1 && bgMask[p + 1]) ||
          (y > 0 && bgMask[p - sw]) ||
          (y < sh - 1 && bgMask[p + sw]);

        let r = d[i], g = d[i + 1], b = d[i + 2];
        let a = 255;
        if (adjBg) {
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          const lum = r * 0.299 + g * 0.587 + b * 0.114;
          if (sat < 36 && lum > 118) {
            a = 90;
            r *= 0.65;
            g *= 0.65;
            b *= 0.65;
          } else {
            a = 220;
          }
        }

        // Ground concept-sheet daylight into gritty dark horror hospital tone
        if (tintMode === "crimson") {
          r = Math.min(255, Math.round(r * 1.05 + 14));
          g = Math.round(g * 0.56);
          b = Math.round(b * 0.52);
        } else {
          r = Math.round(r * 0.88);
          g = Math.round(g * 0.88);
          b = Math.round(b * 0.86);
        }

        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = a;

        if (a > 120) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);

    // Normalize onto consistent 512x768 canvas anchored cleanly at bottom-center!
    const CW = 512, CH = 768;
    const normC = makeCanvas(CW, CH);
    const nctx = normC.getContext("2d");
    const figW = Math.max(1, maxX - minX);
    const figH = Math.max(1, maxY - minY);
    const sc = Math.min((CH * 0.94) / figH, (CW * 0.9) / figW);
    const drawW = figW * sc;
    const drawH = figH * sc;
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(c, minX, minY, figW, figH, (CW - drawW) * 0.5, CH - drawH - 8, drawW, drawH);
    return normC;
  }

  // Create dramatic close-up jumpscare image from the real Grafted Surgeon's face!
  function createSurgeonJumpscareDataURL(sheetImg, tintMode = "normal") {
    const W = 640, H = 360;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#040202";
    ctx.fillRect(0, 0, W, H);

    // Crop face & shoulders from FRONT VIEW of the 3-view sheet
    const sx = sheetImg.width * 0.115;
    const sy = sheetImg.height * 0.085;
    const sw = sheetImg.width * 0.16;
    const sh = sheetImg.height * 0.21;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(sheetImg, sx, sy, sw, sh, 90, -10, W - 180, H + 20);

    // Dramatic horror vignette & crimson/dark lighting
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.46, 55, W * 0.5, H * 0.5, W * 0.52);
    vg.addColorStop(0, tintMode === "crimson" ? "rgba(120, 0, 0, 0.22)" : "rgba(0, 0, 0, 0.05)");
    vg.addColorStop(0.62, "rgba(18, 4, 4, 0.65)");
    vg.addColorStop(1, "rgba(0, 0, 0, 0.98)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    return c.toDataURL("image/jpeg", 0.88);
  }

  // Build full 4-direction articulated skeletal rig set from a 3-view concept model sheet
  function buildModelSheetEnemySet(sheetImg, tintMode = "normal") {
    const frontC = cutoutModelSheetPanel(sheetImg, 0.02, 0.355, 0.085, 0.935, false, tintMode);
    const sideRC = cutoutModelSheetPanel(sheetImg, 0.37, 0.635, 0.085, 0.935, false, tintMode);
    const sideLC = cutoutModelSheetPanel(sheetImg, 0.37, 0.635, 0.085, 0.935, true, tintMode);
    const backC = cutoutModelSheetPanel(sheetImg, 0.645, 0.985, 0.085, 0.935, false, tintMode);

    const rFront = splitCanvasIntoRig(frontC, 0.66);
    const rBack = splitCanvasIntoRig(backC, 0.66);
    const rSideR = splitCanvasIntoRig(sideRC, 0.66);
    const rSideL = splitCanvasIntoRig(sideLC, 0.66);

    return {
      entity: rFront.full,
      useRigForFront: true, // Smooth 60fps skeletal leg walk on ALL 4 angles!
      frontFrames: [rFront.full, rFront.full, rFront.full, rFront.full],
      rigs: {
        front: rFront,
        back: rBack,
        sideRight: rSideR,
        sideLeft: rSideL,
      },
      jumpscareSrc: createSurgeonJumpscareDataURL(sheetImg, tintMode),
    };
  }

  function createRiggedEntitySet(img, flipX = false, splitRatioY = 0.67) {
    const w = img.width;
    const h = img.height;

    // 1. Key out pitch-black background into RGBA canvas once
    const fullC = makeCanvas(w, h);
    const fctx = fullC.getContext("2d");
    if (flipX) {
      fctx.translate(w, 0);
      fctx.scale(-1, 1);
    }
    fctx.drawImage(img, 0, 0, w, h);
    const fullImg = fctx.getImageData(0, 0, w, h);
    const fd = fullImg.data;

    let minX = w, maxX = 0, minY = h, maxY = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const maxC = Math.max(fd[i], fd[i + 1], fd[i + 2]);
        const edgeX = Math.min(x / (w * 0.05), (w - 1 - x) / (w * 0.05), 1);
        const edgeY = Math.min(y / (h * 0.025), (h - 1 - y) / (h * 0.025), 1);
        const edgeFade = Math.max(0, Math.min(1, edgeX * edgeY));
        const a = maxC > 12 ? Math.min(1, (maxC - 12) / 26) : 0;
        const alphaByte = Math.round(a * edgeFade * 255);
        fd[i + 3] = alphaByte;
        if (alphaByte > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    fctx.putImageData(fullImg, 0, 0);

    // Normalize character onto a consistent 512x768 framed canvas anchored cleanly at bottom-center!
    const CW = 512;
    const CH = 768;
    const normC = makeCanvas(CW, CH);
    const nctx = normC.getContext("2d");
    const figW = Math.max(1, maxX - minX);
    const figH = Math.max(1, maxY - minY);
    const targetH = CH * 0.94;
    const sc = Math.min(targetH / figH, (CW * 0.88) / figW);
    const drawW = figW * sc;
    const drawH = figH * sc;
    const dx = (CW - drawW) * 0.5;
    const dy = CH - drawH - 8;
    nctx.drawImage(fullC, minX, minY, figW, figH, dx, dy, drawW, drawH);

    const normData = nctx.getImageData(0, 0, CW, CH).data;
    const splitY = Math.round(CH * splitRatioY);
    const featherY = 26;
    const midX = Math.round(CW * 0.5);
    const featherX = 16;

    const torsoC = makeCanvas(CW, CH);
    const legLC = makeCanvas(CW, CH);
    const legRC = makeCanvas(CW, CH);
    const tImg = torsoC.getContext("2d").createImageData(CW, CH);
    const lImg = legLC.getContext("2d").createImageData(CW, CH);
    const rImg = legRC.getContext("2d").createImageData(CW, CH);
    const td = tImg.data, ld = lImg.data, rd = rImg.data;

    for (let y = 0; y < CH; y++) {
      // Vertical weight: 1 above splitY, fades smoothly over featherY into legs
      const torsoW = y <= splitY - featherY ? 1 : y >= splitY + featherY ? 0 : 1 - (y - (splitY - featherY)) / (featherY * 2);
      const legW = 1 - torsoW;

      for (let x = 0; x < CW; x++) {
        const i = (y * CW + x) * 4;
        const a = normData[i + 3];
        if (a === 0) continue;

        const r = normData[i], g = normData[i + 1], b = normData[i + 2];

        // Torso layer
        if (torsoW > 0.01) {
          td[i] = r; td[i + 1] = g; td[i + 2] = b;
          td[i + 3] = Math.round(a * torsoW);
        }

        // Left & Right leg layers (smooth horizontal split around midX)
        if (legW > 0.01) {
          const leftMask = x <= midX - featherX ? 1 : x >= midX + featherX ? 0 : 1 - (x - (midX - featherX)) / (featherX * 2);
          const rightMask = 1 - leftMask;
          if (leftMask > 0.01) {
            ld[i] = r; ld[i + 1] = g; ld[i + 2] = b;
            ld[i + 3] = Math.round(a * legW * leftMask);
          }
          if (rightMask > 0.01) {
            rd[i] = r; rd[i + 1] = g; rd[i + 2] = b;
            rd[i + 3] = Math.round(a * legW * rightMask);
          }
        }
      }
    }

    torsoC.getContext("2d").putImageData(tImg, 0, 0);
    legLC.getContext("2d").putImageData(lImg, 0, 0);
    legRC.getContext("2d").putImageData(rImg, 0, 0);

    const mkTex = (canvas) => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    };

    return {
      full: mkTex(normC),
      torso: mkTex(torsoC),
      legL: mkTex(legLC),
      legR: mkTex(legRC),
    };
  }

  // Slice a 2x2 walk-cycle sprite sheet into 4 perfectly aligned 512x768 alpha-keyed frames
  function sliceWalkSheet2x2(img) {
    const qw = Math.floor(img.width / 2);
    const qh = Math.floor(img.height / 2);
    const quads = [
      [0, 0],     // 0: Top-Left (right foot forward)
      [qw, 0],    // 1: Top-Right (passing)
      [0, qh],    // 2: Bottom-Left (left foot forward)
      [qw, qh],   // 3: Bottom-Right (passing)
    ];

    const CW = 512;
    const CH = 768;

    return quads.map(([sx, sy]) => {
      const qC = makeCanvas(qw, qh);
      const qctx = qC.getContext("2d");
      qctx.drawImage(img, sx, sy, qw, qh, 0, 0, qw, qh);
      const imgData = qctx.getImageData(0, 0, qw, qh);
      const d = imgData.data;

      let minX = qw, maxX = 0, minY = qh, maxY = 0;
      for (let y = 0; y < qh; y++) {
        for (let x = 0; x < qw; x++) {
          const i = (y * qw + x) * 4;
          const maxC = Math.max(d[i], d[i + 1], d[i + 2]);
          const edgeX = Math.min(x / (qw * 0.04), (qw - 1 - x) / (qw * 0.04), 1);
          const edgeY = Math.min(y / (qh * 0.03), (qh - 1 - y) / (qh * 0.03), 1);
          const a = maxC > 12 ? Math.min(1, (maxC - 12) / 26) : 0;
          const aByte = Math.round(a * Math.max(0, Math.min(1, edgeX * edgeY)) * 255);
          d[i + 3] = aByte;
          if (aByte > 24) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      qctx.putImageData(imgData, 0, 0);

      // Anchor every frame identically at bottom-center with uniform height (zero jitter!)
      const normC = makeCanvas(CW, CH);
      const nctx = normC.getContext("2d");
      const figW = Math.max(1, maxX - minX);
      const figH = Math.max(1, maxY - minY);
      const sc = Math.min((CH * 0.94) / figH, (CW * 0.88) / figW);
      const drawW = figW * sc;
      const drawH = figH * sc;
      nctx.drawImage(qC, minX, minY, figW, figH, (CW - drawW) * 0.5, CH - drawH - 8, drawW, drawH);

      const tex = new THREE.CanvasTexture(normC);
      tex.needsUpdate = true;
      return tex;
    });
  }

  // Smoothly key out pure white background from photorealistic blood splatter decal
  function createBloodDecalTexture(img) {
    const w = Math.min(img.width, 512);
    const h = Math.min(img.height, 512);
    const c = makeCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // White pixels have high green & blue; crimson blood has low G/B
      const gbAvg = (g + b) * 0.5;
      const alphaRaw = (242 - gbAvg) / 95;
      const alpha = Math.max(0, Math.min(1, alphaRaw));

      // Deepen crimson tone so it looks like dark coagulated/wet horror blood on grimy floor
      d[i] = Math.round(r * 0.72);
      d[i + 1] = Math.round(g * 0.48);
      d[i + 2] = Math.round(b * 0.48);
      d[i + 3] = Math.round(alpha * 238);
    }
    ctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createExitSignTexture(state) {
    const c = makeCanvas(256, 96);
    const ctx = c.getContext("2d");
    if (state === "unlocked") {
      ctx.fillStyle = "#083017";
      ctx.strokeStyle = "#52ff8f";
      ctx.fillRect(0, 0, 256, 96);
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, 244, 84);
      ctx.fillStyle = "#94ffba";
    } else if (state === "powered") {
      ctx.fillStyle = "#3f0909";
      ctx.strokeStyle = "#ff4040";
      ctx.fillRect(0, 0, 256, 96);
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, 244, 84);
      ctx.fillStyle = "#ff7a7a";
    } else {
      ctx.fillStyle = "#161111";
      ctx.strokeStyle = "#451e1e";
      ctx.fillRect(0, 0, 256, 96);
      ctx.lineWidth = 6;
      ctx.strokeRect(6, 6, 244, 84);
      ctx.fillStyle = "#5e2c2c";
    }
    ctx.font = "bold 46px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EXIT", 128, 50);
    return new THREE.CanvasTexture(c);
  }

  function createHospitalSignTexture(title, sub) {
    const c = makeCanvas(256, 96);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#222624";
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = "#5a5c54";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 88);

    // Rust & grime
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = `rgba(60, 25, 10, ${0.08 + Math.random() * 0.16})`;
      ctx.fillRect(Math.random() * 256, Math.random() * 96, 18 + Math.random() * 35, 8 + Math.random() * 18);
    }

    ctx.fillStyle = "#cfc8b8";
    ctx.font = "bold 32px 'Yu Gothic UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 128, sub ? 38 : 48);

    if (sub) {
      ctx.fillStyle = "#8a8579";
      ctx.font = "14px monospace";
      ctx.fillText(sub, 128, 72);
    }
    return new THREE.CanvasTexture(c);
  }

  function createDustTexture() {
    const c = makeCanvas(64, 64);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255, 248, 232, 0.9)");
    g.addColorStop(0.5, "rgba(210, 215, 200, 0.25)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  function createSmokeTexture() {
    const c = makeCanvas(64, 64);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, "rgba(8, 8, 10, 0.85)");
    g.addColorStop(0.5, "rgba(6, 6, 8, 0.4)");
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  // Dirty, yellowed, stained abandoned hospital mattress texture
  function createMattressTexture() {
    const c = makeCanvas(256, 512);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#8a8372";
    ctx.fillRect(0, 0, 256, 512);

    // Subtle striped ticking pattern
    ctx.fillStyle = "rgba(50, 56, 54, 0.14)";
    for (let x = 0; x < 256; x += 12) {
      ctx.fillRect(x, 0, 4, 512);
    }

    // Fabric wrinkles & creases
    for (let i = 0; i < 24; i++) {
      const y = Math.random() * 512;
      const g = ctx.createLinearGradient(0, y - 10, 0, y + 10);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(0.5, "rgba(20,16,12,0.22)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 10, 256, 20);
    }

    // Sweat / grime & dark old dried blood stains
    const stains = [
      { x: 120, y: 190, r: 78, col: "rgba(58, 44, 24, 0.45)" },
      { x: 145, y: 240, r: 58, col: "rgba(68, 14, 10, 0.48)" },
      { x: 90, y: 340, r: 64, col: "rgba(38, 34, 26, 0.42)" },
      { x: 180, y: 120, r: 42, col: "rgba(44, 36, 24, 0.35)" },
    ];
    stains.forEach((s) => {
      const g = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, s.r);
      g.addColorStop(0, s.col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // Piping seam border & tufted dimples
    ctx.strokeStyle = "rgba(25,22,18,0.5)";
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 240, 496);
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,250,235,0.05)";
      ctx.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
    }
    return new THREE.CanvasTexture(c);
  }

  // Rusted grimy painted steel for locker sides, bed frames, carts & breaker box
  function createRustedMetalTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#2d3538";
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 24; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 12 + Math.random() * 38;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, Math.random() > 0.4 ? "rgba(88, 38, 16, 0.42)" : "rgba(14, 16, 18, 0.45)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Scratches
    ctx.strokeStyle = "rgba(155, 165, 168, 0.16)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 22; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 28);
      ctx.stroke();
    }

    for (let i = 0; i < 2200; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.04)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }


  // Aged dark weathered wood grain for Director's desk & nightstands
  function createAgedWoodTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#332318";
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 2) {
      const a = 0.05 + Math.random() * 0.12;
      ctx.fillStyle = Math.random() > 0.45 ? `rgba(12,7,4,${a})` : `rgba(85,58,36,${a * 0.6})`;
      ctx.fillRect(0, y, 256, 2);
    }
    for (let i = 0; i < 12; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const g = ctx.createRadialGradient(x, y, 2, x, y, 36);
      g.addColorStop(0, "rgba(10, 6, 4, 0.42)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 36, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }


  // Brushed stainless steel for hospital carts, bed rails & surgical trays
  function createBrushedSteelTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#7b8387");
    g.addColorStop(0.5, "#636b6f");
    g.addColorStop(1, "#52595d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y++) {
      const a = Math.random() * 0.08;
      ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(0, y, 256, 1);
    }
    // Subtle aged scuffs
    for (let i = 0; i < 8; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const rg = ctx.createRadialGradient(x, y, 2, x, y, 28);
      rg.addColorStop(0, "rgba(32, 26, 20, 0.25)");
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, 28, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  // High-detail Japanese hospital electrical breaker panel front face (512x512)
  function createBreakerPanelTexture() {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext("2d");

    // Industrial gray-green enamel cabinet
    ctx.fillStyle = "#3a4245";
    ctx.fillRect(0, 0, 512, 512);

    // Subtle brushed grime & rivets
    ctx.strokeStyle = "#1b2022";
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 492);
    ctx.strokeStyle = "#525c60";
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 472, 472);

    // Corner bolt screws
    [[34, 34], [478, 34], [34, 478], [478, 478]].forEach(([bx, by]) => {
      ctx.fillStyle = "#1e2224";
      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6e777a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - 5, by - 2);
      ctx.lineTo(bx + 5, by + 2);
      ctx.stroke();
    });

    // Top nameplate plaque (pure ASCII -> never garbles on any browser/OS)
    ctx.fillStyle = "#141718";
    ctx.fillRect(60, 42, 392, 48);
    ctx.strokeStyle = "#7b8285";
    ctx.lineWidth = 2;
    ctx.strokeRect(60, 42, 392, 48);
    ctx.fillStyle = "#e0d8c8";
    ctx.font = "bold 22px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EMERGENCY POWER  200V", 256, 66);

    // Two analog voltage / ampere meter gauges
    [130, 255].forEach((gx, idx) => {
      ctx.fillStyle = "#111314";
      ctx.fillRect(gx - 48, 110, 96, 78);
      ctx.fillStyle = "#c8c4b4";
      ctx.fillRect(gx - 40, 118, 80, 52);
      // Scale arc
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gx, 168, 34, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      // Red danger zone
      ctx.strokeStyle = "#b52222";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(gx, 168, 34, Math.PI * 1.65, Math.PI * 1.85);
      ctx.stroke();
      // Needle
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, 168);
      ctx.lineTo(gx - 18 + idx * 10, 134);
      ctx.stroke();
      ctx.fillStyle = "#333";
      ctx.font = "bold 12px monospace";
      ctx.fillText(idx === 0 ? "VOLTS" : "AMPS", gx, 162);
    });

    // High-voltage yellow/black warning triangle on top-right
    ctx.fillStyle = "#d4a92a";
    ctx.beginPath();
    ctx.moveTo(395, 112);
    ctx.lineTo(445, 190);
    ctx.lineTo(345, 190);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 4;
    ctx.stroke();
    // Crisp vector-drawn high-voltage lightning bolt (no emoji font issues)
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.moveTo(400, 132);
    ctx.lineTo(382, 160);
    ctx.lineTo(395, 160);
    ctx.lineTo(387, 184);
    ctx.lineTo(410, 154);
    ctx.lineTo(397, 154);
    ctx.closePath();
    ctx.fill();

    // Circuit breaker switch bank (left-middle)
    ctx.fillStyle = "#1e2325";
    ctx.fillRect(58, 215, 215, 185);
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 4; col++) {
        const sx = 72 + col * 48;
        const sy = 230 + r * 84;
        ctx.fillStyle = "#2d3236";
        ctx.fillRect(sx, sy, 36, 66);
        ctx.fillStyle = "#141618";
        ctx.fillRect(sx + 6, sy + 18, 24, 28);
        ctx.fillStyle = col === 0 && r === 0 ? "#b82828" : "#5e676b";
        ctx.fillRect(sx + 8, sy + 24, 20, 14);
      }
    }

    // Bottom hazard warning stripe
    ctx.fillStyle = "#c99f22";
    ctx.fillRect(28, 444, 456, 32);
    ctx.fillStyle = "#141414";
    for (let x = 28; x < 484; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 444);
      ctx.lineTo(x + 18, 444);
      ctx.lineTo(x + 2, 476);
      ctx.lineTo(x - 16, 476);
      ctx.fill();
    }

    // Subtle grime vignette
    const vg = ctx.createRadialGradient(256, 256, 100, 256, 256, 320);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.38)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, 512, 512);

    return new THREE.CanvasTexture(c);
  }

  // Executive wooden desk top with dark green leather writing blotter & brass trim
  function createDeskTopTexture() {
    const c = makeCanvas(512, 256);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#3a2619";
    ctx.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.08)" : "rgba(110,75,45,0.06)";
      ctx.fillRect(0, y, 512, 2);
    }
    ctx.strokeStyle = "#22150d";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 248);

    // Classic dark green leather desk blotter in center
    ctx.fillStyle = "#192d22";
    ctx.fillRect(110, 48, 292, 168);
    ctx.strokeStyle = "#8a753c";
    ctx.lineWidth = 3;
    ctx.strokeRect(116, 54, 280, 156);

    return new THREE.CanvasTexture(c);
  }

  // Handwritten stained medical note paper texture
  function createNotePaperTexture() {
    const c = makeCanvas(256, 320);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#dfd4bc";
    ctx.fillRect(0, 0, 256, 320);

    // Ruled hospital memo lines
    ctx.strokeStyle = "rgba(80, 100, 115, 0.28)";
    ctx.lineWidth = 1;
    for (let y = 44; y < 296; y += 20) {
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(238, y);
      ctx.stroke();
    }
    // Red header line
    ctx.strokeStyle = "rgba(150, 40, 40, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(18, 36);
    ctx.lineTo(238, 36);
    ctx.stroke();

    // Simulated dark handwritten scrawl lines
    ctx.strokeStyle = "rgba(28, 22, 18, 0.78)";
    ctx.lineWidth = 2;
    for (let line = 0; line < 9; line++) {
      const y = 56 + line * 20;
      const len = 90 + Math.random() * 120;
      ctx.beginPath();
      ctx.moveTo(24, y);
      for (let x = 28; x < 24 + len; x += 8) {
        ctx.lineTo(x, y + (Math.random() - 0.5) * 4);
      }
      ctx.stroke();
    }

    // Aged coffee/blood corner stain
    const sg = ctx.createRadialGradient(210, 265, 6, 210, 265, 52);
    sg.addColorStop(0, "rgba(95, 22, 16, 0.42)");
    sg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(210, 265, 52, 0, Math.PI * 2);
    ctx.fill();

    return new THREE.CanvasTexture(c);
  }

  // Realistic security access keycard texture
  function createKeycardTexture() {
    const c = makeCanvas(256, 160);
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 256, 160);
    g.addColorStop(0, "#1c3b4d");
    g.addColorStop(1, "#0e222e");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 160);

    ctx.fillStyle = "#52d1ff";
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillStyle = "#0b1a22";
    ctx.font = "bold 15px monospace";
    ctx.fillText("EXIT ACCESS  //  LEVEL 3", 14, 18);

    // Gold chip
    ctx.fillStyle = "#d9b85b";
    ctx.fillRect(22, 54, 42, 32);
    ctx.strokeStyle = "#7a6220";
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 54, 42, 32);

    ctx.fillStyle = "#d8edf5";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText("MASTER KEY", 80, 68);
    ctx.fillStyle = "#88b6c7";
    ctx.font = "12px monospace";
    ctx.fillText("WARD 09 DIRECTOR", 80, 88);

    // Barcode strip
    ctx.fillStyle = "#e8e8e8";
    ctx.fillRect(20, 118, 216, 24);
    ctx.fillStyle = "#111";
    for (let x = 26; x < 228; x += 6) {
      if (Math.random() > 0.35) ctx.fillRect(x, 121, Math.random() > 0.5 ? 3 : 1.5, 18);
    }

    return new THREE.CanvasTexture(c);
  }

  // Wrapped realistic dry-cell battery label texture
  function createBatteryTexture() {
    const c = makeCanvas(256, 128);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#1a1d20";
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "#c9982c";
    ctx.fillRect(0, 0, 76, 128);
    ctx.fillStyle = "#111";
    ctx.font = "bold 26px sans-serif";
    ctx.fillText("+", 30, 74);
    ctx.fillStyle = "#e6d298";
    ctx.font = "bold 20px monospace";
    ctx.fillText("ALKALINE", 92, 58);
    ctx.fillStyle = "#8c969e";
    ctx.font = "14px monospace";
    ctx.fillText("HEAVY DUTY 1.5V", 92, 84);
    return new THREE.CanvasTexture(c);
  }

  // Corpse-pale decaying flesh texture for 3D Patient 09 limbs, neck & exposed spine
  function createPaleSkinTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#86847d";
    ctx.fillRect(0, 0, 256, 256);

    // Mottled lividity, bruises & grime
    for (let i = 0; i < 28; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const r = 12 + Math.random() * 38;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const pick = Math.random();
      const col =
        pick < 0.4 ? "rgba(42, 46, 52, 0.34)" :
        pick < 0.75 ? "rgba(56, 44, 34, 0.3)" :
        "rgba(72, 18, 16, 0.32)";
      g.addColorStop(0, col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Faint dark veins
    ctx.strokeStyle = "rgba(38, 46, 58, 0.35)";
    ctx.lineWidth = 1.2;
    for (let v = 0; v < 12; v++) {
      let vx = Math.random() * 256;
      let vy = Math.random() * 256;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      for (let s = 0; s < 5; s++) {
        vx += (Math.random() - 0.5) * 26;
        vy += 12 + Math.random() * 18;
        ctx.lineTo(vx, vy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.09)" : "rgba(235,235,225,0.05)";
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  // Filthy tattered hospital gown with jagged torn alpha hem & dried blood stains
  function createGownTexture() {
    const W = 512, H = 512;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");

    // Base filthy gray-beige linen
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#6e6c63");
    bg.addColorStop(0.55, "#5c594f");
    bg.addColorStop(1, "#3b362e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Vertical cloth drape folds
    for (let x = 0; x < W; x += 22) {
      const fg = ctx.createLinearGradient(x, 0, x + 22, 0);
      fg.addColorStop(0, "rgba(0,0,0,0.28)");
      fg.addColorStop(0.45, "rgba(255,250,240,0.08)");
      fg.addColorStop(1, "rgba(0,0,0,0.28)");
      ctx.fillStyle = fg;
      ctx.fillRect(x, 0, 22, H);
    }

    // Grime & old dried blood stains on gown
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * W;
      const y = Math.random() * H;
      const r = 18 + Math.random() * 58;
      const g = ctx.createRadialGradient(x, y, 3, x, y, r);
      g.addColorStop(0, Math.random() > 0.4 ? "rgba(42, 34, 24, 0.48)" : "rgba(68, 12, 10, 0.45)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine linen weave noise
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(0,0,0,0.1)" : "rgba(255,255,245,0.05)";
      ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }

    // Jagged frayed bottom tear edge via alpha cutout
    const imgData = ctx.getImageData(0, 0, W, H);
    const d = imgData.data;
    const hemWave = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const t = (x / W) * Math.PI * 2;
      hemWave[x] =
        H - 36 +
        Math.sin(t * 7) * 14 +
        Math.sin(t * 17 + 1.3) * 10 +
        Math.cos(t * 31 + 0.6) * 7;
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (y > hemWave[x]) {
          d[(y * W + x) * 4 + 3] = 0;
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // Map our photorealistic horror face seamlessly onto the front of a 3D sculpted head sphere!
  function createHorrorFaceTexture(jumpscareImg) {
    const W = 512, H = 256;
    const c = makeCanvas(W, H);
    const ctx = c.getContext("2d");

    // Base corpse-pale skin + dark scalp hair at top/back
    ctx.fillStyle = "#7a7973";
    ctx.fillRect(0, 0, W, H);

    // Dark matted scalp covering top & back of sphere
    const topGrad = ctx.createLinearGradient(0, 0, 0, 105);
    topGrad.addColorStop(0, "#0b0b0c");
    topGrad.addColorStop(0.55, "#141416");
    topGrad.addColorStop(1, "rgba(20,20,22,0)");
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 105);

    // Back of head dark hair (edges u < 0.28 and u > 0.72)
    const leftGrad = ctx.createLinearGradient(0, 0, 175, 0);
    leftGrad.addColorStop(0, "#0c0c0e");
    leftGrad.addColorStop(0.7, "#151518");
    leftGrad.addColorStop(1, "rgba(20,20,22,0)");
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, 175, H);

    const rightGrad = ctx.createLinearGradient(W, 0, W - 175, 0);
    rightGrad.addColorStop(0, "#0c0c0e");
    rightGrad.addColorStop(0.7, "#151518");
    rightGrad.addColorStop(1, "rgba(20,20,22,0)");
    ctx.fillStyle = rightGrad;
    ctx.fillRect(W - 175, 0, 175, H);

    // Blend photorealistic horror face from jumpscareImg cleanly onto center front (u=0.5, v=0.52)
    if (jumpscareImg) {
      const faceC = makeCanvas(220, 220);
      const fctx = faceC.getContext("2d");
      // Crop the central face region from jumpscare_face (1024x576 -> face is centered)
      const sx = jumpscareImg.width * 0.24;
      const sy = jumpscareImg.height * 0.04;
      const sw = jumpscareImg.width * 0.52;
      const sh = jumpscareImg.height * 0.88;
      fctx.drawImage(jumpscareImg, sx, sy, sw, sh, 0, 0, 220, 220);

      // Soft oval feather mask so edges blend seamlessly into the 3D head
      fctx.globalCompositeOperation = "destination-in";
      const mg = fctx.createRadialGradient(110, 108, 42, 110, 108, 106);
      mg.addColorStop(0, "rgba(255,255,255,1)");
      mg.addColorStop(0.72, "rgba(255,255,255,0.92)");
      mg.addColorStop(1, "rgba(255,255,255,0)");
      fctx.fillStyle = mg;
      fctx.fillRect(0, 0, 220, 220);

      ctx.drawImage(faceC, W / 2 - 92, 26, 184, 212);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // Wet stringy black hair strand ribbon texture with feathered alpha tips
  function createHairStrandTexture() {
    const c = makeCanvas(64, 256);
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, 64, 256);
    for (let s = 0; s < 14; s++) {
      const sx = 12 + Math.random() * 40;
      const len = 170 + Math.random() * 82;
      ctx.strokeStyle = `rgba(${10 + Math.floor(Math.random() * 14)}, ${10 + Math.floor(Math.random() * 14)}, ${12 + Math.floor(Math.random() * 14)}, ${0.68 + Math.random() * 0.28})`;
      ctx.lineWidth = 2 + Math.random() * 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.quadraticCurveTo(sx + (Math.random() - 0.5) * 18, len * 0.5, sx + (Math.random() - 0.5) * 14, len);
      ctx.stroke();
    }
    return new THREE.CanvasTexture(c);
  }

  async function loadAllAssets(mapW, mapH, maxAniso) {
    const A = window.HORROR_ASSETS || {};
    const [
      wallImg,
      floorImg,
      ceilImg,
      doorImg,
      lockerImg,
      entityImg,
      entityFrontSheetImg,
      entityBackImg,
      entitySideImg,
      bloodDecalImg,
      jumpscareImg,
      surgeonSheetImg,
    ] = await Promise.all([
      loadImage(A.wall),
      loadImage(A.floor),
      loadImage(A.ceiling),
      loadImage(A.door),
      loadImage(A.locker),
      loadImage(A.entity),
      loadImage(A.entityFrontSheet),
      loadImage(A.entityBack),
      loadImage(A.entitySide),
      loadImage(A.bloodDecal),
      loadImage(A.jumpscare),
      A.surgeonSheet ? loadImage(A.surgeonSheet) : Promise.resolve(null),
    ]);

    // Lazy per-enemy-type sprite & bespoke jumpscare builder (0ms startup overhead!)
    const enemySetCache = {};
    function getEnemyTextureSet(styleMode = "patient09") {
      const key = styleMode || "patient09";
      if (enemySetCache[key]) return enemySetCache[key];

      if (key === "watcher" && surgeonSheetImg) {
        enemySetCache[key] = buildModelSheetEnemySet(surgeonSheetImg, "normal");
        return enemySetCache[key];
      }

      if (key === "blind" && surgeonSheetImg) {
        enemySetCache[key] = buildModelSheetEnemySet(surgeonSheetImg, "crimson");
        return enemySetCache[key];
      }

      // Default: Photorealistic Patient 09
      const fFrames = sliceWalkSheet2x2(entityFrontSheetImg);
      const rFront = createRiggedEntitySet(entityImg, false, 0.68);
      const rBack = createRiggedEntitySet(entityBackImg, false, 0.68);
      const rSideR = createRiggedEntitySet(entitySideImg, false, 0.66);
      const rSideL = createRiggedEntitySet(entitySideImg, true, 0.66);
      enemySetCache[key] = {
        entity: fFrames[0] || rFront.full,
        useRigForFront: false,
        frontFrames: fFrames,
        rigs: { front: rFront, back: rBack, sideRight: rSideR, sideLeft: rSideL },
        jumpscareSrc: A.jumpscare || "",
      };
      return enemySetCache[key];
    }

    const defaultEnemySet = getEnemyTextureSet("patient09");

    return {
      wall: deriveMaps(wallImg, 1, 1, maxAniso, false),
      floor: deriveMaps(floorImg, mapW, mapH, maxAniso, true),
      ceiling: deriveMaps(ceilImg, mapW, mapH, maxAniso, false),
      door: deriveMaps(doorImg, 1, 1, maxAniso, false),
      locker: deriveMaps(lockerImg, 1, 1, maxAniso, false),
      entity: defaultEnemySet.entity,
      entityFrontFrames: defaultEnemySet.frontFrames,
      entityRigs: defaultEnemySet.rigs,
      getEnemyTextureSet,
      bloodDecal: createBloodDecalTexture(bloodDecalImg),
      paleSkin: createPaleSkinTexture(),
      gown: createGownTexture(),
      horrorFace: createHorrorFaceTexture(jumpscareImg),
      hairStrand: createHairStrandTexture(),
      mattress: createMattressTexture(),
      rustedMetal: createRustedMetalTexture(),
      brushedSteel: createBrushedSteelTexture(),
      agedWood: createAgedWoodTexture(),
      breakerPanel: createBreakerPanelTexture(),
      deskTop: createDeskTopTexture(),
      notePaper: createNotePaperTexture(),
      keycard: createKeycardTexture(),
      battery: createBatteryTexture(),
      dust: createDustTexture(),
      smoke: createSmokeTexture(),
    };
  }

  window.HorrorTextures = {
    loadAllAssets,
    createExitSignTexture,
    createHospitalSignTexture,
  };
})();
