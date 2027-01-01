//! Relieve sombreado del Ojo Polar de OLEA.
//!
//! Gemelo en Rust de `blood/olea-relieve/relieve.blood` y de `apps/web/src/lib/living/relief-kernel.ts`:
//! la misma cuenta, el mismo orden de parámetros y la misma interfaz de WebAssembly (cada arreglo entra como
//! puntero y largo). La página usa el módulo de Blood y cae a este si Blood no carga; `scripts/test-relieve.mjs`
//! compara los tres píxel a píxel.

/// Posiciones dentro del arreglo de parámetros.
pub mod p {
    pub const W: usize = 0;
    pub const H: usize = 1;
    pub const X0: usize = 2;
    pub const Y0: usize = 3;
    pub const STEP: usize = 4;
    pub const FRAME: usize = 5;
    pub const IB_LON: usize = 6;
    pub const IB_LAT: usize = 7;
    pub const IB_STEP_LON: usize = 8;
    pub const IB_STEP_LAT: usize = 9;
    pub const IB_ROWS: usize = 10;
    pub const IB_COLS: usize = 11;
    pub const IB_NODATA: usize = 12;
    pub const IB_NORTH: usize = 13;
    pub const IB_SEAM: usize = 14;
    pub const ET_W: usize = 15;
    pub const ET_H: usize = 16;
    pub const POLAR_EDGE: usize = 17;
    pub const POLAR_SCALE: usize = 18;
    pub const C2: usize = 19;
    pub const C4: usize = 20;
    pub const C6: usize = 21;
    pub const C8: usize = 22;
    pub const HALF: usize = 23;
    pub const NODES: usize = 24;
    pub const RAMPS: usize = 25;
    pub const LEN: usize = 25 + 13 * 4;
}

const RAD: f64 = std::f64::consts::PI / 180.0;

fn clamp01(v: f64) -> f64 {
    v.clamp(0.0, 1.0)
}

/// Resto siempre positivo, como `((c % n) + n) % n` en JavaScript.
fn wrap(c: i64, n: i64) -> usize {
    (((c % n) + n) % n) as usize
}

fn ramp(q: &[f64], first: usize, count: usize, z: f64) -> [f64; 3] {
    let mut i = 1;
    while i < count - 1 && z > q[first + i * 4] {
        i += 1;
    }
    let (a, b) = (first + (i - 1) * 4, first + i * 4);
    let t = clamp01((z - q[a]) / (q[b] - q[a]));
    [1, 2, 3].map(|k| q[a + k] + (q[b + k] - q[a + k]) * t)
}

fn ibcso(grid: &[i16], q: &[f64], lon: f64, lat: f64) -> f64 {
    if lat > q[p::IB_NORTH] {
        return 0.0;
    }
    let rows = q[p::IB_ROWS];
    let cols = q[p::IB_COLS] as usize;
    let nodata = q[p::IB_NODATA];
    let at = |r: usize, c: usize| {
        let v = grid[r * cols + c] as f64;
        if v == nodata {
            0.0
        } else {
            v
        }
    };
    let fx = (lon - q[p::IB_LON]) / q[p::IB_STEP_LON] - 0.5;
    let fy = ((lat - q[p::IB_LAT]) / q[p::IB_STEP_LAT] - 0.5).clamp(0.0, rows - 1.0);
    let (c0, r0) = (fx.floor(), fy.floor());
    let (tx, ty) = (fx - c0, fy - r0);
    let r0 = r0 as usize;
    let r1 = (r0 + 1).min(rows as usize - 1);
    let (ca, cb) = (
        wrap(c0 as i64, cols as i64),
        wrap(c0 as i64 + 1, cols as i64),
    );
    let top = at(r0, ca) * (1.0 - tx) + at(r0, cb) * tx;
    let bottom = at(r1, ca) * (1.0 - tx) + at(r1, cb) * tx;
    (top * (1.0 - ty) + bottom * ty) * ((q[p::IB_NORTH] - lat) / q[p::IB_SEAM]).min(1.0)
}

