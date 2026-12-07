import qrcode from 'qrcode-generator';

/** Anything else a camera reads is not worth a request to the server. */
export const entryToken = (text: string) => /^[0-9a-f]{64}\.[0-9a-f]{64}$/.test(text) ? text : null;

export function qrModules(text: string): boolean[][] {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const side = Array.from({ length: code.getModuleCount() }, (_, index) => index);
  return side.map(row => side.map(column => code.isDark(row, column)));
}
