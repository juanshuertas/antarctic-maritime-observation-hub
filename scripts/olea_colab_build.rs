//! OLEA Colab → globo autocontenido. Núcleo compilable sin Cargo ni red.
//!
//! `rustc --edition=2021 -O scripts/olea_colab_build.rs -o olea-colab`
//! `./olea-colab build TEMPLATE ASSETS_JSON DESTINO_HTML`
//! `./olea-colab verify ARCHIVO_HTML`
//! `./olea-colab verify-noaa ARCHIVO_GFS [LONGITUD LATITUD]`
//! `./olea-colab currents SMOC_BIN SEMILLAS_TSV DESTINO_TSV`
//! `./olea-colab orbits ARCHIVO_SGP4 DESTINO_GEOJSON`
//! `rustc --edition=2021 --test scripts/olea_colab_build.rs -o olea-colab-test`
//!
//! TEMPLATE y ASSETS_JSON se preparan en Colab a partir de dos celdas de
//! OLEA V8: plantilla 0.5 en UTF-8 y datos 0.4 serializados con
//! ensure_ascii=True, allow_nan=False, separators=(",", ":") y "<"
//! sustituido por "\\u003c". No se descargan datos ni se incluye HTML,
//! JavaScript, notebook o credenciales en este cambio del repositorio.
//! Las huellas son las de esa entrega, no una certificación del origen.
//! El HTML conserva la atribución y los periodos de cada fuente; el
//! compilador no infiere observaciones ni distribuye archivos a Pages.
use std::{
    env,
    ffi::OsStr,
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::Path,
    process::ExitCode,
};

const TEMPLATE_SHA: &str = "68a409a40d9a5161f47e44bf67d601a27cb5cea317c3a30c1acd3a8b1d9392f4";
const DATA_SHA: &str = "b83cced4dfbaf283b5d6e91006b09cfff79aecc9c35b4d77a482bc56f973e9e6";
const MAP_SHA: &str = "27b9c356899122d070ab721acb55ba650ceca69efc20c4cd17d4fbdf9ddac53d";
const SLOT: &[u8] = b"__OLEA_V8_ASSETS__";
const TEMPLATE_BYTES: usize = 47_434;
const DATA_BYTES: usize = 3_667_836;
const MAP_BYTES: usize = 3_715_252;

fn invalid(message: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message.into())
}

fn read_exact_size(path: &Path, size: usize) -> io::Result<Vec<u8>> {
    let file = File::open(path)?;
    if !file.metadata()?.is_file() {
        return Err(invalid("la entrada no es un archivo regular"));
    }
    let mut data = Vec::with_capacity(size);
    file.take(size as u64 + 1).read_to_end(&mut data)?;
    if data.len() != size {
        return Err(invalid(format!("tamaño esperado: {size} bytes; entrada no válida")));
    }
    Ok(data)
}

fn verify_bytes(label: &str, data: &[u8], expected: &str) -> io::Result<()> {
    if sha256(data) != expected {
        return Err(invalid(format!("la huella SHA-256 de {label} no coincide con OLEA V8")));
    }
    Ok(())
}

fn assemble(template: &[u8], payload: &[u8]) -> io::Result<Vec<u8>> {
    let mut matches = template.windows(SLOT.len()).enumerate().filter(|(_, s)| *s == SLOT);
    let (index, _) = matches.next().ok_or_else(|| invalid("marcador de datos ausente"))?;
    if matches.next().is_some() {
        return Err(invalid("marcador de datos repetido"));
    }
    let mut output = Vec::with_capacity(template.len() - SLOT.len() + payload.len());
    output.extend_from_slice(&template[..index]);
    output.extend_from_slice(payload);
    output.extend_from_slice(&template[index + SLOT.len()..]);
    Ok(output)
}

fn pinned_map(template: &[u8], payload: &[u8]) -> io::Result<Vec<u8>> {
    verify_bytes("la plantilla", template, TEMPLATE_SHA)?;
    verify_bytes("los datos", payload, DATA_SHA)?;
    let output = assemble(template, payload)?;
    verify_bytes("el globo generado", &output, MAP_SHA)?;
    Ok(output)
}

fn write_new(path: &Path, output: &[u8]) -> io::Result<()> {
    let mut f = OpenOptions::new().create_new(true).write(true).open(path)?;
    let result = f.write_all(output).and_then(|()| f.sync_all());
    if result.is_err() {
        drop(f);
        let _ = fs::remove_file(path);
    }
    result
}

