// Accepts only a plain JPEG of the expected width with no hidden extras.
// The panel redraws every picture before upload, which drops location and camera data. This checks that it did.
export function checkJpeg(b, maxWidth) {
  if (b.length < 200 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return 'Only JPEG pictures are accepted';
  if (b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) return 'The picture file is damaged';
  let i = 2, width = 0, height = 0;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 'The picture file is damaged';
    const type = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (type === 0xda) break;                       // picture data starts here
    if (len < 2) return 'The picture file is damaged';
    if (type === 0xe1 || type === 0xed) return 'The picture still carries camera or location data';
    if (type === 0xfe) return 'The picture carries a hidden comment';
    if (type >= 0xc0 && type <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(type)) { height = (b[i + 5] << 8) | b[i + 6]; width = (b[i + 7] << 8) | b[i + 8]; }
    i += 2 + len;
  }
  if (!width || !height) return 'The picture file is damaged';
  if (width > maxWidth || height > 4000) return 'The picture is too large';
  return null;
}
