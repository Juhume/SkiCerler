// Algunos móviles con un ratón, un lápiz o un panel remoto anuncian
// exclusivamente «pointer: fine» aun cuando siguen aceptando varios dedos.
// La cabecera de la web también ejecuta esta función antes de pedir mapas.
export function touchControls() {
  if (matchMedia('(pointer:coarse)').matches) return true;
  const input = globalThis.navigator;
  if (!input?.maxTouchPoints) return false;
  return (
    !!input.userAgentData?.mobile ||
    /Android|iPhone|iPad|iPod/i.test(input.userAgent) ||
    (input.platform === 'MacIntel' && input.maxTouchPoints > 1)
  );
}
