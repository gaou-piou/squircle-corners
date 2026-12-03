// Squircle window corners.
//
// Unlike Rounded Window Corners Reborn this does not touch the MetaWindowActor: the shader sits on its
// surface child (the Meta.SurfaceActor container), and the bounds are recomputed on every paint from
// the window's own frame and buffer rects in texture pixels. Effects on the actor (Compiz windows
// effect's Clutter.DeformEffect) then bend the already clipped texture. The shadow is drawn by the same
// shader, in the shape of the window, in the room the client left round its frame (GTK's CSD shadow
// margin), so there is no shadow actor left behind by a wobble.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const EFFECT = 'squircle-corners';
// dialogs have rounded corners too (GTK draws them like the main windows)
const WINDOW_TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
// not settings: the least room round a window worth a shadow; the band of the window swept round the
// corners (deeper than any theme's corner differs from the squircle, a 22px circle: 4px), and how far
// along the edges its profile is read (past any theme's radius)
const MIN_SHADOW_ROOM = 10;
const SWEEP_DEPTH = 8;
const SWEEP = 32;

const DECLARATIONS = `
uniform vec4 bounds;
uniform vec4 innerBounds;
uniform float clipRadius;
uniform float innerRadius;
uniform float exponent;
uniform float borderWidth;
uniform float borderStrength;
uniform vec2 pixelStep;
uniform vec2 bufferSize;
// shadow: x offset-y, y sigma, z spread, w opacity; shadowOn = 0 when the buffer has no room for it
uniform vec4 shadow;
uniform float shadowOn;
uniform float minShadowRoom;
// 1: the client draws its own frame and shadow without saying where its window is (frame rect =
// buffer rect): the window is found from the alpha, the opaque rectangle inside the shadow
uniform float selfFrame;
// the band swept round the corners: its depth, and how far along the straight edges its profile is read
uniform float sweepDepth;
uniform float sweep;

// signed distance (px, negative inside) from p to the rectangle b (x0, y0, x1, y1) whose corners are
// superellipses of radius r and exponent n
float sdf(vec2 p, vec4 b, float r, float n) {
    vec2 c = vec2(clamp(p.x, b.x + r, b.z - r), clamp(p.y, b.y + r, b.w - r));
    vec2 q = abs(p - c);
    float m = max(max(q.x, q.y), 0.001);
    float dist = m * pow(pow(q.x / m, n) + pow(q.y / m, n), 1.0 / n);
    return dist - r;
}
`;
const CODE = `
vec2 p = cogl_tex_coord0_in.xy / pixelStep;
vec4 win = cogl_color_out;
vec4 fb = bounds;
if (selfFrame > 0.5) {
    // the first opaque pixel from each side, across the middle of the buffer (binary search, up to 64px
    // of the client's own shadow)
    vec2 mid = vec2(floor((bounds.x + bounds.z) * 0.5) + 0.5, floor((bounds.y + bounds.w) * 0.5) + 0.5);
    float lo; float hi; float m;
    lo = 0.0; hi = 64.0;
    for (int i = 0; i < 7; i++) { if (lo >= hi) break; m = floor((lo + hi) * 0.5); if (texture2D(cogl_sampler0, vec2(bounds.x + m + 0.5, mid.y) * pixelStep).a >= 0.9) hi = m; else lo = m + 1.0; }
    fb.x = bounds.x + lo;
    lo = 0.0; hi = 64.0;
    for (int i = 0; i < 7; i++) { if (lo >= hi) break; m = floor((lo + hi) * 0.5); if (texture2D(cogl_sampler0, vec2(bounds.z - m - 0.5, mid.y) * pixelStep).a >= 0.9) hi = m; else lo = m + 1.0; }
    fb.z = bounds.z - lo;
    lo = 0.0; hi = 64.0;
    for (int i = 0; i < 7; i++) { if (lo >= hi) break; m = floor((lo + hi) * 0.5); if (texture2D(cogl_sampler0, vec2(mid.x, bounds.y + m + 0.5) * pixelStep).a >= 0.9) hi = m; else lo = m + 1.0; }
    fb.y = bounds.y + lo;
    lo = 0.0; hi = 64.0;
    for (int i = 0; i < 7; i++) { if (lo >= hi) break; m = floor((lo + hi) * 0.5); if (texture2D(cogl_sampler0, vec2(mid.x, bounds.w - m - 0.5) * pixelStep).a >= 0.9) hi = m; else lo = m + 1.0; }
    fb.w = bounds.w - lo;
}
float cr = min(clipRadius, min(fb.z - fb.x, fb.w - fb.y) * 0.5);
vec4 bb = fb;
vec2 c0 = vec2(clamp(p.x, fb.x + cr, fb.z - cr),
               clamp(p.y, fb.y + cr, fb.w - cr));
bool inCorner = c0.x != p.x && c0.y != p.y;
float sx = p.x < (fb.x + fb.z) * 0.5 ? 1.0 : -1.0;
float sy = p.y < (fb.y + fb.w) * 0.5 ? 1.0 : -1.0;
// where the window really starts on the edges: a client may leave the outer rows of its frame
// transparent (GTK: 1px at the top). The squircle and the outline start there, on the straight edges
// as in the corners (probed sweep px along the edges for a corner, at the pixel itself elsewhere)
float ax = (sx > 0.0 ? fb.x + sweep : fb.z - sweep) + 0.5;
float ay = (sy > 0.0 ? fb.y + sweep : fb.w - sweep) + 0.5;
bool nearSide = min(p.x - fb.x, fb.z - p.x) < 8.0;
bool nearEnd = min(p.y - fb.y, fb.w - p.y) < 8.0;
if (inCorner || nearSide) {
    float along = inCorner ? ay : p.y;
    float ix = 0.0;
    for (int i = 0; i < 4; i++) {
        float x = (sx > 0.0 ? fb.x : fb.z) + sx * (ix + 0.5);
        if (texture2D(cogl_sampler0, vec2(x, along) * pixelStep).a >= 0.5)
            break;
        ix += 1.0;
    }
    if (sx > 0.0) bb.x += ix; else bb.z -= ix;
}
if (inCorner || nearEnd) {
    float along = inCorner ? ax : p.x;
    float iy = 0.0;
    for (int i = 0; i < 4; i++) {
        float y = (sy > 0.0 ? fb.y : fb.w) + sy * (iy + 0.5);
        if (texture2D(cogl_sampler0, vec2(along, y) * pixelStep).a >= 0.5)
            break;
        iy += 1.0;
    }
    if (sy > 0.0) bb.y += iy; else bb.w -= iy;
}
float sd = sdf(p, bb, cr, exponent);
float a = clamp(0.5 - sd, 0.0, 1.0);
// The client rounds its window itself (the theme's border-radius, a circle, with the theme's border
// along it): inside the squircle but outside that circle there is only the client's shadow, and the
// theme's border would draw a second, round outline inside ours. In the corner squares the window's
// outer band takes the pixel at the same depth of the straight edges next to the corner, so the
// outline and edge colours follow the squircle:
// - the outer 2px always (where the theme's corner is squarer than the squircle, a 12px circle, the
//   squircle cuts the theme's border off: it is put back here, in its own colour), fading out to 3px;
// - deeper, only as far as there is no window, or the theme's outline (transparent 1-2px further out),
//   so the window's content (a status bar's text in the corner) is left alone.
// Blended by those weights, not switched per pixel (that left steps along the inner side). Each
// pixel reads the edges level with itself, and only near the corner (closer than sweep px, inside any
// theme's own rounding) further along: a fixed point along the edge carried whatever was there (a
// red close button on hover) all round the corner
if (inCorner && a > 0.0 && sd > -sweepDepth) {
    float depth = -sd;
    // the squircle's normal here (the sdf's gradient) and the nearest point of its edge
    vec2 q0 = abs(p - c0);
    float m0 = max(max(q0.x, q0.y), 0.001);
    vec2 nrm = normalize(vec2(-sx * pow(q0.x / m0, exponent - 1.0), -sy * pow(q0.y / m0, exponent - 1.0)) + vec2(0.00001));
    vec2 e = p - nrm * sd;
    vec2 tng = vec2(-nrm.y, nrm.x);
    // how deep inside the squircle the client's own corner starts (its first opaque pixel along the
    // normal), averaged over three points 1px apart along the edge: a client's aliased corner (Firefox's
    // rounded bottom corners) is not copied step by step
    float tc = 0.0;
    for (int k = -1; k <= 1; k++) {
        vec2 start = e + tng * float(k);
        float t = sweepDepth;
        for (int j = 0; j < 8; j++) {
            if (texture2D(cogl_sampler0, (start - nrm * (float(j) + 0.5)) * pixelStep).a >= 0.5) {
                t = float(j);
                break;
            }
        }
        tc += t / 3.0;
    }
    // the band: from the edge through where the client's corner starts and its outline (1.5px more),
    // then fading out over 1.5px, never past sweepDepth
    float w = (1.0 - smoothstep(tc + 1.5, tc + 3.0, depth)) * (1.0 - smoothstep(sweepDepth - 2.0, sweepDepth, depth));
    if (w > 0.0) {
        float edgeX = sx > 0.0 ? bb.x : bb.z;
        float edgeY = sy > 0.0 ? bb.y : bb.w;
        // level with the pixel, at least sweep px from the corner along that edge
        float alongY = edgeY + sy * max(abs(p.y - edgeY), sweep);
        float alongX = edgeX + sx * max(abs(p.x - edgeX), sweep);
        // the edge's profile averaged over the pixel's own width across the curve (4 taps): one sample
        // at the pixel's depth turned a thin edge line (Firefox's, GTK's outer row) into dashes, the
        // depth changing by less than a pixel from one pixel of the curve to the next
        vec4 fromSide = vec4(0.0);
        vec4 fromTop = vec4(0.0);
        for (int i = 0; i < 4; i++) {
            float di = clamp(depth + (float(i) - 1.5) * 0.25, 0.5, sweepDepth);
            fromSide += 0.25 * texture2D(cogl_sampler0, vec2(edgeX + sx * di, alongY) * pixelStep);
            fromTop += 0.25 * texture2D(cogl_sampler0, vec2(alongX, edgeY + sy * di) * pixelStep);
        }
        vec2 q = abs(p - c0);
        float qy = pow(q.y / max(q.x, q.y), exponent);
        float qx = pow(q.x / max(q.x, q.y), exponent);
        // nearer the top/bottom edge: that edge's profile, nearer the side: the side's
        win = mix(win, mix(fromSide, fromTop, qy / (qy + qx)), w);
    }
}
float srcA = win.a;
vec3 base = win.rgb / max(srcA, 0.001);
float own = smoothstep(0.6, 0.95, srcA);
float room = min(min(fb.x, fb.y), min(bufferSize.x - fb.z, bufferSize.y - fb.w));
float sigma = max(min(shadow.y, room / 2.5), 1.0);
if (shadowOn > 0.5 && room >= minShadowRoom) {
    // the shadow is ours, in the shape of the window: the client's own (a rounded rectangle of its
    // theme's radius) goes. Window pixels inside the squircle stay, everything else is shadow
    float s = sdf(p - vec2(0.0, shadow.x), bb, cr, exponent) - shadow.z;
    float sh = shadow.w / (1.0 + exp(1.702 * s / sigma));
    float edge = min(min(p.x, p.y), min(bufferSize.x - p.x, bufferSize.y - p.y));
    sh *= smoothstep(0.0, 6.0, edge);
    // the window over the shadow (premultiplied "over"): a translucent edge pixel the client draws
    // over its own shadow on the straight edges (GTK's outer row) has ours under it in the corners
    cogl_color_out = win * a + vec4(0.0, 0.0, 0.0, sh) * (1.0 - win.a * a);
} else {
    // no room for a shadow: cut the window's own pixels only, leave the client's shadow
    a = mix(1.0, a, own);
    cogl_color_out = win * a;
}
if (borderWidth > 0.0) {
    vec4 ib = bb + vec4(borderWidth, borderWidth, -borderWidth, -borderWidth);
    float ia = clamp(0.5 - sdf(p, ib, innerRadius, exponent), 0.0, 1.0);
    // only where the window itself is
    float ba = clamp(a - ia, 0.0, 1.0) * own;
    // a native outline: the window's own colour pushed towards white (dark window) or black (light
    // one), as libadwaita's outline is, instead of a fixed colour that suits one theme
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    vec3 edgeColor = mix(base, lum < 0.5 ? vec3(1.0) : vec3(0.0), borderStrength);
    cogl_color_out = mix(cogl_color_out, vec4(edgeColor, 1.0) * a, ba);
}
`;

