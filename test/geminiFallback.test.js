import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
    DEFAULT_GEMINI_MODEL,
    getGeminiModelCandidates,
    withGeminiModelFallback
} from '../services/gemini.js';

test('Gemini fallback tries an available model after a transient 503', async () => {
    const originalModel = process.env.GEMINI_MODEL;
    delete process.env.GEMINI_MODEL;
    const calls = [];

    try {
        const result = await withGeminiModelFallback(async (model) => {
            calls.push(model);
            if (calls.length === 1) {
                throw Object.assign(new Error('high demand'), { status: 503 });
            }
            return 'response';
        });

        assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.1-flash-lite');
        assert.equal(result, 'response');
        assert.deepEqual(calls, ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest']);
    } finally {
        if (originalModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = originalModel;
    }
});

test('Gemini fallback includes configured model first and deduplicates defaults', () => {
    const originalModel = process.env.GEMINI_MODEL;
    process.env.GEMINI_MODEL = 'custom-gemini-model';

    try {
        assert.deepEqual(getGeminiModelCandidates(), [
            'custom-gemini-model',
            'gemini-3.1-flash-lite',
            'gemini-flash-lite-latest'
        ]);
    } finally {
        if (originalModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = originalModel;
    }
});

test('Gemini fallback does not retry non-transient request errors', async () => {
    const originalModel = process.env.GEMINI_MODEL;
    delete process.env.GEMINI_MODEL;
    const calls = [];

    try {
        await assert.rejects(
            withGeminiModelFallback(async (model) => {
                calls.push(model);
                throw Object.assign(new Error('Invalid request'), { status: 400 });
            }),
            /Invalid request/
        );
        assert.deepEqual(calls, ['gemini-3.1-flash-lite']);
    } finally {
        if (originalModel === undefined) delete process.env.GEMINI_MODEL;
        else process.env.GEMINI_MODEL = originalModel;
    }
});
