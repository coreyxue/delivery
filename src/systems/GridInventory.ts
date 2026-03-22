import { PackageData, PlacedPackage } from '../types/PackageData';
import { RotationHandler } from './RotationHandler';

export class GridInventory {
  private cells: (string | null)[][];
  private placed: PlacedPackage[] = [];

  constructor(public readonly width: number, public readonly height: number) {
    this.cells = Array.from({ length: height }, () => Array(width).fill(null));
  }

  canPlace(shape: number[][], col: number, row: number): boolean {
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const gc = col + c;
        const gr = row + r;
        if (gc < 0 || gc >= this.width || gr < 0 || gr >= this.height) return false;
        if (this.cells[gr][gc] !== null) return false;
      }
    }
    return true;
  }

  place(pkg: PackageData, col: number, row: number, rotation: number): boolean {
    const rotatedShape = RotationHandler.rotateShape(pkg.shape, rotation);
    if (!this.canPlace(rotatedShape, col, row)) return false;
    for (let r = 0; r < rotatedShape.length; r++) {
      for (let c = 0; c < rotatedShape[r].length; c++) {
        if (rotatedShape[r][c]) {
          this.cells[row + r][col + c] = pkg.id;
        }
      }
    }
    this.placed.push({ pkg, col, row, rotation, rotatedShape });
    return true;
  }

  remove(pkgId: string): void {
    for (let r = 0; r < this.height; r++) {
      for (let c = 0; c < this.width; c++) {
        if (this.cells[r][c] === pkgId) this.cells[r][c] = null;
      }
    }
    this.placed = this.placed.filter(p => p.pkg.id !== pkgId);
  }

  getPlaced(): PlacedPackage[] { return this.placed; }

  getCells(): (string | null)[][] { return this.cells; }

  clear(): void {
    this.cells = Array.from({ length: this.height }, () => Array(this.width).fill(null));
    this.placed = [];
  }

  /**
   * Greedily place as many packages as possible (by descending cell-count),
   * trying all 4 rotations and all positions for each.
   * Returns the ids of packages that were successfully placed.
   */
  autoFill(packages: PackageData[]): string[] {
    // Sort by cell count descending (bigger pieces first for better packing)
    const sorted = [...packages].sort((a, b) => {
      const countCells = (s: number[][]) => s.flat().reduce((n, v) => n + v, 0);
      return countCells(b.shape) - countCells(a.shape);
    });

    const placed: string[] = [];
    for (const pkg of sorted) {
      let didPlace = false;
      outer:
      for (let rot = 0; rot < 4; rot++) {
        const shape = RotationHandler.rotateShape(pkg.shape, rot);
        for (let row = 0; row <= this.height - shape.length; row++) {
          for (let col = 0; col <= this.width - shape[0].length; col++) {
            if (this.canPlace(shape, col, row)) {
              this.place(pkg, col, row, rot);
              placed.push(pkg.id);
              didPlace = true;
              break outer;
            }
          }
        }
      }
      if (!didPlace) {
        // Skip packages that don't fit in any rotation/position
      }
    }
    return placed;
  }
}
