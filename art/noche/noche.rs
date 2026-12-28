// noche.rs · Observatorio O.L.E.A.
// Un viaje de noche por el estrecho de Gerlache.
// Relieve, corriente, viento y faroles son datos.
// La ballena y los pingüinos no son seguimientos:
// se mueven con física de verdad, en un lugar supuesto.

use std::f32::consts::TAU;
use std::io::{self, BufWriter, Write};
use std::thread;

const W: usize = 1080;
const H: usize = 1300;
const FPS: f32 = 30.0;
const LOOP: f32 = 24.0;

const N: usize = 192; // celdas del relieve
const SIDE: f32 = 24.0; // 240 km de lado
const TALL: f32 = 1.0 / 2_300.0;

const LAND: usize = 1_500_000;
const WATER: usize = 620_000;
const AURORA: usize = 130_000;
const SNOW: usize = 30_000;

// Física: metros, segundos y kilos.
const G: f32 = 9.81;
const AIR: f32 = 1.34; // aire a -10 °C
const SLOW: f32 = 0.42; // cámara lenta
const METER: f32 = 0.034; // los animales van ampliados
const DT: f32 = 1.0 / 120.0; // paso fijo
const SHUTTER: f32 = 0.42; // obturador abierto

const ICE: V3 = V3(0.55, 0.66, 1.00);
const PEAK: V3 = V3(0.80, 0.50, 1.00);
const COAST: V3 = V3(1.00, 0.84, 0.58);
const SEA: V3 = V3(0.34, 0.50, 0.66);
const FAST: V3 = V3(0.30, 0.95, 0.85);
const LAMP: V3 = V3(1.00, 0.88, 0.66);
const ORB: V3 = V3(0.40, 0.92, 1.00);
const GREEN: V3 = V3(0.22, 0.95, 0.52);
const WHALE: V3 = V3(0.45, 0.62, 1.00);

#[derive(Clone, Copy)]
struct V3(f32, f32, f32);

impl V3 {
    fn mix(self, o: V3, t: f32) -> V3 {
        V3(
            self.0 + (o.0 - self.0) * t,
            self.1 + (o.1 - self.1) * t,
            self.2 + (o.2 - self.2) * t,
        )
    }
    fn dot(self, o: V3) -> f32 {
        self.0 * o.0 + self.1 * o.1 + self.2 * o.2
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Still,
    Water,
    Orb,
    Aurora,
    Whale,
    Penguin,
    Loose,
}

#[derive(Clone, Copy)]
struct Point {
    at: V3,
    flow: (f32, f32),
    tint: V3,
    light: f32,
    seed: f32,
    kind: Kind,
}

/// Azar repetible: la misma semilla da el mismo viaje.
struct Dice(u64);

impl Dice {
    fn roll(&mut self) -> f32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 40) as f32 / (1u64 << 24) as f32
    }
}

struct Data {
    relief: Vec<f32>,
    east: Vec<f32>,
    south: Vec<f32>,
    lamps: Vec<(f32, f32)>,
    visits: Vec<(f32, f32, f32)>,
    wind: (Vec<f32>, Vec<f32>),
    path: Vec<f32>,
}

fn grid(path: &str) -> Vec<f32> {
    let raw = std::fs::read(path).expect(path);
    raw.chunks_exact(2)
        .map(|b| i16::from_le_bytes([b[0], b[1]]) as f32)
        .collect()
}

fn table(path: &str) -> Vec<Vec<f32>> {
    let text = std::fs::read_to_string(path).expect(path);
    text.lines()
        .map(|l| l.split(' ').filter_map(|v| v.parse().ok()).collect())
        .collect()
}

/// Valor de una rejilla entre cuatro celdas vecinas.
fn sample(g: &[f32], x: f32, z: f32) -> f32 {
    let a = (x / SIDE * N as f32 - 0.5).clamp(0.0, N as f32 - 1.01);
    let b = (z / SIDE * N as f32 - 0.5).clamp(0.0, N as f32 - 1.01);
    let (i, j) = (a as usize, b as usize);
    let (u, v) = (a.fract(), b.fract());
    let top = g[j * N + i] * (1.0 - u) + g[j * N + i + 1] * u;
    let low = g[(j + 1) * N + i] * (1.0 - u) + g[(j + 1) * N + i + 1] * u;
    top * (1.0 - v) + low * v
}

/// La ruta del barco, suavizada con Catmull y Rom.
const ROUTE: [(f32, f32); 14] = [
    (6.24, 5.99), (7.06, 7.10), (7.88, 8.20), (8.90, 9.11),
    (9.86, 10.10), (10.39, 11.36), (10.81, 12.67), (10.94, 14.04),
    (11.00, 15.42), (11.03, 16.79), (11.84, 17.72), (12.81, 18.70),
    (14.02, 19.25), (15.24, 19.81),
];

