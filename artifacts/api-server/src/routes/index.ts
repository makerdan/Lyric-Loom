import { Router, type IRouter } from "express";
import healthRouter from "./health";
import termsRouter from "./terms";
import userTermsRouter from "./user-terms";
import knowledgeRouter from "./knowledge";
import chatRouter from "./chat";
import helpRouter from "./help";
import settingsRouter from "./settings";
import songsRouter from "./songs";
import foldersRouter from "./folders";
import trashRouter from "./trash";
import deconstructorRouter from "./deconstructor";
import rhymesmithRouter from "./rhymesmith";
import variantForgeRouter from "./variant-forge";
import evolveRouter from "./evolve";
import overviewRouter from "./overview";
import styleDiscoveryRouter from "./style-discovery";

const router: IRouter = Router();

router.use(healthRouter);
router.use(termsRouter);
router.use(userTermsRouter);
router.use(knowledgeRouter);
router.use(chatRouter);
router.use(helpRouter);
router.use(settingsRouter);
router.use(songsRouter);
router.use(foldersRouter);
router.use(trashRouter);
router.use(deconstructorRouter);
router.use(rhymesmithRouter);
router.use(variantForgeRouter);
router.use(evolveRouter);
router.use(overviewRouter);
router.use(styleDiscoveryRouter);

export default router;
