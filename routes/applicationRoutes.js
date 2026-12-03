import express from 'express';
import {
    applyPosition,
    getApplicationDetail,
    getApplicationsPage,
    updateApplicationStatus,
    withdrawApplication
} from '../controller/applicationController.js';

const router = express.Router();
router.get('/', getApplicationsPage);
router.get('/view/:id', getApplicationDetail);
router.post('/api/apply', applyPosition);
router.patch('/api/:id/status', updateApplicationStatus);
router.delete('/api/:id', withdrawApplication);

export default router;