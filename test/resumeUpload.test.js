import test from 'node:test';
import assert from 'node:assert/strict';

import { isSupportedResumeFile } from '../middleware/uploadMiddleware.js';

test('accepts PDF resumes with common browser MIME types', () => {
    for (const mimetype of ['application/pdf', 'application/x-pdf', 'application/octet-stream', 'application/force-download']) {
        assert.equal(isSupportedResumeFile({
            originalname: 'resume.pdf',
            mimetype
        }), true);
    }
});

test('rejects files that are not PDF or DOCX resumes', () => {
    assert.equal(isSupportedResumeFile({
        originalname: 'resume.txt',
        mimetype: 'text/plain'
    }), false);
});

test('accepts DOCX resumes with common browser MIME types', () => {
    for (const mimetype of [
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/octet-stream',
        'application/zip'
    ]) {
        assert.equal(isSupportedResumeFile({
            originalname: 'resume.docx',
            mimetype
        }), true);
    }
});