fn etopo_at(etopo: &[i16], q: &[f64], lon: f64, lat: f64) -> f64 {
    let (w, h) = (q[p::ET_W], q[p::ET_H]);
    let wi = w as usize;
    let u = (lon + 180.0) * w / 360.0;
    let v = ((90.0 - lat) * h / 180.0 - 1.0).clamp(0.0, h - 1.001);
    let (uf, vf) = (u.floor(), v.floor());
    let (a, b, j) = (u - uf, v - vf, vf as usize);
    let (ia, ib) = (wrap(uf as i64, wi as i64), wrap(uf as i64 + 1, wi as i64));
    let e = |r: usize, c: usize| etopo[r * wi + c] as f64;
    (e(j, ia) * (1.0 - a) + e(j, ib) * a) * (1.0 - b)
        + (e(j + 1, ia) * (1.0 - a) + e(j + 1, ib) * a) * b
}

/// Longitud y latitud del punto del plano; None fuera del mundo.
fn inside(nav: &[i16], q: &[f64], x: f64, y: f64) -> Option<(f64, f64)> {
    if q[p::FRAME] == 0.0 {
        let r = x.hypot(y);
        if r > q[p::POLAR_EDGE] {
            return None;
        }
        let chi = std::f64::consts::FRAC_PI_2 - 2.0 * (r / q[p::POLAR_SCALE]).atan();
        let (s2, c2) = ((2.0 * chi).sin(), (2.0 * chi).cos());
        let (s4, c4) = (2.0 * s2 * c2, 1.0 - 2.0 * s2 * s2);
        let (s6, s8) = (s4 * c2 + c4 * s2, 2.0 * s4 * c4);
        return Some((
            x.atan2(y) / RAD,
            -(chi + q[p::C2] * s2 + q[p::C4] * s4 + q[p::C6] * s6 + q[p::C8] * s8) / RAD,
        ));
    }
    let (half, nodes) = (q[p::HALF], q[p::NODES]);
    let n = nodes as usize;
    let u = (x / half + 1.0) * (nodes - 1.0) / 2.0;
    let v = (y / half + 1.0) * (nodes - 1.0) / 2.0;
    let (uf, vf) = (u.floor(), v.floor());
    if !(uf >= 0.0 && vf >= 0.0 && uf < nodes - 1.0 && vf < nodes - 1.0) {
        return None;
    }
    let (i, j, a, b) = (uf as usize, vf as usize, u - uf, v - vf);
    let k = 3 * (j * n + i);
    let r = k + 3 * n;
    let some = |c: usize| nav[c] != 0 || nav[c + 1] != 0 || nav[c + 2] != 0;
    if !some(k) || !some(k + 3) || !some(r) || !some(r + 3) {
        return None;
    }
    let (a1, b1) = (1.0 - a, 1.0 - b);
    let m = |d: usize| {
        (nav[k + d] as f64 * a1 + nav[k + 3 + d] as f64 * a) * b1
            + (nav[r + d] as f64 * a1 + nav[r + 3 + d] as f64 * a) * b
    };
    let (px, qy, sz) = (m(0), m(1), m(2));
    Some((qy.atan2(px) / RAD, sz.atan2(px.hypot(qy)) / RAD))
}

/// Redondeo al par más cercano y recorte a 0..255, como `Uint8ClampedArray`.
fn byte(v: f64) -> u8 {
    if v.is_nan() || v <= 0.0 {
        0
    } else if v >= 255.0 {
        255
    } else {
        v.round_ties_even() as u8
    }
}

