import * as THREE from 'three';

/** Whether this device can compare depths while it reads a shadow picture. Some can't, and answer "in the shade" for everything near the player. */
export function compares(gl: WebGL2RenderingContext) {
  let ok = false;
  const sh = (t: number, s: string) => { const q = gl.createShader(t); gl.shaderSource(q, '#version 300 es\n' + s); gl.compileShader(q); return q; };
  const p = gl.createProgram(), V = sh(gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}'), F = sh(gl.FRAGMENT_SHADER, 'precision highp float;uniform highp sampler2DShadow d;out vec4 o;void main(){o=vec4(texture(d,vec3(.5,.5,.3)),texture(d,vec3(.5,.5,.7)),0.,1.);}');
  gl.attachShader(p, V); gl.attachShader(p, F); gl.linkProgram(p);
  const tex = (i: number, f: number, t: number, k: number) => { const q = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, q); gl.texImage2D(gl.TEXTURE_2D, 0, i, 4, 4, 0, f, t, null); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE); for (const w of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, w, k); return q; };
  gl.activeTexture(gl.TEXTURE0); const c = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST), d = tex(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const a = gl.createFramebuffer(), b = gl.createFramebuffer(), vao = gl.createVertexArray();
  gl.bindFramebuffer(gl.FRAMEBUFFER, a); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); gl.drawBuffers([gl.NONE]); gl.depthMask(true); gl.clearDepth(0.5); gl.clear(gl.DEPTH_BUFFER_BIT); gl.clearDepth(1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.viewport(0, 0, 4, 4); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.useProgram(p); gl.uniform1i(gl.getUniformLocation(p, 'd'), 0); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Uint8Array(4); gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ok = px[0] > 200 && px[1] < 50;
  gl.bindVertexArray(null); gl.useProgram(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(a); gl.deleteFramebuffer(b); gl.deleteTexture(c); gl.deleteTexture(d); gl.deleteVertexArray(vao); gl.deleteShader(V); gl.deleteShader(F); gl.deleteProgram(p);
  return ok;
}

/** Shadows with soft edges that read the depth as an ordinary number and do the comparing themselves. */
export function byHand() {
  const C = THREE.ShaderChunk as Record<string, string>, from = 'float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;', i = C.shadowmap_pars_fragment.indexOf(from), end = '#endif', j = C.shadowmap_pars_fragment.indexOf(end, i) + end.length; if (i < 0) return;
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, i) + `shadow = 0.0; vec2 mx = vec2( textureSize( shadowMap, 0 ) );
  for ( int a = 0; a < 4; a ++ ) { vec2 o = vec2( a < 2 ? - 0.6 : 0.6, ( a & 1 ) == 0 ? - 0.6 : 0.6 ), t = shadowCoord.xy * mx + o - 0.5, f = fract( t ); ivec2 q = ivec2( floor( t ) ), hi = ivec2( mx ) - 1;
    vec4 d = vec4( texelFetch( shadowMap, clamp( q, ivec2( 0 ), hi ), 0 ).r, texelFetch( shadowMap, clamp( q + ivec2( 1, 0 ), ivec2( 0 ), hi ), 0 ).r, texelFetch( shadowMap, clamp( q + ivec2( 0, 1 ), ivec2( 0 ), hi ), 0 ).r, texelFetch( shadowMap, clamp( q + ivec2( 1, 1 ), ivec2( 0 ), hi ), 0 ).r );
    vec4 s = step( vec4( shadowCoord.z ), d ); shadow += mix( mix( s.x, s.y, f.x ), mix( s.z, s.w, f.x ), f.y ) * 0.25; }` + C.shadowmap_pars_fragment.slice(j);
}

/** Shadows with smooth edges: nine soft samples side by side, where three's own scattered ones leave a pattern of dots on the ground. */
export function smoothEdges() {
  const C = THREE.ShaderChunk as Record<string, string>; /* a wall or roof turned from the sun gets none of it, so its shadows needn't be looked up */ C.lights_fragment_begin = C.lights_fragment_begin.replace('directLight.color *= ( directLight.visible && receiveShadow ) ? getSunShadow(', 'directLight.color *= ( receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getSunShadow(');
  const i = C.shadowmap_pars_fragment.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;'), end = ') * 0.2;', j = C.shadowmap_pars_fragment.indexOf(end, i) + end.length; if (i < 0 || j < i) return;
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, i) + `vec2 tx = 1.0 / vec2( textureSize( shadowMap, 0 ) ), uv = shadowCoord.xy / tx, bs = floor( uv + 0.5 ); float s = uv.x + 0.5 - bs.x, t = uv.y + 0.5 - bs.y; bs = ( bs - 0.5 ) * tx;
  vec3 U = vec3( 4.0 - 3.0 * s, 7.0, 1.0 + 3.0 * s ), V = vec3( 4.0 - 3.0 * t, 7.0, 1.0 + 3.0 * t ), a = vec3( ( 3.0 - 2.0 * s ) / U.x - 2.0, ( 3.0 + s ) / U.y, s / U.z + 2.0 ) * tx.x, b = vec3( ( 3.0 - 2.0 * t ) / V.x - 2.0, ( 3.0 + t ) / V.y, t / V.z + 2.0 ) * tx.y; 
  /* most of the picture is well inside the light or the shade: the corners and the middle tell, and only an edge needs all nine */
  #define AT( x, y ) texture( shadowMap, vec3( bs + vec2( a[ x ], b[ y ] ), shadowCoord.z ) )
  vec4 far = vec4( AT( 0, 0 ), AT( 2, 0 ), AT( 0, 2 ), AT( 2, 2 ) ); float mid = AT( 1, 1 ), all = dot( far, vec4( 1.0 ) ) + mid;
  if ( all < 0.001 ) shadow = 0.0; else if ( all > 4.999 ) shadow = 1.0; else shadow = ( far.x * U.x * V.x + far.y * U.z * V.x + far.z * U.x * V.z + far.w * U.z * V.z + mid * 49.0 + 7.0 * ( AT( 1, 0 ) * V.x + AT( 1, 2 ) * V.z + AT( 0, 1 ) * U.x + AT( 2, 1 ) * U.z ) ) / 144.0;` + C.shadowmap_pars_fragment.slice(j);
}
