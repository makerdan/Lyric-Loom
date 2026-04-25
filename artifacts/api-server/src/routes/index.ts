import { Router, type IRouter } from "express";
import healthRouter from "./health";
import termsRouter from "./terms";
import knowledgeRouter from "./knowledge";
import chatRouter from "./chat";

const router: IRouter = Router();

router.use(healthRouter);
router.use(termsRouter);
router.use(knowledgeRouter);
router.use(chatRouter);

export default router;