fn run() -> io::Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    match args.as_slice() {
        [mode, template_path, data_path, output_path] if mode == OsStr::new("build") => {
            let template = read_exact_size(Path::new(template_path), TEMPLATE_BYTES)?;
            let payload = read_exact_size(Path::new(data_path), DATA_BYTES)?;
            let output = pinned_map(&template, &payload)?;
            write_new(Path::new(output_path), &output)?;
            println!("Globo generado y verificado: {MAP_SHA}");
        }
        [mode, path] if mode == OsStr::new("verify") => {
            let output = read_exact_size(Path::new(path), MAP_BYTES)?;
            verify_bytes("el globo", &output, MAP_SHA)?;
            println!("Globo verificado: {MAP_SHA}");
        }
        [mode, grid_path, seeds_path, output_path] if mode == OsStr::new("currents") => {
            currents::run(Path::new(grid_path), Path::new(seeds_path), Path::new(output_path))?;
        }
        [mode, archive, output] if mode == OsStr::new("orbits") => {
            orbit_archive::run(Path::new(archive), Path::new(output))?;
        }
        [mode, path] if mode == OsStr::new("verify-noaa") => {
            noaa_audit::run(Path::new(path), None)?;
        }
        [mode, path, lon, lat] if mode == OsStr::new("verify-noaa") => {
            noaa_audit::run(Path::new(path), Some(noaa_audit::parse_point(lon, lat)?))?;
        }
        _ => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "uso: olea-colab build TEMPLATE ASSETS_JSON DESTINO_HTML | olea-colab verify ARCHIVO_HTML | olea-colab verify-noaa ARCHIVO_GFS [LONGITUD LATITUD] | olea-colab currents SMOC_BIN SEMILLAS_TSV DESTINO_TSV | olea-colab orbits ARCHIVO_SGP4 DESTINO_GEOJSON",
            ));
        }
    }
    Ok(())
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("OLEA: {err}");
            ExitCode::FAILURE
        }
    }
}

