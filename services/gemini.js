export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';

const FALLBACK_GEMINI_MODELS = [
    DEFAULT_GEMINI_MODEL,
    'gemini-flash-lite-latest'
];

export function getGeminiModelCandidates() {
    const configuredModel = process.env.GEMINI_MODEL?.trim();
    return [...new Set([configuredModel, ...FALLBACK_GEMINI_MODELS].filter(Boolean))];
}

function isRetryableGeminiError(error) {
    const status = Number(error?.status || error?.code);
    return [404, 429, 500, 502, 503, 504].includes(status) ||
        error?.name === 'AbortError' ||
        error?.name === 'TimeoutError' ||
        /fetch failed|high demand|temporarily unavailable|unavailable/i.test(error?.message || '');
}

export async function withGeminiModelFallback(request) {
    const models = getGeminiModelCandidates();
    let lastError;

    for (let index = 0; index < models.length; index += 1) {
        const model = models[index];
        try {
            return await request(model);
        } catch (error) {
            lastError = error;
            if (!isRetryableGeminiError(error) || index === models.length - 1) {
                throw error;
            }

            const nextModel = models[index + 1];
            const status = error?.status || error?.code;
            console.warn(`Gemini model ${model} failed${status ? ` (HTTP ${status})` : ''}; trying ${nextModel}.`);
        }
    }

    throw lastError;
}
