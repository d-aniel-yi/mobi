// frontend/src/types/simplify-js.d.ts

declare module 'simplify-js' {
  interface Point {
    x: number;
    y: number;
  }
  function simplify(points: Point[], tolerance?: number, highQuality?: boolean): Point[];
  export = simplify;
}