// SHA-256 SHA2/FIPS 180-4: bytes → palabras big-endian, bloques de 512 bits.
// Implementación std-only para originales públicos de tamaño acotado.
// No destinada a manejar claves ni a reemplazar un servicio criptográfico.
fn sha256(input: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4,
        0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe,
        0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f,
        0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
        0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc,
        0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
        0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116,
        0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
        0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];
    let mut bytes = input.to_vec();
    let bit_len = input.len() as u64 * 8;
    bytes.push(0x80);
    bytes.resize((bytes.len() + 8).div_ceil(64) * 64 - 8, 0);
    bytes.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in bytes.chunks_exact(64) {
        let mut w = [0u32; 64];
        for (i, s) in chunk.chunks_exact(4).enumerate() {
            w[i] = u32::from_be_bytes([s[0], s[1], s[2], s[3]]);
        }
        for i in 16..64 {
            let x = w[i - 15];
            let y = w[i - 2];
            let s0 = x.rotate_right(7) ^ x.rotate_right(18) ^ (x >> 3);
            let s1 = y.rotate_right(17) ^ y.rotate_right(19) ^ (y >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut p] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = p.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            p = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        for (old, new) in h.iter_mut().zip([a, b, c, d, e, f, g, p]) {
            *old = old.wrapping_add(new);
        }
    }
    h.iter().fold(String::with_capacity(64), |mut result, value| {
        use std::fmt::Write;
        write!(result, "{value:08x}").expect("String acepta escritura");
        result
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_standard_vectors() {
        assert_eq!(
            sha256(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            sha256(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            sha256(&vec![b'a'; 1_000_000]),
            "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"
        );
    }

    #[test]
    fn inserts_exact_payload_at_single_slot() {
        assert_eq!(
            assemble(b"prefix__OLEA_V8_ASSETS__suffix", br#"{"key":"value"}"#).unwrap(),
            br#"prefix{"key":"value"}suffix"#
        );
    }

    #[test]
    fn rejects_missing_or_duplicate_slot() {
        for bad in [b"missing".as_slice(), b"__OLEA_V8_ASSETS____OLEA_V8_ASSETS__"] {
            assert!(assemble(bad, b"{}").is_err());
        }
    }

    #[test]
    fn rejects_modified_input_before_building() {
        assert!(pinned_map(b"modified", b"{}").unwrap_err().to_string().contains("plantilla"));
        assert!(verify_bytes("los datos", b"{}", DATA_SHA).is_err());
    }

    #[test]
    fn rejects_output_overwrite_and_incorrect_size() {
        let path = env::temp_dir().join(format!("olea-colab-rust-test-{}", std::process::id()));
        assert!(!path.exists());
        write_new(&path, b"original").unwrap();
        assert_eq!(write_new(&path, b"alterno").unwrap_err().kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(read_exact_size(&path, 8).unwrap(), b"original");
        assert!(read_exact_size(&path, 7).is_err());
        assert!(read_exact_size(&path, 9).is_err());
        fs::remove_file(&path).unwrap();
    }
}

// Campo congelado del producto público OLEA: ESRI:54099, metros proyectados.
mod currents {
    use super::{invalid, read_exact_size, sha256, write_new};
    use std::{fmt::Write as _, fs::File, io::{self, Read}, path::Path};

    const N: usize = 181;
    const HALF: f64 = 15_000_000.0;
    const DELTA: f64 = 2.0 * HALF / (N - 1) as f64;
    const NO_DATA: i16 = -32_768;
    const BYTES: usize = 4 * N * N * 2;
    const GRID_SHA: &str = "005d03ef0a077a02eeb1eabced5cd7fcb2318af6a8478eb861a441d42179eaa2";
    const VALID_UTC: &str = "2026-12-09T15:00:00Z";
    const STEP_M: f64 = 20_000.0; // Parámetro de longitud geométrica, no tiempo.
    const MAX_STEPS_PER_DIRECTION: usize = 50;
    const MAX_SEEDS: usize = 512;
    const MAX_SEED_BYTES: u64 = 64 * 1024;
    const MIN_SPEED: f64 = 0.001;
    type Point = [f64; 2];

    struct Grid<'a> {
        n: usize,
        min: f64,
        delta: f64,
        bytes: &'a [u8],
    }

    impl Grid<'_> {
        fn velocity(&self, i: usize, j: usize) -> Option<Point> {
            let node = j * self.n + i;
            // El archivo tiene cuatro planos LE [vx,vy,u,v]. Para la geometría
            // se usan los dos ejes proyectados, no u/v este y norte.
            let mut vector = [0.0; 2];
            for (k, value) in vector.iter_mut().enumerate() {
                let pos = 2 * (k * self.n * self.n + node);
                let raw = i16::from_le_bytes([self.bytes[pos], self.bytes[pos + 1]]);
                if raw == NO_DATA {
                    return None;
                }
                *value = f64::from(raw) * 0.001;
            }
            Some(vector)
        }

        fn fraction(&self, p: Point) -> Option<(usize, usize, f64, f64)> {
            let [x, y] = p.map(|a| (a - self.min) / self.delta);
            let max = (self.n - 1) as f64;
            if !x.is_finite() || !y.is_finite() || x < 0.0 || y < 0.0 || x >= max || y >= max {
                return None;
            }
            let (i, j) = (x.floor() as usize, y.floor() as usize);
            Some((i, j, x - i as f64, y - j as f64))
        }

        fn sample(&self, p: Point) -> Option<Point> {
            let (i, j, x, y) = self.fraction(p)?;
            let a = self.velocity(i, j)?;
            let b = self.velocity(i + 1, j)?;
            let c = self.velocity(i, j + 1)?;
            let d = self.velocity(i + 1, j + 1)?;
            Some(std::array::from_fn(|k| {
                (1.0 - y) * ((1.0 - x) * a[k] + x * b[k]) + y * ((1.0 - x) * c[k] + x * d[k])
            }))
        }

        fn direction(&self, p: Point) -> Option<Point> {
            let [vx, vy] = self.sample(p)?;
            let speed = vx.hypot(vy);
            (speed >= MIN_SPEED).then_some([vx / speed, vy / speed])
        }

        // Comprobación conservadora de todos los nodos de la caja que contiene
        // el segmento; así no se atraviesa una celda sin los cuatro vecinos.
        fn segment_wet(&self, a: Point, b: Point) -> Option<()> {
            let (ia, ja, _, _) = self.fraction(a)?;
            let (ib, jb, _, _) = self.fraction(b)?;
            for j in ja.min(jb)..=ja.max(jb) + 1 {
                for i in ia.min(ib)..=ia.max(ib) + 1 {
                    self.velocity(i, j)?;
                }
            }
            Some(())
        }

        fn rk2(&self, p: Point, ds: f64) -> Option<Point> {
            let [ux, uy] = self.direction(p)?;
            let half = [p[0] + 0.5 * ds * ux, p[1] + 0.5 * ds * uy];
            self.segment_wet(p, half)?;
            let [mx, my] = self.direction(half)?;
            let next = [p[0] + ds * mx, p[1] + ds * my];
            self.segment_wet(p, next)?;
            self.direction(next)?;
            Some(next)
        }

        fn propagate(&self, start: Point, ds: f64, steps: usize) -> Vec<Point> {
            let mut points = Vec::with_capacity(steps);
            let mut p = start;
            for _ in 0..steps {
                let Some(next) = self.rk2(p, ds) else { break };
                points.push(next);
                p = next;
            }
            points
        }
    }

    fn read_seeds(path: &Path) -> io::Result<Vec<Point>> {
        let file = File::open(path)?;
        if !file.metadata()?.is_file() {
            return Err(invalid("semillas: se requiere un archivo regular"));
        }
        let mut text = String::new();
        file.take(MAX_SEED_BYTES + 1).read_to_string(&mut text)?;
        if text.len() as u64 > MAX_SEED_BYTES {
            return Err(invalid("archivo de semillas demasiado grande"));
        }
        let mut lines = text.lines();
        if lines.next() != Some("x_m\ty_m") {
            return Err(invalid("encabezado TSV requerido: x_m\ty_m, coordenadas ESRI:54099"));
        }
        let mut points = Vec::new();
        for (i, raw) in lines.enumerate() {
            if points.len() == MAX_SEEDS {
                return Err(invalid(format!("máximo {MAX_SEEDS} semillas")));
            }
            let err = || invalid(format!("semilla inválida en línea {}", i + 2));
            let (a, b) = raw.split_once('\t').ok_or_else(err)?;
            let x = a.parse::<f64>().map_err(|_| err())?;
            let y = b.parse::<f64>().map_err(|_| err())?;
            if !x.is_finite() || !y.is_finite() {
                return Err(err());
            }
            points.push([x, y]);
        }
        if points.is_empty() {
            return Err(invalid("archivo de semillas vacío"));
        }
        Ok(points)
    }

    pub(super) fn run(grid_path: &Path, seeds_path: &Path, output_path: &Path) -> io::Result<()> {
        let bytes = read_exact_size(grid_path, BYTES)?;
        if sha256(&bytes) != GRID_SHA {
            return Err(invalid("huella no coincide con el SMOC de OLEA válido el 9 de diciembre a las 15:00 UTC"));
        }
        let seeds = read_seeds(seeds_path)?;
        let grid = Grid { n: N, min: -HALF, delta: DELTA, bytes: &bytes };
        let mut out = format!(
            "# CRS=ESRI:54099\n# model_valid_utc={VALID_UTC}\n# grid_sha256={GRID_SHA}\n# output=streamlines_static_model_not_trajectories\n# method=bilinear_four_valid_neighbors_RK2_normalized\n# step_projected_m={STEP_M}\nline_id\tvertex\tx_m\ty_m\n"
        );
        let mut accepted = 0;
        for (id, seed) in seeds.iter().copied().enumerate() {
            let mut backward = grid.propagate(seed, -STEP_M, MAX_STEPS_PER_DIRECTION);
            let forward = grid.propagate(seed, STEP_M, MAX_STEPS_PER_DIRECTION);
            if backward.is_empty() && forward.is_empty() {
                continue;
            }
            accepted += 1;
            backward.reverse();
            for (j, [x, y]) in backward.into_iter().chain([seed]).chain(forward).enumerate() {
                writeln!(out, "{}\t{}\t{:.3}\t{:.3}", id + 1, j, x, y).expect("String");
            }
        }
        if accepted == 0 {
            return Err(invalid("ninguna semilla produjo una línea dentro de la cobertura válida"));
        }
        write_new(output_path, out.as_bytes())?;
        println!("SMOC: {accepted}/{} semillas con curvas; validez {VALID_UTC}; no son trayectorias.", seeds.len());
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        fn fixture(n: usize, vx: impl Fn(usize, usize) -> i16) -> Vec<u8> {
            let mut data = Vec::new();
            for k in 0..2 {
                for j in 0..n {
                    for i in 0..n {
                        data.extend_from_slice(&(if k == 0 { vx(i, j) } else { 0 }).to_le_bytes());
                    }
                }
            }
            data
        }

        #[test]
        fn bilinear_grid_and_out_of_bounds() {
            let data = fixture(3, |i, j| (1_000 * i + 100 * j) as i16);
            let grid = Grid { n: 3, min: 0.0, delta: 1.0, bytes: &data };
            assert_eq!(grid.sample([0.5, 0.5]), Some([0.55, 0.0]));
            assert!(grid.sample([2.0, 1.0]).is_none());
            assert!(grid.sample([f64::NAN, 1.0]).is_none());
        }

        #[test]
        fn rk2_preserves_geometry_in_uniform_field() {
            let data = fixture(4, |_, _| 500);
            let grid = Grid { n: 4, min: 0.0, delta: 1.0, bytes: &data };
            assert_eq!(grid.propagate([1.25, 1.5], 0.25, 3), vec![[1.5, 1.5], [1.75, 1.5], [2.0, 1.5]]);
            assert_eq!(grid.propagate([1.25, 1.5], -0.25, 2), vec![[1.0, 1.5], [0.75, 1.5]]);
        }

        #[test]
        fn rk2_refuses_crossing_invalid_neighbors() {
            let data = fixture(4, |i, _| if i == 2 { NO_DATA } else { 500 });
            let grid = Grid { n: 4, min: 0.0, delta: 1.0, bytes: &data };
            assert!(grid.sample([0.99, 0.25]).is_some());
            assert!(grid.sample([1.0, 0.25]).is_none());
            assert_eq!(grid.propagate([0.75, 0.25], 0.2, 4), vec![[0.95, 0.25]]);
        }

        #[test]
        fn stalled_field_does_not_generate_geometry() {
            let data = fixture(3, |_, _| 0);
            let grid = Grid { n: 3, min: 0.0, delta: 1.0, bytes: &data };
            assert!(grid.propagate([0.5, 0.5], 0.2, 10).is_empty());
        }
    }
}

/// Produce una capa de líneas de archivo separada de /api/satellites/current.
mod orbit_archive {
    use super::{invalid, read_exact_size, sha256, write_new};
    use std::{fmt::Write as _, io, path::Path};

    const SOURCE_BYTES: usize = 35_842;
    const SOURCE_SHA: &str = "bb9342befed2be4b3cf74e1b820a97e20ef261938614bed0f93cef2d7fbadb11";
    const START_UTC: &str = "2026-12-18T06:00:00Z";
    const STOP_UTC: &str = "2026-12-18T12:00:00Z";
    const ALLOWED: [(u32, &str); 5] = [
        (25544, "ISS"), (43613, "ICESat-2"), (53687, "STARLINK-4569"), (27424, "Aqua"), (25994, "Terra"),
    ];
    type Pair = [f64; 2];

    #[derive(Debug)]
    pub(super) enum Json<'a> {
        Text(&'a str), Number(f64), Array(Vec<Json<'a>>), Object(Vec<(&'a str, Json<'a>)>), Null, Literal,
    }
    impl<'a> Json<'a> {
        pub(super) fn array(&self) -> io::Result<&[Self]> {
            if let Self::Array(v) = self { Ok(v) } else { Err(invalid("se esperaba una lista")) }
        }
        pub(super) fn field(&self, key: &str) -> io::Result<&Self> {
            if let Self::Object(v) = self {
                if let Some((_, x)) = v.iter().find(|(k, _)| *k == key) { return Ok(x); }
            }
            Err(invalid(format!("campo JSON ausente: {key}")))
        }
        pub(super) fn number(&self) -> io::Result<f64> {
            if let Self::Number(x) = self { Ok(*x) } else { Err(invalid("se esperaba un número")) }
        }
        pub(super) fn text(&self) -> io::Result<&'a str> {
            if let Self::Text(x) = self { Ok(x) } else { Err(invalid("se esperaba texto")) }
        }
    }

    // Lector acotado específico del archivo fijado. Se valida SHA antes de analizar.
    struct Parser<'a> { s: &'a str, i: usize }
    impl<'a> Parser<'a> {
        fn peek(&self) -> Option<u8> { self.s.as_bytes().get(self.i).copied() }
        fn ws(&mut self) {
            while matches!(self.peek(), Some(b' ' | b'\r' | b'\n' | b'\t')) { self.i += 1; }
        }
        fn take(&mut self, b: u8) -> bool {
            self.ws();
            if self.peek() == Some(b) { self.i += 1; true } else { false }
        }
        fn need(&mut self, b: u8) -> io::Result<()> {
            if self.take(b) { Ok(()) } else { Err(invalid("estructura JSON del archivo orbital inesperada")) }
        }
        fn quoted(&mut self) -> io::Result<&'a str> {
            self.need(b'"')?;
            let start = self.i;
            while let Some(b) = self.peek() {
                self.i += 1;
                match b {
                    b'"' => return Ok(&self.s[start..self.i - 1]),
                    b'\\' => {
                        if self.peek().is_none() { break; }
                        self.i += 1;
                    }
                    0..=31 => break,
                    _ => (),
                }
            }
            Err(invalid("cadena JSON orbital incompleta"))
        }
        fn value(&mut self, depth: usize) -> io::Result<Json<'a>> {
            if depth > 12 { return Err(invalid("archivo orbital demasiado anidado")); }
            self.ws();
            match self.peek() {
                Some(b'"') => Ok(Json::Text(self.quoted()?)),
                Some(b'[') => {
                    self.need(b'[')?;
                    let mut values = Vec::new();
                    if !self.take(b']') {
                        loop {
                            values.push(self.value(depth + 1)?);
                            if self.take(b']') { break; }
                            self.need(b',')?;
                        }
                    }
                    Ok(Json::Array(values))
                }
                Some(b'{') => {
                    self.need(b'{')?;
                    let mut values = Vec::new();
                    if !self.take(b'}') {
                        loop {
                            let key = self.quoted()?;
                            self.need(b':')?;
                            values.push((key, self.value(depth + 1)?));
                            if self.take(b'}') { break; }
                            self.need(b',')?;
                        }
                    }
                    Ok(Json::Object(values))
                }
                Some(b'-' | b'0'..=b'9') => {
                    let start = self.i;
                    while matches!(self.peek(), Some(b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')) {
                        self.i += 1;
                    }
                    let x = self.s[start..self.i].parse::<f64>().map_err(|_| invalid("número inválido"))?;
                    if !x.is_finite() { return Err(invalid("número no finito")); }
                    Ok(Json::Number(x))
                }
                _ => {
                    for token in ["true", "false", "null"] {
                        if self.s[self.i..].starts_with(token) {
                            self.i += token.len();
                            return Ok(if token == "null" { Json::Null } else { Json::Literal });
                        }
                    }
                    Err(invalid("valor JSON inesperado"))
                }
            }
        }
    }

    pub(super) fn parse(s: &str) -> io::Result<Json<'_>> {
        let mut parser = Parser { s, i: 0 };
        let result = parser.value(0)?;
        parser.ws();
        if parser.i != s.len() {
            return Err(invalid("contenido adicional después del objeto JSON"));
        }
        Ok(result)
    }

    fn seconds(t: &str) -> io::Result<u32> {
        let b = t.as_bytes();
        if b.len() != 20 || &b[..11] != b"2026-12-18T" || b[13] != b':' || b[16] != b':' || b[19] != b'Z' {
            return Err(invalid("fecha orbital inválida"));
        }
        let digit_pair = |i: usize| -> io::Result<u32> {
            if !b[i].is_ascii_digit() || !b[i + 1].is_ascii_digit() { return Err(invalid("hora inválida")); }
            Ok(u32::from(b[i] - b'0') * 10 + u32::from(b[i + 1] - b'0'))
        };
        let (h, m, s) = (digit_pair(11)?, digit_pair(14)?, digit_pair(17)?);
        if h >= 24 || m >= 60 || s >= 60 || !(START_UTC..=STOP_UTC).contains(&t) {
            return Err(invalid("hora fuera de ventana orbital"));
        }
        Ok(h * 3600 + m * 60 + s)
    }

    fn split_wrap(points: &[Pair]) -> Vec<Vec<Pair>> {
        let mut runs = Vec::new();
        let Some(&first) = points.first() else { return runs; };
        let mut run = vec![first];
        for pair in points.windows(2) {
            let [a, b] = [pair[0], pair[1]];
            let delta = b[0] - a[0];
            if delta.abs() > 180.0 {
                let east = delta < 0.0;
                let edge = if east { 180.0 } else { -180.0 };
                let shifted = b[0] + if east { 360.0 } else { -360.0 };
                let denom = shifted - a[0];
                if denom.abs() > 1.0e-12 {
                    let fraction = (edge - a[0]) / denom;
                    let y = a[1] + fraction * (b[1] - a[1]);
                    if run.last() != Some(&[edge, y]) { run.push([edge, y]); }
                    if run.len() > 1 { runs.push(run); }
                    run = vec![[-edge, y]];
                } else {
                    if run.len() > 1 { runs.push(run); }
                    run = Vec::new();
                }
            }
            if run.last() != Some(&b) { run.push(b); }
        }
        if run.len() > 1 { runs.push(run); }
        runs
    }

    fn convert(source: &[u8]) -> io::Result<(String, usize)> {
        if sha256(source) != SOURCE_SHA { return Err(invalid("archivo SGP4 no coincide con la huella fijada")); }
        let s = std::str::from_utf8(source).map_err(|_| invalid("archivo orbital no UTF-8"))?;
        let root = parse(s)?;
        if root.field("schema")?.text()? != "olea-orbital-output-1"
            || root.field("start_utc")?.text()? != START_UTC || root.field("stop_utc")?.text()? != STOP_UTC
            || root.field("step_seconds")?.number()? != 30.0 || root.field("edge")?.number()? != -48.0 {
            return Err(invalid("esquema, periodo o alcance orbital inesperado"));
        }
        let sats = root.field("satellites")?.array()?;
        if sats.len() != ALLOWED.len() { return Err(invalid("se requieren las cinco trazas civiles verificadas")); }
        let mut features = Vec::new();
        for ((catalog, label), obj) in ALLOWED.into_iter().zip(sats) {
            if obj.field("catalog_id")?.number()? != f64::from(catalog) || obj.field("label")?.text()? != label {
                return Err(invalid("catálogo orbital no autorizado para este archivo"));
            }
            for (i, segment) in obj.field("segments")?.array()?.iter().enumerate() {
                let mut prior = None;
                let mut points = Vec::new();
                let mut times = Vec::new();
                for p in segment.array()? {
                    let a = p.array()?;
                    let [x, y, timestamp] = a else { return Err(invalid("vértice orbital inesperado")); };
                    let (x, y) = (x.number()?, y.number()?);
                    let timestamp = timestamp.text()?;
                    let t = seconds(timestamp)?;
                    if !(-180.0..=180.0).contains(&x) || !(-90.0..=-48.0).contains(&y) || prior.is_some_and(|last| last + 30 != t) {
                        return Err(invalid("posición o cadencia orbital fuera de alcance"));
                    }
                    prior = Some(t);
                    points.push([x, y]);
                    times.push(timestamp);
                }
                let (Some(t0), Some(t1)) = (times.first(), times.last()) else { continue; };
                for (j, line) in split_wrap(&points).iter().enumerate() {
                    let mut f = format!(r#"{{"type":"Feature","id":"{catalog}-{i}-{j}","properties":{{"name":"{label}","catalog_id":{catalog},"status":"histórico modelado","method":"SGP4","archive_start_utc":"{START_UTC}","archive_stop_utc":"{STOP_UTC}","segment_start_utc":"{t0}","segment_stop_utc":"{t1}"}},"geometry":{{"type":"LineString","coordinates":["#);
                    for (k, [x, y]) in line.iter().enumerate() {
                        if k != 0 { f.push(','); }
                        write!(f, "[{x:.6},{y:.6}]").expect("String");
                    }
                    f.push_str("]}}");
                    features.push(f);
                }
            }
        }
        if features.is_empty() { return Err(invalid("no hay geometría orbital válida")); }
        let out = format!(
            "{{\"type\":\"FeatureCollection\",\"description\":\"Subpuntos SGP4 históricos, no posición actual ni cobertura de sensores.\",\"source_sha256\":\"{SOURCE_SHA}\",\"features\":[{}]}}\n", features.join(",")
        );
        Ok((out, features.len()))
    }

    pub(super) fn run(input: &Path, output: &Path) -> io::Result<()> {
        let bytes = read_exact_size(input, SOURCE_BYTES)?;
        let (json, n) = convert(&bytes)?;
        write_new(output, json.as_bytes())?;
        println!("{n} tramos civiles de archivo: {START_UTC} → {STOP_UTC}; no son posiciones actuales.");
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test] fn rejects_unpinned_source() { assert!(convert(b"{}").is_err()); }
        #[test] fn dateline_east_and_west_without_long_way() {
            assert_eq!(split_wrap(&[[179.0, -72.0], [-179.0, -70.0]]), vec![vec![[179.0, -72.0],[180.0, -71.0]],vec![[-180.0, -71.0],[-179.0, -70.0]]]);
            assert_eq!(split_wrap(&[[-179.0, -72.0], [179.0, -70.0]]), vec![vec![[-179.0, -72.0],[-180.0, -71.0]],vec![[180.0, -71.0],[179.0, -70.0]]]);
        }
        #[test] fn cid_boundary_is_contiguous_and_has_no_duplicate() {
            assert_eq!(split_wrap(&[[179.0, -70.0], [180.0, -70.0], [-179.0, -70.0]]), vec![vec![[179.0,-70.0],[180.0,-70.0]],vec![[-180.0,-70.0],[-179.0,-70.0]]]);
        }
        #[test] fn date_window_is_checked() {
            assert_eq!(seconds("2026-12-18T06:00:00Z").unwrap(), 21_600);
            assert!(seconds("2026-12-18T05:59:59Z").is_err());
            assert!(seconds("2026-12-18T11:60:00Z").is_err());
        }
    }
}

