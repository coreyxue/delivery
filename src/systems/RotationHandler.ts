export class RotationHandler {
  static rotateOnce(shape: number[][]): number[][] {
    const rows = shape.length;
    const cols = shape[0].length;
    const result: number[][] = [];
    for (let c = 0; c < cols; c++) {
      result.push([]);
      for (let r = rows - 1; r >= 0; r--) {
        result[c].push(shape[r][c]);
      }
    }
    return result;
  }

  static rotateShape(shape: number[][], times: number): number[][] {
    let s = shape;
    for (let i = 0; i < ((times % 4) + 4) % 4; i++) {
      s = RotationHandler.rotateOnce(s);
    }
    return s;
  }

  static getSize(shape: number[][]): { w: number; h: number } {
    return { w: shape[0].length, h: shape.length };
  }
}
