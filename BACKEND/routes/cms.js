import express from 'express';
import * as cmsController from '../controllers/cms.controller.js';

const router = express.Router();

router.get('/', cmsController.getAllContent);
router.get('/:key', cmsController.getOneContent);

export default router;