const SquircleEffect = GObject.registerClass(class SquircleEffect extends Clutter.ShaderEffect {
    // cfg: the extension's settings, kept up to date by it (read on every paint)
    _init(window, selfFrame, cfg) {
        super._init();
        this._window = window;
        this._selfFrame = selfFrame;
        this._cfg = cfg;
    }

    vfunc_get_static_snippet() {
        const snippet = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, '');
        snippet.set_post(CODE);
        return snippet;
    }

    vfunc_paint_target(node, paintContext) {
        this._update();
        super.vfunc_paint_target(node, paintContext);
    }

    // fullscreen, maximized or tiled: square corners, and no offscreen pass at all (it would also keep
    // the compositor from unredirecting a fullscreen window)
    isSquare() {
        const w = this._window;
        return w.is_fullscreen() || w.is_maximized?.() || (w.maximized_horizontally && w.maximized_vertically) ||
            !!w.get_tile_match?.();
    }

    refresh() {
        this.enabled = !this.isSquare();
    }

    _update() {
        const w = this._window;
        const cfg = this._cfg;
        const actor = this.get_actor();
        const square = this.isSquare();
        const buf = w.get_buffer_rect(), frame = w.get_frame_rect();
        const x0 = frame.x - buf.x, y0 = frame.y - buf.y;
        const x1 = x0 + frame.width, y1 = y0 + frame.height;
        // Rounded Window Corners Reborn's corner: exponent smoothing * 10 + 2, the curve radius * exponent / 2
        const exponent = cfg.smoothing * 10 + 2;
        let radius = Math.min(cfg.radius * 0.5 * exponent, frame.width / 2, frame.height / 2);
        if (square || radius < 0.5)
            radius = 0.001;
        const bw = square ? 0 : cfg.borderWidth;
        const inner = Math.max(radius - bw, 0.001);
        this.set_uniform_float('bounds', 4, [x0, y0, x1, y1]);
        this.set_uniform_float('innerBounds', 4, [x0 + bw, y0 + bw, x1 - bw, y1 - bw]);
        this.set_uniform_float('clipRadius', 1, [radius]);
        this.set_uniform_float('innerRadius', 1, [inner]);
        this.set_uniform_float('exponent', 1, [exponent]);
        this.set_uniform_float('borderWidth', 1, [bw]);
        this.set_uniform_float('borderStrength', 1, [cfg.borderStrength]);
        this.set_uniform_float('pixelStep', 2, [1 / actor.get_width(), 1 / actor.get_height()]);
        this.set_uniform_float('bufferSize', 2, [actor.get_width(), actor.get_height()]);
        // the shadow, where the client left room for it round its window (GTK's CSD margin; the room and
        // the blur it allows are measured in the shader, which also finds self-framed windows' edges)
        const sh = w.appears_focused ? cfg.focusedShadow : cfg.unfocusedShadow;
        this.set_uniform_float('shadow', 4, [sh.offset, Math.max(sh.blur / 2, 0.5), sh.spread, sh.opacity / 100]);
        this.set_uniform_float('shadowOn', 1, [cfg.shadow && !square ? 1 : 0]);
        this.set_uniform_float('minShadowRoom', 1, [MIN_SHADOW_ROOM]);
        this.set_uniform_float('selfFrame', 1, [this._selfFrame ? 1 : 0]);
        this.set_uniform_float('sweepDepth', 1, [SWEEP_DEPTH]);
        this.set_uniform_float('sweep', 1, [Math.min(radius, SWEEP)]);
    }
});

