// Dos tintas y calados transparentes. Sin color de acento, el sello se imprime a una tinta.
const acento = 'var(--stamp-accent,currentColor)';
const marco = `
    <path fill="none" stroke="currentColor" stroke-width="4.3" d="M84.5 23.4A44 44 0 0 1 29.4 87.9M11.5 72.6A44 44 0 0 1 66.6 8.1"/>
    <path fill="none" stroke="${acento}" stroke-width="5.5" d="M26 86.1A44 44 0 0 1 13.8 75.7M70 9.9A44 44 0 0 1 82.2 20.3"/>`;

const dibujos = {
  arista: `
    <path d="M24 50 38 27Q43 18 51 17Q54 22 51 27L34 49ZM37 51 55 31Q63 21 73 24Q76 32 69 41L50 56ZM54 39 62 43 65 40 57 36Z" fill-rule="evenodd"/>
    <path fill="${acento}" d="M14 58Q31 48 49 59Q63 67 81 53Q67 76 46 66Q29 59 14 58ZM26 67Q40 67 61 76Q44 82 26 67Z"/>
    <path d="M21 27 23.5 33.5 30 36 23.5 38.5 21 45 18.5 38.5 13 36 18.5 33.5Z"/>
    <circle cx="72" cy="50" r="3.3"/><circle cx="62" cy="55" r="2.4"/>`,
  bruma: `
    <path fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" d="M25 36 17 58M72 40 79 60"/>
    <circle cx="55" cy="22" r="7"/>
    <path d="M41 33Q48 29 54 34L64 42 71 37Q75 36 76 41L67 49Q64 52 60 49L53 43 48 49 58 53Q63 55 60 60L49 71 40 70 51 59 37 54 45 60 34 70 25 68 35 60 31 57Q28 54 31 50L40 40 32 44 23 40Q20 36 25 33L32 37Z"/>
    <path fill="${acento}" d="M20 64Q48 74 73 62Q66 76 43 75Q26 74 20 64Z"/>`,
  umbra: `
    <path d="M54 26Q57 19 65 22Q71 24 70 31L61 29 62 33 69 35Q65 41 59 38Q51 35 54 26ZM28 35Q39 23 50 26L51 34 43 40 53 47Q57 50 54 54L46 62 51 65 37 62 37 58 44 51 29 45Q23 42 28 35Z"/>
    <path fill="${acento}" d="M49 40 53.5 36 61.5 44 75 41 78 47 61 51Q59 51 57 49ZM22 28 35 26 28 31 18 32ZM15 48 32 50 36 54 14 52Z"/>
    <path d="M18 57 65 66Q74 67 80 60Q79 72 65 71L21 62ZM28 67 66 75Q62 78 56 77L34 73Z"/>`,
  ritmo: `
    <path d="M27 23 31 22 30.5 26 41 24 41.5 20 45.5 19 42 45 38 46 39.5 34 29 36 27.5 48 23.5 49Z"/>
    <path fill="${acento}" d="M52 32 57 31 56.5 35 71 32 71.5 28 76.5 27 72 62 67 63 69.5 46 54.5 49 52 66 47 67Z"/>
    <path d="M15 49Q25 57 42 49L41 54Q25 62 17 55ZM42 58 41 63Q18 74 76 66Q54 79 31 74Q11 69 42 58Z"/>`,
  duna: `
    <path fill="${acento}" d="M34 20 53 15 56 29 32 35ZM31 39 57 33 58 39 29 45ZM32 61Q18 56 14 42Q25 45 32 61Z"/>
    <path d="M35 47 54 43 55 46 47 48 48 51 58 49 67 51Q71 52 71 57L36 60ZM16 64 66 60Q75 59 82 50Q82 64 67 65L21 69ZM29 72 71 68Q66 74 59 74L38 76Z"/>
    <circle cx="20" cy="35" r="3.2"/><circle cx="29.5" cy="50" r="2.4"/>`,
  orbita: `
    <circle cx="51" cy="21" r="6.8"/>
    <path d="M38 27Q43 26 48 31L59 34 69 24 73 28 63 40Q60 43 56 41L45 36 42 40 50 40Q56 41 54 45L47 53 37 55 44 47 32 49Q28 48 30 43L35 34 20 35 21 30Z"/>
    <path d="M14 58 66 46Q75 44 78 36Q82 47 68 50L17 63ZM22 65 74 52Q71 57 63 59L27 68Z"/>
    <path fill="${acento}" d="M25 72 41 68 39 80Q31 78 25 72ZM53 65Q65 64 77 66Q71 73 64 76Z"/>`,
  primera: `
    <path fill="${acento}" d="M37 20C49 12 57 26 70 21L64 30 71 36C57 42 49 29 37 36Z"/>
    <path d="M33 20 38 18V42L44 43 81 59 71 64 49 51 39 47Q58 60 51 68Q47 73 34 78L23 70Q46 65 43 59Q42 54 34 49L16 61 13 56 33 42ZM48 80Q57 74 58 63L69 70Q61 78 48 80Z"/>`,
  virajes: `
    <path d="M44 15C72 21 38 26 39 31S76 33 76 46 37 56 33 64Q31 70 54 81Q31 79 25 69C12 51 68 51 68 46S34 42 34 32 64 23 44 15Z"/>
    <path fill="${acento}" d="M39 16C52 22 26 24 26 33S57 44 57 46Q54 47 45 47C28 42 20 41 21 33S44 21 39 16ZM72 56Q64 61 48 65Q52 69 66 73L60 78Q41 71 41 66Q41 62 51 60Z"/>
    <path d="M65 18 71 27H68L74 33H56L62 27H59ZM20 44 26 52H23L26 57H14L17 52H14Z"/>`,
  limpia: `
    <path d="M39 16H57V22H51V27H45V22H39ZM66 28 71 24 77 31 72 35Z"/>
    <circle cx="48" cy="53" r="24.5" fill="none" stroke="currentColor" stroke-width="6"/>
    <path fill="${acento}" d="M31 53 36 48 44 56 60 40 65 45 44 66Z"/>`,
  pistas: `
    <path fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="5" d="M21 32 39 24 57 31 75 26V64L57 72 39 65 21 70ZM39 24V36M39 57V65M57 31V39M57 59V72"/>
    <g fill="${acento}">
      <path fill="none" stroke="${acento}" stroke-width="5" stroke-linejoin="round" d="M31 54 40 45 53 51 65 42"/>
      <circle cx="31" cy="54" r="5"/><circle cx="65" cy="42" r="5"/>
    </g>`,
  remontes: `
    <path d="M15 33 68 16 70 20 46 28V33L29 44V58Q29 61 33 61H54V66H32Q24 66 24 59V41L41 30 15 38Z"/>
    <g fill="${acento}">
      <circle cx="54" cy="37" r="6.3"/>
      <path d="M39 45Q43 40 49 45L55 47H64V52H54L47 50 46 55H60L66 68 59 70 55 61H35Z"/>
    </g>
    <path d="M33 74 67 68Q73 67 78 60Q78 69 69 72L41 78Z"/>`,
  valle: `
    <circle cx="29" cy="28" r="8" fill="${acento}"/>
    <path d="M12 55 25 40 31 45 48 20 56 30 60 28 69 40 74 38 84 54 71 47 67 51 60 38 56 41 47 30 43 43 40 40 34 54 25 47 21 53ZM14 59 29 55 48 62 65 54 81 57 65 61 47 71 28 61ZM23 68 42 75 39 79Q28 75 23 68ZM47 80 55 72 75 65Q66 77 47 80Z"/>`,
};

// El identificador sólo selecciona un dibujo local, nunca pasa al marcado.
export function sello(id) {
  if (typeof id !== 'string' || !Object.hasOwn(dibujos, id)) return '';
  return `<svg fill="currentColor" aria-hidden="true" focusable="false" viewBox="0 0 96 96">${marco}${dibujos[id]}</svg>`;
}