fn route(u: f32) -> (f32, f32) {
    let s = u.clamp(0.0, 0.9999) * (ROUTE.len() - 3) as f32;
    let (i, t) = (s as usize, s.fract());
    let p = |k: usize| ROUTE[i + k];
    let q = |a: f32, b: f32, c: f32, d: f32| {
        0.5 * (2.0 * b
            + (c - a) * t
            + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t
            + (3.0 * b - a - 3.0 * c + d) * t * t * t)
    };
    (
        q(p(0).0, p(1).0, p(2).0, p(3).0),
        q(p(0).1, p(1).1, p(2).1, p(3).1),
    )
}

/// El barco frena para mirar y luego sigue.
fn voyage() -> Vec<f32> {
    let n = 2_400;
    let mut sum = vec![0.0f32; n + 1];
    for i in 0..n {
        let t = i as f32 / n as f32 * LOOP;
        let slow = 0.91 * (-((t - 10.6) / 3.7).powi(4)).exp();
        sum[i + 1] = sum[i] + 1.0 - slow;
    }
    let all = sum[n];
    sum.iter().map(|v| 0.02 + 0.93 * v / all).collect()
}

fn along(d: &Data, t: f32) -> f32 {
    let s = (t / LOOP).clamp(0.0, 0.9999) * 2_400.0;
    let i = s as usize;
    d.path[i] + (d.path[i + 1] - d.path[i]) * s.fract()
}

fn wind(d: &Data, x: f32, z: f32) -> V3 {
    // De centímetros por segundo a metros por segundo.
    V3(sample(&d.wind.0, x, z) / 100.0, 0.0, sample(&d.wind.1, x, z) / 100.0)
}

/// Remolinos sin fuentes ni sumideros (flujo ABC).
fn eddy(p: V3, t: f32) -> V3 {
    let V3(x, y, z) = p;
    let mut v = V3(0.0, 0.0, 0.0);
    for (k, a) in [(7.0, 0.9), (17.0, 0.45)] {
        let (x, y, z) = (x * k + t * 0.7, y * k, z * k - t * 0.5);
        v.0 += a * (z.sin() + 0.8 * y.cos());
        v.1 += a * (0.6 * x.sin() + z.cos()) * 0.5;
        v.2 += a * (0.8 * y.sin() + 0.6 * x.cos());
    }
    v
}

/// Un salto: impulso, vuelo balístico y hundimiento.
struct Leap {
    at: V3,
    way: (f32, f32),
    start: f32,
    up: f32,
    along: f32,
}

impl Leap {
    /// Altura y avance en metros, y si va por el aire.
    fn body(&self, t: f32) -> (f32, f32, bool) {
        let s = (t - self.start) * SLOW;
        let air = 2.0 * self.up / G;
        if s < 0.0 {
            // Bajo el agua: sube cada vez más rápido.
            return (self.up * s / (1.0 - 0.6 * s), self.along * s, false);
        }
        if s < air {
            return (self.up * s - 0.5 * G * s * s, self.along * s, true);
        }
        // El agua frena con el cuadrado de la rapidez.
        let (q, k) = (s - air, 0.45);
        let deep = (1.0 + k * self.up * q).ln() / k;
        (-deep, self.along * air + (1.0 + k * self.along * q).ln() / k, false)
    }
    fn land(&self) -> f32 {
        self.start + 2.0 * self.up / G / SLOW
    }
}

fn whale(d: &Data) -> Leap {
    let u = along(d, 9.4);
    let (x, z) = route(u + 0.052);
    let (nx, nz) = route(u + 0.09);
    let l = ((nx - x).powi(2) + (nz - z).powi(2)).sqrt();
    let (a, b) = ((nx - x) / l, (nz - z) / l);
    // Cruza por delante, casi de perfil.
    let way = (a * 0.35 + b * 0.94, b * 0.35 - a * 0.94);
    let at = V3(x - way.0 * 0.12, 0.0, z - way.1 * 0.12);
    Leap { at, way, start: 7.6, up: 8.2, along: 3.0 }
}

