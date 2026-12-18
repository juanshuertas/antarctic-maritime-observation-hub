//! OLEA Colab → globo autocontenido. Núcleo compilable sin Cargo ni red.
//!
//! `rustc --edition=2021 -O scripts/olea_colab_build.rs -o olea-colab`
//! `./olea-colab build TEMPLATE ASSETS_JSON DESTINO_HTML`
//! `./olea-colab verify ARCHIVO_HTML`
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
        _ => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "uso: olea-colab build TEMPLATE ASSETS_JSON DESTINO_HTML | olea-colab verify ARCHIVO_HTML",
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
