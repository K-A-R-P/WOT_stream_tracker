/** Ті самі іскри, що й у банері досягнення. */
export interface Spark {
  dx: number;
  dy: number;
  delay: number;
  size: number;
}

export const SPARKS: Spark[] = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2 + (i % 2 ? 0.2 : 0);
  const dist = 90 + (i % 5) * 28;
  return {
    dx: Math.round(Math.cos(angle) * dist),
    dy: Math.round(Math.sin(angle) * dist * 0.6),
    delay: (i % 7) * 45,
    size: 3 + (i % 3),
  };
});