/// Los pingüinos salen a respirar sin dejar de nadar.
fn penguin(d: &Data, k: usize, t: f32) -> Leap {
    let u = along(d, 7.6);
    let w = whale(d).way;
    let (x, z) = route(u + 0.040);
    let (x, z) = (x + w.0 * 0.16, z + w.1 * 0.16);
    let r = |q: f32| (k as f32 * q).sin() * 0.5 + 0.5;
    let (up, fast) = (2.3 + 0.7 * r(5.1), 2.6 + 0.4 * r(3.3));
    let turn = (2.0 * up / G + 0.55 + 0.25 * r(9.7)) / SLOW;
    let n = ((t + turn * r(7.9)) / turn).floor();
    let start = (n - r(7.9)) * turn;
    let gone = fast * METER * SLOW * (start - 7.6);
    let (px, pz) = (x + 0.26 * r(2.7) - 0.13, z + 0.26 * r(4.3) - 0.13);
    let at = V3(px + w.0 * gone, 0.0, pz + w.1 * gone);
    Leap { at, way: w, start, up, along: fast }
}

/// Gota, copo o vapor: pesa, roza el aire y lo arrastra el viento.
#[derive(Clone, Copy)]
struct Drop {
    at: V3,
    v: V3,
    drag: f32,
    lift: f32,
    age: f32,
    life: f32,
    light: f32,
    snow: bool,
}

/// Constante de arrastre que da esa rapidez límite.
fn terminal(v: f32) -> f32 {
    G / (v * v) * (AIR / 1.34)
}

impl Drop {
    fn step(&mut self, w: V3, t: f32) {
        let e = eddy(self.at, t);
        let c = if self.snow { 1.0 } else { 0.35 };
        let r = V3(self.v.0 - w.0 - e.0 * c, self.v.1 - e.1 * c, self.v.2 - w.2 - e.2 * c);
        let speed = r.dot(r).sqrt();
        // Arrastre cuadrático implícito: no explota nunca.
        let f = 1.0 / (1.0 + self.drag * speed * DT);
        self.v = V3(
            self.v.0 - r.0 * (1.0 - f),
            self.v.1 - r.1 * (1.0 - f) + (self.lift - G) * DT,
            self.v.2 - r.2 * (1.0 - f),
        );
        let k = METER * DT;
        self.at = V3(
            self.at.0 + self.v.0 * k,
            self.at.1 + self.v.1 * k,
            self.at.2 + self.v.2 * k,
        );
        self.age += DT;
    }
}

struct World {
    drops: Vec<Drop>,
    foam: Vec<(V3, f32, f32)>,
    dice: Dice,
    clock: f32,
    hop: Vec<f32>,
}

impl World {
    fn new(d: &Data) -> World {
        let mut dice = Dice(77_010_003);
        let (x, z) = route(along(d, 0.0));
        let drops = (0..SNOW)
            .map(|_| Drop {
                at: V3(
                    x + 1.8 * dice.roll() - 0.9,
                    0.7 * dice.roll(),
                    z + 1.8 * dice.roll() - 0.9,
                ),
                v: V3(0.0, -1.0, 0.0),
                drag: terminal(0.7 + 0.8 * dice.roll()),
                lift: 0.0,
                age: 0.0,
                life: 1e9,
                light: 0.75,
                snow: true,
            })
            .collect();
        World { drops, foam: vec![], dice, clock: 0.0, hop: vec![-1.0; 16] }
    }

    /// Corona de agua: sale en anillo y hacia arriba.
    fn crown(&mut self, at: V3, size: f32, push: f32, n: usize) {
        for _ in 0..n {
            let a = self.dice.roll() * TAU;
            let (q, h) = (self.dice.roll(), self.dice.roll());
            let (out, up) = (push * (0.12 + 0.4 * q), push * (0.35 + 0.75 * h));
            let r = size * (0.4 + 0.6 * self.dice.roll());
            let big = self.dice.roll();
            self.drops.push(Drop {
                at: V3(at.0 + a.cos() * r, 0.001, at.2 + a.sin() * r),
                v: V3(a.cos() * out, up, a.sin() * out),
                drag: terminal(3.0 + 7.0 * big),
                lift: 0.0,
                age: 0.0,
                life: 6.0,
                light: 0.07 + 0.10 * (1.0 - big),
                snow: false,
            });
        }
    }

    /// El soplo: aire tibio y gotas finas que se van con el viento.
    fn blow(&mut self, at: V3, n: usize) {
        for _ in 0..n {
            let a = self.dice.roll() * TAU;
            let q = self.dice.roll();
            let fine = self.dice.roll();
            self.drops.push(Drop {
                at: V3(at.0, 0.02, at.2),
                v: V3(a.cos() * 1.5 * q, 7.0 + 4.0 * (1.0 - q), a.sin() * 1.5 * q),
                drag: terminal(0.25 + 1.4 * fine * fine),
                lift: G * 0.985,
                age: 0.0,
                life: 2.2 + 2.0 * self.dice.roll(),
                light: 0.10,
                snow: false,
            });
        }
    }

