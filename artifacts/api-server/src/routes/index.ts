import { Router, type IRouter } from "express";
import faceGateRouter from "./face-gate";
import healthRouter from "./health";

const router: IRouter = Router();

router.use(healthRouter);
router.use(faceGateRouter);

export default router;
