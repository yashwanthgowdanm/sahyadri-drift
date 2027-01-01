// SOFT SHADOWS: crisp where a thing touches the ground, wide and pale far from it, as under a real sun.
// The shadow map is asked three times whether something blocks the light: anywhere, at least half a metre up, at least four metres up.
// Each answer gets its own blur. Switched on by a negative shadow radius, so ordinary shadows are untouched.
import * as THREE from 'three';
const C = THREE.ShaderChunk, mark = '\t\t\tif ( frustumTest ) {\n\n\t\t\t\t// Hardware PCF';
const plain = C.shadowmap_pars_fragment, soft = plain.replace(mark, `
			if ( frustumTest && shadowRadius < 0.0 ) {
				vec2 tx = vec2( 1.0 ) / shadowMapSize; float ph = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, R = - shadowRadius * tx.x, a = 0.0, b = 0.0, c = 0.0, b0 = 0.0, c0 = 0.0;
				for ( int i = 0; i < 9; i ++ ) { vec2 k = vogelDiskSample( i, 9, ph ); vec2 n = shadowCoord.xy + k * R * 0.9, m = shadowCoord.xy + k * R * 3.2, f = shadowCoord.xy + k * R * 11.0;
					a += texture( shadowMap, vec3( n, shadowCoord.z ) ); b0 += texture( shadowMap, vec3( n, shadowCoord.z - 0.0010 ) ); b += texture( shadowMap, vec3( m, shadowCoord.z - 0.0010 ) ); c0 += texture( shadowMap, vec3( m, shadowCoord.z - 0.0080 ) ); c += texture( shadowMap, vec3( f, shadowCoord.z - 0.0080 ) ); }
				a /= 9.0; b /= 9.0; c /= 9.0; b0 /= 9.0; c0 /= 9.0;
				shadow = clamp( 1.0 - ( b0 - a ), 0.0, 1.0 ) * clamp( 1.0 - ( c0 - b ), 0.0, 1.0 ) * c;
			} else ${mark.trim().slice(0)}`);
/** Chips without soft shadows never even see the extra code. Call before the materials are made. */
export const useSoft = (on: boolean) => { C.shadowmap_pars_fragment = on ? soft : plain; };
export const softRadius = (r: number) => -r;