    fn step(&mut self, d: &Data) {
        let t = self.clock;
        let next = t + DT / SLOW;
        let w = whale(d);
        let spot = |s: f32, b: &Leap| {
            let (_, a, _) = b.body(s);
            V3(b.at.0 + b.way.0 * a * METER, 0.0, b.at.2 + b.way.1 * a * METER)
        };
        // El agua que arrastra al salir y la que levanta al caer.
        if t >= w.start - 0.5 && t < w.start + 1.6 {
            self.crown(spot(t, &w), 0.05, 3.6, 70);
        }
        if t < w.land() && next >= w.land() {
            self.crown(spot(t, &w), 0.15, 13.5, 60_000);
        }
        if t > w.land() && t < w.land() + 0.9 {
            self.crown(spot(w.land(), &w), 0.09, 11.0, 420);
        }
        if t > w.start - 1.9 && t < w.start - 1.0 {
            self.blow(spot(w.start - 1.0, &w), 130);
        }
        for k in 0..self.hop.len() {
            let p = penguin(d, k, t);
            for edge in [p.start, p.land()] {
                if t < edge && next >= edge && self.hop[k] != edge {
                    self.hop[k] = edge;
                    self.crown(spot(edge, &p), 0.006, 1.7, 260);
                }
            }
        }
        let (cx, cz) = route(along(d, t));
        let air = wind(d, cx, cz);
        for p in &mut self.drops {
            p.step(air, t);
            if p.snow {
                // La nevada acompaña al barco: lo que sale entra enfrente.
                p.at.0 = cx - 0.9 + (p.at.0 - cx + 0.9).rem_euclid(1.8);
                p.at.2 = cz - 0.9 + (p.at.2 - cz + 0.9).rem_euclid(1.8);
                p.at.1 = p.at.1.rem_euclid(0.7);
            } else if p.at.1 < 0.0 && self.foam.len() < 90_000 {
                self.foam.push((V3(p.at.0, 0.0, p.at.2), t, p.light));
            }
        }
        self.drops.retain(|p| p.snow || (p.at.1 >= 0.0 && p.age < p.life));
        self.foam.retain(|f| t - f.1 < 6.0);
        self.clock = next;
    }

    /// Lo que se ve de la simulación en este instante.
    fn points(&self) -> Vec<Point> {
        let loose = self.drops.iter().map(|p| Point {
            at: p.at,
            flow: (p.v.0, p.v.2),
            tint: V3(0.86, 0.94, 1.0),
            light: p.light * (1.0 - p.age / p.life).max(0.0).min(1.0),
            seed: p.v.1,
            kind: Kind::Loose,
        });
        let foam = self.foam.iter().map(|&(at, born, light)| Point {
            at,
            flow: (0.0, 0.0),
            tint: V3(0.70, 0.95, 1.0),
            light: light * 0.8 * (-(self.clock - born) * 0.55).exp(),
            seed: 0.0,
            kind: Kind::Loose,
        });
        loose.chain(foam).collect()
    }
}

