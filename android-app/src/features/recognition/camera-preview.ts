export function previewIsMirrored(facing: 'user' | 'environment', override: boolean | null): boolean {
  return override ?? facing === 'user'
}