export default class SquircleCorners extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._cfg = {};
        this._readSettings();
        this._settings.connectObject('changed', (_s, key) => {
            this._readSettings();
            if (key === 'excluded-apps')
                this._applyAll();
            else
                this._repaintAll();
        }, this);
        global.window_manager.connectObject('map', (_wm, actor) => this._add(actor), this);
        this._applyAll();
    }

    disable() {
        global.window_manager.disconnectObject(this);
        this._settings.disconnectObject(this);
        for (const actor of global.get_window_actors())
            this._remove(actor);
        this._settings = null;
        this._cfg = null;
    }

    _readSettings() {
        const s = this._settings;
        const shadow = prefix => ({
            offset: s.get_double(`${prefix}-shadow-offset`),
            blur: s.get_double(`${prefix}-shadow-blur`),
            spread: s.get_double(`${prefix}-shadow-spread`),
            opacity: s.get_double(`${prefix}-shadow-opacity`),
        });
        // one object shared with every effect: updated in place
        Object.assign(this._cfg, {
            radius: s.get_double('radius'),
            smoothing: s.get_double('smoothing'),
            borderWidth: s.get_double('border-width'),
            borderStrength: s.get_double('border-strength'),
            shadow: s.get_boolean('shadow'),
            focusedShadow: shadow('focused'),
            unfocusedShadow: shadow('unfocused'),
            excluded: s.get_strv('excluded-apps').map(e => e.trim().toLowerCase()).filter(e => e),
        });
    }

    // every window: added, or removed if it is excluded now
    _applyAll() {
        for (const actor of global.get_window_actors()) {
            if (actor.meta_window && this._excluded(actor.meta_window))
                this._remove(actor);
            else
                this._add(actor);
        }
    }

    _repaintAll() {
        for (const actor of global.get_window_actors())
            this._effectOf(actor)?.queue_repaint();
    }

    _excluded(win) {
        const ids = [win.get_wm_class(), win.get_wm_class_instance(), win.get_gtk_application_id(),
            win.get_sandboxed_app_id()].filter(id => id).map(id => id.toLowerCase());
        return this._cfg.excluded.some(e => ids.includes(e) || ids.includes(`${e}.desktop`));
    }

    // the window's surface: a child of the window actor, inside whatever effects the actor has
    _target(actor) {
        for (const child of actor.get_children()) {
            if (/Surface/.test(child.constructor.name))
                return child;
        }
        return null;
    }

    _effectOf(actor) {
        return this._target(actor)?.get_effect(EFFECT);
    }

    _remove(actor) {
        const effect = this._effectOf(actor);
        if (!effect)
            return;
        actor.meta_window?.disconnectObject(effect);
        this._target(actor).remove_effect(effect);
    }

    _add(actor) {
        const win = actor.meta_window;
        if (!win || !WINDOW_TYPES.includes(win.get_window_type()) || this._excluded(win))
            return;
        const target = this._target(actor);
        if (!target || target.get_effect(EFFECT))
            return;
        // an X11 client that draws its own frame and shadow without telling the compositor where its
        // window is (no _GTK_FRAME_EXTENTS: frame rect = buffer rect, e.g. Avalonia's SourceGit): the
        // shader finds the window inside its shadow by the alpha
        const buf = win.get_buffer_rect(), frame = win.get_frame_rect();
        const selfFrame = win.get_client_type() === Meta.WindowClientType.X11 && !win.decorated &&
            buf.width === frame.width && buf.height === frame.height;
        const effect = new SquircleEffect(win, selfFrame, this._cfg);
        target.add_effect_with_name(EFFECT, effect);
        effect.refresh();
        win.connectObject(
            'notify::fullscreen', () => effect.refresh(),
            'notify::maximized-horizontally', () => effect.refresh(),
            'notify::maximized-vertically', () => effect.refresh(),
            'size-changed', () => effect.refresh(),
            effect);
    }
}