fn scene(d: &Data) -> Vec<Point> {
    let mut r = Dice(20_261_228);
    let mut out = Vec::with_capacity(LAND + WATER + AURORA);
    let mut add = |at, tint, light, kind, flow, seed| {
        out.push(Point { at, flow, tint, light, seed, kind })
    };

    // Tierra y mar: se tiran puntos cerca de la ruta.
    let (mut land, mut water) = (0, 0);
    while land < LAND || water < WATER {
        let (cx, cz) = route(r.roll());
        let (a, far) = (r.roll() * TAU, r.roll().powf(0.8) * 6.5);
        let (x, z) = (cx + a.cos() * far, cz + a.sin() * far);
        if x < 0.1 || z < 0.1 || x > SIDE - 0.1 || z > SIDE - 0.1 {
            continue;
        }
        let h = sample(&d.relief, x, z);
        let seed = r.roll();
        if h > 0.0 && land < LAND {
            land += 1;
            let e = 0.06;
            let gx = sample(&d.relief, x + e, z) - sample(&d.relief, x - e, z);
            let gz = sample(&d.relief, x, z + e) - sample(&d.relief, x, z - e);
            let steep = ((gx * gx + gz * gz).sqrt() / 420.0).min(1.0);
            let rough = ((x * 41.0).sin() * (z * 37.0).cos()) * 60.0 * steep;
            let y = (h + rough).max(0.0) * TALL;
            let tone = if h < 40.0 { COAST } else { ICE.mix(PEAK, h / 1_700.0) };
            let light = if h < 40.0 { 0.62 } else { 0.10 + 0.55 * steep };
            add(V3(x, y, z), tone, light * (0.4 + r.roll()), Kind::Still, (0.0, 0.0), seed);
        } else if h <= 0.0 && water < WATER {
            water += 1;
            let (u, v) = (sample(&d.east, x, z), sample(&d.south, x, z));
            let speed = ((u * u + v * v).sqrt() / 210.0).min(1.0);
            let tone = SEA.mix(FAST, speed);
            add(V3(x, 0.0, z), tone, 0.24 + 0.42 * speed, Kind::Water, (u, v), seed);
        }
    }

    // Un farol por cada base real.
    for &(x, z) in &d.lamps {
        let y = sample(&d.relief, x, z).max(0.0) * TALL;
        for _ in 0..500 {
            let s = r.roll();
            add(V3(x, y + 0.11 * s, z), LAMP, 0.5, Kind::Orb, (0.0, 0.0), s);
        }
        for _ in 0..1_500 {
            let (a, f) = (r.roll() * TAU, r.roll().sqrt() * 0.013);
            let at = V3(x + a.cos() * f, y + 0.11 + 0.03 * r.roll(), z + a.sin() * f);
            add(at, LAMP, 1.0, Kind::Orb, (0.0, 0.0), r.roll());
        }
        for _ in 0..1_300 {
            let (a, k) = (r.roll() * TAU, (r.roll() * 4.0).floor());
            let f = 0.03 + 0.022 * k;
            let at = V3(x + a.cos() * f, y + 0.004, z + a.sin() * f);
            add(at, LAMP, 0.5, Kind::Orb, (0.0, 0.0), r.roll());
        }
    }

    // Una esfera por cada sitio que la gente visita.
    for &(x, z, w) in &d.visits {
        let y = sample(&d.relief, x, z).max(0.0) * TALL + 0.09;
        let size = 0.012 + 0.022 * w;
        for _ in 0..(160 + (500.0 * w) as usize) {
            let (a, b) = (r.roll() * TAU, (2.0 * r.roll() - 1.0).acos());
            let at = V3(
                x + size * b.sin() * a.cos(),
                y + size * b.cos(),
                z + size * b.sin() * a.sin(),
            );
            add(at, ORB, 0.55, Kind::Orb, (0.0, 0.0), r.roll());
        }
    }

    for _ in 0..AURORA {
        let k = r.roll();
        let (x, z) = route(k);
        let (nx, nz) = route((k + 0.01).min(1.0));
        let l = ((nx - x).powi(2) + (nz - z).powi(2)).sqrt().max(1e-3);
        let side = if r.roll() < 0.5 { 1.0 } else { -1.0 };
        let off = side * (1.5 + 0.5 * (k * 38.0).sin() + 0.12 * r.roll());
        let u = r.roll().powi(2);
        let at = V3(x - (nz - z) / l * off, 1.25 + 1.3 * u, z + (nx - x) / l * off);
        add(at, GREEN.mix(PEAK, u * 1.3), 0.62 * (1.0 - u), Kind::Aurora, (0.0, 0.0), k);
    }
    // Una jorobada: hocico, garganta con pliegues, joroba,
    // aletas de un tercio del cuerpo y cola horizontal.
    for i in 0..210_000 {
        let (u, a, s) = (r.roll().powf(0.85), r.roll() * TAU, r.roll());
        if i % 4 > 0 {
            let front = (u / 0.32).min(1.0).powf(0.5);
            let rear = ((u - 0.32) / 0.68).max(0.0).powf(1.25);
            let fat = 0.115 * front * (1.0 - rear) + 0.014;
            let hump = 0.03 * (-((u - 0.60) / 0.045).powi(2)).exp();
            let up = a.cos();
            let y = up * fat * (if up > 0.0 { 0.82 } else { 1.08 }) + hump * up.max(0.0);
            let below = (-up).max(0.0);
            let pleat = if u < 0.55 { (0.5 + 0.5 * (a * 34.0).cos()).powi(3) } else { 0.3 };
            let knob = if u < 0.16 && up > 0.2 && (u * 90.0).sin() * (a * 9.0).sin() > 0.72 { 0.3 } else { 0.0 };
            let edge = 1.0 - up.abs();
            let tone = WHALE.mix(V3(0.95, 0.98, 1.0), below.powf(0.7));
            let light = 0.045 + 0.10 * edge.powi(2) + 0.30 * below * pleat + knob;
            add(V3(0.5 - 0.95 * u, y, a.sin() * fat), tone, light, Kind::Whale, (u, 0.0), s);
        } else {
            let side = if i % 8 == 0 { 1.0 } else { -1.0 };
            let c = r.roll() - 0.5;
            let bump = 0.012 * (s * 40.0).sin().max(0.0);
            let (at, k) = if i % 3 == 0 {
                // Cola: dos hojas con muesca, a lo ancho.
                let chord = 0.13 * (1.0 - s).powf(0.7) + 0.012;
                (V3(-0.44 - 0.10 * s * s + chord * c, 0.0, side * 0.17 * s), 0.97)
            } else {
                let chord = 0.075 * (1.0 - s * 0.75) + bump;
                (V3(0.19 - 0.17 * s + chord * c, -0.045 - 0.05 * s, side * (0.09 + 0.29 * s)), 0.3)
            };
            let light = 0.06 + 0.12 * (c.abs() * 2.0).powi(6);
            add(at, V3(0.88, 0.94, 1.0), light, Kind::Whale, (k, s * (1.0 - k)), s);
        }
    }
    // Dieciséis pingüinos de Adelia, de 60 centímetros.
    for i in 0..16 * 900 {
        let (u, a, s) = (r.roll(), r.roll() * TAU, r.roll());
        let fat = 0.17 * (u * 4.0).min(1.0).sqrt() * (1.0 - u).powf(0.6);
        let belly = -a.cos();
        let tone = if belly > 0.1 { V3(1.0, 1.0, 1.0) } else { V3(0.35, 0.5, 0.95) };
        let light = if belly > 0.1 { 0.34 } else { 0.10 };
        let who = (i % 16) as f32;
        let at = if s < 0.16 {
            let side = if s < 0.08 { 1.0 } else { -1.0 };
            V3(0.16 - 0.2 * u, -0.02, side * (0.12 + 0.3 * r.roll()))
        } else {
            V3(0.5 - u, a.cos() * fat, a.sin() * fat)
        };
        add(at, tone, light, Kind::Penguin, (who, u), s);
    }
    out
}

