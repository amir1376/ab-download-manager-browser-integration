/*
 * File type matching for auto-captured downloads.
 * Configured extensions may contain * to match any run of characters.
 */

// "zip", "*.zip" and ".zip" should all match the same extension.
function normalizePattern(pattern: string): string {
    const normalized = pattern.trim().toLowerCase()
    if (normalized.startsWith("*.")) {
        return normalized.slice(2)
    }
    if (normalized.startsWith(".")) {
        return normalized.slice(1)
    }
    return normalized
}

// * matches any number of characters; everything else is literal.
function matchesWildcard(pattern: string, value: string): boolean {
    let patternIndex = 0
    let valueIndex = 0
    let starIndex = -1
    let nextValueIndex = 0

    while (valueIndex < value.length) {
        if (pattern[patternIndex] === "*") {
            starIndex = patternIndex
            nextValueIndex = valueIndex
            patternIndex++
        } else if (pattern[patternIndex] === value[valueIndex]) {
            patternIndex++
            valueIndex++
        } else if (starIndex >= 0) {
            patternIndex = starIndex + 1
            nextValueIndex++
            valueIndex = nextValueIndex
        } else {
            return false
        }
    }

    while (pattern[patternIndex] === "*") {
        patternIndex++
    }
    return patternIndex === pattern.length
}

/**
 * Returns true if the file extension matches any of the configured patterns.
 * Blank patterns are ignored.
 */
export function matchesFileTypePattern(fileExtension: string, patterns: readonly string[]): boolean {
    const extension = fileExtension.toLowerCase()
    for (const pattern of patterns) {
        const normalizedPattern = normalizePattern(pattern)
        if (normalizedPattern && matchesWildcard(normalizedPattern, extension)) {
            return true
        }
    }
    return false
}