/// Audita exactamente el campo usado por el observatorio: análisis NOAA, no pronóstico en vivo.
mod noaa_audit {
    use super::{invalid, orbit_archive::{parse, Json}, read_exact_size, verify_bytes};
    use std::{ffi::OsStr, io, path::Path};

    const SHA: &str = "cb6b4c5db7be84e7611e6d0338aa3d79df6ef6d9df1ea9bf0864151ccd454b41";
    const BYTES: usize = 262_491;
    const TIME: &str = "2026-12-18T12:00:00Z";
    const SOURCE_INDEX: &str = "https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.20261218/12/atmos/gfs.t12z.pgrb2.1p00.f000.idx";
    const W: usize = 360;
    const H: usize = 40;
    const SOUTH_AXIS: f64 = -89.0;
    const VISIBLE_SOUTH: f64 = -88.0;
    const VISIBLE_NORTH: f64 = -60.0;
    type Band = Vec<Option<f64>>;

    struct Grid { u: Band, v: Band, p: Band }
    #[derive(Debug, PartialEq)]
    struct Sample { u: f64, v: f64, mslp_hpa: Option<f64> }

    fn axis(obj: &Json<'_>, n: usize, start: f64) -> io::Result<()> {
        let a = obj.array()?;
        if a.len() != n || a.iter().enumerate().any(|(i, v)| v.number().ok() != Some(start + i as f64)) {
            return Err(invalid("eje NOAA GFS no coincide con el recorte de 1°"));
        }
        Ok(())
    }