struct Camera {
    at: V3,
    right: V3,
    up: V3,
    ahead: V3,
}

fn camera(d: &Data, t: f32) -> Camera {
    let u = along(d, t);
    let ((x, z), (fx, fz)) = (route(u), route(u + 0.05));
    let land = sample(&d.relief, x, z).max(0.0) * TALL;
    let y = 0.10 + land + 0.008 * (t * 0.8).sin();
    let (dx, dy, dz) = (fx - x, 0.075, fz - z);
    let l = (dx * dx + dy * dy + dz * dz).sqrt();
    let f = V3(dx / l, dy / l, dz / l);
    let m = (f.0 * f.0 + f.2 * f.2).sqrt();
    let roll = 0.03 * (t * 0.45).sin();
    let r = V3(-f.2 / m, 0.0, f.0 / m);
    let v = V3(-f.0 * f.1 / m, m, -f.2 * f.1 / m);
    let (s, c) = roll.sin_cos();
    Camera {
        at: V3(x, y, z),
        right: V3(r.0 * c + v.0 * s, v.1 * s, r.2 * c + v.2 * s),
        up: V3(v.0 * c - r.0 * s, v.1 * c, v.2 * c - r.2 * s),
        ahead: f,
    }
}

/// Coloca un cuerpo que salta: apunta hacia donde se mueve.
fn ride(b: &Leap, p: V3, t: f32, size: f32, tip: f32, roll: f32) -> V3 {
    let (y, a, _) = b.body(t);
    let (c, s) = (roll.cos(), roll.sin());
    let V3(px, py, pz) = V3(p.0, p.1 * c - p.2 * s, p.1 * s + p.2 * c);
    let (x, h) = (px * tip.cos() - py * tip.sin(), px * tip.sin() + py * tip.cos());
    let k = size * METER;
    V3(
        b.at.0 + b.way.0 * (a * METER + x * k) - b.way.1 * pz * k,
        y * METER + h * k,
        b.at.2 + b.way.1 * (a * METER + x * k) + b.way.0 * pz * k,
    )
}

