import * as THREE from 'three';

/**
 * ProceduralTextures synthesizes PBR material maps (Albedo, Bump, Roughness, Emissive)
 * purely via offscreen HTML5 2D Canvases — requiring zero external image assets.
 *
 * Computer Graphics Concepts Demonstrated:
 * - Color Spaces: Albedo and Emissive textures store perceptual colors and must be tagged
 *   with THREE.SRGBColorSpace so the GPU decodes them to linear light during sampling.
 *   Data maps (Roughness, Bump/Height) encode scalar physical properties and remain linear.
 * - Anisotropic Filtering & Mipmapping: Ceiling/floor textures viewed at steep grazing angles
 *   down corridors benefit from anisotropy (up to 8x) to prevent blurry mipmap smear.
 * - UV Tiling: Textures use RepeatWrapping so architectural surfaces scale seamlessly.
 */
export class ProceduralTextures {
  constructor(maxAnisotropy = 8) {
    this.maxAnisotropy = maxAnisotropy;
    this._cache = new Map();
  }

  /**
   * Helper to create a canvas and 2D context.
   */
  _makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    return { canvas, ctx };
  }

  /**
   * Wraps a canvas into a configured THREE.CanvasTexture.
   */
  _toTexture(canvas, { isColor = true, repeatX = 1, repeatY = 1, wrap = true } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (wrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Generates brushed dark metallic bulkhead wall maps (albedo + bump + roughness).
   */
  getWallMaps(repeatX = 1, repeatY = 1) {
    const key = `wall_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const rough = this._makeCanvas(size, size);

    const { ctx: a } = albedo;
    const { ctx: b } = bump;
    const { ctx: r } = rough;

    // Neutral architectural concrete-slate upper steel + charcoal lower dado (burgundy/gold kept as tasteful accents)
    a.fillStyle = '#2a2d34';
    a.fillRect(0, 0, size, size * 0.62);
    a.fillStyle = '#1e2026';
    a.fillRect(0, size * 0.62, size, size * 0.38);

    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);

    // Matte-to-satin architectural coating (~0.56 roughness)
    r.fillStyle = '#929292';
    r.fillRect(0, 0, size, size);

    // Brushed steel horizontal grain + subtle concrete micro-pores
    for (let i = 0; i < 1400; i++) {
      const y = Math.random() * size;
      const x = Math.random() * size;
      const w = 18 + Math.random() * 88;
      const shade = Math.random() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.048)';
      a.fillStyle = shade;
      a.fillRect(x, y, w, 1.4);
      r.fillStyle = Math.random() > 0.5 ? 'rgba(218,218,218,0.08)' : 'rgba(62,62,62,0.08)';
      r.fillRect(x, y, w, 1.4);
    }

    // Subtle dust/fingerprint smudge patches breaking uniform specular sheen
    for (let d = 0; d < 28; d++) {
      const dx = Math.random() * size;
      const dy = size * 0.25 + Math.random() * size * 0.65;
      const dr = 14 + Math.random() * 28;
      const dg = r.createRadialGradient(dx, dy, 2, dx, dy, dr);
      dg.addColorStop(0, 'rgba(220, 220, 220, 0.16)');
      dg.addColorStop(1, 'rgba(220, 220, 220, 0)');
      r.fillStyle = dg;
      r.beginPath();
      r.arc(dx, dy, dr, 0, Math.PI * 2);
      r.fill();
    }

    // Fine metallic wear scratches & age grime for abandoned lab realism
    for (let s = 0; s < 55; s++) {
      const sx = Math.random() * size;
      const sy = Math.random() * size;
      const len = 16 + Math.random() * 48;
      const ang = (Math.random() - 0.5) * 0.7;
      const ex = sx + Math.cos(ang) * len;
      const ey = sy + Math.sin(ang) * len;

      a.strokeStyle = 'rgba(205, 190, 178, 0.08)';
      a.lineWidth = 1;
      a.beginPath();
      a.moveTo(sx, sy);
      a.lineTo(ex, ey);
      a.stroke();

      b.strokeStyle = '#525252';
      b.lineWidth = 1.2;
      b.beginPath();
      b.moveTo(sx, sy);
      b.lineTo(ex, ey);
      b.stroke();

      r.strokeStyle = '#383838'; // shiny exposed scratch groove
      r.lineWidth = 1.1;
      r.beginPath();
      r.moveTo(sx, sy);
      r.lineTo(ex, ey);
      r.stroke();
    }

    // Subtle grime / oxidation wash near lower wall & seams
    const grime = a.createLinearGradient(0, size * 0.55, 0, size);
    grime.addColorStop(0, 'rgba(16, 10, 13, 0)');
    grime.addColorStop(1, 'rgba(12, 8, 10, 0.36)');
    a.fillStyle = grime;
    a.fillRect(0, size * 0.55, size, size * 0.45);

    // Vertical & horizontal architectural panel seams (2x2 bulkhead grid per tile) + subtle chamfer highlight
    const drawSeam = (x, y, w, h) => {
      a.fillStyle = '#0e0b0f';
      a.fillRect(x, y, w, h);
      b.fillStyle = '#1c1c1c'; // recessed groove in height map
      b.fillRect(x, y, w, h);
      r.fillStyle = '#d8d8d8'; // rougher inside crevices
      r.fillRect(x, y, w, h);
    };

    drawSeam(0, 0, size, 6);
    drawSeam(0, size * 0.5 - 2, size, 4);
    drawSeam(0, 0, 6, size);
    drawSeam(size * 0.5 - 2, 0, 4, size);

    // Subtle metallic bevel edge beside seams
    a.fillStyle = 'rgba(161, 132, 73, 0.07)';
    a.fillRect(6, 6, size - 12, 2);
    a.fillRect(6, size * 0.5 + 2, size - 12, 2);

    // Tasteful deep burgundy dado trim stripe & brushed antique-gold dividing rail
    a.fillStyle = '#3c1423';
    a.fillRect(0, size * 0.61, size, 16);
    a.fillStyle = '#8f723c';
    a.fillRect(0, size * 0.61 - 3, size, 3);
    a.fillStyle = '#15161b';
    a.fillRect(0, size - 36, size, 36);
    a.fillStyle = '#735b30';
    a.fillRect(0, size - 40, size, 4);

    // Corner rivets in muted metallic gold on each bulkhead plate
    const rivetCoords = [
      [18, 18], [size * 0.5 - 18, 18], [size * 0.5 + 18, 18], [size - 18, 18],
      [18, size * 0.5 - 18], [size * 0.5 - 18, size * 0.5 - 18],
      [size * 0.5 + 18, size * 0.5 - 18], [size - 18, size * 0.5 - 18],
      [18, size * 0.5 + 18], [size - 18, size * 0.5 + 18],
    ];
    for (const [rx, ry] of rivetCoords) {
      a.fillStyle = '#806333';
      a.beginPath();
      a.arc(rx, ry, 3.2, 0, Math.PI * 2);
      a.fill();

      b.fillStyle = '#d8d8d8'; // raised bolt head
      b.beginPath();
      b.arc(rx, ry, 3.2, 0, Math.PI * 2);
      b.fill();
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
      roughnessMap: this._toTexture(rough.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates dark tiled epoxy/concrete laboratory floor maps with realistic specular breakup.
   */
  getFloorMaps(repeatX = 4, repeatY = 4) {
    const key = `floor_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const rough = this._makeCanvas(size, size);

    const { ctx: a } = albedo;
    const { ctx: b } = bump;
    const { ctx: r } = rough;

    a.fillStyle = '#1b1d22';
    a.fillRect(0, 0, size, size);

    b.fillStyle = '#8c8c8c';
    b.fillRect(0, 0, size, size);

    // Satin-matte concrete terrazzo epoxy (~0.48-0.66 roughness) — realistic without wet mirror glare
    r.fillStyle = '#828282';
    r.fillRect(0, 0, size, size);

    const tiles = 4;
    const step = size / tiles;

    // Slight per-tile concrete slate tonal and roughness variation
    for (let tx = 0; tx < tiles; tx++) {
      for (let ty = 0; ty < tiles; ty++) {
        const delta = ((tx * 7 + ty * 13) % 5) - 2;
        const v = 32 + delta * 1.8;
        a.fillStyle = `rgb(${v}, ${v + 1}, ${v + 4})`;
        a.fillRect(tx * step + 3, ty * step + 3, step - 6, step - 6);

        const rv = 112 + ((tx * 11 + ty * 3) % 28);
        r.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
        r.fillRect(tx * step + 3, ty * step + 3, step - 6, step - 6);
      }
    }

    // Subtle surface speckle / epoxy aggregate + foot-traffic scuff variation
    for (let i = 0; i < 2800; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const s = 1 + Math.random() * 2;
      a.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.075)';
      a.fillRect(x, y, s, s);
      r.fillStyle = Math.random() > 0.5 ? 'rgba(195,195,195,0.09)' : 'rgba(35,35,35,0.09)';
      r.fillRect(x, y, s, s);
    }

    // Fine floor scuffs and micro-scratches catching grazing reflections
    for (let sc = 0; sc < 42; sc++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 10 + Math.random() * 28;
      const a0 = Math.random() * Math.PI * 2;
      a.strokeStyle = 'rgba(180, 168, 160, 0.035)';
      a.lineWidth = 1.4;
      a.beginPath();
      a.arc(x, y, rad, a0, a0 + 0.7);
      a.stroke();

      r.strokeStyle = 'rgba(165, 165, 165, 0.16)';
      r.lineWidth = 2.0;
      r.beginPath();
      r.arc(x, y, rad, a0, a0 + 0.7);
      r.stroke();
    }

    // Grout / expansion seams
    a.fillStyle = '#0b080c';
    b.fillStyle = '#252525';
    r.fillStyle = '#dcdcdc';
    for (let i = 0; i <= tiles; i++) {
      const p = i * step;
      a.fillRect(p - 2, 0, 4, size);
      a.fillRect(0, p - 2, size, 4);
      b.fillRect(p - 2, 0, 4, size);
      b.fillRect(0, p - 2, size, 4);
      r.fillRect(p - 2, 0, 4, size);
      r.fillRect(0, p - 2, size, 4);
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
      roughnessMap: this._toTexture(rough.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates detailed recessed metallic/acoustic ceiling coffer maps (albedo + bump + roughness).
   */
  getCeilingMaps(repeatX = 4, repeatY = 4) {
    const key = `ceil_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const rough = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;
    const { ctx: r } = rough;

    a.fillStyle = '#151014';
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#8a8a8a';
    b.fillRect(0, 0, size, size);
    r.fillStyle = '#a8a8a8';
    r.fillRect(0, 0, size, size);

    // Subtle ceiling tile quadrants with recessed inner coffers & vent louvers
    const half = size * 0.5;
    for (let qx = 0; qx < 2; qx++) {
      for (let qy = 0; qy < 2; qy++) {
        const px = qx * half;
        const py = qy * half;
        a.fillStyle = '#1a1318';
        a.fillRect(px + 8, py + 8, half - 16, half - 16);
        b.fillStyle = '#686868';
        b.fillRect(px + 10, py + 10, half - 20, half - 20);
        r.fillStyle = '#929292';
        r.fillRect(px + 10, py + 10, half - 20, half - 20);

        // Louver vents on alternating tiles
        if ((qx + qy) % 2 === 0) {
          for (let v = 0; v < 4; v++) {
            a.fillStyle = '#0c080b';
            a.fillRect(px + 22, py + 28 + v * 16, half - 44, 5);
            b.fillStyle = '#242424';
            b.fillRect(px + 22, py + 28 + v * 16, half - 44, 5);
          }
        }
      }
    }

    a.strokeStyle = '#0a070a';
    a.lineWidth = 6;
    a.strokeRect(0, 0, size, size);
    a.beginPath();
    a.moveTo(half, 0);
    a.lineTo(half, size);
    a.moveTo(0, half);
    a.lineTo(size, half);
    a.stroke();

    b.strokeStyle = '#262626';
    b.lineWidth = 6;
    b.strokeRect(0, 0, size, size);

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
      roughnessMap: this._toTexture(rough.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates heavy brushed & weathered armor door maps with scratches, seam plates, and rivets.
   */
  getMetalDoorMaps(repeatX = 1, repeatY = 1) {
    const key = `door_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const rough = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;
    const { ctx: r } = rough;

    a.fillStyle = '#231b20';
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    r.fillStyle = '#707070';
    r.fillRect(0, 0, size, size);

    // Brushed steel grain & wear streaks
    for (let i = 0; i < 850; i++) {
      const y = Math.random() * size;
      const x = Math.random() * size;
      const w = 30 + Math.random() * 110;
      a.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
      a.fillRect(x, y, w, 1.5);
      r.fillStyle = Math.random() > 0.5 ? 'rgba(200,200,200,0.08)' : 'rgba(45,45,45,0.08)';
      r.fillRect(x, y, w, 1.5);
    }

    // Scratches
    for (let s = 0; s < 40; s++) {
      const sx = Math.random() * size;
      const sy = Math.random() * size;
      const len = 18 + Math.random() * 55;
      const ang = (Math.random() - 0.5) * 0.8;
      a.strokeStyle = 'rgba(220, 204, 184, 0.09)';
      a.lineWidth = 1.1;
      a.beginPath();
      a.moveTo(sx, sy);
      a.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      a.stroke();
      r.strokeStyle = '#303030';
      r.beginPath();
      r.moveTo(sx, sy);
      r.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      r.stroke();
    }

    // Armor panel border & subtle antique-gold warning stripe band
    a.strokeStyle = '#120d11';
    a.lineWidth = 10;
    a.strokeRect(6, 6, size - 12, size - 12);
    b.strokeStyle = '#252525';
    b.lineWidth = 10;
    b.strokeRect(6, 6, size - 12, size - 12);

    a.fillStyle = 'rgba(161, 132, 73, 0.25)';
    a.fillRect(16, size * 0.48, size - 32, 8);

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
      roughnessMap: this._toTexture(rough.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates brushed metallic furniture/equipment maps (desks, cabinets, panels).
   */
  getBrushedMetalMaps(baseHex = '#1c171b', repeatX = 1, repeatY = 1) {
    const key = `brushed_${baseHex}_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const rough = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;
    const { ctx: r } = rough;

    a.fillStyle = baseHex;
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);
    r.fillStyle = '#6c6c6c';
    r.fillRect(0, 0, size, size);

    for (let i = 0; i < 480; i++) {
      const y = Math.random() * size;
      const x = Math.random() * size;
      const w = 18 + Math.random() * 68;
      a.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
      a.fillRect(x, y, w, 1.2);
      r.fillStyle = Math.random() > 0.5 ? 'rgba(190,190,190,0.09)' : 'rgba(50,50,50,0.09)';
      r.fillRect(x, y, w, 1.2);
    }

    for (let s = 0; s < 18; s++) {
      const sx = Math.random() * size;
      const sy = Math.random() * size;
      const len = 10 + Math.random() * 34;
      const ang = (Math.random() - 0.5) * 0.9;
      a.strokeStyle = 'rgba(220, 208, 196, 0.06)';
      a.beginPath();
      a.moveTo(sx, sy);
      a.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      a.stroke();
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
      roughnessMap: this._toTexture(rough.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Soft circular radial particle sprite texture (eliminates square-looking THREE.Points).
   */
  getParticleSpriteTexture() {
    const key = 'particle_sprite';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 64;
    const { canvas, ctx } = this._makeCanvas(size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(255, 245, 224, 0.85)');
    grad.addColorStop(0.62, 'rgba(232, 200, 148, 0.28)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Circular optical flashlight projection map for realistic center hotspot & corona falloff.
   */
  getFlashlightBeamTexture() {
    const key = 'flashlight_beam';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const { canvas, ctx } = this._makeCanvas(size, size);
    const half = size * 0.5;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(half, half, 2, half, half, half * 0.96);
    grad.addColorStop(0.0, 'rgba(255, 252, 244, 1.0)');
    grad.addColorStop(0.24, 'rgba(248, 244, 234, 0.92)');
    grad.addColorStop(0.55, 'rgba(224, 218, 208, 0.52)');
    grad.addColorStop(0.76, 'rgba(212, 206, 198, 0.24)');
    grad.addColorStop(0.84, 'rgba(235, 228, 214, 0.28)'); // subtle lens corona ring
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Vertical smooth alpha-gradient texture for subtle volumetric SpotLight scattering cones.
   */
  getLightShaftTexture() {
    const key = 'light_shaft';
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 64;
    const h = 256;
    const { canvas, ctx } = this._makeCanvas(w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
    grad.addColorStop(0.12, 'rgba(255, 255, 255, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.35)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates high-contrast yellow/black diagonal hazard safety stripe texture.
   */
  getHazardTexture(repeatX = 4, repeatY = 1) {
    const key = `hazard_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const { canvas, ctx } = this._makeCanvas(size, size);
    ctx.fillStyle = '#9c7e42';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#120e13';
    const stripeW = 32;
    for (let x = -size; x < size * 2; x += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + stripeW, 0);
      ctx.lineTo(x + stripeW - size, size);
      ctx.lineTo(x - size, size);
      ctx.closePath();
      ctx.fill();
    }

    // Subtle grime pass so stripes look industrial, not cartoonish
    ctx.fillStyle = 'rgba(10, 12, 16, 0.22)';
    ctx.fillRect(0, 0, size, size);

    const tex = this._toTexture(canvas, { isColor: true, repeatX, repeatY });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates glowing procedural computer monitor displays used as both map & emissiveMap.
   * @param {'signal' | 'diagnostics' | 'terminal' | 'lockdown'} variant
   */
  getMonitorTexture(variant = 'signal') {
    const key = `monitor_${variant}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 512;
    const h = 320;
    const { canvas, ctx } = this._makeCanvas(w, h);

    // Dark CRT/LCD background (deep burgundy-black)
    ctx.fillStyle = variant === 'lockdown' ? '#1e060b' : '#14090e';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid lines
    ctx.strokeStyle = variant === 'lockdown' ? 'rgba(255,60,70,0.14)' : 'rgba(161,132,73,0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.font = 'bold 20px Consolas, monospace';

    if (variant === 'signal') {
      ctx.fillStyle = '#c8aa6a';
      ctx.fillText('AETHER RECEIVER // CH-04', 22, 36);
      ctx.font = '15px Consolas, monospace';
      ctx.fillStyle = '#ff5a67';
      ctx.fillText('STATUS: CARRIER LOST  [432.8 MHz]', 22, 64);

      // Draw modulated oscilloscope waveform
      ctx.strokeStyle = '#b99754';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 22; x < w - 22; x += 3) {
        const t = (x - 22) / (w - 44);
        const env = Math.sin(t * Math.PI);
        const y = 175 + Math.sin(t * 42) * 58 * env + Math.cos(t * 17) * 16;
        if (x === 22) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = '#b09679';
      ctx.font = '13px Consolas, monospace';
      ctx.fillText('LAST PING: 03:14:09 UTC   SNR: -18.4 dB', 22, 290);
    } else if (variant === 'diagnostics') {
      ctx.fillStyle = '#c8aa6a';
      ctx.fillText('FACILITY TELEMETRY // SUB-LEVEL 4', 22, 36);

      const rows = [
        ['MAIN BUS POWER', 'OFFLINE', '#ff5464'],
        ['BACKUP CELL', '12% CRITICAL', '#c89b4e'],
        ['CONTAINMENT RING', 'STANDBY', '#d4be8a'],
        ['EXIT AIRLOCK', 'SEALED [LOCKED]', '#ff5464'],
        ['CHAMBER TEMP', '-4.6 C', '#65e8a6'],
      ];
      ctx.font = '16px Consolas, monospace';
      rows.forEach(([label, val, color], idx) => {
        const y = 86 + idx * 40;
        ctx.fillStyle = '#bda8b0';
        ctx.fillText(label, 24, y);
        ctx.fillStyle = color;
        ctx.fillText(val, 275, y);
      });
    } else if (variant === 'terminal') {
      ctx.fillStyle = '#d4b878';
      ctx.fillText('KERNEL LOG // AETHER-OS v4.2', 22, 36);
      ctx.font = '14px Consolas, monospace';
      const lines = [
        '> INIT SUBSTATION_RELAYS ... FAIL (ERR 0x04)',
        '> CHECKING SECTOR_B CONDUITS ... OPEN',
        '> SIGNAL_ARRAY_SYNC: TIMEOUT AFTER 12000ms',
        '> EMERGENCY_BEACONS: ACTIVE [RED_MODE]',
        '> OVERRIDE_KEY: REQUIRED AT CONTROL CONSOLE',
        '> LOCKDOWN PROTOCOL ENGAGED // DOORS SEALED',
      ];
      lines.forEach((line, i) => {
        ctx.fillStyle = i === 0 || i === 5 ? '#ff7682' : '#c8b07b';
        ctx.fillText(line, 22, 80 + i * 32);
      });
    } else if (variant === 'command_online') {
      ctx.fillStyle = '#071711';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(75, 245, 155, 0.25)';
      ctx.lineWidth = 3;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#4bf59b';
      ctx.font = 'bold 24px Consolas, monospace';
      ctx.fillText('MAIN COMMAND TERMINAL', 28, 54);
      ctx.fillStyle = '#d4b878';
      ctx.font = 'bold 18px Consolas, monospace';
      ctx.fillText('FACILITY POWER: ONLINE [640V]', 28, 102);
      ctx.fillStyle = '#9fe8c4';
      ctx.font = '15px Consolas, monospace';
      ctx.fillText('> SIGNAL ARRAY: READY FOR CALIBRATION', 28, 154);
      ctx.fillText('> AIRLOCK OVERRIDE: STANDBY [PHASE 4]', 28, 192);
      ctx.fillText('> SECTOR C COMMAND BUS: AUTHORIZED', 28, 230);
    } else if (variant === 'lockdown') {
      ctx.strokeStyle = '#ff4757';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#ff4757';
      ctx.font = 'bold 34px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('AIRLOCK SEALED', w / 2, 118);
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.fillStyle = '#ffd1d6';
      ctx.fillText('AUTHORIZATION REQUIRED', w / 2, 168);
      ctx.font = '16px Consolas, monospace';
      ctx.fillStyle = '#ff8c96';
      ctx.fillText('AUTHORIZE ESCAPE IN SECTOR C COMMAND', w / 2, 214);
      ctx.textAlign = 'left';
    } else if (variant === 'airlock_pending') {
      ctx.fillStyle = '#171209';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d4a238';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#d8c08d';
      ctx.font = 'bold 28px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('OVERRIDE AUTHORIZED', w / 2, 112);
      ctx.font = 'bold 19px Consolas, monospace';
      ctx.fillStyle = '#ff6b78';
      ctx.fillText('FINAL CLEARANCE REQUIRED', w / 2, 162);
      ctx.font = '15px Consolas, monospace';
      ctx.fillStyle = '#e5d4ad';
      ctx.fillText('TAP LVL-5 MASTER KEYCARD ON READER', w / 2, 210);
      ctx.textAlign = 'left';
    } else if (variant === 'airlock_unlocked') {
      ctx.fillStyle = '#071711';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#4bf59b';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#4bf59b';
      ctx.font = 'bold 28px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CLEARANCE GRANTED', w / 2, 115);
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.fillStyle = '#d8c08d';
      ctx.fillText('BLAST DOOR UNSEALED', w / 2, 165);
      ctx.font = '16px Consolas, monospace';
      ctx.fillStyle = '#9fe8c4';
      ctx.fillText('PROCEED THROUGH BLAST DOOR', w / 2, 212);
      ctx.textAlign = 'left';
    } else if (variant === 'security_locked') {
      ctx.fillStyle = '#140c10';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#641c35';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#d8c08d';
      ctx.font = 'bold 24px Consolas, monospace';
      ctx.fillText('SECONDARY SECURITY STATION', 28, 58);
      ctx.fillStyle = '#ff6b78';
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.fillText('MASTER VAULT: LOCKED', 28, 126);
      ctx.fillStyle = '#cbb9c0';
      ctx.font = '16px Consolas, monospace';
      ctx.fillText('> AUTHORIZE ESCAPE OVERRIDE FIRST', 28, 178);
      ctx.fillText('> LEVEL-5 CREDENTIALS STANDBY', 28, 214);
    } else if (variant === 'security_unlocked') {
      ctx.fillStyle = '#071711';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#4bf59b';
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#4bf59b';
      ctx.font = 'bold 24px Consolas, monospace';
      ctx.fillText('SECONDARY SECURITY STATION', 28, 58);
      ctx.fillStyle = '#d8c08d';
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.fillText('MASTER VAULT: UNLOCKED', 28, 126);
      ctx.fillStyle = '#9fe8c4';
      ctx.font = '16px Consolas, monospace';
      ctx.fillText('> LVL-5 MASTER KEYCARD DISPENSED', 28, 178);
      ctx.fillText('> PROCEED TO SECTOR E AIRLOCK', 28, 214);
    }

    // Scanline effect
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5);
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a scientific research whiteboard texture with diagrams & lore clues.
   */
  getWhiteboardTexture() {
    const key = 'whiteboard';
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 1024;
    const h = 512;
    const { canvas, ctx } = this._makeCanvas(w, h);

    // Off-white porcelain whiteboard surface with subtle smudges
    ctx.fillStyle = '#d7dfe6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(130, 150, 170, 0.12)';
    ctx.fillRect(60, 40, 380, 190);
    ctx.fillRect(540, 220, 400, 210);

    // Header
    ctx.fillStyle = '#182b3a';
    ctx.font = 'bold 30px Segoe UI, sans-serif';
    ctx.fillText('PROJECT AETHER — SIGNAL RESONANCE LOG', 40, 56);

    ctx.strokeStyle = '#1e6ca8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(40, 74);
    ctx.lineTo(680, 74);
    ctx.stroke();

    // Notes
    ctx.font = '22px Consolas, monospace';
    ctx.fillStyle = '#1f2d3a';
    ctx.fillText('1. Carrier frequency locked at 432.8 MHz', 44, 120);
    ctx.fillText('2. Substation breaker tripped at 03:14', 44, 158);
    ctx.fillStyle = '#a8222f';
    ctx.fillText('3. DO NOT unseal Airlock before Control override!', 44, 196);

    // Wave equation sketch
    ctx.fillStyle = '#1c4d7a';
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText('Ψ(x,t) = A · exp(-αt) · sin(kx - ωt)', 48, 270);

    // Signal curve diagram
    ctx.strokeStyle = '#1b5f9e';
    ctx.lineWidth = 3;
    ctx.strokeRect(48, 300, 420, 160);
    ctx.strokeStyle = '#c42b3b';
    ctx.beginPath();
    for (let i = 0; i <= 380; i += 4) {
      const t = i / 380;
      const y = 380 + Math.sin(t * 26) * 58 * Math.exp(-t * 1.8);
      if (i === 0) ctx.moveTo(68 + i, y);
      else ctx.lineTo(68 + i, y);
    }
    ctx.stroke();

    // Facility schematic box on right side
    ctx.strokeStyle = '#223344';
    ctx.lineWidth = 3;
    ctx.strokeRect(560, 110, 400, 350);
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillStyle = '#223344';
    ctx.fillText('SUB-LEVEL 4 SCHEMATIC', 630, 145);

    ctx.strokeRect(610, 330, 180, 100);
    ctx.strokeRect(660, 210, 80, 120);
    ctx.strokeRect(740, 230, 120, 90);
    ctx.strokeRect(580, 220, 80, 65);
    ctx.font = '14px Consolas, monospace';
    ctx.fillText('MAIN LAB', 662, 386);
    ctx.fillText('CTRL', 776, 280);
    ctx.fillText('PWR', 602, 258);
    ctx.fillStyle = '#b0202e';
    ctx.fillText('EXIT [LOCKED]', 645, 195);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a crisp signage plaque texture for doorways/walls.
   */
  getSignTexture(title, subtitle, accentColor = '#A18449') {
    const key = `sign_${title}_${subtitle}_${accentColor}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 512;
    const h = 160;
    const { canvas, ctx } = this._makeCanvas(w, h);

    ctx.fillStyle = '#140b10';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = accentColor;
    ctx.fillRect(22, 22, 12, h - 44);

    ctx.fillStyle = '#eef6fc';
    ctx.font = 'bold 34px Segoe UI, sans-serif';
    ctx.fillText(title, 52, 74);

    ctx.fillStyle = accentColor;
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillText(subtitle, 52, 118);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates an electrical breaker / gauge panel face texture.
   */
  getElectricalPanelTexture() {
    const key = 'elec_panel';
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 256;
    const h = 384;
    const { canvas, ctx } = this._makeCanvas(w, h);

    ctx.fillStyle = '#26303c';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#121820';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Warning header
    ctx.fillStyle = '#d89b1c';
    ctx.fillRect(20, 20, w - 40, 44);
    ctx.fillStyle = '#14171c';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText('HIGH VOLTAGE 480V', 34, 48);

    // Analog dial gauges
    [76, 180].forEach((cx) => {
      ctx.fillStyle = '#10151c';
      ctx.beginPath();
      ctx.arc(cx, 120, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7d92a6';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Gauge needle resting at 0 (power off)
      ctx.strokeStyle = '#ff4b5c';
      ctx.beginPath();
      ctx.moveTo(cx, 120);
      ctx.lineTo(cx - 20, 132);
      ctx.stroke();
    });

    // Breaker switch bank
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 2; col++) {
        const bx = 38 + col * 96;
        const by = 186 + row * 40;
        ctx.fillStyle = '#11161d';
        ctx.fillRect(bx, by, 78, 28);
        ctx.fillStyle = '#c83b48'; // tripped red indicator
        ctx.fillRect(bx + 6, by + 6, 14, 16);
        ctx.fillStyle = '#3b4856';
        ctx.fillRect(bx + 30, by + 4, 40, 20);
      }
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a crisp laboratory research note / clipboard sheet texture.
   * @param {string} title
   * @param {string[]} lines
   */
  getNoteTexture(title, lines) {
    const key = `note_${title}_${lines.join('|')}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 384;
    const h = 512;
    const { canvas, ctx } = this._makeCanvas(w, h);

    // Off-white archival lab paper
    ctx.fillStyle = '#e7edf2';
    ctx.fillRect(0, 0, w, h);

    // Header band (deep burgundy with antique gold accent)
    ctx.fillStyle = '#380D1D';
    ctx.fillRect(0, 0, w, 72);
    ctx.fillStyle = '#A18449';
    ctx.font = 'bold 20px Consolas, monospace';
    ctx.fillText('AETHER LAB // LOG', 22, 30);
    ctx.fillStyle = '#f4ece2';
    ctx.font = 'bold 18px Segoe UI, sans-serif';
    ctx.fillText(title, 22, 56);

    // Subtle ruled lines
    ctx.strokeStyle = 'rgba(20, 60, 100, 0.14)';
    ctx.lineWidth = 1;
    for (let y = 110; y < h - 30; y += 34) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(w - 20, y);
      ctx.stroke();
    }

    ctx.fillStyle = '#1b2836';
    ctx.font = '18px Consolas, monospace';
    lines.forEach((line, idx) => {
      ctx.fillText(line, 24, 132 + idx * 34);
    });

    // Red stamp at bottom
    ctx.strokeStyle = '#b92b3b';
    ctx.lineWidth = 3;
    ctx.strokeRect(210, 420, 146, 46);
    ctx.fillStyle = '#b92b3b';
    ctx.font = 'bold 16px Consolas, monospace';
    ctx.fillText('CLEARANCE LVL-2', 218, 449);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a procedural Level-2 or Level-5 Master Security Keycard badge texture.
   */
  getKeycardTexture(level = 2) {
    const key = `keycard_lvl${level}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const isMaster = level === 5;
    const w = 384;
    const h = 240;
    const { canvas, ctx } = this._makeCanvas(w, h);

    ctx.fillStyle = isMaster ? '#2a0915' : '#1c0b12';
    ctx.fillRect(0, 0, w, h);

    // Muted antique gold security header stripe
    ctx.fillStyle = isMaster ? '#d4b36a' : '#A18449';
    ctx.fillRect(0, 0, w, 52);
    ctx.fillStyle = '#100D11';
    ctx.font = 'bold 22px Consolas, monospace';
    ctx.fillText(
      isMaster ? 'MASTER KEYCARD // LVL 5' : 'SECURITY KEYCARD // LVL 2',
      18,
      34
    );

    // Dark metallic gold smart-chip graphic
    ctx.fillStyle = '#d4b36a';
    ctx.fillRect(28, 84, 58, 44);
    ctx.strokeStyle = '#806333';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 84, 58, 44);

    ctx.fillStyle = '#f2ebe3';
    ctx.font = 'bold 21px Segoe UI, sans-serif';
    ctx.fillText(isMaster ? 'DIRECTORATE CLEARANCE' : 'DR. E. VANCE', 108, 102);
    ctx.fillStyle = '#cbb074';
    ctx.font = '16px Consolas, monospace';
    ctx.fillText(
      isMaster ? 'SECTOR E — FINAL AIRLOCK' : 'SECTOR C — CONTROL ROOM',
      108,
      130
    );

    // Magnetic/barcode footer
    ctx.fillStyle = isMaster ? '#58152c' : '#380D1D';
    ctx.fillRect(24, 166, w - 48, 46);
    ctx.fillStyle = '#e3d5c3';
    for (let x = 36; x < w - 42; x += 9) {
      const bw = (x * 7) % 5 === 0 ? 5 : 2;
      ctx.fillRect(x, 174, bw, 30);
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a wall-mounted Signal Frequency Reference Chart texture for Sector B Hallway.
   */
  getFrequencyChartTexture() {
    const key = 'freq_chart';
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 640;
    const h = 440;
    const { canvas, ctx } = this._makeCanvas(w, h);

    ctx.fillStyle = '#140b10';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#A18449';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = '#380D1D';
    ctx.fillRect(14, 14, w - 28, 72);

    ctx.fillStyle = '#d8c08d';
    ctx.font = 'bold 24px Consolas, monospace';
    ctx.fillText('SIGNAL FREQUENCY REFERENCE CHART', 34, 58);

    const rows = [
      ['BAND 1', '108.4 MHz', 'BASE INDEX: 2'],
      ['BAND 2', '216.0 MHz', 'BASE INDEX: 4'],
      ['BAND 3', '432.8 MHz', 'BASE INDEX: 5'],
      ['BAND 4', '865.6 MHz', 'BASE INDEX: 9'],
    ];

    rows.forEach(([band, freq, idxText], i) => {
      const y = 128 + i * 68;
      ctx.fillStyle = i === 2 ? 'rgba(100, 28, 53, 0.72)' : 'rgba(28, 15, 22, 0.85)';
      ctx.fillRect(32, y - 34, w - 64, 52);
      ctx.strokeStyle = i === 2 ? '#A18449' : 'rgba(161, 132, 73, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(32, y - 34, w - 64, 52);

      ctx.fillStyle = '#cbb074';
      ctx.font = 'bold 20px Consolas, monospace';
      ctx.fillText(band, 50, y);

      ctx.fillStyle = '#f2ebe3';
      ctx.fillText(freq, 190, y);

      ctx.fillStyle = '#e0c68c';
      ctx.fillText(idxText, 385, y);
    });

    ctx.fillStyle = '#b09fa6';
    ctx.font = '15px Consolas, monospace';
    ctx.fillText('CAESAR PROTOCOL: FINAL SHIFT = BASE INDEX + LOG CALIBRATION OFFSET', 34, 405);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Creates an offscreen canvas + CanvasTexture for live animated 3D monitor waveforms.
   */
  createAnimatedSignalDisplay() {
    const w = 512;
    const h = 320;
    const { canvas, ctx } = this._makeCanvas(w, h);
    const texture = this._toTexture(canvas, { isColor: true, wrap: false });

    const draw = (time, decoded = false) => {
      ctx.fillStyle = decoded ? '#091811' : '#180910';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = decoded ? 'rgba(75, 245, 155, 0.16)' : 'rgba(161, 132, 73, 0.16)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      ctx.fillStyle = decoded ? '#4bf59b' : '#d8c08d';
      ctx.font = 'bold 21px Consolas, monospace';
      ctx.fillText(
        decoded ? 'TRANSMISSION DECODED // 432.8 MHz' : 'CORRUPTED TRANSMISSION // 432.8 MHz',
        22,
        40
      );

      ctx.fillStyle = decoded ? '#9fe8c4' : '#ff6b78';
      ctx.font = '15px Consolas, monospace';
      ctx.fillText(
        decoded ? 'STATUS: EMERGENCY OVERRIDE ROUTED' : 'PACKET: NGYNARVNWC OJRUNM  [SHIFT ??]',
        22,
        68
      );

      // Animated live oscilloscope wave
      ctx.strokeStyle = decoded ? '#4bf59b' : '#c8a661';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let x = 22; x < w - 22; x += 4) {
        const t = (x - 22) / (w - 44);
        const env = Math.sin(t * Math.PI);
        const noise = decoded ? 0 : Math.sin(t * 53 + time * 9.5) * 14;
        const y = 175 + Math.sin(t * 18 - time * 3.8) * 48 * env + noise * env;
        if (x === 22) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.fillStyle = decoded ? '#65e8a6' : '#b89f72';
      ctx.font = '14px Consolas, monospace';
      ctx.fillText(
        decoded ? '> ESCAPE SYSTEM UNLOCK VECTOR READY' : '> PRESS [E] TO OPEN SIGNAL DECODER',
        22,
        286
      );
      texture.needsUpdate = true;
    };

    draw(0, false);
    return { texture, draw };
  }

  /**
   * Generates mossy forest earth & pine-needle ground maps for the outdoor moonlit escape clearing.
   */
  getForestGroundMaps(repeatX = 10, repeatY = 10) {
    const key = `forest_ground_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const rough = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;
    const { ctx: r } = rough;

    a.fillStyle = '#151c17';
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#787878';
    b.fillRect(0, 0, size, size);
    r.fillStyle = '#d4d4d4';
    r.fillRect(0, 0, size, size);

    // Moss & damp soil patches
    for (let i = 0; i < 160; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const rad = 18 + Math.random() * 48;
      const g = a.createRadialGradient(px, py, 2, px, py, rad);
      const isMoss = Math.random() > 0.45;
      g.addColorStop(0, isMoss ? 'rgba(28, 48, 32, 0.45)' : 'rgba(28, 22, 18, 0.52)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      a.fillStyle = g;
      a.fillRect(px - rad, py - rad, rad * 2, rad * 2);

      b.fillStyle = isMoss ? 'rgba(170,170,170,0.22)' : 'rgba(90,90,90,0.22)';
      b.beginPath();
      b.arc(px, py, rad * 0.6, 0, Math.PI * 2);
      b.fill();
    }

    // Scattered pebbles, fallen pine needles & twigs
    for (let i = 0; i < 1400; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const len = 3 + Math.random() * 8;
      const ang = Math.random() * Math.PI * 2;
      a.strokeStyle = Math.random() > 0.4 ? 'rgba(42, 34, 24, 0.55)' : 'rgba(34, 58, 38, 0.45)';
      a.lineWidth = 1.1;
      a.beginPath();
      a.moveTo(x, y);
      a.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      a.stroke();
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
      roughnessMap: this._toTexture(rough.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates vertical pine bark maps for the moonlit forest trees.
   */
  getBarkMaps(repeatX = 2, repeatY = 4) {
    const key = `bark_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;

    a.fillStyle = '#241b17';
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);

    for (let i = 0; i < 240; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const h = 18 + Math.random() * 64;
      const w = 2 + Math.random() * 5;
      const dark = Math.random() > 0.45;
      a.fillStyle = dark ? 'rgba(16, 11, 9, 0.65)' : 'rgba(56, 44, 34, 0.45)';
      a.fillRect(x, y, w, h);
      b.fillStyle = dark ? '#383838' : '#c4c4c4';
      b.fillRect(x, y, w, h);
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates dark granite & moss rock surface maps.
   */
  getRockMaps(repeatX = 2, repeatY = 2) {
    const key = `rock_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;

    a.fillStyle = '#252930';
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#828282';
    b.fillRect(0, 0, size, size);

    for (let i = 0; i < 260; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 4 + Math.random() * 18;
      const tone = Math.random() > 0.72 ? 'rgba(34, 52, 36, 0.35)' : Math.random() > 0.5 ? 'rgba(52, 58, 66, 0.42)' : 'rgba(18, 20, 26, 0.48)';
      a.fillStyle = tone;
      a.beginPath();
      a.arc(x, y, rad, 0, Math.PI * 2);
      a.fill();
      b.fillStyle = Math.random() > 0.5 ? 'rgba(185,185,185,0.28)' : 'rgba(65,65,65,0.28)';
      b.beginPath();
      b.arc(x, y, rad, 0, Math.PI * 2);
      b.fill();
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates weathered industrial warning/facility stencil signage for environmental storytelling.
   */
  getWallCautionTexture(headline = 'PROJECT AETHER', sub = 'SUB-LEVEL 4 // CONTAINMENT ZONE') {
    const key = `caution_${headline}_${sub}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 512;
    const h = 192;
    const { canvas, ctx } = this._makeCanvas(w, h);

    ctx.fillStyle = '#180d12';
    ctx.fillRect(0, 0, w, h);

    // Subtle burgundy & gold hazard band
    ctx.fillStyle = '#641c35';
    ctx.fillRect(10, 10, w - 20, 22);
    ctx.fillRect(10, h - 32, w - 20, 22);
    ctx.strokeStyle = '#a18449';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#d8c08d';
    ctx.font = 'bold 34px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(headline, w / 2, 92);

    ctx.fillStyle = '#cbb9c0';
    ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText(sub, w / 2, 134);
    ctx.textAlign = 'left';

    // Subtle weathering scratches
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = 'rgba(20, 12, 16, 0.35)';
      ctx.beginPath();
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 14);
      ctx.stroke();
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates an alpha-cutout feathery pine bough branch spray texture
   * with a central woody stem, twiglets, and hundreds of layered evergreen needles.
   */
  getPineBranchTexture() {
    const key = 'pine_branch_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const { canvas, ctx } = this._makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    // Helper to draw dense needle clusters along a woody twig segment
    const drawNeedleSpray = (x0, y0, x1, y1, width, count) => {
      // Woody branchlet
      ctx.strokeStyle = '#3d2a1e';
      ctx.lineWidth = Math.max(2, width * 0.08);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      const dx = x1 - x0;
      const dy = y1 - y0;
      const baseAngle = Math.atan2(dy, dx);

      for (let i = 0; i < count; i++) {
        const t = i / count;
        const px = x0 + dx * t;
        const py = y0 + dy * t;
        const side = i % 2 === 0 ? 1 : -1;
        const spread = 0.42 + (1 - t * 0.35) * 0.62 + (Math.sin(i * 1.7) * 0.14);
        const angle = baseAngle + side * spread;
        const needleLen = width * (0.38 + 0.55 * (1 - t * 0.45) + (i % 5) * 0.06);

        const g = Math.floor(42 + (i % 6) * 11 + t * 24);
        const r = Math.floor(20 + (i % 4) * 5 + t * 10);
        const b = Math.floor(28 + (i % 5) * 6 + t * 14);
        ctx.strokeStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.lineWidth = 1.6 + (i % 2) * 0.7;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(angle) * needleLen, py + Math.sin(angle) * needleLen);
        ctx.stroke();
      }
    };

    // Main central bough rib from bottom center upward
    drawNeedleSpray(256, 495, 256, 48, 86, 170);
    // Irregular lateral sub-branches radiating at varied organic angles
    const subBranches = [
      [256, 435, 92, 345, 68, 125],
      [256, 420, 422, 330, 68, 125],
      [256, 355, 76, 250, 64, 120],
      [256, 340, 436, 238, 64, 120],
      [256, 265, 96, 165, 58, 105],
      [256, 255, 412, 152, 58, 105],
      [256, 185, 138, 96, 50, 90],
      [256, 178, 376, 88, 50, 90],
      [256, 118, 188, 54, 42, 70],
      [256, 112, 324, 52, 42, 70],
    ];
    for (const [x0, y0, x1, y1, w, cnt] of subBranches) {
      drawNeedleSpray(x0, y0, x1, y1, w, cnt);
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates an alpha-tested curved wild grass cluster sprite card texture.
   */
  getGrassClusterTexture() {
    const key = 'grass_cluster_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const { canvas, ctx } = this._makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    const bladeCount = 30;
    for (let i = 0; i < bladeCount; i++) {
      const t = i / (bladeCount - 1);
      const startX = 128 + (t - 0.5) * 92 + Math.sin(i * 3.1) * 8;
      const startY = 252;
      const lean = (t - 0.5) * 115 + Math.cos(i * 2.3) * 26;
      const height = 115 + ((i * 37) % 105);
      const tipX = startX + lean;
      const tipY = Math.max(14, startY - height);
      const ctrlX = startX + lean * 0.35;
      const ctrlY = startY - height * 0.6;
      const baseHalf = 2.6 + (i % 3) * 0.9;

      const grad = ctx.createLinearGradient(startX, startY, tipX, tipY);
      grad.addColorStop(0, '#1a281a');
      grad.addColorStop(0.55, i % 3 === 0 ? '#365432' : '#2d472c');
      grad.addColorStop(1, i % 4 === 0 ? '#687d4b' : '#4a6b44');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(startX - baseHalf, startY);
      ctx.quadraticCurveTo(ctrlX - baseHalf * 0.5, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX + baseHalf * 0.5, ctrlY, startX + baseHalf, startY);
      ctx.closePath();
      ctx.fill();
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a detailed alpha-tested woodland fern frond texture with paired pinnae.
   */
  getFernFrondTexture() {
    const key = 'fern_frond_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 256;
    const h = 384;
    const { canvas, ctx } = this._makeCanvas(w, h);
    ctx.clearRect(0, 0, w, h);

    // Central stem (rachis)
    ctx.strokeStyle = '#334d28';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 378);
    ctx.quadraticCurveTo(132, 195, 128, 16);
    ctx.stroke();

    const pairs = 22;
    for (let i = 0; i < pairs; i++) {
      const f = i / (pairs - 1);
      const y = 342 - f * 314;
      const stemX = 128 + Math.sin(f * Math.PI) * 3;
      const span = (1 - Math.pow(f, 1.35)) * 102 * (0.45 + 0.55 * Math.sin(Math.min(1, f * 3.5) * Math.PI * 0.5));
      const leafW = Math.max(4, 13 * (1 - f * 0.65));

      for (const side of [-1, 1]) {
        const tipX = stemX + side * Math.max(8, span);
        const tipY = y - 14 - f * 8;
        const g = Math.floor(66 + f * 28 + (i % 3) * 8);
        ctx.fillStyle = `rgb(${Math.floor(32 + f * 12)}, ${g}, ${Math.floor(30 + f * 10)})`;
        ctx.beginPath();
        ctx.moveTo(stemX, y + leafW * 0.35);
        ctx.quadraticCurveTo(stemX + side * span * 0.52, y - leafW * 0.7, tipX, tipY);
        ctx.quadraticCurveTo(stemX + side * span * 0.48, y + leafW * 0.45, stemX, y - leafW * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates an alpha-tested woodland shrub/undergrowth leaf spray texture.
   */
  getShrubBranchTexture() {
    const key = 'shrub_branch_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const { canvas, ctx } = this._makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    // Tangled woody stems from root
    ctx.strokeStyle = '#3b2b20';
    ctx.lineCap = 'round';
    const twigs = [
      [128, 250, 128, 60, 5],
      [128, 232, 54, 110, 4],
      [128, 224, 202, 108, 4],
      [128, 175, 42, 65, 3],
      [128, 168, 212, 62, 3],
      [88, 155, 68, 48, 2.5],
      [168, 155, 188, 46, 2.5],
    ];
    for (const [x0, y0, x1, y1, lw] of twigs) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.5 + (x1 - 128) * 0.1, (y0 + y1) * 0.5, x1, y1);
      ctx.stroke();
    }

    // Irregular overlapping forest leaves
    for (let i = 0; i < 115; i++) {
      const s1 = Math.sin(i * 19.7 + 0.4) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 53.1 + 1.2) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const ang = r1 * Math.PI * 2;
      const cx = 128 + (r1 - 0.5) * 185 * (0.45 + 0.55 * (1 - r2 * 0.4));
      const cy = 36 + r2 * 192;
      const rx = 10 + (i % 5) * 2.5;
      const ry = 5 + (i % 4) * 1.4;

      const shade = i % 3;
      ctx.fillStyle = shade === 0 ? '#243d26' : shade === 1 ? '#2f4d2d' : '#1d3221';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a rich lunar surface map with maria basalt plains, impact craters, and Tycho rays.
   */
  getMoonSurfaceTexture() {
    const key = 'moon_surface_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const { canvas, ctx } = this._makeCanvas(size, size);

    // Base lunar regolith highlands
    const baseGrad = ctx.createRadialGradient(236, 226, 24, 256, 256, 256);
    baseGrad.addColorStop(0, '#eef1f6');
    baseGrad.addColorStop(0.65, '#cfd6df');
    baseGrad.addColorStop(1, '#98a3b3');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Dark basaltic maria (seas)
    const maria = [
      [195, 165, 92, 74, 0.25, 'rgba(92, 102, 118, 0.52)'],
      [285, 188, 76, 60, -0.35, 'rgba(84, 94, 110, 0.48)'],
      [340, 248, 68, 56, 0.4, 'rgba(80, 90, 108, 0.45)'],
      [148, 255, 86, 94, -0.2, 'rgba(98, 108, 122, 0.42)'],
      [252, 295, 64, 48, 0.15, 'rgba(88, 98, 114, 0.36)'],
      [388, 178, 34, 30, 0, 'rgba(76, 86, 104, 0.48)'], // Mare Crisium
    ];
    for (const [mx, my, rx, ry, rot, col] of maria) {
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(rot);
      const mg = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, Math.max(rx, ry));
      mg.addColorStop(0, col);
      mg.addColorStop(1, 'rgba(130, 140, 155, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Impact craters with shadowed basin + sunlit rim
    for (let i = 0; i < 160; i++) {
      const s1 = Math.sin(i * 17.13 + 0.9) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 41.79 + 2.3) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const cx = 36 + r1 * (size - 72);
      const cy = 36 + r2 * (size - 72);
      const rad = i < 12 ? 12 + (i % 5) * 4 : 2 + (i % 6) * 1.4;

      ctx.fillStyle = 'rgba(78, 86, 98, 0.28)';
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(248, 250, 255, 0.32)';
      ctx.lineWidth = Math.max(1, rad * 0.14);
      ctx.beginPath();
      ctx.arc(cx - rad * 0.08, cy - rad * 0.08, rad * 0.94, Math.PI * 0.8, Math.PI * 1.9);
      ctx.stroke();
    }

    // Bright southern crater & ejecta rays (Tycho-like detail)
    const tx = 232;
    const ty = 374;
    for (let r = 0; r < 14; r++) {
      const ang = (r / 14) * Math.PI * 2 + 0.2;
      const len = 45 + (r % 3) * 32;
      const rg = ctx.createLinearGradient(tx, ty, tx + Math.cos(ang) * len, ty + Math.sin(ang) * len);
      rg.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
      rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = rg;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + Math.cos(ang) * len, ty + Math.sin(ang) * len);
      ctx.stroke();
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates soft translucent moonlit stratocumulus cloud wisps for the night sky.
   */
  getCloudLayerTexture() {
    const key = 'night_clouds_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 512;
    const { canvas, ctx } = this._makeCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    for (let i = 0; i < 64; i++) {
      const s1 = Math.sin(i * 27.9 + 0.6) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 67.3 + 1.4) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      const x = 96 + r1 * 320;
      const y = 110 + r2 * 290;
      const rad = 36 + (i % 7) * 16;

      const grad = ctx.createRadialGradient(x, y, rad * 0.1, x, y, rad);
      grad.addColorStop(0, 'rgba(155, 182, 222, 0.22)');
      grad.addColorStop(0.55, 'rgba(84, 108, 148, 0.11)');
      grad.addColorStop(1, 'rgba(25, 38, 64, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y, rad * 1.45, rad * 0.72, (r1 - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = this._toTexture(canvas, { isColor: true, wrap: true, repeatX: 2, repeatY: 1 });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates a soft velvety moss cushion map for forest boulders, logs, and soil banks.
   */
  getMossMaps(repeatX = 2, repeatY = 2) {
    const key = `moss_${repeatX}_${repeatY}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 256;
    const albedo = this._makeCanvas(size, size);
    const bump = this._makeCanvas(size, size);
    const { ctx: a } = albedo;
    const { ctx: b } = bump;

    a.fillStyle = '#243c23';
    a.fillRect(0, 0, size, size);
    b.fillStyle = '#808080';
    b.fillRect(0, 0, size, size);

    for (let i = 0; i < 650; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const rad = 2 + Math.random() * 6;
      a.fillStyle = i % 3 === 0 ? 'rgba(56, 88, 44, 0.5)' : i % 2 === 0 ? 'rgba(26, 48, 25, 0.55)' : 'rgba(72, 102, 52, 0.35)';
      a.beginPath();
      a.arc(x, y, rad, 0, Math.PI * 2);
      a.fill();

      b.fillStyle = i % 2 === 0 ? 'rgba(210, 210, 210, 0.35)' : 'rgba(55, 55, 55, 0.35)';
      b.beginPath();
      b.arc(x, y, rad, 0, Math.PI * 2);
      b.fill();
    }

    const maps = {
      map: this._toTexture(albedo.canvas, { isColor: true, repeatX, repeatY }),
      bumpMap: this._toTexture(bump.canvas, { isColor: false, repeatX, repeatY }),
    };
    this._cache.set(key, maps);
    return maps;
  }

  /**
   * Generates a crisp mechanical laboratory keyboard key-cap layout texture.
   */
  getKeyboardTexture() {
    const key = 'keyboard_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 256;
    const h = 96;
    const { canvas, ctx } = this._makeCanvas(w, h);
    ctx.fillStyle = '#17191d';
    ctx.fillRect(0, 0, w, h);

    // Key rows (dark keycaps with subtle antique-gold Esc & Enter accents)
    const rows = [14, 14, 13, 12, 8];
    const rowY = [10, 26, 42, 58, 74];
    rows.forEach((count, rIdx) => {
      const startX = 10;
      const avail = w - 20;
      const cellW = avail / count;
      for (let c = 0; c < count; c++) {
        const isAccent = (rIdx === 0 && c === 0) || (rIdx === 2 && c === count - 1);
        ctx.fillStyle = isAccent ? '#8d703b' : '#2c3038';
        ctx.fillRect(startX + c * cellW + 1.5, rowY[rIdx], cellW - 3, 12);
        ctx.fillStyle = 'rgba(220, 226, 232, 0.28)';
        ctx.fillRect(startX + c * cellW + 3, rowY[rIdx] + 2, Math.max(2, cellW - 7), 2);
      }
    });

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Generates authentic laboratory reagent bottle label textures.
   */
  getBottleLabelTexture(formula = 'AETHER-04', hazard = 'CORROSIVE', accent = '#a18449') {
    const key = `bottle_${formula}_${hazard}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const w = 256;
    const h = 128;
    const { canvas, ctx } = this._makeCanvas(w, h);

    ctx.fillStyle = '#ddd6c8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3c1423';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 24, w, 6);

    ctx.fillStyle = '#f2e8d4';
    ctx.font = 'bold 14px Consolas, monospace';
    ctx.fillText(hazard, 12, 17);

    ctx.fillStyle = '#181a1f';
    ctx.font = 'bold 28px Consolas, monospace';
    ctx.fillText(formula, 14, 68);

    ctx.fillStyle = '#4c4f57';
    ctx.font = '14px Consolas, monospace';
    ctx.fillText('SUB-LEVEL 4 // 500 mL', 14, 100);

    // Slight paper wear
    ctx.fillStyle = 'rgba(80, 66, 52, 0.14)';
    ctx.fillRect(195, 42, 42, 65);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }

  /**
   * Soft Gaussian contact shadow disc texture for grounding furniture and characters cleanly.
   */
  getContactShadowTexture() {
    const key = 'contact_shadow_v2';
    if (this._cache.has(key)) return this._cache.get(key);

    const size = 128;
    const { canvas, ctx } = this._makeCanvas(size, size);
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(6, 5, 8, 0.72)');
    g.addColorStop(0.45, 'rgba(6, 5, 8, 0.36)');
    g.addColorStop(1.0, 'rgba(6, 5, 8, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    const tex = this._toTexture(canvas, { isColor: true, wrap: false });
    this._cache.set(key, tex);
    return tex;
  }
}