    fn band(field: &Json<'_>, n: usize, label: &str, low: f64, high: f64) -> io::Result<Band> {
        let a = field.array()?;
        if a.len() != n {
            return Err(invalid(format!("{label}: se requerían {n} celdas")));
        }
        a.iter().map(|x| match x {
            Json::Null => Ok(None),
            Json::Number(v) if (low..=high).contains(v) => Ok(Some(*v)),
            _ => Err(invalid(format!("{label}: valor no numérico o fuera de límites de coherencia"))),
        }).collect()
    }

    fn load(bytes: &[u8]) -> io::Result<Grid> {
        verify_bytes("la instantánea NOAA GFS", bytes, SHA)?;
        let s = std::str::from_utf8(bytes).map_err(|_| invalid("NOAA GFS: JSON no UTF-8"))?;
        let doc = parse(s)?;
        let provenance = doc.field("provenance")?;
        let units = provenance.field("units")?;
        if doc.field("schema")?.text()? != "olea.gfs.atmosphere.v1"
            || doc.field("timestamp_utc")?.text()? != TIME
            || provenance.field("analysis_utc")?.text()? != TIME
            || provenance.field("valid_utc")?.text()? != TIME
            || provenance.field("lead_hours")?.number()? != 0.0
            || provenance.field("source_index_url")?.text()? != SOURCE_INDEX
            || units.field("u10")?.text()? != "m/s eastward"
            || units.field("v10")?.text()? != "m/s northward"
            || units.field("mslp")?.text()? != "hPa"
        {
            return Err(invalid("NOAA GFS no coincide con la fecha, procedencia, análisis f000 o unidades esperadas"));
        }
        axis(doc.field("lat")?, H, SOUTH_AXIS)?;
        axis(doc.field("lon")?, W, 0.0)?;
        Ok(Grid {
            u: band(doc.field("u10")?, W * H, "U viento 10 m", -150.0, 150.0)?,
            v: band(doc.field("v10")?, W * H, "V viento 10 m", -150.0, 150.0)?,
            p: band(doc.field("mslp")?, W * H, "presión media reducida al nivel del mar", 800.0, 1150.0)?,
        })
    }

