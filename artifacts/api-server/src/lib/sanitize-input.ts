const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions?/gi,
  /disregard\s+(all\s+)?previous\s+instructions?/gi,
  /forget\s+(all\s+)?previous\s+instructions?/gi,
  /you\s+are\s+now\s+(?:a|an)\s+/gi,
  /act\s+as\s+(?:a|an)\s+/gi,
  /pretend\s+(you\s+are|to\s+be)\s+/gi,
  /new\s+instructions?:/gi,
  /system\s+prompt:/gi,
  /\[system\]/gi,
  /<<<[\s\S]*?>>>/g,
  /```\s*system[\s\S]*?```/gi,
  /\{\{[\s\S]*?\}\}/g,
];

export function sanitizeUserInput(text: string): string {
  let sanitized = text;
  for (const pattern of INJECTION_PATTERNS) {
    sanitized = sanitized.replace(pattern, "");
  }
  return sanitized;
}
