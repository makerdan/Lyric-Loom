import { Router, type IRouter } from "express";
import healthRouter from "./health";
import termsRouter from "./terms";
import userTermsRouter from "./user-terms";
import knowledgeRouter from "./knowledge";
import chatRouter from "./chat";
import helpRouter from "./help";
import settingsRouter from "./settings";

const router: IRouter = Router();

router.use(healthRouter);
router.use(termsRouter);
router.use(userTermsRouter);
router.use(knowledgeRouter);
router.use(chatRouter);
router.use(helpRouter);
router.use(settingsRouter);

export default router;
