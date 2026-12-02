export function checkExistingRelease(
  release: { tag_name: string; draft: boolean; prerelease: boolean; body: string | null },
  tag: string,
  notes: string,
): void;
