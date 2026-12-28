// The board serves three HTTP connections at a time and closes any further one, so
// the fonts wait for the page's own requests and then load one after another.
// Until then, or if one fails, the text shows in the system font.
import latin400 from '../fonts/latin-400.woff2?url';
import latin600 from '../fonts/latin-600.woff2?url';
import viet400 from '../fonts/vietnamese-400.woff2?url';
import viet600 from '../fonts/vietnamese-600.woff2?url';

const LATIN = 'U+D,U+20-7E,U+A0-FF,U+131,U+152-153,U+2C6,U+2DA,U+2DC,U+300-304,U+308-309,U+323,U+1EA0-1EA1,U+1EA4-1EAD,U+1EB8-1EB9,U+1EBE-1EC7,U+1ECC-1ECD,U+1ED0-1ED9,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2039-203A,U+2044,U+20AC,U+2122,U+2212,U+2215';
const VIET = 'U+D,U+20,U+A0,U+102-103,U+110-111,U+128-129,U+168-169,U+1A0-1A1,U+1AF-1B0,U+300-301,U+303-304,U+306,U+308-309,U+31B,U+323,U+1EA0-1EF9,U+20AB';

let started = false;
export async function loadFonts() {
  if (started || typeof FontFace !== 'function') return;
  started = true;
  // Vietnamese last: on a shared character the face added last wins, as in fonts.css
  const loaded: FontFace[] = [];
  for (const [url, weight, unicodeRange] of [
    [viet400, '400', VIET],
    [latin400, '400', LATIN],
    [viet600, '600', VIET],
    [latin600, '600', LATIN],
  ]) {
    try {
      loaded.push(await new FontFace('Be Vietnam Pro', `url(${url})`, { weight, unicodeRange }).load());
    } catch {
      return; // half a font looks worse than none
    }
  }
  for (const f of loaded) document.fonts.add(f);
}
