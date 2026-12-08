import { getPixelPanelGrid, getPixelPanelOutputSize } from './pixelPanelGrid';

/** A single WebGL surface renders the border slices into each panel's display canvas. */
let renderer: ReturnType<typeof createRenderer> | undefined;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Cannot allocate border shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function createRenderer() {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl2', { alpha: true, antialias: false });
  const sliceCanvas = document.createElement('canvas');
  const slices = sliceCanvas.getContext('2d');
  if (!gl || !slices) return null;

  const program = gl.createProgram();
  const texture = gl.createTexture();
  if (!program || !texture) return null;
  const vertex = compile(gl, gl.VERTEX_SHADER, `#version 300 es
    uniform vec4 rect;
    uniform vec4 uvRect;
    out vec2 uv;
    void main() {
      vec2 corner = vec2(float(gl_VertexID % 2), float(gl_VertexID / 2));
      uv = mix(uvRect.xy, uvRect.zw, corner);
      vec2 point = mix(rect.xy, rect.zw, corner);
      gl_Position = vec4(point * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
    }`);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform sampler2D borderTexture;
    uniform bool sharpBilinear;
    in vec2 uv;
    out vec4 color;
    void main() {
      if (!sharpBilinear) {
        color = texture(borderTexture, uv);
        return;
      }

      vec2 size = vec2(textureSize(borderTexture, 0));
      vec2 dx = dFdx(uv);
      vec2 dy = dFdy(uv);
      vec2 footprint = (abs(dx) + abs(dy)) * size;
      if (any(greaterThan(footprint, vec2(1.0)))) {
        color = textureGrad(borderTexture, uv, dx, dy);
        return;
      }

      // Blend over one output pixel at texel boundaries. The remaining
      // area samples texel centers, preserving solid strokes when enlarged.
      vec2 texel = uv * size;
      vec2 boundary = floor(texel + 0.5);
      vec2 blend = clamp((texel - boundary) / max(footprint, vec2(0.0001)), -0.5, 0.5);
      color = textureLod(borderTexture, (boundary + blend) / size, 0.0);
    }`);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const rect = gl.getUniformLocation(program, 'rect');
  const uvRect = gl.getUniformLocation(program, 'uvRect');
  const sharpBilinear = gl.getUniformLocation(program, 'sharpBilinear');
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const limit = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  surface.addEventListener('webglcontextlost', event => event.preventDefault());
  surface.addEventListener('webglcontextrestored', () => { renderer = undefined; });

  return (output: HTMLCanvasElement, image: HTMLImageElement, slice: number, scale: number, factor: number, sharpen: boolean) => {
    const drawing = output.getContext('2d');
    const size = getPixelPanelOutputSize(output, limit);
    if (!drawing || gl.isContextLost() || !size) return false;
    const { logicalWidth, logicalHeight, width, height } = size;
    if (surface.width !== width) surface.width = width;
    if (surface.height !== height) surface.height = height;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1i(sharpBilinear, sharpen ? 1 : 0);

    const { x, y } = getPixelPanelGrid(image, slice, scale, logicalWidth, logicalHeight, width, height);
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 3; column++) {
        const left = x.output[column], right = x.output[column + 1];
        const top = y.output[row], bottom = y.output[row + 1];
        if ((row === 1 && column === 1) || left === right || top === bottom) continue;
        const sourceWidth = x.source[column + 1] - x.source[column];
        const sourceHeight = y.source[row + 1] - y.source[row];
        sliceCanvas.width = sourceWidth * factor;
        sliceCanvas.height = sourceHeight * factor;
        slices.imageSmoothingEnabled = false;
        slices.drawImage(image, x.source[column], y.source[row], sourceWidth, sourceHeight, 0, 0, sliceCanvas.width, sliceCanvas.height);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sliceCanvas);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, column === 1 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, row === 1 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        const originX = x.tileOrigin[column], originY = y.tileOrigin[row];
        const tileWidth = x.tileSize[column], tileHeight = y.tileSize[row];
        gl.uniform4f(uvRect, (left - originX) / tileWidth, (top - originY) / tileHeight,
          (right - originX) / tileWidth, (bottom - originY) / tileHeight);
        gl.uniform4f(rect, left / width, top / height, right / width, bottom / height);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }
    if (output.width !== width) output.width = width;
    if (output.height !== height) output.height = height;
    drawing.clearRect(0, 0, width, height);
    drawing.drawImage(surface, 0, 0);
    return true;
  };
}

export function drawFilteredPixelFrame(
  output: HTMLCanvasElement, image: HTMLImageElement, slice: number, scale: number, factor: number, sharpen: boolean,
) {
  try {
    if (renderer === undefined) renderer = createRenderer();
    return renderer?.(output, image, slice, scale, factor, sharpen) ?? false;
  } catch {
    return false;
  }
}