/// Dónde está cada punto en el instante t.
fn place(p: &Point, t: f32, herd: &Herd) -> V3 {
    let V3(x, y, z) = p.at;
    match p.kind {
        Kind::Still | Kind::Orb => p.at,
        Kind::Water => {
            let f = (p.seed + t * 3.0 / LOOP).fract() - 0.5;
            let wave = 0.004 * (t * TAU / 4.0 + x * 9.0 + z * 7.0).sin();
            V3(x + p.flow.0 * f * 0.0011, wave, z + p.flow.1 * f * 0.0011)
        }
        Kind::Aurora => V3(x + 0.11 * (t * TAU / 12.0 + z * 2.4).sin(), y, z),
        Kind::Loose => {
            // Atrás en el tiempo, con la velocidad que lleva.
            let k = (t - herd.now) * SLOW * METER;
            V3(x + p.flow.0 * k, y + p.seed * k, z + p.flow.1 * k)
        }
        Kind::Whale => {
            // La onda baja por el lomo y llega tarde a la cola.
            let b = &herd.whale;
            let s = (t - b.start) * SLOW;
            let beat = if s < 0.2 { 1.0 } else { 0.35 };
            let wag = 0.10 * beat * p.flow.0.powi(2) * (p.flow.0 * 3.4 - s * 7.0).sin();
            let flap = 0.16 * p.flow.1 * (s * 4.0 + 0.6).sin();
            // Sale empinada, gira en el aire y cae de lado.
            let fly = (s / (2.0 * b.up / G)).clamp(0.0, 1.3);
            let tip = 1.05 - 1.25 * fly;
            ride(b, V3(x, y + wag + flap, z), t, 14.0, tip, 1.9 * fly * fly)
        }
        Kind::Penguin => {
            let b = &herd.birds[p.flow.0 as usize];
            let s = (t - b.start) * SLOW;
            let tip = ((b.up - G * s) / b.along).atan().clamp(-0.9, 0.9);
            let lag = if p.seed < 0.16 { 0.25 * z.abs() * (s * 19.0).sin() } else { 0.0 };
            ride(b, V3(x, y + lag, z), t, 0.62, tip, 0.0)
        }
    }
}

struct Herd {
    now: f32,
    whale: Leap,
    birds: Vec<Leap>,
}

/// Parte de la luz que devuelve el agua (Schlick).
fn fresnel(cos: f32) -> f32 {
    0.02 + 0.98 * (1.0 - cos.clamp(0.0, 1.0)).powi(5)
}

/// Cada punto deja la línea que recorrió con el obturador abierto.
fn splat(points: [&[Point]; 2], cams: [&Camera; 2], t: f32, gain: f32, herd: &Herd) -> Vec<f32> {
    let mut film = vec![0.0f32; W * H * 3];
    let (cx, cy) = (W as f32 / 2.0, H as f32 * 0.50);
    let focal = W as f32 * 0.86;
    let [cam, past] = cams;
    let look = |v: V3, c: &Camera| {
        let v = V3(v.0 - c.at.0, v.1 - c.at.1, v.2 - c.at.2);
        let depth = v.dot(c.ahead).max(0.02);
        (cx + v.dot(c.right) * focal / depth, cy - v.dot(c.up) * focal / depth, depth)
    };
    // Enfoca a la ballena mientras está; si no, a lo lejos.
    let w = &herd.whale;
    let near = look(w.at, cam).2;
    let watch = ((t - w.start + 2.6) / 1.2).min((w.land() + 3.0 - t) / 1.6).clamp(0.0, 1.0);
    let focus = 1.7 + (near.clamp(0.3, 3.0) - 1.7) * watch;
    for p in points.iter().flat_map(|q| q.iter()) {
        let head = place(p, t, herd);
        let alive = matches!(p.kind, Kind::Whale | Kind::Penguin | Kind::Loose);
        if alive && head.1 < 0.0 {
            continue; // lo que está bajo el agua no se ve
        }
        let glow = matches!(p.kind, Kind::Orb | Kind::Aurora | Kind::Whale | Kind::Penguin);
        let tail = place(p, t - if alive { SHUTTER * 0.4 } else { SHUTTER }, herd);
        for mirror in 0..if glow { 2 } else { 1 } {
            let up = |v: V3| if mirror == 1 { V3(v.0, -v.1, v.2) } else { v };
            let (mut hx, mut hy, depth) = look(up(head), cam);
            if depth < 0.035 || depth > 9.0 {
                continue;
            }
            if hx < -90.0 || hy < -90.0 || hx > W as f32 + 90.0 || hy > H as f32 + 90.0 {
                continue;
            }
            let (tx, ty, _) = look(up(tail), past);
            let (mut dx, mut dy) = (tx - hx, ty - hy);
            let long = (dx * dx + dy * dy).sqrt();
            let cut = 130.0 / long.max(130.0);
            dx *= cut;
            dy *= cut;
            // Lente delgada: lo que está fuera de foco se abre en un disco.
            let blur = (9.5 * (1.0 / depth - 1.0 / focus).abs()).min(26.0);
            let (a, q) = (p.seed * 9_137.0 + p.at.0 * 7_919.0, (p.at.2 * 5_113.0 + p.seed).fract().abs());
            hx += a.cos() * q.sqrt() * blur;
            hy += a.sin() * q.sqrt() * blur;
            let fog = (-depth * 0.36).exp() * ((depth - 0.03) * 7.0).min(1.0);
            let blink = 0.74 + 0.26 * (t * TAU / 3.0 + p.seed * 90.0).sin();
            let close = (0.5 / depth).clamp(0.5, 2.4);
            let steps = (long.min(130.0) * 0.8).ceil().max(1.0);
            let mut power = p.light * fog * blink * gain * close / steps.powf(0.55);
            if mirror == 1 {
                // El reflejo tiembla con las olas y crece al ras del agua.
                let far = ((head.0 - cam.at.0).powi(2) + (head.2 - cam.at.2).powi(2)).sqrt();
                let cos = (cam.at.1 + head.1) / (far * far + (cam.at.1 + head.1).powi(2)).sqrt();
                power *= fresnel(cos) * 0.8;
                hy += 5.0 * (hy * 0.35 + t * 5.0).sin() * (p.seed - 0.5);
                hx += 9.0 * (hy * 0.22 - t * 4.0).sin() * (p.seed - 0.3);
            }
            for k in 0..steps as usize {
                let s = k as f32 / steps;
                let fade = (1.0 - s).powf(1.7);
                let (px, py) = (hx + dx * s, hy + dy * s);
                if px < 0.0 || py < 0.0 || px >= (W - 1) as f32 || py >= (H - 1) as f32 {
                    continue;
                }
                // Reparte la luz entre los cuatro píxeles vecinos.
                let (i, j, u, w) = (px as usize, py as usize, px.fract(), py.fract());
                for (o, q) in [
                    (0, (1.0 - u) * (1.0 - w)),
                    (1, u * (1.0 - w)),
                    (W, (1.0 - u) * w),
                    (W + 1, u * w),
                ] {
                    let n = (j * W + i + o) * 3;
                    let e = power * fade * q;
                    film[n] += p.tint.0 * e;
                    film[n + 1] += p.tint.1 * e;
                    film[n + 2] += p.tint.2 * e;
                }
            }
        }
    }
    film
}

