import * as THREE from 'three';

// A ribbon of oscilloscope traces behind the product, periodic over the full loop.
export function backdrop() {
  return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = uv;
        gl_Position = vec4(position.xy, .99, 1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec2 p;
      float glow(vec2 d) { return exp(-dot(d,d)); }
      void main() {
        float x = p.x, y = p.y;
        float t = time * .62831853;
        vec3 light = vec3(.10,.40,.27);
        vec3 color = vec3(.027,.039,.050);
        color += vec3(.019,.045,.048)*glow((p-vec2(.29,.85))*vec2(2.,1.7));
        color += light*.56*glow((p-vec2(.78,.51))*vec2(3.25,2.4));
        color += vec3(.15,.17,.13)*glow((p-vec2(.88,.84+.07*sin(t)))*vec2(5.5,3.2));

        float peak = .72 + .08*sin(t);
        float a = .128+.047*sin(10.*x+t)+.48*exp(-19.*pow(abs(peak-x),2.))+.11*sin(5.*x-t)*x;
        float b = .076+.032*cos(15.*x-t)+.10*sin(6.*x+t)+.53*pow(x,3.);
        float q = (y-min(a,b))/(abs(a-b)+.006);
        float spread = smoothstep(.01,.22,abs(a-b));
        float line = q*47. + .16*sin(t+x*8.);
        float width = max(.06,fwidth(line));
        float delta = abs(fract(line+.5)-.5);
        float lines = exp(-pow(delta/width,2.))*.06/width;
        float band = smoothstep(-.025,.01,q) * (1.-smoothstep(.96,1.02,q));
        float sweep = .5+.5*cos(10.*x-2.*t-2.*q);
        vec3 wire = mix(vec3(.20,.85,.80),vec3(.69,1.,.37),clamp(q,0.,1.));
        color += wire * (lines*.56+.018)*band*spread*(.43+.57*sweep);
        color += vec3(.25,.8,.60)*(.065+.08*spread)*exp(-abs(y-a)*34.);
        color += vec3(.46,1.,.65)*.25*exp(-abs(y-a)*475.);
        color *= 1.-.60*dot(p-.5,p-.5);
        float dither = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        gl_FragColor=vec4(color+(dither-.5)*.005,1.);
      }`,
  }));
}
