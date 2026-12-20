import * as THREE from 'three';

/**
 * GraphicsEngine encapsulates core WebGL rendering configuration:
 * - Perspective projection camera (clip-space frustum & aspect ratio handling)
 * - WebGLRenderer with physically-based tone mapping and sRGB output color space
 * - PCFSoftShadowMap for realistic soft shadow edges
 * - Exponential squared atmospheric fog (FogExp2) for depth perception
 */
export class GraphicsEngine {
  /**
   * @param {HTMLElement} container - DOM element that hosts the WebGL canvas.
   */
  constructor(container) {
    this.container = container;

    // 1. Scene & Atmospheric Depth Cues
    // FogExp2 approximates Beer-Lambert atmospheric light scattering/attenuation:
    // transmittance = exp(-(density * distance)^2), fading distant corridor geometry
    // smoothly into soft black (#100D11).
    this.scene = new THREE.Scene();
    const fogColor = new THREE.Color(0x100d11);
    this.scene.background = fogColor;
    this.scene.fog = new THREE.FogExp2(0x100d11, 0.038);

    // 2. Perspective Camera
    // FOV = 68 deg provides an immersive first-person field of view without strong edge distortion.
    // Near plane = 0.1m prevents clipping nearby held objects while preserving 24-bit depth buffer
    // precision (pushing 'near' too low like 0.001 causes severe Z-fighting at medium distances).
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 80);
    this.scene.add(this.camera);

    // 3. WebGLRenderer Setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    // Cap pixel ratio at 2 to balance crispness on HiDPI displays with fragment shader fill-rate
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    // Shadow Mapping:
    // PCFSoftShadowMap performs Percentage-Closer Filtering (bilinear taps across the shadow depth map)
    // to soften harsh shadow texel edges caused by finite shadow map resolution.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Color Management & Tone Mapping:
    // Physically-based lighting computes radiance in linear color space (HDR values > 1.0).
    // ACESFilmicToneMapping compresses bright highlights (neon LEDs, emissive screens, spotlights)
    // smoothly into [0, 1] displayable range before converting linear -> sRGB gamma encoding.
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    container.appendChild(this.renderer.domElement);

    // 4. Multi-band studio-grade procedural PBR reflection map for brushed steel, glass, & epoxy surfaces
    this._envRenderTarget = this._buildLabEnvironmentMap();
    this.scene.environment = this._envRenderTarget.texture;
    this.scene.environmentIntensity = 0.68;

    this._onResize = this.handleResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _buildLabEnvironmentMap() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#181c24');
    grad.addColorStop(0.32, '#2d323d');
    grad.addColorStop(0.48, '#261820');
    grad.addColorStop(0.56, '#1b1d22');
    grad.addColorStop(1.0, '#0a090c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Overhead cool-warm fluorescent troughs + antique gold & burgundy horizon bounce
    const lights = [
      { x: 64, y: 42, w: 68, h: 18, color: 'rgba(232, 240, 248, 0.82)' },
      { x: 188, y: 36, w: 82, h: 18, color: 'rgba(244, 232, 212, 0.72)' },
      { x: 320, y: 44, w: 72, h: 18, color: 'rgba(232, 240, 248, 0.8)' },
      { x: 438, y: 38, w: 64, h: 16, color: 'rgba(220, 198, 152, 0.62)' },
      { x: 120, y: 112, w: 46, h: 16, color: 'rgba(136, 36, 62, 0.42)' },
      { x: 385, y: 118, w: 50, h: 16, color: 'rgba(161, 132, 73, 0.44)' },
    ];
    for (const l of lights) {
      const rg = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.w * 0.72);
      rg.addColorStop(0, l.color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(l.x - l.w, l.y - l.h * 2.5, l.w * 2, l.h * 5);
    }

    const eqTex = new THREE.CanvasTexture(canvas);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    eqTex.colorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    pmrem.dispose();
    return rt;
  }

  /**
   * Updates camera projection matrix and renderer viewport when browser window resizes.
   */
  handleResize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    // Recomputes the 4x4 perspective projection matrix after aspect change
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  /**
   * Renders a single frame from the active camera.
   */
  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    if (this._envRenderTarget) {
      this._envRenderTarget.dispose();
      this._envRenderTarget = null;
    }
    this.renderer.dispose();
  }
}