/// De luz acumulada a color, como en el revelado.
fn develop(film: &[f32]) -> Vec<u8> {
    let tone = |v: f32| (1.0 - (-v * 5.2).exp()).powf(0.86) * 255.0;
    let floor = [3.0, 3.0, 8.0];
    film.iter()
        .enumerate()
        .map(|(i, &v)| (floor[i % 3] + tone(v)).min(255.0) as u8)
        .collect()
}

fn main() {
    let mut d = Data {
        relief: grid("relieve.i16"),
        east: grid("este.i16"),
        south: grid("sur.i16"),
        lamps: table("bases.txt").iter().map(|r| (r[0], r[1])).collect(),
        visits: table("visitas.txt").iter().map(|r| (r[0], r[1], r[2])).collect(),
        wind: (grid("viento_este.i16"), grid("viento_sur.i16")),
        path: vec![],
    };
    d.path = voyage();
    let points = scene(&d);
    eprintln!("{} puntos", points.len());

    // Con un número se dibuja solo ese cuadro, para revisar.
    let only: Option<usize> = std::env::args().nth(1).and_then(|v| v.parse().ok());
    let (cores, total) = (2, (LOOP * FPS) as usize);
    let mut out = BufWriter::new(io::stdout().lock());
    let mut world = World::new(&d);
    for first in (only.unwrap_or(0)..only.map_or(total, |i| i + 1)).step_by(cores) {
        // La simulación avanza en orden; los cuadros se dibujan a la vez.
        let shots: Vec<_> = (first..(first + cores).min(only.map_or(total, |i| i + 1)))
            .map(|i| {
                let t = i as f32 / FPS;
                while world.clock < t {
                    world.step(&d);
                }
                (t, world.clock, world.points())
            })
            .collect();
        let frames: Vec<Vec<u8>> = thread::scope(|s| {
            let jobs: Vec<_> = shots
                .iter()
                .map(|(t, now, loose)| {
                    let (d, points, t, now) = (&d, &points, *t, *now);
                    s.spawn(move || {
                        let birds = (0..16).map(|k| penguin(d, k, t)).collect();
                        let herd = Herd { now, whale: whale(d), birds };
                        let cams = [&camera(d, t), &camera(d, (t - SHUTTER).max(0.0))];
                        // Se apaga al llegar y vuelve a empezar.
                        let gain = (t * 0.9).min(1.0).min((LOOP - t) * 0.9);
                        develop(&splat([points, loose], cams, t, gain, &herd))
                    })
                })
                .collect();
            jobs.into_iter().map(|j| j.join().unwrap()).collect()
        });
        for f in frames {
            out.write_all(&f).expect("sin espacio");
        }
    }
}