/// Pinta el relieve en `out` (RGBA, w × h). Devuelve false si los tamaños no cuadran.
pub fn relief(
    grid: &[i16],
    etopo: &[i16],
    nav: &[i16],
    q: &[f64],
    out: &mut [u8],
    z: &mut [f32],
    land: &mut [u8],
) -> bool {
    if q.len() < p::LEN {
        return false;
    }
    let (w, h) = (q[p::W] as usize, q[p::H] as usize);
    let spil = q[p::FRAME] != 0.0;
    if out.len() < w * h * 4
        || z.len() < w * h
        || land.len() < w * h
        || grid.len() < q[p::IB_ROWS] as usize * q[p::IB_COLS] as usize
    {
        return false;
    }
    if spil
        && (etopo.len() < q[p::ET_W] as usize * q[p::ET_H] as usize
            || nav.len() < 3 * (q[p::NODES] as usize).pow(2))
    {
        return false;
    }
    let (x0, y0, step) = (q[p::X0], q[p::Y0], q[p::STEP]);
    out[..w * h * 4].fill(0);
    for j in 0..h {
        for i in 0..w {
            let k = j * w + i;
            z[k] = f32::NAN;
            land[k] = 0;
            let Some((lon, lat)) = inside(nav, q, x0 + i as f64 * step, y0 - j as f64 * step)
            else {
                continue;
            };
            let e = if !spil {
                ibcso(grid, q, lon, lat)
            } else {
                let t = clamp01((lat + 52.0) / 2.0);
                if t >= 1.0 {
                    etopo_at(etopo, q, lon, lat)
                } else if t > 0.0 {
                    ibcso(grid, q, lon, lat) * (1.0 - t) + etopo_at(etopo, q, lon, lat) * t
                } else {
                    ibcso(grid, q, lon, lat)
                }
            };
            z[k] = e as f32;
            if lat > -60.0 {
                land[k] = 1;
            }
        }
    }
    // La pendiente se mide a lo largo de una celda de IBCSO (~5 km): más fino solo se ven escalones.
    let reach = ((5000.0 / step).ceil() as usize).max(1);
    let gain = 9.0 * (step / 6000.0).clamp(1.0, 4.0);
    for j in 0..h {
        for i in 0..w {
            let k = j * w + i;
            let here = z[k] as f64;
            if here.is_nan() {
                continue;
            }
            let east = z[j * w + (i + reach).min(w - 1)] as f64;
            let south = z[(j + reach).min(h - 1) * w + i] as f64;
            let slope = ((if east.is_nan() { 0.0 } else { here - east })
                + (if south.is_nan() { 0.0 } else { here - south }))
                / (step * reach as f64);
            let light = (1.0 - slope * gain).clamp(0.6, 1.4);
            let rgb = if here < 0.0 {
                ramp(q, p::RAMPS, 5, here)
            } else if land[k] == 1 {
                ramp(q, p::RAMPS + 20, 4, here)
            } else {
                ramp(q, p::RAMPS + 36, 4, here)
            };
            for c in 0..3 {
                out[k * 4 + c] = byte(rgb[c] * light);
            }
            out[k * 4 + 3] = 255;
        }
    }
    true
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use std::alloc::{alloc, dealloc, Layout};

    /// Memoria para la página: 16 bytes de alineación, como `blood_alloc(len, 16)`. 0 si no hay.
    #[no_mangle]
    pub extern "C" fn olea_alloc(len: usize) -> *mut u8 {
        match Layout::from_size_align(len.max(1), 16) {
            Ok(l) => unsafe { alloc(l) },
            Err(_) => std::ptr::null_mut(),
        }
    }

    /// # Safety
    /// `ptr` y `len` deben venir de una llamada a `olea_alloc`.
    #[no_mangle]
    pub unsafe extern "C" fn olea_free(ptr: *mut u8, len: usize) {
        if let Ok(l) = Layout::from_size_align(len.max(1), 16) {
            dealloc(ptr, l);
        }
    }

    /// Misma firma que `olea_relief` en Blood: cada arreglo como (puntero, largo en elementos).
    /// # Safety
    /// Los punteros deben señalar arreglos válidos de esos largos en la memoria del módulo.
    #[no_mangle]
    #[allow(clippy::too_many_arguments)]
    pub unsafe extern "C" fn olea_relief(
        grid: *const i16,
        grid_len: usize,
        etopo: *const i16,
        etopo_len: usize,
        nav: *const i16,
        nav_len: usize,
        q: *const f64,
        q_len: usize,
        out: *mut u8,
        out_len: usize,
        z: *mut f32,
        z_len: usize,
        land: *mut u8,
        land_len: usize,
    ) -> i32 {
        let s = |ptr: *const i16, len: usize| {
            if len == 0 {
                &[][..]
            } else {
                std::slice::from_raw_parts(ptr, len)
            }
        };
        let ok = super::relief(
            s(grid, grid_len),
            s(etopo, etopo_len),
            s(nav, nav_len),
            std::slice::from_raw_parts(q, q_len),
            std::slice::from_raw_parts_mut(out, out_len),
            std::slice::from_raw_parts_mut(z, z_len),
            std::slice::from_raw_parts_mut(land, land_len),
        );
        if ok {
            0
        } else {
            1
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn params(frame: f64, w: f64, h: f64) -> Vec<f64> {
        let mut q = vec![0.0; p::LEN];
        q[p::W] = w;
        q[p::H] = h;
        q[p::X0] = -2.0e6;
        q[p::Y0] = 2.0e6;
        q[p::STEP] = 4.0e6 / w;
        q[p::FRAME] = frame;
        q[p::IB_LON] = -180.0;
        q[p::IB_LAT] = -50.0;
        q[p::IB_STEP_LON] = 90.0;
        q[p::IB_STEP_LAT] = -10.0;
        q[p::IB_ROWS] = 4.0;
        q[p::IB_COLS] = 4.0;
        q[p::IB_NODATA] = -32768.0;
        q[p::IB_NORTH] = -50.0;
        q[p::IB_SEAM] = 1.0;
        q[p::POLAR_EDGE] = 2.5e6;
        q[p::POLAR_SCALE] = 1.27e7;
        let ramps = [
            [-7000.0, 3.0, 14.0, 34.0],
            [-4000.0, 7.0, 34.0, 66.0],
            [-1500.0, 14.0, 58.0, 96.0],
            [-300.0, 30.0, 92.0, 126.0],
            [0.0, 44.0, 112.0, 142.0],
            [0.0, 30.0, 36.0, 40.0],
            [600.0, 40.0, 45.0, 46.0],
            [2000.0, 58.0, 60.0, 58.0],
            [5000.0, 92.0, 92.0, 90.0],
            [0.0, 158.0, 184.0, 202.0],
            [800.0, 186.0, 206.0, 220.0],
            [2500.0, 214.0, 228.0, 238.0],
            [4200.0, 236.0, 244.0, 250.0],
        ];
        for (n, r) in ramps.iter().enumerate() {
            q[p::RAMPS + 4 * n..p::RAMPS + 4 * n + 4].copy_from_slice(r);
        }
        q
    }

    #[test]
    fn polar_paints_inside_and_leaves_corners_clear() {
        let grid = [
            -3000i16, 1000, 2000, -500, -4000, 1500, 2500, -200, 100, 200, 300, 400, 50, 60, 70, 80,
        ];
        let q = params(0.0, 16.0, 16.0);
        let (mut out, mut z, mut land) = (vec![9u8; 16 * 16 * 4], vec![0f32; 256], vec![0u8; 256]);
        assert!(relief(&grid, &[], &[], &q, &mut out, &mut z, &mut land));
        assert_eq!(out[(8 * 16 + 8) * 4 + 3], 255, "el centro (polo) se pinta");
        assert_eq!(
            &out[0..4],
            &[0, 0, 0, 0],
            "la esquina (a 2 830 km) cae fuera del disco de 2 500 km y queda vacía"
        );
    }

    #[test]
    fn rejects_short_buffers() {
        let q = params(0.0, 8.0, 8.0);
        assert!(!relief(
            &[0; 16],
            &[],
            &[],
            &q,
            &mut [0; 8],
            &mut [0.0; 64],
            &mut [0; 64]
        ));
    }

    #[test]
    fn byte_rounds_like_uint8_clamped() {
        assert_eq!(
            (
                byte(-1.0),
                byte(0.5),
                byte(1.5),
                byte(2.5),
                byte(254.6),
                byte(300.0),
                byte(f64::NAN)
            ),
            (0, 0, 2, 2, 255, 255, 0)
        );
    }
}
