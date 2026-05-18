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
import lyricCoachRouter from "./lyric-coach";
import branchesRouter from "./branches";
import generationRecordsRouter from "./generation_records";
import billingRouter from "./billing";
import searchStatusRouter from "./search-status";
import autosaveRouter from "./autosave";
import storageRouter from "./storage";
import coverArtRouter from "./cover-art";
import styleRefactorRouter from "./style-refactor";
import searchRouter from "./search";
import searchAnalyticsRouter from "./search-analytics";
import crashLogRouter from "./crash-log";
import localRhymesRouter from "./local-rhymes";
import indexerRouter from "./indexer";
import costsRouter from "./costs";
import adminIndexerHealthRouter from "./admin-indexer-health";
import adminAutosaveHealthRouter from "./admin-autosave-health";
import adminOffenderCleanupHealthRouter from "./admin-offender-cleanup-health";
import adminHitsCleanupHealthRouter from "./admin-hits-cleanup-health";
import adminHitsPassLogCleanupHealthRouter from "./admin-hits-pass-log-cleanup-health";
import adminOffenderPassLogCleanupHealthRouter from "./admin-offender-pass-log-cleanup-health";
import adminSearchEvalRouter from "./admin-search-eval";
import costAlertSettingsRouter from "./cost-alert-settings";
import exportRouter from "./export";

const router: IRouter = Router();

router.use(healthRouter);
router.use(termsRouter);
// IMPORTANT: billingRouter must be mounted BEFORE any router that calls
// `router.use(requireAuth)` at the router level (e.g. chat, songs, settings,
// etc.). Otherwise Express will run those router-level middlewares for ANY
// unmatched path that reaches them — including the public `/billing/plans`
// endpoint — and reject the request with 401 before billingRouter is reached.
router.use(billingRouter);
// Public, no-auth endpoints — must be mounted BEFORE any router that calls
// router.use(requireAuth), or those middlewares will intercept unmatched paths
// and return 401 before the request reaches its intended handler.
router.use(searchStatusRouter);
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
router.use(lyricCoachRouter);
router.use(branchesRouter);
router.use(generationRecordsRouter);
router.use(autosaveRouter);
router.use(storageRouter);
router.use(coverArtRouter);
router.use(styleRefactorRouter);
router.use(searchRouter);
router.use(searchAnalyticsRouter);
router.use(crashLogRouter);
router.use(localRhymesRouter);
router.use(indexerRouter);
router.use(costsRouter);
router.use(adminIndexerHealthRouter);
router.use(adminAutosaveHealthRouter);
router.use(adminOffenderCleanupHealthRouter);
router.use(adminHitsCleanupHealthRouter);
router.use(adminHitsPassLogCleanupHealthRouter);
router.use(adminOffenderPassLogCleanupHealthRouter);
router.use(adminSearchEvalRouter);
router.use(costAlertSettingsRouter);
router.use(exportRouter);

export default router;
