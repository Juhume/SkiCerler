import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Equipment, bootAxis, bootFocus } from '../fuentes/equipo.js';
import { coleccion, modelo } from '../fuentes/coleccion.js';
import { Athlete } from '../fuentes/esquiador.js';
import { RiderRig } from '../fuentes/articulacion.js';

const ids = [undefined, ...coleccion.map((s) => s.design)];
const bounds = (part, axis, n = part.count) => {
  const values = part.vertices.subarray(0, n * 10).filter((_, i) => i % 10 === axis);
  return [Math.min(...values), Math.max(...values)].map((x) => Math.round(1000 * x));
};

function validate(part) {
  const {
    vertices: v,
    index,
    coarse: [n, j],
  } = part;
  assert.equal(v.length, part.count * 10);
  assert.ok(v.every(Number.isFinite));
  assert.ok(n > 0 && n < part.count && j > 0 && j < index.length);
  assert.ok(index.every((k, i) => k < (i < j ? n : part.count)));
  for (let k = 0; k < v.length; k += 10)
    assert.ok(Math.abs(Math.hypot(v[k + 3], v[k + 4], v[k + 5]) - 1) < 1e-5);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (let k = 0; k < index.length; k += 3) {
    a.fromArray(v, 10 * index[k]);
    b.fromArray(v, 10 * index[k + 1]);
    c.fromArray(v, 10 * index[k + 2]);
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-20, 'Triángulo degenerado');
  }
}

