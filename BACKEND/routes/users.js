import { Router } from 'express';

const router = Router();

router.get('/', function (req, res) {
  res.send('respond with a resource');
});

export default router;