    fn sample(g: &Grid, lon: f64, lat: f64) -> Option<Sample> {
        if !lon.is_finite() || !lat.is_finite() || !(VISIBLE_SOUTH..=VISIBLE_NORTH).contains(&lat) {
            return None;
        }
        let normalized = ((lon % 360.0) + 360.0) % 360.0;
        let i = normalized.floor() as usize;
        let j = (lat.floor() - SOUTH_AXIS) as usize;
        let i1 = (i + 1) % W;
        let x = normalized - normalized.floor();
        let y = lat - lat.floor();
        let interp = |band: &Band| -> Option<f64> {
            let a = band[j * W + i]?;
            let b = band[j * W + i1]?;
            let c = band[(j + 1) * W + i]?;
            let d = band[(j + 1) * W + i1]?;
            Some((1.0 - y) * ((1.0 - x) * a + x * b) + y * ((1.0 - x) * c + x * d))
        };
        // JS Math.round usa empate hacia +∞, incluso para latitudes negativas.
        let nearest_j = ((lat + 0.5).floor() - SOUTH_AXIS) as usize;
        let nearest_i = (normalized + 0.5).floor() as usize % W;
        Some(Sample { u: interp(&g.u)?, v: interp(&g.v)?, mslp_hpa: g.p[nearest_j * W + nearest_i] })
    }