for (const [level, detail, studio] of [
  ['baja', false, false],
  ['alta', true, false],
  ['probador', true, true],
]) {
  const gear = new Equipment(detail, studio);
  const classic = gear.kit;
  const boot = new Map(),
    pole = new Map();
  const cpu = new Athlete(false, detail, studio),
    gpu = new Athlete(false, detail, studio);
  cpu.enableMaterials();
  gpu.enableMaterials();
  gpu.rigging = new RiderRig(gpu);
  let maxBoot = 0, maxPole = 0;

  for (const id of ids) {
    gear.equip({ boots: id, poles: id, skis: ids[1] });
    const bare = gear.kit.boot;
    const style = modelo(id, detail, false, studio);
    const axis = bootAxis(style);
    assert.deepEqual(axis, gear.bootProfile);
    assert.deepEqual(axis, bootAxis(modelo(id, !detail)));
    assert.equal(axis.lowY, 0.17);
    assert.ok(axis.highY > axis.lowY && axis.highY < bounds(bare, 1)[1] / 1000);
    assert.ok(axis.highZ < axis.lowZ);
    const focus = bootFocus(style);
    assert.ok(Object.values(focus).every(Number.isFinite));
    // El cierre trasero se ve desde detrás del eje lateral de 90°.
    assert.ok(focus.span > 0 && focus.angle >= 62 && focus.angle <= 135);
    assert.ok(focus.y > axis.lowY - focus.span / 2 && focus.y < axis.highY);
    if (detail && id) {
      assert.ok(bare.count > (studio ? 8000 : 4000));
      assert.ok(gear.kit.pole.count > (studio ? 4000 : 2000));
      // El borde de la dragonera ha de pasar por fuera de los nudillos.
      const strap = gear.kit.pole;
      for (let k = strap.coarse[0] * 10; k < strap.vertices.length; k += 10) {
        const [x, y, z] = strap.vertices.subarray(k, k + 3);
        if (y > -0.07 && y < 0.063) {
          assert.ok(z > 0.02);
          assert.ok(Math.hypot(x, y) > 0.057);
        }
      }
    }
    boot.set(id, bare);
    pole.set(id, gear.kit.pole);
    validate(bare);
    validate(gear.kit.pole);
    assert.deepEqual(bounds(bare, 2), [-190, 138]);
    assert.equal(bounds(bare, 1)[0], 32);
    assert.equal(bounds(gear.kit.pole, 1)[0], -1240);
    assert.deepEqual(bounds(bare, 2, bare.coarse[0]), [-190, 138]);
    assert.equal(bounds(gear.kit.pole, 1, gear.kit.pole.coarse[0])[0], -1240);
    assert.ok(gear.kit.pole.pole && !bare.pole);
    gear.equip({ boots: id, poles: id });
    const fixed = gear.kit.boot;
    maxBoot = Math.max(maxBoot, fixed.count);
    maxPole = Math.max(maxPole, gear.kit.pole.count);
    assert.equal(bounds(fixed, 1)[0], 11);
    assert.equal(fixed.count - bare.count, classic.boot.count - boot.get(undefined).count);
    assert.equal(
      fixed.index.length - bare.index.length,
      classic.boot.index.length - boot.get(undefined).index.length
    );
    gear.equip({ boots: id, poles: id }, 'boots');
    assert.equal(gear.kit.boot, bare);
    if (studio && id) {
      gear.equip({ boots: id, poles: id }, 'poles');
      const hanging = gear.kit.pole;
      assert.notEqual(hanging, pole.get(id));
      validate(hanging);
      assert.equal(bounds(hanging, 1)[0], -1240);
      const end = hanging.coarse[0] * 10;
      assert.deepEqual(hanging.vertices.subarray(0, end), pole.get(id).vertices.subarray(0, end));
      assert.ok(hanging.vertices.subarray(end).some((v, i) => v !== pole.get(id).vertices[end + i]));
    }
    if (!id) {
      assert.equal(fixed, classic.boot);
      assert.equal(gear.kit.pole, classic.pole);
    }
  }

  // Al cambiar de tabla o de bota se reutilizan las demás piezas.
  for (const boots of ids)
    for (const poles of ids) {
      gear.equip({ boots, poles, skis: ids[2] });
      assert.equal(gear.kit.boot, boot.get(boots));
      assert.equal(gear.kit.pole, pole.get(poles));
    }
  assert.equal(new Set(boot.values()).size, ids.length);
  assert.equal(new Set(pole.values()).size, ids.length);

  // Los visitantes conservan la forma original aunque cambie la pintura.
  gear.dress(0, true);
  assert.equal(gear.kit.pole, classic.pole);
  assert.deepEqual(gear.kit.boot.index, classic.boot.index);
  assert.ok(gear.kit.boot.vertices.every((v, k) => k % 10 >= 6 || v === classic.boot.vertices[k]));

  // Con la misma base local, los dos caminos deben producir idénticos
  // vértices, acabados e índices en ambos niveles de detalle.
  const axes = [new Vector3(), new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  for (const compact of [true, false])
    for (const id of ids) {
      for (const body of [cpu, gpu]) {
        body.compact = compact;
        body.reset();
        boot.get(id).apply(body, ...axes);
        pole.get(id).apply(body, ...axes);
        body.done();
      }
      assert.equal(cpu.n, gpu.n);
      assert.equal(cpu.j, gpu.j);
      // La multiplicación por la identidad puede cambiar el signo de un cero.
      for (const field of ['data', 'appearance'])
        assert.ok(cpu[field].subarray(0, 7 * cpu.n).every((v, k) => v === gpu[field][k]));
      assert.deepEqual(cpu.index.subarray(0, cpu.j), gpu.index.subarray(0, gpu.j));
      assert.equal(gpu.rigging.matrices[16 + 3], 0);
      assert.equal(gpu.rigging.matrices[32 + 3], 1);
    }
  // Presupuestar también la combinación cruzada más cara y su fijación.
  const pair = 2 * (maxBoot + maxPole);
  const extra = pair - 2 * (classic.boot.count + classic.pole.count);
  if (detail) assert.ok(pair <= (studio ? 57000 : 19500));
  else assert.ok(extra <= 2000);
  console.log(
    ids.length ** 2 + ' combinaciones de botas y bastones en ' + level
    + ', máximo de ' + pair + ' vértices con fijaciones (' + extra + ' adicionales).'
  );
}
