import multer from 'multer';
import { extname } from 'node:path';

export function isSupportedResumeFile(file) {
    const extension = extname(file?.originalname || '').toLowerCase();

    if (extension === '.pdf') {
        return true;
    }

    if (extension === '.docx') {
        return true;
    }

    return false;
}

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (isSupportedResumeFile(file)) {
            return cb(null, true);
        }

        return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
    }
});

export default upload;
