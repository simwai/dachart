export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function mean(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return undefined
  }
  return sum(values) / values.length
}