    pub(super) fn parse_point(lon: &OsStr, lat: &OsStr) -> io::Result<(f64, f64)> {
        let num = |s: &OsStr| {
            s.to_str().and_then(|t| t.parse::<f64>().ok()).filter(|x| x.is_finite())
                .ok_or_else(|| invalid("indica LONGITUD LATITUD como dos números finitos"))
        };
        Ok((num(lon)?, num(lat)?))
    }

    pub(super) fn run(path: &Path, point: Option<(f64, f64)>) -> io::Result<()> {
        let bytes = read_exact_size(path, BYTES)?;
        let g = load(&bytes)?;
        let n = |band: &Band| band.iter().flatten().count();
        println!("NOAA NCEP GFS 1° · análisis f000 {TIME} · modelo archivado, no en vivo");
        println!("SHA-256 {SHA}; {W}×{H} nodos; celdas válidas U/V/PRMSL: {}/{}/{}", n(&g.u), n(&g.v), n(&g.p));
        println!("Fuente: {SOURCE_INDEX}");
        if let Some((lon, lat)) = point {
            print!("Consulta lon={lon:.6}, lat={lat:.6}: ");
            if let Some(s) = sample(&g, lon, lat) {
                let speed = s.u.hypot(s.v);
                println!("viento a 10 m (E/N) {:.2}/{:.2} m/s · módulo {speed:.2} m/s", s.u, s.v);
                match s.mslp_hpa {
                    Some(p) => println!("Presión atmosférica reducida al nivel del mar: {p:.2} hPa (celda más próxima)."),
                    None => println!("Presión reducida al nivel del mar: sin dato en la celda."),
                }
            } else {
                println!("sin dato utilizable (fuera de cobertura o vecinos incompletos); no equivale a valor cero.");
            }
        }
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn checks_sanity_and_treats_only_null_as_no_data() {
            assert_eq!(band(&parse("[1,null,-1]").unwrap(), 3, "U", -150.0, 150.0).unwrap(), vec![Some(1.0), None, Some(-1.0)]);
            for bad in ["[true]", "[151]", "[]", "[\"2\"]"] {
                assert!(band(&parse(bad).unwrap(), 1, "U", -150.0, 150.0).is_err());
            }
        }
        #[test]
        fn wrap_and_nearest_tie_match_browser() {
            let mut g = Grid { u: vec![Some(3.0); W*H], v: vec![Some(4.0); W*H], p: vec![None; W*H] };
            g.p[14*W+180] = Some(993.78);
            g.p[13*W+180] = Some(1000.0);
            let near = sample(&g, -180.0, -75.5).unwrap();
            assert_eq!(near.mslp_hpa, Some(993.78));
            assert_eq!(Some(near), sample(&g, 180.0, -75.5));
        }
        #[test]
        fn refuses_extrapolation_and_incomplete_wind_neighbors() {
            let mut g = Grid { u: vec![Some(1.0); W*H], v: vec![Some(2.0); W*H], p: vec![None; W*H] };
            assert!(sample(&g, 0.0, -59.999).is_none());
            assert!(sample(&g, 0.0, -88.001).is_none());
            assert!(sample(&g, f64::NAN, -75.0).is_none());
            assert_eq!(sample(&g, 0.0, -75.0).unwrap().mslp_hpa, None);
            g.u[14 * W + 1] = None;
            assert!(sample(&g, 0.0, -75.0).is_none()); // mismo criterio conservador del visor
        }
        #[test]
        fn rejects_unknown_file_before_authorizing_its_values() {
            assert!(load(b"{}").is_err());
            assert!(axis(&parse("[0,2]").unwrap(), 2, 0.0).is_err());
        }
    }
}
