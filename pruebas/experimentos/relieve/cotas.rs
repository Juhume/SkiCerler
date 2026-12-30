// Un solo lote por rejilla. El formato y las escalas son los de niveles.json.
#![no_std]

#[cfg(target_feature = "simd128")]
use core::arch::wasm32::*;

const LADO: usize = 2049;
const PUNTOS: usize = LADO * LADO;

static mut CANALES: [u8; PUNTOS * 2 + 1] = [0; PUNTOS * 2 + 1];
static mut COTAS: [f32; PUNTOS] = [0.0; PUNTOS];

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

#[no_mangle]
pub extern "C" fn entrada() -> *mut u8 {
    core::ptr::addr_of_mut!(CANALES).cast()
}

#[no_mangle]
pub extern "C" fn salida() -> *mut f32 {
    core::ptr::addr_of_mut!(COTAS).cast()
}

#[cfg(target_feature = "simd128")]
#[inline(always)]
fn prefijos(v: v128, anterior: u16) -> v128 {
    // Ocho deltas ZigZag y su suma acumulada en aritmética módulo 65536.
    let signo = i16x8_neg(v128_and(v, i16x8_splat(1)));
    let mut x = v128_xor(u16x8_shr(v, 1), signo);
    let z = i16x8_splat(0);
    x = i16x8_add(x, i16x8_shuffle::<7, 8, 9, 10, 11, 12, 13, 14>(z, x));
    x = i16x8_add(x, i16x8_shuffle::<6, 7, 8, 9, 10, 11, 12, 13>(z, x));
    x = i16x8_add(x, i16x8_shuffle::<4, 5, 6, 7, 8, 9, 10, 11>(z, x));
    i16x8_add(x, u16x8_splat(anterior))
}

// El llamante rellena ambos canales antes de cada llamada. Los tres bloques
// no se solapan y esta instancia se usa desde un único hilo. Las escalas
// 8, 16 y 32 permiten convertir en f32 sin redondeos intermedios.
#[no_mangle]
pub unsafe extern "C" fn reconstruir(base: f32, escala: f32) {
    let paso = 1.0 / escala;
    let bajos = entrada();
    let altos = bajos.add(PUNTOS);
    let h = salida();
    let mut ultima = [0_u16; LADO];
    for fila in 0..LADO {
        let mut izquierda = 0_u16;
        let mut j = 0;
        #[cfg(target_feature = "simd128")]
        while j + 8 <= LADO {
            let k = fila * LADO + j;
            let lo = v128_load64_zero(bajos.add(k).cast());
            let hi = v128_load64_zero(altos.add(k).cast());
            let v = i8x16_shuffle::<0, 16, 1, 17, 2, 18, 3, 19, 4, 20, 5, 21, 6, 22, 7, 23>(lo, hi);
            let dx = prefijos(v, izquierda);
            izquierda = u16x8_extract_lane::<7>(dx);
            let prev = ultima.as_mut_ptr().add(j).cast();
            let q = i16x8_add(v128_load(prev), dx);
            v128_store(prev, q);
            let a = f32x4_convert_u32x4(u32x4_extend_low_u16x8(q));
            let b = f32x4_convert_u32x4(u32x4_extend_high_u16x8(q));
            let cota = |t| f32x4_add(f32x4_splat(base), f32x4_mul(t, f32x4_splat(paso)));
            v128_store(h.add(k).cast(), cota(a));
            v128_store(h.add(k + 4).cast(), cota(b));
            j += 8;
        }
        // En SIMD queda una columna al final de cada fila.
        while j < LADO {
            let k = fila * LADO + j;
            let v = u16::from_le_bytes([*bajos.add(k), *altos.add(k)]);
            izquierda = izquierda.wrapping_add((v >> 1) ^ (v & 1).wrapping_neg());
            ultima[j] = ultima[j].wrapping_add(izquierda);
            *h.add(k) = base + ultima[j] as f32 * paso;
            j += 1;
        }
    }
}
