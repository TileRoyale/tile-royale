import express from "express";
import cors from "cors";
import compression from "compression";
import { createServer } from "http";
import { Server, matchMaker } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { monitor } from "@colyseus/monitor";
import { TileRoyaleRoom } from "./rooms/TileRoyaleRoom";
import { GauntletRoom } from "./rooms/GauntletRoom";
import { initDb, getRankingsWeekly, getRankingsAllTime, getPlayerStats, getDbStatus, getGlobalStats, getWorldRecords, getPlayerPercentiles, findPlayerByTag, sendFriendRequest, respondFriendRequest, getFriends, getFriendRequests, getFriendsLeaderboard, getFriendshipStatus, getFavoriteMode, updatePlayerProgress, getPlayerAchievements, getNews, getLatestNews, createNewsPost, deleteNewsPost, upsertPlayer, writeGameResult, query, getPlayerNotifications, markNotificationRead, claimNotificationReward, createPlayerNotification, savePlayerData, loadPlayerData, upsertPushToken, getPushTokenCount, getPlayerPushToken, checkAndRecordPromoRedemption, getPromoStats, getTrustedDiamonds, setTrustedDiamonds, addTrustedDiamonds, getKothWeeklyLeaderboard, getKothDailyStats, claimKothDailyReward, claimKothWeeklyPrize, recordPurchaseReceipt, getPurchaseReceipt, getProcessedTokens, recordPAPurchaseReceipt, getPAPurchaseReceipt, getPurchaseSpendStats, upsertPracticeScore, getPracticeLeaderboard, createRingGrant, validateRingGrant, createRingTrade, acceptRingTrade, cancelRingTrade, upsertSoloScore, getSoloLeaderboard, getGauntletMMR, getGauntletLeaderboard, claimGauntletWeeklyReward, recordDailyLoginClaim, recordMissionClaim, getAndValidateModeRewardClaim, getModeRewardPercentile, deletePlayerData, resetAllPlayerData, recordTrophyMilestoneClaim, recordAchievementUnlock, hasAchievementUnlock, checkAdRewardCooldown, recordAdRewardClaim, recordOfflineRewardClaim, getPlayerLastSeen, recordDcClaim, recordDiamondSpend, getMissionServerCount, recordSurpriseGrant, recordLevelUpClaim, recordSoloLevelClaim, getPlayerGameStats, recordTicketEvent, recordDcSwap, recordKothFastestClaim, recordSoloMilestoneClaim, savePASave, savePASaveConditional, loadPASave, readPASave, loadPASaveHistory, deletePAAccountData, checkAndRecordPARedeem, checkAndRecordPARedeemCapped, exportAllPASaves, getPAVerifiedProductIds, getPARemoteConfig, setPARemoteConfig, getPAPurchaseReceiptFull, isPAVoidedPurchaseProcessed, recordPAVoidedPurchase,
  getCEActivePlayerCount, getCEContribution, upsertCEContribution, getCECommunityTotal, getCELeaderboard,
  getCEClaimedMilestones, hasCEMilestoneClaim, recordCEMilestoneClaim,
  hasCELbClaim, recordCELbClaim, getCEPlayerPercentile,
  getCELbGrant, createOrGetCELbGrant, ackCELbGrant, getCEUnackedGrants,
  getCEArchivedEventsInWindow,
  archiveCEEvent, getCEArchivedEvent, upsertCEArchivedEvent,
  loadEiSave, saveEiSave,
  upsertEiLbScore, getEiLeaderboard, getEiLbScore, hasEiLbClaim, recordEiLbClaim, deleteEiLbEntries, deleteEiLbEntriesByName,
  popPACorrections, setPACorrections, peekPACorrections,
  getPool, getAciGoalComplete, setAciGoalComplete, getActiveAciCompetition, createAciCompetition,
  getAciResult, getAciLeaderboard, getAciParticipantCount,
  recordAciRewardClaim, getAciPlayerRank, getAciRewardClaim, ackAciRewardClaim,
  openAciBottle, redeemAciBottleCode, recordBottleFind, getSharedBottleCodeCount, reportAciCasts, getAciCastCount,
  getPlayerDropOverrides, setPlayerDropOverrides,
  getAciCompetitionNameIndex, recordAciTrophy, getAciTrophies, logDepthlightDrop,
  isAciWinnerCooldown,
  ACI_MONTHLY_BEST_DAYS, ACI_MONTHLY_DIAMONDS, syncAciCooldownsForRange, getAciMonthlyStandings,
  isAciMonthFinalized, finalizeAciMonth, getAciMonthlyWinners, getAciMonthlyUnackedGrants, ackAciMonthlyGrant } from "./db";
import * as firebaseAdmin from "firebase-admin";
import { ACI_ISLAND_FISH, ACI_MAX_WEIGHT_MG, ACI_NEW_FIRST_ANDROID, ACI_NEW_FIRST_IOS, ACI_RULES_2, aciMinVersion, aciNewReady, aciPlan, aciPlanActive, aciRulesOf, aciScoreError } from "./aciIsland";
import { PA_CC_MYTHIC_ITEMS, PA_CC_MYTHIC_ZONES, paCcMythicRouteCfg, paCcMythicMeanMs, paCcMythicClaim, paCcMythicNormCfg, paCcMythicRoutePeriods, paCcMythicEligibleRoutes, paCcMythicSettledAt } from "./paMythic";
import { PA_MYTHIC_COOLDOWN_MS, PA_MYTHIC_ZONES, paFortuneRaw, paMythicActiveZones, paMythicAdvance, paMythicCanClaim, paMythicResolvePendingZone, paMythicAncientSignalsMult, paMythicEligibleElapsed, paMythicMeanDays, paMythicPick, paMythicTarget } from "./paMythic";
import { publishCanvasBobber, lookupCanvasBobber, canvasLookupAllowed } from "./paCanvasBobber";
import { getAciRewardBracket } from "./aciRanking";
import { paHiveSeasonBought, paHiveSeasonFrom, PA_FROZEN_HIVE_LIMIT } from "./paFrozenHive";
import { paCorrectionsHaveHives, paMergeHiveCorrections, paRedeemMinBuild, paSplitHiveCorrections, PA_FROZEN_HIVE_MIN_BUILD } from "./paFrozenHive";
import { eiLbPercentile, eiLbReward, eiCanSubmit, eiCanClaim, EI_EVENT_WINDOWS } from "./eiRanking";
import { readFileSync } from "fs";
import path from "path";
// Environment/SignedDataVerifier are lazy-loaded (see _appleVerifierLib() near their first use,
// around the PA IAP section) — only the TYPE is imported statically here, which TypeScript erases
// completely at compile time (no runtime require(), unlike a value import).
import type { JWSTransactionDecodedPayload, SignedDataVerifier } from "@apple/app-store-server-library";
// Moved up from its original position further down this file (was right before its first use,
// around where the old /admin/analytics routes are registered). TypeScript compiles `import` to a
// `require()` call AT THE SOURCE POSITION it appears (not hoisted to the top, unlike native ES
// modules) when targeting CommonJS — so a route registered earlier in the file that references
// one of these named imports (e.g. paAdminMiddleware) would read it before the require() ran,
// throwing "ReferenceError: Cannot access 'paAnalytics_1' before initialization" at startup and
// crashing the whole server before it ever starts listening (caused a real production incident:
// the process never passed Railway's healthcheck and every deploy silently failed to roll out).
import {
  adminMiddleware       as paAdminMiddleware,
  adminBrowserMiddleware as paAdminBrowserMiddleware,
  serveAdminLogin,
  handleAdminLogin,
  handleAdminLogout,
  handleAnalyticsProgress,
  handleAdminSummary,
  handleAdminPlayers,
  handleAdminPlayerDetail,
  handleAdminFunnel,
  handleAdminZones,
  handleAdminVersions,
  handleAdminCohorts,
  handleAdminGrowth,
  handleAdminGrowthHourly,
  handleAdminDataQuality,
  handleAdminAutoclickers,
  handleAdminExportCsv,
  handleAdminExportMilestonesCsv,
  serveAdminDashboard,
  createAnalyticsTables,
  isAutoClickerToday,
} from './paAnalytics';

// Server-side mirror of the solo level gem rewards (levels with no reward = 0).
// Rewards only exist at every 10th level; pattern: 50 at most, 200 at x50, 400 at x100, 600 at Lv1000.
const SOLO_GEM_REWARDS: Record<number, number> = {
  10:50,20:50,30:50,40:50,50:200,60:50,70:50,80:50,90:50,100:400,
  110:50,120:50,130:50,140:50,150:200,160:50,170:50,180:50,190:50,200:400,
  210:50,220:50,230:50,240:50,250:200,260:50,270:50,280:50,290:50,300:400,
  310:50,320:50,330:50,340:50,350:200,360:50,370:50,380:50,390:50,400:400,
  410:50,420:50,430:50,440:50,450:200,460:50,470:50,480:50,490:50,500:400,
  510:50,520:50,530:50,540:50,550:200,560:50,570:50,580:50,590:50,600:400,
  610:50,620:50,630:50,640:50,650:200,660:50,670:50,680:50,690:50,700:400,
  710:50,720:50,730:50,740:50,750:200,760:50,770:50,780:50,790:50,800:400,
  810:50,820:50,830:50,840:50,850:200,860:50,870:50,880:50,890:50,900:400,
  910:50,920:50,930:50,940:50,950:200,960:50,970:50,980:50,990:50,1000:600,
};

// ─── Firebase Cloud Messaging (TileRoyale) ────────────────────────────────────
// Set FIREBASE_SERVICE_ACCOUNT env var to the JSON content of a Firebase
// service account key (from Firebase Console → Project Settings → Service Accounts).
// When the var is absent the server runs normally but push notifications are skipped.

let _fcmReady = false;

(function initFirebase() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    console.log('[FCM] FIREBASE_SERVICE_ACCOUNT not set — push notifications disabled');
    return;
  }
  try {
    const serviceAccount = JSON.parse(raw);
    firebaseAdmin.initializeApp({
      credential: firebaseAdmin.credential.cert(serviceAccount),
    });
    _fcmReady = true;
    console.log('[FCM] ✅ Firebase Admin initialized');
  } catch(e: any) {
    console.error('[FCM] Failed to initialize Firebase Admin:', e?.message);
  }
})();

// ─── Patient Angler Firebase Auth (separate project: patient-angler-fa70f) ────
// Set PA_FIREBASE_SERVICE_ACCOUNT env var to the Patient Angler project service account.

let _paFirebaseAuth: firebaseAdmin.auth.Auth | null = null;

(function initPAFirebase() {
  const envVal = (process.env.PA_FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!envVal) {
    console.log('[PA Firebase] PA_FIREBASE_SERVICE_ACCOUNT not set — PA auth unavailable');
    return;
  }
  try {
    // Value may be raw JSON (starts with {) or base64-encoded JSON
    const raw = envVal.startsWith('{') ? envVal : Buffer.from(envVal, 'base64').toString('utf8');
    const serviceAccount = JSON.parse(raw);
    const app = firebaseAdmin.initializeApp(
      { credential: firebaseAdmin.credential.cert(serviceAccount) },
      'patient-angler'
    );
    _paFirebaseAuth = app.auth();
    console.log('[PA Firebase] ✅ Patient Angler Firebase Admin initialized');
  } catch(e: any) {
    console.error('[PA Firebase] Failed:', e?.message);
  }
})();

// Send a push notification to a single FCM token.
// Silently swips invalid/expired tokens — caller does not need to handle errors.
async function _sendFcm(token: string, title: string, body: string, data?: Record<string, string>): Promise<void> {
  if (!_fcmReady) return;
  try {
    await firebaseAdmin.messaging().send({
      token,
      notification: { title, body },
      data,
      android: { priority: 'high' },
    });
  } catch(e: any) {
    // messaging/registration-token-not-registered → stale token, ignore silently
    if (e?.errorInfo?.code !== 'messaging/registration-token-not-registered') {
      console.warn('[FCM] send error:', e?.errorInfo?.code || e?.message);
    }
  }
}

// Send a push notification to a player by their player_id.
// Looks up the FCM token from the database and fires the message.
async function sendPushToPlayer(playerId: string, title: string, body: string, data?: Record<string, string>): Promise<void> {
  if (!_fcmReady) return;
  try {
    const token = await getPlayerPushToken(playerId);
    if (!token) return;
    await _sendFcm(token, title, body, data);
  } catch(e: any) {
    console.warn('[FCM] sendPushToPlayer error:', e?.message);
  }
}

// ─── IAP Key Check ────────────────────────────────────────────────────────────
// GOOGLE_PLAY_KEY_JSON must be set in production. Without it, verifyWithGooglePlay()
// returns false and ALL new purchases are rejected with google_play_rejected.
// Restore of existing tokens (already in purchase_receipts) still works.
if (!process.env.GOOGLE_PLAY_KEY_JSON) {
  console.error('[IAP] ❌ CRITICAL: GOOGLE_PLAY_KEY_JSON is not set.');
  console.error('[IAP]    All new purchase verification will be rejected until this is configured.');
  console.error('[IAP]    Set GOOGLE_PLAY_KEY_JSON in Railway environment variables before going live.');
}

// Safety net (added 2026-10-10 after a ~1-day production outage): any single unhandled error
// anywhere in the process — a stray throw in a request handler, an unawaited rejected promise,
// a background event like the Postgres pool's own 'error' — otherwise crashes the ENTIRE server
// for every player, not just the one request that triggered it. Log and keep running instead.
// This is a last-resort net, not a substitute for fixing root causes (see db.ts's pool.on("error")
// for the actual root cause of the 2026-10-09 outage) — a process that keeps hobbling along after
// swallowing a truly corrupting error is still better than one that's simply dead for a day.
process.on("uncaughtException", (err) => {
  console.error("[FATAL-GUARD] Uncaught exception (process kept alive):", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("[FATAL-GUARD] Unhandled promise rejection (process kept alive):", reason);
});

const port   = Number(process.env.PORT   || 3000);
const region = process.env.REGION || "EU";   // EU | NA | ASIA
const app    = express();

// Bump this when releasing a client version that is required (breaks old clients)
const MIN_CLIENT_VERSION = "v1.0.22";

// Transparently compress JSON/text responses larger than 1 KB. Saves Railway egress without
// changing response bodies or client behavior; WebSocket traffic is not handled by this middleware.
app.use(compression({ threshold: 1024 }));
app.use(cors({ origin: '*' }));
// 8 MB (owner 2026-11-07): Rakados' cloud save passed 2 MB on 2026-10-31 and every save after that
// was rejected with PayloadTooLargeError. The route-level 500kb limits on /pa/save(-v2) never apply,
// because this global parser has already read the body.
app.use(express.json({ limit: '8mb' }));

// Privacy Policy page
app.get("/privacy", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Tile Royale – Privacy Policy</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 720px; margin: 40px auto; padding: 0 20px; color: #222; line-height: 1.7; }
  h1 { font-size: 28px; } h2 { font-size: 18px; margin-top: 32px; }
  p, li { font-size: 15px; } ul { padding-left: 20px; }
  footer { margin-top: 48px; font-size: 13px; color: #888; }
</style>
</head>
<body>
<h1>Privacy Policy — Tile Royale</h1>
<p><strong>Last updated: June 2, 2026</strong></p>
<p>Tile Royale ("the Game") is developed and operated by Timo Jakimainen. This Privacy Policy explains what data we collect, why we collect it, and how we use it.</p>

<h2>1. Data We Collect</h2>
<ul>
  <li><strong>Player ID</strong> – A randomly generated anonymous identifier (UUID) created on first launch. No account registration or login is required.</li>
  <li><strong>Player name and avatar</strong> – The display name and emoji avatar you choose in-game.</li>
  <li><strong>Game statistics</strong> – Match results, placements, tiles tapped, reaction times, wins, and similar gameplay data.</li>
  <li><strong>Game save data</strong> – Your progress, currency, owned items, skins, and settings.</li>
  <li><strong>Purchase records</strong> – A record of in-app purchases made through Google Play Billing, including product ID and purchase token. We do not store payment card details.</li>
  <li><strong>Device and ad data</strong> – Google AdMob may collect advertising identifiers and usage data to serve ads. See the <a href="https://policies.google.com/privacy">Google Privacy Policy</a> for details.</li>
  <li><strong>Push notification token</strong> – If you grant notification permission, an FCM token is stored to deliver game notifications.</li>
</ul>

<h2>2. How We Use Your Data</h2>
<ul>
  <li>To run the multiplayer game and display leaderboards and player profiles.</li>
  <li>To save and restore your game progress across devices.</li>
  <li>To verify in-app purchases and prevent fraud.</li>
  <li>To send optional push notifications about game events.</li>
  <li>To display advertisements via Google AdMob.</li>
</ul>

<h2>3. Data Storage</h2>
<p>Game data is stored on a secure server hosted on Railway (railway.app) in the European Union. Data is retained for as long as your account is active. You may request deletion by contacting us.</p>

<h2>4. Data Sharing</h2>
<p>We do not sell your data. We share data only with the following service providers necessary to operate the Game:</p>
<ul>
  <li><strong>Google Play Billing</strong> – for processing in-app purchases.</li>
  <li><strong>Google AdMob</strong> – for displaying advertisements.</li>
  <li><strong>Firebase Cloud Messaging</strong> – for push notifications.</li>
  <li><strong>Railway</strong> – for server hosting and database storage.</li>
</ul>

<h2>5. Children's Privacy</h2>
<p>Tile Royale is not directed at children under 13. We do not knowingly collect personal data from children under 13. If you believe a child has provided us data, please contact us and we will delete it.</p>

<h2>6. Your Rights</h2>
<p>You may request access to, correction of, or deletion of your data at any time by contacting us. Because the Game uses an anonymous Player ID, please include the Player ID shown in your in-game profile when making a request.</p>

<h2>7. Contact</h2>
<p>Email: <a href="mailto:tileroyalegame@gmail.com">tileroyalegame@gmail.com</a></p>

<h2>8. Changes to This Policy</h2>
<p>We may update this policy from time to time. The latest version is always available at this URL.</p>

<footer>© 2026 Henly Games · Tile Royale</footer>
</body>
</html>`);
});

// Data deletion request page
app.get("/delete-data", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Tile Royale – Data Deletion Request</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 680px; margin: 40px auto; padding: 0 20px; color: #222; line-height: 1.7; }
  h1 { font-size: 26px; } h2 { font-size: 18px; margin-top: 28px; }
  p, li { font-size: 15px; } ul { padding-left: 20px; }
  .step { background: #f5f5f5; border-radius: 8px; padding: 16px 20px; margin: 16px 0; }
  .step strong { display: block; margin-bottom: 4px; }
  a { color: #1a73e8; }
  footer { margin-top: 48px; font-size: 13px; color: #888; }
</style>
</head>
<body>
<h1>Tile Royale — Data Deletion Request</h1>
<p>You can request deletion of all your Tile Royale data at any time. We will process your request within 30 days.</p>

<h2>How to request deletion</h2>

<div class="step">
  <strong>Step 1 — Find your Player ID</strong>
  Open Tile Royale → tap your profile icon → your Player ID is shown at the bottom of the profile screen (a long code starting with letters and numbers).
</div>

<div class="step">
  <strong>Step 2 — Send an email</strong>
  Email us at <a href="mailto:tileroyalegame@gmail.com">tileroyalegame@gmail.com</a> with:<br>
  Subject: <em>Data Deletion Request</em><br>
  Body: your Player ID
</div>

<h2>What data is deleted</h2>
<ul>
  <li>Player profile (name, avatar, Player ID)</li>
  <li>Game statistics and match history</li>
  <li>Game save data (progress, currencies, items, skins)</li>
  <li>Purchase records</li>
  <li>Push notification token</li>
  <li>Friend connections and trade history</li>
</ul>

<h2>What data is retained</h2>
<ul>
  <li>Anonymised aggregate statistics (no personal identifiers) may be retained for up to 90 days for service improvement purposes.</li>
</ul>

<p>For questions, contact us at <a href="mailto:tileroyalegame@gmail.com">tileroyalegame@gmail.com</a>.</p>

<footer>© 2026 Henly Games · Tile Royale</footer>
</body>
</html>`);
});

// AdMob app-ads.txt — must be served from the developer website registered in Play Console
app.get("/app-ads.txt", (_req, res) => {
  res.type('text/plain').send([
    'google.com, pub-1687381057809117, DIRECT, f08c47fec0942fa0',
    'vungle.com, 6b09a231773d8c98a7110072, DIRECT, c107d686becd2d77',
    '',
  ].join('\n'));
});

// Health check + region info (clients ping this to measure latency)
app.get("/", (_req, res) => {
  const db = getDbStatus();
  res.json({
    status:      "ok",
    game:        "Tile Royale",
    version:     "1.4.0-wild-mp",
    region,
    timestamp:   Date.now(),
    dbAvailable: db.available,
    dbUrl:       db.urlDetected ? "SET" : "MISSING",
  });
});

// Diagnostic endpoint — shows DB connection status without exposing secrets
app.get("/debug/db", (_req, res) => {
  const db = getDbStatus();
  res.json({
    dbAvailable:  db.available,
    urlDetected:  db.urlDetected,
    error:        db.error,
    note:         db.urlDetected
      ? (db.available ? "Connected and ready" : "URL found but connection failed — see error")
      : "Add a PostgreSQL database in Railway dashboard and link it to this service",
  });
});

// Version gate — client checks this on startup
app.get("/version", (_req, res) => {
  res.json({ minClientVersion: MIN_CLIENT_VERSION });
});

// Ping endpoint — clients GET this to measure HTTP latency
app.get("/ping", (_req, res) => {
  res.json({ pong: true, region, t: Date.now() });
});

// ─── Global Rankings ──────────────────────────────────────────────────────────
// GET /rankings?period=weekly|alltime
// Returns top 50 players ranked by wins, then top3, then avg_placement.
app.get("/rankings", async (req, res) => {
  const period = (req.query.period as string) || "weekly";
  const rows = period === "alltime"
    ? await getRankingsAllTime()
    : await getRankingsWeekly();

  if (rows === null) {
    // DB unavailable — return empty list, not an error
    return res.json({ period, rankings: [], dbAvailable: false });
  }
  res.json({ period, rankings: rows, dbAvailable: true });
});

// GET /playerstats/:playerId
// Returns full stats + rank for one player UUID.
app.get("/playerstats/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || playerId.length < 10) {
    return res.status(400).json({ error: "Invalid playerId" });
  }

  const stats = await getPlayerStats(playerId);
  if (!stats) {
    return res.json({ playerId, found: false });
  }
  res.json({ playerId, found: true, ...stats });
});

// GET /globalstats — aggregate averages across all players for VS-global comparison
app.get("/globalstats", async (_req, res) => {
  const stats = await getGlobalStats();
  if (!stats) return res.json({ dbAvailable: false });
  res.json({ dbAvailable: true, ...stats });
});

// GET /worldrecords — world-best values with holder name + avatar
app.get("/worldrecords", async (_req, res) => {
  if (!getDbStatus().available) return res.json({ dbAvailable: false });
  const records = await getWorldRecords();
  res.json({ dbAvailable: true, ...records });
});

// GET /publicprofile/:playerId?viewerId=xxx
// Full public profile: stats + rank + favorite mode + world record badges + friendship status.
app.get("/publicprofile/:playerId", async (req, res) => {
  const { playerId } = req.params;
  const viewerId = (req.query.viewerId as string) || null;

  if (!playerId || playerId.length < 10) {
    return res.status(400).json({ error: "Invalid playerId" });
  }
  if (!getDbStatus().available) {
    return res.json({ found: false, dbAvailable: false });
  }

  const [stats, favoriteMode, records, friendshipStatus] = await Promise.all([
    getPlayerStats(playerId),
    getFavoriteMode(playerId),
    getWorldRecords(),
    viewerId && viewerId !== playerId ? getFriendshipStatus(viewerId, playerId) : Promise.resolve(viewerId === playerId ? 'self' : 'none'),
  ]);

  if (!stats) return res.json({ found: false });

  // Determine world record badges
  const world_record_badges: string[] = [];
  if (records.fastest_reaction_player_id  === playerId) world_record_badges.push('fastest_reaction');
  if (records.most_wins_player_id         === playerId) world_record_badges.push('most_wins');
  if (records.longest_win_streak_player_id=== playerId) world_record_badges.push('longest_win_streak');
  if (records.most_tiles_tapped_player_id === playerId) world_record_badges.push('most_tiles_tapped');
  if (records.most_weekly_wins_player_id  === playerId) world_record_badges.push('weekly_champion');

  res.json({
    found:                true,
    player_id:            stats.player_id,
    player_tag:           stats.player_tag,
    player_name:          stats.player_name,
    avatar:               stats.avatar,
    weekly_rank:          stats.weekly_rank,
    alltime_rank:         stats.rank,
    games:                stats.games,
    wins:                 stats.wins,
    win_rate:             stats.win_rate,
    avg_placement:        stats.avg_placement,
    best_win_streak:      stats.best_win_streak,
    fastest_reaction_ms:  stats.fastest_reaction_ms,
    total_tiles_tapped:   stats.total_tiles_tapped,
    favorite_mode:        favoriteMode,
    world_record_badges,
    trophy_points:        stats.trophy_points,
    achievement_count:    stats.achievement_count,
    achievement_total:    stats.achievement_total,
    created_at:           stats.created_at,
    last_seen_at:         stats.last_seen_at,
    friendship_status:    friendshipStatus,
  });
});

// POST /friends/add — add friend by player_id (used by public profile overlay)
app.post("/friends/add", async (req, res) => {
  const { requesterId, targetId } = req.body;
  if (!requesterId || !targetId) return res.json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available)  return res.json({ ok: false, error: 'db_unavailable' });
  const status = await sendFriendRequest(requesterId, targetId);
  res.json({ ok: status === 'sent', status });
});

// POST /playerprogress — lightweight sync of trophy points + achievement summary + diamonds from client
app.post("/playerprogress", async (req, res) => {
  const { playerId, trophy_points, achievement_count, achievement_total, diamonds, achievement_ids } = req.body;
  if (!playerId || playerId.length < 10) return res.json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available)          return res.json({ ok: false, error: 'db_unavailable' });

  const pts   = Math.max(0, Math.min(Number(trophy_points)     || 0, 99999));
  const count = Math.max(0, Math.min(Number(achievement_count) || 0, 9999));
  const total = Math.max(1, Math.min(Number(achievement_total) || 108, 9999));
  const gems  = Math.max(0, Math.min(Number(diamonds)          || 0, 9999999));
  const ids   = Array.isArray(achievement_ids)
    ? achievement_ids.filter((x: any) => typeof x === 'string').slice(0, 200)
    : undefined;

  await updatePlayerProgress(playerId, pts, count, total, gems, ids);
  res.json({ ok: true });
});

// GET /player/achievements/:playerId — returns server-stored achievement ID list
app.get("/player/achievements/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ ok: false, achievement_ids: [] });
  const ids = await getPlayerAchievements(playerId);
  res.json({ ok: true, achievement_ids: ids });
});

// GET /playerpercentiles/:playerId — per-stat percentile vs all players
app.get("/playerpercentiles/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!getDbStatus().available) return res.json({ dbAvailable: false, found: false });
  const pcts = await getPlayerPercentiles(playerId);
  if (!pcts) return res.json({ dbAvailable: true, found: false });
  res.json({ dbAvailable: true, found: true, ...pcts });
});

// ─── News & Announcements ─────────────────────────────────────────────────────

// GET /news — latest 20 active posts (pinned first)
app.get("/news", async (_req, res) => {
  if (!getDbStatus().available) return res.json({ posts: [], dbAvailable: false });
  const posts = await getNews();
  res.json({ posts, dbAvailable: true });
});

// GET /news/latest — single newest active post (for startup popup check)
app.get("/news/latest", async (_req, res) => {
  if (!getDbStatus().available) return res.json({ post: null, dbAvailable: false });
  const post = await getLatestNews();
  res.json({ post: post ?? null, dbAvailable: true });
});

// Admin middleware — checks X-Admin-Key header against ADMIN_KEY env var
function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const key = process.env.ADMIN_KEY;
  if (!key)                          return res.status(503).json({ error: 'admin_not_configured' });
  if (req.headers['x-admin-key'] !== key) return res.status(401).json({ error: 'unauthorized' });
  next();
}

// POST /admin/news — create a news post
// Body: { title, body, type?, image_url?, expires_at?, pinned? }
app.post("/admin/news", requireAdmin, async (req, res) => {
  const { title, body, type = 'news', image_url = null, expires_at = null, pinned = false } = req.body;
  if (!title || !body) return res.status(400).json({ error: 'title and body are required' });
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });
  const post = await createNewsPost(title, body, type, image_url, expires_at, !!pinned);
  if (!post) return res.status(500).json({ error: 'insert failed' });
  res.status(201).json({ ok: true, post });
});

// DELETE /admin/news/:id — remove a post
app.delete("/admin/news/:id", requireAdmin, async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) return res.status(400).json({ error: 'invalid id' });
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });
  const deleted = await deleteNewsPost(id);
  res.json({ ok: deleted });
});

// ─── Friends System ──────────────────────────────────────────────────────────

// POST /friends/request  { requesterId, targetTag }
app.post("/friends/request", async (req, res) => {
  const { requesterId, targetTag } = req.body;
  if (!requesterId || targetTag == null) return res.json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available)          return res.json({ ok: false, error: 'db_unavailable' });

  const tag = parseInt(String(targetTag).replace('#', ''), 10);
  if (isNaN(tag) || tag < 1000 || tag > 9999) return res.json({ ok: false, status: 'invalid_tag' });

  const target = await findPlayerByTag(tag);
  if (!target) return res.json({ ok: false, status: 'not_found' });

  const status = await sendFriendRequest(requesterId, target.player_id);
  if (status === 'sent') {
    const requesterStats = await getPlayerStats(requesterId);
    const requesterName  = requesterStats?.player_name || 'A player';
    createPlayerNotification(
      target.player_id,
      '👋 Friend Request',
      `${requesterName} wants to be your friend!`,
      'friend', null, null
    ).catch(() => {});
    sendPushToPlayer(target.player_id, '👋 Friend Request', `${requesterName} wants to be your friend!`).catch(() => {});
  }
  res.json({ ok: status === 'sent', status, targetName: target.player_name, targetTag: target.player_tag });
});

// POST /friends/respond  { targetId, requesterId, action: 'accept'|'decline' }
app.post("/friends/respond", async (req, res) => {
  const { targetId, requesterId, action } = req.body;
  if (!targetId || !requesterId || !['accept','decline'].includes(action))
    return res.json({ ok: false, error: 'invalid_params' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });
  const ok = await respondFriendRequest(targetId, requesterId, action as 'accept' | 'decline');

  if (ok && action === 'accept') {
    const REFERRAL_REWARD = 100;
    const [targetStats, requesterStats] = await Promise.all([
      getPlayerStats(targetId),
      getPlayerStats(requesterId),
    ]);
    const targetName    = targetStats?.player_name    || 'A player';
    const requesterName = requesterStats?.player_name || 'A player';

    // Reward the requester (sent the request)
    createPlayerNotification(
      requesterId,
      '🤝 Friend Added!',
      `${targetName} accepted your friend request. Claim your referral reward!`,
      'friend',
      'diamonds',
      REFERRAL_REWARD
    ).catch(() => {});
    sendPushToPlayer(requesterId, '🤝 Friend Added!', `${targetName} accepted your friend request. You earned 💎 ${REFERRAL_REWARD}!`).catch(() => {});

    // Reward the accepter
    createPlayerNotification(
      targetId,
      '🤝 New Friend!',
      `You and ${requesterName} are now friends. Claim your reward!`,
      'friend',
      'diamonds',
      REFERRAL_REWARD
    ).catch(() => {});
    sendPushToPlayer(targetId, '🤝 New Friend!', `You and ${requesterName} are now friends. You earned 💎 ${REFERRAL_REWARD}!`).catch(() => {});
  }

  res.json({ ok });
});

// IMPORTANT: /friends/requests/:id must be declared BEFORE /friends/:id to avoid route conflict
// GET /friends/requests/:playerId
app.get("/friends/requests/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!getDbStatus().available) return res.json({ requests: [], dbAvailable: false });
  const requests = await getFriendRequests(playerId);
  res.json({ requests, dbAvailable: true });
});

// GET /friends/:playerId/leaderboard?period=weekly|alltime
app.get("/friends/:playerId/leaderboard", async (req, res) => {
  const { playerId } = req.params;
  const period = req.query.period === 'weekly' ? 'weekly' : 'alltime';
  if (!getDbStatus().available) return res.json({ rankings: [], dbAvailable: false });
  const rankings = await getFriendsLeaderboard(playerId, period);
  res.json({ rankings, dbAvailable: true });
});

// GET /friends/:playerId
app.get("/friends/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!getDbStatus().available) return res.json({ friends: [], dbAvailable: false });
  const friends = await getFriends(playerId);
  res.json({ friends, dbAvailable: true });
});

// ─── Player Inbox / Notifications ────────────────────────────────────────────

// GET /notifications/:playerId — newest-first, max 50
app.get("/notifications/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || playerId.length < 10) return res.status(400).json({ error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ notifications: [], dbAvailable: false });
  const notifications = await getPlayerNotifications(playerId);
  res.json({ notifications, dbAvailable: true });
});

// POST /notifications/read  { notificationId, playerId }
app.post("/notifications/read", async (req, res) => {
  const { notificationId, playerId } = req.body;
  if (!notificationId || !playerId) return res.status(400).json({ error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });
  const ok = await markNotificationRead(Number(notificationId), String(playerId));
  res.json({ ok });
});

// POST /notifications/claim  { notificationId, playerId }
app.post("/notifications/claim", async (req, res) => {
  const { notificationId, playerId } = req.body;
  if (!notificationId || !playerId) return res.status(400).json({ error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });
  const result = await claimNotificationReward(Number(notificationId), String(playerId));
  if (!result) return res.json({ ok: false, error: 'not_claimable' });
  // Raise trusted ceiling for server-issued diamond rewards
  if (result.reward_type === 'diamonds' && result.reward_amount > 0) {
    addTrustedDiamonds(String(playerId), Number(result.reward_amount)).catch(() => {});
  }
  res.json({ success: true, reward_type: result.reward_type, reward_amount: result.reward_amount });
});

// POST /daily-login/claim  { playerId, day, claimDate }
// Idempotent: server records the claim so localStorage manipulation can't re-trigger it.
app.post("/daily-login/claim", async (req, res) => {
  const { playerId, day, claimDate } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!claimDate || !/^\d{4}-\d{2}-\d{2}$/.test(claimDate))
    return res.status(400).json({ ok: false, error: 'invalid_date' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true }); // allow offline
  const result = await recordDailyLoginClaim(playerId, claimDate, Number(day) || 1);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /missions/claim  { playerId, missionId, periodKey, missionType, target, periodStart, periodEnd }
// periodKey = ISO date (daily) or ISO week-start Monday (weekly).
// For game-based mission types the server re-counts game_results before accepting.
app.post("/missions/claim", async (req, res) => {
  const { playerId, missionId, periodKey, missionType, target, periodStart, periodEnd } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!missionId || !periodKey) return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true }); // allow offline

  // Server-side progress re-validation for game-based missions
  if (missionType && target && periodStart && periodEnd) {
    const serverCount = await getMissionServerCount(
      String(playerId), String(missionType), String(periodStart), String(periodEnd)
    );
    // serverCount === -1 → type not server-validatable (xp, tickets) → allow through
    // serverCount === 0  → no DB rows for this period (e.g. all games were bot games before
    //                      bot results were recorded) → trust client, allow through
    // serverCount > 0    → server has real data → validate strictly
    if (serverCount > 0 && serverCount < Number(target)) {
      return res.json({ ok: false, error: 'not_completed' });
    }
  }

  const result = await recordMissionClaim(playerId, String(missionId), String(periodKey));
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /trophyroad/claim  { playerId, milestonePts }
// Server-side idempotency for Trophy Road milestone rewards.
app.post("/trophyroad/claim", async (req, res) => {
  const { playerId, milestonePts } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (milestonePts === undefined || milestonePts === null)
    return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  const result = await recordTrophyMilestoneClaim(String(playerId), Number(milestonePts));
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /achievements/unlock  { playerId, achievementId }
// Server-side idempotency for achievement rewards — blocks re-unlock after save wipe.
// For game-stat-based achievements the server re-validates from game_results before recording.
app.post("/achievements/unlock", async (req, res) => {
  const { playerId, achievementId } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!achievementId) return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });

  // Precondition map: achievementId → { stat, goal } for stats we can verify from game_results.
  // Stats not in this map (totalTaps, totalDiamonds, solo, winStreak, etc.) pass through — they
  // are harder to validate server-side and grant low-value rewards.
  const ACH_PRECONDITIONS: Record<string, { stat: 'wins'|'games'|'top3'|'top5'|'rushWins'|'buckshotWins'|'buckshotGames'|'wildWins'|'wildGames', goal: number }> = {
    first_blood:     { stat: 'games',        goal: 1   },
    on_fire:         { stat: 'wins',          goal: 10  },
    centurion:       { stat: 'wins',          goal: 100 },
    grand_master:    { stat: 'wins',          goal: 500 },
    survivor:        { stat: 'top5',          goal: 1   },
    last_standing:   { stat: 'top3',          goal: 100 },
    true_champion:   { stat: 'top3',          goal: 1000 },
    speed_demon:     { stat: 'rushWins',      goal: 1   },
    buckshot_rookie: { stat: 'buckshotGames', goal: 5   },
    buckshot_king:   { stat: 'buckshotWins',  goal: 50  },
    wild_card:       { stat: 'wildGames',     goal: 1   },
    wild_master:     { stat: 'wildWins',      goal: 10  },
  };

  const precondition = ACH_PRECONDITIONS[String(achievementId)];
  if (precondition) {
    const stats = await getPlayerGameStats(String(playerId));
    if (stats !== null) {
      const actual = stats[precondition.stat] ?? 0;
      if (actual < precondition.goal) {
        console.warn(`[ACH] Rejected ${achievementId} for ${playerId}: need ${precondition.goal} ${precondition.stat}, have ${actual}`);
        return res.json({ ok: false, error: 'precondition_not_met' });
      }
    }
  }

  const result = await recordAchievementUnlock(String(playerId), String(achievementId));
  if (result === 'already_unlocked') return res.json({ ok: false, error: 'already_unlocked' });
  if (result === 'error')            return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /xp/levelup  { playerId, level }
// Records a level-up reward claim so it cannot be re-triggered after a save wipe.
// Client calls this when awardLevelUp() fires. Server grants nothing — client already
// applied the reward locally — this endpoint just raises the trusted-diamond ceiling
// and records the level so future saves cannot replay it.
app.post("/xp/levelup", async (req, res) => {
  const { playerId, level } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  const lvl = Number(level);
  if (!lvl || lvl < 2 || lvl > 500) return res.status(400).json({ ok: false, error: 'invalid_level' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });

  const result = await recordLevelUpClaim(String(playerId), lvl);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });

  // Free spin per level-up — raise ceiling by a conservative amount
  await addTrustedDiamonds(String(playerId), 0).catch(() => {});
  res.json({ ok: true });
});

// POST /solo/complete  { playerId, levelNum, gemReward }
// Records a solo level completion and raises the trusted-diamond ceiling by gemReward.
// Idempotent: duplicate calls return already_claimed without re-raising the ceiling.
app.post("/solo/complete", async (req, res) => {
  const { playerId, levelNum, gemReward } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  const lvl = Number(levelNum);
  const gems = Number(gemReward);
  if (!lvl || lvl < 1 || lvl > 1000) return res.status(400).json({ ok: false, error: 'invalid_level' });
  const expectedGems = SOLO_GEM_REWARDS[lvl] ?? 0;
  if (gems !== expectedGems) return res.status(400).json({ ok: false, error: 'invalid_reward' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });

  const result = await recordSoloLevelClaim(String(playerId), lvl, gems);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });

  if (gems > 0) await addTrustedDiamonds(String(playerId), gems).catch(() => {});
  res.json({ ok: true });
});

// POST /tickets/spend  { playerId, balance }
// Fire-and-forget audit record of a ticket spend. Not authoritative (client still controls
// balance) but provides a server-side audit trail for detecting impossible ticket counts.
app.post("/tickets/spend", async (req, res) => {
  const { playerId, balance } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  await recordTicketEvent(String(playerId), -1, 'match', Number(balance) || 0).catch(() => {});
  res.json({ ok: true });
});

// POST /dc/swap  { playerId, swapDate }
// Records a daily-challenge swap (one allowed per UTC calendar day per player).
app.post("/dc/swap", async (req, res) => {
  const { playerId, swapDate } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!swapDate || !/^\d{4}-\d{2}-\d{2}$/.test(swapDate))
    return res.status(400).json({ ok: false, error: 'invalid_date' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  const result = await recordDcSwap(String(playerId), swapDate);
  if (result === 'already_swapped') return res.json({ ok: false, error: 'already_swapped' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /ads/reward/claim  { playerId }
// Server enforces 1-hour cooldown and determines the reward type.
// Returns { ok: true, rewardIndex: 0-3 } so client uses a deterministic table.
function _serverRollAdReward(): number {
  const roll = Math.random() * 100;
  if (roll < 80) return 0; // tickets ×1
  if (roll < 90) return 1; // crystal ×1
  if (roll < 97) return 2; // caltrops ×1
  return 3;                 // shadow_tile ×1
}
const AD_REWARD_TYPES = ['tickets', 'crystal', 'caltrops', 'shadow_tile'];

app.post("/ads/reward/claim", async (req, res) => {
  const { playerId } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true, rewardIndex: 0 });
  const canClaim = await checkAdRewardCooldown(String(playerId));
  if (!canClaim) return res.json({ ok: false, error: 'cooldown_active' });
  const rewardIndex = _serverRollAdReward();
  await recordAdRewardClaim(String(playerId), AD_REWARD_TYPES[rewardIndex]);
  res.json({ ok: true, rewardIndex });
});

// POST /offline-reward/claim  { playerId, claimDate, amount }
// One claim per UTC day, cross-validated against server last_seen_at.
app.post("/offline-reward/claim", async (req, res) => {
  const { playerId, claimDate, amount } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!claimDate || !/^\d{4}-\d{2}-\d{2}$/.test(claimDate))
    return res.status(400).json({ ok: false, error: 'invalid_date' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });

  // Cross-validate: server's last_seen_at must be more than 8h before now
  const lastSeen = await getPlayerLastSeen(String(playerId));
  const OFFLINE_RATE_MS = 8 * 60 * 60 * 1000;
  if (!lastSeen || (Date.now() - lastSeen.getTime()) < OFFLINE_RATE_MS)
    return res.json({ ok: false, error: 'not_eligible' });

  // Cap amount: OFFLINE_DIAMONDS=3 per 8h period, max 3 periods = 9 diamonds
  const safeAmount = Math.min(Number(amount) || 0, 9);
  const result = await recordOfflineRewardClaim(String(playerId), claimDate, safeAmount);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /dc/claim  { playerId, challengeDate, challengeId }
// Server-side idempotency for Daily Challenge claims — one per calendar date.
app.post("/dc/claim", async (req, res) => {
  const { playerId, challengeDate, challengeId } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!challengeDate || !/^\d{4}-\d{2}-\d{2}$/.test(challengeDate) || !challengeId)
    return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  const result = await recordDcClaim(String(playerId), challengeDate, String(challengeId));
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /surprise/claim  { playerId, grantDate }
// One surprise bonus per player per UTC calendar day.
// Server determines the reward deterministically (playerId + grantDate hash) and
// returns rewardIndex so the client doesn't roll its own random.
function _serverRollSurpriseReward(playerId: string, grantDate: string): number {
  const seed = playerId + grantDate;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
  return Math.abs(h) % 4;
}

app.post("/surprise/claim", async (req, res) => {
  const { playerId, grantDate } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!grantDate || !/^\d{4}-\d{2}-\d{2}$/.test(grantDate))
    return res.status(400).json({ ok: false, error: 'invalid_date' });
  const rewardIndex = _serverRollSurpriseReward(String(playerId), String(grantDate));
  if (!getDbStatus().available) return res.json({ ok: true, offline: true, rewardIndex });
  const result = await recordSurpriseGrant(String(playerId), grantDate);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true, rewardIndex });
});

// POST /diamonds/spend  { playerId, itemId, amount }
// Records the spend in the audit log. Client must call this before deducting locally.
app.post("/diamonds/spend", async (req, res) => {
  const { playerId, itemId, amount } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!itemId || !amount || Number(amount) <= 0)
    return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  const result = await recordDiamondSpend(String(playerId), String(itemId), Number(amount));
  if (result === 'error') return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true });
});

// POST /mode-rewards/claim  { playerId, mode, period, periodKey, periodStart, periodEnd }
// Validates win count from server game_results — client win count not trusted.
app.post("/mode-rewards/claim", async (req, res) => {
  const { playerId, mode, period, periodKey, periodStart, periodEnd } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!['rush','buckshot','wild'].includes(mode))
    return res.status(400).json({ ok: false, error: 'invalid_mode' });
  if (!['daily','weekly'].includes(period))
    return res.status(400).json({ ok: false, error: 'invalid_period' });
  if (!periodKey || !periodStart || !periodEnd)
    return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });

  const result = await getAndValidateModeRewardClaim(
    playerId, mode, period as 'daily'|'weekly', String(periodKey),
    String(periodStart), String(periodEnd)
  );
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'no_reward')       return res.json({ ok: false, error: 'no_reward' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true, tier: result.tier, tickets: result.tickets });
});

// GET /mode-rewards/stats?playerId=&mode=&periodStart=&periodEnd=
// Read-only percentile preview — used by the client to show the real (not claimed-yet) tier.
app.get("/mode-rewards/stats", async (req, res) => {
  const { playerId, mode, periodStart, periodEnd } = req.query;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(playerId)))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!['rush','buckshot','wild'].includes(String(mode)))
    return res.status(400).json({ ok: false, error: 'invalid_mode' });
  if (!periodStart || !periodEnd)
    return res.status(400).json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });

  const stats = await getModeRewardPercentile(String(playerId), String(mode), String(periodStart), String(periodEnd));
  if (!stats) return res.json({ ok: false, error: 'db_error' });
  res.json({ ok: true, ...stats });
});

// DELETE /admin/delete-player/:playerId — hard-delete all player data (GDPR / privacy policy)
app.delete("/admin/delete-player/:playerId", requireAdmin, async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const ok = await deletePlayerData(playerId);
  if (!ok) return res.status(500).json({ ok: false, error: 'delete_failed' });
  console.log(`[Admin] Player data deleted: ${playerId}`);
  res.json({ ok: true, playerId });
});

// POST /admin/grant-welcome-diamonds — grant 500 diamonds to all players with trusted_diamonds < 500
app.post("/admin/grant-welcome-diamonds", requireAdmin, async (_req, res) => {
  if (!getDbStatus().available) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const before = await query(`SELECT COUNT(*)::INT AS cnt FROM players WHERE trusted_diamonds IS NULL OR trusted_diamonds < 500`);
  await query(`UPDATE players SET trusted_diamonds = 500 WHERE trusted_diamonds IS NULL OR trusted_diamonds < 500`);
  const updated = before?.[0]?.cnt ?? 0;
  console.log(`[Admin] grant-welcome-diamonds: updated ${updated} players`);
  res.json({ ok: true, updated });
});

// POST /admin/reset-all-data — wipe all player data except name/avatar/tag and push tokens
// One-time use for major version resets (e.g. v1.0.0 launch).
app.post("/admin/reset-all-data", requireAdmin, async (_req, res) => {
  if (!getDbStatus().available) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  console.log('[Admin] RESET ALL PLAYER DATA initiated');
  const result = await resetAllPlayerData();
  if (!result.ok) return res.status(500).json({ ok: false, error: result.error });
  console.log('[Admin] RESET ALL PLAYER DATA complete');
  res.json({ ok: true });
});

// POST /admin/player/reset-whale — revoke whale status from a player's save blob
// Used when a whale badge was granted via refund, fraud, or fallback exploit.
app.post("/admin/player/reset-whale", requireAdmin, async (req, res) => {
  const { playerId } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  try {
    await query(
      `UPDATE player_saves
       SET save_data = jsonb_set(save_data, '{whaleBadge}', 'false'::jsonb)
       WHERE player_id = $1 AND save_data ? 'whaleBadge'`,
      [playerId]
    );
    console.log(`[Admin] Whale badge revoked for ${playerId}`);
    res.json({ ok: true, playerId });
  } catch (e: any) {
    console.error('[Admin] reset-whale error:', e?.message);
    res.status(500).json({ ok: false, error: 'db_error' });
  }
});

// POST /admin/notification — send a notification to a player
// Body: { playerId, title, body, type?, reward_type?, reward_amount? }
app.post("/admin/notification", requireAdmin, async (req, res) => {
  const { playerId, title, body, type = 'message', reward_type = null, reward_amount = null } = req.body;
  if (!playerId || !title || !body) return res.status(400).json({ error: 'playerId, title and body are required' });
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });
  const notif = await createPlayerNotification(
    String(playerId), String(title), String(body), String(type),
    reward_type ? String(reward_type) : null,
    reward_amount != null ? Number(reward_amount) : null
  );
  if (!notif) return res.status(500).json({ error: 'insert failed' });
  // Fire push notification alongside the inbox entry
  sendPushToPlayer(String(playerId), String(title), String(body)).catch(() => {});
  res.status(201).json({ ok: true, notification: notif });
});

// POST /admin/broadcast-notification — send an inbox notification + FCM push to ALL players
// Body: { title, body, type?, reward_type?, reward_amount? }
app.post("/admin/broadcast-notification", requireAdmin, async (req, res) => {
  const { title, body, type = 'message', reward_type = null, reward_amount = null } = req.body;
  if (!title || !body) return res.status(400).json({ error: 'title and body are required' });
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });

  // Get all player IDs
  const rows = await query(`SELECT player_id FROM players`);
  if (!rows) return res.status(500).json({ error: 'failed to fetch players' });

  // Bulk-insert inbox notifications
  let sent = 0;
  for (const row of rows) {
    const pid = row.player_id;
    await createPlayerNotification(
      pid, String(title), String(body), String(type),
      reward_type ? String(reward_type) : null,
      reward_amount != null ? Number(reward_amount) : null
    ).catch(() => {});
    sent++;
  }

  // Bulk FCM push — query all tokens directly
  const tokenRows = await query(`SELECT DISTINCT token FROM push_tokens`);
  let pushed = 0;
  if (tokenRows && _fcmReady) {
    for (const t of tokenRows) {
      await _sendFcm(t.token, String(title), String(body)).catch(() => {});
      pushed++;
    }
  }

  res.json({ ok: true, notified: sent, pushed });
});

// POST /admin/news/clear — delete ALL news posts (for clean slate before posting new ones)
app.delete("/admin/news/clear", requireAdmin, async (_req, res) => {
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });
  const rows = await query(`DELETE FROM news_posts RETURNING id`);
  res.json({ ok: true, deleted: rows?.length ?? 0 });
});

// DELETE /admin/notifications/broadcast — delete all inbox notifications of a given type from all players
// Body: { type } — e.g. { type: 'announcement' }
app.delete("/admin/notifications/broadcast", requireAdmin, async (req, res) => {
  const { type } = req.body;
  if (!type) return res.status(400).json({ error: 'type is required' });
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });
  const rows = await query(`DELETE FROM player_notifications WHERE type = $1 RETURNING id`, [type]);
  res.json({ ok: true, deleted: rows?.length ?? 0 });
});

// POST /report/suspicious  { playerId, reason }
// Client-submitted anti-cheat flag. Logged for review; does not auto-ban.
app.post("/report/suspicious", async (req, res) => {
  const { playerId, reason } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  const safeReason = String(reason || 'unknown').substring(0, 120);
  console.warn(`[AntiCheat] ⚠️ Suspicious player reported: ${playerId} — ${safeReason}`);
  if (getDbStatus().available) {
    await query(
      `INSERT INTO suspicious_reports (player_id, reason) VALUES ($1, $2)`,
      [playerId, safeReason]
    ).catch(() => {}); // table created lazily below
  }
  res.json({ ok: true });
});

// ─── End-to-end validation endpoint ─────────────────────────────────────────
// Inserts synthetic data, runs all queries, reports results, then cleans up.
// Safe to call repeatedly. Requires X-Admin-Key header to prevent public access.
app.get("/validate", requireAdmin, async (_req, res) => {
  const TEST_ID   = "00000000-0000-4000-a000-000000000001";
  const TEST_NAME = "_validate_player_";
  const results: Record<string, any> = {};

  if (!getDbStatus().available) {
    return res.json({ error: "DB not available" });
  }

  try {
    // ── Step 1: Player registration ──────────────────────────────────────────
    await upsertPlayer(TEST_ID, TEST_NAME, "🧪");
    const pRows = await query("SELECT * FROM players WHERE player_id = $1", [TEST_ID]);
    results.playerRegistering = pRows && pRows.length === 1 ? "YES" : "NO";
    results.playerRow = pRows?.[0] ?? null;

    // Upsert again with name change — must not create duplicate
    await upsertPlayer(TEST_ID, TEST_NAME + "_renamed", "🧪");
    const pRows2 = await query("SELECT * FROM players WHERE player_id = $1", [TEST_ID]);
    results.noDuplicateOnRename = pRows2?.length === 1 ? "YES" : "NO";

    // ── Step 2: Game result recording ────────────────────────────────────────
    // 3 games: 1st, 2nd, 3rd
    await writeGameResult(TEST_ID, 1, 30, "rush",     { tilesTapped: 25, avgReactionMs: 310, bestReactionMs: 180 });
    await writeGameResult(TEST_ID, 2, 30, "wild",     { tilesTapped: 19, avgReactionMs: 380, bestReactionMs: 220 });
    await writeGameResult(TEST_ID, 3, 30, "buckshot", { tilesTapped: 12, avgReactionMs: 420, bestReactionMs: 260 });
    const grRows = await query(
      "SELECT * FROM game_results WHERE player_id = $1 ORDER BY played_at", [TEST_ID]);
    results.matchResultsSaving = grRows && grRows.length === 3 ? "YES" : "NO";
    results.sampleRows = grRows?.slice(0,3) ?? [];

    // ── Step 3+4: Rankings + player stats ────────────────────────────────────
    const weekly  = await getRankingsWeekly();
    const alltime = await getRankingsAllTime();
    const myEntry = alltime?.find((r: any) => r.player_id === TEST_ID);

    results.weeklyRankingsWorking  = weekly  !== null ? "YES" : "NO";
    results.alltimeRankingsWorking = alltime !== null ? "YES" : "NO";
    results.rankingEntry = myEntry ?? null;

    const stats = await getPlayerStats(TEST_ID);
    results.playerStatsWorking = stats ? "YES" : "NO";
    results.playerStats = stats;

    // ── Validation checks ────────────────────────────────────────────────────
    results.checks = {
      wins:           myEntry?.wins        == 1    ? "✅" : `❌ got ${myEntry?.wins}`,
      games:          myEntry?.games       == 3    ? "✅" : `❌ got ${myEntry?.games}`,
      top3:           myEntry?.top3        == 3    ? "✅" : `❌ got ${myEntry?.top3}`,
      top5:           myEntry?.top5        == 3    ? "✅" : `❌ got ${myEntry?.top5}`,
      avgPlacement:   myEntry?.avg_placement == "2.00" ? "✅" : `❌ got ${myEntry?.avg_placement}`,
      winRate:        myEntry?.win_rate    == "33.3" ? "✅" : `❌ got ${myEntry?.win_rate}`,
      tilesTapped:    stats?.total_tiles_tapped == 56 ? "✅" : `❌ got ${stats?.total_tiles_tapped}`,
      fastestReaction:stats?.fastest_reaction_ms == 180 ? "✅" : `❌ got ${stats?.fastest_reaction_ms}`,
      bestStreak:     stats?.best_win_streak == 1  ? "✅" : `❌ got ${stats?.best_win_streak}`,
      rank:           stats?.rank != null          ? "✅" : "❌ missing",
      weeklyRank:     stats?.weekly_rank != null   ? "✅" : "❌ missing",
    };

  } catch (e: any) {
    results.error = e?.message ?? String(e);
  } finally {
    // ── Cleanup — remove test data ────────────────────────────────────────────
    await query("DELETE FROM game_results WHERE player_id = $1", [TEST_ID]);
    await query("DELETE FROM players     WHERE player_id = $1", [TEST_ID]);
    results.cleaned = true;
  }

  const allOk = Object.values(results.checks ?? {}).every(v => String(v).startsWith("✅"));
  results.READY_FOR_PHASE_2 = allOk ? "YES" : "NO — see checks";

  res.json(results);
});

// ─── Promo Codes (server-side only — never sent to client) ────────────────────

const PROMO_CODES: Record<string, {
  diamonds?: number;
  items?: Record<string, number>;
  skins?: string[];
  action?: string;
  desc: string;
  maxUses: number;
  expires?: string;
  dev?: boolean;
}> = {
  'WELCOME2025':  { diamonds: 500,  items: { crystal: 2, caltrops: 2 },        desc: 'Welcome gift!',                       maxUses: 999999 },
  'WELCOME':      { diamonds: 100,  items: { crystal: 1, caltrops: 2 },        desc: 'Welcome to Tile Royale!',             maxUses: 999999 },
  'TILEROYALE':   { diamonds: 1000, items: { crystal: 3 },                      desc: 'Official launch bonus!',              maxUses: 999999 },
  'WILDMODE':     { diamonds: 300,  items: { shadow_tile: 3 },                  desc: 'Wild mode launch reward',             maxUses: 999999 },
  'KOTHWEEK1':    { diamonds: 500,  items: { crystal: 1, caltrops: 1 },         desc: 'King of the Hill launch!',            maxUses: 999999 },
  'WHALE4EVER':   { diamonds: 2000, items: { shadow_tile: 5 },                  desc: 'Whale appreciation gift 🐋',          maxUses: 999999 },
  'BUGFIX':       { diamonds: 200,                                               desc: 'Thanks for your patience!',           maxUses: 999999 },
  'RAZ4WIN':      { action: 'koth_top3',                                        desc: 'KOTH Top 3 status + Custom Lobby unlock', maxUses: 999999 },
};

// POST /promo/redeem  { playerId, code }
app.post("/promo/redeem", async (req, res) => {
  const { playerId, code: rawCode } = req.body;

  if (!playerId || typeof playerId !== 'string')
    return res.json({ ok: false, error: 'missing_player' });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!rawCode || typeof rawCode !== 'string')
    return res.json({ ok: false, error: 'missing_code' });

  const code  = rawCode.trim().toUpperCase();
  const promo = PROMO_CODES[code];

  if (!promo)
    return res.json({ ok: false, error: 'invalid_code' });
  if (promo.expires && new Date() > new Date(promo.expires))
    return res.json({ ok: false, error: 'expired' });
  // Dev codes must never appear in production — this path is a safety net only
  if (promo.dev) return res.json({ ok: false, error: 'invalid_code' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });
  const result = await checkAndRecordPromoRedemption(playerId, code, promo.maxUses);
  if (result === 'already_redeemed')  return res.json({ ok: false, error: 'already_redeemed' });
  if (result === 'max_uses_reached')  return res.json({ ok: false, error: 'expired' });
  if (result === 'error')             return res.json({ ok: false, error: 'server_error' });

  const reward: Record<string, any> = {};
  if (promo.diamonds) reward.diamonds = promo.diamonds;
  if (promo.items)    reward.items    = promo.items;
  if (promo.skins)    reward.skins    = promo.skins;
  if (promo.action)   reward.action   = promo.action;

  // Raise the trusted ceiling so the next save isn't rejected for this legitimate gain
  if (promo.diamonds) addTrustedDiamonds(playerId, promo.diamonds).catch(() => {});

  res.json({ ok: true, desc: promo.desc, reward });
});

// GET /admin/promo/stats — redemption counts per code
app.get("/admin/promo/stats", requireAdmin, async (_req, res) => {
  if (!getDbStatus().available) return res.json({ stats: [], dbAvailable: false });
  const stats = await getPromoStats();
  res.json({ stats, dbAvailable: true });
});

// ─── Push Token Registration ──────────────────────────────────────────────────

// POST /push/register  { playerId, token, platform }
app.post("/push/register", async (req, res) => {
  const { playerId, token, platform } = req.body;
  if (!playerId || !token || typeof token !== 'string')
    return res.json({ success: false, error: 'missing_params' });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ success: false, error: 'invalid_player' });
  if (token.length < 10 || token.length > 500)
    return res.json({ success: false, error: 'invalid_token' });
  if (!getDbStatus().available) return res.json({ success: false, error: 'db_unavailable' });
  const ok = await upsertPushToken(playerId, token, String(platform || 'android'));
  res.json({ success: ok });
});

// GET /admin/push/count — total registered push tokens
app.get("/admin/push/count", requireAdmin, async (_req, res) => {
  if (!getDbStatus().available) return res.json({ totalTokens: 0, dbAvailable: false });
  const totalTokens = await getPushTokenCount();
  res.json({ totalTokens, dbAvailable: true });
});

// ─── Game End Rewards ─────────────────────────────────────────────────────────

// POST /game/end-rewards  { playerId, placement, mode, isCustomLobby, xpBoostActive, isBotMatch?, tilesTapped?, totalPlayers? }
// Returns server-authoritative diamond grant for the just-completed game.
// Calculates daily cap from actual game_results.
// Also raises the trusted diamond ceiling so the cloud save accepts the grant.
// Bot/offline games send isBotMatch:true — we write their result here since TileRoyaleRoom only covers multiplayer.
app.post("/game/end-rewards", async (req, res) => {
  const { playerId, placement, mode, isCustomLobby, xpBoostActive, isBotMatch, tilesTapped, totalPlayers } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });

  // Custom lobby games give no rewards
  if (Boolean(isCustomLobby)) return res.json({ ok: true, diamonds: 0, xp: 0 });

  const p = Math.max(1, Math.min(Number(placement) || 99, 99));

  // Record bot/offline game results — TileRoyaleRoom only covers multiplayer games
  if (Boolean(isBotMatch) && getDbStatus().available) {
    const taps = Math.max(0, Math.min(Number(tilesTapped) || 0, 10000));
    const total = Math.max(2, Math.min(Number(totalPlayers) || 30, 100));
    writeGameResult(playerId, p, total, String(mode || 'rush'),
      taps > 0 ? { tilesTapped: taps, avgReactionMs: 0, bestReactionMs: 0 } : undefined,
      true
    ).catch(e => console.error("[DB] writeGameResult (bot) failed:", e));
  }

  // Base diamond reward by placement
  const baseDiamonds = p === 1 ? 6 : p === 2 ? 4 : p === 3 ? 2 : 1;

  let diamonds = baseDiamonds;

  if (getDbStatus().available) {
    // Daily cap: sum diamonds earned from game_results today (server-written rows are authoritative)
    const capRows = await query(
      `SELECT COALESCE(SUM(
         CASE WHEN placement = 1 THEN 6
              WHEN placement = 2 THEN 4
              WHEN placement = 3 THEN 2
              ELSE 1 END
       ), 0) AS earned_today
       FROM game_results
       WHERE player_id = $1
         AND played_at >= date_trunc('day', now() AT TIME ZONE 'UTC')
         AND (is_bot_match IS NULL OR is_bot_match = false)`,
      [playerId]
    );
    const earnedToday = Number(capRows?.[0]?.earned_today ?? 0);
    const dailyLeft   = Math.max(0, 80 - earnedToday);
    diamonds = Math.min(baseDiamonds, dailyLeft);

    // Raise server-trusted ceiling so the cloud save accepts the grant
    if (diamonds > 0) await addTrustedDiamonds(playerId, diamonds);
  }

  // XP: server returns a cap — client must not exceed this.
  // Includes base + streak bonus + survival bonus + optional 2× boost.
  const baseXp    = p === 1 ? 150 : p === 2 ? 100 : p === 3 ? 85 : p <= 5 ? 65 : 40;
  const xpCap     = baseXp * (Boolean(xpBoostActive) ? 2 : 1);

  res.json({ ok: true, diamonds, xp: xpCap });
});

// ─── Cloud Save ────────────────────────────────────────────────────────────────

// POST /save — upsert full game state for a player
app.post("/save", async (req, res) => {
  const { playerId, saveData } = req.body;
  if (!playerId || typeof playerId !== 'string' || !saveData) {
    res.status(400).json({ ok: false, error: 'Missing playerId or saveData' }); return;
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId)) {
    res.status(400).json({ ok: false, error: 'Invalid playerId' }); return;
  }

  // ── Economy integrity: validate + clamp diamonds ──────────────────────────
  // MAX_CLIENT_EARN covers all legitimate client-side earnings per save period:
  // achievements, daily challenges, offline rewards, surprise drops, etc.
  const MAX_CLIENT_EARN = 5000;
  let finalData = saveData;
  let adjustedDiamonds: number | undefined;

  if (getDbStatus().available) {
    const incoming = Math.max(0, Math.floor(Number(saveData.diamonds) || 0));
    const trusted  = await getTrustedDiamonds(playerId);

    if (trusted === null) {
      // First save: estimate the maximum legitimate diamonds from server-side game history
      // so a fresh-install exploit (edit localStorage → save) cannot anchor an inflated ceiling.
      //
      //   BASE_PURCHASE  = covers the largest possible in-app purchase stack
      //                    (Deep Ocean Bundle: 30k + all diamond packages: ~30k ≈ 60k total)
      //   PER_GAME       = generous daily-cap approximation per game result on record
      //
      // NOTE: once billing is server-validated, purchased amounts will be added via
      // addTrustedDiamonds() before this save arrives, making BASE_PURCHASE irrelevant
      // for that path. Until then, this cap must stay above the max single-session purchase.
      // BASE_PURCHASE is only allowed if the player has at least one verified IAP receipt.
      // Without verified purchases, fresh installs cannot anchor a 30k ceiling by editing localStorage.
      const purchaseRows = await query(
        `SELECT COUNT(*)::INT AS cnt FROM purchase_receipts WHERE player_id = $1`,
        [playerId]
      );
      const hasPurchases = (purchaseRows?.[0]?.cnt ?? 0) > 0;
      const BASE_PURCHASE = hasPurchases ? 30_000 : 0;
      const PER_GAME_BOOTSTRAP = 80;
      const gameCountRows = await query(
        `SELECT COUNT(*)::INT AS cnt FROM game_results WHERE player_id = $1`,
        [playerId]
      );
      const gamesOnRecord = gameCountRows?.[0]?.cnt ?? 0;
      const allowedMax = Math.max(500, BASE_PURCHASE + gamesOnRecord * PER_GAME_BOOTSTRAP);

      const cappedIncoming = Math.min(incoming, allowedMax);
      if (incoming > allowedMax) {
        adjustedDiamonds = cappedIncoming;
        finalData = { ...saveData, diamonds: cappedIncoming };
        console.warn(`[Economy] first-save cap ${playerId}: ${incoming} → ${cappedIncoming} (games on record: ${gamesOnRecord})`);
      }
      await setTrustedDiamonds(playerId, cappedIncoming);
    } else if (incoming > trusted + MAX_CLIENT_EARN) {
      // Suspicious jump — cap to trusted ceiling, log for monitoring
      adjustedDiamonds = trusted;
      finalData = { ...saveData, diamonds: trusted };
      console.warn(`[Economy] diamond cap ${playerId}: ${incoming} → ${trusted}`);
    } else {
      // Legitimate gain — advance the trusted ceiling
      await setTrustedDiamonds(playerId, incoming);
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  let saveJson: string;
  try {
    saveJson = JSON.stringify(finalData);
  } catch {
    res.status(400).json({ ok: false, error: 'Invalid saveData' }); return;
  }
  if (saveJson.length > 1_000_000) {
    res.status(400).json({ ok: false, error: 'Save data too large (max 1 MB)' }); return;
  }
  const clientVersion = typeof saveData._saveVersion === 'number' ? saveData._saveVersion : undefined;
  const saveResult = await savePlayerData(playerId, saveJson, clientVersion);
  if (saveResult.conflict) {
    // Another device saved newer state — tell client to reload before retrying
    res.json({ ok: false, conflict: true, serverVersion: saveResult.serverVersion });
    return;
  }
  const resp: Record<string, any> = { ok: saveResult.ok };
  if (saveResult.newVersion !== undefined) resp.saveVersion = saveResult.newVersion;
  if (adjustedDiamonds !== undefined) resp.adjustedDiamonds = adjustedDiamonds;
  res.json(resp);
});

// GET /save/:playerId — load cloud save
app.get("/save/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId)) {
    res.json({ found: false }); return;
  }
  const result = await loadPlayerData(playerId);
  if (!result) { res.json({ found: false, dataResetVersion: '1.0.0' }); return; }
  try {
    const saveData = JSON.parse(result.saveJson);
    // Return the server-trusted diamond value so the client can apply it as override
    const trusted = getDbStatus().available ? await getTrustedDiamonds(playerId) : null;
    const resp: Record<string, any> = { found: true, saveData, updatedAt: result.updatedAt, saveVersion: result.saveVersion, dataResetVersion: '1.0.0' };
    if (trusted !== null) resp.trustedDiamonds = trusted;
    res.json(resp);
  } catch {
    res.json({ found: false });
  }
});

// ─── KOTH Leaderboard ────────────────────────────────────────────────────────

// GET /koth/leaderboard?playerId=xxx&period=current|prev
// Returns weekly top-20 leaderboard + player's rank, and (for current) daily percentile.
// period=prev queries the week that just ended — used by the client for prize distribution.
app.get("/koth/leaderboard", async (req, res) => {
  const playerId = (req.query.playerId as string) || '';
  const period   = (req.query.period  as string) === 'prev' ? 'prev' : 'current';

  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId)) {
    return res.status(400).json({ error: 'invalid_player' });
  }
  if (!getDbStatus().available) {
    return res.json({ dbAvailable: false, weekly: [], playerWeeklyRank: null, playerWeeklyWins: 0, daily: null });
  }

  const timeFilter = period === 'prev'
    ? `AND played_at >= date_trunc('week', now() - interval '7 days') AND played_at < date_trunc('week', now())`
    : `AND played_at >= date_trunc('week', now())`;

  const [weeklyData, dailyStats, poolRows] = await Promise.all([
    getKothWeeklyLeaderboard(playerId, period),
    period === 'current' ? getKothDailyStats(playerId) : Promise.resolve(null),
    query(`SELECT COUNT(*)::INT AS cnt FROM game_results WHERE mode = 'koth' ${timeFilter}`),
  ]);

  // Pool = game count × entry_fee × pool_pct (50 × 0.5 = 25 per game row)
  const serverPool = Math.floor((poolRows?.[0]?.cnt ?? 0) * 25);

  res.json({
    dbAvailable:      true,
    weekly:           weeklyData?.weekly          ?? [],
    playerWeeklyRank: weeklyData?.playerRank      ?? null,
    playerWeeklyWins: weeklyData?.playerWins      ?? 0,
    daily:            dailyStats,
    serverPool,
  });
});

// POST /koth/daily/claim  { playerId }
// Server validates today's percentile and grants the daily reward — idempotent via DB unique constraint.
app.post("/koth/daily/claim", async (req, res) => {
  const { playerId } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId)) {
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  }
  if (!getDbStatus().available) {
    return res.json({ ok: false, reason: 'db_unavailable' });
  }
  const result = await claimKothDailyReward(playerId);
  if (!result) return res.json({ ok: false, reason: 'server_error' });
  res.json(result);
});

// POST /koth/prizes/claim  { playerId, weekStart }
// Server validates last week's rank and grants the prize — idempotent via DB unique constraint.
// weekStart: ISO Monday date "YYYY-MM-DD" (UTC)
app.post("/koth/prizes/claim", async (req, res) => {
  const { playerId, weekStart } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId)) {
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  }
  if (!weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
    return res.status(400).json({ ok: false, error: 'invalid_week_start' });
  }
  if (!getDbStatus().available) {
    return res.json({ ok: false, reason: 'db_unavailable' });
  }
  const result = await claimKothWeeklyPrize(playerId, weekStart);
  if (!result) return res.json({ ok: false, reason: 'server_error' });
  res.json(result);
});

// POST /koth/fastest/claim  { playerId, claimDate, claimType, reactionMs, amount }
// Records KOTH fastest-clicker reward claim (daily or weekly), idempotent.
app.post("/koth/fastest/claim", async (req, res) => {
  const { playerId, claimDate, claimType, reactionMs, amount } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!claimDate || !/^\d{4}-\d{2}-\d{2}$/.test(claimDate))
    return res.status(400).json({ ok: false, error: 'invalid_date' });
  if (!['daily', 'weekly'].includes(String(claimType)))
    return res.status(400).json({ ok: false, error: 'invalid_type' });
  const ms  = Math.max(0, Number(reactionMs) || 0);
  const amt = Math.min(500, Math.max(0, Number(amount) || 0));
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  const result = await recordKothFastestClaim(String(playerId), claimDate, String(claimType), ms, amt);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  if (amt > 0) await addTrustedDiamonds(String(playerId), amt).catch(() => {});
  res.json({ ok: true });
});

// POST /solo/milestone/claim  { playerId, milestonePts, gems }
// Records a solo milestone reward claim, idempotent per player per milestone threshold.
app.post("/solo/milestone/claim", async (req, res) => {
  const { playerId, milestonePts, gems } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  const pts = Number(milestonePts);
  const g   = Math.min(1000, Math.max(0, Number(gems) || 0));
  if (!pts || pts < 1) return res.status(400).json({ ok: false, error: 'invalid_milestone' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });
  const result = await recordSoloMilestoneClaim(String(playerId), pts, g);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });
  if (g > 0) await addTrustedDiamonds(String(playerId), g).catch(() => {});
  res.json({ ok: true });
});

// POST /ring/reward  { playerId, amount, rewardType }
// Raises the trusted-diamond ceiling for ring salvage and ring achievement rewards.
// rewardType: 'salvage' | 'achievement'
// Max 500 diamonds per call (highest single ring achievement reward). Rate-limited to 50/day.
app.post("/ring/reward", async (req, res) => {
  const { playerId, amount, rewardType } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  const amt = Number(amount);
  if (!amt || amt <= 0 || amt > 500) return res.status(400).json({ ok: false, error: 'invalid_amount' });
  if (!['salvage', 'achievement'].includes(String(rewardType)))
    return res.status(400).json({ ok: false, error: 'invalid_type' });
  if (!getDbStatus().available) return res.json({ ok: true, offline: true });

  // Rate-limit: max 50 ring reward grants per 24 hours per player
  const rows = await query(
    `SELECT COUNT(*)::int AS cnt FROM ticket_events
     WHERE player_id = $1 AND source = 'ring_reward' AND created_at > now() - interval '24 hours'`,
    [playerId]
  );
  const cnt = Number(rows?.[0]?.cnt ?? 0);
  if (cnt >= 50) return res.json({ ok: false, error: 'rate_limit' });

  // Record the grant so rate limit works on subsequent calls
  await query(
    `INSERT INTO ticket_events (player_id, delta, source, balance) VALUES ($1, 0, 'ring_reward', $2)`,
    [playerId, amt]
  ).catch(() => {});

  await addTrustedDiamonds(String(playerId), amt).catch(() => {});
  res.json({ ok: true });
});

// ─── Ring System ─────────────────────────────────────────────────────────────

// Server-side ring pool — mirrors client RINGS array (100 rings, indices 0-99).
const RING_RARITIES_SERVER = [
  { id: 'secret',    prob: 0.0001 },
  { id: 'legendary', prob: 0.001  },
  { id: 'epic',      prob: 0.05   },
  { id: 'rare',      prob: 0.15   },
  { id: 'uncommon',  prob: 0.30   },
  { id: 'common',    prob: 0.4989 },
];
const RING_RARITY_RANGES: Record<string, [number, number]> = {
  secret:    [0,  1],   // ring_0 .. ring_1
  legendary: [2,  11],  // ring_2 .. ring_11
  epic:      [12, 36],  // ring_12 .. ring_36
  rare:      [37, 66],  // ring_37 .. ring_66
  uncommon:  [67, 79],  // ring_67 .. ring_79
  common:    [80, 99],  // ring_80 .. ring_99
};

function _serverRollRarity(): string {
  const r = Math.random();
  let cumulative = 0;
  for (const rar of RING_RARITIES_SERVER) {
    cumulative += rar.prob;
    if (r < cumulative) return rar.id;
  }
  return 'common';
}

function _serverRollRing(rarityId: string): string {
  const [lo, hi] = RING_RARITY_RANGES[rarityId] || [80, 99];
  const idx = lo + Math.floor(Math.random() * (hi - lo + 1));
  return `ring_${idx}`;
}

// POST /ring/spin  { playerId, spinType }
// Server rolls the rarity and ring, records in ring_grants, returns to client.
// spinType: 'free' | 'freeSpin' | 'ad' | 'diamond'
// Free/freeSpin spins are rate-limited to 20 per 24 hours to prevent direct-API abuse.
app.post("/ring/spin", async (req, res) => {
  const { playerId, spinType = 'free' } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });

  // Rate-limit free spins: max 20 per 24 hours per player
  if (spinType === 'free' || spinType === 'freeSpin') {
    const rows = await query(
      `SELECT COUNT(*) AS cnt FROM ring_grants
       WHERE player_id = $1
         AND (spin_type = 'free' OR spin_type = 'freeSpin')
         AND granted_at > now() - interval '24 hours'`,
      [playerId]
    );
    const cnt = Number(rows?.[0]?.cnt ?? 0);
    if (cnt >= 20) return res.json({ ok: false, error: 'free_spin_rate_limit' });
  }

  const rarityId = _serverRollRarity();
  const ringId   = _serverRollRing(rarityId);
  const grantId  = await createRingGrant(playerId, ringId, rarityId, String(spinType));

  if (!grantId) return res.json({ ok: false, error: 'grant_failed' });
  res.json({ ok: true, ringId, rarityId, grantId });
});

// POST /ring/trade/create  { playerId, grantId, ringId }
// Validates the grant and creates a trade code.
app.post("/ring/trade/create", async (req, res) => {
  const { playerId, grantId, ringId } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!grantId || !ringId)
    return res.json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });

  const status = await validateRingGrant(String(grantId), String(playerId), String(ringId));
  if (status !== 'ok') return res.json({ ok: false, error: status });

  const tradeCode = await createRingTrade(String(playerId), String(grantId), String(ringId));
  if (!tradeCode) return res.json({ ok: false, error: 'trade_create_failed' });

  res.json({ ok: true, tradeCode });
});

// POST /ring/trade/accept  { claimerPlayerId, tradeCode }
// Validates the trade code and transfers the ring + new grant to the claimer.
app.post("/ring/trade/accept", async (req, res) => {
  const { claimerPlayerId, tradeCode } = req.body;
  if (!claimerPlayerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(claimerPlayerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!tradeCode)
    return res.json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });

  const result = await acceptRingTrade(String(claimerPlayerId), String(tradeCode).toUpperCase());
  if (result === 'not_found') return res.json({ ok: false, error: 'code_not_found' });
  if (result === 'expired')   return res.json({ ok: false, error: 'code_expired' });
  if (result === 'self')      return res.json({ ok: false, error: 'cannot_trade_with_self' });
  if (!result)                return res.json({ ok: false, error: 'server_error' });

  res.json({ ok: true, ringId: result.ringId, rarityId: result.rarityId, grantId: result.newGrantId });
});

// POST /ring/trade/cancel  { playerId, tradeCode }
// Cancels a trade — returns the grant to 'held' status.
app.post("/ring/trade/cancel", async (req, res) => {
  const { playerId, tradeCode } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!tradeCode)
    return res.json({ ok: false, error: 'missing_params' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });

  const ok = await cancelRingTrade(String(playerId), String(tradeCode).toUpperCase());
  res.json({ ok });
});

// ─── Solo Mode Leaderboard ───────────────────────────────────────────────────

// POST /solo/submit  { playerId, playerName, avatar, totalStars, levelsCompleted, perfectLevels }
app.post("/solo/submit", async (req, res) => {
  const { playerId, playerName, avatar, totalStars, levelsCompleted, perfectLevels } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });

  const stars  = Math.max(0, Math.min(Number(totalStars)      || 0, 300));
  const levels = Math.max(0, Math.min(Number(levelsCompleted) || 0, 100));
  const perf   = Math.max(0, Math.min(Number(perfectLevels)   || 0, 100));
  const name   = String(playerName || 'Player').substring(0, 16);
  const av     = String(avatar     || '🔥').substring(0, 10);

  const ok = await upsertSoloScore(playerId, name, av, stars, levels, perf);
  res.json({ ok });
});

// GET /solo/rankings?playerId=xxx — top 50 players by score
app.get("/solo/rankings", async (req, res) => {
  const playerId = (req.query.playerId as string) || '';
  if (!getDbStatus().available) return res.json({ dbAvailable: false, rankings: [] });
  const rankings = await getSoloLeaderboard(playerId);
  if (!rankings) return res.json({ dbAvailable: false, rankings: [] });
  res.json({ dbAvailable: true, rankings });
});

// ─── Gauntlet MMR ────────────────────────────────────────────────────────────

// GET /gauntlet/mmr/:playerId
app.get("/gauntlet/mmr/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ ok: true, mmr: null });
  const data = await getGauntletMMR(playerId);
  res.json({ ok: true, data });
});

// GET /gauntlet/leaderboard?playerId=xxx
app.get("/gauntlet/leaderboard", async (req, res) => {
  const playerId = (req.query.playerId as string) || '';
  if (!getDbStatus().available) return res.json({ dbAvailable: false, rankings: [] });
  const rankings = await getGauntletLeaderboard(playerId);
  if (!rankings) return res.json({ dbAvailable: false, rankings: [] });
  res.json({ dbAvailable: true, rankings });
});

// POST /gauntlet/weekly/claim  { playerId, weekStart }
// weekStart: ISO Monday date "YYYY-MM-DD" of the PREVIOUS week.
// Server re-derives the player's rank from the live leaderboard and grants the reward.
// Idempotent: returns ok:false with error 'already_claimed' on duplicate.
app.post("/gauntlet/weekly/claim", async (req, res) => {
  const { playerId, weekStart } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ ok: false, error: 'invalid_player' });
  if (!weekStart || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart))
    return res.status(400).json({ ok: false, error: 'invalid_week_start' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });

  // Derive rank from current leaderboard snapshot
  const rankings = await getGauntletLeaderboard(playerId);
  if (!rankings) return res.json({ ok: false, error: 'db_error' });

  const total   = rankings.length;
  const myEntry = rankings.find((r: any) => r.is_me);
  const rank    = myEntry ? Number(myEntry.rank) : total + 1;

  // Map rank → reward tiers (mirrors client _gmPlacementInfo)
  const pct = total > 0 ? (rank / total) * 100 : 100;
  let spins = 1, diamonds = 10;
  if (rank === 1)    { spins = 40; diamonds = 400; }
  else if (pct <= 2) { spins = 25; diamonds = 250; }
  else if (pct <= 3) { spins = 20; diamonds = 200; }
  else if (pct <= 5) { spins = 15; diamonds = 150; }
  else if (pct <= 10){ spins = 10; diamonds = 100; }
  else if (pct <= 25){ spins = 7;  diamonds = 70;  }
  else if (pct <= 50){ spins = 5;  diamonds = 50;  }
  else if (pct <= 75){ spins = 3;  diamonds = 30;  }

  const result = await claimGauntletWeeklyReward(playerId, weekStart, rank, total, spins, diamonds);
  if (result === 'already_claimed') return res.json({ ok: false, error: 'already_claimed' });
  if (result === 'error')           return res.json({ ok: false, error: 'db_error' });

  // Raise trusted-diamond ceiling for the legitimate gain
  if (diamonds > 0) await addTrustedDiamonds(playerId, diamonds).catch(() => {});

  console.log(`[Gauntlet] Weekly claim ${playerId} rank ${rank}/${total} → ${spins} spins ${diamonds}💎`);
  res.json({ ok: true, rank, total, spins, diamonds });
});

// ─── Practice Mode Leaderboard ───────────────────────────────────────────────

// POST /practice/score  { playerId, playerName, avatar, taps30s, reactionMs }
// Submits a practice result — server keeps personal bests only (UPSERT).
app.post("/practice/score", async (req, res) => {
  const { playerId, playerName, avatar, taps30s, reactionMs } = req.body;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!getDbStatus().available) return res.json({ ok: false, error: 'db_unavailable' });

  const t = Math.max(0, Math.min(Number(taps30s)   || 0, 999));
  const r = Math.max(0, Math.min(Number(reactionMs) || 0, 9999));
  const name   = String(playerName  || 'Player').substring(0, 16);
  const av     = String(avatar      || '🔥').substring(0, 10);

  await upsertPracticeScore(playerId, name, av, t, r);
  res.json({ ok: true });
});

// GET /practice/leaderboard — top 10 by taps and top 10 by reaction
app.get("/practice/leaderboard", async (_req, res) => {
  if (!getDbStatus().available) return res.json({ dbAvailable: false, taps: [], reaction: [] });
  const lb = await getPracticeLeaderboard();
  if (!lb) return res.json({ dbAvailable: false, taps: [], reaction: [] });
  res.json({ dbAvailable: true, taps: lb.taps, reaction: lb.reaction });
});

// ─── IAP Purchase Verification ───────────────────────────────────────────────

// googleapis is a large dependency (bundles client libraries for dozens of Google APIs) that used
// to be imported statically at the top of this file, holding it fully loaded in memory for the
// server's entire lifetime — even though it's only used by the three Google Play functions below
// (verifyWithGooglePlay, verifyWithGooglePlayPA, pollPAVoidedPurchases). Loaded once, on first
// actual use, and cached (import() of an already-loaded module resolves from Node's module cache,
// not re-parsed) — identical credentials/scopes/API calls to before, only the load TIMING changed
// (on first real purchase/poll instead of unconditionally at boot). Reduces the server's resident
// memory footprint, which Railway bills continuously regardless of whether a request ever uses it.
let _googleapisModule: typeof import('googleapis') | null = null;
async function _googleapis() {
  if (!_googleapisModule) _googleapisModule = await import('googleapis');
  return _googleapisModule.google;
}

const PACKAGE_NAME = "com.tileroyale.game";

// Server-authoritative product catalog — must match client shop.js exactly.
// diamonds = total granted (amount + bonus combined).
const PRODUCT_CATALOG: Record<string, {
  type:         'diamonds' | 'bundle';
  bundleId?:    string;
  diamonds:     number;
  items?:       Record<string, number>;
  skins?:       string[];
  tickets?:     number;
  nameChanges?: number;
  whaleBadge?:  boolean;
  priceVal:     number;
}> = {
  'd.starter':       { type:'diamonds', diamonds:250,   priceVal:1.99  },
  'd.popular':       { type:'diamonds', diamonds:700,   priceVal:4.99  },
  'd.value':         { type:'diamonds', diamonds:1500,  priceVal:9.99  },
  'd.mega':          { type:'diamonds', diamonds:3200,  priceVal:19.99 },  // 2800+400
  'd.ultra':         { type:'diamonds', diamonds:7500,  priceVal:39.99 },  // 6500+1000
  'd.legend':        { type:'diamonds', diamonds:17500, priceVal:79.99 },  // 15000+2500
  'bundle.starter':  { type:'bundle', bundleId:'bundle.starter',  diamonds:750,   items:{crystal:5,caltrops:5},             tickets:10,  priceVal:4.99  },
  'bundle.fire':     { type:'bundle', bundleId:'bundle.fire',     diamonds:1800,  items:{crystal:10,caltrops:10},            skins:['table_lava','tile_lava'],                                                             priceVal:11.99 },
  'bundle.champion': { type:'bundle', bundleId:'bundle.champion', diamonds:4000,  items:{crystal:20,caltrops:20},            skins:['table_galaxy','tile_holo','fx_void'],                                                 priceVal:19.99 },
  'bundle.legend':   { type:'bundle', bundleId:'bundle.legend',   diamonds:10000, items:{crystal:50,caltrops:50},            skins:['table_galaxy','tile_holo','fx_void','fx_rainbow','tap_portal'], tickets:50, nameChanges:5, priceVal:49.99 },
  'bundle.mobydick': { type:'bundle', bundleId:'bundle.mobydick', diamonds:7500,  items:{crystal:10,caltrops:10,shadow_tile:5}, skins:['vic_mobydick'], tickets:20, whaleBadge:true, priceVal:49.99 },
  'bundle.whale1':   { type:'bundle', bundleId:'bundle.whale1',   diamonds:16000, items:{shadow_tile:20},                   skins:['table_obsidian','tile_obsidian','tile_diamond'], tickets:100, whaleBadge:true, priceVal:79.99  },
  'bundle.whale2':   { type:'bundle', bundleId:'bundle.whale2',   diamonds:26000, items:{shadow_tile:50},                   skins:['fx_godray','fx_blackhole','tap_shockwave','tap_goldcrack','table_aurora','table_obsidian','tile_obsidian','tile_diamond'], whaleBadge:true, priceVal:129.99 },
  'offer.firstweek': { type:'bundle', bundleId:'offer.firstweek', diamonds:300,   items:{crystal:5}, skins:['table_lava'], tickets:5, priceVal:1.99 },
};

// Verify purchase with Google Play Developer API.
// Returns true if purchaseState === 0 (Purchased).
// Skipped (returns true) when GOOGLE_PLAY_KEY_JSON env var is not set.
async function verifyWithGooglePlay(productId: string, purchaseToken: string): Promise<boolean> {
  const keyJson = process.env.GOOGLE_PLAY_KEY_JSON;
  if (!keyJson) {
    console.error('[IAP] Purchase rejected — GOOGLE_PLAY_KEY_JSON not configured.');
    return false;
  }
  try {
    const credentials = JSON.parse(keyJson);
    const google = await _googleapis();
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
    const publisher = google.androidpublisher({ version: 'v3', auth });
    const res = await publisher.purchases.products.get({
      packageName: PACKAGE_NAME,
      productId,
      token: purchaseToken,
    });
    const state = res.data.purchaseState;
    if (state !== 0) {
      console.warn(`[Purchase] Google Play rejected token — purchaseState=${state}`);
      return false;
    }
    return true;
  } catch (err: any) {
    console.error('[Purchase] Google Play API error:', err?.message || err);
    return false;
  }
}

// POST /purchase/verify  { playerId, productId, purchaseToken, orderId? }
// Verifies with Google Play (if key configured), records in DB, grants reward.
// Idempotent: returns the original grant on duplicate token.
app.post("/purchase/verify", async (req, res) => {
  const { playerId, productId, purchaseToken, orderId = '' } = req.body;

  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!productId || typeof productId !== 'string')
    return res.json({ ok: false, error: 'invalid_product' });
  if (!purchaseToken || typeof purchaseToken !== 'string' || purchaseToken.length < 10)
    return res.json({ ok: false, error: 'invalid_token' });

  const product = PRODUCT_CATALOG[productId];
  if (!product) return res.json({ ok: false, error: 'unknown_product' });

  // Check for duplicate — return original grant so client can re-apply idempotently
  const existing = await getPurchaseReceipt(purchaseToken);
  if (existing !== null) {
    try {
      const grant = JSON.parse(existing);
      return res.json({ ok: false, error: 'already_processed', grant });
    } catch {
      return res.json({ ok: false, error: 'already_processed' });
    }
  }

  // Verify with Google Play (no-op when key not configured)
  const valid = await verifyWithGooglePlay(productId, purchaseToken);
  if (!valid) return res.json({ ok: false, error: 'google_play_rejected' });

  // Build grant payload
  const grant: Record<string, any> = {
    type:     product.type,
    bundleId: product.bundleId,
    diamonds: product.diamonds,
    priceVal: product.priceVal,
  };
  if (product.items)       grant.items       = product.items;
  if (product.skins)       grant.skins       = product.skins;
  if (product.tickets)     grant.tickets      = product.tickets;
  if (product.nameChanges) grant.nameChanges  = product.nameChanges;
  if (product.whaleBadge)  grant.whaleBadge   = true;

  // Record in DB — UNIQUE on purchase_token prevents double-delivery
  if (getDbStatus().available) {
    const result = await recordPurchaseReceipt(
      playerId, productId, purchaseToken, String(orderId), JSON.stringify(grant)
    );
    if (result === 'error') return res.json({ ok: false, error: 'db_error' });
    if (result === 'already_processed') {
      return res.json({ ok: false, error: 'already_processed', grant });
    }
    // Raise the server-trusted diamond ceiling for this legitimate purchase
    await addTrustedDiamonds(playerId, product.diamonds);
  }

  console.log(`[Purchase] ✅ Verified ${productId} for ${playerId} (💎 ${product.diamonds})`);
  res.json({ ok: true, grant });
});

// POST /purchase/restore  { playerId, purchases: [{ productId, purchaseToken, orderId? }] }
// Processes all unacknowledged purchases returned by queryPurchasesAsync on the client.
// Skips tokens already in purchase_receipts. Returns { restored: [...] } for newly granted items.
app.post("/purchase/restore", async (req, res) => {
  const { playerId, purchases } = req.body;

  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.json({ ok: false, error: 'invalid_player' });
  if (!Array.isArray(purchases) || purchases.length === 0)
    return res.json({ ok: true, restored: [] });
  if (purchases.length > 50)
    return res.json({ ok: false, error: 'too_many_purchases' });

  const processedTokens = getDbStatus().available ? await getProcessedTokens(playerId) : new Set<string>();
  const restored: Array<{ purchaseToken: string; grant: Record<string, any> }> = [];

  for (const p of purchases) {
    const { productId, purchaseToken, orderId = '' } = p;
    if (!productId || !purchaseToken) continue;

    const product = PRODUCT_CATALOG[productId];
    if (!product) continue;

    // Already processed — skip (client will still consume the token)
    if (processedTokens.has(purchaseToken)) continue;

    // Check DB directly for race conditions
    const existing = await getPurchaseReceipt(purchaseToken);
    if (existing !== null) continue;

    // Verify with Google Play
    const valid = await verifyWithGooglePlay(productId, purchaseToken);
    if (!valid) continue;

    const grant: Record<string, any> = {
      type:     product.type,
      bundleId: product.bundleId,
      diamonds: product.diamonds,
      priceVal: product.priceVal,
    };
    if (product.items)       grant.items       = product.items;
    if (product.skins)       grant.skins       = product.skins;
    if (product.tickets)     grant.tickets      = product.tickets;
    if (product.nameChanges) grant.nameChanges  = product.nameChanges;
    if (product.whaleBadge)  grant.whaleBadge   = true;

    if (getDbStatus().available) {
      const result = await recordPurchaseReceipt(
        playerId, productId, purchaseToken, String(orderId), JSON.stringify(grant)
      );
      if (result !== 'ok') continue; // already processed by concurrent request — skip
      await addTrustedDiamonds(playerId, product.diamonds);
    }

    restored.push({ purchaseToken, grant });
    console.log(`[Purchase] 🔄 Restored ${productId} for ${playerId}`);
  }

  res.json({ ok: true, restored });
});

// GET /purchase/spend-stats/:playerId
// Returns aggregated spend totals from purchase_receipts so the client can
// re-hydrate whale achievement progress after a localStorage wipe.
app.get("/purchase/spend-stats/:playerId", async (req, res) => {
  const { playerId } = req.params;
  if (!playerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(playerId))
    return res.status(400).json({ error: 'invalid_player' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'db_unavailable' });
  const stats = await getPurchaseSpendStats(playerId);
  res.json({ ok: true, stats: stats ?? { totalSpentCents: 0, singlePurchaseMax: 0, bundlesBought: 0, purchaseCount: 0 } });
});

// ── Custom Lobby (server-side, in-memory, TTL 2h) ────────────────────────────
interface CLPlayer { playerId:string; name:string; avatar:string; isHost:boolean; }
interface CLobby {
  code:string; hostId:string; mode:string; maxPlayers:number; gridSize:number;
  buckshotTiles:number; wildItems:string[]; suddenDeath:boolean; botSpeed:number;
  players:CLPlayer[]; createdAt:number; started:boolean;
}
const _customLobbies = new Map<string,CLobby>();
setInterval(()=>{
  const cut = Date.now() - 2*60*60*1000;
  for(const [k,v] of _customLobbies) if(v.createdAt<cut) _customLobbies.delete(k);
}, 15*60*1000);
function _clGenCode():string {
  const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s=''; for(let i=0;i<6;i++) s+=c[Math.floor(Math.random()*c.length)];
  return _customLobbies.has(s)?_clGenCode():s;
}

// POST /custom-lobby/create
app.post("/custom-lobby/create",(req,res)=>{
  const {playerId,name,avatar,mode,maxPlayers,gridSize,buckshotTiles,wildItems,suddenDeath,botSpeed}=req.body;
  if(!playerId||!name) return res.status(400).json({error:'invalid'});
  const code=_clGenCode();
  _customLobbies.set(code,{
    code, hostId:playerId, mode:mode||'rush',
    maxPlayers:Math.min(30,Math.max(2,maxPlayers||10)),
    gridSize:Math.min(10,Math.max(2,gridSize||5)),
    buckshotTiles:Math.min(99,Math.max(1,buckshotTiles||3)),
    wildItems:Array.isArray(wildItems)?wildItems:[],
    suddenDeath:!!suddenDeath, botSpeed:botSpeed||2000,
    players:[{playerId,name:name.substring(0,16),avatar:avatar||'🔥',isHost:true}],
    createdAt:Date.now(), started:false,
  });
  res.json({ok:true,code});
});

// GET /custom-lobby/:code  — poll for state
app.get("/custom-lobby/:code",(req,res)=>{
  const lobby=_customLobbies.get(req.params.code.toUpperCase());
  if(!lobby) return res.status(404).json({error:'not_found'});
  res.json({ok:true,lobby});
});

// POST /custom-lobby/:code/join
app.post("/custom-lobby/:code/join",(req,res)=>{
  const lobby=_customLobbies.get(req.params.code.toUpperCase());
  if(!lobby) return res.status(404).json({error:'not_found'});
  if(lobby.started) return res.status(409).json({error:'started'});
  if(lobby.players.length>=lobby.maxPlayers) return res.status(409).json({error:'full'});
  const {playerId,name,avatar}=req.body;
  if(!playerId||!name) return res.status(400).json({error:'invalid'});
  if(!lobby.players.find(p=>p.playerId===playerId))
    lobby.players.push({playerId,name:name.substring(0,16),avatar:avatar||'🔥',isHost:false});
  res.json({ok:true,lobby});
});

// POST /custom-lobby/:code/leave
app.post("/custom-lobby/:code/leave",(req,res)=>{
  const code=req.params.code.toUpperCase();
  const lobby=_customLobbies.get(code);
  if(!lobby) return res.json({ok:true});
  const {playerId}=req.body;
  lobby.players=lobby.players.filter(p=>p.playerId!==playerId);
  if(lobby.players.length===0||lobby.hostId===playerId) _customLobbies.delete(code);
  res.json({ok:true});
});

// POST /custom-lobby/:code/kick  (host only)
app.post("/custom-lobby/:code/kick",(req,res)=>{
  const lobby=_customLobbies.get(req.params.code.toUpperCase());
  if(!lobby) return res.status(404).json({error:'not_found'});
  const {playerId,targetPlayerId,targetName}=req.body;
  if(playerId!==lobby.hostId) return res.status(403).json({error:'not_host'});
  lobby.players=lobby.players.filter(p=>
    p.playerId!==targetPlayerId && !(targetName && p.name===targetName && !p.isHost)
  );
  res.json({ok:true,lobby});
});

// POST /custom-lobby/:code/start  — host marks game as started; clients start simultaneously
app.post("/custom-lobby/:code/start",(req,res)=>{
  const code=req.params.code.toUpperCase();
  const lobby=_customLobbies.get(code);
  if(!lobby) return res.status(404).json({error:'not_found'});
  const {playerId}=req.body;
  if(playerId!==lobby.hostId) return res.status(403).json({error:'not_host'});
  lobby.started=true;
  // Keep lobby alive briefly so joiners' polls catch the started state, then clean up
  setTimeout(()=>_customLobbies.delete(code), 30*1000);
  res.json({ok:true,lobby});
});
// ── End Custom Lobby ──────────────────────────────────────────────────────────

// GET /player-counts — live player counts per mode for the main menu badges
app.get("/player-counts", async (req, res) => {
  try {
    const counts: Record<string, number> = { rush: 0, buckshot: 0, wild: 0, koth: 0 };
    const trRooms = await matchMaker.query({ name: "tile_royale" });
    for (const room of trRooms) {
      const mode: string = (room as any).mode || (room.metadata && (room.metadata as any).mode) || '';
      if (mode in counts) counts[mode] += room.clients;
    }
    // Custom lobby: count players waiting in active (non-started) lobbies
    let customCount = 0;
    for (const [, lobby] of _customLobbies) {
      if (!lobby.started) customCount += lobby.players.length;
    }
    counts.custom = customCount;
    res.json(counts);
  } catch(e) {
    res.json({ rush: 0, buckshot: 0, wild: 0, koth: 0, custom: 0 });
  }
});

app.use("/colyseus", monitor());

const httpServer = createServer(app);

// Fix Android WebView WebSocket — override upgrade to allow null origin
httpServer.on('upgrade', (req, socket, head) => {
  if (!req.headers.origin) {
    req.headers.origin = 'https://tile-royale-eu-production.up.railway.app';
  }
});

const gameServer = new Server({
  transport: new WebSocketTransport({
    server: httpServer,
    pingInterval: 5000,
    pingMaxRetries: 3,
  }),
});

gameServer.define("tile_royale", TileRoyaleRoom)
  .filterBy(["mode"])
  .sortBy({ clients: -1 });

gameServer.define("gauntlet", GauntletRoom)
  .sortBy({ clients: -1 });

// ─── Patient Angler Anti-cheat ────────────────────────────────────────────────

const PA_MAX_BOBBER_TIER           = 100;                  // absolute max tier per bobber
const PA_ZONE_ORDER = [
  'pond','river','lake','bay','sea','ocean','trench','maelstrom','abyss',
  // Abyss Descent zones (added to the client 2026-10-14) — were missing here entirely, so
  // validatePASave()'s absolute `invalid_zone` check permanently rejected (HTTP 400) every save
  // from any player who reached one of these zones, with no recovery short of a server fix
  // (player report, 2026-10-15: uid r1K3rVd5RscWDKnypgZlFIkVlBs1, recHighestZone sunless_grave,
  // cloud save stuck rejecting for days). Ordered by in-game depth, matching client ZONE_DATA.
  'twilight_shelf','midnight_reach','sunless_grave','hadal_frontier','abyss_entrance',
  // Abyss Descent zones 6-10 (Ancient City Deep Descent) — missing here, so every save made while
  // standing in one was rejected with invalid_zone (HTTP 400, player report 2026-12-03: Rakados,
  // uid mX8k5Plr4LXpacIAwYo8FJDPFVF3, invalid_zone:sunken_outskirts).
  'sunken_outskirts','aqueduct_quarter','archive_of_tides','temple_of_the_deep','abyss_gateway',
  'forgotten_isle',
  'emerald_cavern','amber_cavern','amethyst_cavern','ruby_cavern',
  'aquamarine_cavern','opal_cavern','obsidian_cavern','topaz_cavern',
  'sapphire_cavern','blue_diamond_cavern',
  // Anglers Competition Island — a non-depth minigame zone the client can set as currentZone
  // while a player is inside it. Missing here too (same bug class as the Abyss Descent zones
  // above), causing the same permanent HTTP 400 "server error" cloud-sync failure for any
  // player who entered ACI (player reports, 2026-10-28: uids r1K3rVd5RscWDKnypgZlFIkVlBs1,
  // tA5RIRmR6IXiCXC1W61mBETAciZ2, a3FWM5yQCWMStf68ANuskOdwgii2). Appended at the end since it
  // isn't part of the depth progression order.
  'anglers_competition_island',
  // Client ZONE_DATA also has the Ancient City zone (same bug class, 2026-12-03).
  'lost_civilization',
];
const PA_BOBBER_IDS = ['basic_bobber','sensitive_bobber','heavy_bobber','electronic_bobber'];
const PA_PEARL_UPGRADE_MAXLEVEL: Record<string, number> = {
  masterangler:   4,
  ghostbusters:  50,
  ghostwhisperer: 15,
};

async function validatePASave(prev: any, next: any, uid: string): Promise<{ ok: boolean; reason?: string }> {
  // ── Absolute caps (apply to every save, including the first) ─────────────────

  // Zone must be a known value
  if (next.currentZone && !PA_ZONE_ORDER.includes(next.currentZone))
    return { ok: false, reason: `invalid_zone:${next.currentZone}` };

  // Bobber tiers can't exceed the game's physical maximum
  for (const bid of PA_BOBBER_IDS) {
    if (((next.bobberTiers || {})[bid] || 0) > PA_MAX_BOBBER_TIER)
      return { ok: false, reason: `bobber_cap:${bid}=${(next.bobberTiers || {})[bid]}` };
  }

  // Pearl upgrades with hard maxLevel in-game
  for (const [id, max] of Object.entries(PA_PEARL_UPGRADE_MAXLEVEL)) {
    if (((next.pearlUpgrades || {})[id] || 0) > max)
      return { ok: false, reason: `upgrade_cap:${id}=${(next.pearlUpgrades || {})[id]}>max${max}` };
  }

  // ── First save: no previous state to compare against — absolute caps above are sufficient ──
  if (!prev) return { ok: true };

  // ── Regression detection ──────────────────────────────────────────────────
  // Blocks a lower-progress state from overwriting a real save (reinstall / fresh-state exploit).
  const prevLife = (prev.stats?.lifeCoinsEarned || 0) + (prev.coins || 0);
  const nextLife = (next.stats?.lifeCoinsEarned || 0) + (next.coins || 0);
  const prevZone = PA_ZONE_ORDER.indexOf(prev.stats?.recHighestZone || prev.currentZone || 'pond');
  const nextZone = PA_ZONE_ORDER.indexOf(next.stats?.recHighestZone || next.currentZone || 'pond');
  const prevRods = (prev.ownedRods || []).length;
  const nextRods = (next.ownedRods || []).length;

  // Zone regression: had river+ and now back to pond with almost no coins
  if (prevZone > 0 && nextZone < prevZone && nextLife < prevLife / 20)
    return { ok: false, reason: `zone_regression:${prev.stats?.recHighestZone}->${next.stats?.recHighestZone}` };

  // Rod regression: had 3+ rods and now has 1 with almost no coins
  if (prevRods >= 3 && nextRods <= 1 && nextLife < 1000)
    return { ok: false, reason: `rod_regression:${prevRods}->${nextRods}` };

  // Coin regression: lifetime coins dropped by 99%+ (reinstall default state)
  if (prevLife > 10000 && nextLife < prevLife / 100)
    return { ok: false, reason: `coin_regression:${prevLife}->${nextLife}` };

  // ── Non-consumable fraud check ────────────────────────────────────────────
  // If a non-consumable flag flipped false→true without a verified purchase receipt, reject.
  const NC_FIELDS: Record<string, string> = {
    removeAds:         'remove_ads',
    autoSellPermanent: 'permanent_autoseller',
    expeditionManagerIAP: 'permanent_expedition_manager',
    devSupportOwned:   'dev_support_package',
    devSupportOwned2:  'dev_support_package_2',
  };
  for (const [field, productId] of Object.entries(NC_FIELDS)) {
    if (!prev[field] && next[field]) {
      const verified = await getPAVerifiedProductIds(uid);
      if (!verified.has(productId)) {
        console.warn(`[PA] NC fraud uid=${uid}: ${field} set true without receipt for ${productId}`);
        return { ok: false, reason: `nc_fraud:${field}` };
      }
    }
  }

  return { ok: true };
}

// ── Firebase token verification middleware for PA endpoints ──────────────────
// Reads Authorization: Bearer <token>, verifies with Firebase Admin, and sets
// res.locals.paUid to the authenticated uid. Rejects with 401/503 on failure.
// Supports two token formats:
//   "gcred:<google_oauth_id_token>" — fallback for devices where Firebase token delivery is broken
//   "<firebase_id_token>"           — standard Firebase auth token

// Cache for Google credential → Firebase UID mapping (avoids hitting tokeninfo on every request)
const _gcredCache = new Map<string, { uid: string; exp: number }>();
const _GCRED_CACHE_MAX = 2000;
const _GCRED_CACHE_PRUNE_MS = 10 * 60 * 1000;
let _gcredCacheLastPrune = 0;

function _pruneGcredCache(now = Date.now()): void {
  if (now - _gcredCacheLastPrune < _GCRED_CACHE_PRUNE_MS && _gcredCache.size <= _GCRED_CACHE_MAX) return;
  _gcredCacheLastPrune = now;
  for (const [key, entry] of _gcredCache) {
    if (entry.exp <= now) _gcredCache.delete(key);
  }
  // Map preserves insertion order; discard the oldest still-valid entries if an unusual traffic
  // spike exceeds the cap. They can be safely re-verified on their next request.
  while (_gcredCache.size > _GCRED_CACHE_MAX) {
    const oldest = _gcredCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    _gcredCache.delete(oldest);
  }
}

async function _verifyGoogleCred(googleToken: string): Promise<string> {
  _pruneGcredCache();
  const cacheKey = googleToken.slice(-32);
  const cached   = _gcredCache.get(cacheKey);
  if (cached && Date.now() < cached.exp) return cached.uid;

  const resp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(googleToken)}`);
  const info  = await resp.json() as { sub?: string; email?: string; error_description?: string };
  if (!info.sub) throw new Error(`invalid_google_token: ${info.error_description}`);

  const auth = _paFirebaseAuth!;
  let uid: string;
  try {
    const fbUser = await auth.getUserByProviderUid('google.com', info.sub);
    uid = fbUser.uid;
  } catch {
    if (!info.email) throw new Error('no_email_fallback');
    const fbUser = await auth.getUserByEmail(info.email);
    uid = fbUser.uid;
  }

  _gcredCache.set(cacheKey, { uid, exp: Date.now() + 55 * 60 * 1000 });
  return uid;
}

async function verifyPAToken(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!_paFirebaseAuth) {
    return res.status(503).json({ ok: false, error: 'auth_unavailable' });
  }
  const header = req.headers['authorization'];
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'missing_token' });
  }
  const rawToken = header.slice(7);
  try {
    if (rawToken.startsWith('gcred:')) {
      res.locals.paUid = await _verifyGoogleCred(rawToken.slice(6));
    } else {
      const decoded = await _paFirebaseAuth.verifyIdToken(rawToken);
      res.locals.paUid = decoded.uid;
    }
    next();
  } catch (err: any) {
    console.error('[PA] verifyPAToken failed:', err?.code || err?.message);
    return res.status(401).json({ ok: false, error: 'invalid_token' });
  }
}

// Legacy save endpoint — deliberately left EXACTLY as it was before the multi-device conflict
// work below (owner safety requirement, 2026-10-30: no change may affect any currently-installed
// Android/iOS build's cloud save behavior). No revision check, no 409, unconditional accept — a
// currently-installed app keeps working exactly as it always has. New client builds use
// POST /pa/save-v2 instead (see below); this endpoint stays reachable only until a mandatory
// update has fully retired the last pre-v2 client in the wild.
app.post("/pa/save", verifyPAToken, express.json({ limit: "500kb" }), async (req, res) => {
  const uid  = res.locals.paUid as string; // uid from verified token — never trust body
  const { save } = req.body;
  if (!save || typeof save !== "object")
    return res.status(400).json({ ok: false, error: "invalid_request" });
  const read      = await readPASave(uid);
  if (!read.ok) return res.status(503).json({ ok: false, error: "db_unavailable" });
  const prev      = read.save;
  const prevData  = prev ? JSON.parse(prev.saveJson) : null;
  const check     = await validatePASave(prevData, save, uid);
  if (!check.ok) {
    console.warn(`[PA] Anti-cheat triggered uid=${uid}: ${check.reason}`);
    return res.status(400).json({ ok: false, error: "validation_failed", reason: check.reason });
  }
  const ok = await savePASave(uid, JSON.stringify(save));
  res.json({ ok });
});

// Multi-device conflict protection (owner request, 2026-10-30) — a new, separate endpoint rather
// than changing /pa/save in place, specifically so this cannot affect any already-installed
// client. An EXISTING cloud row only accepts a save whose expectedRevision is a real number
// matching the row's current revision; a brand new uid's first save is always accepted. See
// savePASaveConditional() in db.ts for the exact (and previously buggy, now fixed) WHERE clause.
app.post("/pa/save-v2", verifyPAToken, express.json({ limit: "500kb" }), async (req, res) => {
  const uid  = res.locals.paUid as string; // uid from verified token — never trust body
  const { save, expectedRevision, explicitReset, adoptLocalSave } = req.body;
  if (!save || typeof save !== "object")
    return res.status(400).json({ ok: false, error: "invalid_request" });
  const read      = await readPASave(uid);
  if (!read.ok) return res.status(503).json({ ok: false, error: "db_unavailable" });
  const prev      = read.save;
  const prevData  = prev ? JSON.parse(prev.saveJson) : null;
  const check     = await validatePASave(prevData, save, uid);
  if (!check.ok) {
    console.warn(`[PA] Anti-cheat triggered uid=${uid}: ${check.reason}`);
    return res.status(400).json({ ok: false, error: "validation_failed", reason: check.reason });
  }
  // Explicit reset/overwrite flow — the player already went through the existing cloud-restore
  // prompt and deliberately chose "Overwrite Cloud & Continue" (or confirmed a progress reset);
  // the whole point of that choice is to replace whatever is on the server regardless of its
  // current revision. This stays inside the v2 (revision-tracked) path rather than falling back
  // to the legacy endpoint above, specifically so the client still gets a real, usable revision
  // back to cache afterward — savePASave() itself always bumps revision too (see its own comment
  // in db.ts), it just never checks expectedRevision first.
  if (explicitReset === true) {
    const ok = await savePASave(uid, JSON.stringify(save));
    if (!ok) return res.json({ ok: false });
    const after = await loadPASave(uid);
    return res.json({ ok: true, revision: after ? after.revision : 1 });
  }
  // Opt-in to v2 (owner request, 2026-10-30) — a device that has never cached a revision for this
  // account (hasn't opted in yet) uses Settings → Account → "Save to Cloud" to deliberately make
  // its current local save the new cloud truth, activating the revision-tracked flow for every
  // automatic save from here on (see _adoptLocalSaveAsCloudTruth() in auth.js). Mechanically
  // identical to the explicitReset branch above (unconditional savePASave(), real revision
  // returned) — kept as its own separately-named, separately-commented field rather than reusing
  // explicitReset so the two stay auditably distinct: this is a normal player choosing which
  // already-real device save becomes authoritative, never a progress reset.
  if (adoptLocalSave === true) {
    const ok = await savePASave(uid, JSON.stringify(save));
    if (!ok) return res.json({ ok: false });
    const after = await loadPASave(uid);
    return res.json({ ok: true, revision: after ? after.revision : 1 });
  }
  const normalizedExpected = (typeof expectedRevision === "number" && Number.isFinite(expectedRevision))
    ? expectedRevision : null;
  const result = await savePASaveConditional(uid, JSON.stringify(save), normalizedExpected);
  if (!result.ok) {
    if (result.conflict) {
      return res.status(409).json({
        ok: false, error: "revision_conflict",
        currentRevision: result.currentRevision,
        updatedAt: result.updatedAt,
      });
    }
    return res.json({ ok: false });
  }
  res.json({ ok: true, revision: result.revision });
});

app.get("/pa/load/:uid", verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string; // uid from token — ignores URL param
  const read = await readPASave(uid);
  if (!read.ok) return res.status(503).json({ ok: false, error: "db_unavailable" });
  const data = read.save;
  let corrections = await popPACorrections(uid); // one-shot admin override; null if none pending
  if (corrections && paCorrectionsHaveHives(corrections)) {
    // A game older than the Frozen Pearl Hives would drop them: they wait here until the player has updated.
    const seen = await query(`SELECT build_number FROM pa_player_progress WHERE player_id = $1`, [uid]);
    const build = Number(seen?.[0]?.build_number) || 0; // 0 = not known: delivered as always
    if (build > 0 && build < PA_FROZEN_HIVE_MIN_BUILD) {
      const { now, held } = paSplitHiveCorrections(corrections);
      const pending = await peekPACorrections(uid);
      if (await setPACorrections(uid, paMergeHiveCorrections(pending?.corrections || null, held))) corrections = now;
      else console.error('[corrections] held Frozen Pearl Hives could not be stored', uid, JSON.stringify(held));
    }
  }
  if (!data) return res.json({ ok: true, save: null, revision: 0, ...(corrections ? { corrections } : {}) });
  res.json({ ok: true, save: JSON.parse(data.saveJson), revision: data.revision, updatedAt: data.updatedAt, ...(corrections ? { corrections } : {}) });
});

// Lightweight revision check (owner request, 2026-10-30) — used by the client on cold start and
// real foreground/resume to detect "another device has saved more recently than what I know
// about" BEFORE this device's autosave would otherwise push and risk a 409. Deliberately does
// NOT touch pa_corrections (unlike /pa/load/:uid, whose corrections are one-shot/popped) and does
// NOT return the (potentially large) save payload, so it's safe to call on every resume.
app.get("/pa/save-revision/:uid", verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const read = await readPASave(uid);
  if (!read.ok) return res.status(503).json({ ok: false, error: "db_unavailable" });
  const data = read.save;
  if (!data) return res.json({ ok: true, revision: 0, updatedAt: null });
  res.json({ ok: true, revision: data.revision, updatedAt: data.updatedAt });
});

// Mythics use real elapsed time and a server-owned exponential draw. Time advances
// only while the authoritative cloud save has active Open Seas automation or working
// Submarines in the Abyss; the clock runs once however many zones are active.
// A pending reward is tied to one of those active zones.
app.get('/pa/mythic/status', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  // Serialize this player's status/claim requests. This is only a narrow race-condition
  // guard: two devices must not consume the same pending Mythic at the same time.
  const mythicLock = await getPool()?.connect();
  if (!mythicLock) return res.status(503).json({ ok:false, error:'state_unavailable' });
  await mythicLock.query(`SELECT pg_advisory_lock(hashtext($1))`, ['pa-mythic:' + uid]);
  try {
  const zone = typeof req.query.zone === 'string' ? req.query.zone : '';
  const claim = req.query.claim === '1' && !!PA_MYTHIC_ZONES[zone];
  const saveRow = await loadPASave(uid);
  let save: any = {};
  try { save = saveRow ? JSON.parse(saveRow.saveJson) : {}; } catch { save = {}; }
  // Only the freshly calculated value enters the authoritative DB high-water mark.
  // Never trust the client-save highestFortune field as authority.
  const calculatedFortune = paFortuneRaw(save);
  const activeZones = paMythicActiveZones(save);

  await query(
    `INSERT INTO pa_mythic_state (uid, fortune_level, fortune_high_water, hazard_target, active_zones_json)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (uid) DO NOTHING`,
    [uid, calculatedFortune, calculatedFortune, paMythicTarget(), JSON.stringify(activeZones)]
  );
  const stateRows = await query(`SELECT * FROM pa_mythic_state WHERE uid = $1`, [uid]);
  if (!stateRows?.length) return res.status(503).json({ ok:false, error:'state_unavailable' });
  const state: any = stateRows[0];
  const fortune = Math.max(calculatedFortune, Math.max(0, Number(state.fortune_high_water)||0));
  // Existing rows created before unlimited Fortune have no high-water value yet.
  // Migrate those rows at the current authoritative Fortune so their first
  // evaluation cannot be penalized by the retired 0-100 score.
  const previousFortune = state.fortune_high_water == null
    ? fortune
    : Math.max(0, Number(state.fortune_level) || 0);
  const nowMs = Date.now();
  const lastEvalMs = new Date(state.last_eval_at).getTime();
  const cooldownUntilMs = state.cooldown_until ? new Date(state.cooldown_until).getTime() : null;
  const elapsedMs = paMythicEligibleElapsed(lastEvalMs, nowMs, cooldownUntilMs);
  let previousActiveZones: string[] = [];
  try { previousActiveZones = JSON.parse(state.active_zones_json || '[]'); } catch { previousActiveZones = []; }
  previousActiveZones = previousActiveZones.filter(id => !!PA_MYTHIC_ZONES[id]).slice(0, 4); // 2 Open Seas + 2 Abyss
  const ancientSignalsMult = paMythicAncientSignalsMult(save);
  let progress = paMythicAdvance(Number(state.hazard_progress) || 0, elapsedMs, previousFortune, previousActiveZones, ancientSignalsMult);
  let pending = !!state.pending || progress >= Number(state.hazard_target);
  let pendingZone = typeof state.pending_zone === 'string' ? state.pending_zone : null;
  if (pending) pendingZone = paMythicResolvePendingZone(pendingZone, previousActiveZones, activeZones);
  await query(
    `UPDATE pa_mythic_state SET fortune_level=$2, fortune_high_water=$3, hazard_progress=$4,
       last_eval_at=now(), pending=$5, pending_zone=$6, active_zones_json=$7, updated_at=now() WHERE uid=$1`,
    [uid, fortune, fortune, progress, pending, pendingZone, JSON.stringify(activeZones)]
  );

  const beforeRows = await query(`SELECT item_id, caught, available FROM pa_mythic_items WHERE uid=$1`, [uid]);
  const before: Record<string, number> = {};
  const available: Record<string, number> = {};
  for (const row of beforeRows || []) {
    before[String(row.item_id)] = Number(row.caught) || 0;
    available[String(row.item_id)] = Number(row.available) || 0;
  }
  let event: any = null;

  if (claim && pending && pendingZone && paMythicCanClaim(zone, pendingZone, activeZones)) {
    // The conditional update makes delivery single-use even if two devices claim together.
    const consumed = await query(
      `UPDATE pa_mythic_state SET pending=false, pending_zone=NULL, hazard_progress=0, hazard_target=$2,
         cooldown_until=now() + ($3 * interval '1 millisecond'),
         last_eval_at=now(), updated_at=now() WHERE uid=$1 AND pending=true RETURNING uid`,
      [uid, paMythicTarget(), PA_MYTHIC_COOLDOWN_MS]
    );
    if (consumed?.length) {
      const itemId = paMythicPick(pendingZone, before);
      if (itemId) {
        const itemRows = await query(
          `INSERT INTO pa_mythic_items (uid,item_id,caught,available,first_caught_at)
           VALUES ($1,$2,1,1,now())
           ON CONFLICT (uid,item_id) DO UPDATE SET
             caught=pa_mythic_items.caught+1,
             available=pa_mythic_items.available+1,
             updated_at=now()
           RETURNING caught, available`,
          [uid, itemId]
        );
        const caught = Number(itemRows?.[0]?.caught) || 1;
        before[itemId] = caught;
        available[itemId] = Number(itemRows?.[0]?.available) || 0;
        // Global discoverer count for the catch popup's "N players have found this before you"
        // line — one row per player per item (PK uid,item_id), so COUNT(*) is exact.
        const globalRows = await query(`SELECT COUNT(*)::int AS n FROM pa_mythic_items WHERE item_id=$1`, [itemId]);
        event = { itemId, isFirst:caught === 1, zone:pendingZone, globalPlayerCount: Number(globalRows?.[0]?.n) || 0, yourCatchCount: caught };
        pending = false;
        progress = 0;
      }
    }
  }

  // Worldwide place per discovered item (player request 2026-11-13): shown in the Mythics view.
  const ranks = await paMythicRanks(uid);
  if (event && ranks[event.itemId]) event.rank = ranks[event.itemId].rank;
  res.json({ ok:true, fortuneLevel:fortune, meanDays:paMythicMeanDays(fortune) / ancientSignalsMult, pending, discoveries:before, available, event, ranks });
  } finally {
    await mythicLock.query(`SELECT pg_advisory_unlock(hashtext($1))`, ['pa-mythic:' + uid]).catch(() => {});
    mythicLock.release();
  }
});

// Cthulhu Corruption: Corrupted Mythics (paMythic.ts). Same claim pattern as /pa/mythic/status:
// a pending find is claimed by a catch in its zone (?zone=...&claim=1).
// Release lock (audit 2026-12-06): off unless the server variable PA_CC_MYTHIC_ENABLED is "1". Off, the
// route changes nothing and returns disabled:true. Items already found stay sellable via /pa/mythic/sell.
// Progress (audit 2026-12-06): only up to the time of the latest cloud save, and a stretch counts only
// where the route configuration confirmed at the previous evaluation AND the one in this save both
// catch in the Patch zone. A row with no confirmed configuration keeps its progress and starts a new
// count from the save time. The pending find is consumed and the item added in one transaction.
function paCcMythicReleased(): boolean { return process.env.PA_CC_MYTHIC_ENABLED === '1'; }
app.get('/pa/cc-mythic/status', verifyPAToken, async (req, res) => {
  if (!paCcMythicReleased()) return res.json({ ok:true, disabled:true, pending:false, pendingZone:null, discoveries:{}, available:{}, ranks:{}, event:null });
  const uid = res.locals.paUid as string;
  const pool = getPool();
  if (!pool) return res.status(503).json({ ok:false, error:'state_unavailable' });
  const client = await pool.connect().catch((error) => {
    console.error('[cc-mythic] connection failed:', error?.message);
    return null;
  });
  if (!client) return res.status(503).json({ ok:false, error:'state_unavailable' });
  const lockKey = ['pa-cc-mythic:' + uid];
  let locked = false;
  // Every read and write uses this connection while the session lock is held.
  const queryRows = async (sql: string, params?: any[]) => (await client.query(sql, params)).rows;
  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', lockKey);
    locked = true;
    const zone = typeof req.query.zone === 'string' ? req.query.zone : '';
    const claim = req.query.claim === '1' && PA_CC_MYTHIC_ZONES.includes(zone);
    const saveRow = await loadPASave(uid, queryRows);
    let save: any = {};
    try { save = saveRow ? JSON.parse(saveRow.saveJson) : {}; } catch { save = {}; }
    const fortuneRows = await queryRows(`SELECT fortune_high_water FROM pa_mythic_state WHERE uid=$1`, [uid]);
    const fortune = Math.max(paFortuneRaw(save), Math.max(0, Number(fortuneRows?.[0]?.fortune_high_water) || 0));
    await queryRows(
      `INSERT INTO pa_cc_mythic_state (uid, hazard_target) VALUES ($1, $2) ON CONFLICT (uid) DO NOTHING`,
      [uid, paMythicTarget()]
    );
    const rows = await queryRows(`SELECT * FROM pa_cc_mythic_state WHERE uid=$1`, [uid]);
    if (!rows?.length) return res.status(503).json({ ok:false, error:'state_unavailable' });
    const state: any = rows[0];
    const nowMs = Date.now();
    const lastEvalMs = new Date(state.last_eval_at).getTime();
    const savedRaw = Number(save?._savedAt) || (saveRow?.updatedAt ? new Date(saveRow.updatedAt as any).getTime() : 0);
    const saveAtMs = paCcMythicSettledAt(save, Math.min(nowMs, Number.isFinite(savedRaw) ? savedRaw : 0));
    const cfgNow = paCcMythicRouteCfg(save);
    let cfgPrev: any = null;
    try { cfgPrev = state.route_cfg ? paCcMythicNormCfg(JSON.parse(state.route_cfg), save) : null; } catch { cfgPrev = null; }
    const routeLog = Array.isArray(save?.corruption?.routeLog) ? save.corruption.routeLog : [];
    const signals = paMythicAncientSignalsMult(save);
    const meanMs = paCcMythicMeanMs(save, fortune);
    let progress = Math.max(0, Number(state.hazard_progress) || 0);
    let evalAtMs = lastEvalMs;
    let eligZone: string | null = null;
    if (!cfgPrev && !routeLog.length) {
      // Unknown earlier route: keep what was earned, count from the save time onwards.
      if (saveAtMs > 0) evalAtMs = saveAtMs;
    } else if (saveAtMs > lastEvalMs) {
      // Each logged route change ends the old route at its own time (client corruption.routeLog).
      const elig = paCcMythicEligibleRoutes(save, paCcMythicRoutePeriods(save, cfgPrev, lastEvalMs, saveAtMs));
      progress += elig.ms * Math.max(1, Math.min(1.2, signals)) / meanMs;
      eligZone = elig.zone;
      evalAtMs = saveAtMs;
    }
    let pending = !!state.pending || progress >= Number(state.hazard_target);
    let pendingZone: string | null = typeof state.pending_zone === 'string' ? state.pending_zone : null;
    if (pending && !pendingZone) pendingZone = eligZone;
    if (pending && !pendingZone) pending = false; // no zone yet: keep the progress, decide on the next eligible stretch
    await queryRows(
      `UPDATE pa_cc_mythic_state SET hazard_progress=$2, pending=$3, pending_zone=$4, last_eval_at=to_timestamp($5 / 1000.0),
          route_cfg=$6, updated_at=now() WHERE uid=$1`,
      [uid, progress, pending, pendingZone, Math.max(lastEvalMs, evalAtMs), JSON.stringify(cfgNow)]
    );
    let event: any = null;
    if (claim && pending && pendingZone === zone) {
      const itemId = 'ccm_' + zone;
      let caught = 0;
      try {
        caught = await paCcMythicClaim(client, uid, zone, paMythicTarget());
      } catch (e) {
        console.error('[cc-mythic] claim failed, pending find kept:', (e as any)?.message);
        return res.status(500).json({ ok:false, error:'claim_failed', pending:true, pendingZone });
      }
      if (caught > 0) {
        const globalRows = await queryRows(`SELECT COUNT(*)::int AS n FROM pa_mythic_items WHERE item_id=$1`, [itemId]);
        event = { itemId, isFirst: caught === 1, zone, globalPlayerCount: Number(globalRows?.[0]?.n) || 0, yourCatchCount: caught };
        pending = false; pendingZone = null; progress = 0;
      }
    }
    const itemRows = await queryRows(`SELECT item_id, caught, available FROM pa_mythic_items WHERE uid=$1 AND item_id = ANY($2)`, [uid, PA_CC_MYTHIC_ITEMS]);
    const discoveries: Record<string, number> = {}, available: Record<string, number> = {};
    for (const r of itemRows || []) { discoveries[String(r.item_id)] = Number(r.caught) || 0; available[String(r.item_id)] = Number(r.available) || 0; }
    const allRanks = await paMythicRanks(uid, queryRows);
    const ranks: Record<string, { rank: number; total: number }> = {};
    for (const id of PA_CC_MYTHIC_ITEMS) if (allRanks[id]) ranks[id] = allRanks[id];
    if (event && ranks[event.itemId]) { event.rank = ranks[event.itemId].rank; event.rankTotal = ranks[event.itemId].total; }
    res.json({ ok:true, fortuneLevel:fortune, meanDays: meanMs / 86400000 / Math.max(1, Math.min(1.2, signals)), pending, pendingZone, discoveries, available, ranks, event });
  } catch (error) {
    console.error('[cc-mythic] status failed:', (error as Error)?.message);
    return res.status(503).json({ ok:false, error:'state_unavailable' });
  } finally {
    let unlocked = false;
    try {
      if (locked) {
        const result = await client.query('SELECT pg_advisory_unlock(hashtext($1)) AS unlocked', lockKey);
        unlocked = result.rows[0]?.unlocked === true;
      }
    } catch (error) {
      console.error('[cc-mythic] unlock failed:', (error as Error)?.message);
    } finally {
      // Drop the session if the lock state is uncertain.
      client.release(!unlocked);
    }
  }
});

// Read-only, non-mutating stats lookup for one item — powers the localhost "Simulate" debug
// buttons (so the dev-only catch-popup preview shows real global/own counts instead of fakes)
// and is otherwise unused by the normal claim flow, which already computes this inline above.
// { itemId: { rank, total } } for every item this player has found. rank = 1 + the number of
// players whose first catch of the item came earlier (ties broken by uid so places are stable).
async function paMythicRanks(uid: string, queryRows = query): Promise<Record<string, { rank: number; total: number }>> {
  const rows = await queryRows(
    `SELECT m.item_id,
            (SELECT COUNT(*)::int FROM pa_mythic_items o
              WHERE o.item_id = m.item_id
                AND (o.first_caught_at < m.first_caught_at
                     OR (o.first_caught_at = m.first_caught_at AND o.uid < m.uid))) + 1 AS rank,
            (SELECT COUNT(*)::int FROM pa_mythic_items o WHERE o.item_id = m.item_id) AS total
       FROM pa_mythic_items m WHERE m.uid = $1`,
    [uid]
  );
  const out: Record<string, { rank: number; total: number }> = {};
  for (const r of rows || []) out[String(r.item_id)] = { rank: Number(r.rank) || 1, total: Number(r.total) || 1 };
  return out;
}

app.get('/pa/mythic/item-stats', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const itemId = typeof req.query.itemId === 'string' ? req.query.itemId : '';
  const validItems = new Set([...Object.values(PA_MYTHIC_ZONES).flat(), ...PA_CC_MYTHIC_ITEMS]);
  if (!validItems.has(itemId)) return res.status(400).json({ ok:false, error:'invalid_item' });
  const [globalRows, yourRows] = await Promise.all([
    query(`SELECT COUNT(*)::int AS n FROM pa_mythic_items WHERE item_id=$1`, [itemId]),
    query(`SELECT caught FROM pa_mythic_items WHERE uid=$1 AND item_id=$2`, [uid, itemId]),
  ]);
  const ranks = await paMythicRanks(uid);
  res.json({
    ok: true,
    itemId,
    globalPlayerCount: Number(globalRows?.[0]?.n) || 0,
    yourCatchCount: Number(yourRows?.[0]?.caught) || 0,
    rank: ranks[itemId] ? ranks[itemId].rank : null,
    rankTotal: ranks[itemId] ? ranks[itemId].total : null,
  });
});

app.post('/pa/mythic/sell', verifyPAToken, express.json({ limit:'5kb' }), async (req, res) => {
  const uid = res.locals.paUid as string;
  const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
  const validItems = new Set([...Object.values(PA_MYTHIC_ZONES).flat(), ...PA_CC_MYTHIC_ITEMS]);
  if (!validItems.has(itemId)) return res.status(400).json({ ok:false, error:'invalid_item' });
  const client = await getPool()?.connect();
  if (!client) return res.status(503).json({ ok:false, error:'state_unavailable' });
  try {
    await client.query('BEGIN');
    const sold = await client.query(
      `UPDATE pa_mythic_items SET available=available-1, updated_at=now()
       WHERE uid=$1 AND item_id=$2 AND available>0 RETURNING available`,
      [uid, itemId]
    );
    if (!sold.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ ok:false, error:'no_duplicate_available' });
    }
    const saveRows = await client.query(`SELECT save_json FROM pa_save_data WHERE uid=$1 FOR UPDATE`, [uid]);
    let save: any = {};
    try { save = saveRows.rows.length ? JSON.parse(saveRows.rows[0].save_json) : {}; } catch { save = {}; }
    // Keep legitimate unsynced local diamonds too; this endpoint is persistence plumbing,
    // not a new server-authoritative currency system.
    save.diamonds = Math.max(0, Number(save.diamonds) || 0, Number(req.body?.currentDiamonds) || 0) + 25;
    await client.query(
      `INSERT INTO pa_save_data (uid, save_json, updated_at) VALUES ($1,$2,now())
       ON CONFLICT (uid) DO UPDATE SET save_json=EXCLUDED.save_json, updated_at=now()`,
      [uid, JSON.stringify(save)]
    );
    await client.query('COMMIT');
    await addTrustedDiamonds(uid, 25);
    res.json({ ok:true, diamonds:25, totalDiamonds:save.diamonds, remaining:Number(sold.rows[0].available) || 0 });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[PA Mythic] sell failed:', err);
    res.status(503).json({ ok:false, error:'sell_failed' });
  } finally {
    client.release();
  }
});

// In-app account deletion. The authenticated token is the sole source of the UID;
// neither URL nor request body can select a different account. Database data is
// deleted first and Firebase Auth second, allowing a safe authenticated retry if a
// transient database error occurs.
app.delete('/pa/account', verifyPAToken, async (_req, res) => {
  const uid = res.locals.paUid as string;
  const dataDeleted = await deletePAAccountData(uid);
  if (!dataDeleted) return res.status(503).json({ ok: false, error: 'delete_data_failed' });

  try {
    await _paFirebaseAuth!.deleteUser(uid);
    for (const [key, cached] of _gcredCache.entries()) {
      if (cached.uid === uid) _gcredCache.delete(key);
    }
    return res.json({ ok: true });
  } catch (err: any) {
    // deleteUser is idempotent from the product's perspective: if a retry reaches
    // an already-deleted Firebase user, all account data is already gone.
    if (err?.code === 'auth/user-not-found') return res.json({ ok: true });
    console.error('[PA] Firebase account deletion failed:', err?.code || err?.message);
    return res.status(503).json({ ok: false, error: 'delete_auth_failed' });
  }
});

// Bump PA_MIN_CLIENT_VERSION when a forced update is required
// Bump PA_LATEST_VERSION with every new release (shows soft "update available" banner)
// Public landing page — used for PixelPicked badge verification and general info
app.get("/", (_req, res) => {
  res.send(`<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Patient Angler — Idle Fishing</title><style>body{margin:0;background:#0d1117;color:#c9d1d9;font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;gap:20px;text-align:center}h1{font-size:1.6rem;margin:0}p{color:#8b949e;margin:0;font-size:0.95rem}a{color:#58a6ff}</style></head><body><h1>🎣 Patient Angler — Idle Fishing</h1><p>Android idle fishing game — available on Google Play.</p><a href="https://play.google.com/store/apps/details?id=com.henlygames.patientangler" target="_blank" rel="noopener">View on Google Play</a><a href="https://pixelpicked.com/game/5kzrchCPja3/patient-angler-idle-fishing/" target="_blank" rel="noopener"><img src="https://api.pixelpicked.com/badges/5kzrchCPja3/live.png?theme=dark" width="250" height="54" alt="Approved on PixelPicked"></a></body></html>`);
});

const PA_MIN_CLIENT_VERSION = "v0.1.5";
const PA_LATEST_VERSION     = "v1.0.8.37"; // Build 800 [Production] — owner confirmed live on Play (2026-12-26)
// Store 2026-11-09.

// iOS ships its own native App Store version numbers (e.g. "1.0.9"), set independently
// from Android's build number / versionName above. The iOS client compares itself only
// against these two values, never against PA_MIN_CLIENT_VERSION/PA_LATEST_VERSION.
const PA_IOS_MIN_CLIENT_VERSION = "v1.0";
const PA_IOS_LATEST_VERSION     = "v1.0.33"; // live on the App Store (approved 2026-12-31)
// Temporary compatibility switch for iOS 1.0.9 (Build 51), which predates the
// ?platform=ios client fix and would otherwise compare itself against Android.
// Set to false when iOS 1.0.10 is live.
const PA_LEGACY_IOS_VERSION_CHECK_DISABLED = true;
// Set to null when there is no active announcement.
// track: 'internal' = only shown to vX.X.X.X.X builds; 'production' = only shown to vX.X.X.X builds; omit for both.
// minBuild: first versionCode that should show the popup.
// texts: localized announcement body keyed by locale code; 'en' is the required fallback.
// v1.0.8.18 Build 643 [Production] (Android, 2026-11-09)
// v1.0.8.19 Build 647 [Production] (Android + iOS 1.0.19, 2026-11-09)
// v1.0.8.22 Build 656 [Production] (Android + iOS 1.0.20, 2026-11-14)
// v1.0.8.23 Build 674 [Production] (Android + iOS, 2026-11-19)
// v1.0.8.24 Build 685 [Production] (Android + iOS 1.0.22, 2026-11-25)
// v1.0.8.31 Build 727 [Production] (Android only, 2026-12-07)
// v1.0.8.32 Build 730 [Production] (Android + iOS 1.0.28, 2026-12-09)
// v1.0.8.33 Build 737 [Production] (Android + iOS 1.0.29, 2026-12-11)
// v1.0.8.34 Build 752 [Production] (Android + iOS 1.0.30, 2026-12-16)
// v1.0.8.35 Build 764 [Production] (Android only, 2026-12-18)
// v1.0.8.36 Build 783 [Production] (Android + iOS 1.0.31, 2026-12-21)
// v1.0.8.37 Build 800 [Production] (Android + iOS 1.0.32, 2026-12-26)
// v1.0.8.40 Build 806 [Production] (Android only, 2027-01-01)
type PaAnnouncement = { track?: 'internal' | 'production'; minBuild: number; texts: Record<string, string> };
const PA_ANNOUNCEMENT: PaAnnouncement | null = {
  track: 'production',
  minBuild: 806,
  texts: {
    "en": "• Spawns of Cthulhu now fly in every direction, and tapping them no longer opens menus by accident\n• New Temple upgrade, Scavenged Tablets: Spawns caught by your Seagull drop Ancient Tablets more often, up to 25%\n• Abyssal Conch: a new button in the Seagull's menu turns auto-catching Spawns on and off. It starts off\n• While the Seagull is active and auto-catch is off, Spawns you catch by hand drop 25% more Ancient Tablets\n• New: Upgrade All button for Rods and Bait; Automation Income Packages can be opened in every shop tab\n• New: Instant Completion in the Maelstrom\n• New: a weather icon next to every open zone in the zone menu\n• New: Flee button to leave a boss encounter\n• Expeditions respect your reserves while the game is closed, and lost vessels are replaced at once\n• Fixed: Popping Cork circle on top of a Ghost Ship, wrong isle name, long times in the Buff Tracker, Dash in New Beginnings",
    "et": "• Spawn of Cthulhu lendab nüüd igas suunas ja selle puudutamine ei ava enam kogemata menüüsid\n• Uus Temple'i täiustus Scavenged Tablets: Seagulli püütud Spawnid annavad sagedamini Ancient Tableteid, kuni 25%\n• Abyssal Conch: Seagulli menüüs on uus nupp, mis lülitab Spawnide automaatpüügi sisse ja välja. Alguses on see väljas\n• Kui Seagull on aktiivne ja see nupp on väljas, annavad käsitsi püütud Spawnid 25% rohkem Ancient Tableteid\n• Uus: Upgrade All nupp õngedele ja söötadele; Automation Income Package'eid saab avada igas poe vahekaardis\n• Uus: Instant Completion Maelstromis\n• Uus: tsoonide menüüs on iga avatud tsooni juures ilmaikoon\n• Uus: Flee nupp bossi kohtumisest lahkumiseks\n• Ekspeditsioonid arvestavad reserve ka siis, kui mäng on suletud, ja kaotatud laevad asendatakse kohe\n• Parandatud: Popping Corki ring Ghost Shipi peal, vale saare nimi, pikad ajad Buff Trackeris, Dash New Beginningsis",
    "de": "• Die Brut des Cthulhu fliegt jetzt in alle Richtungen, und beim Antippen öffnen sich keine Menüs mehr aus Versehen\n• Neue Tempelverbesserung „Gesammelte Tafeln“: Von deiner Möwe gefangene Brut gibt öfter antike Tafeln, bis zu 25 %\n• Tiefseemuschel: Eine neue Taste im Menü der Möwe schaltet das automatische Fangen der Brut ein und aus. Am Anfang ist es aus\n• Ist die Möwe aktiv und das automatische Fangen aus, gibt von Hand gefangene Brut 25 % mehr antike Tafeln\n• Neu: „Alle aufwerten“ für Angelruten und Köder; Automatisierungs-Einkommenspakete lassen sich in jedem Shop-Tab öffnen\n• Neu: Der Mahlstrom lässt sich sofort vollenden\n• Neu: ein Wettersymbol neben jeder offenen Zone im Zonenmenü\n• Neu: Fliehen-Taste, um eine Boss-Begegnung zu verlassen\n• Expeditionen beachten deine Reserven auch bei geschlossenem Spiel, und verlorene Schiffe werden sofort ersetzt\n• Behoben: Knallposen-Kreis über einem Geisterschiff, falscher Inselname, lange Zeiten im Buff Tracker, Dash in New Beginnings",
    "el": "• Οι Γόνοι του Κθούλου πετούν πλέον προς κάθε κατεύθυνση και το πάτημά τους δεν ανοίγει πια μενού κατά λάθος\n• Νέα αναβάθμιση του Ναού «Πινακίδες του γλάρου»: οι Γόνοι που πιάνει ο γλάρος σου αφήνουν πιο συχνά αρχαίες πινακίδες, έως 25%\n• Κοχύλι της Αβύσσου: ένα νέο κουμπί στο μενού του γλάρου ανοίγει και κλείνει την αυτόματη σύλληψη των Γόνων. Στην αρχή είναι κλειστή\n• Όταν ο γλάρος είναι ενεργός και η αυτόματη σύλληψη κλειστή, οι Γόνοι που πιάνεις με το χέρι αφήνουν 25% περισσότερες αρχαίες πινακίδες\n• Νέο: κουμπί «Αναβάθμιση όλων» για καλάμια και δολώματα· τα πακέτα εισοδήματος αυτοματισμού ανοίγουν σε κάθε καρτέλα του καταστήματος\n• Νέο: άμεση ολοκλήρωση του Μάελστρομ\n• Νέο: εικονίδιο καιρού δίπλα σε κάθε ανοιχτή ζώνη στο μενού ζωνών\n• Νέο: κουμπί φυγής για να αφήσεις μια συνάντηση με αρχηγό\n• Οι αποστολές σέβονται τα αποθέματά σου και όταν το παιχνίδι είναι κλειστό, και τα χαμένα σκάφη αντικαθίστανται αμέσως\n• Διορθώθηκαν: ο κύκλος του φελλού παφλασμού πάνω σε πλοίο φάντασμα, λάθος όνομα νησιού, μεγάλοι χρόνοι στο Buff Tracker, το Dash στο New Beginnings",
    "es": "• Los Engendros de Cthulhu ahora vuelan en todas las direcciones y tocarlos ya no abre menús por accidente\n• Nueva mejora del Templo «Tablillas de la gaviota»: los Engendros atrapados por tu gaviota sueltan tablillas antiguas más a menudo, hasta el 25 %\n• Caracola abisal: un nuevo botón en el menú de la gaviota activa y desactiva la captura automática de Engendros. Al principio está desactivada\n• Con la gaviota activa y la captura automática desactivada, los Engendros que atrapas a mano sueltan un 25 % más de tablillas antiguas\n• Nuevo: botón «Mejorar todo» para cañas y cebos; los paquetes de ingresos de automatización se pueden abrir en cada pestaña de la tienda\n• Nuevo: finalización instantánea del Maelstrom\n• Nuevo: un icono del tiempo junto a cada zona abierta en el menú de zonas\n• Nuevo: botón Huir para abandonar un encuentro con un jefe\n• Las expediciones respetan tus reservas con el juego cerrado y los barcos perdidos se reemplazan al instante\n• Corregido: círculo del flotador sonoro sobre un barco fantasma, nombre de isla incorrecto, tiempos largos en el Buff Tracker, Dash en New Beginnings",
    "fr": "• Les Rejetons de Cthulhu volent désormais dans toutes les directions, et les toucher n’ouvre plus de menus par accident\n• Nouvelle amélioration du Temple « Tablettes de la mouette » : les Rejetons capturés par votre mouette donnent plus souvent des tablettes anciennes, jusqu’à 25 %\n• Conque abyssale : un nouveau bouton dans le menu de la mouette active et désactive la capture automatique des Rejetons. Elle est désactivée au départ\n• Quand la mouette est active et la capture automatique désactivée, les Rejetons capturés à la main donnent 25 % de tablettes anciennes en plus\n• Nouveau : bouton « Tout améliorer » pour les cannes et les appâts ; les forfaits de revenus d’automatisation s’ouvrent dans chaque onglet de la boutique\n• Nouveau : achèvement instantané du Maelström\n• Nouveau : une icône météo à côté de chaque zone ouverte dans le menu des zones\n• Nouveau : bouton Fuir pour quitter une rencontre avec un boss\n• Les expéditions respectent vos réserves quand le jeu est fermé, et les navires perdus sont remplacés aussitôt\n• Corrigé : cercle du flotteur popper sur un navire fantôme, mauvais nom d’île, longues durées dans le Buff Tracker, Dash dans New Beginnings",
    "id": "• Anak Cthulhu kini terbang ke segala arah, dan mengetuknya tidak lagi membuka menu secara tidak sengaja\n• Peningkatan Kuil baru “Prasasti Camar”: Anak Cthulhu yang ditangkap camarmu lebih sering memberi Prasasti Kuno, hingga 25%\n• Keong Laut Abyss: tombol baru di menu camar menyalakan dan mematikan tangkapan otomatis Anak Cthulhu. Awalnya mati\n• Saat camar aktif dan tangkapan otomatis mati, Anak Cthulhu yang kamu tangkap sendiri memberi 25% lebih banyak Prasasti Kuno\n• Baru: tombol Tingkatkan Semua untuk joran dan umpan; Paket Pendapatan Otomatisasi bisa dibuka di setiap tab toko\n• Baru: penyelesaian instan di Maelstrom\n• Baru: ikon cuaca di samping setiap zona yang terbuka di menu zona\n• Baru: tombol Kabur untuk meninggalkan pertemuan dengan bos\n• Ekspedisi mematuhi cadanganmu saat game ditutup, dan kapal yang hilang langsung diganti\n• Diperbaiki: lingkaran pelampung letup di atas Kapal Hantu, nama pulau yang salah, waktu panjang di Buff Tracker, Dash di New Beginnings",
    "it": "• Le Progenie di Cthulhu ora volano in ogni direzione e toccarle non apre più menu per sbaglio\n• Nuovo potenziamento del Tempio «Tavolette del gabbiano»: le Progenie catturate dal tuo gabbiano lasciano più spesso tavolette antiche, fino al 25%\n• Conchiglia abissale: un nuovo pulsante nel menu del gabbiano attiva e disattiva la cattura automatica delle Progenie. All'inizio è disattivata\n• Con il gabbiano attivo e la cattura automatica disattivata, le Progenie catturate a mano lasciano il 25% di tavolette antiche in più\n• Novità: pulsante «Migliora tutto» per canne ed esche; i pacchetti di reddito di automazione si aprono in ogni scheda del negozio\n• Novità: completamento istantaneo del Maelstrom\n• Novità: un'icona meteo accanto a ogni zona aperta nel menu delle zone\n• Novità: pulsante Fuggi per lasciare un incontro con un boss\n• Le spedizioni rispettano le tue riserve a gioco chiuso e le navi perse vengono sostituite subito\n• Risolto: cerchio del galleggiante popper sopra una nave fantasma, nome dell'isola sbagliato, tempi lunghi nel Buff Tracker, Dash in New Beginnings",
    "ja": "• クトゥルフの落とし子があらゆる方向に飛ぶようになり、タップしても誤ってメニューが開かなくなりました\n• 神殿の新アップグレード「カモメの石板」：カモメが捕まえた落とし子から古代の石板が出やすくなります（最大25%）\n• 深淵のほら貝：カモメのメニューの新しいボタンで、落とし子の自動捕獲をオン／オフできます。最初はオフです\n• カモメがアクティブで自動捕獲がオフの間は、手動で捕まえた落とし子から手に入る古代の石板が25%増える\n• 新機能：釣り竿とベイトの「すべて強化」ボタン。自動化収入パッケージはショップのどのタブでも開けます\n• 新機能：大渦の即時完成\n• 新機能：ゾーンメニューで、開放済みの各ゾーンの横に天気アイコンを表示\n• 新機能：ボスとの遭遇から離れる「逃げる」ボタン\n• ゲームを閉じている間も遠征が予備数を守り、失った船はすぐに補充されます\n• 修正：幽霊船と重なったポッピングコルクの円、島の名前の誤り、Buff Trackerの長い時間表示、New BeginningsのDash",
    "ko": "• 크툴루의 자손이 이제 모든 방향으로 날아다니며, 탭해도 실수로 메뉴가 열리지 않습니다\n• 새로운 사원 업그레이드 ‘갈매기의 석판’: 갈매기가 잡은 자손이 고대 석판을 더 자주 줍니다(최대 25%)\n• 심연의 소라: 갈매기 메뉴의 새 버튼으로 자손 자동 포획을 켜고 끌 수 있습니다. 처음에는 꺼져 있습니다\n• 갈매기가 활성 상태이고 자동 포획이 꺼져 있으면 직접 잡은 자손이 고대 석판을 25% 더 줍니다\n• 신규: 낚싯대와 미끼의 ‘모두 업그레이드’ 버튼. 자동화 소득 패키지를 상점의 모든 탭에서 열 수 있습니다\n• 신규: 대소용돌이 즉시 완성\n• 신규: 구역 메뉴에서 열린 구역마다 옆에 날씨 아이콘 표시\n• 신규: 보스와의 조우에서 벗어나는 도망치기 버튼\n• 게임을 닫아도 탐험이 예비 수량을 지키며, 잃은 배는 바로 교체됩니다\n• 수정: 유령선 위에 겹친 팝핑 코르크 원, 잘못된 섬 이름, Buff Tracker의 긴 시간 표시, New Beginnings의 Dash",
    "nl": "• Het Gebroed van Cthulhu vliegt nu alle kanten op, en erop tikken opent niet meer per ongeluk menu's\n• Nieuwe Tempel-upgrade ‘Tabletten van de meeuw’: gebroed dat je meeuw vangt geeft vaker oude tabletten, tot 25%\n• Diepzeeschelp: een nieuwe knop in het menu van de meeuw zet het automatisch vangen van gebroed aan en uit. In het begin staat het uit\n• Als de meeuw actief is en automatisch vangen uit staat, geeft gebroed dat je met de hand vangt 25% meer oude tabletten\n• Nieuw: knop ‘Alles upgraden’ voor hengels en aas; inkomstenpakketten voor automatisering zijn in elk winkeltabblad te openen\n• Nieuw: de Maalstroom direct voltooien\n• Nieuw: een weericoon naast elke open zone in het zonemenu\n• Nieuw: knop Vluchten om een ontmoeting met een baas te verlaten\n• Expedities houden zich aan je reserves als het spel gesloten is, en verloren schepen worden meteen vervangen\n• Opgelost: cirkel van de ploppende dobber boven een Spookschip, verkeerde eilandnaam, lange tijden in de Buff Tracker, Dash in New Beginnings",
    "pl": "• Pomioty Cthulhu latają teraz we wszystkich kierunkach, a dotknięcie ich nie otwiera już przypadkiem menu\n• Nowe ulepszenie Świątyni „Tabliczki mewy”: pomioty złapane przez mewę częściej dają starożytne tabliczki, do 25%\n• Muszla otchłani: nowy przycisk w menu mewy włącza i wyłącza automatyczne łapanie pomiotów. Na początku jest wyłączone\n• Gdy mewa jest aktywna, a automatyczne łapanie wyłączone, pomioty złapane ręcznie dają o 25% więcej starożytnych tabliczek\n• Nowość: przycisk „Ulepsz wszystko” dla wędek i przynęt; pakiety dochodowe automatyzacji można otwierać w każdej zakładce sklepu\n• Nowość: natychmiastowe ukończenie Wiru\n• Nowość: ikona pogody przy każdej otwartej strefie w menu stref\n• Nowość: przycisk ucieczki, by opuścić spotkanie z bossem\n• Ekspedycje przestrzegają twoich rezerw przy zamkniętej grze, a utracone statki są od razu zastępowane\n• Naprawiono: okrąg spławika popper na Statku widmo, złą nazwę wyspy, długie czasy w Buff Trackerze, Dash w New Beginnings",
    "pt-BR": "• As Crias de Cthulhu agora voam em todas as direções, e tocá-las não abre mais menus sem querer\n• Nova melhoria do Templo “Tábuas da gaivota”: as Crias capturadas pela sua gaivota dão tábuas antigas com mais frequência, até 25%\n• Concha abissal: um novo botão no menu da gaivota liga e desliga a captura automática de Crias. No início fica desligada\n• Com a gaivota ativa e a captura automática desligada, as Crias que você captura à mão dão 25% mais tábuas antigas\n• Novo: botão “Melhorar tudo” para varas e iscas; os pacotes de renda de automação podem ser abertos em todas as abas da loja\n• Novo: conclusão instantânea do Maelstrom\n• Novo: um ícone do clima ao lado de cada zona aberta no menu de zonas\n• Novo: botão Fugir para sair de um encontro com um chefe\n• As expedições respeitam suas reservas com o jogo fechado, e os navios perdidos são substituídos na hora\n• Corrigido: círculo da boia de estalo sobre um Navio Fantasma, nome errado da ilha, tempos longos no Buff Tracker, Dash no New Beginnings",
    "th": "• บริวารแห่งคธูลูบินได้ทุกทิศทางแล้ว และการแตะจะไม่เปิดเมนูโดยไม่ตั้งใจอีก\n• อัปเกรดวิหารใหม่ “แผ่นจารึกของนกนางนวล”: บริวารที่นกนางนวลจับได้ให้แผ่นจารึกโบราณบ่อยขึ้น สูงสุด 25%\n• สังข์แห่งห้วงลึก: ปุ่มใหม่ในเมนูนกนางนวลใช้เปิดและปิดการจับบริวารอัตโนมัติ ตอนแรกจะปิดอยู่\n• เมื่อนกนางนวลใช้งานอยู่และปิดการจับอัตโนมัติ บริวารที่คุณจับเองจะให้แผ่นจารึกโบราณเพิ่มขึ้น 25%\n• ใหม่: ปุ่มอัปเกรดทั้งหมดสำหรับคันเบ็ดและเหยื่อ และเปิดแพ็คเกจรายได้อัตโนมัติได้ในทุกแท็บของร้านค้า\n• ใหม่: ทำเมลสตรอมให้สำเร็จได้ทันที\n• ใหม่: ไอคอนสภาพอากาศข้างทุกโซนที่เปิดแล้วในเมนูโซน\n• ใหม่: ปุ่มหนีเพื่อออกจากการเผชิญหน้ากับบอส\n• การสำรวจรักษาจำนวนสำรองของคุณแม้ปิดเกมอยู่ และเรือที่สูญเสียจะถูกแทนที่ทันที\n• แก้ไข: วงกลมทุ่นป๊อปปิ้งที่ทับเรือผี ชื่อเกาะผิด เวลาที่ยาวใน Buff Tracker และ Dash ใน New Beginnings",
    "tr": "• Cthulhu Yavruları artık her yöne uçuyor ve onlara dokunmak artık yanlışlıkla menü açmıyor\n• Yeni Tapınak yükseltmesi “Martının Tabletleri”: martının yakaladığı Yavrulardan Kadim Tablet daha sık düşer, en fazla %25\n• Derinliklerin Deniz Kabuğu: martı menüsündeki yeni düğme Yavruların otomatik yakalanmasını açıp kapatır. Başlangıçta kapalıdır\n• Martı etkinken ve otomatik yakalama kapalıyken elle yakaladığın Yavrulardan %25 daha fazla Kadim Tablet düşer\n• Yeni: oltalar ve yemler için “Tümünü yükselt” düğmesi; Otomasyon Gelir Paketleri mağazanın her sekmesinde açılabilir\n• Yeni: Girdap anında tamamlanabilir\n• Yeni: bölge menüsünde her açık bölgenin yanında hava durumu simgesi\n• Yeni: boss karşılaşmasından ayrılmak için Kaç düğmesi\n• Seferler oyun kapalıyken de yedeklerine uyar ve kaybedilen gemiler hemen yenilenir\n• Düzeltildi: Hayalet Gemi üzerindeki patlatmalı şamandıra dairesi, yanlış ada adı, Buff Tracker'daki uzun süreler, New Beginnings'teki Dash",
    "vi": "• Hậu duệ Cthulhu giờ bay theo mọi hướng, và chạm vào chúng không còn vô tình mở menu\n• Nâng cấp Đền thờ mới “Bia đá của mòng biển”: Hậu duệ do mòng biển bắt rơi bia đá cổ thường xuyên hơn, tối đa 25%\n• Vỏ ốc vực sâu: nút mới trong menu mòng biển bật và tắt việc tự động bắt Hậu duệ. Ban đầu đang tắt\n• Khi mòng biển đang hoạt động và tính năng tự động bắt đang tắt, Hậu duệ bạn tự tay bắt rơi thêm 25% bia đá cổ\n• Mới: nút Nâng cấp tất cả cho cần câu và mồi; Gói thu nhập tự động hóa có thể mở ở mọi thẻ của cửa hàng\n• Mới: hoàn thành Maelstrom ngay lập tức\n• Mới: biểu tượng thời tiết bên cạnh mỗi khu vực đã mở trong menu khu vực\n• Mới: nút Bỏ chạy để rời khỏi cuộc chạm trán với trùm\n• Các chuyến thám hiểm giữ đúng mức dự trữ khi đóng game, và tàu bị mất được thay thế ngay\n• Đã sửa: vòng tròn phao tạo tiếng đè lên Con Tàu Ma, tên đảo sai, thời gian dài trong Buff Tracker, Dash trong New Beginnings",
    "zh-CN": "• 克苏鲁之嗣现在会朝各个方向飞行，点击它们不再误开菜单\n• 神殿新升级「海鸥的石板」：海鸥捕获的克苏鲁之嗣更常掉落远古石板，最高25%\n• 深渊海螺：海鸥菜单中的新按钮可以开启或关闭自动捕捉克苏鲁之嗣，初始为关闭\n• 海鸥处于激活状态且自动捕捉关闭时，你手动捕捉的克苏鲁之嗣会多掉落25%的远古石板\n• 新增：鱼竿和诱饵的「全部升级」按钮；自动化收入套餐可在商店的每个标签页中打开\n• 新增：大漩涡立即完成\n• 新增：区域菜单中每个已开放区域旁显示天气图标\n• 新增：可离开首领遭遇的逃跑按钮\n• 游戏关闭时远征也会遵守你的保留数量，损失的船只会立即补充\n• 已修复：爆水浮漂圆圈与幽灵船重叠、岛屿名称错误、Buff Tracker 中的长时间显示、New Beginnings 的 Dash",
    "zh-TW": "• 克蘇魯之裔現在會朝各個方向飛行，點擊牠們不再誤開選單\n• 神殿新升級「海鷗的石板」：海鷗捕獲的克蘇魯之裔更常掉落遠古石板，最高25%\n• 深淵海螺：海鷗選單中的新按鈕可以開啟或關閉自動捕捉克蘇魯之裔，初始為關閉\n• 海鷗處於啟用狀態且自動捕捉關閉時，你手動捕捉的克蘇魯之裔會多掉落25%的遠古石板\n• 新增：魚竿和誘餌的「全部升級」按鈕；自動化收入套餐可在商店的每個分頁中打開\n• 新增：大漩渦立即完成\n• 新增：區域選單中每個已開放區域旁顯示天氣圖示\n• 新增：可離開首領遭遇的逃跑按鈕\n• 遊戲關閉時遠征也會遵守你的保留數量，損失的船隻會立即補充\n• 已修正：爆水浮漂圓圈與幽靈船重疊、島嶼名稱錯誤、Buff Tracker 中的長時間顯示、New Beginnings 的 Dash",
  },
};
// Own What's New text for iOS players, null = the same as PA_ANNOUNCEMENT. iOS 1.0.33 brings Builds 800 and
// 801 together (owner 2026-12-27). Stays while iOS is at 1.0.33 (Builds 805 and 806 are Android only, owner 2027-01-01).
const PA_ANNOUNCEMENT_IOS: PaAnnouncement | null = {
  track: 'production',
  minBuild: 801,
  texts: {
    "en": "• New Tackle Box: 6 setups, choose what each one changes and switch with one tap\n• New: Buff Tracker, and a Pet Skill button you can drag to any place\n• New: Remove Ads owners can choose which Special Events are collected automatically\n• New: 20 Abyss Mythics can now be found with Submarines\n• Crystal Survey: no vessel limit any more, upkeep counts for every vessel\n• Ancient City: a much faster start, cheaper first upgrades and Frigate, a weaker Kraken\n• Autonomous Crew can bring Tier 3 Map Fragments from Tier 2 maps; new Vault Whisper button in the Kraken Vault\n• New Prestige animation and title screen; a small \"+\" in the catch window opens the multipliers\n• Easier fishing by hand: a catch now starts at 10 taps instead of 20\n• Fixed: blurry bobber and fish while fishing, pet quest icons hidden behind the top bar and over 20 smaller faults\n• Coming on 4 January: New Beginnings, a new Event Island where you start as a single cell and eat to grow",
    "et": "• Uus Tackle Box: 6 komplekti, vali ise, mida iga komplekt vahetab, ja vaheta ühe puudutusega\n• Uus: Buff Tracker ja Pet Skill nupp, mille saad ise endale sobivasse kohta lohistada\n• Uus: Remove Adsi omanikud saavad valida, millised Special Eventid kogutakse automaatselt\n• Uus: allveelaevadega saab nüüd leida 20 Abyss Mythicut\n• Crystal Survey: laevade piirangut enam ei ole, ülalpidamine arvestab iga laeva\n• Ancient City: palju kiirem algus, odavamad esimesed uuendused ja Frigate, nõrgem Kraken\n• Autonomous Crew võib tuua Tier 2 kaartidelt Tier 3 Map Fragmente; Kraken Vaultis on uus Vault Whisperi nupp\n• Uus Prestige'i animatsioon ja avaekraan; püügiaknas avab kordajad väike \"+\"\n• Käsitsi püük on kergem: kala saab nüüd kätte alates 10 puudutusest, varem oli 20\n• Parandatud: hägune ujuk ja kala püügi ajal, ülariba taha peitunud lemmiklooma ülesannete ikoonid ja üle 20 väiksema vea\n• Tulekul 4. jaanuaril: New Beginnings, uus Event Island, kus alustad ühe rakuna ja sööd end suureks",
    "de": "• Neue Tackle Box: 6 Sets, wähle, was jedes ändert, und wechsle mit einem Tippen\n• Neu: Buff Tracker und eine Pet-Skill-Taste, die du an jede Stelle ziehen kannst\n• Neu: Besitzer von Remove Ads können wählen, welche Special Events automatisch eingesammelt werden\n• Neu: 20 Abyss Mythics können jetzt mit U-Booten gefunden werden\n• Crystal Survey: kein Schiffslimit mehr, der Unterhalt zählt für jedes Schiff\n• Ancient City: ein viel schnellerer Start, günstigere erste Upgrades und Fregatte, ein schwächerer Kraken\n• Autonomous Crew kann Tier-3-Kartenfragmente von Tier-2-Karten mitbringen; neue Vault-Whisper-Taste im Kraken Vault\n• Neue Prestige-Animation und neuer Titelbildschirm; ein kleines \"+\" im Fangfenster öffnet die Multiplikatoren\n• Leichteres Angeln von Hand: Ein Fang beginnt jetzt bei 10 statt 20 Tipps\n• Behoben: unscharfer Schwimmer und unscharfe Fische beim Angeln, hinter der oberen Leiste versteckte Begleiter-Quest-Symbole und über 20 kleinere Fehler\n• Ab 4. Januar: New Beginnings, eine neue Event Island, auf der du als einzelne Zelle beginnst und dich groß frisst",
    "el": "• Νέο Tackle Box: 6 σετ, διάλεξε τι αλλάζει το καθένα και άλλαξε με ένα πάτημα\n• Νέο: Buff Tracker και κουμπί Pet Skill που μπορείς να σύρεις όπου θέλεις\n• Νέο: οι κάτοχοι του Remove Ads επιλέγουν ποια Special Events συλλέγονται αυτόματα\n• Νέο: 20 Abyss Mythics μπορούν πλέον να βρεθούν με υποβρύχια\n• Crystal Survey: δεν υπάρχει πια όριο σκαφών, η συντήρηση μετράει για κάθε σκάφος\n• Ancient City: πολύ πιο γρήγορη αρχή, φθηνότερες πρώτες αναβαθμίσεις και φρεγάτα, πιο αδύναμο Kraken\n• Το Autonomous Crew μπορεί να φέρει κομμάτια χάρτη Tier 3 από χάρτες Tier 2· νέο κουμπί Vault Whisper στο Kraken Vault\n• Νέα κίνηση Prestige και νέα οθόνη τίτλου· ένα μικρό \"+\" στο παράθυρο ψαριάς ανοίγει τους πολλαπλασιαστές\n• Πιο εύκολο ψάρεμα με το χέρι: μια ψαριά ξεκινά πλέον από 10 πατήματα αντί για 20\n• Διορθώθηκαν: θολός φελλός και ψάρια στο ψάρεμα, εικονίδια αποστολών κατοικιδίων κρυμμένα πίσω από την πάνω μπάρα και πάνω από 20 μικρότερα σφάλματα\n• Έρχεται στις 4 Ιανουαρίου: New Beginnings, ένα νέο Event Island όπου ξεκινάς ως ένα κύτταρο και τρως για να μεγαλώσεις",
    "es": "• Nueva Tackle Box: 6 equipos, elige qué cambia cada uno y cambia con un toque\n• Nuevo: Buff Tracker y un botón Pet Skill que puedes arrastrar a cualquier lugar\n• Nuevo: quienes tienen Remove Ads pueden elegir qué Special Events se recogen automáticamente\n• Nuevo: ya se pueden encontrar 20 Abyss Mythics con submarinos\n• Crystal Survey: ya no hay límite de barcos, el mantenimiento cuenta por cada barco\n• Ancient City: un comienzo mucho más rápido, primeras mejoras y fragata más baratas, un Kraken más débil\n• Autonomous Crew puede traer fragmentos de mapa de nivel 3 de los mapas de nivel 2; nuevo botón Vault Whisper en la Kraken Vault\n• Nueva animación de Prestige y nueva pantalla de título; un pequeño \"+\" en la ventana de captura abre los multiplicadores\n• Pesca manual más fácil: una captura ahora empieza en 10 toques en lugar de 20\n• Corregido: corcho y peces borrosos al pescar, iconos de misiones de mascotas ocultos tras la barra superior y más de 20 fallos menores\n• El 4 de enero llega New Beginnings, una nueva Event Island donde empiezas como una sola célula y comes para crecer",
    "fr": "• Nouvelle Tackle Box : 6 équipements, choisissez ce que chacun change et passez de l'un à l'autre d'un toucher\n• Nouveau : Buff Tracker et un bouton Pet Skill que vous pouvez glisser où vous voulez\n• Nouveau : les propriétaires de Remove Ads peuvent choisir quels Special Events sont récoltés automatiquement\n• Nouveau : 20 Abyss Mythics peuvent désormais être trouvés avec les sous-marins\n• Crystal Survey : plus de limite de navires, l'entretien compte pour chaque navire\n• Ancient City : un début bien plus rapide, premières améliorations et frégate moins chères, un Kraken plus faible\n• Autonomous Crew peut rapporter des fragments de carte de niveau 3 depuis les cartes de niveau 2 ; nouveau bouton Vault Whisper dans le Kraken Vault\n• Nouvelle animation de Prestige et nouvel écran titre ; un petit \"+\" dans la fenêtre de prise ouvre les multiplicateurs\n• Pêche manuelle plus facile : une prise commence maintenant à 10 touches au lieu de 20\n• Corrigé : bouchon et poissons flous pendant la pêche, icônes de quêtes des familiers cachées derrière la barre du haut et plus de 20 petits défauts\n• Le 4 janvier : New Beginnings, une nouvelle Event Island où vous commencez en simple cellule et mangez pour grandir",
    "id": "• Tackle Box baru: 6 set, pilih apa yang diubah tiap set dan ganti dengan satu ketukan\n• Baru: Buff Tracker, dan tombol Pet Skill yang bisa kamu geser ke mana saja\n• Baru: pemilik Remove Ads bisa memilih Special Event mana yang diambil otomatis\n• Baru: 20 Abyss Mythic kini bisa ditemukan dengan Kapal Selam\n• Crystal Survey: tidak ada lagi batas kapal, biaya perawatan dihitung untuk setiap kapal\n• Ancient City: awal yang jauh lebih cepat, upgrade pertama dan Frigate lebih murah, Kraken lebih lemah\n• Autonomous Crew bisa membawa Fragmen Peta Tier 3 dari peta Tier 2; tombol Vault Whisper baru di Kraken Vault\n• Animasi Prestige dan layar judul baru; tanda \"+\" kecil di jendela tangkapan membuka pengali\n• Memancing manual lebih mudah: satu tangkapan kini mulai dari 10 ketukan, bukan 20\n• Diperbaiki: pelampung dan ikan buram saat memancing, ikon misi peliharaan tersembunyi di balik bilah atas, dan lebih dari 20 kesalahan kecil\n• Hadir 4 Januari: New Beginnings, Event Island baru tempat kamu mulai sebagai satu sel dan makan untuk tumbuh",
    "it": "• Nuova Tackle Box: 6 assetti, scegli cosa cambia ciascuno e passa dall'uno all'altro con un tocco\n• Novità: Buff Tracker e un pulsante Pet Skill che puoi trascinare dove vuoi\n• Novità: chi ha Remove Ads può scegliere quali Special Events vengono raccolti automaticamente\n• Novità: ora si possono trovare 20 Abyss Mythics con i sottomarini\n• Crystal Survey: nessun limite di navi, il mantenimento conta per ogni nave\n• Ancient City: un inizio molto più veloce, primi potenziamenti e fregata più economici, un Kraken più debole\n• L'Autonomous Crew può portare frammenti di mappa di livello 3 dalle mappe di livello 2; nuovo pulsante Vault Whisper nel Kraken Vault\n• Nuova animazione di Prestige e nuova schermata iniziale; un piccolo \"+\" nella finestra della cattura apre i moltiplicatori\n• Pesca manuale più facile: una cattura ora parte da 10 tocchi invece di 20\n• Risolto: galleggiante e pesci sfocati durante la pesca, icone delle missioni dei pet nascoste dietro la barra in alto e oltre 20 difetti minori\n• In arrivo il 4 gennaio: New Beginnings, una nuova Event Island in cui inizi come una singola cellula e mangi per crescere",
    "ja": "• 新しいTackle Box：6つのセット。それぞれが何を変えるかを選び、ワンタップで切り替え\n• 新機能：Buff Trackerと、好きな場所へドラッグできるPet Skillボタン\n• 新機能：Remove Adsを持つ方は、自動で受け取るSpecial Eventを選べます\n• 新機能：潜水艦で20種類のAbyss Mythicが見つかるようになりました\n• Crystal Survey：船の数の上限がなくなりました。維持費は1隻ごとにかかります\n• Ancient City：序盤が大幅に速くなりました。最初のアップグレードとフリゲートが安くなり、Krakenが弱くなりました\n• Autonomous CrewがTier 2の地図からTier 3の地図のかけらを持ち帰ることがあります。Kraken Vaultに新しいVault Whisperボタン\n• 新しいPrestigeアニメーションとタイトル画面。釣果ウィンドウの小さな「+」で倍率を表示\n• 手動の釣りが簡単に：1匹に必要なタップが20回から10回になりました\n• 修正：釣り中のウキと魚のぼやけ、上部バーに隠れたペットクエストのアイコン、その他20件以上の小さな不具合\n• 1月4日登場：New Beginnings。1つの細胞から始まり、食べて大きくなる新しいEvent Island",
    "ko": "• 새로운 Tackle Box: 6개의 세트, 각 세트가 바꿀 항목을 고르고 한 번의 탭으로 전환\n• 신규: Buff Tracker와 원하는 곳으로 끌어 옮길 수 있는 Pet Skill 버튼\n• 신규: Remove Ads 보유자는 자동으로 수집할 Special Event를 고를 수 있습니다\n• 신규: 이제 잠수함으로 20종의 Abyss Mythic을 찾을 수 있습니다\n• Crystal Survey: 선박 수 제한이 없어졌고, 유지비는 선박마다 계산됩니다\n• Ancient City: 훨씬 빨라진 초반, 더 저렴한 첫 업그레이드와 프리깃, 더 약해진 Kraken\n• Autonomous Crew가 Tier 2 지도에서 Tier 3 지도 조각을 가져올 수 있습니다. Kraken Vault에 새로운 Vault Whisper 버튼\n• 새로운 Prestige 애니메이션과 타이틀 화면. 낚시 결과 창의 작은 \"+\"를 누르면 배율이 열립니다\n• 수동 낚시가 더 쉬워졌습니다: 한 마리를 잡는 데 필요한 탭이 20번에서 10번으로 줄었습니다\n• 수정: 낚시 중 흐릿한 찌와 물고기, 상단 바 뒤에 가려진 펫 퀘스트 아이콘, 그 밖의 20개 이상의 작은 오류\n• 1월 4일 공개: New Beginnings, 세포 하나로 시작해 먹으며 성장하는 새로운 Event Island",
    "nl": "• Nieuwe Tackle Box: 6 sets, kies wat elke set verandert en wissel met één tik\n• Nieuw: Buff Tracker en een Pet Skill-knop die je overal naartoe kunt slepen\n• Nieuw: bezitters van Remove Ads kunnen kiezen welke Special Events automatisch worden verzameld\n• Nieuw: 20 Abyss Mythics zijn nu te vinden met onderzeeërs\n• Crystal Survey: geen limiet meer op schepen, onderhoud telt voor elk schip\n• Ancient City: een veel snellere start, goedkopere eerste upgrades en fregat, een zwakkere Kraken\n• Autonomous Crew kan Tier 3-kaartfragmenten meebrengen van Tier 2-kaarten; nieuwe Vault Whisper-knop in de Kraken Vault\n• Nieuwe Prestige-animatie en nieuw titelscherm; een kleine \"+\" in het vangstvenster opent de vermenigvuldigers\n• Makkelijker met de hand vissen: een vangst begint nu bij 10 tikken in plaats van 20\n• Opgelost: wazige dobber en vissen tijdens het vissen, huisdierquest-iconen verborgen achter de bovenste balk en ruim 20 kleinere fouten\n• Vanaf 4 januari: New Beginnings, een nieuw Event Island waar je begint als één cel en eet om te groeien",
    "pl": "• Nowy Tackle Box: 6 zestawów, wybierz, co zmienia każdy z nich, i przełączaj jednym dotknięciem\n• Nowość: Buff Tracker i przycisk Pet Skill, który możesz przeciągnąć w dowolne miejsce\n• Nowość: posiadacze Remove Ads mogą wybrać, które Special Events są zbierane automatycznie\n• Nowość: 20 Abyss Mythics można teraz znaleźć za pomocą okrętów podwodnych\n• Crystal Survey: nie ma już limitu statków, utrzymanie liczy się za każdy statek\n• Ancient City: znacznie szybszy początek, tańsze pierwsze ulepszenia i fregata, słabszy Kraken\n• Autonomous Crew może przynosić fragmenty map poziomu 3 z map poziomu 2; nowy przycisk Vault Whisper w Kraken Vault\n• Nowa animacja Prestige i nowy ekran tytułowy; mały \"+\" w oknie połowu otwiera mnożniki\n• Łatwiejsze łowienie ręczne: złowienie ryby zaczyna się teraz od 10 stuknięć zamiast 20\n• Naprawiono: rozmazany spławik i ryby podczas łowienia, ikony zadań pupili ukryte za górnym paskiem oraz ponad 20 mniejszych błędów\n• Już 4 stycznia: New Beginnings, nowa Event Island, na której zaczynasz jako pojedyncza komórka i jesz, aby rosnąć",
    "pt-BR": "• Nova Tackle Box: 6 conjuntos, escolha o que cada um muda e troque com um toque\n• Novo: Buff Tracker e um botão Pet Skill que você pode arrastar para qualquer lugar\n• Novo: quem tem Remove Ads pode escolher quais Special Events são coletados automaticamente\n• Novo: agora é possível encontrar 20 Abyss Mythics com submarinos\n• Crystal Survey: não há mais limite de embarcações, a manutenção conta para cada uma\n• Ancient City: um começo muito mais rápido, primeiras melhorias e fragata mais baratas, um Kraken mais fraco\n• A Autonomous Crew pode trazer fragmentos de mapa de nível 3 dos mapas de nível 2; novo botão Vault Whisper no Kraken Vault\n• Nova animação de Prestige e nova tela de título; um pequeno \"+\" na janela da captura abre os multiplicadores\n• Pesca manual mais fácil: uma captura agora começa em 10 toques em vez de 20\n• Corrigido: boia e peixes borrados ao pescar, ícones de missões dos pets escondidos atrás da barra superior e mais de 20 falhas menores\n• Em 4 de janeiro: New Beginnings, uma nova Event Island onde você começa como uma única célula e come para crescer",
    "th": "• Tackle Box ใหม่: 6 ชุด เลือกได้ว่าแต่ละชุดเปลี่ยนอะไร และสลับได้ด้วยการแตะครั้งเดียว\n• ใหม่: Buff Tracker และปุ่ม Pet Skill ที่ลากไปวางตรงไหนก็ได้\n• ใหม่: เจ้าของ Remove Ads เลือกได้ว่าจะเก็บ Special Event ใดโดยอัตโนมัติ\n• ใหม่: ตอนนี้ค้นหา Abyss Mythic ได้ 20 ชนิดด้วยเรือดำน้ำ\n• Crystal Survey: ไม่จำกัดจำนวนเรืออีกต่อไป ค่าบำรุงรักษาคิดตามเรือทุกลำ\n• Ancient City: เริ่มต้นได้เร็วขึ้นมาก อัปเกรดแรก ๆ และเรือฟริเกตถูกลง Kraken อ่อนลง\n• Autonomous Crew นำชิ้นส่วนแผนที่ Tier 3 จากแผนที่ Tier 2 มาได้ และมีปุ่ม Vault Whisper ใหม่ใน Kraken Vault\n• แอนิเมชัน Prestige และหน้าจอเริ่มเกมใหม่ เครื่องหมาย \"+\" เล็ก ๆ ในหน้าต่างผลการจับจะเปิดรายการตัวคูณ\n• ตกปลาด้วยมือง่ายขึ้น: จับปลาหนึ่งตัวเริ่มต้นที่ 10 แตะ จากเดิม 20\n• แก้ไข: ทุ่นและปลาเบลอขณะตกปลา ไอคอนเควสต์สัตว์เลี้ยงที่ถูกแถบด้านบนบัง และข้อผิดพลาดเล็ก ๆ อีกกว่า 20 จุด\n• พบกัน 4 มกราคม: New Beginnings เกาะ Event Island ใหม่ที่คุณเริ่มเป็นเซลล์เดียวและกินเพื่อเติบโต",
    "tr": "• Yeni Tackle Box: 6 takım, her birinin neyi değiştireceğini seç ve tek dokunuşla geç\n• Yeni: Buff Tracker ve istediğin yere sürükleyebileceğin Pet Skill düğmesi\n• Yeni: Remove Ads sahipleri hangi Special Event'lerin otomatik toplanacağını seçebilir\n• Yeni: Artık denizaltılarla 20 Abyss Mythic bulunabilir\n• Crystal Survey: artık gemi sınırı yok, bakım gideri her gemi için sayılır\n• Ancient City: çok daha hızlı bir başlangıç, daha ucuz ilk geliştirmeler ve firkateyn, daha zayıf bir Kraken\n• Autonomous Crew, Tier 2 haritalardan Tier 3 harita parçaları getirebilir; Kraken Vault'ta yeni Vault Whisper düğmesi\n• Yeni Prestige animasyonu ve başlangıç ekranı; av penceresindeki küçük \"+\" çarpanları açar\n• Elle balık tutmak daha kolay: bir av artık 20 yerine 10 dokunuşla başlıyor\n• Düzeltildi: balık tutarken bulanık şamandıra ve balıklar, üst çubuğun arkasında kalan evcil hayvan görev simgeleri ve 20'den fazla küçük hata\n• 4 Ocak'ta geliyor: New Beginnings, tek bir hücre olarak başlayıp yiyerek büyüdüğün yeni bir Event Island",
    "vi": "• Tackle Box mới: 6 bộ, chọn mỗi bộ thay đổi những gì và đổi bộ chỉ bằng một chạm\n• Mới: Buff Tracker và nút Pet Skill có thể kéo đến bất kỳ đâu\n• Mới: người sở hữu Remove Ads có thể chọn Special Event nào được tự động thu thập\n• Mới: nay có thể tìm thấy 20 Abyss Mythic bằng tàu ngầm\n• Crystal Survey: không còn giới hạn số tàu, phí bảo trì tính cho từng tàu\n• Ancient City: khởi đầu nhanh hơn nhiều, các nâng cấp đầu và tàu Frigate rẻ hơn, Kraken yếu hơn\n• Autonomous Crew có thể mang về Mảnh bản đồ Tier 3 từ bản đồ Tier 2; nút Vault Whisper mới trong Kraken Vault\n• Hiệu ứng Prestige và màn hình tiêu đề mới; dấu \"+\" nhỏ trong cửa sổ câu được sẽ mở các hệ số nhân\n• Câu cá bằng tay dễ hơn: mỗi lần bắt cá giờ bắt đầu từ 10 lần chạm thay vì 20\n• Đã sửa: phao và cá bị mờ khi câu, biểu tượng nhiệm vụ thú cưng bị che sau thanh trên cùng và hơn 20 lỗi nhỏ khác\n• Ra mắt ngày 4 tháng 1: New Beginnings, Event Island mới nơi bạn bắt đầu là một tế bào và ăn để lớn lên",
    "zh-CN": "• 全新 Tackle Box：6 套配置，可选择每套更换哪些内容，一键切换\n• 新增：Buff Tracker，以及可以拖到任意位置的 Pet Skill 按钮\n• 新增：拥有 Remove Ads 的玩家可以选择自动领取哪些 Special Event\n• 新增：现在可以用潜艇找到 20 种 Abyss Mythic\n• Crystal Survey：不再限制船只数量，每艘船都会计算维护费\n• Ancient City：开局快得多，最初的升级和护卫舰更便宜，Kraken 更弱\n• Autonomous Crew 可以从 Tier 2 地图带回 Tier 3 地图碎片；Kraken Vault 中新增 Vault Whisper 按钮\n• 全新 Prestige 动画和标题画面；钓获窗口中的小“+”可打开倍率列表\n• 手动钓鱼更轻松：每次捕获起始所需点击从 20 次减少到 10 次\n• 已修复：钓鱼时浮标和鱼模糊、宠物任务图标被顶部栏遮挡，以及 20 多个小问题\n• 1 月 4 日推出：New Beginnings，全新 Event Island，从一个细胞开始，靠吃不断长大",
    "zh-TW": "• 全新 Tackle Box：6 套配置，可選擇每套更換哪些內容，一鍵切換\n• 新增：Buff Tracker，以及可以拖到任意位置的 Pet Skill 按鈕\n• 新增：擁有 Remove Ads 的玩家可以選擇自動領取哪些 Special Event\n• 新增：現在可以用潛艇找到 20 種 Abyss Mythic\n• Crystal Survey：不再限制船隻數量，每艘船都會計算維護費\n• Ancient City：開局快得多，最初的升級和護衛艦更便宜，Kraken 更弱\n• Autonomous Crew 可以從 Tier 2 地圖帶回 Tier 3 地圖碎片；Kraken Vault 中新增 Vault Whisper 按鈕\n• 全新 Prestige 動畫和標題畫面；釣獲視窗中的小「+」可開啟倍率列表\n• 手動釣魚更輕鬆：每次捕獲起始所需點擊從 20 次減少到 10 次\n• 已修正：釣魚時浮標和魚模糊、寵物任務圖示被頂部列遮擋，以及 20 多個小問題\n• 1 月 4 日推出：New Beginnings，全新 Event Island，從一個細胞開始，靠吃不斷長大",
  },
};

// Patch notes history (owner 2026-11-13): Settings > About > Patch Notes shows the 10 newest
// production patch notes from GET /pa/patch-notes. Newest first. When a new production
// PA_ANNOUNCEMENT goes live, it is listed automatically even before it is added here; add it here
// (with its build and release date) at the latest when PA_ANNOUNCEMENT is replaced by the next one.
// Keep the full texts: this list replaced the old PA_ANNOUNCEMENT_PREVIOUS_* archive constants.
type PaPatchNote = { build: number; date: string; texts: Record<string, string> };
const PA_PATCH_HISTORY: PaPatchNote[] = [
  { build: 806, date: "2027-01-01", texts: {"en":"• Spawns of Cthulhu now fly in every direction, and tapping them no longer opens menus by accident\n• New Temple upgrade, Scavenged Tablets: Spawns caught by your Seagull drop Ancient Tablets more often, up to 25%\n• Abyssal Conch: a new button in the Seagull's menu turns auto-catching Spawns on and off. It starts off\n• While the Seagull is active and auto-catch is off, Spawns you catch by hand drop 25% more Ancient Tablets\n• New: Upgrade All button for Rods and Bait; Automation Income Packages can be opened in every shop tab\n• New: Instant Completion in the Maelstrom\n• New: a weather icon next to every open zone in the zone menu\n• New: Flee button to leave a boss encounter\n• Expeditions respect your reserves while the game is closed, and lost vessels are replaced at once\n• Fixed: Popping Cork circle on top of a Ghost Ship, wrong isle name, long times in the Buff Tracker, Dash in New Beginnings","et":"• Spawn of Cthulhu lendab nüüd igas suunas ja selle puudutamine ei ava enam kogemata menüüsid\n• Uus Temple'i täiustus Scavenged Tablets: Seagulli püütud Spawnid annavad sagedamini Ancient Tableteid, kuni 25%\n• Abyssal Conch: Seagulli menüüs on uus nupp, mis lülitab Spawnide automaatpüügi sisse ja välja. Alguses on see väljas\n• Kui Seagull on aktiivne ja see nupp on väljas, annavad käsitsi püütud Spawnid 25% rohkem Ancient Tableteid\n• Uus: Upgrade All nupp õngedele ja söötadele; Automation Income Package'eid saab avada igas poe vahekaardis\n• Uus: Instant Completion Maelstromis\n• Uus: tsoonide menüüs on iga avatud tsooni juures ilmaikoon\n• Uus: Flee nupp bossi kohtumisest lahkumiseks\n• Ekspeditsioonid arvestavad reserve ka siis, kui mäng on suletud, ja kaotatud laevad asendatakse kohe\n• Parandatud: Popping Corki ring Ghost Shipi peal, vale saare nimi, pikad ajad Buff Trackeris, Dash New Beginningsis","de":"• Die Brut des Cthulhu fliegt jetzt in alle Richtungen, und beim Antippen öffnen sich keine Menüs mehr aus Versehen\n• Neue Tempelverbesserung „Gesammelte Tafeln“: Von deiner Möwe gefangene Brut gibt öfter antike Tafeln, bis zu 25 %\n• Tiefseemuschel: Eine neue Taste im Menü der Möwe schaltet das automatische Fangen der Brut ein und aus. Am Anfang ist es aus\n• Ist die Möwe aktiv und das automatische Fangen aus, gibt von Hand gefangene Brut 25 % mehr antike Tafeln\n• Neu: „Alle aufwerten“ für Angelruten und Köder; Automatisierungs-Einkommenspakete lassen sich in jedem Shop-Tab öffnen\n• Neu: Der Mahlstrom lässt sich sofort vollenden\n• Neu: ein Wettersymbol neben jeder offenen Zone im Zonenmenü\n• Neu: Fliehen-Taste, um eine Boss-Begegnung zu verlassen\n• Expeditionen beachten deine Reserven auch bei geschlossenem Spiel, und verlorene Schiffe werden sofort ersetzt\n• Behoben: Knallposen-Kreis über einem Geisterschiff, falscher Inselname, lange Zeiten im Buff Tracker, Dash in New Beginnings","el":"• Οι Γόνοι του Κθούλου πετούν πλέον προς κάθε κατεύθυνση και το πάτημά τους δεν ανοίγει πια μενού κατά λάθος\n• Νέα αναβάθμιση του Ναού «Πινακίδες του γλάρου»: οι Γόνοι που πιάνει ο γλάρος σου αφήνουν πιο συχνά αρχαίες πινακίδες, έως 25%\n• Κοχύλι της Αβύσσου: ένα νέο κουμπί στο μενού του γλάρου ανοίγει και κλείνει την αυτόματη σύλληψη των Γόνων. Στην αρχή είναι κλειστή\n• Όταν ο γλάρος είναι ενεργός και η αυτόματη σύλληψη κλειστή, οι Γόνοι που πιάνεις με το χέρι αφήνουν 25% περισσότερες αρχαίες πινακίδες\n• Νέο: κουμπί «Αναβάθμιση όλων» για καλάμια και δολώματα· τα πακέτα εισοδήματος αυτοματισμού ανοίγουν σε κάθε καρτέλα του καταστήματος\n• Νέο: άμεση ολοκλήρωση του Μάελστρομ\n• Νέο: εικονίδιο καιρού δίπλα σε κάθε ανοιχτή ζώνη στο μενού ζωνών\n• Νέο: κουμπί φυγής για να αφήσεις μια συνάντηση με αρχηγό\n• Οι αποστολές σέβονται τα αποθέματά σου και όταν το παιχνίδι είναι κλειστό, και τα χαμένα σκάφη αντικαθίστανται αμέσως\n• Διορθώθηκαν: ο κύκλος του φελλού παφλασμού πάνω σε πλοίο φάντασμα, λάθος όνομα νησιού, μεγάλοι χρόνοι στο Buff Tracker, το Dash στο New Beginnings","es":"• Los Engendros de Cthulhu ahora vuelan en todas las direcciones y tocarlos ya no abre menús por accidente\n• Nueva mejora del Templo «Tablillas de la gaviota»: los Engendros atrapados por tu gaviota sueltan tablillas antiguas más a menudo, hasta el 25 %\n• Caracola abisal: un nuevo botón en el menú de la gaviota activa y desactiva la captura automática de Engendros. Al principio está desactivada\n• Con la gaviota activa y la captura automática desactivada, los Engendros que atrapas a mano sueltan un 25 % más de tablillas antiguas\n• Nuevo: botón «Mejorar todo» para cañas y cebos; los paquetes de ingresos de automatización se pueden abrir en cada pestaña de la tienda\n• Nuevo: finalización instantánea del Maelstrom\n• Nuevo: un icono del tiempo junto a cada zona abierta en el menú de zonas\n• Nuevo: botón Huir para abandonar un encuentro con un jefe\n• Las expediciones respetan tus reservas con el juego cerrado y los barcos perdidos se reemplazan al instante\n• Corregido: círculo del flotador sonoro sobre un barco fantasma, nombre de isla incorrecto, tiempos largos en el Buff Tracker, Dash en New Beginnings","fr":"• Les Rejetons de Cthulhu volent désormais dans toutes les directions, et les toucher n’ouvre plus de menus par accident\n• Nouvelle amélioration du Temple « Tablettes de la mouette » : les Rejetons capturés par votre mouette donnent plus souvent des tablettes anciennes, jusqu’à 25 %\n• Conque abyssale : un nouveau bouton dans le menu de la mouette active et désactive la capture automatique des Rejetons. Elle est désactivée au départ\n• Quand la mouette est active et la capture automatique désactivée, les Rejetons capturés à la main donnent 25 % de tablettes anciennes en plus\n• Nouveau : bouton « Tout améliorer » pour les cannes et les appâts ; les forfaits de revenus d’automatisation s’ouvrent dans chaque onglet de la boutique\n• Nouveau : achèvement instantané du Maelström\n• Nouveau : une icône météo à côté de chaque zone ouverte dans le menu des zones\n• Nouveau : bouton Fuir pour quitter une rencontre avec un boss\n• Les expéditions respectent vos réserves quand le jeu est fermé, et les navires perdus sont remplacés aussitôt\n• Corrigé : cercle du flotteur popper sur un navire fantôme, mauvais nom d’île, longues durées dans le Buff Tracker, Dash dans New Beginnings","id":"• Anak Cthulhu kini terbang ke segala arah, dan mengetuknya tidak lagi membuka menu secara tidak sengaja\n• Peningkatan Kuil baru “Prasasti Camar”: Anak Cthulhu yang ditangkap camarmu lebih sering memberi Prasasti Kuno, hingga 25%\n• Keong Laut Abyss: tombol baru di menu camar menyalakan dan mematikan tangkapan otomatis Anak Cthulhu. Awalnya mati\n• Saat camar aktif dan tangkapan otomatis mati, Anak Cthulhu yang kamu tangkap sendiri memberi 25% lebih banyak Prasasti Kuno\n• Baru: tombol Tingkatkan Semua untuk joran dan umpan; Paket Pendapatan Otomatisasi bisa dibuka di setiap tab toko\n• Baru: penyelesaian instan di Maelstrom\n• Baru: ikon cuaca di samping setiap zona yang terbuka di menu zona\n• Baru: tombol Kabur untuk meninggalkan pertemuan dengan bos\n• Ekspedisi mematuhi cadanganmu saat game ditutup, dan kapal yang hilang langsung diganti\n• Diperbaiki: lingkaran pelampung letup di atas Kapal Hantu, nama pulau yang salah, waktu panjang di Buff Tracker, Dash di New Beginnings","it":"• Le Progenie di Cthulhu ora volano in ogni direzione e toccarle non apre più menu per sbaglio\n• Nuovo potenziamento del Tempio «Tavolette del gabbiano»: le Progenie catturate dal tuo gabbiano lasciano più spesso tavolette antiche, fino al 25%\n• Conchiglia abissale: un nuovo pulsante nel menu del gabbiano attiva e disattiva la cattura automatica delle Progenie. All'inizio è disattivata\n• Con il gabbiano attivo e la cattura automatica disattivata, le Progenie catturate a mano lasciano il 25% di tavolette antiche in più\n• Novità: pulsante «Migliora tutto» per canne ed esche; i pacchetti di reddito di automazione si aprono in ogni scheda del negozio\n• Novità: completamento istantaneo del Maelstrom\n• Novità: un'icona meteo accanto a ogni zona aperta nel menu delle zone\n• Novità: pulsante Fuggi per lasciare un incontro con un boss\n• Le spedizioni rispettano le tue riserve a gioco chiuso e le navi perse vengono sostituite subito\n• Risolto: cerchio del galleggiante popper sopra una nave fantasma, nome dell'isola sbagliato, tempi lunghi nel Buff Tracker, Dash in New Beginnings","ja":"• クトゥルフの落とし子があらゆる方向に飛ぶようになり、タップしても誤ってメニューが開かなくなりました\n• 神殿の新アップグレード「カモメの石板」：カモメが捕まえた落とし子から古代の石板が出やすくなります（最大25%）\n• 深淵のほら貝：カモメのメニューの新しいボタンで、落とし子の自動捕獲をオン／オフできます。最初はオフです\n• カモメがアクティブで自動捕獲がオフの間は、手動で捕まえた落とし子から手に入る古代の石板が25%増える\n• 新機能：釣り竿とベイトの「すべて強化」ボタン。自動化収入パッケージはショップのどのタブでも開けます\n• 新機能：大渦の即時完成\n• 新機能：ゾーンメニューで、開放済みの各ゾーンの横に天気アイコンを表示\n• 新機能：ボスとの遭遇から離れる「逃げる」ボタン\n• ゲームを閉じている間も遠征が予備数を守り、失った船はすぐに補充されます\n• 修正：幽霊船と重なったポッピングコルクの円、島の名前の誤り、Buff Trackerの長い時間表示、New BeginningsのDash","ko":"• 크툴루의 자손이 이제 모든 방향으로 날아다니며, 탭해도 실수로 메뉴가 열리지 않습니다\n• 새로운 사원 업그레이드 ‘갈매기의 석판’: 갈매기가 잡은 자손이 고대 석판을 더 자주 줍니다(최대 25%)\n• 심연의 소라: 갈매기 메뉴의 새 버튼으로 자손 자동 포획을 켜고 끌 수 있습니다. 처음에는 꺼져 있습니다\n• 갈매기가 활성 상태이고 자동 포획이 꺼져 있으면 직접 잡은 자손이 고대 석판을 25% 더 줍니다\n• 신규: 낚싯대와 미끼의 ‘모두 업그레이드’ 버튼. 자동화 소득 패키지를 상점의 모든 탭에서 열 수 있습니다\n• 신규: 대소용돌이 즉시 완성\n• 신규: 구역 메뉴에서 열린 구역마다 옆에 날씨 아이콘 표시\n• 신규: 보스와의 조우에서 벗어나는 도망치기 버튼\n• 게임을 닫아도 탐험이 예비 수량을 지키며, 잃은 배는 바로 교체됩니다\n• 수정: 유령선 위에 겹친 팝핑 코르크 원, 잘못된 섬 이름, Buff Tracker의 긴 시간 표시, New Beginnings의 Dash","nl":"• Het Gebroed van Cthulhu vliegt nu alle kanten op, en erop tikken opent niet meer per ongeluk menu's\n• Nieuwe Tempel-upgrade ‘Tabletten van de meeuw’: gebroed dat je meeuw vangt geeft vaker oude tabletten, tot 25%\n• Diepzeeschelp: een nieuwe knop in het menu van de meeuw zet het automatisch vangen van gebroed aan en uit. In het begin staat het uit\n• Als de meeuw actief is en automatisch vangen uit staat, geeft gebroed dat je met de hand vangt 25% meer oude tabletten\n• Nieuw: knop ‘Alles upgraden’ voor hengels en aas; inkomstenpakketten voor automatisering zijn in elk winkeltabblad te openen\n• Nieuw: de Maalstroom direct voltooien\n• Nieuw: een weericoon naast elke open zone in het zonemenu\n• Nieuw: knop Vluchten om een ontmoeting met een baas te verlaten\n• Expedities houden zich aan je reserves als het spel gesloten is, en verloren schepen worden meteen vervangen\n• Opgelost: cirkel van de ploppende dobber boven een Spookschip, verkeerde eilandnaam, lange tijden in de Buff Tracker, Dash in New Beginnings","pl":"• Pomioty Cthulhu latają teraz we wszystkich kierunkach, a dotknięcie ich nie otwiera już przypadkiem menu\n• Nowe ulepszenie Świątyni „Tabliczki mewy”: pomioty złapane przez mewę częściej dają starożytne tabliczki, do 25%\n• Muszla otchłani: nowy przycisk w menu mewy włącza i wyłącza automatyczne łapanie pomiotów. Na początku jest wyłączone\n• Gdy mewa jest aktywna, a automatyczne łapanie wyłączone, pomioty złapane ręcznie dają o 25% więcej starożytnych tabliczek\n• Nowość: przycisk „Ulepsz wszystko” dla wędek i przynęt; pakiety dochodowe automatyzacji można otwierać w każdej zakładce sklepu\n• Nowość: natychmiastowe ukończenie Wiru\n• Nowość: ikona pogody przy każdej otwartej strefie w menu stref\n• Nowość: przycisk ucieczki, by opuścić spotkanie z bossem\n• Ekspedycje przestrzegają twoich rezerw przy zamkniętej grze, a utracone statki są od razu zastępowane\n• Naprawiono: okrąg spławika popper na Statku widmo, złą nazwę wyspy, długie czasy w Buff Trackerze, Dash w New Beginnings","pt-BR":"• As Crias de Cthulhu agora voam em todas as direções, e tocá-las não abre mais menus sem querer\n• Nova melhoria do Templo “Tábuas da gaivota”: as Crias capturadas pela sua gaivota dão tábuas antigas com mais frequência, até 25%\n• Concha abissal: um novo botão no menu da gaivota liga e desliga a captura automática de Crias. No início fica desligada\n• Com a gaivota ativa e a captura automática desligada, as Crias que você captura à mão dão 25% mais tábuas antigas\n• Novo: botão “Melhorar tudo” para varas e iscas; os pacotes de renda de automação podem ser abertos em todas as abas da loja\n• Novo: conclusão instantânea do Maelstrom\n• Novo: um ícone do clima ao lado de cada zona aberta no menu de zonas\n• Novo: botão Fugir para sair de um encontro com um chefe\n• As expedições respeitam suas reservas com o jogo fechado, e os navios perdidos são substituídos na hora\n• Corrigido: círculo da boia de estalo sobre um Navio Fantasma, nome errado da ilha, tempos longos no Buff Tracker, Dash no New Beginnings","th":"• บริวารแห่งคธูลูบินได้ทุกทิศทางแล้ว และการแตะจะไม่เปิดเมนูโดยไม่ตั้งใจอีก\n• อัปเกรดวิหารใหม่ “แผ่นจารึกของนกนางนวล”: บริวารที่นกนางนวลจับได้ให้แผ่นจารึกโบราณบ่อยขึ้น สูงสุด 25%\n• สังข์แห่งห้วงลึก: ปุ่มใหม่ในเมนูนกนางนวลใช้เปิดและปิดการจับบริวารอัตโนมัติ ตอนแรกจะปิดอยู่\n• เมื่อนกนางนวลใช้งานอยู่และปิดการจับอัตโนมัติ บริวารที่คุณจับเองจะให้แผ่นจารึกโบราณเพิ่มขึ้น 25%\n• ใหม่: ปุ่มอัปเกรดทั้งหมดสำหรับคันเบ็ดและเหยื่อ และเปิดแพ็คเกจรายได้อัตโนมัติได้ในทุกแท็บของร้านค้า\n• ใหม่: ทำเมลสตรอมให้สำเร็จได้ทันที\n• ใหม่: ไอคอนสภาพอากาศข้างทุกโซนที่เปิดแล้วในเมนูโซน\n• ใหม่: ปุ่มหนีเพื่อออกจากการเผชิญหน้ากับบอส\n• การสำรวจรักษาจำนวนสำรองของคุณแม้ปิดเกมอยู่ และเรือที่สูญเสียจะถูกแทนที่ทันที\n• แก้ไข: วงกลมทุ่นป๊อปปิ้งที่ทับเรือผี ชื่อเกาะผิด เวลาที่ยาวใน Buff Tracker และ Dash ใน New Beginnings","tr":"• Cthulhu Yavruları artık her yöne uçuyor ve onlara dokunmak artık yanlışlıkla menü açmıyor\n• Yeni Tapınak yükseltmesi “Martının Tabletleri”: martının yakaladığı Yavrulardan Kadim Tablet daha sık düşer, en fazla %25\n• Derinliklerin Deniz Kabuğu: martı menüsündeki yeni düğme Yavruların otomatik yakalanmasını açıp kapatır. Başlangıçta kapalıdır\n• Martı etkinken ve otomatik yakalama kapalıyken elle yakaladığın Yavrulardan %25 daha fazla Kadim Tablet düşer\n• Yeni: oltalar ve yemler için “Tümünü yükselt” düğmesi; Otomasyon Gelir Paketleri mağazanın her sekmesinde açılabilir\n• Yeni: Girdap anında tamamlanabilir\n• Yeni: bölge menüsünde her açık bölgenin yanında hava durumu simgesi\n• Yeni: boss karşılaşmasından ayrılmak için Kaç düğmesi\n• Seferler oyun kapalıyken de yedeklerine uyar ve kaybedilen gemiler hemen yenilenir\n• Düzeltildi: Hayalet Gemi üzerindeki patlatmalı şamandıra dairesi, yanlış ada adı, Buff Tracker'daki uzun süreler, New Beginnings'teki Dash","vi":"• Hậu duệ Cthulhu giờ bay theo mọi hướng, và chạm vào chúng không còn vô tình mở menu\n• Nâng cấp Đền thờ mới “Bia đá của mòng biển”: Hậu duệ do mòng biển bắt rơi bia đá cổ thường xuyên hơn, tối đa 25%\n• Vỏ ốc vực sâu: nút mới trong menu mòng biển bật và tắt việc tự động bắt Hậu duệ. Ban đầu đang tắt\n• Khi mòng biển đang hoạt động và tính năng tự động bắt đang tắt, Hậu duệ bạn tự tay bắt rơi thêm 25% bia đá cổ\n• Mới: nút Nâng cấp tất cả cho cần câu và mồi; Gói thu nhập tự động hóa có thể mở ở mọi thẻ của cửa hàng\n• Mới: hoàn thành Maelstrom ngay lập tức\n• Mới: biểu tượng thời tiết bên cạnh mỗi khu vực đã mở trong menu khu vực\n• Mới: nút Bỏ chạy để rời khỏi cuộc chạm trán với trùm\n• Các chuyến thám hiểm giữ đúng mức dự trữ khi đóng game, và tàu bị mất được thay thế ngay\n• Đã sửa: vòng tròn phao tạo tiếng đè lên Con Tàu Ma, tên đảo sai, thời gian dài trong Buff Tracker, Dash trong New Beginnings","zh-CN":"• 克苏鲁之嗣现在会朝各个方向飞行，点击它们不再误开菜单\n• 神殿新升级「海鸥的石板」：海鸥捕获的克苏鲁之嗣更常掉落远古石板，最高25%\n• 深渊海螺：海鸥菜单中的新按钮可以开启或关闭自动捕捉克苏鲁之嗣，初始为关闭\n• 海鸥处于激活状态且自动捕捉关闭时，你手动捕捉的克苏鲁之嗣会多掉落25%的远古石板\n• 新增：鱼竿和诱饵的「全部升级」按钮；自动化收入套餐可在商店的每个标签页中打开\n• 新增：大漩涡立即完成\n• 新增：区域菜单中每个已开放区域旁显示天气图标\n• 新增：可离开首领遭遇的逃跑按钮\n• 游戏关闭时远征也会遵守你的保留数量，损失的船只会立即补充\n• 已修复：爆水浮漂圆圈与幽灵船重叠、岛屿名称错误、Buff Tracker 中的长时间显示、New Beginnings 的 Dash","zh-TW":"• 克蘇魯之裔現在會朝各個方向飛行，點擊牠們不再誤開選單\n• 神殿新升級「海鷗的石板」：海鷗捕獲的克蘇魯之裔更常掉落遠古石板，最高25%\n• 深淵海螺：海鷗選單中的新按鈕可以開啟或關閉自動捕捉克蘇魯之裔，初始為關閉\n• 海鷗處於啟用狀態且自動捕捉關閉時，你手動捕捉的克蘇魯之裔會多掉落25%的遠古石板\n• 新增：魚竿和誘餌的「全部升級」按鈕；自動化收入套餐可在商店的每個分頁中打開\n• 新增：大漩渦立即完成\n• 新增：區域選單中每個已開放區域旁顯示天氣圖示\n• 新增：可離開首領遭遇的逃跑按鈕\n• 遊戲關閉時遠征也會遵守你的保留數量，損失的船隻會立即補充\n• 已修正：爆水浮漂圓圈與幽靈船重疊、島嶼名稱錯誤、Buff Tracker 中的長時間顯示、New Beginnings 的 Dash"} },
  { build: 801, date: "2026-12-27", texts: {"en":"• Easier fishing by hand: a catch now starts at 10 taps instead of 20","et":"• Käsitsi püük on kergem: kala saab nüüd kätte alates 10 puudutusest, varem oli 20","de":"• Leichteres Angeln von Hand: Ein Fang beginnt jetzt bei 10 statt 20 Tipps","el":"• Πιο εύκολο ψάρεμα με το χέρι: μια ψαριά ξεκινά πλέον από 10 πατήματα αντί για 20","es":"• Pesca manual más fácil: una captura ahora empieza en 10 toques en lugar de 20","fr":"• Pêche manuelle plus facile : une prise commence maintenant à 10 touches au lieu de 20","id":"• Memancing manual lebih mudah: satu tangkapan kini mulai dari 10 ketukan, bukan 20","it":"• Pesca manuale più facile: una cattura ora parte da 10 tocchi invece di 20","ja":"• 手動の釣りが簡単に：1匹に必要なタップが20回から10回になりました","ko":"• 수동 낚시가 더 쉬워졌습니다: 한 마리를 잡는 데 필요한 탭이 20번에서 10번으로 줄었습니다","nl":"• Makkelijker met de hand vissen: een vangst begint nu bij 10 tikken in plaats van 20","pl":"• Łatwiejsze łowienie ręczne: złowienie ryby zaczyna się teraz od 10 stuknięć zamiast 20","pt-BR":"• Pesca manual mais fácil: uma captura agora começa em 10 toques em vez de 20","th":"• ตกปลาด้วยมือง่ายขึ้น: จับปลาหนึ่งตัวเริ่มต้นที่ 10 แตะ จากเดิม 20","tr":"• Elle balık tutmak daha kolay: bir av artık 20 yerine 10 dokunuşla başlıyor","vi":"• Câu cá bằng tay dễ hơn: mỗi lần bắt cá giờ bắt đầu từ 10 lần chạm thay vì 20","zh-CN":"• 手动钓鱼更轻松：每次捕获起始所需点击从 20 次减少到 10 次","zh-TW":"• 手動釣魚更輕鬆：每次捕獲起始所需點擊從 20 次減少到 10 次"} },
  {
    build: 800,
    date: "2026-12-26",
    texts: {
      "en": "• New Tackle Box: 6 setups, choose what each one changes and switch with one tap\n• New: Buff Tracker, and a Pet Skill button you can drag to any place\n• New: Remove Ads owners can choose which Special Events are collected automatically\n• New: 20 Abyss Mythics can now be found with Submarines\n• Crystal Survey: no vessel limit any more, upkeep counts for every vessel\n• Ancient City: a much faster start, cheaper first upgrades and Frigate, a weaker Kraken\n• Autonomous Crew can bring Tier 3 Map Fragments from Tier 2 maps; new Vault Whisper button in the Kraken Vault\n• New Prestige animation and title screen; a small \"+\" in the catch window opens the multipliers\n• Fixed: blurry bobber and fish while fishing, pet quest icons hidden behind the top bar and over 20 smaller faults\n• Coming on 4 January: New Beginnings, a new Event Island where you start as a single cell and eat to grow",
      "et": "• Uus Tackle Box: 6 komplekti, vali ise, mida iga komplekt vahetab, ja vaheta ühe puudutusega\n• Uus: Buff Tracker ja Pet Skill nupp, mille saad ise endale sobivasse kohta lohistada\n• Uus: Remove Adsi omanikud saavad valida, millised Special Eventid kogutakse automaatselt\n• Uus: allveelaevadega saab nüüd leida 20 Abyss Mythicut\n• Crystal Survey: laevade piirangut enam ei ole, ülalpidamine arvestab iga laeva\n• Ancient City: palju kiirem algus, odavamad esimesed uuendused ja Frigate, nõrgem Kraken\n• Autonomous Crew võib tuua Tier 2 kaartidelt Tier 3 Map Fragmente; Kraken Vaultis on uus Vault Whisperi nupp\n• Uus Prestige'i animatsioon ja avaekraan; püügiaknas avab kordajad väike \"+\"\n• Parandatud: hägune ujuk ja kala püügi ajal, ülariba taha peitunud lemmiklooma ülesannete ikoonid ja üle 20 väiksema vea\n• Tulekul 4. jaanuaril: New Beginnings, uus Event Island, kus alustad ühe rakuna ja sööd end suureks",
      "de": "• Neue Tackle Box: 6 Sets, wähle, was jedes ändert, und wechsle mit einem Tippen\n• Neu: Buff Tracker und eine Pet-Skill-Taste, die du an jede Stelle ziehen kannst\n• Neu: Besitzer von Remove Ads können wählen, welche Special Events automatisch eingesammelt werden\n• Neu: 20 Abyss Mythics können jetzt mit U-Booten gefunden werden\n• Crystal Survey: kein Schiffslimit mehr, der Unterhalt zählt für jedes Schiff\n• Ancient City: ein viel schnellerer Start, günstigere erste Upgrades und Fregatte, ein schwächerer Kraken\n• Autonomous Crew kann Tier-3-Kartenfragmente von Tier-2-Karten mitbringen; neue Vault-Whisper-Taste im Kraken Vault\n• Neue Prestige-Animation und neuer Titelbildschirm; ein kleines \"+\" im Fangfenster öffnet die Multiplikatoren\n• Behoben: unscharfer Schwimmer und unscharfe Fische beim Angeln, hinter der oberen Leiste versteckte Begleiter-Quest-Symbole und über 20 kleinere Fehler\n• Ab 4. Januar: New Beginnings, eine neue Event Island, auf der du als einzelne Zelle beginnst und dich groß frisst",
      "el": "• Νέο Tackle Box: 6 σετ, διάλεξε τι αλλάζει το καθένα και άλλαξε με ένα πάτημα\n• Νέο: Buff Tracker και κουμπί Pet Skill που μπορείς να σύρεις όπου θέλεις\n• Νέο: οι κάτοχοι του Remove Ads επιλέγουν ποια Special Events συλλέγονται αυτόματα\n• Νέο: 20 Abyss Mythics μπορούν πλέον να βρεθούν με υποβρύχια\n• Crystal Survey: δεν υπάρχει πια όριο σκαφών, η συντήρηση μετράει για κάθε σκάφος\n• Ancient City: πολύ πιο γρήγορη αρχή, φθηνότερες πρώτες αναβαθμίσεις και φρεγάτα, πιο αδύναμο Kraken\n• Το Autonomous Crew μπορεί να φέρει κομμάτια χάρτη Tier 3 από χάρτες Tier 2· νέο κουμπί Vault Whisper στο Kraken Vault\n• Νέα κίνηση Prestige και νέα οθόνη τίτλου· ένα μικρό \"+\" στο παράθυρο ψαριάς ανοίγει τους πολλαπλασιαστές\n• Διορθώθηκαν: θολός φελλός και ψάρια στο ψάρεμα, εικονίδια αποστολών κατοικιδίων κρυμμένα πίσω από την πάνω μπάρα και πάνω από 20 μικρότερα σφάλματα\n• Έρχεται στις 4 Ιανουαρίου: New Beginnings, ένα νέο Event Island όπου ξεκινάς ως ένα κύτταρο και τρως για να μεγαλώσεις",
      "es": "• Nueva Tackle Box: 6 equipos, elige qué cambia cada uno y cambia con un toque\n• Nuevo: Buff Tracker y un botón Pet Skill que puedes arrastrar a cualquier lugar\n• Nuevo: quienes tienen Remove Ads pueden elegir qué Special Events se recogen automáticamente\n• Nuevo: ya se pueden encontrar 20 Abyss Mythics con submarinos\n• Crystal Survey: ya no hay límite de barcos, el mantenimiento cuenta por cada barco\n• Ancient City: un comienzo mucho más rápido, primeras mejoras y fragata más baratas, un Kraken más débil\n• Autonomous Crew puede traer fragmentos de mapa de nivel 3 de los mapas de nivel 2; nuevo botón Vault Whisper en la Kraken Vault\n• Nueva animación de Prestige y nueva pantalla de título; un pequeño \"+\" en la ventana de captura abre los multiplicadores\n• Corregido: corcho y peces borrosos al pescar, iconos de misiones de mascotas ocultos tras la barra superior y más de 20 fallos menores\n• El 4 de enero llega New Beginnings, una nueva Event Island donde empiezas como una sola célula y comes para crecer",
      "fr": "• Nouvelle Tackle Box : 6 équipements, choisissez ce que chacun change et passez de l'un à l'autre d'un toucher\n• Nouveau : Buff Tracker et un bouton Pet Skill que vous pouvez glisser où vous voulez\n• Nouveau : les propriétaires de Remove Ads peuvent choisir quels Special Events sont récoltés automatiquement\n• Nouveau : 20 Abyss Mythics peuvent désormais être trouvés avec les sous-marins\n• Crystal Survey : plus de limite de navires, l'entretien compte pour chaque navire\n• Ancient City : un début bien plus rapide, premières améliorations et frégate moins chères, un Kraken plus faible\n• Autonomous Crew peut rapporter des fragments de carte de niveau 3 depuis les cartes de niveau 2 ; nouveau bouton Vault Whisper dans le Kraken Vault\n• Nouvelle animation de Prestige et nouvel écran titre ; un petit \"+\" dans la fenêtre de prise ouvre les multiplicateurs\n• Corrigé : bouchon et poissons flous pendant la pêche, icônes de quêtes des familiers cachées derrière la barre du haut et plus de 20 petits défauts\n• Le 4 janvier : New Beginnings, une nouvelle Event Island où vous commencez en simple cellule et mangez pour grandir",
      "id": "• Tackle Box baru: 6 set, pilih apa yang diubah tiap set dan ganti dengan satu ketukan\n• Baru: Buff Tracker, dan tombol Pet Skill yang bisa kamu geser ke mana saja\n• Baru: pemilik Remove Ads bisa memilih Special Event mana yang diambil otomatis\n• Baru: 20 Abyss Mythic kini bisa ditemukan dengan Kapal Selam\n• Crystal Survey: tidak ada lagi batas kapal, biaya perawatan dihitung untuk setiap kapal\n• Ancient City: awal yang jauh lebih cepat, upgrade pertama dan Frigate lebih murah, Kraken lebih lemah\n• Autonomous Crew bisa membawa Fragmen Peta Tier 3 dari peta Tier 2; tombol Vault Whisper baru di Kraken Vault\n• Animasi Prestige dan layar judul baru; tanda \"+\" kecil di jendela tangkapan membuka pengali\n• Diperbaiki: pelampung dan ikan buram saat memancing, ikon misi peliharaan tersembunyi di balik bilah atas, dan lebih dari 20 kesalahan kecil\n• Hadir 4 Januari: New Beginnings, Event Island baru tempat kamu mulai sebagai satu sel dan makan untuk tumbuh",
      "it": "• Nuova Tackle Box: 6 assetti, scegli cosa cambia ciascuno e passa dall'uno all'altro con un tocco\n• Novità: Buff Tracker e un pulsante Pet Skill che puoi trascinare dove vuoi\n• Novità: chi ha Remove Ads può scegliere quali Special Events vengono raccolti automaticamente\n• Novità: ora si possono trovare 20 Abyss Mythics con i sottomarini\n• Crystal Survey: nessun limite di navi, il mantenimento conta per ogni nave\n• Ancient City: un inizio molto più veloce, primi potenziamenti e fregata più economici, un Kraken più debole\n• L'Autonomous Crew può portare frammenti di mappa di livello 3 dalle mappe di livello 2; nuovo pulsante Vault Whisper nel Kraken Vault\n• Nuova animazione di Prestige e nuova schermata iniziale; un piccolo \"+\" nella finestra della cattura apre i moltiplicatori\n• Risolto: galleggiante e pesci sfocati durante la pesca, icone delle missioni dei pet nascoste dietro la barra in alto e oltre 20 difetti minori\n• In arrivo il 4 gennaio: New Beginnings, una nuova Event Island in cui inizi come una singola cellula e mangi per crescere",
      "ja": "• 新しいTackle Box：6つのセット。それぞれが何を変えるかを選び、ワンタップで切り替え\n• 新機能：Buff Trackerと、好きな場所へドラッグできるPet Skillボタン\n• 新機能：Remove Adsを持つ方は、自動で受け取るSpecial Eventを選べます\n• 新機能：潜水艦で20種類のAbyss Mythicが見つかるようになりました\n• Crystal Survey：船の数の上限がなくなりました。維持費は1隻ごとにかかります\n• Ancient City：序盤が大幅に速くなりました。最初のアップグレードとフリゲートが安くなり、Krakenが弱くなりました\n• Autonomous CrewがTier 2の地図からTier 3の地図のかけらを持ち帰ることがあります。Kraken Vaultに新しいVault Whisperボタン\n• 新しいPrestigeアニメーションとタイトル画面。釣果ウィンドウの小さな「+」で倍率を表示\n• 修正：釣り中のウキと魚のぼやけ、上部バーに隠れたペットクエストのアイコン、その他20件以上の小さな不具合\n• 1月4日登場：New Beginnings。1つの細胞から始まり、食べて大きくなる新しいEvent Island",
      "ko": "• 새로운 Tackle Box: 6개의 세트, 각 세트가 바꿀 항목을 고르고 한 번의 탭으로 전환\n• 신규: Buff Tracker와 원하는 곳으로 끌어 옮길 수 있는 Pet Skill 버튼\n• 신규: Remove Ads 보유자는 자동으로 수집할 Special Event를 고를 수 있습니다\n• 신규: 이제 잠수함으로 20종의 Abyss Mythic을 찾을 수 있습니다\n• Crystal Survey: 선박 수 제한이 없어졌고, 유지비는 선박마다 계산됩니다\n• Ancient City: 훨씬 빨라진 초반, 더 저렴한 첫 업그레이드와 프리깃, 더 약해진 Kraken\n• Autonomous Crew가 Tier 2 지도에서 Tier 3 지도 조각을 가져올 수 있습니다. Kraken Vault에 새로운 Vault Whisper 버튼\n• 새로운 Prestige 애니메이션과 타이틀 화면. 낚시 결과 창의 작은 \"+\"를 누르면 배율이 열립니다\n• 수정: 낚시 중 흐릿한 찌와 물고기, 상단 바 뒤에 가려진 펫 퀘스트 아이콘, 그 밖의 20개 이상의 작은 오류\n• 1월 4일 공개: New Beginnings, 세포 하나로 시작해 먹으며 성장하는 새로운 Event Island",
      "nl": "• Nieuwe Tackle Box: 6 sets, kies wat elke set verandert en wissel met één tik\n• Nieuw: Buff Tracker en een Pet Skill-knop die je overal naartoe kunt slepen\n• Nieuw: bezitters van Remove Ads kunnen kiezen welke Special Events automatisch worden verzameld\n• Nieuw: 20 Abyss Mythics zijn nu te vinden met onderzeeërs\n• Crystal Survey: geen limiet meer op schepen, onderhoud telt voor elk schip\n• Ancient City: een veel snellere start, goedkopere eerste upgrades en fregat, een zwakkere Kraken\n• Autonomous Crew kan Tier 3-kaartfragmenten meebrengen van Tier 2-kaarten; nieuwe Vault Whisper-knop in de Kraken Vault\n• Nieuwe Prestige-animatie en nieuw titelscherm; een kleine \"+\" in het vangstvenster opent de vermenigvuldigers\n• Opgelost: wazige dobber en vissen tijdens het vissen, huisdierquest-iconen verborgen achter de bovenste balk en ruim 20 kleinere fouten\n• Vanaf 4 januari: New Beginnings, een nieuw Event Island waar je begint als één cel en eet om te groeien",
      "pl": "• Nowy Tackle Box: 6 zestawów, wybierz, co zmienia każdy z nich, i przełączaj jednym dotknięciem\n• Nowość: Buff Tracker i przycisk Pet Skill, który możesz przeciągnąć w dowolne miejsce\n• Nowość: posiadacze Remove Ads mogą wybrać, które Special Events są zbierane automatycznie\n• Nowość: 20 Abyss Mythics można teraz znaleźć za pomocą okrętów podwodnych\n• Crystal Survey: nie ma już limitu statków, utrzymanie liczy się za każdy statek\n• Ancient City: znacznie szybszy początek, tańsze pierwsze ulepszenia i fregata, słabszy Kraken\n• Autonomous Crew może przynosić fragmenty map poziomu 3 z map poziomu 2; nowy przycisk Vault Whisper w Kraken Vault\n• Nowa animacja Prestige i nowy ekran tytułowy; mały \"+\" w oknie połowu otwiera mnożniki\n• Naprawiono: rozmazany spławik i ryby podczas łowienia, ikony zadań pupili ukryte za górnym paskiem oraz ponad 20 mniejszych błędów\n• Już 4 stycznia: New Beginnings, nowa Event Island, na której zaczynasz jako pojedyncza komórka i jesz, aby rosnąć",
      "pt-BR": "• Nova Tackle Box: 6 conjuntos, escolha o que cada um muda e troque com um toque\n• Novo: Buff Tracker e um botão Pet Skill que você pode arrastar para qualquer lugar\n• Novo: quem tem Remove Ads pode escolher quais Special Events são coletados automaticamente\n• Novo: agora é possível encontrar 20 Abyss Mythics com submarinos\n• Crystal Survey: não há mais limite de embarcações, a manutenção conta para cada uma\n• Ancient City: um começo muito mais rápido, primeiras melhorias e fragata mais baratas, um Kraken mais fraco\n• A Autonomous Crew pode trazer fragmentos de mapa de nível 3 dos mapas de nível 2; novo botão Vault Whisper no Kraken Vault\n• Nova animação de Prestige e nova tela de título; um pequeno \"+\" na janela da captura abre os multiplicadores\n• Corrigido: boia e peixes borrados ao pescar, ícones de missões dos pets escondidos atrás da barra superior e mais de 20 falhas menores\n• Em 4 de janeiro: New Beginnings, uma nova Event Island onde você começa como uma única célula e come para crescer",
      "th": "• Tackle Box ใหม่: 6 ชุด เลือกได้ว่าแต่ละชุดเปลี่ยนอะไร และสลับได้ด้วยการแตะครั้งเดียว\n• ใหม่: Buff Tracker และปุ่ม Pet Skill ที่ลากไปวางตรงไหนก็ได้\n• ใหม่: เจ้าของ Remove Ads เลือกได้ว่าจะเก็บ Special Event ใดโดยอัตโนมัติ\n• ใหม่: ตอนนี้ค้นหา Abyss Mythic ได้ 20 ชนิดด้วยเรือดำน้ำ\n• Crystal Survey: ไม่จำกัดจำนวนเรืออีกต่อไป ค่าบำรุงรักษาคิดตามเรือทุกลำ\n• Ancient City: เริ่มต้นได้เร็วขึ้นมาก อัปเกรดแรก ๆ และเรือฟริเกตถูกลง Kraken อ่อนลง\n• Autonomous Crew นำชิ้นส่วนแผนที่ Tier 3 จากแผนที่ Tier 2 มาได้ และมีปุ่ม Vault Whisper ใหม่ใน Kraken Vault\n• แอนิเมชัน Prestige และหน้าจอเริ่มเกมใหม่ เครื่องหมาย \"+\" เล็ก ๆ ในหน้าต่างผลการจับจะเปิดรายการตัวคูณ\n• แก้ไข: ทุ่นและปลาเบลอขณะตกปลา ไอคอนเควสต์สัตว์เลี้ยงที่ถูกแถบด้านบนบัง และข้อผิดพลาดเล็ก ๆ อีกกว่า 20 จุด\n• พบกัน 4 มกราคม: New Beginnings เกาะ Event Island ใหม่ที่คุณเริ่มเป็นเซลล์เดียวและกินเพื่อเติบโต",
      "tr": "• Yeni Tackle Box: 6 takım, her birinin neyi değiştireceğini seç ve tek dokunuşla geç\n• Yeni: Buff Tracker ve istediğin yere sürükleyebileceğin Pet Skill düğmesi\n• Yeni: Remove Ads sahipleri hangi Special Event'lerin otomatik toplanacağını seçebilir\n• Yeni: Artık denizaltılarla 20 Abyss Mythic bulunabilir\n• Crystal Survey: artık gemi sınırı yok, bakım gideri her gemi için sayılır\n• Ancient City: çok daha hızlı bir başlangıç, daha ucuz ilk geliştirmeler ve firkateyn, daha zayıf bir Kraken\n• Autonomous Crew, Tier 2 haritalardan Tier 3 harita parçaları getirebilir; Kraken Vault'ta yeni Vault Whisper düğmesi\n• Yeni Prestige animasyonu ve başlangıç ekranı; av penceresindeki küçük \"+\" çarpanları açar\n• Düzeltildi: balık tutarken bulanık şamandıra ve balıklar, üst çubuğun arkasında kalan evcil hayvan görev simgeleri ve 20'den fazla küçük hata\n• 4 Ocak'ta geliyor: New Beginnings, tek bir hücre olarak başlayıp yiyerek büyüdüğün yeni bir Event Island",
      "vi": "• Tackle Box mới: 6 bộ, chọn mỗi bộ thay đổi những gì và đổi bộ chỉ bằng một chạm\n• Mới: Buff Tracker và nút Pet Skill có thể kéo đến bất kỳ đâu\n• Mới: người sở hữu Remove Ads có thể chọn Special Event nào được tự động thu thập\n• Mới: nay có thể tìm thấy 20 Abyss Mythic bằng tàu ngầm\n• Crystal Survey: không còn giới hạn số tàu, phí bảo trì tính cho từng tàu\n• Ancient City: khởi đầu nhanh hơn nhiều, các nâng cấp đầu và tàu Frigate rẻ hơn, Kraken yếu hơn\n• Autonomous Crew có thể mang về Mảnh bản đồ Tier 3 từ bản đồ Tier 2; nút Vault Whisper mới trong Kraken Vault\n• Hiệu ứng Prestige và màn hình tiêu đề mới; dấu \"+\" nhỏ trong cửa sổ câu được sẽ mở các hệ số nhân\n• Đã sửa: phao và cá bị mờ khi câu, biểu tượng nhiệm vụ thú cưng bị che sau thanh trên cùng và hơn 20 lỗi nhỏ khác\n• Ra mắt ngày 4 tháng 1: New Beginnings, Event Island mới nơi bạn bắt đầu là một tế bào và ăn để lớn lên",
      "zh-CN": "• 全新 Tackle Box：6 套配置，可选择每套更换哪些内容，一键切换\n• 新增：Buff Tracker，以及可以拖到任意位置的 Pet Skill 按钮\n• 新增：拥有 Remove Ads 的玩家可以选择自动领取哪些 Special Event\n• 新增：现在可以用潜艇找到 20 种 Abyss Mythic\n• Crystal Survey：不再限制船只数量，每艘船都会计算维护费\n• Ancient City：开局快得多，最初的升级和护卫舰更便宜，Kraken 更弱\n• Autonomous Crew 可以从 Tier 2 地图带回 Tier 3 地图碎片；Kraken Vault 中新增 Vault Whisper 按钮\n• 全新 Prestige 动画和标题画面；钓获窗口中的小“+”可打开倍率列表\n• 已修复：钓鱼时浮标和鱼模糊、宠物任务图标被顶部栏遮挡，以及 20 多个小问题\n• 1 月 4 日推出：New Beginnings，全新 Event Island，从一个细胞开始，靠吃不断长大",
      "zh-TW": "• 全新 Tackle Box：6 套配置，可選擇每套更換哪些內容，一鍵切換\n• 新增：Buff Tracker，以及可以拖到任意位置的 Pet Skill 按鈕\n• 新增：擁有 Remove Ads 的玩家可以選擇自動領取哪些 Special Event\n• 新增：現在可以用潛艇找到 20 種 Abyss Mythic\n• Crystal Survey：不再限制船隻數量，每艘船都會計算維護費\n• Ancient City：開局快得多，最初的升級和護衛艦更便宜，Kraken 更弱\n• Autonomous Crew 可以從 Tier 2 地圖帶回 Tier 3 地圖碎片；Kraken Vault 中新增 Vault Whisper 按鈕\n• 全新 Prestige 動畫和標題畫面；釣獲視窗中的小「+」可開啟倍率列表\n• 已修正：釣魚時浮標和魚模糊、寵物任務圖示被頂部列遮擋，以及 20 多個小問題\n• 1 月 4 日推出：New Beginnings，全新 Event Island，從一個細胞開始，靠吃不斷長大",
    },
  },
  { build: 783, date: "2026-12-21", texts: {"en": "• New: Weather fish - 54 unique fish that bite only in their weather, with Weather Mastery medals, Weather Resonance bonus and the secret Tempest Bobber\n• New: Feeding Frenzy - tap shoals of your active tribe's fish for Tribe progress\n• New: Fishing Life - fish shadows, bobber reactions, catch animations and rare zone wildlife\n• New: Permanent Expedition Manager - unlock it forever with Diamonds; Diamonds spent on rentals count toward the price\n• New: Clear Corrupted Visions Temple upgrade - turn the visions on or off\n• The bobber lands where you tap the water; smoother fishing animations up to 60 FPS\n• New flight animations and catch effects for Seagulls, Bugs, Jellyfish, Spawn of Cthulhu and Reindeer\n• Mythic finds rebalanced: Open Seas Mythics come more often, Corrupted Mythics depend on Fortune\n• Faster menus, Market and return to the game, lower battery use\n• Fixed (iOS): sound recovers when iOS stops it during play", "et": "• Uus: ilmakalad - 54 unikaalset kala, mis võtavad ainult oma ilmaga, koos Weather Mastery medalite, Weather Resonance boonuse ja salajase Tempest Bobberiga\n• Uus: Feeding Frenzy - puuduta aktiivse hõimu kalaparvi ja saa Tribe edenemist\n• Uus: Fishing Life - kalade varjud, ujuki reaktsioonid, püügianimatsioonid ja haruldased tsooniloomad\n• Uus: Permanent Expedition Manager - ava see teemantidega jäädavalt; rendile kulutatud teemandid lähevad hinna sisse\n• Uus: Templi täiendus Clear Corrupted Visions - lülita nägemused sisse või välja\n• Ujuk maandub sinna, kuhu vett puudutad; sujuvamad püügianimatsioonid kuni 60 FPS\n• Uued lennuanimatsioonid ja püügiefektid kajakatele, putukatele, meduusidele, Spawn of Cthulhule ja põhjapõtradele\n• Mythicute leidmine tasakaalustatud: Open Seas Mythicud tulevad sagedamini, Corrupted Mythicud sõltuvad Fortune'ist\n• Kiiremad menüüd, Market ja mängu naasmine, väiksem akukulu\n• Parandatud (iOS): heli taastub, kui iOS selle mängu ajal peatab", "de": "• Neu: Wetterfische - 54 einzigartige Fische, die nur bei ihrem Wetter anbeißen, mit Weather-Mastery-Medaillen, Weather-Resonance-Bonus und dem geheimen Tempest Bobber\n• Neu: Feeding Frenzy - tippe auf Schwärme der Fische deines aktiven Stammes für Tribe-Fortschritt\n• Neu: Fishing Life - Fischschatten, Reaktionen des Schwimmers, Fanganimationen und seltene Tiere in den Zonen\n• Neu: Permanent Expedition Manager - schalte ihn mit Diamanten für immer frei; für Mieten ausgegebene Diamanten werden auf den Preis angerechnet\n• Neu: Tempel-Upgrade Clear Corrupted Visions - schalte die Visionen ein oder aus\n• Der Schwimmer landet dort, wo du aufs Wasser tippst; flüssigere Angelanimationen mit bis zu 60 FPS\n• Neue Fluganimationen und Fangeffekte für Möwen, Käfer, Quallen, Spawn of Cthulhu und Rentiere\n• Mythic-Funde neu ausbalanciert: Open-Seas-Mythics kommen häufiger, Corrupted Mythics hängen von Fortune ab\n• Schnellere Menüs, schnellerer Market und Wiedereinstieg ins Spiel, weniger Akkuverbrauch\n• Behoben (iOS): Der Ton kehrt zurück, wenn iOS ihn während des Spiels stoppt", "el": "• Νέο: Ψάρια καιρού - 54 μοναδικά ψάρια που τσιμπάνε μόνο στον δικό τους καιρό, με μετάλλια Weather Mastery, μπόνους Weather Resonance και το μυστικό Tempest Bobber\n• Νέο: Feeding Frenzy - πάτα τα κοπάδια ψαριών της ενεργής φυλής σου για πρόοδο Tribe\n• Νέο: Fishing Life - σκιές ψαριών, αντιδράσεις του φελλού, κινούμενα σχέδια ψαρέματος και σπάνια άγρια ζωή στις ζώνες\n• Νέο: Permanent Expedition Manager - ξεκλείδωσέ τον για πάντα με Διαμάντια· τα Διαμάντια που ξόδεψες σε ενοικιάσεις μετράνε στην τιμή\n• Νέο: Αναβάθμιση Ναού Clear Corrupted Visions - ενεργοποίησε ή απενεργοποίησε τα οράματα\n• Ο φελλός προσγειώνεται εκεί που πατάς στο νερό· πιο ομαλά κινούμενα σχέδια ψαρέματος έως 60 FPS\n• Νέα κινούμενα σχέδια πτήσης και εφέ αλίευσης για γλάρους, έντομα, μέδουσες, Spawn of Cthulhu και ταράνδους\n• Νέα ισορροπία στα Mythic: τα Open Seas Mythics έρχονται πιο συχνά, τα Corrupted Mythics εξαρτώνται από το Fortune\n• Πιο γρήγορα μενού, Market και επιστροφή στο παιχνίδι, μικρότερη κατανάλωση μπαταρίας\n• Διορθώθηκε (iOS): ο ήχος επανέρχεται όταν το iOS τον σταματά κατά το παιχνίδι", "es": "• Nuevo: Peces del clima - 54 peces únicos que solo pican con su clima, con medallas de Weather Mastery, bonificación de Weather Resonance y el secreto Tempest Bobber\n• Nuevo: Feeding Frenzy - toca los bancos de peces de tu tribu activa para avanzar en Tribe\n• Nuevo: Fishing Life - sombras de peces, reacciones del flotador, animaciones de captura y fauna rara en las zonas\n• Nuevo: Permanent Expedition Manager - desbloquéalo para siempre con Diamantes; los Diamantes gastados en alquileres cuentan para el precio\n• Nuevo: Mejora del Templo Clear Corrupted Visions - activa o desactiva las visiones\n• El flotador cae donde tocas el agua; animaciones de pesca más fluidas hasta 60 FPS\n• Nuevas animaciones de vuelo y efectos de captura para gaviotas, insectos, medusas, Spawn of Cthulhu y renos\n• Hallazgos Mythic reequilibrados: los Mythics de Open Seas aparecen más a menudo, los Corrupted Mythics dependen de Fortune\n• Menús, Market y regreso al juego más rápidos, menor consumo de batería\n• Corregido (iOS): el sonido vuelve cuando iOS lo detiene durante el juego", "fr": "• Nouveau : Poissons météo - 54 poissons uniques qui ne mordent que par leur météo, avec médailles Weather Mastery, bonus Weather Resonance et le Tempest Bobber secret\n• Nouveau : Feeding Frenzy - touchez les bancs de poissons de votre tribu active pour progresser dans Tribe\n• Nouveau : Fishing Life - ombres de poissons, réactions du bouchon, animations de prise et faune rare dans les zones\n• Nouveau : Permanent Expedition Manager - débloquez-le pour toujours avec des Diamants ; les Diamants dépensés en locations comptent dans le prix\n• Nouveau : Amélioration du Temple Clear Corrupted Visions - activez ou désactivez les visions\n• Le bouchon tombe là où vous touchez l'eau ; animations de pêche plus fluides jusqu'à 60 FPS\n• Nouvelles animations de vol et effets de capture pour les mouettes, insectes, méduses, Spawn of Cthulhu et rennes\n• Trouvailles Mythic rééquilibrées : les Mythics d'Open Seas arrivent plus souvent, les Corrupted Mythics dépendent de la Fortune\n• Menus, Market et retour au jeu plus rapides, moins de batterie consommée\n• Corrigé (iOS) : le son revient quand iOS l'arrête pendant le jeu", "id": "• Baru: Ikan cuaca - 54 ikan unik yang hanya menggigit saat cuacanya, dengan medali Weather Mastery, bonus Weather Resonance, dan Tempest Bobber rahasia\n• Baru: Feeding Frenzy - ketuk kawanan ikan suku aktifmu untuk progres Tribe\n• Baru: Fishing Life - bayangan ikan, reaksi pelampung, animasi tangkapan, dan satwa langka di zona\n• Baru: Permanent Expedition Manager - buka selamanya dengan Berlian; Berlian yang dipakai untuk sewa dihitung ke harganya\n• Baru: Upgrade Kuil Clear Corrupted Visions - nyalakan atau matikan penglihatan\n• Pelampung mendarat di tempat kamu mengetuk air; animasi memancing lebih mulus hingga 60 FPS\n• Animasi terbang dan efek tangkapan baru untuk Camar, Serangga, Ubur-ubur, Spawn of Cthulhu, dan Rusa Kutub\n• Penemuan Mythic diseimbangkan ulang: Mythic Open Seas lebih sering muncul, Corrupted Mythic bergantung pada Fortune\n• Menu, Market, dan kembali ke game lebih cepat, hemat baterai\n• Diperbaiki (iOS): suara pulih saat iOS menghentikannya ketika bermain", "it": "• Novità: Pesci del meteo - 54 pesci unici che abboccano solo col loro meteo, con medaglie Weather Mastery, bonus Weather Resonance e il segreto Tempest Bobber\n• Novità: Feeding Frenzy - tocca i banchi di pesci della tua tribù attiva per avanzare in Tribe\n• Novità: Fishing Life - ombre dei pesci, reazioni del galleggiante, animazioni di cattura e fauna rara nelle zone\n• Novità: Permanent Expedition Manager - sbloccalo per sempre con i Diamanti; i Diamanti spesi in noleggi contano sul prezzo\n• Novità: Potenziamento del Tempio Clear Corrupted Visions - attiva o disattiva le visioni\n• Il galleggiante cade dove tocchi l'acqua; animazioni di pesca più fluide fino a 60 FPS\n• Nuove animazioni di volo ed effetti di cattura per gabbiani, insetti, meduse, Spawn of Cthulhu e renne\n• Ritrovamenti Mythic ribilanciati: i Mythic di Open Seas arrivano più spesso, i Corrupted Mythic dipendono dalla Fortune\n• Menu, Market e ritorno al gioco più veloci, minor consumo di batteria\n• Risolto (iOS): l'audio torna quando iOS lo interrompe durante il gioco", "ja": "• 新機能：天気の魚 - その天気の時だけ釣れる54種類のユニークな魚。Weather Masteryメダル、Weather Resonanceボーナス、秘密のTempest Bobber付き\n• 新機能：Feeding Frenzy - アクティブな部族の魚群をタップしてTribeの進行度を獲得\n• 新機能：Fishing Life - 魚の影、ウキの反応、釣りアニメーション、ゾーンの珍しい生き物\n• 新機能：Permanent Expedition Manager - ダイヤで永久に解放。レンタルに使ったダイヤは価格から差し引かれます\n• 新機能：寺院のアップグレードClear Corrupted Visions - ビジョンのオン/オフを切り替え\n• ウキは水面をタップした場所に着水。釣りアニメーションが最大60FPSでより滑らかに\n• カモメ、虫、クラゲ、Spawn of Cthulhu、トナカイの新しい飛行アニメーションと捕獲エフェクト\n• Mythicの発見を調整：Open SeasのMythicがより頻繁に、Corrupted MythicはFortuneに依存\n• メニュー、Market、ゲーム復帰が高速化、バッテリー消費を削減\n• 修正（iOS）：プレイ中にiOSがサウンドを停止しても復帰するように", "ko": "• 신규: 날씨 물고기 - 자기 날씨에만 무는 54종의 고유한 물고기, Weather Mastery 메달, Weather Resonance 보너스, 비밀 Tempest Bobber 포함\n• 신규: Feeding Frenzy - 활성 부족의 물고기 떼를 탭해 Tribe 진행도를 얻으세요\n• 신규: Fishing Life - 물고기 그림자, 찌 반응, 낚시 애니메이션, 구역의 희귀 야생동물\n• 신규: Permanent Expedition Manager - 다이아몬드로 영구 해제; 대여에 쓴 다이아몬드는 가격에 포함됩니다\n• 신규: 사원 업그레이드 Clear Corrupted Visions - 환영을 켜거나 끄세요\n• 찌가 물을 탭한 곳에 떨어집니다; 최대 60 FPS의 더 부드러운 낚시 애니메이션\n• 갈매기, 벌레, 해파리, Spawn of Cthulhu, 순록의 새로운 비행 애니메이션과 포획 효과\n• Mythic 발견 재조정: Open Seas Mythic이 더 자주 나오고, Corrupted Mythic은 Fortune에 따라 달라집니다\n• 더 빠른 메뉴, Market, 게임 복귀, 배터리 사용량 감소\n• 수정 (iOS): 플레이 중 iOS가 소리를 멈춰도 다시 복구됩니다", "nl": "• Nieuw: Weervissen - 54 unieke vissen die alleen bij hun weer bijten, met Weather Mastery-medailles, Weather Resonance-bonus en de geheime Tempest Bobber\n• Nieuw: Feeding Frenzy - tik op scholen vissen van je actieve stam voor Tribe-voortgang\n• Nieuw: Fishing Life - visschaduwen, reacties van de dobber, vangstanimaties en zeldzame dieren in de zones\n• Nieuw: Permanent Expedition Manager - ontgrendel hem voor altijd met Diamanten; Diamanten besteed aan huur tellen mee voor de prijs\n• Nieuw: Tempelupgrade Clear Corrupted Visions - zet de visioenen aan of uit\n• De dobber landt waar je op het water tikt; vloeiendere visanimaties tot 60 FPS\n• Nieuwe vlieganimaties en vangsteffecten voor meeuwen, insecten, kwallen, Spawn of Cthulhu en rendieren\n• Mythic-vondsten opnieuw gebalanceerd: Open Seas Mythics komen vaker, Corrupted Mythics hangen af van Fortune\n• Snellere menu's, Market en terugkeer naar het spel, minder batterijverbruik\n• Opgelost (iOS): geluid komt terug wanneer iOS het tijdens het spelen stopt", "pl": "• Nowość: Ryby pogodowe - 54 unikalne ryby, które biorą tylko przy swojej pogodzie, z medalami Weather Mastery, bonusem Weather Resonance i sekretnym Tempest Bobber\n• Nowość: Feeding Frenzy - dotykaj ławic ryb swojego aktywnego plemienia, aby zdobyć postęp Tribe\n• Nowość: Fishing Life - cienie ryb, reakcje spławika, animacje połowu i rzadkie zwierzęta w strefach\n• Nowość: Permanent Expedition Manager - odblokuj go na zawsze za Diamenty; Diamenty wydane na wynajem liczą się do ceny\n• Nowość: Ulepszenie Świątyni Clear Corrupted Visions - włącz lub wyłącz wizje\n• Spławik ląduje tam, gdzie dotkniesz wody; płynniejsze animacje łowienia do 60 FPS\n• Nowe animacje lotu i efekty złapania dla mew, owadów, meduz, Spawn of Cthulhu i reniferów\n• Nowy balans znalezisk Mythic: Mythiki z Open Seas pojawiają się częściej, Corrupted Mythiki zależą od Fortune\n• Szybsze menu, Market i powrót do gry, mniejsze zużycie baterii\n• Naprawiono (iOS): dźwięk wraca, gdy iOS zatrzyma go podczas gry", "pt-BR": "• Novo: Peixes do clima - 54 peixes únicos que só mordem no seu clima, com medalhas Weather Mastery, bônus Weather Resonance e o secreto Tempest Bobber\n• Novo: Feeding Frenzy - toque nos cardumes da sua tribo ativa para progresso de Tribe\n• Novo: Fishing Life - sombras de peixes, reações da boia, animações de captura e vida selvagem rara nas zonas\n• Novo: Permanent Expedition Manager - desbloqueie para sempre com Diamantes; os Diamantes gastos em aluguéis contam para o preço\n• Novo: Melhoria do Templo Clear Corrupted Visions - ligue ou desligue as visões\n• A boia cai onde você toca na água; animações de pesca mais suaves até 60 FPS\n• Novas animações de voo e efeitos de captura para gaivotas, insetos, águas-vivas, Spawn of Cthulhu e renas\n• Achados Mythic rebalanceados: Mythics de Open Seas aparecem com mais frequência, Corrupted Mythics dependem da Fortune\n• Menus, Market e retorno ao jogo mais rápidos, menor uso de bateria\n• Corrigido (iOS): o som volta quando o iOS o interrompe durante o jogo", "th": "• ใหม่: ปลาตามสภาพอากาศ - ปลาเฉพาะ 54 ชนิดที่กินเบ็ดเฉพาะในสภาพอากาศของมัน พร้อมเหรียญ Weather Mastery โบนัส Weather Resonance และ Tempest Bobber ลับ\n• ใหม่: Feeding Frenzy - แตะฝูงปลาของเผ่าที่ใช้งานอยู่เพื่อรับความคืบหน้า Tribe\n• ใหม่: Fishing Life - เงาปลา การตอบสนองของทุ่น แอนิเมชันการจับ และสัตว์ป่าหายากในโซน\n• ใหม่: Permanent Expedition Manager - ปลดล็อกถาวรด้วยเพชร เพชรที่ใช้เช่าจะนับรวมในราคา\n• ใหม่: อัปเกรดวิหาร Clear Corrupted Visions - เปิดหรือปิดนิมิต\n• ทุ่นจะตกตรงจุดที่คุณแตะน้ำ แอนิเมชันตกปลาลื่นไหลขึ้นสูงสุด 60 FPS\n• แอนิเมชันการบินและเอฟเฟกต์การจับใหม่สำหรับนกนางนวล แมลง แมงกะพรุน Spawn of Cthulhu และกวางเรนเดียร์\n• ปรับสมดุลการพบ Mythic: Mythic ของ Open Seas มาบ่อยขึ้น Corrupted Mythic ขึ้นกับ Fortune\n• เมนู Market และการกลับเข้าเกมเร็วขึ้น ใช้แบตเตอรี่น้อยลง\n• แก้ไข (iOS): เสียงกลับมาเมื่อ iOS หยุดเสียงระหว่างเล่น", "tr": "• Yeni: Hava balıkları - yalnızca kendi havalarında oltaya gelen 54 benzersiz balık; Weather Mastery madalyaları, Weather Resonance bonusu ve gizli Tempest Bobber ile\n• Yeni: Feeding Frenzy - Tribe ilerlemesi için aktif kabilenin balık sürülerine dokun\n• Yeni: Fishing Life - balık gölgeleri, şamandıra tepkileri, yakalama animasyonları ve bölgelerde nadir yaban hayatı\n• Yeni: Permanent Expedition Manager - Elmaslarla sonsuza dek aç; kiralamalara harcanan Elmaslar fiyattan düşülür\n• Yeni: Tapınak geliştirmesi Clear Corrupted Visions - vizyonları aç veya kapat\n• Şamandıra suya dokunduğun yere düşer; 60 FPS'ye kadar daha akıcı balık tutma animasyonları\n• Martılar, böcekler, denizanaları, Spawn of Cthulhu ve ren geyikleri için yeni uçuş animasyonları ve yakalama efektleri\n• Mythic bulma dengelendi: Open Seas Mythic'leri daha sık gelir, Corrupted Mythic'ler Fortune'a bağlıdır\n• Daha hızlı menüler, Market ve oyuna dönüş, daha az pil kullanımı\n• Düzeltildi (iOS): oyun sırasında iOS sesi durdurursa ses geri gelir", "vi": "• Mới: Cá thời tiết - 54 loài cá độc đáo chỉ cắn câu khi đúng thời tiết của chúng, kèm huy chương Weather Mastery, thưởng Weather Resonance và Tempest Bobber bí mật\n• Mới: Feeding Frenzy - chạm vào đàn cá của bộ tộc đang hoạt động để nhận tiến độ Tribe\n• Mới: Fishing Life - bóng cá, phản ứng của phao, hoạt ảnh bắt cá và động vật hoang dã hiếm trong các khu vực\n• Mới: Permanent Expedition Manager - mở khóa vĩnh viễn bằng Kim cương; Kim cương đã dùng để thuê được trừ vào giá\n• Mới: Nâng cấp Đền Clear Corrupted Visions - bật hoặc tắt các ảo ảnh\n• Phao rơi đúng chỗ bạn chạm vào mặt nước; hoạt ảnh câu cá mượt hơn đến 60 FPS\n• Hoạt ảnh bay và hiệu ứng bắt mới cho Mòng biển, Bọ, Sứa, Spawn of Cthulhu và Tuần lộc\n• Cân bằng lại việc tìm Mythic: Mythic ở Open Seas xuất hiện thường xuyên hơn, Corrupted Mythic phụ thuộc vào Fortune\n• Menu, Market và quay lại game nhanh hơn, tốn ít pin hơn\n• Đã sửa (iOS): âm thanh được khôi phục khi iOS dừng nó trong lúc chơi", "zh-CN": "• 新增：天气鱼 - 54 种只在各自天气下咬钩的独特鱼类，附带 Weather Mastery 奖牌、Weather Resonance 加成和秘密的 Tempest Bobber\n• 新增：Feeding Frenzy - 点击当前部落的鱼群获得 Tribe 进度\n• 新增：Fishing Life - 鱼影、浮标反应、捕获动画和区域中的稀有野生动物\n• 新增：Permanent Expedition Manager - 用钻石永久解锁；租用时花费的钻石会抵扣价格\n• 新增：神殿升级 Clear Corrupted Visions - 开启或关闭幻象\n• 浮标会落在你点击的水面位置；钓鱼动画更流畅，最高 60 FPS\n• 海鸥、虫子、水母、Spawn of Cthulhu 和驯鹿的新飞行动画与捕获特效\n• Mythic 发现重新平衡：Open Seas Mythic 出现更频繁，Corrupted Mythic 取决于 Fortune\n• 菜单、Market 和返回游戏更快，耗电更少\n• 已修复（iOS）：游戏中 iOS 停止声音后声音会恢复", "zh-TW": "• 新增：天氣魚 - 54 種只在各自天氣下咬鉤的獨特魚類，附帶 Weather Mastery 獎牌、Weather Resonance 加成和秘密的 Tempest Bobber\n• 新增：Feeding Frenzy - 點擊目前部落的魚群獲得 Tribe 進度\n• 新增：Fishing Life - 魚影、浮標反應、捕獲動畫和區域中的稀有野生動物\n• 新增：Permanent Expedition Manager - 用鑽石永久解鎖；租用時花費的鑽石會折抵價格\n• 新增：神殿升級 Clear Corrupted Visions - 開啟或關閉幻象\n• 浮標會落在你點擊的水面位置；釣魚動畫更流暢，最高 60 FPS\n• 海鷗、蟲子、水母、Spawn of Cthulhu 和馴鹿的新飛行動畫與捕獲特效\n• Mythic 發現重新平衡：Open Seas Mythic 出現更頻繁，Corrupted Mythic 取決於 Fortune\n• 選單、Market 和返回遊戲更快，耗電更少\n• 已修正（iOS）：遊戲中 iOS 停止聲音後聲音會恢復"} },
  { build: 764, date: "2026-12-18", texts: {"en": "• New: Weather - every zone has its own weather that changes every 6 minutes and gives small bonuses (tap the weather icon next to the clock)\n• New: 12 weather fish to collect in the Fishdex\n• New: catch animations - the cast, a fish shadow before the bite and the fish leaping into the catch card (Settings > Gameplay > Catch FX)\n• New: Weather FX setting (Settings > Gameplay)\n• New Seagull pet item: Abyssal Conch - while worn, Scavenger Swarm can also summon Spawns of Cthulhu. Found from Abyssal Jellyfish\n• Several Spawns of Cthulhu can now be on screen at once, and a Spawn stays dazed for a moment after each teleport\n• Smoother performance with big Seagull skill swarms\n• Fixed: a boss fight no longer freezes after the phone goes to sleep", "et": "• Uus: ilm - igal tsoonil on oma ilm, mis vahetub iga 6 minuti järel ja annab väikseid boonuseid (vajuta kella kõrval olevat ilmaikooni)\n• Uus: 12 ilmakala, mida Fishdexi koguda\n• Uus: püügianimatsioonid - õnge viskamine, kala vari enne haakumist ja kala hüpe saagikaardile (Settings > Gameplay > Catch FX)\n• Uus: Weather FX seade (Settings > Gameplay)\n• Uus Seagulli pet item: Abyssal Conch - kui see on seljas, võib Scavenger Swarm kutsuda ka Spawn of Cthulhusid. Leitav Abyssal Jellyfishidest\n• Ekraanil võib nüüd olla mitu Spawn of Cthulhut korraga ja Spawn on pärast igat teleporti hetkeks uimane\n• Sujuvam jõudlus suurte Seagulli skilli parvede ajal\n• Parandatud: bossilahing ei külmu enam pärast telefoni unerežiimi minekut", "de": "• Neu: Wetter - jede Zone hat ihr eigenes Wetter, das alle 6 Minuten wechselt und kleine Boni gibt (tippe auf das Wettersymbol neben der Uhr)\n• Neu: 12 Wetterfische zum Sammeln im Fishdex\n• Neu: Fanganimationen - der Wurf, ein Fischschatten vor dem Biss und der Fisch, der in die Fangkarte springt (Settings > Gameplay > Catch FX)\n• Neu: Einstellung Weather FX (Settings > Gameplay)\n• Neuer Gegenstand für den Seagull-Pet: Abyssal Conch - solange er getragen wird, kann Scavenger Swarm auch Spawns of Cthulhu herbeirufen. Zu finden bei Abyssal Jellyfish\n• Es können jetzt mehrere Spawns of Cthulhu gleichzeitig auf dem Bildschirm sein, und ein Spawn bleibt nach jedem Teleport kurz benommen\n• Flüssigere Leistung bei großen Seagull-Skill-Schwärmen\n• Behoben: Ein Bosskampf friert nicht mehr ein, nachdem das Handy in den Ruhemodus gegangen ist", "el": "• Νέο: Καιρός - κάθε ζώνη έχει τον δικό της καιρό που αλλάζει κάθε 6 λεπτά και δίνει μικρά μπόνους (πάτα το εικονίδιο καιρού δίπλα στο ρολόι)\n• Νέο: 12 ψάρια καιρού για συλλογή στο Fishdex\n• Νέο: κινούμενα σχέδια ψαρέματος - το ρίξιμο, μια σκιά ψαριού πριν το τσίμπημα και το ψάρι που πηδά στην κάρτα ψαριάς (Settings > Gameplay > Catch FX)\n• Νέο: ρύθμιση Weather FX (Settings > Gameplay)\n• Νέο αντικείμενο για το κατοικίδιο Seagull: Abyssal Conch - όσο το φοράει, το Scavenger Swarm μπορεί να καλέσει και Spawns of Cthulhu. Βρίσκεται από Abyssal Jellyfish\n• Τώρα μπορούν να είναι πολλά Spawns of Cthulhu στην οθόνη ταυτόχρονα, και ένα Spawn μένει ζαλισμένο για λίγο μετά από κάθε τηλεμεταφορά\n• Πιο ομαλή απόδοση με μεγάλα σμήνη από το skill του Seagull\n• Διορθώθηκε: μια μάχη με boss δεν παγώνει πια όταν το τηλέφωνο μπαίνει σε αδράνεια", "es": "• Nuevo: Clima - cada zona tiene su propio clima, que cambia cada 6 minutos y da pequeñas bonificaciones (toca el icono del clima junto al reloj)\n• Nuevo: 12 peces del clima para coleccionar en el Fishdex\n• Nuevo: animaciones de pesca - el lanzamiento, la sombra de un pez antes de picar y el pez saltando a la tarjeta de captura (Settings > Gameplay > Catch FX)\n• Nuevo: ajuste Weather FX (Settings > Gameplay)\n• Nuevo objeto para la mascota Seagull: Abyssal Conch - mientras lo lleva, Scavenger Swarm también puede invocar Spawns of Cthulhu. Se encuentra en las Abyssal Jellyfish\n• Ahora puede haber varios Spawns of Cthulhu en pantalla a la vez, y un Spawn queda aturdido un momento tras cada teletransporte\n• Rendimiento más fluido con grandes enjambres del skill del Seagull\n• Corregido: una batalla contra un jefe ya no se congela después de que el teléfono entre en reposo", "fr": "• Nouveau : Météo - chaque zone a sa propre météo, qui change toutes les 6 minutes et donne de petits bonus (touchez l'icône météo à côté de l'horloge)\n• Nouveau : 12 poissons météo à collectionner dans le Fishdex\n• Nouveau : animations de pêche - le lancer, l'ombre d'un poisson avant la touche et le poisson qui saute dans la carte de prise (Settings > Gameplay > Catch FX)\n• Nouveau : réglage Weather FX (Settings > Gameplay)\n• Nouvel objet pour le familier Seagull : Abyssal Conch - tant qu'il le porte, Scavenger Swarm peut aussi invoquer des Spawns of Cthulhu. Se trouve sur les Abyssal Jellyfish\n• Plusieurs Spawns of Cthulhu peuvent désormais être à l'écran en même temps, et un Spawn reste étourdi un instant après chaque téléportation\n• Performances plus fluides avec les grands essaims du skill du Seagull\n• Corrigé : un combat de boss ne se fige plus après la mise en veille du téléphone", "id": "• Baru: Cuaca - setiap zona punya cuaca sendiri yang berganti setiap 6 menit dan memberi bonus kecil (ketuk ikon cuaca di samping jam)\n• Baru: 12 ikan cuaca untuk dikoleksi di Fishdex\n• Baru: animasi memancing - lemparan, bayangan ikan sebelum menggigit, dan ikan yang melompat ke kartu tangkapan (Settings > Gameplay > Catch FX)\n• Baru: pengaturan Weather FX (Settings > Gameplay)\n• Item baru untuk pet Seagull: Abyssal Conch - selama dipakai, Scavenger Swarm juga bisa memanggil Spawn of Cthulhu. Ditemukan dari Abyssal Jellyfish\n• Kini beberapa Spawn of Cthulhu bisa muncul di layar sekaligus, dan Spawn akan pusing sejenak setelah setiap teleportasi\n• Performa lebih lancar saat kawanan besar dari skill Seagull\n• Diperbaiki: pertarungan boss tidak lagi membeku setelah ponsel masuk mode tidur", "it": "• Novità: Meteo - ogni zona ha il suo meteo, che cambia ogni 6 minuti e dà piccoli bonus (tocca l'icona del meteo accanto all'orologio)\n• Novità: 12 pesci del meteo da collezionare nel Fishdex\n• Novità: animazioni di pesca - il lancio, l'ombra di un pesce prima dell'abboccata e il pesce che salta nella scheda della cattura (Settings > Gameplay > Catch FX)\n• Novità: impostazione Weather FX (Settings > Gameplay)\n• Nuovo oggetto per il pet Seagull: Abyssal Conch - finché lo indossa, Scavenger Swarm può evocare anche Spawns of Cthulhu. Si trova dalle Abyssal Jellyfish\n• Ora possono esserci più Spawns of Cthulhu sullo schermo contemporaneamente, e uno Spawn resta stordito per un attimo dopo ogni teletrasporto\n• Prestazioni più fluide con i grandi sciami della skill del Seagull\n• Corretto: una battaglia contro un boss non si blocca più dopo che il telefono va in standby", "ja": "• 新機能：天気 - 各ゾーンに独自の天気があり、6分ごとに変わって小さなボーナスを与えます（時計の横の天気アイコンをタップ）\n• 新機能：Fishdexで集められる天気の魚12種\n• 新機能：釣りアニメーション - キャスト、アタリ前の魚影、魚が釣果カードへ飛び込む演出（Settings > Gameplay > Catch FX）\n• 新機能：Weather FX設定（Settings > Gameplay）\n• Seagullペットの新アイテム：Abyssal Conch - 装備中はScavenger SwarmでSpawn of Cthulhuも呼び出せます。Abyssal Jellyfishから入手\n• Spawn of Cthulhuが同時に複数画面に出られるようになり、テレポートのたびに少しの間気絶します\n• Seagullのスキルによる大群でも動作がより滑らかに\n• 修正：スマホがスリープした後にボス戦が固まらなくなりました", "ko": "• 신규: 날씨 - 각 구역마다 6분마다 바뀌며 작은 보너스를 주는 고유한 날씨가 있습니다 (시계 옆 날씨 아이콘을 탭하세요)\n• 신규: Fishdex에서 모을 수 있는 날씨 물고기 12종\n• 신규: 낚시 애니메이션 - 캐스팅, 입질 전 물고기 그림자, 물고기가 어획 카드로 뛰어드는 연출 (Settings > Gameplay > Catch FX)\n• 신규: Weather FX 설정 (Settings > Gameplay)\n• Seagull 펫 신규 아이템: Abyssal Conch - 착용 중에는 Scavenger Swarm이 Spawn of Cthulhu도 소환할 수 있습니다. Abyssal Jellyfish에서 획득\n• 이제 여러 Spawn of Cthulhu가 동시에 화면에 나타날 수 있으며, Spawn은 순간이동할 때마다 잠시 기절합니다\n• Seagull 스킬의 큰 무리에서도 더 부드러운 성능\n• 수정: 휴대폰이 절전 모드에 들어간 후 보스 전투가 더 이상 멈추지 않습니다", "nl": "• Nieuw: Weer - elke zone heeft zijn eigen weer, dat elke 6 minuten verandert en kleine bonussen geeft (tik op het weericoon naast de klok)\n• Nieuw: 12 weervissen om te verzamelen in de Fishdex\n• Nieuw: vangstanimaties - de worp, een visschaduw vóór de beet en de vis die in de vangstkaart springt (Settings > Gameplay > Catch FX)\n• Nieuw: instelling Weather FX (Settings > Gameplay)\n• Nieuw item voor het Seagull-huisdier: Abyssal Conch - zolang hij hem draagt, kan Scavenger Swarm ook Spawns of Cthulhu oproepen. Te vinden bij Abyssal Jellyfish\n• Er kunnen nu meerdere Spawns of Cthulhu tegelijk op het scherm zijn, en een Spawn is na elke teleport even verdoofd\n• Soepelere prestaties bij grote zwermen van de Seagull-skill\n• Opgelost: een bossgevecht bevriest niet meer nadat de telefoon in slaapstand is gegaan", "pl": "• Nowość: Pogoda - każda strefa ma własną pogodę, która zmienia się co 6 minut i daje małe bonusy (dotknij ikony pogody obok zegara)\n• Nowość: 12 ryb pogodowych do zebrania w Fishdex\n• Nowość: animacje połowu - zarzucenie, cień ryby przed braniem i ryba wskakująca na kartę połowu (Settings > Gameplay > Catch FX)\n• Nowość: ustawienie Weather FX (Settings > Gameplay)\n• Nowy przedmiot dla zwierzaka Seagull: Abyssal Conch - gdy go nosi, Scavenger Swarm może przywołać także Spawn of Cthulhu. Można go znaleźć przy Abyssal Jellyfish\n• Na ekranie może teraz być kilka Spawn of Cthulhu naraz, a Spawn jest przez chwilę oszołomiony po każdej teleportacji\n• Płynniejsze działanie przy dużych rojach ze skilla Seagulla\n• Naprawiono: walka z bossem nie zawiesza się już po uśpieniu telefonu", "pt-BR": "• Novo: Clima - cada zona tem seu próprio clima, que muda a cada 6 minutos e dá pequenos bônus (toque no ícone do clima ao lado do relógio)\n• Novo: 12 peixes do clima para colecionar no Fishdex\n• Novo: animações de pesca - o arremesso, a sombra de um peixe antes da fisgada e o peixe saltando para o cartão de captura (Settings > Gameplay > Catch FX)\n• Novo: ajuste Weather FX (Settings > Gameplay)\n• Novo item para o pet Seagull: Abyssal Conch - enquanto equipado, o Scavenger Swarm também pode invocar Spawns of Cthulhu. Encontrado nas Abyssal Jellyfish\n• Agora vários Spawns of Cthulhu podem aparecer na tela ao mesmo tempo, e um Spawn fica atordoado por um instante após cada teleporte\n• Desempenho mais suave com grandes enxames do skill do Seagull\n• Corrigido: uma batalha contra chefe não congela mais depois que o celular entra em repouso", "th": "• ใหม่: สภาพอากาศ - แต่ละโซนมีสภาพอากาศของตัวเองที่เปลี่ยนทุก 6 นาทีและให้โบนัสเล็กน้อย (แตะไอคอนสภาพอากาศข้างนาฬิกา)\n• ใหม่: ปลาสภาพอากาศ 12 ชนิดให้สะสมใน Fishdex\n• ใหม่: แอนิเมชันการตกปลา - การเหวี่ยงเบ็ด เงาปลาก่อนกินเหยื่อ และปลากระโดดเข้าการ์ดที่จับได้ (Settings > Gameplay > Catch FX)\n• ใหม่: การตั้งค่า Weather FX (Settings > Gameplay)\n• ไอเทมใหม่สำหรับสัตว์เลี้ยง Seagull: Abyssal Conch - ขณะสวมใส่ Scavenger Swarm สามารถเรียก Spawn of Cthulhu ได้ด้วย พบได้จาก Abyssal Jellyfish\n• ตอนนี้ Spawn of Cthulhu หลายตัวปรากฏบนหน้าจอพร้อมกันได้ และ Spawn จะมึนงงชั่วครู่หลังวาร์ปแต่ละครั้ง\n• ประสิทธิภาพลื่นขึ้นเมื่อมีฝูงใหญ่จากสกิลของ Seagull\n• แก้ไข: การต่อสู้กับบอสไม่ค้างอีกต่อไปหลังโทรศัพท์เข้าโหมดพัก", "tr": "• Yeni: Hava durumu - her bölgenin her 6 dakikada bir değişen ve küçük bonuslar veren kendi havası var (saatin yanındaki hava simgesine dokun)\n• Yeni: Fishdex'te toplanacak 12 hava balığı\n• Yeni: av animasyonları - olta atışı, ısırıktan önce bir balık gölgesi ve balığın av kartına sıçraması (Settings > Gameplay > Catch FX)\n• Yeni: Weather FX ayarı (Settings > Gameplay)\n• Seagull evcil hayvanı için yeni eşya: Abyssal Conch - takılıyken Scavenger Swarm, Spawn of Cthulhu da çağırabilir. Abyssal Jellyfish'lerden bulunur\n• Artık ekranda aynı anda birden fazla Spawn of Cthulhu olabilir ve bir Spawn her ışınlanmadan sonra kısa bir süre sersemler\n• Büyük Seagull yeteneği sürülerinde daha akıcı performans\n• Düzeltildi: telefon uyku moduna geçtikten sonra boss savaşı artık donmuyor", "vi": "• Mới: Thời tiết - mỗi khu vực có thời tiết riêng, thay đổi mỗi 6 phút và cho phần thưởng nhỏ (chạm vào biểu tượng thời tiết cạnh đồng hồ)\n• Mới: 12 loài cá thời tiết để sưu tầm trong Fishdex\n• Mới: hoạt ảnh câu cá - cú quăng câu, bóng cá trước khi cắn câu và cá nhảy vào thẻ cá bắt được (Settings > Gameplay > Catch FX)\n• Mới: cài đặt Weather FX (Settings > Gameplay)\n• Vật phẩm mới cho thú cưng Seagull: Abyssal Conch - khi đeo, Scavenger Swarm cũng có thể triệu hồi Spawn of Cthulhu. Tìm được từ Abyssal Jellyfish\n• Giờ đây có thể có nhiều Spawn of Cthulhu trên màn hình cùng lúc, và Spawn bị choáng một lúc sau mỗi lần dịch chuyển\n• Hiệu năng mượt hơn với các đàn lớn từ kỹ năng của Seagull\n• Đã sửa: trận đấu boss không còn bị đứng sau khi điện thoại vào chế độ ngủ", "zh-CN": "• 新增：天气 - 每个区域都有自己的天气，每 6 分钟变化一次并提供小额加成（点击时钟旁的天气图标）\n• 新增：可在 Fishdex 中收集的 12 种天气鱼\n• 新增：钓鱼动画 - 抛竿、咬钩前的鱼影以及鱼跃入渔获卡片（Settings > Gameplay > Catch FX）\n• 新增：Weather FX 设置（Settings > Gameplay）\n• Seagull 宠物新物品：Abyssal Conch - 装备时，Scavenger Swarm 也能召唤 Spawn of Cthulhu。可从 Abyssal Jellyfish 获得\n• 现在屏幕上可以同时出现多个 Spawn of Cthulhu，并且 Spawn 每次传送后会眩晕片刻\n• Seagull 技能召唤大群时运行更流畅\n• 修复：手机进入休眠后首领战不再卡住", "zh-TW": "• 新增：天氣 - 每個區域都有自己的天氣，每 6 分鐘變化一次並提供小額加成（點擊時鐘旁的天氣圖示）\n• 新增：可在 Fishdex 中收集的 12 種天氣魚\n• 新增：釣魚動畫 - 拋竿、咬鉤前的魚影以及魚躍入漁獲卡片（Settings > Gameplay > Catch FX）\n• 新增：Weather FX 設定（Settings > Gameplay）\n• Seagull 寵物新物品：Abyssal Conch - 裝備時，Scavenger Swarm 也能召喚 Spawn of Cthulhu。可從 Abyssal Jellyfish 取得\n• 現在螢幕上可以同時出現多個 Spawn of Cthulhu，並且 Spawn 每次傳送後會暈眩片刻\n• Seagull 技能召喚大群時運行更流暢\n• 修復：手機進入休眠後首領戰不再卡住"} },
  { build: 752, date: "2026-12-16", texts: {"en":"• New: Cthulhu Corruption - Ancient Tablets from the Spawn of Cthulhu, the Temple in the Ancient City, visions, Corruption Spread, Corrupted catches, Corrupted Legendaries and Mythics, Corruption Patches\n• New: a Wanted boss every day - x3 loot on its first win of the day; Manual Fight wins give x2 all boss loot\n• New Harbor Crate items: Can of Spinach (+100% Frigate damage in the next boss battle) and Blessed Figurehead (chance to restore a sunk Frigate to full Hull)\n• New: Momentum Exchange Tier 2 and Tier 3 Map Fragments, City Focus and Unique Focus\n• New: 66 achievements and 16 daily and weekly quests\n• New: Stats show wins and attempts for every boss and more per hour estimates\n• New: Multipliers button in reward popups shows every bonus\n• Fixed (iOS): missing idle income after short breaks and missing sound effects after ads","et":"• Uus: Cthulhu Corruption - Ancient Tablets Spawn of Cthulhust, Temple Ancient Citys, nägemused, Corruption Spread, Corrupted saak, Corrupted Legendaryd ja Mythicud, Corruption Patchid\n• Uus: igapäevane Wanted boss - päeva esimene võit annab x3 saaki; Manual Fight võit annab x2 kogu bossi saagi\n• Uued Harbor Crate esemed: Spinatipurk (+100% fregati kahju järgmises bossilahingus) ja Õnnistatud vöörikuju (võimalus taastada uppunud fregati Hull täielikult)\n• Uus: Momentum Exchange Tier 2 ja Tier 3 Map Fragmendid, City Focus ja Unique Focus\n• Uus: 66 saavutust ja 16 päeva- ning nädalaülesannet\n• Uus: Statsis iga bossi võidud ja katsed ning rohkem tunnihinnanguid\n• Uus: auhinnaakendes Multipliers nupp näitab kõiki boonuseid\n• Parandatud (iOS): puuduv idle tulu pärast lühikest pausi ja puuduvad heliefektid pärast reklaame","de":"• Neu: Cthulhu Corruption - Ancient Tablets vom Spawn of Cthulhu, der Tempel in der Ancient City, Visionen, Corruption Spread, verderbte Fänge, verderbte Legendaries und Mythics, Corruption Patches\n• Neu: jeden Tag ein Wanted-Boss - x3 Beute beim ersten Sieg des Tages; Siege mit Manual Fight geben x2 auf alle Boss-Beute\n• Neue Harbor-Crate-Gegenstände: Dose Spinat (+100 % Fregattenschaden im nächsten Bosskampf) und Gesegnete Galionsfigur (Chance, eine gesunkene Fregatte mit voller Hülle wiederherzustellen)\n• Neu: Momentum Exchange mit Tier-2- und Tier-3-Kartenfragmenten, City Focus und Unique Focus\n• Neu: 66 Erfolge und 16 tägliche und wöchentliche Aufgaben\n• Neu: Stats zeigen Siege und Versuche für jeden Boss und mehr Schätzungen pro Stunde\n• Neu: Multipliers-Button in Belohnungsfenstern zeigt jeden Bonus\n• Behoben (iOS): fehlendes Idle-Einkommen nach kurzen Pausen und fehlende Soundeffekte nach Werbung","el":"• Νέο: Cthulhu Corruption - Ancient Tablets από το Spawn of Cthulhu, ο Ναός στην Ancient City, οράματα, Corruption Spread, διεφθαρμένες ψαριές, διεφθαρμένα Legendary και Mythic, Corruption Patches\n• Νέο: ένα Wanted boss κάθε μέρα - x3 λάφυρα στην πρώτη νίκη της ημέρας· οι νίκες με Manual Fight δίνουν x2 σε όλα τα λάφυρα του boss\n• Νέα αντικείμενα Harbor Crate: Κονσέρβα με σπανάκι (+100% ζημιά Φρεγάτας στην επόμενη μάχη με boss) και Ευλογημένο ακρόπρωρο (πιθανότητα να επανέλθει μια βυθισμένη Φρεγάτα με πλήρες Hull)\n• Νέο: Momentum Exchange με Map Fragments Tier 2 και Tier 3, City Focus και Unique Focus\n• Νέο: 66 επιτεύγματα και 16 ημερήσιες και εβδομαδιαίες αποστολές\n• Νέο: τα Stats δείχνουν νίκες και προσπάθειες για κάθε boss και περισσότερες εκτιμήσεις ανά ώρα\n• Νέο: το κουμπί Multipliers στα παράθυρα ανταμοιβών δείχνει κάθε μπόνους\n• Διορθώθηκε (iOS): έλειπε το idle εισόδημα μετά από σύντομα διαλείμματα και τα ηχητικά εφέ μετά από διαφημίσεις","es":"• Nuevo: Cthulhu Corruption - Ancient Tablets del Spawn of Cthulhu, el Templo en la Ancient City, visiones, Corruption Spread, capturas corruptas, Legendarios y Míticos corruptos, Corruption Patches\n• Nuevo: un jefe Wanted cada día - botín x3 en su primera victoria del día; las victorias con Manual Fight dan x2 en todo el botín del jefe\n• Nuevos objetos de Harbor Crate: Lata de espinacas (+100% de daño de la Fragata en la próxima batalla contra un jefe) y Mascarón bendito (probabilidad de restaurar una Fragata hundida con el casco completo)\n• Nuevo: Momentum Exchange con fragmentos de mapa Tier 2 y Tier 3, City Focus y Unique Focus\n• Nuevo: 66 logros y 16 misiones diarias y semanales\n• Nuevo: Stats muestra victorias e intentos de cada jefe y más estimaciones por hora\n• Nuevo: el botón Multipliers en las ventanas de recompensa muestra cada bonificación\n• Corregido (iOS): faltaban ingresos idle tras pausas cortas y efectos de sonido tras los anuncios","fr":"• Nouveau : Cthulhu Corruption - Ancient Tablets du Spawn of Cthulhu, le Temple de l'Ancient City, visions, Corruption Spread, prises corrompues, Légendaires et Mythiques corrompus, Corruption Patches\n• Nouveau : un boss Wanted chaque jour - butin x3 à sa première victoire du jour ; les victoires en Manual Fight donnent x2 sur tout le butin du boss\n• Nouveaux objets Harbor Crate : Boîte d’épinards (+100 % de dégâts de la Frégate au prochain combat de boss) et Figure de proue bénie (chance de remettre une Frégate coulée à coque pleine)\n• Nouveau : Momentum Exchange avec fragments de carte Tier 2 et Tier 3, City Focus et Unique Focus\n• Nouveau : 66 succès et 16 quêtes quotidiennes et hebdomadaires\n• Nouveau : les Stats montrent victoires et tentatives pour chaque boss et plus d'estimations par heure\n• Nouveau : le bouton Multipliers des fenêtres de récompense affiche chaque bonus\n• Corrigé (iOS) : revenus idle manquants après de courtes pauses et effets sonores manquants après les publicités","id":"• Baru: Cthulhu Corruption - Ancient Tablets dari Spawn of Cthulhu, Kuil di Ancient City, penglihatan, Corruption Spread, tangkapan Corrupted, Legendary dan Mythic Corrupted, Corruption Patches\n• Baru: boss Wanted setiap hari - loot x3 pada kemenangan pertama hari itu; kemenangan Manual Fight memberi x2 semua loot boss\n• Item Harbor Crate baru: Kaleng Bayam (+100% damage Frigate di pertarungan boss berikutnya) dan Patung Haluan Berkah (peluang memulihkan Frigate yang tenggelam ke Hull penuh)\n• Baru: Momentum Exchange Map Fragment Tier 2 dan Tier 3, City Focus dan Unique Focus\n• Baru: 66 pencapaian dan 16 misi harian dan mingguan\n• Baru: Stats menampilkan kemenangan dan percobaan untuk setiap boss dan lebih banyak perkiraan per jam\n• Baru: tombol Multipliers di popup hadiah menampilkan setiap bonus\n• Diperbaiki (iOS): pendapatan idle hilang setelah jeda singkat dan efek suara hilang setelah iklan","it":"• Novità: Cthulhu Corruption - Ancient Tablets dallo Spawn of Cthulhu, il Tempio nella Ancient City, visioni, Corruption Spread, catture corrotte, Leggendari e Mitici corrotti, Corruption Patches\n• Novità: un boss Wanted ogni giorno - bottino x3 alla prima vittoria del giorno; le vittorie con Manual Fight danno x2 su tutto il bottino del boss\n• Nuovi oggetti Harbor Crate: Lattina di spinaci (+100% danni della Fregata nella prossima battaglia contro un boss) e Polena benedetta (probabilità di riportare una Fregata affondata a scafo pieno)\n• Novità: Momentum Exchange con frammenti di mappa Tier 2 e Tier 3, City Focus e Unique Focus\n• Novità: 66 obiettivi e 16 missioni giornaliere e settimanali\n• Novità: Stats mostra vittorie e tentativi per ogni boss e più stime orarie\n• Novità: il pulsante Multipliers nelle finestre ricompensa mostra ogni bonus\n• Corretto (iOS): mancavano le entrate idle dopo brevi pause e gli effetti sonori dopo le pubblicità","ja":"• 新機能：Cthulhu Corruption - Spawn of CthulhuからのAncient Tablets、Ancient Cityの神殿、ビジョン、Corruption Spread、汚染された漁獲、汚染されたレジェンダリーとミシック、Corruption Patch\n• 新機能：毎日のWantedボス - その日最初の勝利で戦利品x3。Manual Fightでの勝利はボスの戦利品すべてx2\n• Harbor Crateの新アイテム：ほうれん草の缶詰（次のボス戦でフリゲートのダメージ+100%）と祝福の船首像（沈んだフリゲートの船体を全回復する確率）\n• 新機能：Momentum ExchangeにTier 2とTier 3の地図の欠片、City Focus、Unique Focus\n• 新機能：実績66個とデイリー・ウィークリークエスト16個\n• 新機能：Statsでボスごとの勝利数と挑戦回数、さらに多くの時間あたり推定値を表示\n• 新機能：報酬ポップアップのMultipliersボタンですべてのボーナスを表示\n• 修正（iOS）：短い休憩後に放置収入が入らない問題と、広告後に効果音が鳴らない問題","ko":"• 신규: Cthulhu Corruption - Spawn of Cthulhu의 Ancient Tablets, Ancient City의 신전, 환영, Corruption Spread, 오염된 어획, 오염된 전설 및 신화, Corruption Patch\n• 신규: 매일 Wanted 보스 - 그날 첫 승리 시 전리품 x3; Manual Fight 승리 시 모든 보스 전리품 x2\n• 새 Harbor Crate 아이템: 시금치 통조림(다음 보스 전투에서 프리깃 피해 +100%)과 축복받은 선수상(침몰한 프리깃의 선체를 완전히 복구할 확률)\n• 신규: Momentum Exchange에 Tier 2 및 Tier 3 지도 조각, City Focus, Unique Focus\n• 신규: 업적 66개와 일일 및 주간 퀘스트 16개\n• 신규: Stats에서 보스별 승리와 도전 횟수, 더 많은 시간당 예상치 표시\n• 신규: 보상 팝업의 Multipliers 버튼으로 모든 보너스 확인\n• 수정(iOS): 짧은 휴식 후 방치 수입이 없던 문제와 광고 후 효과음이 나지 않던 문제","nl":"• Nieuw: Cthulhu Corruption - Ancient Tablets van de Spawn of Cthulhu, de Tempel in de Ancient City, visioenen, Corruption Spread, verdorven vangsten, verdorven Legendaries en Mythics, Corruption Patches\n• Nieuw: elke dag een Wanted-boss - x3 buit bij de eerste overwinning van de dag; overwinningen met Manual Fight geven x2 op alle bossbuit\n• Nieuwe Harbor Crate-items: Blik spinazie (+100% Fregatschade in het volgende bossgevecht) en Gezegend boegbeeld (kans om een gezonken Fregat met volle romp te herstellen)\n• Nieuw: Momentum Exchange met Tier 2- en Tier 3-kaartfragmenten, City Focus en Unique Focus\n• Nieuw: 66 prestaties en 16 dagelijkse en wekelijkse opdrachten\n• Nieuw: Stats tonen overwinningen en pogingen per boss en meer schattingen per uur\n• Nieuw: de knop Multipliers in beloningsvensters toont elke bonus\n• Opgelost (iOS): ontbrekend idle-inkomen na korte pauzes en ontbrekende geluidseffecten na advertenties","pl":"• Nowość: Cthulhu Corruption - Ancient Tablets ze Spawn of Cthulhu, Świątynia w Ancient City, wizje, Corruption Spread, skażone połowy, skażone Legendarne i Mityczne, Corruption Patches\n• Nowość: codziennie boss Wanted - łup x3 za pierwsze zwycięstwo dnia; zwycięstwa w Manual Fight dają x2 do całego łupu z bossa\n• Nowe przedmioty Harbor Crate: Puszka szpinaku (+100% obrażeń Fregaty w następnej walce z bossem) i Błogosławiony galion (szansa na przywrócenie zatopionej Fregaty z pełnym kadłubem)\n• Nowość: Momentum Exchange z fragmentami map Tier 2 i Tier 3, City Focus i Unique Focus\n• Nowość: 66 osiągnięć i 16 zadań dziennych i tygodniowych\n• Nowość: Stats pokazują zwycięstwa i próby dla każdego bossa oraz więcej szacunków na godzinę\n• Nowość: przycisk Multipliers w oknach nagród pokazuje każdy bonus\n• Naprawiono (iOS): brak dochodu idle po krótkich przerwach i brak efektów dźwiękowych po reklamach","pt-BR":"• Novo: Cthulhu Corruption - Ancient Tablets do Spawn of Cthulhu, o Templo na Ancient City, visões, Corruption Spread, capturas corrompidas, Lendários e Míticos corrompidos, Corruption Patches\n• Novo: um chefe Wanted todo dia - saque x3 na primeira vitória do dia; vitórias com Manual Fight dão x2 em todo o saque do chefe\n• Novos itens do Harbor Crate: Lata de espinafre (+100% de dano da Fragata na próxima batalha contra chefe) e Figura de proa abençoada (chance de restaurar uma Fragata afundada com o casco cheio)\n• Novo: Momentum Exchange com fragmentos de mapa Tier 2 e Tier 3, City Focus e Unique Focus\n• Novo: 66 conquistas e 16 missões diárias e semanais\n• Novo: Stats mostram vitórias e tentativas de cada chefe e mais estimativas por hora\n• Novo: o botão Multipliers nas janelas de recompensa mostra cada bônus\n• Corrigido (iOS): renda idle ausente após pausas curtas e efeitos sonoros ausentes após anúncios","th":"• ใหม่: Cthulhu Corruption - Ancient Tablets จาก Spawn of Cthulhu, วิหารใน Ancient City, นิมิต, Corruption Spread, ปลาที่ถูกกัดกร่อน, Legendary และ Mythic ที่ถูกกัดกร่อน, Corruption Patches\n• ใหม่: บอส Wanted ทุกวัน - ชนะครั้งแรกของวันได้ของรางวัล x3; ชนะด้วย Manual Fight ได้ของรางวัลบอสทั้งหมด x2\n• ไอเทม Harbor Crate ใหม่: ผักโขมกระป๋อง (ความเสียหายของเรือฟริเกต +100% ในการต่อสู้บอสครั้งถัดไป) และรูปสลักหัวเรือศักดิ์สิทธิ์ (โอกาสฟื้นฟูเรือฟริเกตที่จมให้ตัวเรือเต็ม)\n• ใหม่: Momentum Exchange มี Map Fragment Tier 2 และ Tier 3, City Focus และ Unique Focus\n• ใหม่: 66 ความสำเร็จ และเควสรายวันและรายสัปดาห์ 16 รายการ\n• ใหม่: Stats แสดงจำนวนชนะและจำนวนครั้งที่สู้ของบอสแต่ละตัว และค่าประมาณต่อชั่วโมงเพิ่มเติม\n• ใหม่: ปุ่ม Multipliers ในหน้าต่างรางวัลแสดงโบนัสทั้งหมด\n• แก้ไข (iOS): รายได้ idle หายไปหลังพักสั้นๆ และเสียงเอฟเฟกต์หายไปหลังโฆษณา","tr":"• Yeni: Cthulhu Corruption - Spawn of Cthulhu'dan Ancient Tablets, Ancient City'deki Tapınak, vizyonlar, Corruption Spread, bozulmuş avlar, bozulmuş Efsanevi ve Mitik eşyalar, Corruption Patches\n• Yeni: her gün bir Wanted boss - günün ilk zaferinde x3 ganimet; Manual Fight zaferleri tüm boss ganimetini x2 yapar\n• Yeni Harbor Crate eşyaları: Konserve Ispanak (sonraki boss savaşında Fırkateyn hasarı +%100) ve Kutsanmış Pruva Heykeli (batan bir Fırkateyni tam gövdeyle geri getirme şansı)\n• Yeni: Momentum Exchange'de Tier 2 ve Tier 3 Harita Parçaları, City Focus ve Unique Focus\n• Yeni: 66 başarım ve 16 günlük ve haftalık görev\n• Yeni: Stats her boss için zaferleri ve denemeleri ve daha fazla saatlik tahmini gösterir\n• Yeni: ödül pencerelerindeki Multipliers düğmesi tüm bonusları gösterir\n• Düzeltildi (iOS): kısa aralardan sonra eksik idle gelir ve reklamlardan sonra eksik ses efektleri","vi":"• Mới: Cthulhu Corruption - Ancient Tablets từ Spawn of Cthulhu, Đền thờ ở Ancient City, ảo ảnh, Corruption Spread, cá bị tha hóa, Huyền thoại và Thần thoại bị tha hóa, Corruption Patches\n• Mới: boss Wanted mỗi ngày - chiến lợi phẩm x3 ở lần thắng đầu tiên trong ngày; thắng bằng Manual Fight được x2 toàn bộ chiến lợi phẩm boss\n• Vật phẩm Harbor Crate mới: Hộp rau bina (+100% sát thương Tàu Frigate trong trận boss tiếp theo) và Tượng mũi tàu ban phước (cơ hội khôi phục Tàu Frigate bị chìm về đầy thân tàu)\n• Mới: Momentum Exchange có Mảnh Bản Đồ Tier 2 và Tier 3, City Focus và Unique Focus\n• Mới: 66 thành tựu và 16 nhiệm vụ hằng ngày và hằng tuần\n• Mới: Stats hiển thị số trận thắng và số lần thử của từng boss cùng nhiều ước tính mỗi giờ hơn\n• Mới: nút Multipliers trong cửa sổ phần thưởng hiển thị mọi phần thưởng thêm\n• Đã sửa (iOS): thiếu thu nhập idle sau khi nghỉ ngắn và thiếu hiệu ứng âm thanh sau quảng cáo","zh-CN":"• 新增：Cthulhu Corruption - 来自 Spawn of Cthulhu 的 Ancient Tablets、Ancient City 中的神殿、幻象、Corruption Spread、腐化渔获、腐化传说与神话、Corruption Patches\n• 新增：每日 Wanted 首领 - 当天首次胜利获得 x3 战利品；使用 Manual Fight 获胜可获得所有首领战利品 x2\n• 新 Harbor Crate 物品：菠菜罐头（下一场首领战中护卫舰伤害 +100%）和受祝福的船首像（有几率将沉没的护卫舰船体完全恢复）\n• 新增：Momentum Exchange 中的 Tier 2 和 Tier 3 地图碎片、City Focus 和 Unique Focus\n• 新增：66 个成就和 16 个每日及每周任务\n• 新增：Stats 显示每个首领的胜利和挑战次数，以及更多每小时估算\n• 新增：奖励弹窗中的 Multipliers 按钮显示所有加成\n• 修复（iOS）：短暂离开后缺少放置收入，以及广告后缺少音效","zh-TW":"• 新增：Cthulhu Corruption - 來自 Spawn of Cthulhu 的 Ancient Tablets、Ancient City 中的神殿、幻象、Corruption Spread、腐化漁獲、腐化傳說與神話、Corruption Patches\n• 新增：每日 Wanted 首領 - 當天首次勝利獲得 x3 戰利品；使用 Manual Fight 獲勝可獲得所有首領戰利品 x2\n• 新 Harbor Crate 物品：菠菜罐頭（下一場首領戰中護衛艦傷害 +100%）和受祝福的船首像（有機率將沉沒的護衛艦船體完全恢復）\n• 新增：Momentum Exchange 中的 Tier 2 和 Tier 3 地圖碎片、City Focus 和 Unique Focus\n• 新增：66 個成就和 16 個每日及每週任務\n• 新增：Stats 顯示每個首領的勝利和挑戰次數，以及更多每小時估算\n• 新增：獎勵彈窗中的 Multipliers 按鈕顯示所有加成\n• 修復（iOS）：短暫離開後缺少放置收入，以及廣告後缺少音效"} },
  { build: 737, date: "2026-12-11", texts: {"en":"• New: Dream Tutorial chapters - pick and replay any part of the dream; the Dreamcatcher Bobber needs every chapter once\n• New: Menu Icon Size setting (Settings > Display)\n• New: full-screen backgrounds for Galaxy Z Fold, Pixel Fold and iPhone Duo inner screens\n• Caught Fish Popup OFF now also hides Geode, Depthlight Core, bottle and map fragment popups\n• Crystal Throne Room: Diamond Income +10% per level (was +5%)\n• Ancient Civilization: path buildings cost Genesis Shards by path level\n• ACI Trophy Room scrolls when you have many trophies\n• Better performance and battery use","et":"• Uus: Dream Tutoriali peatükid – vali ja mängi uuesti mis tahes osa unenäost; Dreamcatcher Bobber tuleb, kui kõik peatükid on korra tehtud\n• Uus: menüüikoonide suuruse seade (Settings > Display)\n• Uus: täisekraani taustad Galaxy Z Foldi, Pixel Foldi ja iPhone Duo sisemisele ekraanile\n• Kui Caught Fish Popup on välja lülitatud, ei näidata ka Geode'i, Depthlight Core'i, pudeli ja kaardifragmendi aknaid\n• Crystal Throne Room: Diamond Income +10% taseme kohta (oli +5%)\n• Ancient Civilization: radade hoonete Genesis Shardide hind sõltub raja tasemest\n• ACI Trophy Room kerib, kui trofeesid on palju\n• Parem jõudlus ja väiksem akukulu","de":"• Neu: Kapitel im Dream Tutorial – wähle jeden Teil des Traums und spiele ihn erneut; für den Dreamcatcher Bobber muss jedes Kapitel einmal abgeschlossen sein\n• Neu: Einstellung Menu Icon Size (Settings > Display)\n• Neu: Vollbild-Hintergründe für die Innenbildschirme von Galaxy Z Fold, Pixel Fold und iPhone Duo\n• Caught Fish Popup AUS blendet jetzt auch die Popups für Geode, Depthlight Core, Flasche und Kartenfragmente aus\n• Crystal Throne Room: Diamond Income +10 % pro Stufe (vorher +5 %)\n• Ancient Civilization: Pfad-Gebäude kosten Genesis Shards je nach Pfadstufe\n• Der ACI Trophy Room scrollt, wenn du viele Trophäen hast\n• Bessere Leistung und geringerer Akkuverbrauch","el":"• Νέο: Κεφάλαια στο Dream Tutorial – διάλεξε και ξαναπαίξε οποιοδήποτε μέρος του ονείρου· για το Dreamcatcher Bobber πρέπει να ολοκληρώσεις κάθε κεφάλαιο μία φορά\n• Νέο: Ρύθμιση Menu Icon Size (Settings > Display)\n• Νέο: Φόντα πλήρους οθόνης για τις εσωτερικές οθόνες των Galaxy Z Fold, Pixel Fold και iPhone Duo\n• Με το Caught Fish Popup απενεργοποιημένο κρύβονται πλέον και τα παράθυρα για Geode, Depthlight Core, μπουκάλι και κομμάτια χάρτη\n• Crystal Throne Room: Diamond Income +10% ανά επίπεδο (ήταν +5%)\n• Ancient Civilization: τα κτίρια διαδρομών κοστίζουν Genesis Shards ανάλογα με το επίπεδο της διαδρομής\n• Το ACI Trophy Room κάνει κύλιση όταν έχεις πολλά τρόπαια\n• Καλύτερη απόδοση και μικρότερη κατανάλωση μπαταρίας","es":"• Nuevo: capítulos en el Dream Tutorial: elige y vuelve a jugar cualquier parte del sueño; el Dreamcatcher Bobber requiere completar cada capítulo una vez\n• Nuevo: ajuste Menu Icon Size (Settings > Display)\n• Nuevo: fondos a pantalla completa para las pantallas interiores de Galaxy Z Fold, Pixel Fold e iPhone Duo\n• Con Caught Fish Popup desactivado ahora también se ocultan las ventanas de Geode, Depthlight Core, botella y fragmentos de mapa\n• Crystal Throne Room: Diamond Income +10 % por nivel (antes +5 %)\n• Ancient Civilization: los edificios de ruta cuestan Genesis Shards según el nivel de la ruta\n• El ACI Trophy Room se desplaza cuando tienes muchos trofeos\n• Mejor rendimiento y menor consumo de batería","fr":"• Nouveau : chapitres dans le Dream Tutorial – choisissez et rejouez n'importe quelle partie du rêve ; le Dreamcatcher Bobber demande de terminer chaque chapitre une fois\n• Nouveau : réglage Menu Icon Size (Settings > Display)\n• Nouveau : fonds plein écran pour les écrans intérieurs des Galaxy Z Fold, Pixel Fold et iPhone Duo\n• Avec Caught Fish Popup désactivé, les fenêtres Geode, Depthlight Core, bouteille et fragments de carte sont aussi masquées\n• Crystal Throne Room : Diamond Income +10 % par niveau (avant +5 %)\n• Ancient Civilization : les bâtiments de voie coûtent des Genesis Shards selon le niveau de la voie\n• L'ACI Trophy Room défile quand vous avez beaucoup de trophées\n• Meilleures performances et consommation de batterie réduite","id":"• Baru: Bab di Dream Tutorial – pilih dan mainkan ulang bagian mana pun dari mimpi; Dreamcatcher Bobber membutuhkan setiap bab selesai sekali\n• Baru: pengaturan Menu Icon Size (Settings > Display)\n• Baru: latar layar penuh untuk layar dalam Galaxy Z Fold, Pixel Fold, dan iPhone Duo\n• Saat Caught Fish Popup OFF, popup Geode, Depthlight Core, botol, dan fragmen peta kini juga disembunyikan\n• Crystal Throne Room: Diamond Income +10% per level (sebelumnya +5%)\n• Ancient Civilization: bangunan jalur memakan Genesis Shards sesuai level jalur\n• ACI Trophy Room bisa digulir saat trofimu banyak\n• Performa lebih baik dan pemakaian baterai lebih hemat","it":"• Novità: capitoli nel Dream Tutorial – scegli e rigioca qualsiasi parte del sogno; per il Dreamcatcher Bobber serve completare ogni capitolo una volta\n• Novità: impostazione Menu Icon Size (Settings > Display)\n• Novità: sfondi a schermo intero per gli schermi interni di Galaxy Z Fold, Pixel Fold e iPhone Duo\n• Con Caught Fish Popup disattivato vengono nascosti anche i popup di Geode, Depthlight Core, bottiglia e frammenti di mappa\n• Crystal Throne Room: Diamond Income +10% per livello (prima +5%)\n• Ancient Civilization: gli edifici dei percorsi costano Genesis Shards in base al livello del percorso\n• L'ACI Trophy Room scorre quando hai molti trofei\n• Prestazioni migliori e minor consumo di batteria","ja":"• 新機能：Dream Tutorialにチャプターを追加。夢のどの部分でも選んで再プレイできます。Dreamcatcher Bobberには全チャプターを1回ずつクリアする必要があります\n• 新機能：Menu Icon Size設定（Settings > Display）\n• 新機能：Galaxy Z Fold、Pixel Fold、iPhone Duoの内側画面用のフルスクリーン背景\n• Caught Fish PopupがOFFのとき、Geode、Depthlight Core、ボトル、地図の欠片のポップアップも表示されなくなりました\n• Crystal Throne Room：Diamond Incomeがレベルごとに+10%（以前は+5%）\n• Ancient Civilization：ルート建物のGenesis Shardsコストがルートのレベルで決まるようになりました\n• トロフィーが多いときACI Trophy Roomをスクロールできます\n• パフォーマンス向上とバッテリー消費の削減","ko":"• 신규: Dream Tutorial 챕터 – 꿈의 어느 부분이든 골라 다시 플레이할 수 있습니다. Dreamcatcher Bobber는 모든 챕터를 한 번씩 완료해야 받습니다\n• 신규: Menu Icon Size 설정 (Settings > Display)\n• 신규: Galaxy Z Fold, Pixel Fold, iPhone Duo 내부 화면용 전체 화면 배경\n• Caught Fish Popup이 꺼져 있으면 Geode, Depthlight Core, 병, 지도 조각 팝업도 표시되지 않습니다\n• Crystal Throne Room: Diamond Income 레벨당 +10% (기존 +5%)\n• Ancient Civilization: 경로 건물의 Genesis Shards 비용이 경로 레벨에 따라 정해집니다\n• 트로피가 많으면 ACI Trophy Room을 스크롤할 수 있습니다\n• 성능 향상 및 배터리 사용량 감소","nl":"• Nieuw: hoofdstukken in de Dream Tutorial – kies en speel elk deel van de droom opnieuw; voor de Dreamcatcher Bobber moet je elk hoofdstuk één keer voltooien\n• Nieuw: instelling Menu Icon Size (Settings > Display)\n• Nieuw: schermvullende achtergronden voor de binnenschermen van Galaxy Z Fold, Pixel Fold en iPhone Duo\n• Met Caught Fish Popup UIT worden nu ook de pop-ups van Geode, Depthlight Core, fles en kaartfragmenten verborgen\n• Crystal Throne Room: Diamond Income +10% per niveau (was +5%)\n• Ancient Civilization: padgebouwen kosten Genesis Shards op basis van het padniveau\n• De ACI Trophy Room scrolt als je veel trofeeën hebt\n• Betere prestaties en minder batterijverbruik","pl":"• Nowość: rozdziały w Dream Tutorial – wybierz i zagraj ponownie dowolną część snu; Dreamcatcher Bobber wymaga ukończenia każdego rozdziału raz\n• Nowość: ustawienie Menu Icon Size (Settings > Display)\n• Nowość: pełnoekranowe tła dla wewnętrznych ekranów Galaxy Z Fold, Pixel Fold i iPhone Duo\n• Gdy Caught Fish Popup jest wyłączony, ukrywane są też okna Geode, Depthlight Core, butelki i fragmentów mapy\n• Crystal Throne Room: Diamond Income +10% na poziom (wcześniej +5%)\n• Ancient Civilization: budynki ścieżek kosztują Genesis Shards zależnie od poziomu ścieżki\n• ACI Trophy Room przewija się, gdy masz dużo trofeów\n• Lepsza wydajność i mniejsze zużycie baterii","pt-BR":"• Novo: capítulos no Dream Tutorial – escolha e jogue de novo qualquer parte do sonho; o Dreamcatcher Bobber exige concluir cada capítulo uma vez\n• Novo: ajuste Menu Icon Size (Settings > Display)\n• Novo: fundos em tela cheia para as telas internas do Galaxy Z Fold, Pixel Fold e iPhone Duo\n• Com o Caught Fish Popup desligado, as janelas de Geode, Depthlight Core, garrafa e fragmentos de mapa também ficam ocultas\n• Crystal Throne Room: Diamond Income +10% por nível (antes +5%)\n• Ancient Civilization: prédios de rota custam Genesis Shards conforme o nível da rota\n• O ACI Trophy Room rola quando você tem muitos troféus\n• Melhor desempenho e menor consumo de bateria","th":"• ใหม่: บทใน Dream Tutorial – เลือกและเล่นส่วนใดของความฝันซ้ำได้ Dreamcatcher Bobber ต้องผ่านทุกบทอย่างน้อยหนึ่งครั้ง\n• ใหม่: การตั้งค่า Menu Icon Size (Settings > Display)\n• ใหม่: พื้นหลังเต็มจอสำหรับหน้าจอด้านในของ Galaxy Z Fold, Pixel Fold และ iPhone Duo\n• เมื่อปิด Caught Fish Popup จะไม่แสดงป๊อปอัป Geode, Depthlight Core, ขวด และชิ้นส่วนแผนที่ด้วย\n• Crystal Throne Room: Diamond Income +10% ต่อเลเวล (เดิม +5%)\n• Ancient Civilization: อาคารสายเส้นทางใช้ Genesis Shards ตามเลเวลของเส้นทาง\n• ACI Trophy Room เลื่อนได้เมื่อมีถ้วยรางวัลจำนวนมาก\n• ประสิทธิภาพดีขึ้นและใช้แบตเตอรี่น้อยลง","tr":"• Yeni: Dream Tutorial bölümleri – rüyanın istediğin kısmını seç ve yeniden oyna; Dreamcatcher Bobber için her bölümü bir kez tamamlaman gerekir\n• Yeni: Menu Icon Size ayarı (Settings > Display)\n• Yeni: Galaxy Z Fold, Pixel Fold ve iPhone Duo iç ekranları için tam ekran arka planlar\n• Caught Fish Popup kapalıyken artık Geode, Depthlight Core, şişe ve harita parçası pencereleri de gösterilmiyor\n• Crystal Throne Room: Diamond Income seviye başına +%10 (önceden +%5)\n• Ancient Civilization: yol binalarının Genesis Shards maliyeti yol seviyesine göre belirlenir\n• Çok kupan olduğunda ACI Trophy Room kaydırılabilir\n• Daha iyi performans ve daha az pil kullanımı","vi":"• Mới: Các chương trong Dream Tutorial – chọn và chơi lại bất kỳ phần nào của giấc mơ; Dreamcatcher Bobber yêu cầu hoàn thành mỗi chương một lần\n• Mới: cài đặt Menu Icon Size (Settings > Display)\n• Mới: hình nền toàn màn hình cho màn hình trong của Galaxy Z Fold, Pixel Fold và iPhone Duo\n• Khi tắt Caught Fish Popup, các cửa sổ Geode, Depthlight Core, chai và mảnh bản đồ cũng được ẩn\n• Crystal Throne Room: Diamond Income +10% mỗi cấp (trước đây +5%)\n• Ancient Civilization: công trình theo nhánh tốn Genesis Shards theo cấp của nhánh\n• ACI Trophy Room có thể cuộn khi bạn có nhiều cúp\n• Hiệu năng tốt hơn và tiết kiệm pin hơn","zh-CN":"• 新增：Dream Tutorial章节——可选择并重玩梦境中的任意部分；需完成每个章节一次才能获得Dreamcatcher Bobber\n• 新增：Menu Icon Size设置（Settings > Display）\n• 新增：Galaxy Z Fold、Pixel Fold和iPhone Duo内屏的全屏背景\n• 关闭Caught Fish Popup后，Geode、Depthlight Core、漂流瓶和地图碎片的弹窗也不再显示\n• Crystal Throne Room：Diamond Income每级+10%（原为+5%）\n• Ancient Civilization：路线建筑的Genesis Shards费用按路线等级计算\n• 奖杯较多时ACI Trophy Room可以滚动\n• 性能提升，耗电更少","zh-TW":"• 新增：Dream Tutorial章節——可選擇並重玩夢境中的任意部分；需完成每個章節一次才能獲得Dreamcatcher Bobber\n• 新增：Menu Icon Size設定（Settings > Display）\n• 新增：Galaxy Z Fold、Pixel Fold和iPhone Duo內螢幕的全螢幕背景\n• 關閉Caught Fish Popup後，Geode、Depthlight Core、漂流瓶和地圖碎片的彈出視窗也不再顯示\n• Crystal Throne Room：Diamond Income每級+10%（原為+5%）\n• Ancient Civilization：路線建築的Genesis Shards費用依路線等級計算\n• 獎盃較多時ACI Trophy Room可以捲動\n• 效能提升，耗電更少"} },
  { build: 730, date: "2026-12-09", texts: {"en": "• Lower battery use and less heat: background animations no longer redraw all the time, and the Market, Harbor Crate menu and catch/s window update faster\n• Crystal Throne Room now shows its Ancient Civilization Energy bonus\n• Ancient Civilization: +20% Energy production\n• Ancient Civilization: building levels 41-60 need 20% fewer Genesis Shards\n• Fixed: Genesis Shards from the Throne Room and Harbor Crates now count for the Genesis Research mission\n• Boss fights started from the Ancient Civilization Harbor return there after Claim Reward\n• Fixed: a Market Order that ran out on Event Island no longer stays stuck at 0s\n• Deep Tech Relic chance keeps growing past the Fortune cap", "et": "• Väiksem akukulu ja vähem kuumenemist: taustaanimatsioonid ei joonistu enam pidevalt uuesti ning Market, Harbor Crate'i menüü ja catch/s aken uuenevad kiiremini\n• Crystal Throne Room näitab nüüd ka oma Ancient Civilization Energy boonust\n• Ancient Civilization: Energy tootmine +20%\n• Ancient Civilization: hoonetasemed 41-60 vajavad 20% vähem Genesis Shard'e\n• Parandatud: Throne Roomi ja Harbor Crate'ide Genesis Shard'id lähevad nüüd Genesis Research missioonile arvesse\n• Ancient Civilization Harbor'ist alustatud bossivõitlus naaseb pärast Claim Rewardi sinna tagasi\n• Parandatud: Event Islandil lõppenud Market Order ei jää enam 0s peale kinni\n• Deep Tech Relic'i tõenäosus kasvab edasi ka üle Fortune'i piiri", "de": "• Weniger Akkuverbrauch und weniger Wärme: Hintergrundanimationen werden nicht mehr ständig neu gezeichnet, und Market, Harbor-Crate-Menü und catch/s-Fenster aktualisieren sich schneller\n• Der Crystal Throne Room zeigt jetzt seinen Ancient-Civilization-Energy-Bonus\n• Ancient Civilization: +20 % Energy-Produktion\n• Ancient Civilization: Gebäudestufen 41-60 brauchen 20 % weniger Genesis Shards\n• Behoben: Genesis Shards aus dem Throne Room und aus Harbor Crates zählen jetzt für die Genesis-Research-Mission\n• Bosskämpfe, die im Ancient-Civilization-Harbor gestartet wurden, kehren nach Claim Reward dorthin zurück\n• Behoben: Eine Market Order, die auf der Event Island abgelaufen ist, bleibt nicht mehr bei 0s hängen\n• Die Deep-Tech-Relic-Chance steigt jetzt auch über das Fortune-Limit hinaus", "el": "• Μικρότερη κατανάλωση μπαταρίας και λιγότερη θερμότητα: τα κινούμενα σχέδια στο παρασκήνιο δεν ξανασχεδιάζονται συνεχώς, και το Market, το μενού Harbor Crate και το παράθυρο catch/s ενημερώνονται πιο γρήγορα\n• Το Crystal Throne Room δείχνει πλέον το μπόνους Energy του Ancient Civilization\n• Ancient Civilization: +20% παραγωγή Energy\n• Ancient Civilization: τα επίπεδα κτιρίων 41-60 χρειάζονται 20% λιγότερα Genesis Shards\n• Διορθώθηκε: τα Genesis Shards από το Throne Room και τα Harbor Crates μετράνε πλέον για την αποστολή Genesis Research\n• Οι μάχες με αφεντικά που ξεκινούν από το Harbor του Ancient Civilization επιστρέφουν εκεί μετά το Claim Reward\n• Διορθώθηκε: ένα Market Order που έληξε στο Event Island δεν μένει πλέον κολλημένο στα 0s\n• Η πιθανότητα Deep Tech Relic συνεχίζει να αυξάνεται και πέρα από το όριο Fortune", "es": "• Menos consumo de batería y menos calor: las animaciones de fondo ya no se redibujan todo el tiempo, y el Market, el menú de Harbor Crate y la ventana de catch/s se actualizan más rápido\n• Crystal Throne Room ahora muestra su bonificación de Energy de Ancient Civilization\n• Ancient Civilization: +20% de producción de Energy\n• Ancient Civilization: los niveles de edificio 41-60 necesitan un 20% menos de Genesis Shards\n• Corregido: los Genesis Shards del Throne Room y de los Harbor Crates ahora cuentan para la misión Genesis Research\n• Los combates contra jefes iniciados desde el Harbor de Ancient Civilization vuelven allí tras Claim Reward\n• Corregido: una Market Order que se agotó en Event Island ya no se queda atascada en 0s\n• La probabilidad de Deep Tech Relic sigue aumentando más allá del límite de Fortune", "fr": "• Moins de batterie consommée et moins de chauffe : les animations d'arrière-plan ne sont plus redessinées en permanence, et le Market, le menu Harbor Crate et la fenêtre catch/s se mettent à jour plus vite\n• Le Crystal Throne Room affiche maintenant son bonus d'Energy d'Ancient Civilization\n• Ancient Civilization : +20 % de production d'Energy\n• Ancient Civilization : les niveaux de bâtiment 41-60 demandent 20 % de Genesis Shards en moins\n• Corrigé : les Genesis Shards du Throne Room et des Harbor Crates comptent désormais pour la mission Genesis Research\n• Les combats de boss lancés depuis le Harbor d'Ancient Civilization y reviennent après Claim Reward\n• Corrigé : une Market Order expirée sur l'Event Island ne reste plus bloquée à 0s\n• La chance de Deep Tech Relic continue d'augmenter au-delà de la limite de Fortune", "id": "• Pemakaian baterai lebih hemat dan perangkat tidak cepat panas: animasi latar tidak lagi digambar ulang terus-menerus, dan Market, menu Harbor Crate, serta jendela catch/s diperbarui lebih cepat\n• Crystal Throne Room kini menampilkan bonus Energy Ancient Civilization-nya\n• Ancient Civilization: produksi Energy +20%\n• Ancient Civilization: level bangunan 41-60 membutuhkan Genesis Shards 20% lebih sedikit\n• Diperbaiki: Genesis Shards dari Throne Room dan Harbor Crate kini dihitung untuk misi Genesis Research\n• Pertarungan bos yang dimulai dari Harbor Ancient Civilization kembali ke sana setelah Claim Reward\n• Diperbaiki: Market Order yang habis di Event Island tidak lagi macet di 0s\n• Peluang Deep Tech Relic terus naik melewati batas Fortune", "it": "• Meno consumo di batteria e meno calore: le animazioni di sfondo non vengono più ridisegnate di continuo, e il Market, il menu Harbor Crate e la finestra catch/s si aggiornano più velocemente\n• Il Crystal Throne Room ora mostra il suo bonus di Energy dell'Ancient Civilization\n• Ancient Civilization: +20% di produzione di Energy\n• Ancient Civilization: i livelli degli edifici 41-60 richiedono il 20% di Genesis Shards in meno\n• Corretto: i Genesis Shards del Throne Room e degli Harbor Crate ora contano per la missione Genesis Research\n• I combattimenti contro i boss avviati dall'Harbor dell'Ancient Civilization tornano lì dopo Claim Reward\n• Corretto: un Market Order scaduto sull'Event Island non resta più bloccato a 0s\n• La probabilità di Deep Tech Relic continua a crescere oltre il limite di Fortune", "ja": "• バッテリー消費と発熱を軽減：背景アニメーションが常に再描画されなくなり、Market、Harbor Crateメニュー、catch/sウィンドウの更新が速くなりました\n• Crystal Throne RoomにAncient CivilizationのEnergyボーナスが表示されるように\n• Ancient Civilization：Energy生産量+20%\n• Ancient Civilization：建物レベル41〜60に必要なGenesis Shardsが20%減少\n• 修正：Throne RoomとHarbor CrateのGenesis ShardsがGenesis Researchミッションにカウントされるように\n• Ancient CivilizationのHarborから始めたボス戦は、Claim Reward後にHarborへ戻るように\n• 修正：Event Islandで時間切れになったMarket Orderが0sのまま止まる問題\n• Deep Tech Relicの確率がFortuneの上限を超えても上がり続けるように", "ko": "• 배터리 사용량과 발열 감소: 배경 애니메이션이 더 이상 계속 다시 그려지지 않으며, Market, Harbor Crate 메뉴, catch/s 창이 더 빠르게 갱신됩니다\n• 이제 Crystal Throne Room에 Ancient Civilization Energy 보너스가 표시됩니다\n• Ancient Civilization: Energy 생산량 +20%\n• Ancient Civilization: 건물 레벨 41-60에 필요한 Genesis Shards 20% 감소\n• 수정: Throne Room과 Harbor Crate에서 얻은 Genesis Shards가 이제 Genesis Research 미션에 집계됩니다\n• Ancient Civilization의 Harbor에서 시작한 보스전은 Claim Reward 후 Harbor로 돌아갑니다\n• 수정: Event Island에서 시간이 다 된 Market Order가 더 이상 0s에 멈춰 있지 않습니다\n• Deep Tech Relic 확률이 Fortune 상한을 넘어서도 계속 오릅니다", "nl": "• Minder batterijverbruik en minder warmte: achtergrondanimaties worden niet meer steeds opnieuw getekend, en de Market, het Harbor Crate-menu en het catch/s-venster werken sneller bij\n• De Crystal Throne Room toont nu zijn Ancient Civilization Energy-bonus\n• Ancient Civilization: +20% Energy-productie\n• Ancient Civilization: gebouwniveaus 41-60 kosten 20% minder Genesis Shards\n• Opgelost: Genesis Shards uit de Throne Room en Harbor Crates tellen nu mee voor de Genesis Research-missie\n• Baasgevechten gestart vanuit de Ancient Civilization Harbor keren daar terug na Claim Reward\n• Opgelost: een Market Order die op Event Island afliep, blijft niet meer op 0s hangen\n• De kans op een Deep Tech Relic blijft ook boven de Fortune-grens stijgen", "pl": "• Mniejsze zużycie baterii i mniej nagrzewania: animacje w tle nie są już ciągle przerysowywane, a Market, menu Harbor Crate i okno catch/s odświeżają się szybciej\n• Crystal Throne Room pokazuje teraz swój bonus do Energy w Ancient Civilization\n• Ancient Civilization: +20% produkcji Energy\n• Ancient Civilization: poziomy budynków 41-60 wymagają o 20% mniej Genesis Shards\n• Naprawiono: Genesis Shards z Throne Room i Harbor Crate liczą się teraz do misji Genesis Research\n• Walki z bossami rozpoczęte z Harbor w Ancient Civilization wracają tam po Claim Reward\n• Naprawiono: Market Order, który skończył się na Event Island, nie zatrzymuje się już na 0s\n• Szansa na Deep Tech Relic rośnie dalej także powyżej limitu Fortune", "pt-BR": "• Menos consumo de bateria e menos aquecimento: as animações de fundo não são mais redesenhadas o tempo todo, e o Market, o menu do Harbor Crate e a janela de catch/s atualizam mais rápido\n• O Crystal Throne Room agora mostra seu bônus de Energy da Ancient Civilization\n• Ancient Civilization: +20% de produção de Energy\n• Ancient Civilization: os níveis de construção 41-60 precisam de 20% menos Genesis Shards\n• Corrigido: os Genesis Shards do Throne Room e dos Harbor Crates agora contam para a missão Genesis Research\n• Lutas contra chefes iniciadas no Harbor da Ancient Civilization voltam para lá após o Claim Reward\n• Corrigido: uma Market Order que acabou na Event Island não fica mais travada em 0s\n• A chance de Deep Tech Relic continua aumentando além do limite de Fortune", "th": "• ใช้แบตเตอรี่น้อยลงและเครื่องร้อนน้อยลง: แอนิเมชันพื้นหลังไม่ถูกวาดใหม่ตลอดเวลาอีกต่อไป และ Market, เมนู Harbor Crate และหน้าต่าง catch/s อัปเดตเร็วขึ้น\n• Crystal Throne Room แสดงโบนัส Energy ของ Ancient Civilization แล้ว\n• Ancient Civilization: การผลิต Energy +20%\n• Ancient Civilization: อาคารเลเวล 41-60 ใช้ Genesis Shards น้อยลง 20%\n• แก้ไขแล้ว: Genesis Shards จาก Throne Room และ Harbor Crate นับรวมในภารกิจ Genesis Research แล้ว\n• การต่อสู้กับบอสที่เริ่มจาก Harbor ของ Ancient Civilization จะกลับไปที่นั่นหลัง Claim Reward\n• แก้ไขแล้ว: Market Order ที่หมดเวลาบน Event Island ไม่ค้างอยู่ที่ 0s อีกต่อไป\n• โอกาสได้ Deep Tech Relic เพิ่มขึ้นต่อไปแม้เกินขีดจำกัด Fortune", "tr": "• Daha az pil kullanımı ve daha az ısınma: arka plan animasyonları artık sürekli yeniden çizilmiyor; Market, Harbor Crate menüsü ve catch/s penceresi daha hızlı güncelleniyor\n• Crystal Throne Room artık Ancient Civilization Energy bonusunu gösteriyor\n• Ancient Civilization: +%20 Energy üretimi\n• Ancient Civilization: 41-60. bina seviyeleri %20 daha az Genesis Shards gerektiriyor\n• Düzeltildi: Throne Room ve Harbor Crate'lerden gelen Genesis Shards artık Genesis Research görevine sayılıyor\n• Ancient Civilization Harbor'dan başlatılan boss savaşları Claim Reward sonrası oraya geri dönüyor\n• Düzeltildi: Event Island'da süresi biten bir Market Order artık 0s'de takılı kalmıyor\n• Deep Tech Relic şansı Fortune sınırının ötesinde de artmaya devam ediyor", "vi": "• Tốn ít pin hơn và máy ít nóng hơn: hoạt ảnh nền không còn bị vẽ lại liên tục, và Market, menu Harbor Crate cùng cửa sổ catch/s cập nhật nhanh hơn\n• Crystal Throne Room giờ hiển thị phần thưởng Energy cho Ancient Civilization\n• Ancient Civilization: +20% sản lượng Energy\n• Ancient Civilization: cấp công trình 41-60 cần ít hơn 20% Genesis Shards\n• Đã sửa: Genesis Shards từ Throne Room và Harbor Crate giờ được tính cho nhiệm vụ Genesis Research\n• Trận đấu boss bắt đầu từ Harbor của Ancient Civilization sẽ quay lại đó sau Claim Reward\n• Đã sửa: Market Order hết giờ trên Event Island không còn bị kẹt ở 0s\n• Tỉ lệ Deep Tech Relic tiếp tục tăng vượt quá giới hạn Fortune", "zh-CN": "• 更省电、发热更少：背景动画不再持续重绘，Market、Harbor Crate菜单和catch/s窗口更新更快\n• Crystal Throne Room现在会显示其Ancient Civilization Energy加成\n• Ancient Civilization：Energy产量+20%\n• Ancient Civilization：建筑等级41-60所需Genesis Shards减少20%\n• 已修复：来自Throne Room和Harbor Crate的Genesis Shards现在计入Genesis Research任务\n• 从Ancient Civilization的Harbor开始的首领战在Claim Reward后会返回Harbor\n• 已修复：在Event Island上到期的Market Order不再卡在0s\n• Deep Tech Relic的几率在超过Fortune上限后仍会继续提升", "zh-TW": "• 更省電、發熱更少：背景動畫不再持續重繪，Market、Harbor Crate選單和catch/s視窗更新更快\n• Crystal Throne Room現在會顯示其Ancient Civilization Energy加成\n• Ancient Civilization：Energy產量+20%\n• Ancient Civilization：建築等級41-60所需Genesis Shards減少20%\n• 已修復：來自Throne Room和Harbor Crate的Genesis Shards現在計入Genesis Research任務\n• 從Ancient Civilization的Harbor開始的首領戰在Claim Reward後會返回Harbor\n• 已修復：在Event Island上到期的Market Order不再卡在0s\n• Deep Tech Relic的機率在超過Fortune上限後仍會繼續提升"} },
  { build: 727, date: "2026-12-07", texts: {"en": "• Event Island progress now follows you to your other devices. If you played on two devices, you choose which island save to keep\n• Fixed: X-mas Event Island sometimes gave no gifts for the time you were away", "et": "• Event Islandi progress liigub nüüd sinuga teistesse seadmetesse. Kui mängisid kahes seadmes, valid ise, kumma saare salvestuse alles jätad\n• Parandatud: X-mas Event Island ei andnud vahel äraoldud aja kingitusi", "de": "• Dein Event-Island-Fortschritt begleitet dich jetzt auf deine anderen Geräte. Hast du auf zwei Geräten gespielt, wählst du, welcher Insel-Spielstand bleibt\n• Behoben: Die X-mas Event Island gab manchmal keine Geschenke für die Zeit deiner Abwesenheit", "el": "• Η πρόοδος στο Event Island σε ακολουθεί πλέον και στις άλλες συσκευές σου. Αν έπαιξες σε δύο συσκευές, επιλέγεις ποια αποθήκευση νησιού θα κρατήσεις\n• Διορθώθηκε: το X-mas Event Island μερικές φορές δεν έδινε δώρα για τον χρόνο που έλειπες", "es": "• El progreso de Event Island ahora te acompaña a tus otros dispositivos. Si jugaste en dos dispositivos, eliges qué partida de la isla conservar\n• Corregido: X-mas Event Island a veces no daba regalos por el tiempo que estuviste fuera", "fr": "• Ta progression sur l'Event Island te suit désormais sur tes autres appareils. Si tu as joué sur deux appareils, tu choisis quelle sauvegarde de l'île garder\n• Corrigé : l'X-mas Event Island ne donnait parfois aucun cadeau pour le temps d'absence", "id": "• Progres Event Island kini ikut ke perangkat lainmu. Jika kamu bermain di dua perangkat, kamu memilih simpanan pulau mana yang dipertahankan\n• Diperbaiki: X-mas Event Island terkadang tidak memberi hadiah untuk waktu saat kamu pergi", "it": "• I progressi dell'Event Island ora ti seguono sugli altri dispositivi. Se hai giocato su due dispositivi, scegli quale salvataggio dell'isola tenere\n• Corretto: la X-mas Event Island a volte non dava regali per il tempo in cui eri via", "ja": "• Event Islandの進行状況がほかの端末にも引き継がれるように。2台でプレイした場合は、残す島のセーブを選べます\n• 修正：X-mas Event Islandで、不在中のプレゼントがもらえないことがある問題", "ko": "• 이제 Event Island 진행 상황이 다른 기기로도 이어집니다. 두 기기에서 플레이했다면 어떤 섬 저장을 유지할지 직접 선택합니다\n• 수정: X-mas Event Island에서 자리를 비운 시간의 선물을 가끔 받지 못하던 문제", "nl": "• Je Event Island-voortgang gaat nu mee naar je andere apparaten. Heb je op twee apparaten gespeeld, dan kies je welke eilandopslag je houdt\n• Opgelost: X-mas Event Island gaf soms geen cadeaus voor de tijd dat je weg was", "pl": "• Postęp na Event Island przenosi się teraz na Twoje inne urządzenia. Jeśli grałeś na dwóch urządzeniach, wybierasz, który zapis wyspy zachować\n• Naprawiono: X-mas Event Island czasem nie dawała prezentów za czas nieobecności", "pt-BR": "• O progresso da Event Island agora acompanha você nos seus outros aparelhos. Se jogou em dois aparelhos, você escolhe qual save da ilha manter\n• Corrigido: a X-mas Event Island às vezes não dava presentes pelo tempo em que você esteve fora", "th": "• ความคืบหน้าใน Event Island ตามคุณไปยังอุปกรณ์อื่นแล้ว หากเล่นบนสองอุปกรณ์ คุณเลือกได้ว่าจะเก็บเซฟเกาะอันไหน\n• แก้ไขแล้ว: X-mas Event Island บางครั้งไม่ให้ของขวัญสำหรับช่วงเวลาที่คุณไม่อยู่", "tr": "• Event Island ilerlemen artık diğer cihazlarına da taşınıyor. İki cihazda oynadıysan hangi ada kaydının kalacağını sen seçersin\n• Düzeltildi: X-mas Event Island bazen uzakta olduğun süre için hediye vermiyordu", "vi": "• Tiến trình Event Island giờ đi theo bạn sang các thiết bị khác. Nếu bạn chơi trên hai thiết bị, bạn chọn giữ bản lưu đảo nào\n• Đã sửa: X-mas Event Island đôi khi không tặng quà cho thời gian bạn vắng mặt", "zh-CN": "• Event Island进度现在会跟随你同步到其他设备。如果你在两台设备上玩过，可以选择保留哪个岛屿存档\n• 已修复：X-mas Event Island有时不发放离开期间的礼物", "zh-TW": "• Event Island進度現在會跟著你同步到其他裝置。如果你在兩台裝置上玩過，可以選擇保留哪個島嶼存檔\n• 已修復：X-mas Event Island有時不發放離開期間的禮物"} },
  { build: 725, date: "2026-12-06", texts: {"en":"• Deep Tech Relics drop twice as often in every Abyss Descent zone\n• Fixed (iPad): rewarded ads failed after turning the device, so no reward was given\n• Seagull pet can now catch the Spawn of Cthulhu\n• Missions, quests and achievements count every hovering event\n• Tap on Hold is faster on fish that need only a few taps","et":"• Deep Tech Relicud langevad igas Abyss Descent tsoonis kaks korda sagedamini\n• Parandatud (iPad): pärast seadme pööramist reklaam ebaõnnestus ja tasu ei antud\n• Seagull pet saab nüüd püüda Spawn of Cthulhut\n• Missionid, questid ja achievementid loevad iga hõljuvat sündmust\n• Tap on Hold on kiirem kaladel, mis vajavad vaid mõnda tapi","de":"• Deep Tech Relics droppen in jeder Abyss-Descent-Zone doppelt so oft\n• Behoben (iPad): Belohnungswerbung schlug nach dem Drehen des Geräts fehl, sodass keine Belohnung kam\n• Das Seagull-Haustier kann jetzt den Spawn of Cthulhu fangen\n• Missionen, Quests und Erfolge zählen jedes schwebende Ereignis\n• Tap on Hold ist schneller bei Fischen, die nur wenige Taps brauchen","el":"• Τα Deep Tech Relics πέφτουν δύο φορές πιο συχνά σε κάθε ζώνη Abyss Descent\n• Διορθώθηκε (iPad): οι διαφημίσεις με ανταμοιβή αποτύγχαναν μετά την περιστροφή της συσκευής και δεν δινόταν ανταμοιβή\n• Το κατοικίδιο Seagull μπορεί πλέον να πιάσει το Spawn of Cthulhu\n• Αποστολές, quests και επιτεύγματα μετρούν κάθε αιωρούμενο συμβάν\n• Το Tap on Hold είναι πιο γρήγορο σε ψάρια που θέλουν λίγα πατήματα","es":"• Las Deep Tech Relics caen el doble de a menudo en cada zona de Abyss Descent\n• Corregido (iPad): los anuncios con recompensa fallaban tras girar el dispositivo y no se daba la recompensa\n• La mascota Seagull ahora puede atrapar al Spawn of Cthulhu\n• Misiones, quests y logros cuentan cada evento flotante\n• Tap on Hold es más rápido con peces que necesitan pocos toques","fr":"• Les Deep Tech Relics tombent deux fois plus souvent dans chaque zone Abyss Descent\n• Corrigé (iPad) : les pubs récompensées échouaient après avoir tourné l'appareil, sans récompense\n• Le familier Seagull peut maintenant attraper le Spawn of Cthulhu\n• Missions, quêtes et succès comptent chaque événement flottant\n• Tap on Hold est plus rapide sur les poissons qui demandent peu de touches","id":"• Deep Tech Relic jatuh dua kali lebih sering di setiap zona Abyss Descent\n• Diperbaiki (iPad): iklan berhadiah gagal setelah perangkat diputar, sehingga hadiah tidak diberikan\n• Pet Seagull sekarang bisa menangkap Spawn of Cthulhu\n• Misi, quest, dan pencapaian menghitung setiap event melayang\n• Tap on Hold lebih cepat untuk ikan yang hanya butuh sedikit ketukan","it":"• Le Deep Tech Relics cadono il doppio delle volte in ogni zona Abyss Descent\n• Corretto (iPad): gli annunci con ricompensa fallivano dopo aver ruotato il dispositivo e la ricompensa non arrivava\n• Il pet Seagull ora può catturare lo Spawn of Cthulhu\n• Missioni, quest e obiettivi contano ogni evento fluttuante\n• Tap on Hold è più veloce sui pesci che richiedono pochi tocchi","ja":"• すべてのAbyss DescentゾーンでDeep Tech Relicのドロップ率が2倍に\n• 修正（iPad）：端末を回転させるとリワード広告が失敗し、報酬がもらえない問題\n• ペットのSeagullがSpawn of Cthulhuを捕まえられるように\n• ミッション・クエスト・実績がすべての浮遊イベントをカウント\n• タップ回数が少ない魚ではTap on Holdがより速く","ko":"• 모든 Abyss Descent 구역에서 Deep Tech Relic 드롭 확률이 2배가 되었습니다\n• 수정 (iPad): 기기를 회전한 후 보상형 광고가 실패해 보상을 받지 못하던 문제\n• Seagull 펫이 이제 Spawn of Cthulhu를 잡을 수 있습니다\n• 미션, 퀘스트, 업적이 모든 떠다니는 이벤트를 집계합니다\n• 탭이 적게 필요한 물고기에서 Tap on Hold가 더 빨라졌습니다","nl":"• Deep Tech Relics vallen twee keer zo vaak in elke Abyss Descent-zone\n• Opgelost (iPad): advertenties met beloning mislukten na het draaien van het apparaat, waardoor er geen beloning kwam\n• Het Seagull-huisdier kan nu de Spawn of Cthulhu vangen\n• Missies, quests en prestaties tellen elk zwevend event\n• Tap on Hold is sneller bij vissen die maar een paar tikken nodig hebben","pl":"• Deep Tech Relics wypadają dwa razy częściej w każdej strefie Abyss Descent\n• Naprawiono (iPad): reklamy z nagrodą zawodziły po obróceniu urządzenia i nagroda nie była przyznawana\n• Zwierzak Seagull może teraz złapać Spawn of Cthulhu\n• Misje, questy i osiągnięcia liczą każde unoszące się zdarzenie\n• Tap on Hold działa szybciej przy rybach wymagających niewielu stuknięć","pt-BR":"• Deep Tech Relics caem com o dobro da frequência em todas as zonas de Abyss Descent\n• Corrigido (iPad): anúncios premiados falhavam após girar o aparelho, e a recompensa não era dada\n• O pet Seagull agora pode capturar o Spawn of Cthulhu\n• Missões, quests e conquistas contam todo evento flutuante\n• Tap on Hold é mais rápido em peixes que precisam de poucos toques","th":"• Deep Tech Relic ดรอปบ่อยขึ้นสองเท่าในทุกโซน Abyss Descent\n• แก้ไขแล้ว (iPad): โฆษณารับรางวัลล้มเหลวหลังหมุนอุปกรณ์ จึงไม่ได้รับรางวัล\n• สัตว์เลี้ยง Seagull จับ Spawn of Cthulhu ได้แล้ว\n• มิชชัน เควสต์ และความสำเร็จนับอีเวนต์ลอยทุกอัน\n• Tap on Hold เร็วขึ้นกับปลาที่ต้องแตะเพียงไม่กี่ครั้ง","tr":"• Deep Tech Relic'ler her Abyss Descent bölgesinde iki kat daha sık düşüyor\n• Düzeltildi (iPad): cihaz döndürüldükten sonra ödüllü reklamlar başarısız oluyor ve ödül verilmiyordu\n• Seagull evcil hayvanı artık Spawn of Cthulhu'yu yakalayabiliyor\n• Görevler, quest'ler ve başarımlar her süzülen etkinliği sayıyor\n• Az dokunuş gereken balıklarda Tap on Hold daha hızlı","vi":"• Deep Tech Relic rơi thường xuyên gấp đôi ở mọi khu vực Abyss Descent\n• Đã sửa (iPad): quảng cáo có thưởng bị lỗi sau khi xoay thiết bị nên không nhận được phần thưởng\n• Pet Seagull giờ có thể bắt Spawn of Cthulhu\n• Nhiệm vụ, quest và thành tựu tính mọi sự kiện bay lượn\n• Tap on Hold nhanh hơn với cá chỉ cần ít lần chạm","zh-CN":"• 每个Abyss Descent区域的Deep Tech Relic掉落率翻倍\n• 已修复（iPad）：旋转设备后激励广告失败、无法获得奖励的问题\n• Seagull宠物现在可以捕获Spawn of Cthulhu\n• 任务、Quest和成就会计入所有漂浮事件\n• 对于只需少量点击的鱼，Tap on Hold速度更快","zh-TW":"• 每個Abyss Descent區域的Deep Tech Relic掉落率翻倍\n• 已修復（iPad）：旋轉裝置後獎勵廣告失敗、無法獲得獎勵的問題\n• Seagull寵物現在可以捕獲Spawn of Cthulhu\n• 任務、Quest和成就會計入所有漂浮事件\n• 對於只需少量點擊的魚，Tap on Hold速度更快"} },
  { build: 723, date: "2026-12-05", texts: {"en":"• New: Clean view in the Market and the Fishdex (tick Clean in the header)\n• Fishdex: Zone Mastery folds open and closed with the arrow\n• Shop: Automation and Storage cards use the compact layout\n• Ancient Civilization: every building shows all its materials\n• Golden Guild Orders are much more common (2% -> 12%)\n• Seagull pet can now catch the Spawn of Cthulhu\n• Missions, quests and achievements count every hovering event\n• Tap on Hold is faster on fish that need only a few taps\n• Fixed: ACI leaderboard window going off screen","et":"• Uus: Clean vaade Marketis ja Fishdexis (märgi päises Clean)\n• Fishdex: Zone Mastery avaneb ja sulgub noolest\n• Shop: Automation ja Storage kaardid on kompaktsed\n• Ancient Civilization: iga hoone näitab kõiki oma materjale\n• Golden Guild Order tuleb palju sagedamini (2% -> 12%)\n• Seagull pet saab nüüd püüda Spawn of Cthulhut\n• Missioonid, questid ja saavutused loevad kõiki hovering evente\n• Tap on Hold on kiirem kaladel, mis vajavad vähe tappe\n• Parandatud: ACI edetabeli aken ei lähe enam ekraanist välja","de":"• Neu: Clean-Ansicht im Market und im Fishdex (Clean in der Kopfzeile ankreuzen)\n• Fishdex: Zone Mastery lässt sich mit dem Pfeil auf- und zuklappen\n• Shop: Automation- und Storage-Karten nutzen das kompakte Layout\n• Ancient Civilization: Jedes Gebäude zeigt alle seine Materialien\n• Golden Guild Orders kommen viel häufiger (2% -> 12%)\n• Das Seagull-Haustier kann jetzt den Spawn of Cthulhu fangen\n• Missionen, Quests und Erfolge zählen jedes schwebende Ereignis\n• Tap on Hold ist schneller bei Fischen, die nur wenige Taps brauchen\n• Behoben: Das ACI-Ranglistenfenster ragt nicht mehr über den Bildschirm hinaus","el":"• Νέο: Καθαρή προβολή στο Market και στο Fishdex (τσέκαρε Clean στην κεφαλίδα)\n• Fishdex: το Zone Mastery ανοίγει και κλείνει με το βέλος\n• Shop: οι κάρτες Automation και Storage έχουν τη συμπαγή διάταξη\n• Ancient Civilization: κάθε κτίριο δείχνει όλα τα υλικά του\n• Τα Golden Guild Orders εμφανίζονται πολύ συχνότερα (2% -> 12%)\n• Το κατοικίδιο Seagull μπορεί πλέον να πιάσει το Spawn of Cthulhu\n• Αποστολές, quests και επιτεύγματα μετρούν κάθε αιωρούμενο συμβάν\n• Το Tap on Hold είναι πιο γρήγορο σε ψάρια που θέλουν λίγα πατήματα\n• Διορθώθηκε: το παράθυρο κατάταξης ACI δεν βγαίνει πια εκτός οθόνης","es":"• Nuevo: vista limpia en el Market y el Fishdex (marca Clean en la cabecera)\n• Fishdex: Zone Mastery se abre y se cierra con la flecha\n• Shop: las tarjetas de Automation y Storage usan el diseño compacto\n• Ancient Civilization: cada edificio muestra todos sus materiales\n• Los Golden Guild Orders son mucho más frecuentes (2% -> 12%)\n• La mascota Seagull ahora puede atrapar al Spawn of Cthulhu\n• Misiones, quests y logros cuentan cada evento flotante\n• Tap on Hold es más rápido con peces que necesitan pocos toques\n• Corregido: la ventana de clasificación del ACI ya no se sale de la pantalla","fr":"• Nouveau : vue épurée dans le Market et le Fishdex (coche Clean dans l'en-tête)\n• Fishdex : Zone Mastery s'ouvre et se ferme avec la flèche\n• Shop : les cartes Automation et Storage utilisent la mise en page compacte\n• Ancient Civilization : chaque bâtiment affiche tous ses matériaux\n• Les Golden Guild Orders sont beaucoup plus fréquents (2% -> 12%)\n• Le familier Seagull peut maintenant attraper le Spawn of Cthulhu\n• Missions, quêtes et succès comptent chaque événement flottant\n• Tap on Hold est plus rapide sur les poissons qui demandent peu de touches\n• Corrigé : la fenêtre du classement ACI ne sort plus de l'écran","id":"• Baru: tampilan bersih di Market dan Fishdex (centang Clean di header)\n• Fishdex: Zone Mastery bisa dibuka dan ditutup dengan panah\n• Shop: kartu Automation dan Storage memakai tata letak ringkas\n• Ancient Civilization: setiap bangunan menampilkan semua materialnya\n• Golden Guild Order jauh lebih sering muncul (2% -> 12%)\n• Pet Seagull sekarang bisa menangkap Spawn of Cthulhu\n• Misi, quest, dan pencapaian menghitung setiap event melayang\n• Tap on Hold lebih cepat untuk ikan yang hanya butuh sedikit ketukan\n• Diperbaiki: jendela papan peringkat ACI tidak lagi keluar layar","it":"• Novità: vista pulita nel Market e nel Fishdex (spunta Clean nell'intestazione)\n• Fishdex: Zone Mastery si apre e si chiude con la freccia\n• Shop: le schede Automation e Storage usano il layout compatto\n• Ancient Civilization: ogni edificio mostra tutti i suoi materiali\n• I Golden Guild Order sono molto più frequenti (2% -> 12%)\n• Il pet Seagull ora può catturare lo Spawn of Cthulhu\n• Missioni, quest e obiettivi contano ogni evento fluttuante\n• Tap on Hold è più veloce sui pesci che richiedono pochi tocchi\n• Corretto: la finestra della classifica ACI non esce più dallo schermo","ja":"• 新機能：MarketとFishdexにすっきり表示を追加（ヘッダーのCleanにチェック）\n• Fishdex：Zone Masteryを矢印で開閉できるように\n• Shop：AutomationとStorageのカードがコンパクト表示に\n• Ancient Civilization：各建物がすべての素材を表示\n• Golden Guild Orderの出現率が大幅アップ（2% -> 12%）\n• ペットのSeagullがSpawn of Cthulhuを捕まえられるように\n• ミッション・クエスト・実績がすべての浮遊イベントをカウント\n• タップ回数が少ない魚ではTap on Holdがより速く\n• 修正：ACIランキングのウィンドウが画面外にはみ出さないように","ko":"• 신규: Market과 Fishdex에 깔끔한 보기 추가 (헤더에서 Clean 체크)\n• Fishdex: Zone Mastery를 화살표로 펼치고 접을 수 있습니다\n• Shop: Automation과 Storage 카드가 간결한 레이아웃으로 변경\n• Ancient Civilization: 모든 건물이 필요한 재료를 전부 표시\n• Golden Guild Order가 훨씬 자주 등장 (2% -> 12%)\n• Seagull 펫이 이제 Spawn of Cthulhu를 잡을 수 있습니다\n• 미션, 퀘스트, 업적이 모든 떠다니는 이벤트를 집계합니다\n• 탭이 적게 필요한 물고기에서 Tap on Hold가 더 빨라졌습니다\n• 수정: ACI 순위표 창이 더 이상 화면 밖으로 나가지 않습니다","nl":"• Nieuw: overzichtelijke weergave in de Market en de Fishdex (vink Clean aan in de kop)\n• Fishdex: Zone Mastery klapt open en dicht met de pijl\n• Shop: Automation- en Storage-kaarten gebruiken de compacte indeling\n• Ancient Civilization: elk gebouw toont al zijn materialen\n• Golden Guild Orders komen veel vaker voor (2% -> 12%)\n• Het Seagull-huisdier kan nu de Spawn of Cthulhu vangen\n• Missies, quests en prestaties tellen elk zwevend event\n• Tap on Hold is sneller bij vissen die maar een paar tikken nodig hebben\n• Opgelost: het ACI-ranglijstvenster valt niet meer buiten het scherm","pl":"• Nowość: przejrzysty widok w Market i Fishdex (zaznacz Clean w nagłówku)\n• Fishdex: Zone Mastery rozwija się i zwija strzałką\n• Shop: karty Automation i Storage mają kompaktowy układ\n• Ancient Civilization: każdy budynek pokazuje wszystkie swoje materiały\n• Golden Guild Order pojawia się znacznie częściej (2% -> 12%)\n• Zwierzak Seagull może teraz złapać Spawn of Cthulhu\n• Misje, questy i osiągnięcia liczą każde unoszące się zdarzenie\n• Tap on Hold działa szybciej przy rybach wymagających niewielu stuknięć\n• Naprawiono: okno rankingu ACI nie wychodzi już poza ekran","pt-BR":"• Novo: visualização limpa no Market e no Fishdex (marque Clean no cabeçalho)\n• Fishdex: Zone Mastery abre e fecha pela seta\n• Shop: os cartões de Automation e Storage usam o layout compacto\n• Ancient Civilization: cada construção mostra todos os seus materiais\n• Golden Guild Orders aparecem com muito mais frequência (2% -> 12%)\n• O pet Seagull agora pode capturar o Spawn of Cthulhu\n• Missões, quests e conquistas contam todo evento flutuante\n• Tap on Hold é mais rápido em peixes que precisam de poucos toques\n• Corrigido: a janela do ranking do ACI não sai mais da tela","th":"• ใหม่: มุมมองแบบสะอาดใน Market และ Fishdex (ติ๊ก Clean ที่ส่วนหัว)\n• Fishdex: เปิดและปิด Zone Mastery ได้ด้วยลูกศร\n• Shop: การ์ด Automation และ Storage ใช้เลย์เอาต์แบบกะทัดรัด\n• Ancient Civilization: ทุกอาคารแสดงวัตถุดิบทั้งหมดของตัวเอง\n• Golden Guild Order ออกบ่อยขึ้นมาก (2% -> 12%)\n• สัตว์เลี้ยง Seagull จับ Spawn of Cthulhu ได้แล้ว\n• มิชชัน เควสต์ และความสำเร็จนับอีเวนต์ลอยทุกอัน\n• Tap on Hold เร็วขึ้นกับปลาที่ต้องแตะเพียงไม่กี่ครั้ง\n• แก้ไข: หน้าต่างอันดับ ACI ไม่ล้นออกนอกจออีกต่อไป","tr":"• Yeni: Market ve Fishdex'te sade görünüm (başlıkta Clean'i işaretle)\n• Fishdex: Zone Mastery okla açılıp kapanıyor\n• Shop: Automation ve Storage kartları kompakt düzeni kullanıyor\n• Ancient Civilization: her bina tüm malzemelerini gösteriyor\n• Golden Guild Order'lar çok daha sık geliyor (2% -> 12%)\n• Seagull evcil hayvanı artık Spawn of Cthulhu'yu yakalayabiliyor\n• Görevler, quest'ler ve başarımlar her süzülen etkinliği sayıyor\n• Az dokunuş gereken balıklarda Tap on Hold daha hızlı\n• Düzeltildi: ACI sıralama penceresi artık ekrandan taşmıyor","vi":"• Mới: chế độ xem gọn trong Market và Fishdex (đánh dấu Clean ở tiêu đề)\n• Fishdex: Zone Mastery mở và đóng bằng mũi tên\n• Shop: thẻ Automation và Storage dùng bố cục gọn\n• Ancient Civilization: mỗi công trình hiển thị đủ mọi nguyên liệu\n• Golden Guild Order xuất hiện thường xuyên hơn nhiều (2% -> 12%)\n• Pet Seagull giờ có thể bắt Spawn of Cthulhu\n• Nhiệm vụ, quest và thành tựu tính mọi sự kiện bay lượn\n• Tap on Hold nhanh hơn với cá chỉ cần ít lần chạm\n• Đã sửa: cửa sổ bảng xếp hạng ACI không còn tràn ra ngoài màn hình","zh-CN":"• 新增：Market和Fishdex的简洁视图（在标题栏勾选Clean）\n• Fishdex：Zone Mastery可通过箭头展开和收起\n• Shop：Automation和Storage卡片采用紧凑布局\n• Ancient Civilization：每座建筑都会显示全部材料\n• Golden Guild Order出现得更频繁了（2% -> 12%）\n• Seagull宠物现在可以捕获Spawn of Cthulhu\n• 任务、Quest和成就会计入所有漂浮事件\n• 对于只需少量点击的鱼，Tap on Hold速度更快\n• 修复：ACI排行榜窗口不再超出屏幕","zh-TW":"• 新增：Market和Fishdex的簡潔檢視（在標題列勾選Clean）\n• Fishdex：Zone Mastery可透過箭頭展開和收合\n• Shop：Automation和Storage卡片採用緊湊版面\n• Ancient Civilization：每座建築都會顯示全部材料\n• Golden Guild Order出現得更頻繁了（2% -> 12%）\n• Seagull寵物現在可以捕獲Spawn of Cthulhu\n• 任務、Quest和成就會計入所有漂浮事件\n• 對於只需少量點擊的魚，Tap on Hold速度更快\n• 修正：ACI排行榜視窗不再超出螢幕"} },
  { build: 720, date: "2026-12-03", texts: {"en":"• New: Dream Tutorial: try every part of the game as a fully upgraded angler (Settings > Gameplay > Dream Tutorial). Finish it to get the Dreamcatcher Bobber\n• New: Diamond Bug in the Fishdex. Every 100 caught raises the Treasure Hunter Seagull chance\n• New: the Zones menu shows how your Submarines are split\n• Boss fights: fixed boss HP, and the Victory window no longer disappears before you claim\n• Your Frigate repairs 5 HP per hour outside fights\n• Care Package now gives an Automation Income Package, Patient Tide a Patience Hourglass\n• Archaeology: Black Pearl to Relic exchange is limited to 10,000 per prestige\n• Expedition quests now count Kraken Hunts and Discovery Voyages collected by Auto Expedition\n• New setting: ACI Best Catch Popup\n• Diamond Store has a new look, with the Bobber Collection at the top\n• iOS: game sounds now play alongside your own music","et":"• Uus: Dream Tutorial: proovi täielikult arendatud õngitsejana kõiki mängu osi (Settings > Gameplay > Dream Tutorial). Lõpetamise eest saad Dreamcatcher Bobberi\n• Uus: Diamond Bug Fishdexis. Iga 100 püütud bugi tõstab Treasure Hunter Seagulli võimalust\n• Uus: Zones menüü näitab, kuidas su Submarine'id on jaotatud\n• Bossivõitlused: bossi HP on fikseeritud ja Victory aken ei kao enam enne tasu kättesaamist\n• Su Frigate parandab end väljaspool võitlust 5 HP tunnis\n• Care Package annab nüüd Automation Income Package'i, Patient Tide Patience Hourglassi\n• Arheoloogia: Black Pearli vahetus Relicu vastu on piiratud 10 000-ga prestige'i kohta\n• Expedition questid loevad nüüd ka Auto Expeditioni korjatud Kraken Hunte ja Discovery Voyage'e\n• Uus seade: ACI Best Catch Popup\n• Diamond Store'il on uus välimus, Bobber Collection on kõige üleval\n• iOS: mängu helid mängivad nüüd koos sinu enda muusikaga","de":"• Neu: Dream Tutorial: Probiere als voll ausgebauter Angler jeden Teil des Spiels aus (Einstellungen > Gameplay > Dream Tutorial). Schließe es ab und erhalte den Dreamcatcher Bobber\n• Neu: Diamond Bug im Fishdex. Je 100 gefangene erhöhen die Chance auf die Treasure Hunter Seagull\n• Neu: Das Zonen-Menü zeigt, wie deine U-Boote aufgeteilt sind\n• Bosskämpfe: feste Boss-HP, und das Siegesfenster verschwindet nicht mehr vor dem Abholen\n• Deine Fregatte repariert sich außerhalb von Kämpfen um 5 HP pro Stunde\n• Care Package gibt jetzt ein Automation Income Package, Patient Tide eine Patience Hourglass\n• Archäologie: Der Tausch von Black Pearls gegen Relikte ist auf 10.000 pro Prestige begrenzt\n• Expeditionsquests zählen jetzt auch Kraken Hunts und Discovery Voyages, die Auto Expedition einsammelt\n• Neue Einstellung: ACI Best Catch Popup\n• Der Diamond Store hat ein neues Aussehen, die Bobber Collection steht ganz oben\n• iOS: Spielsounds laufen jetzt zusammen mit deiner eigenen Musik","el":"• Νέο: Dream Tutorial: δοκίμασε κάθε κομμάτι του παιχνιδιού ως πλήρως αναβαθμισμένος ψαράς (Ρυθμίσεις > Gameplay > Dream Tutorial). Ολοκλήρωσέ το για να πάρεις το Dreamcatcher Bobber\n• Νέο: Diamond Bug στο Fishdex. Κάθε 100 πιασμένα αυξάνουν την πιθανότητα για τον Treasure Hunter Seagull\n• Νέο: το μενού Ζωνών δείχνει πώς μοιράζονται τα υποβρύχιά σου\n• Μάχες με bosses: σταθερό HP boss, και το παράθυρο νίκης δεν εξαφανίζεται πια πριν τη διεκδίκηση\n• Η φρεγάτα σου επισκευάζεται 5 HP την ώρα εκτός μάχης\n• Το Care Package δίνει τώρα ένα Automation Income Package και το Patient Tide ένα Patience Hourglass\n• Αρχαιολογία: η ανταλλαγή Black Pearls με Relics περιορίζεται σε 10.000 ανά prestige\n• Οι αποστολές Expedition μετρούν τώρα και Kraken Hunts και Discovery Voyages που συλλέγει το Auto Expedition\n• Νέα ρύθμιση: ACI Best Catch Popup\n• Το Diamond Store έχει νέα εμφάνιση, με το Bobber Collection στην κορυφή\n• iOS: οι ήχοι του παιχνιδιού παίζουν πλέον μαζί με τη δική σου μουσική","es":"• Nuevo: Dream Tutorial: prueba cada parte del juego como un pescador totalmente mejorado (Ajustes > Jugabilidad > Dream Tutorial). Complétalo para conseguir el Dreamcatcher Bobber\n• Nuevo: Diamond Bug en el Fishdex. Cada 100 capturados aumentan la probabilidad del Treasure Hunter Seagull\n• Nuevo: el menú de Zonas muestra cómo se reparten tus submarinos\n• Combates contra jefes: PV de jefe fijos, y la ventana de victoria ya no desaparece antes de reclamar\n• Tu fragata se repara 5 PV por hora fuera de los combates\n• Care Package ahora da un Automation Income Package y Patient Tide un Patience Hourglass\n• Arqueología: el cambio de Black Pearls por Reliquias está limitado a 10.000 por prestigio\n• Las misiones de expedición ahora cuentan las Kraken Hunts y Discovery Voyages recogidas por Auto Expedition\n• Nuevo ajuste: ACI Best Catch Popup\n• La Diamond Store tiene un nuevo aspecto, con la Bobber Collection arriba\n• iOS: los sonidos del juego ahora suenan junto con tu propia música","fr":"• Nouveau : Dream Tutorial : essaie chaque partie du jeu en pêcheur entièrement amélioré (Paramètres > Gameplay > Dream Tutorial). Termine-le pour obtenir le Dreamcatcher Bobber\n• Nouveau : Diamond Bug dans le Fishdex. Chaque tranche de 100 attrapés augmente la chance du Treasure Hunter Seagull\n• Nouveau : le menu des Zones montre comment tes sous-marins sont répartis\n• Combats de boss : PV des boss fixes, et la fenêtre de victoire ne disparaît plus avant la réclamation\n• Ta frégate se répare de 5 PV par heure hors combat\n• Care Package donne maintenant un Automation Income Package, Patient Tide un Patience Hourglass\n• Archéologie : l'échange de Black Pearls contre des Reliques est limité à 10 000 par prestige\n• Les quêtes d'expédition comptent désormais les Kraken Hunts et Discovery Voyages récupérés par Auto Expedition\n• Nouveau réglage : ACI Best Catch Popup\n• La Diamond Store a un nouveau look, avec la Bobber Collection tout en haut\n• iOS : les sons du jeu se jouent maintenant avec ta propre musique","id":"• Baru: Dream Tutorial: coba setiap bagian game sebagai pemancing yang sudah ditingkatkan penuh (Pengaturan > Gameplay > Dream Tutorial). Selesaikan untuk mendapatkan Dreamcatcher Bobber\n• Baru: Diamond Bug di Fishdex. Setiap 100 tangkapan menaikkan peluang Treasure Hunter Seagull\n• Baru: menu Zona menunjukkan pembagian Kapal Selammu\n• Pertarungan bos: HP bos tetap, dan jendela Kemenangan tidak lagi hilang sebelum kamu klaim\n• Frigate-mu memperbaiki diri 5 HP per jam di luar pertarungan\n• Care Package kini memberi Automation Income Package, Patient Tide memberi Patience Hourglass\n• Arkeologi: penukaran Black Pearl menjadi Relik dibatasi 10.000 per prestige\n• Quest ekspedisi kini menghitung Kraken Hunt dan Discovery Voyage yang dikumpulkan Auto Expedition\n• Pengaturan baru: ACI Best Catch Popup\n• Diamond Store punya tampilan baru, dengan Bobber Collection di paling atas\n• iOS: suara game kini diputar bersama musikmu sendiri","it":"• Novità: Dream Tutorial: prova ogni parte del gioco come pescatore completamente potenziato (Impostazioni > Gameplay > Dream Tutorial). Completalo per ottenere il Dreamcatcher Bobber\n• Novità: Diamond Bug nel Fishdex. Ogni 100 catturati aumentano la probabilità del Treasure Hunter Seagull\n• Novità: il menu Zone mostra come sono suddivisi i tuoi sottomarini\n• Combattimenti con i boss: PV dei boss fissi, e la finestra di vittoria non scompare più prima del riscatto\n• La tua fregata si ripara di 5 PV all'ora fuori dai combattimenti\n• Care Package ora dà un Automation Income Package, Patient Tide una Patience Hourglass\n• Archeologia: lo scambio di Black Pearls in Reliquie è limitato a 10.000 per prestigio\n• Le missioni di spedizione ora contano anche Kraken Hunt e Discovery Voyage raccolti da Auto Expedition\n• Nuova impostazione: ACI Best Catch Popup\n• Il Diamond Store ha un nuovo aspetto, con la Bobber Collection in cima\n• iOS: i suoni del gioco ora si sentono insieme alla tua musica","ja":"• 新機能:Dream Tutorial:フル強化された釣り人としてゲームのすべてを体験できます(設定 > ゲームプレイ > Dream Tutorial)。クリアするとDreamcatcher Bobberがもらえます\n• 新機能:FishdexにDiamond Bugを追加。100匹捕まえるごとにTreasure Hunter Seagullの出現率が上がります\n• 新機能:ゾーンメニューに潜水艦の配分が表示されます\n• ボス戦:ボスのHPが固定になり、受け取る前に勝利画面が消えることがなくなりました\n• フリゲートは戦闘外で1時間に5 HP回復します\n• Care PackageはAutomation Income Packageを、Patient TideはPatience Hourglassをくれるようになりました\n• 考古学:Black PearlからRelicへの交換はプレステージごとに10,000までになりました\n• 遠征クエストでAuto Expeditionが回収したKraken HuntとDiscovery Voyageもカウントされます\n• 新しい設定:ACI Best Catch Popup\n• Diamond Storeのデザインを一新し、Bobber Collectionを一番上に配置しました\n• iOS:ゲームの音が自分の音楽と一緒に流れるようになりました","ko":"• 신규: Dream Tutorial: 완전히 강화된 낚시꾼으로 게임의 모든 부분을 체험해 보세요(설정 > 게임플레이 > Dream Tutorial). 완료하면 Dreamcatcher Bobber를 받습니다\n• 신규: Fishdex에 Diamond Bug 추가. 100마리 잡을 때마다 Treasure Hunter Seagull 확률이 올라갑니다\n• 신규: 구역 메뉴에서 잠수함 배분을 보여 줍니다\n• 보스전: 보스 HP가 고정되고, 보상 받기 전에 승리 창이 사라지지 않습니다\n• 프리깃이 전투 밖에서 시간당 5 HP씩 수리됩니다\n• Care Package는 이제 Automation Income Package를, Patient Tide는 Patience Hourglass를 줍니다\n• 고고학: Black Pearl을 유물로 교환하는 것은 프레스티지당 10,000개로 제한됩니다\n• 원정 퀘스트가 이제 Auto Expedition이 수거한 Kraken Hunt와 Discovery Voyage도 셉니다\n• 새 설정: ACI Best Catch Popup\n• Diamond Store 디자인이 새로워졌고 Bobber Collection이 맨 위에 있습니다\n• iOS: 게임 소리가 이제 내 음악과 함께 재생됩니다","nl":"• Nieuw: Dream Tutorial: probeer elk onderdeel van het spel als volledig geüpgradede visser (Instellingen > Gameplay > Dream Tutorial). Voltooi hem voor de Dreamcatcher Bobber\n• Nieuw: Diamond Bug in de Fishdex. Elke 100 gevangen verhogen de kans op de Treasure Hunter Seagull\n• Nieuw: het Zones-menu toont hoe je onderzeeërs verdeeld zijn\n• Bossgevechten: vaste boss-HP, en het overwinningsvenster verdwijnt niet meer voordat je claimt\n• Je fregat herstelt zich buiten gevechten met 5 HP per uur\n• Care Package geeft nu een Automation Income Package, Patient Tide een Patience Hourglass\n• Archeologie: Black Pearls ruilen voor Relics is beperkt tot 10.000 per prestige\n• Expeditiequests tellen nu ook Kraken Hunts en Discovery Voyages die Auto Expedition ophaalt\n• Nieuwe instelling: ACI Best Catch Popup\n• De Diamond Store heeft een nieuwe look, met de Bobber Collection bovenaan\n• iOS: spelgeluiden spelen nu samen met je eigen muziek","pl":"• Nowość: Dream Tutorial: wypróbuj każdą część gry jako w pełni ulepszony wędkarz (Ustawienia > Rozgrywka > Dream Tutorial). Ukończ go, aby zdobyć Dreamcatcher Bobber\n• Nowość: Diamond Bug w Fishdexie. Każde 100 złapanych zwiększa szansę na Treasure Hunter Seagull\n• Nowość: menu Stref pokazuje, jak podzielone są twoje okręty podwodne\n• Walki z bossami: stałe HP bossów, a okno zwycięstwa nie znika już przed odebraniem nagrody\n• Twoja fregata naprawia się poza walką o 5 HP na godzinę\n• Care Package daje teraz Automation Income Package, a Patient Tide Patience Hourglass\n• Archeologia: wymiana Black Pearls na Relikty jest ograniczona do 10 000 na prestiż\n• Zadania wypraw liczą teraz też Kraken Hunt i Discovery Voyage zebrane przez Auto Expedition\n• Nowe ustawienie: ACI Best Catch Popup\n• Diamond Store ma nowy wygląd, a Bobber Collection jest na samej górze\n• iOS: dźwięki gry grają teraz razem z twoją muzyką","pt-BR":"• Novo: Dream Tutorial: experimente cada parte do jogo como um pescador totalmente aprimorado (Configurações > Jogabilidade > Dream Tutorial). Conclua para ganhar o Dreamcatcher Bobber\n• Novo: Diamond Bug no Fishdex. A cada 100 capturados, aumenta a chance do Treasure Hunter Seagull\n• Novo: o menu de Zonas mostra como seus submarinos estão divididos\n• Lutas contra chefes: HP dos chefes fixo, e a janela de vitória não some mais antes de você resgatar\n• Sua fragata se repara 5 HP por hora fora das lutas\n• Care Package agora dá um Automation Income Package, e Patient Tide uma Patience Hourglass\n• Arqueologia: a troca de Black Pearls por Relíquias está limitada a 10.000 por prestígio\n• As missões de expedição agora contam Kraken Hunts e Discovery Voyages coletados pelo Auto Expedition\n• Nova configuração: ACI Best Catch Popup\n• A Diamond Store tem um novo visual, com a Bobber Collection no topo\n• iOS: os sons do jogo agora tocam junto com a sua própria música","th":"• ใหม่: Dream Tutorial: ลองทุกส่วนของเกมในฐานะนักตกปลาที่อัปเกรดเต็ม (การตั้งค่า > การเล่น > Dream Tutorial) เล่นจบเพื่อรับ Dreamcatcher Bobber\n• ใหม่: Diamond Bug ใน Fishdex ทุก 100 ตัวที่จับได้จะเพิ่มโอกาสของ Treasure Hunter Seagull\n• ใหม่: เมนูโซนแสดงการแบ่งเรือดำน้ำของคุณ\n• การต่อสู้กับบอส: HP ของบอสคงที่ และหน้าต่างชัยชนะจะไม่หายไปก่อนรับรางวัลอีกแล้ว\n• เรือฟริเกตของคุณซ่อมตัวเอง 5 HP ต่อชั่วโมงเมื่ออยู่นอกการต่อสู้\n• Care Package ตอนนี้ให้ Automation Income Package และ Patient Tide ให้ Patience Hourglass\n• โบราณคดี: การแลก Black Pearl เป็นโบราณวัตถุจำกัด 10,000 ต่อการ prestige\n• เควสต์การสำรวจนับ Kraken Hunt และ Discovery Voyage ที่ Auto Expedition เก็บแล้ว\n• การตั้งค่าใหม่: ACI Best Catch Popup\n• Diamond Store มีหน้าตาใหม่ โดยมี Bobber Collection อยู่บนสุด\n• iOS: เสียงในเกมเล่นพร้อมกับเพลงของคุณได้แล้ว","tr":"• Yeni: Dream Tutorial: tamamen geliştirilmiş bir balıkçı olarak oyunun her bölümünü dene (Ayarlar > Oynanış > Dream Tutorial). Bitirince Dreamcatcher Bobber kazanırsın\n• Yeni: Fishdex'te Diamond Bug. Her 100 yakalama Treasure Hunter Seagull şansını artırır\n• Yeni: Bölgeler menüsü denizaltılarının nasıl bölündüğünü gösterir\n• Boss savaşları: sabit boss HP'si ve Zafer penceresi artık ödül alınmadan kaybolmuyor\n• Fırkateynin savaş dışında saatte 5 HP onarılır\n• Care Package artık Automation Income Package, Patient Tide ise Patience Hourglass veriyor\n• Arkeoloji: Black Pearl ile Kalıntı takası prestij başına 10.000 ile sınırlı\n• Sefer görevleri artık Auto Expedition'ın topladığı Kraken Hunt ve Discovery Voyage'ları da sayıyor\n• Yeni ayar: ACI Best Catch Popup\n• Diamond Store yeni bir görünüme kavuştu, Bobber Collection en üstte\n• iOS: oyun sesleri artık kendi müziğinle birlikte çalıyor","vi":"• Mới: Dream Tutorial: thử mọi phần của trò chơi với tư cách là một ngư dân đã nâng cấp tối đa (Cài đặt > Lối chơi > Dream Tutorial). Hoàn thành để nhận Dreamcatcher Bobber\n• Mới: Diamond Bug trong Fishdex. Mỗi 100 con bắt được tăng cơ hội gặp Treasure Hunter Seagull\n• Mới: menu Khu vực hiển thị cách chia tàu ngầm của bạn\n• Đánh boss: HP của boss cố định, và cửa sổ Chiến thắng không còn biến mất trước khi nhận thưởng\n• Tàu khu trục của bạn tự sửa 5 HP mỗi giờ khi không chiến đấu\n• Care Package giờ tặng Automation Income Package, Patient Tide tặng Patience Hourglass\n• Khảo cổ: đổi Black Pearl lấy Di vật được giới hạn 10.000 mỗi lần prestige\n• Nhiệm vụ thám hiểm giờ tính cả Kraken Hunt và Discovery Voyage do Auto Expedition thu thập\n• Cài đặt mới: ACI Best Catch Popup\n• Diamond Store có giao diện mới, Bobber Collection ở trên cùng\n• iOS: âm thanh trò chơi giờ phát cùng nhạc của bạn","zh-CN":"• 新内容:Dream Tutorial:以满级渔夫的身份体验游戏的每个部分(设置 > 游戏玩法 > Dream Tutorial)。完成后可获得 Dreamcatcher Bobber\n• 新内容:Fishdex 新增 Diamond Bug。每捕获 100 只即可提高 Treasure Hunter Seagull 的出现几率\n• 新内容:区域菜单会显示你的潜水艇如何分配\n• Boss 战:Boss 血量固定,领取奖励前胜利窗口不再消失\n• 你的护卫舰在战斗外每小时修复 5 HP\n• Care Package 现在给予 Automation Income Package,Patient Tide 给予 Patience Hourglass\n• 考古:每次转生最多可用 Black Pearl 兑换 10,000 个遗物\n• 远征任务现在也会计入 Auto Expedition 收取的 Kraken Hunt 和 Discovery Voyage\n• 新设置:ACI Best Catch Popup\n• Diamond Store 换上新外观,Bobber Collection 位于最上方\n• iOS:游戏音效现在可以与你自己的音乐同时播放","zh-TW":"• 新內容:Dream Tutorial:以滿級釣手的身分體驗遊戲的每個部分(設定 > 遊戲玩法 > Dream Tutorial)。完成後可獲得 Dreamcatcher Bobber\n• 新內容:Fishdex 新增 Diamond Bug。每捕獲 100 隻即可提高 Treasure Hunter Seagull 的出現機率\n• 新內容:區域選單會顯示你的潛水艇如何分配\n• Boss 戰:Boss 血量固定,領取獎勵前勝利視窗不再消失\n• 你的護衛艦在戰鬥外每小時修復 5 HP\n• Care Package 現在給予 Automation Income Package,Patient Tide 給予 Patience Hourglass\n• 考古:每次轉生最多可用 Black Pearl 兌換 10,000 個遺物\n• 遠征任務現在也會計入 Auto Expedition 收取的 Kraken Hunt 和 Discovery Voyage\n• 新設定:ACI Best Catch Popup\n• Diamond Store 換上新外觀,Bobber Collection 位於最上方\n• iOS:遊戲音效現在可以與你自己的音樂同時播放"} },
  { build: 709, date: "2026-12-01", texts: {"en":"• X-mas Event Island opens on 7 December at 10:00 (EET) for 7 days: catch and merge gifts, give them to Santa, climb the leaderboard and earn the Candy Cane Bobber\n• Bosses give 100-200 Diamonds per win (more for harder bosses), x3 Diamonds for wins without Auto Fight or Instant Result, and a Victory popup shows everything you received\n• Auto Fight and Instant Result deal 25% less damage than a manual fight\n• Extra battles in the same boss encounter cost 5% of the boss's Navigation price (the first battle is free)\n• Maelstrom Sovereign also gives the common boss reward: Treasure Maps, a Tier 3 Fragment and coins\n• Harbor shows boss HP, damage, risk and Hull gate plus your Frigate stats; all Frigate parts can upgrade at the same time\n• The Frigate is much cheaper to build; repair costs 50,000 Scrap, 50,000 Energy and 3% of your best prestige Black Pearls\n• Abyss zones 6-10: each submarine is now that zone's automation unit, and zones 6, 8 and 10 unlock new Fish Storage\n• Ancient Civilization: red dot on the menu button, a \"Completed while you were away\" popup and Lv x/max on every upgrade\n• The Welcome Back window combines all offline results in one report\n• The Throne Room Diamond bonus now applies to all Diamonds, including purchases and Mythic sales\n• Automation zones show how production is split (100% or 50% / 50%)\n• Fixed: rewarded ads could stay unavailable after a failed consent check\n• Fixed: Supply Convoy gave only 1 of each resource right after opening the game","et":"• X-mas Event Island avaneb 7. detsembril kell 10:00 (Eesti aeg) 7 päevaks: püüa ja ühenda kingitusi, anna need Jõuluvanale, tõuse edetabelis ja teeni Candy Cane Bobber\n• Bossid annavad võidu eest 100–200 teemanti (raskemad rohkem), ilma Auto Fighti ja Instant Resultita võit annab x3 teemanti ning Victory-aken näitab kõiki saadud auhindu\n• Auto Fight ja Instant Result teevad 25% vähem kahju kui käsitsi võitlus\n• Sama bossi lisalahingud maksavad 5% bossi Navigation'i hinnast (esimene lahing on tasuta)\n• Maelstrom Sovereign annab ka tavalise bossi auhinna: Treasure Map'id, Tier 3 Fragmendi ja münte\n• Harbor näitab bossi HP-d, kahju, riski ja Hulli taset ning sinu Frigate'i näitajaid; kõiki Frigate'i osi saab korraga uuendada\n• Frigate'i ehitamine on palju odavam; parandus maksab 50 000 Scrapi, 50 000 Energy't ja 3% parima prestiiži Black Pearlidest\n• Abyssi tsoonid 6–10: iga allveelaev on nüüd selle tsooni automation unit ning tsoonid 6, 8 ja 10 avavad uue Fish Storage'i\n• Ancient Civilization: punane täpp menüünupul, \"Completed while you were away\" aken ja Lv x/max igal uuendusel\n• Welcome Back aken koondab kõik offline-tulemused ühte aruandesse\n• Throne Room'i teemandiboonus kehtib nüüd kõigile teemantidele, sh ostudele ja Mythicu müügile\n• Automation zone'id näitavad tootmise jaotust (100% või 50% / 50%)\n• Parandatud: reklaamid võisid pärast ebaõnnestunud nõusolekukontrolli kättesaamatuks jääda\n• Parandatud: Supply Convoy andis kohe pärast mängu avamist igast ressursist ainult 1","de":"• Die X-mas Event Island öffnet am 7. Dezember um 10:00 (OEZ) für 7 Tage: Geschenke fangen und zusammenführen, dem Weihnachtsmann geben, in der Rangliste aufsteigen und den Candy Cane Bobber verdienen\n• Bosse geben 100-200 Diamanten pro Sieg (schwerere mehr), x3 Diamanten für Siege ohne Auto-Kampf oder Sofortergebnis, und ein Sieg-Fenster zeigt alle erhaltenen Belohnungen\n• Auto-Kampf und Sofortergebnis verursachen 25% weniger Schaden als ein manueller Kampf\n• Zusätzliche Kämpfe in derselben Boss-Begegnung kosten 5% des Navigationspreises des Bosses (der erste Kampf ist kostenlos)\n• Maelstrom Sovereign gibt auch die normale Boss-Belohnung: Schatzkarten, ein Stufe-3-Fragment und Münzen\n• Der Hafen zeigt Boss-HP, Schaden, Risiko und Rumpfstufe sowie deine Fregatten-Werte; alle Fregattenteile können gleichzeitig verbessert werden\n• Die Fregatte ist viel günstiger zu bauen; eine Reparatur kostet 50.000 Schrott, 50.000 Energie und 3% deiner besten Prestige-Schwarzperlen\n• Abgrund-Zonen 6-10: Jedes U-Boot ist jetzt die Automatisierungseinheit seiner Zone, und die Zonen 6, 8 und 10 schalten neuen Fischlagerplatz frei\n• Antike Zivilisation: roter Punkt am Menüknopf, ein Fenster \"Während deiner Abwesenheit abgeschlossen\" und Lv x/max bei jedem Upgrade\n• Das Willkommen-zurück-Fenster fasst alle Offline-Ergebnisse in einem Bericht zusammen\n• Der Diamantbonus des Thronsaals gilt jetzt für alle Diamanten, auch für Käufe und Mythic-Verkäufe\n• Automatisierungszonen zeigen die Aufteilung der Produktion (100% oder 50% / 50%)\n• Behoben: Belohnungswerbung konnte nach einer fehlgeschlagenen Einwilligungsprüfung nicht verfügbar bleiben\n• Behoben: Der Versorgungskonvoi gab direkt nach dem Spielstart nur 1 von jeder Ressource","el":"• Το X-mas Event Island ανοίγει στις 7 Δεκεμβρίου στις 10:00 (ώρα Ελλάδας) για 7 ημέρες: πιάσε και ένωσε δώρα, δώσ' τα στον Άγιο Βασίλη, ανέβα στην κατάταξη και κέρδισε το Candy Cane Bobber\n• Τα boss δίνουν 100-200 Διαμάντια ανά νίκη (περισσότερα τα δυσκολότερα), x3 Διαμάντια για νίκες χωρίς Αυτόματη Μάχη ή Άμεσο Αποτέλεσμα, και ένα παράθυρο Νίκης δείχνει όλες τις ανταμοιβές\n• Η Αυτόματη Μάχη και το Άμεσο Αποτέλεσμα κάνουν 25% λιγότερη ζημιά από μια χειροκίνητη μάχη\n• Οι επιπλέον μάχες στην ίδια συνάντηση με boss κοστίζουν 5% της τιμής Πλοήγησης του boss (η πρώτη μάχη είναι δωρεάν)\n• Το Maelstrom Sovereign δίνει και την κοινή ανταμοιβή boss: Χάρτες Θησαυρού, ένα Θραύσμα Επιπέδου 3 και νομίσματα\n• Το Λιμάνι δείχνει HP, ζημιά, κίνδυνο και απαιτούμενο επίπεδο Κύτους του boss καθώς και τα στατιστικά της Φρεγάτας σου· όλα τα μέρη της Φρεγάτας αναβαθμίζονται ταυτόχρονα\n• Η Φρεγάτα χτίζεται πολύ φθηνότερα· η επισκευή κοστίζει 50.000 Παλιοσίδερα, 50.000 Ενέργεια και 3% των καλύτερων Μαύρων Μαργαριταριών prestige\n• Ζώνες Αβύσσου 6-10: κάθε υποβρύχιο είναι πλέον η μονάδα αυτοματισμού της ζώνης του, και οι ζώνες 6, 8 και 10 ξεκλειδώνουν νέα Αποθήκευση Ψαριών\n• Αρχαίος Πολιτισμός: κόκκινη κουκκίδα στο κουμπί μενού, παράθυρο \"Ολοκληρώθηκαν όσο έλειπες\" και Lv x/max σε κάθε αναβάθμιση\n• Το παράθυρο Καλώς Επέστρεψες συγκεντρώνει όλα τα αποτελέσματα εκτός σύνδεσης σε μία αναφορά\n• Το μπόνους Διαμαντιών της Αίθουσας του Θρόνου ισχύει πλέον για όλα τα Διαμάντια, και για αγορές και πωλήσεις Mythic\n• Οι ζώνες αυτοματισμού δείχνουν πώς μοιράζεται η παραγωγή (100% ή 50% / 50%)\n• Διορθώθηκε: οι διαφημίσεις με ανταμοιβή μπορούσαν να μείνουν μη διαθέσιμες μετά από αποτυχημένο έλεγχο συγκατάθεσης\n• Διορθώθηκε: η Αυτοκινητοπομπή Εφοδίων έδινε μόνο 1 από κάθε πόρο αμέσως μετά το άνοιγμα του παιχνιδιού","es":"• La X-mas Event Island abre el 7 de diciembre a las 10:00 (EET) durante 7 días: atrapa y combina regalos, dáselos a Papá Noel, sube en la clasificación y gana el Candy Cane Bobber\n• Los jefes dan 100-200 Diamantes por victoria (más los más difíciles), x3 Diamantes por victorias sin Combate automático ni Resultado inmediato, y una ventana de Victoria muestra todo lo que recibiste\n• El Combate automático y el Resultado inmediato hacen un 25% menos de daño que un combate manual\n• Los combates extra en el mismo encuentro con un jefe cuestan el 5% del precio de Navegación del jefe (el primer combate es gratis)\n• Maelstrom Sovereign también da la recompensa común de jefe: Mapas del tesoro, un Fragmento de nivel 3 y monedas\n• El Puerto muestra la vida, el daño, el riesgo y el nivel de Casco requerido de cada jefe, además de las estadísticas de tu Fragata; todas las piezas de la Fragata se pueden mejorar a la vez\n• Construir la Fragata es mucho más barato; la reparación cuesta 50.000 de Chatarra, 50.000 de Energía y el 3% de tus mejores Perlas negras de prestigio\n• Zonas del Abismo 6-10: cada submarino es ahora la unidad de automatización de su zona, y las zonas 6, 8 y 10 desbloquean nuevo Almacenamiento de peces\n• Civilización antigua: punto rojo en el botón del menú, una ventana \"Completado mientras no estabas\" y Nv x/máx en cada mejora\n• La ventana de Bienvenida reúne todos los resultados sin conexión en un solo informe\n• La bonificación de Diamantes de la Sala del Trono ahora se aplica a todos los Diamantes, incluidas compras y ventas de Mythic\n• Las zonas de automatización muestran cómo se reparte la producción (100% o 50% / 50%)\n• Corregido: los anuncios con recompensa podían quedar no disponibles tras una comprobación de consentimiento fallida\n• Corregido: el Convoy de suministros daba solo 1 de cada recurso justo después de abrir el juego","fr":"• La X-mas Event Island ouvre le 7 décembre à 10:00 (EET) pour 7 jours : attrapez et fusionnez des cadeaux, offrez-les au Père Noël, grimpez au classement et gagnez le Candy Cane Bobber\n• Les boss donnent 100-200 Diamants par victoire (plus pour les plus difficiles), x3 Diamants pour les victoires sans Combat auto ni Résultat instantané, et une fenêtre de Victoire montre tout ce que vous avez reçu\n• Le Combat auto et le Résultat instantané infligent 25 % de dégâts en moins qu'un combat manuel\n• Les combats supplémentaires d'une même rencontre de boss coûtent 5 % du prix de Navigation du boss (le premier combat est gratuit)\n• Maelstrom Sovereign donne aussi la récompense commune des boss : Cartes au trésor, un Fragment de niveau 3 et des pièces\n• Le Port affiche les PV, les dégâts, le risque et le niveau de Coque requis des boss ainsi que les stats de votre Frégate ; toutes les pièces de la Frégate peuvent être améliorées en même temps\n• La Frégate coûte beaucoup moins cher à construire ; une réparation coûte 50 000 Ferraille, 50 000 Énergie et 3 % de vos meilleures Perles noires de prestige\n• Zones des Abysses 6-10 : chaque sous-marin est désormais l'unité d'automatisation de sa zone, et les zones 6, 8 et 10 débloquent un nouveau Stockage de poissons\n• Civilisation antique : point rouge sur le bouton du menu, une fenêtre « Terminé pendant votre absence » et Niv x/max sur chaque amélioration\n• La fenêtre Bon retour regroupe tous les résultats hors ligne dans un seul rapport\n• Le bonus de Diamants de la Salle du Trône s'applique désormais à tous les Diamants, y compris les achats et les ventes de Mythic\n• Les zones d'automatisation indiquent la répartition de la production (100 % ou 50 % / 50 %)\n• Corrigé : les publicités récompensées pouvaient rester indisponibles après un échec de la vérification du consentement\n• Corrigé : le Convoi de ravitaillement ne donnait que 1 de chaque ressource juste après l'ouverture du jeu","id":"• X-mas Event Island dibuka pada 7 Desember pukul 10:00 (EET) selama 7 hari: tangkap dan gabungkan hadiah, berikan kepada Sinterklas, naiki papan peringkat, dan dapatkan Candy Cane Bobber\n• Boss memberi 100-200 Berlian per kemenangan (lebih banyak untuk boss yang lebih sulit), x3 Berlian untuk kemenangan tanpa Pertarungan Otomatis atau Hasil Instan, dan jendela Kemenangan menampilkan semua hadiah yang kamu terima\n• Pertarungan Otomatis dan Hasil Instan memberi 25% lebih sedikit damage daripada pertarungan manual\n• Pertarungan tambahan dalam pertemuan boss yang sama menghabiskan 5% dari harga Navigasi boss (pertarungan pertama gratis)\n• Maelstrom Sovereign juga memberi hadiah boss umum: Peta Harta Karun, Fragmen Tingkat 3, dan koin\n• Pelabuhan menampilkan HP, damage, risiko, dan level Lambung yang dibutuhkan setiap boss serta statistik Fregatmu; semua bagian Fregat bisa ditingkatkan bersamaan\n• Membangun Fregat jauh lebih murah; perbaikan menghabiskan 50.000 Besi Tua, 50.000 Energi, dan 3% Mutiara Hitam prestise terbaikmu\n• Zona Abyss 6-10: setiap kapal selam kini menjadi unit otomatisasi zonanya, dan zona 6, 8, dan 10 membuka Penyimpanan Ikan baru\n• Peradaban Kuno: titik merah di tombol menu, jendela \"Selesai saat kamu pergi\", dan Lv x/maks di setiap peningkatan\n• Jendela Selamat Datang Kembali menggabungkan semua hasil offline dalam satu laporan\n• Bonus Berlian Ruang Takhta kini berlaku untuk semua Berlian, termasuk pembelian dan penjualan Mythic\n• Zona otomatisasi menampilkan pembagian produksi (100% atau 50% / 50%)\n• Diperbaiki: iklan berhadiah bisa tetap tidak tersedia setelah pemeriksaan persetujuan gagal\n• Diperbaiki: Konvoi Persediaan hanya memberi 1 dari setiap sumber daya tepat setelah game dibuka","it":"• La X-mas Event Island apre il 7 dicembre alle 10:00 (EET) per 7 giorni: cattura e unisci regali, donali a Babbo Natale, scala la classifica e ottieni il Candy Cane Bobber\n• I boss danno 100-200 Diamanti per vittoria (di più quelli più difficili), x3 Diamanti per vittorie senza Combattimento automatico o Risultato istantaneo, e una finestra di Vittoria mostra tutto ciò che hai ricevuto\n• Il Combattimento automatico e il Risultato istantaneo infliggono il 25% di danni in meno rispetto a un combattimento manuale\n• Le battaglie extra nello stesso incontro con un boss costano il 5% del prezzo di Navigazione del boss (la prima battaglia è gratuita)\n• Maelstrom Sovereign dà anche la ricompensa comune dei boss: Mappe del tesoro, un Frammento di livello 3 e monete\n• Il Porto mostra PV, danni, rischio e livello di Scafo richiesto dei boss oltre alle statistiche della tua Fregata; tutte le parti della Fregata si possono potenziare contemporaneamente\n• Costruire la Fregata costa molto meno; la riparazione costa 50.000 Rottami, 50.000 Energia e il 3% delle tue migliori Perle nere di prestigio\n• Zone dell'Abisso 6-10: ogni sottomarino è ora l'unità di automazione della sua zona, e le zone 6, 8 e 10 sbloccano nuovo Deposito pesci\n• Civiltà antica: punto rosso sul pulsante del menu, una finestra \"Completato mentre eri via\" e Lv x/max su ogni potenziamento\n• La finestra Bentornato riunisce tutti i risultati offline in un unico resoconto\n• Il bonus Diamanti della Sala del Trono ora vale per tutti i Diamanti, inclusi acquisti e vendite di Mythic\n• Le zone di automazione mostrano come è divisa la produzione (100% o 50% / 50%)\n• Risolto: gli annunci con ricompensa potevano restare non disponibili dopo un controllo del consenso non riuscito\n• Risolto: il Convoglio di rifornimenti dava solo 1 di ogni risorsa subito dopo l'apertura del gioco","ja":"• X-mas Event Islandが12月7日10:00(EET)から7日間オープン:プレゼントを釣って合体させ、サンタに贈り、ランキングを上げてCandy Cane Bobberを獲得しよう\n• ボスは勝利ごとに100〜200ダイヤ(強いボスほど多い)、オートバトルやインスタント結果を使わない勝利はダイヤ3倍、勝利画面で獲得報酬をすべて表示\n• オートバトルとインスタント結果のダメージは手動バトルより25%少なくなります\n• 同じボス戦での追加バトルはボスのナビゲーション価格の5%が必要(最初のバトルは無料)\n• Maelstrom Sovereignも通常のボス報酬(宝の地図、ティア3フラグメント、コイン)をくれます\n• 港でボスのHP、ダメージ、リスク、必要船体レベルとフリゲートのステータスを表示。フリゲートの全パーツを同時に強化可能\n• フリゲートの建造が大幅に安くなりました。修理はスクラップ50,000、エネルギー50,000、最高プレステージ黒真珠の3%\n• 深淵ゾーン6〜10:各潜水艦がそのゾーンの自動化ユニットになり、ゾーン6・8・10で新しい魚ストレージが解放\n• 古代文明:メニューボタンに赤い点、「留守中に完了」ポップアップ、全アップグレードにLv x/max表示\n• おかえり画面がオフラインの結果をすべて1つのレポートにまとめます\n• 玉座の間のダイヤボーナスが購入やMythic売却を含むすべてのダイヤに適用されるようになりました\n• 自動化ゾーンで生産の配分(100%または50% / 50%)を表示\n• 修正:同意確認に失敗した後、リワード広告が利用できないままになることがある問題\n• 修正:ゲーム起動直後の補給船団が各資源を1つしかくれなかった問題","ko":"• X-mas Event Island가 12월 7일 10:00(EET)부터 7일간 열립니다: 선물을 낚아 합치고 산타에게 주고 순위표를 올라 Candy Cane Bobber를 얻으세요\n• 보스는 승리마다 다이아몬드 100-200개(어려운 보스일수록 더 많이), 자동 전투나 즉시 결과 없이 이기면 다이아몬드 x3, 승리 창에서 받은 보상을 모두 보여줍니다\n• 자동 전투와 즉시 결과는 수동 전투보다 피해가 25% 적습니다\n• 같은 보스 조우의 추가 전투는 보스 항해 비용의 5%가 듭니다(첫 전투는 무료)\n• Maelstrom Sovereign도 일반 보스 보상(보물 지도, 3단계 조각, 코인)을 줍니다\n• 항구에서 보스 HP, 피해, 위험도, 필요 선체 레벨과 프리깃 능력치를 보여주며, 프리깃의 모든 부품을 동시에 업그레이드할 수 있습니다\n• 프리깃 건조 비용이 크게 줄었습니다. 수리는 고철 50,000, 에너지 50,000, 최고 프레스티지 흑진주의 3%가 듭니다\n• 심연 구역 6-10: 각 잠수함이 이제 해당 구역의 자동화 유닛이며, 구역 6, 8, 10에서 새 물고기 저장소가 열립니다\n• 고대 문명: 메뉴 버튼의 빨간 점, '자리를 비운 동안 완료' 창, 모든 업그레이드에 Lv x/max 표시\n• 돌아온 것을 환영합니다 창이 모든 오프라인 결과를 하나의 보고서로 보여줍니다\n• 왕좌의 방 다이아몬드 보너스가 이제 구매와 Mythic 판매를 포함한 모든 다이아몬드에 적용됩니다\n• 자동화 구역에 생산 분배(100% 또는 50% / 50%)가 표시됩니다\n• 수정: 동의 확인에 실패한 후 보상형 광고를 계속 이용할 수 없던 문제\n• 수정: 게임을 연 직후 보급 호송대가 자원을 1개씩만 주던 문제","nl":"• X-mas Event Island opent op 7 december om 10:00 (EET) voor 7 dagen: vang en combineer cadeaus, geef ze aan de Kerstman, klim op het klassement en verdien de Candy Cane Bobber\n• Bosses geven 100-200 Diamanten per overwinning (meer voor zwaardere bosses), x3 Diamanten voor overwinningen zonder Auto-gevecht of Direct resultaat, en een Overwinningsvenster toont alles wat je kreeg\n• Auto-gevecht en Direct resultaat doen 25% minder schade dan een handmatig gevecht\n• Extra gevechten in dezelfde boss-ontmoeting kosten 5% van de Navigatieprijs van de boss (het eerste gevecht is gratis)\n• Maelstrom Sovereign geeft ook de gewone bossbeloning: Schatkaarten, een Tier 3-fragment en munten\n• De Haven toont HP, schade, risico en vereist Romp-niveau van bosses plus de statistieken van je Fregat; alle Fregatonderdelen kunnen tegelijk worden verbeterd\n• Het Fregat bouwen is veel goedkoper; reparatie kost 50.000 Schroot, 50.000 Energie en 3% van je beste prestige Zwarte Parels\n• Afgrondzones 6-10: elke onderzeeër is nu de automatiseringseenheid van zijn zone, en zones 6, 8 en 10 ontgrendelen nieuwe Visopslag\n• Oude Beschaving: rode stip op de menuknop, een venster \"Voltooid terwijl je weg was\" en Lv x/max bij elke upgrade\n• Het Welkom terug-venster bundelt alle offline resultaten in één rapport\n• De Diamantbonus van de Troonzaal geldt nu voor alle Diamanten, ook aankopen en Mythic-verkopen\n• Automatiseringszones tonen hoe de productie verdeeld is (100% of 50% / 50%)\n• Opgelost: beloningsadvertenties konden onbeschikbaar blijven na een mislukte toestemmingscontrole\n• Opgelost: het Bevoorradingskonvooi gaf direct na het openen van het spel maar 1 van elke grondstof","pl":"• X-mas Event Island otwiera się 7 grudnia o 10:00 (EET) na 7 dni: łów i łącz prezenty, dawaj je Mikołajowi, awansuj w rankingu i zdobądź Candy Cane Bobber\n• Bossowie dają 100-200 Diamentów za zwycięstwo (trudniejsi więcej), x3 Diamenty za zwycięstwa bez Automatycznej walki i Natychmiastowego wyniku, a okno Zwycięstwa pokazuje wszystkie otrzymane nagrody\n• Automatyczna walka i Natychmiastowy wynik zadają o 25% mniej obrażeń niż walka ręczna\n• Dodatkowe walki w tym samym starciu z bossem kosztują 5% ceny Nawigacji bossa (pierwsza walka jest darmowa)\n• Maelstrom Sovereign daje też zwykłą nagrodę za bossa: Mapy skarbów, Fragment poziomu 3 i monety\n• Port pokazuje HP, obrażenia, ryzyko i wymagany poziom Kadłuba bossów oraz statystyki twojej Fregaty; wszystkie części Fregaty można ulepszać jednocześnie\n• Budowa Fregaty jest dużo tańsza; naprawa kosztuje 50 000 Złomu, 50 000 Energii i 3% twoich najlepszych Czarnych Pereł z prestiżu\n• Strefy Otchłani 6-10: każda łódź podwodna jest teraz jednostką automatyzacji swojej strefy, a strefy 6, 8 i 10 odblokowują nowy Magazyn ryb\n• Starożytna cywilizacja: czerwona kropka na przycisku menu, okno \"Ukończone podczas nieobecności\" i Poz. x/maks przy każdym ulepszeniu\n• Okno Witaj ponownie łączy wszystkie wyniki offline w jednym raporcie\n• Bonus Diamentów Sali Tronowej działa teraz na wszystkie Diamenty, także zakupy i sprzedaż Mythic\n• Strefy automatyzacji pokazują podział produkcji (100% lub 50% / 50%)\n• Naprawiono: reklamy z nagrodą mogły pozostać niedostępne po nieudanym sprawdzeniu zgody\n• Naprawiono: Konwój zaopatrzenia dawał tylko 1 z każdego zasobu tuż po uruchomieniu gry","pt-BR":"• A X-mas Event Island abre em 7 de dezembro às 10:00 (EET) por 7 dias: pegue e combine presentes, entregue ao Papai Noel, suba no ranking e ganhe o Candy Cane Bobber\n• Chefes dão 100-200 Diamantes por vitória (mais para os mais difíceis), x3 Diamantes em vitórias sem Luta automática ou Resultado instantâneo, e uma janela de Vitória mostra tudo o que você recebeu\n• Luta automática e Resultado instantâneo causam 25% menos dano que uma luta manual\n• Batalhas extras no mesmo encontro com chefe custam 5% do preço de Navegação do chefe (a primeira batalha é grátis)\n• Maelstrom Sovereign também dá a recompensa comum de chefe: Mapas do tesouro, um Fragmento de nível 3 e moedas\n• O Porto mostra HP, dano, risco e nível de Casco exigido dos chefes, além das estatísticas da sua Fragata; todas as partes da Fragata podem ser melhoradas ao mesmo tempo\n• Construir a Fragata ficou muito mais barato; o reparo custa 50.000 de Sucata, 50.000 de Energia e 3% das suas melhores Pérolas negras de prestígio\n• Zonas do Abismo 6-10: cada submarino agora é a unidade de automação da sua zona, e as zonas 6, 8 e 10 liberam novo Armazenamento de peixes\n• Civilização antiga: ponto vermelho no botão do menu, uma janela \"Concluído enquanto você estava fora\" e Nv x/máx em cada melhoria\n• A janela de Boas-vindas reúne todos os resultados offline em um único relatório\n• O bônus de Diamantes da Sala do Trono agora vale para todos os Diamantes, incluindo compras e vendas de Mythic\n• As zonas de automação mostram como a produção é dividida (100% ou 50% / 50%)\n• Corrigido: anúncios premiados podiam ficar indisponíveis após uma verificação de consentimento com falha\n• Corrigido: o Comboio de suprimentos dava só 1 de cada recurso logo após abrir o jogo","th":"• X-mas Event Island เปิดวันที่ 7 ธันวาคม เวลา 10:00 (EET) เป็นเวลา 7 วัน: ตกและรวมของขวัญ มอบให้ซานต้า ไต่อันดับ และรับ Candy Cane Bobber\n• บอสให้เพชร 100-200 เม็ดต่อชัยชนะ (บอสที่ยากกว่าให้มากกว่า) ชนะโดยไม่ใช้ต่อสู้อัตโนมัติหรือผลลัพธ์ทันทีได้เพชร x3 และหน้าต่างชัยชนะแสดงรางวัลทั้งหมดที่ได้รับ\n• ต่อสู้อัตโนมัติและผลลัพธ์ทันทีสร้างความเสียหายน้อยกว่าการต่อสู้ด้วยมือ 25%\n• การต่อสู้เพิ่มเติมในการเผชิญหน้าบอสเดียวกันใช้ 5% ของราคาการเดินเรือของบอส (การต่อสู้ครั้งแรกฟรี)\n• Maelstrom Sovereign ให้รางวัลบอสทั่วไปด้วย: แผนที่สมบัติ เศษชิ้นส่วนระดับ 3 และเหรียญ\n• ท่าเรือแสดง HP ความเสียหาย ความเสี่ยง และระดับตัวเรือที่ต้องการของบอส พร้อมค่าสถานะเรือฟริเกตของคุณ อัปเกรดทุกชิ้นส่วนของเรือฟริเกตได้พร้อมกัน\n• สร้างเรือฟริเกตถูกลงมาก การซ่อมใช้เศษเหล็ก 50,000 พลังงาน 50,000 และ 3% ของไข่มุกดำจากเพรสทีจที่ดีที่สุด\n• โซนห้วงลึก 6-10: เรือดำน้ำแต่ละลำเป็นหน่วยอัตโนมัติของโซนนั้นแล้ว และโซน 6, 8 และ 10 ปลดล็อกที่เก็บปลาใหม่\n• อารยธรรมโบราณ: จุดแดงที่ปุ่มเมนู หน้าต่าง \"เสร็จสิ้นขณะที่คุณไม่อยู่\" และ Lv x/max ในทุกการอัปเกรด\n• หน้าต่างยินดีต้อนรับกลับรวมผลลัพธ์ออฟไลน์ทั้งหมดไว้ในรายงานเดียว\n• โบนัสเพชรของห้องบัลลังก์ใช้กับเพชรทั้งหมดแล้ว รวมถึงการซื้อและการขาย Mythic\n• โซนอัตโนมัติแสดงการแบ่งการผลิต (100% หรือ 50% / 50%)\n• แก้ไข: โฆษณาแบบมีรางวัลอาจใช้งานไม่ได้ต่อไปหลังจากตรวจสอบความยินยอมล้มเหลว\n• แก้ไข: ขบวนเสบียงให้ทรัพยากรแต่ละอย่างเพียง 1 ทันทีหลังเปิดเกม","tr":"• X-mas Event Island 7 Aralık saat 10:00'da (EET) 7 günlüğüne açılıyor: hediyeleri yakala ve birleştir, Noel Baba'ya ver, sıralamada yüksel ve Candy Cane Bobber kazan\n• Patronlar zafer başına 100-200 Elmas verir (zor olanlar daha fazla), Otomatik Savaş veya Anında Sonuç kullanmadan kazanılan zaferler x3 Elmas verir ve Zafer penceresi aldığın her şeyi gösterir\n• Otomatik Savaş ve Anında Sonuç, elle yapılan savaştan %25 daha az hasar verir\n• Aynı patron karşılaşmasındaki ek savaşlar, patronun Navigasyon fiyatının %5'ine mal olur (ilk savaş ücretsiz)\n• Maelstrom Sovereign de ortak patron ödülünü verir: Hazine Haritaları, 3. Seviye Parça ve altın\n• Liman, patronların HP, hasar, risk ve gereken Gövde seviyesini ve Fırkateyn istatistiklerini gösterir; tüm Fırkateyn parçaları aynı anda yükseltilebilir\n• Fırkateyn inşa etmek çok daha ucuz; onarım 50.000 Hurda, 50.000 Enerji ve en iyi prestij Siyah İncilerinin %3'üne mal olur\n• Uçurum bölgeleri 6-10: her denizaltı artık kendi bölgesinin otomasyon birimi ve 6, 8 ve 10. bölgeler yeni Balık Deposu açar\n• Antik Uygarlık: menü düğmesinde kırmızı nokta, \"Sen yokken tamamlandı\" penceresi ve her yükseltmede Sv x/maks\n• Tekrar Hoş Geldin penceresi tüm çevrimdışı sonuçları tek bir raporda toplar\n• Taht Odası Elmas bonusu artık satın alımlar ve Mythic satışları dahil tüm Elmaslara uygulanır\n• Otomasyon bölgeleri üretimin nasıl bölündüğünü gösterir (%100 veya %50 / %50)\n• Düzeltildi: ödüllü reklamlar başarısız bir onay kontrolünden sonra kullanılamaz kalabiliyordu\n• Düzeltildi: İkmal Konvoyu oyunu açtıktan hemen sonra her kaynaktan yalnızca 1 veriyordu","vi":"• X-mas Event Island mở vào 10:00 (EET) ngày 7 tháng 12 trong 7 ngày: câu và ghép quà, tặng cho Ông già Noel, leo bảng xếp hạng và nhận Candy Cane Bobber\n• Trùm cho 100-200 Kim cương mỗi trận thắng (trùm khó hơn cho nhiều hơn), x3 Kim cương khi thắng mà không dùng Đánh tự động hay Kết quả tức thì, và cửa sổ Chiến thắng hiển thị mọi phần thưởng nhận được\n• Đánh tự động và Kết quả tức thì gây ít hơn 25% sát thương so với đánh thủ công\n• Các trận thêm trong cùng một lần chạm trán trùm tốn 5% giá Điều hướng của trùm (trận đầu miễn phí)\n• Maelstrom Sovereign cũng cho phần thưởng trùm thông thường: Bản đồ kho báu, một Mảnh cấp 3 và xu\n• Bến cảng hiển thị HP, sát thương, rủi ro và cấp Thân tàu yêu cầu của trùm cùng chỉ số Tàu chiến của bạn; mọi bộ phận Tàu chiến có thể nâng cấp cùng lúc\n• Đóng Tàu chiến rẻ hơn nhiều; sửa chữa tốn 50.000 Phế liệu, 50.000 Năng lượng và 3% Ngọc trai đen prestige tốt nhất của bạn\n• Vùng Vực thẳm 6-10: mỗi tàu ngầm giờ là đơn vị tự động hóa của vùng đó, và vùng 6, 8, 10 mở khóa Kho cá mới\n• Nền văn minh cổ: chấm đỏ trên nút menu, cửa sổ \"Hoàn thành khi bạn vắng mặt\" và Lv x/max ở mỗi nâng cấp\n• Cửa sổ Chào mừng trở lại gộp mọi kết quả ngoại tuyến vào một báo cáo\n• Thưởng Kim cương của Phòng Ngai vàng giờ áp dụng cho mọi Kim cương, kể cả mua hàng và bán Mythic\n• Các vùng tự động hóa hiển thị cách chia sản lượng (100% hoặc 50% / 50%)\n• Đã sửa: quảng cáo có thưởng có thể không khả dụng sau khi kiểm tra đồng ý thất bại\n• Đã sửa: Đoàn tiếp tế chỉ cho 1 mỗi loại tài nguyên ngay sau khi mở trò chơi","zh-CN":"• X-mas Event Island 将于12月7日10:00(EET)开放7天:钓起并合成礼物,送给圣诞老人,冲击排行榜,赢取 Candy Cane Bobber\n• Boss 每次胜利给予100-200钻石(越难越多),不使用自动战斗或即时结果的胜利可获得3倍钻石,胜利弹窗会显示所有获得的奖励\n• 自动战斗和即时结果造成的伤害比手动战斗少25%\n• 同一次 Boss 遭遇中的额外战斗需消耗该 Boss 导航价格的5%(第一场战斗免费)\n• Maelstrom Sovereign 也会给予普通 Boss 奖励:藏宝图、三级碎片和金币\n• 港口显示 Boss 的生命值、伤害、风险和所需船体等级,以及你的护卫舰属性;护卫舰的所有部件可同时升级\n• 护卫舰建造费用大幅降低;维修需要50,000废料、50,000能量和最佳转生黑珍珠的3%\n• 深渊区域6-10:每艘潜艇现在都是该区域的自动化单位,区域6、8和10解锁新的鱼类仓储\n• 古代文明:菜单按钮上的红点、“离开期间已完成”弹窗,以及每项升级的 Lv x/max\n• 欢迎回来窗口将所有离线结果汇总到一份报告中\n• 王座厅钻石加成现在适用于所有钻石,包括购买和 Mythic 出售\n• 自动化区域显示产量分配(100% 或 50% / 50%)\n• 已修复:同意检查失败后奖励广告可能一直不可用\n• 已修复:刚打开游戏时补给车队每种资源只给1个","zh-TW":"• X-mas Event Island 將於12月7日10:00(EET)開放7天:釣起並合成禮物,送給聖誕老人,衝上排行榜,贏得 Candy Cane Bobber\n• Boss 每次勝利給予100-200鑽石(越難越多),不使用自動戰鬥或即時結果的勝利可獲得3倍鑽石,勝利彈窗會顯示所有獲得的獎勵\n• 自動戰鬥和即時結果造成的傷害比手動戰鬥少25%\n• 同一次 Boss 遭遇中的額外戰鬥需消耗該 Boss 導航價格的5%(第一場戰鬥免費)\n• Maelstrom Sovereign 也會給予一般 Boss 獎勵:藏寶圖、三級碎片和金幣\n• 港口顯示 Boss 的生命值、傷害、風險和所需船體等級,以及你的護衛艦屬性;護衛艦的所有部件可同時升級\n• 護衛艦建造費用大幅降低;維修需要50,000廢料、50,000能量和最佳轉生黑珍珠的3%\n• 深淵區域6-10:每艘潛艇現在都是該區域的自動化單位,區域6、8和10解鎖新的魚類倉儲\n• 古代文明:選單按鈕上的紅點、「離開期間已完成」彈窗,以及每項升級的 Lv x/max\n• 歡迎回來視窗將所有離線結果彙整成一份報告\n• 王座廳鑽石加成現在適用於所有鑽石,包括購買和 Mythic 出售\n• 自動化區域顯示產量分配(100% 或 50% / 50%)\n• 已修復:同意檢查失敗後獎勵廣告可能一直無法使用\n• 已修復:剛開啟遊戲時補給車隊每種資源只給1個"} },
  { build: 693, date: "2026-11-27", texts: {"en":"• Boss fights: choose Tap or Joystick ship control in Harbor > Frigate\n• Boss fights: new Instant Result button shows a simulated Auto Fight result at once\n• Guild Orders: stats are shown also between orders\n• Guild Orders: the tracker shows the zones of each fish\n• Ancient Civilization: Food income x3, Scrap, Fibre and Energy x1.5\n• Ancient Civilization: Recycler upgrades are 3x stronger\n• Boss fights: smoother performance","et":"• Bossivõitlused: Sadam > Fregatt all saab valida laeva juhtimise Puudutus või Juhtkang\n• Bossivõitlused: uus Kiirtulemus nupp näitab simuleeritud automaatvõitluse tulemust kohe\n• Gildi tellimused: statistika on näha ka tellimuste vahel\n• Gildi tellimused: jälgija näitab iga kala tsoone\n• Iidne tsivilisatsioon: Toidu tulu x3, Vanaraud, Kiud ja Energia x1,5\n• Iidne tsivilisatsioon: Taaskäitleja uuendused on 3x tugevamad\n• Bossivõitlused: sujuvam jõudlus","de":"• Bosskämpfe: Wähle unter Hafen > Fregatte die Schiffssteuerung Tippen oder Joystick\n• Bosskämpfe: Der neue Knopf Sofortergebnis zeigt sofort das Ergebnis eines simulierten Auto-Kampfes\n• Gildenorden: Statistiken werden auch zwischen den Aufträgen angezeigt\n• Gildenorden: Der Tracker zeigt die Zonen jedes Fisches\n• Antike Zivilisation: Nahrung-Ertrag x3, Schrott, Fasern und Energie x1,5\n• Antike Zivilisation: Recycler-Verbesserungen sind 3x stärker\n• Bosskämpfe: flüssigere Leistung","el":"• Μάχες με boss: διάλεξε χειρισμό πλοίου Άγγιγμα ή Μοχλός στο Λιμάνι > Φρεγάτα\n• Μάχες με boss: το νέο κουμπί Άμεσο αποτέλεσμα δείχνει αμέσως το αποτέλεσμα μιας προσομοιωμένης αυτόματης μάχης\n• Συντεχνιακές Διαταγές: τα στατιστικά εμφανίζονται και ανάμεσα στις διαταγές\n• Συντεχνιακές Διαταγές: ο ιχνηλάτης δείχνει τις ζώνες κάθε ψαριού\n• Αρχαίος πολιτισμός: έσοδα Τροφής x3, Μέταλλο, Ίνες και Ενέργεια x1,5\n• Αρχαίος πολιτισμός: οι αναβαθμίσεις του Ανακυκλωτή είναι 3x ισχυρότερες\n• Μάχες με boss: πιο ομαλή απόδοση","es":"• Combates contra jefes: elige el control del barco Toque o Joystick en Puerto > Fragata\n• Combates contra jefes: el nuevo botón Resultado inmediato muestra al instante el resultado de un combate automático simulado\n• Órdenes del gremio: las estadísticas se muestran también entre órdenes\n• Órdenes del gremio: el rastreador muestra las zonas de cada pez\n• Civilización antigua: ingresos de Comida x3, Chatarra, Fibra y Energía x1,5\n• Civilización antigua: las mejoras del Reciclador son 3 veces más fuertes\n• Combates contra jefes: rendimiento más fluido","fr":"• Combats de boss : choisis le contrôle du navire Toucher ou Joystick dans Port > Frégate\n• Combats de boss : le nouveau bouton Résultat instantané affiche aussitôt le résultat d'un combat auto simulé\n• Ordres de guilde : les statistiques s'affichent aussi entre les ordres\n• Ordres de guilde : le suivi affiche les zones de chaque poisson\n• Civilisation antique : revenus de Nourriture x3, Ferraille, Fibres et Énergie x1,5\n• Civilisation antique : les améliorations du Recycleur sont 3 fois plus fortes\n• Combats de boss : performances plus fluides","id":"• Pertarungan bos: pilih kendali kapal Ketuk atau Joystick di Pelabuhan > Fregat\n• Pertarungan bos: tombol baru Hasil Instan langsung menampilkan hasil pertarungan otomatis yang disimulasikan\n• Perintah Serikat: statistik juga ditampilkan di antara perintah\n• Perintah Serikat: pelacak menampilkan zona setiap ikan\n• Peradaban kuno: pendapatan Makanan x3, Besi Tua, Serat, dan Energi x1,5\n• Peradaban kuno: peningkatan Pendaur Ulang 3x lebih kuat\n• Pertarungan bos: performa lebih lancar","it":"• Battaglie con i boss: scegli i comandi nave Tocco o Joystick in Porto > Fregata\n• Battaglie con i boss: il nuovo pulsante Risultato istantaneo mostra subito il risultato di una battaglia automatica simulata\n• Ordini di gilda: le statistiche sono mostrate anche tra un ordine e l'altro\n• Ordini di gilda: il tracker mostra le zone di ogni pesce\n• Civiltà antica: entrate di Cibo x3, Rottami, Fibre ed Energia x1,5\n• Civiltà antica: i potenziamenti del Riciclatore sono 3 volte più forti\n• Battaglie con i boss: prestazioni più fluide","ja":"• ボス戦：港 > フリゲートで操船モードをタップまたはジョイスティックから選べます\n• ボス戦：新しい「即時結果」ボタンで、シミュレートされたオート戦闘の結果をすぐに表示\n• ギルドオーダー：オーダーの合間にも統計が表示されます\n• ギルドオーダー：トラッカーに各魚のゾーンが表示されます\n• 古代文明：食料の収入x3、スクラップ・繊維・エネルギーx1.5\n• 古代文明：リサイクラーの強化が3倍強力に\n• ボス戦：動作がより滑らかに","ko":"• 보스 전투: 항구 > 프리깃에서 함선 조작을 터치 또는 조이스틱으로 선택\n• 보스 전투: 새 즉시 결과 버튼으로 시뮬레이션된 자동 전투 결과를 바로 확인\n• 길드 명령: 명령 사이에도 통계가 표시됩니다\n• 길드 명령: 추적기에 각 물고기의 구역이 표시됩니다\n• 고대 문명: 식량 수입 x3, 고철·섬유·에너지 x1.5\n• 고대 문명: 재활용기 업그레이드가 3배 강해졌습니다\n• 보스 전투: 더 부드러운 성능","nl":"• Baasgevechten: kies scheepsbesturing Tikken of Joystick in Haven > Fregat\n• Baasgevechten: de nieuwe knop Direct resultaat toont meteen de uitkomst van een gesimuleerd automatisch gevecht\n• Gilde bestellingen: statistieken worden ook tussen bestellingen getoond\n• Gilde bestellingen: de tracker toont de zones van elke vis\n• Oude beschaving: Voedsel-inkomen x3, Schroot, Vezels en Energie x1,5\n• Oude beschaving: Recycler-upgrades zijn 3x sterker\n• Baasgevechten: soepelere prestaties","pl":"• Walki z bossami: wybierz sterowanie statkiem Dotyk lub Dżojstik w Port > Fregata\n• Walki z bossami: nowy przycisk Natychmiastowy wynik od razu pokazuje wynik symulowanej walki automatycznej\n• Rozkazy Gildii: statystyki są widoczne także między rozkazami\n• Rozkazy Gildii: tracker pokazuje strefy każdej ryby\n• Starożytna cywilizacja: dochód z Żywności x3, Złom, Włókno i Energia x1,5\n• Starożytna cywilizacja: ulepszenia Recyklera są 3x silniejsze\n• Walki z bossami: płynniejsze działanie","pt-BR":"• Lutas contra chefes: escolha o controle do navio Toque ou Joystick em Porto > Fragata\n• Lutas contra chefes: o novo botão Resultado instantâneo mostra na hora o resultado de uma luta automática simulada\n• Ordens de Guilda: as estatísticas aparecem também entre as ordens\n• Ordens de Guilda: o rastreador mostra as zonas de cada peixe\n• Civilização antiga: renda de Comida x3, Sucata, Fibra e Energia x1,5\n• Civilização antiga: as melhorias do Reciclador estão 3x mais fortes\n• Lutas contra chefes: desempenho mais suave","th":"• ต่อสู้กับบอส: เลือกการควบคุมเรือแบบแตะหรือจอยสติ๊กได้ที่ ท่าเรือ > เรือฟริเกต\n• ต่อสู้กับบอส: ปุ่มใหม่ ผลทันที แสดงผลการต่อสู้อัตโนมัติจำลองได้ทันที\n• คำสั่งกิลด์: แสดงสถิติแม้ในช่วงระหว่างคำสั่ง\n• คำสั่งกิลด์: ตัวติดตามแสดงโซนของปลาแต่ละตัว\n• อารยธรรมโบราณ: รายได้อาหาร x3, เศษโลหะ เส้นใย และพลังงาน x1.5\n• อารยธรรมโบราณ: การอัปเกรดเครื่องรีไซเคิลแรงขึ้น 3 เท่า\n• ต่อสู้กับบอส: ประสิทธิภาพลื่นไหลขึ้น","tr":"• Boss savaşları: Liman > Fırkateyn bölümünde Dokun veya Kumanda gemi kontrolünü seç\n• Boss savaşları: yeni Anında Sonuç düğmesi simüle edilmiş otomatik savaşın sonucunu hemen gösterir\n• Lonca Emirleri: istatistikler emirler arasında da gösterilir\n• Lonca Emirleri: takipçi her balığın bölgelerini gösterir\n• Antik medeniyet: Yiyecek geliri x3, Hurda, Lif ve Enerji x1,5\n• Antik medeniyet: Geri Dönüştürücü geliştirmeleri 3 kat daha güçlü\n• Boss savaşları: daha akıcı performans","vi":"• Đánh trùm: chọn điều khiển tàu Chạm hoặc Cần điều khiển trong Bến cảng > Khinh hạm\n• Đánh trùm: nút mới Kết quả tức thì hiển thị ngay kết quả của trận chiến đấu tự động mô phỏng\n• Đơn đặt hàng bang hội: thống kê cũng hiển thị giữa các đơn\n• Đơn đặt hàng bang hội: bảng theo dõi hiển thị khu vực của từng loài cá\n• Nền văn minh cổ đại: thu nhập Thức ăn x3, Phế liệu, Sợi và Năng lượng x1,5\n• Nền văn minh cổ đại: nâng cấp Máy tái chế mạnh gấp 3 lần\n• Đánh trùm: hiệu năng mượt mà hơn","zh-CN":"• 首领战：可在 港口 > 护卫舰 中选择 点击 或 摇杆 舰船操控\n• 首领战：新的“即时结果”按钮会立即显示模拟自动战斗的结果\n• 行会命令：命令之间也会显示统计\n• 行会命令：追踪器会显示每种鱼的区域\n• 远古文明：食物收入x3，废料、纤维和能量x1.5\n• 远古文明：回收机升级效果增强3倍\n• 首领战：运行更流畅","zh-TW":"• 首領戰：可在 港口 > 護衛艦 中選擇 點按 或 搖桿 艦船操控\n• 首領戰：新的「即時結果」按鈕會立即顯示模擬自動戰鬥的結果\n• 行會命令：命令之間也會顯示統計\n• 行會命令：追蹤器會顯示每種魚的區域\n• 遠古文明：食物收入x3，廢料、纖維和能量x1.5\n• 遠古文明：回收機升級效果增強3倍\n• 首領戰：運行更流暢"} },
  { build: 686, date: "2026-11-26", texts: {"en":"• Fixed: offline catch-up with nearly full fish storage now reduces only fish; trash, plants and cavern crystals (Scrap, Fibre, Energy) are no longer cut by fish storage\n• Frigate Sails texts are now translated into all languages\n• Fixed: 5s/10s/20s/30s/60s are shown as seconds in every language\n• Statistics: Ancient Civilization rebuild percent is shown under Game Completion","et":"• Parandatud: peaaegu täis kalahoidla korral vähendab offline-tulu nüüd ainult kalu; kalahoidla ei vähenda enam prügi, taimi ega koopakristalle (Scrap, Fibre, Energy)\n• Frigate Sails tekstid on nüüd tõlgitud kõikidesse keeltesse\n• Parandatud: 5s/10s/20s/30s/60s on igas keeles sekundid\n• Statistika: Iidse tsivilisatsiooni taastamise protsent on näha Mängu lõpetamise all","de":"• Behoben: Bei fast vollem Fischlager kürzt der Offline-Ertrag jetzt nur noch Fische; Müll, Pflanzen und Höhlenkristalle (Scrap, Fibre, Energy) werden nicht mehr durch das Fischlager gekürzt\n• Die Texte zu Frigate Sails sind jetzt in alle Sprachen übersetzt\n• Behoben: 5s/10s/20s/30s/60s werden in jeder Sprache als Sekunden angezeigt\n• Statistiken: Der Wiederaufbau-Prozentsatz der antiken Zivilisation wird unter Spielabschluss angezeigt","el":"• Διορθώθηκε: με σχεδόν γεμάτη αποθήκη ψαριών, τα offline κέρδη μειώνουν πλέον μόνο τα ψάρια· τα σκουπίδια, τα φυτά και οι κρύσταλλοι σπηλιάς (Scrap, Fibre, Energy) δεν περιορίζονται πια από την αποθήκη ψαριών\n• Τα κείμενα του Frigate Sails μεταφράστηκαν σε όλες τις γλώσσες\n• Διορθώθηκε: τα 5s/10s/20s/30s/60s εμφανίζονται ως δευτερόλεπτα σε κάθε γλώσσα\n• Στατιστικά: το ποσοστό ανοικοδόμησης του αρχαίου πολιτισμού εμφανίζεται κάτω από την Ολοκλήρωση παιχνιδιού","es":"• Corregido: con el almacén de peces casi lleno, las ganancias offline ahora solo reducen los peces; la basura, las plantas y los cristales de caverna (Scrap, Fibre, Energy) ya no se recortan por el almacén de peces\n• Los textos de Frigate Sails ya están traducidos a todos los idiomas\n• Corregido: 5s/10s/20s/30s/60s se muestran como segundos en todos los idiomas\n• Estadísticas: el porcentaje de reconstrucción de la civilización antigua aparece bajo Finalización del juego","fr":"• Corrigé : avec un stockage de poissons presque plein, les gains hors ligne ne réduisent plus que les poissons ; les déchets, les plantes et les cristaux de caverne (Scrap, Fibre, Energy) ne sont plus limités par le stockage de poissons\n• Les textes de Frigate Sails sont désormais traduits dans toutes les langues\n• Corrigé : 5s/10s/20s/30s/60s s'affichent en secondes dans toutes les langues\n• Statistiques : le pourcentage de reconstruction de la civilisation antique s'affiche sous Fin du jeu","id":"• Diperbaiki: saat penyimpanan ikan hampir penuh, hasil offline kini hanya mengurangi ikan; sampah, tanaman, dan kristal gua (Scrap, Fibre, Energy) tidak lagi dipotong oleh penyimpanan ikan\n• Teks Frigate Sails kini diterjemahkan ke semua bahasa\n• Diperbaiki: 5s/10s/20s/30s/60s ditampilkan sebagai detik di semua bahasa\n• Statistik: persentase pembangunan kembali peradaban kuno ditampilkan di bawah Penyelesaian Permainan","it":"• Corretto: con il magazzino dei pesci quasi pieno, i guadagni offline ora riducono solo i pesci; rifiuti, piante e cristalli di caverna (Scrap, Fibre, Energy) non vengono più tagliati dal magazzino dei pesci\n• I testi di Frigate Sails sono ora tradotti in tutte le lingue\n• Corretto: 5s/10s/20s/30s/60s sono mostrati come secondi in ogni lingua\n• Statistiche: la percentuale di ricostruzione della civiltà antica è mostrata sotto Completamento del gioco","ja":"• 修正：魚のストレージがほぼ満杯のとき、オフライン収益で減るのは魚だけになりました。ゴミ、植物、洞窟の結晶（Scrap、Fibre、Energy）は魚のストレージによって減らなくなりました\n• Frigate Sailsのテキストが全言語に翻訳されました\n• 修正：5s/10s/20s/30s/60sがすべての言語で秒として表示されます\n• 統計：古代文明の再建率がゲームの完了の下に表示されます","ko":"• 수정: 물고기 저장소가 거의 가득 찼을 때 오프라인 수익은 이제 물고기만 줄입니다. 쓰레기, 식물, 동굴 수정(Scrap, Fibre, Energy)은 더 이상 물고기 저장소 때문에 줄지 않습니다\n• Frigate Sails 텍스트가 모든 언어로 번역되었습니다\n• 수정: 5s/10s/20s/30s/60s가 모든 언어에서 초로 표시됩니다\n• 통계: 고대 문명 재건 비율이 게임 완료 아래에 표시됩니다","nl":"• Opgelost: bij een bijna volle visopslag verlaagt de offline opbrengst nu alleen vis; afval, planten en grotkristallen (Scrap, Fibre, Energy) worden niet meer door de visopslag beperkt\n• De teksten van Frigate Sails zijn nu in alle talen vertaald\n• Opgelost: 5s/10s/20s/30s/60s worden in elke taal als seconden getoond\n• Statistieken: het herbouwpercentage van de oude beschaving staat onder Voltooiing van het spel","pl":"• Naprawiono: przy prawie pełnym magazynie ryb zarobki offline zmniejszają teraz tylko ryby; śmieci, rośliny i kryształy z jaskini (Scrap, Fibre, Energy) nie są już ograniczane przez magazyn ryb\n• Teksty Frigate Sails są teraz przetłumaczone na wszystkie języki\n• Naprawiono: 5s/10s/20s/30s/60s są wyświetlane jako sekundy w każdym języku\n• Statystyki: procent odbudowy starożytnej cywilizacji jest widoczny pod Ukończeniem gry","pt-BR":"• Corrigido: com o armazenamento de peixes quase cheio, os ganhos offline agora reduzem só os peixes; lixo, plantas e cristais de caverna (Scrap, Fibre, Energy) não são mais cortados pelo armazenamento de peixes\n• Os textos de Frigate Sails agora estão traduzidos em todos os idiomas\n• Corrigido: 5s/10s/20s/30s/60s aparecem como segundos em todos os idiomas\n• Estatísticas: a porcentagem de reconstrução da civilização antiga aparece abaixo de Conclusão do jogo","th":"• แก้ไข: เมื่อคลังปลาเกือบเต็ม รายได้ออฟไลน์จะลดเฉพาะปลาเท่านั้น ขยะ พืช และคริสตัลถ้ำ (Scrap, Fibre, Energy) จะไม่ถูกลดเพราะคลังปลาอีกต่อไป\n• ข้อความของ Frigate Sails แปลครบทุกภาษาแล้ว\n• แก้ไข: 5s/10s/20s/30s/60s แสดงเป็นวินาทีในทุกภาษา\n• สถิติ: เปอร์เซ็นต์การฟื้นฟูอารยธรรมโบราณแสดงอยู่ใต้จบเกม","tr":"• Düzeltildi: balık deposu neredeyse doluyken çevrimdışı kazanç artık yalnızca balıkları azaltıyor; çöp, bitki ve mağara kristalleri (Scrap, Fibre, Energy) artık balık deposu yüzünden azalmıyor\n• Frigate Sails metinleri artık tüm dillere çevrildi\n• Düzeltildi: 5s/10s/20s/30s/60s her dilde saniye olarak gösteriliyor\n• İstatistikler: antik medeniyetin yeniden inşa yüzdesi Oyunun Tamamlanması'nın altında gösteriliyor","vi":"• Đã sửa: khi kho cá gần đầy, thu nhập offline giờ chỉ giảm cá; rác, cây và pha lê hang động (Scrap, Fibre, Energy) không còn bị kho cá cắt giảm\n• Văn bản Frigate Sails đã được dịch sang mọi ngôn ngữ\n• Đã sửa: 5s/10s/20s/30s/60s hiển thị là giây ở mọi ngôn ngữ\n• Thống kê: phần trăm tái thiết nền văn minh cổ đại hiển thị dưới Hoàn thành trò chơi","zh-CN":"• 修复：鱼类仓库接近满时，离线收益现在只减少鱼；垃圾、植物和洞穴水晶（Scrap、Fibre、Energy）不再因鱼类仓库而被削减\n• Frigate Sails 文本现已翻译为所有语言\n• 修复：5s/10s/20s/30s/60s 在所有语言中都显示为秒\n• 统计：远古文明重建百分比显示在游戏完成下方","zh-TW":"• 修正：魚類倉庫接近滿時，離線收益現在只減少魚；垃圾、植物和洞穴水晶（Scrap、Fibre、Energy）不再因魚類倉庫而被削減\n• Frigate Sails 文字現已翻譯為所有語言\n• 修正：5s/10s/20s/30s/60s 在所有語言中都顯示為秒\n• 統計：遠古文明重建百分比顯示在遊戲完成下方"} },
  { build: 685, date: "2026-11-25", texts: {"en":"• Ancient City is open: rebuild the Lost Civilization\n• Bosses released: Kraken, Maelstrom Sovereign and the Gate Angler\n• Abyss zones 6-10 open through the city's Deep Descent research, with new fish, mythics and the Spawn of Cthulhu\n• Autonomous Crew (Archaeology): after Unlock Ancient Maps the crew uses your T1 and T2 maps and opens vaults for you, also offline\n• Tribe Focus can now be stacked: every activation adds 30 minutes\n• Patience Hourglass packs in the Diamond Store after reaching the Sea zone\n• Jellyfish Collection: every Abyssal Jellyfish adds +0.01% Jellyfish coins (max +25%)","et":"• Ancient City on avatud: ehita Kadunud tsivilisatsioon uuesti üles\n• Bossid on väljas: Kraken, Maelstrom Sovereign ja Gate Angler\n• Abyssi tsoonid 6–10 avanevad linna Deep Descent research'iga, uute kalade, mythicute ja Spawn of Cthulhuga\n• Autonomous Crew (Archaeology): pärast Unlock Ancient Mapsi kasutab meeskond sinu T1 ja T2 mappe ja avab sinu eest vaulte, ka offline\n• Tribe Focust saab nüüd stackida: iga aktiveerimine lisab 30 minutit\n• Patience Hourglassi paketid Diamond Store'is pärast Sea tsooni jõudmist\n• Jellyfish Collection: iga Abyssal Jellyfish annab +0,01% Jellyfishi münte (max +25%)","de":"• Die Ancient City ist geöffnet: Baue die Verlorene Zivilisation wieder auf\n• Bosse veröffentlicht: Kraken, Maelstrom Sovereign und der Gate Angler\n• Die Abyss-Zonen 6–10 öffnen sich durch die Deep-Descent-Forschung der Stadt, mit neuen Fischen, Mythics und dem Spawn of Cthulhu\n• Autonomous Crew (Archaeology): Nach Unlock Ancient Maps nutzt die Crew deine T1- und T2-Karten und öffnet Tresore für dich, auch offline\n• Tribe Focus ist jetzt stapelbar: Jede Aktivierung fügt 30 Minuten hinzu\n• Patience-Hourglass-Pakete im Diamond Store, sobald du die Sea-Zone erreicht hast\n• Jellyfish Collection: Jede Abyssal Jellyfish gibt +0,01 % Jellyfish-Münzen (max. +25 %)","el":"• Η Ancient City άνοιξε: ξαναχτίσε τον Χαμένο Πολιτισμό\n• Κυκλοφόρησαν τα bosses: Kraken, Maelstrom Sovereign και Gate Angler\n• Οι ζώνες Abyss 6-10 ανοίγουν μέσω της έρευνας Deep Descent της πόλης, με νέα ψάρια, mythics και το Spawn of Cthulhu\n• Autonomous Crew (Archaeology): μετά το Unlock Ancient Maps το πλήρωμα χρησιμοποιεί τους χάρτες T1 και T2 και ανοίγει θησαυροφυλάκια για σένα, ακόμη και offline\n• Το Tribe Focus πλέον αθροίζεται: κάθε ενεργοποίηση προσθέτει 30 λεπτά\n• Πακέτα Patience Hourglass στο Diamond Store μόλις φτάσεις στη ζώνη Sea\n• Jellyfish Collection: κάθε Abyssal Jellyfish δίνει +0,01% νομίσματα Jellyfish (έως +25%)","es":"• La Ancient City está abierta: reconstruye la Civilización Perdida\n• Jefes disponibles: Kraken, Maelstrom Sovereign y el Gate Angler\n• Las zonas del Abyss 6-10 se abren con la investigación Deep Descent de la ciudad, con nuevos peces, míticos y el Spawn of Cthulhu\n• Autonomous Crew (Archaeology): tras Unlock Ancient Maps la tripulación usa tus mapas T1 y T2 y abre bóvedas por ti, también offline\n• Tribe Focus ahora se acumula: cada activación añade 30 minutos\n• Paquetes de Patience Hourglass en la Diamond Store tras llegar a la zona Sea\n• Jellyfish Collection: cada Abyssal Jellyfish da +0,01 % de monedas de Jellyfish (máx. +25 %)","fr":"• L'Ancient City est ouverte : reconstruis la Civilisation Perdue\n• Boss disponibles : Kraken, Maelstrom Sovereign et le Gate Angler\n• Les zones Abyss 6-10 s'ouvrent grâce à la recherche Deep Descent de la ville, avec de nouveaux poissons, des mythiques et le Spawn of Cthulhu\n• Autonomous Crew (Archaeology) : après Unlock Ancient Maps, l'équipage utilise tes cartes T1 et T2 et ouvre les coffres-forts pour toi, même hors ligne\n• Le Tribe Focus se cumule désormais : chaque activation ajoute 30 minutes\n• Packs Patience Hourglass dans le Diamond Store après avoir atteint la zone Sea\n• Jellyfish Collection : chaque Abyssal Jellyfish donne +0,01 % de pièces Jellyfish (max +25 %)","id":"• Ancient City sudah dibuka: bangun kembali Peradaban yang Hilang\n• Bos dirilis: Kraken, Maelstrom Sovereign, dan Gate Angler\n• Zona Abyss 6-10 terbuka lewat riset Deep Descent kota, dengan ikan baru, mythic, dan Spawn of Cthulhu\n• Autonomous Crew (Archaeology): setelah Unlock Ancient Maps, kru memakai peta T1 dan T2 milikmu dan membuka brankas untukmu, juga saat offline\n• Tribe Focus kini bisa ditumpuk: setiap aktivasi menambah 30 menit\n• Paket Patience Hourglass di Diamond Store setelah mencapai zona Sea\n• Jellyfish Collection: setiap Abyssal Jellyfish memberi +0,01% koin Jellyfish (maks +25%)","it":"• L'Ancient City è aperta: ricostruisci la Civiltà Perduta\n• Boss disponibili: Kraken, Maelstrom Sovereign e il Gate Angler\n• Le zone Abyss 6-10 si aprono con la ricerca Deep Descent della città, con nuovi pesci, mitici e lo Spawn of Cthulhu\n• Autonomous Crew (Archaeology): dopo Unlock Ancient Maps la ciurma usa le tue mappe T1 e T2 e apre i caveau per te, anche offline\n• Il Tribe Focus ora si accumula: ogni attivazione aggiunge 30 minuti\n• Pacchetti Patience Hourglass nel Diamond Store dopo aver raggiunto la zona Sea\n• Jellyfish Collection: ogni Abyssal Jellyfish dà +0,01% di monete Jellyfish (max +25%)","ja":"• Ancient Cityが解放：失われた文明を再建しよう\n• ボス登場：Kraken、Maelstrom Sovereign、Gate Angler\n• 街のDeep Descent研究でAbyssゾーン6〜10が解放。新しい魚、神話級アイテム、Spawn of Cthulhuが登場\n• Autonomous Crew（Archaeology）：Unlock Ancient Maps後、クルーがT1・T2の地図を使って代わりに金庫を開けます（オフラインでも）\n• Tribe Focusが重ねがけ可能に：起動するたびに30分追加\n• Seaゾーン到達後、Diamond StoreにPatience Hourglassパックが登場\n• Jellyfish Collection：Abyssal Jellyfish 1匹ごとにJellyfishコイン+0.01%（最大+25%）","ko":"• Ancient City 오픈: 잃어버린 문명을 재건하세요\n• 보스 출시: Kraken, Maelstrom Sovereign, Gate Angler\n• 도시의 Deep Descent 연구로 Abyss 6~10구역이 열리며, 새로운 물고기, 신화 아이템, Spawn of Cthulhu가 등장합니다\n• Autonomous Crew (Archaeology): Unlock Ancient Maps 이후 선원이 T1·T2 지도를 사용해 대신 금고를 엽니다(오프라인에서도)\n• Tribe Focus 중첩 가능: 활성화할 때마다 30분 추가\n• Sea 구역에 도달하면 Diamond Store에 Patience Hourglass 팩이 등장합니다\n• Jellyfish Collection: Abyssal Jellyfish 한 마리마다 Jellyfish 코인 +0.01% (최대 +25%)","nl":"• De Ancient City is open: herbouw de Verloren Beschaving\n• Bazen uitgebracht: Kraken, Maelstrom Sovereign en de Gate Angler\n• Abyss-zones 6-10 openen via het Deep Descent-onderzoek van de stad, met nieuwe vissen, mythics en de Spawn of Cthulhu\n• Autonomous Crew (Archaeology): na Unlock Ancient Maps gebruikt de bemanning je T1- en T2-kaarten en opent kluizen voor je, ook offline\n• Tribe Focus is nu stapelbaar: elke activatie voegt 30 minuten toe\n• Patience Hourglass-pakketten in de Diamond Store nadat je de Sea-zone hebt bereikt\n• Jellyfish Collection: elke Abyssal Jellyfish geeft +0,01% Jellyfish-munten (max +25%)","pl":"• Ancient City jest otwarte: odbuduj Zaginioną Cywilizację\n• Bossowie dostępni: Kraken, Maelstrom Sovereign i Gate Angler\n• Strefy Abyss 6-10 otwierają się dzięki badaniu Deep Descent w mieście, z nowymi rybami, przedmiotami mitycznymi i Spawn of Cthulhu\n• Autonomous Crew (Archaeology): po Unlock Ancient Maps załoga używa Twoich map T1 i T2 i otwiera za Ciebie skarbce, także offline\n• Tribe Focus można teraz kumulować: każda aktywacja dodaje 30 minut\n• Pakiety Patience Hourglass w Diamond Store po dotarciu do strefy Sea\n• Jellyfish Collection: każda Abyssal Jellyfish daje +0,01% monet Jellyfish (maks. +25%)","pt-BR":"• A Ancient City está aberta: reconstrua a Civilização Perdida\n• Chefes lançados: Kraken, Maelstrom Sovereign e o Gate Angler\n• As zonas do Abyss 6-10 abrem com a pesquisa Deep Descent da cidade, com novos peixes, míticos e o Spawn of Cthulhu\n• Autonomous Crew (Archaeology): depois de Unlock Ancient Maps a tripulação usa seus mapas T1 e T2 e abre cofres por você, também offline\n• Tribe Focus agora acumula: cada ativação adiciona 30 minutos\n• Pacotes de Patience Hourglass na Diamond Store depois de chegar à zona Sea\n• Jellyfish Collection: cada Abyssal Jellyfish dá +0,01% de moedas Jellyfish (máx. +25%)","th":"• Ancient City เปิดแล้ว: สร้างอารยธรรมที่สาบสูญขึ้นใหม่\n• เปิดตัวบอส: Kraken, Maelstrom Sovereign และ Gate Angler\n• โซน Abyss 6-10 เปิดผ่านงานวิจัย Deep Descent ของเมือง พร้อมปลาใหม่ ไอเท็มระดับตำนาน และ Spawn of Cthulhu\n• Autonomous Crew (Archaeology): หลังจาก Unlock Ancient Maps ลูกเรือจะใช้แผนที่ T1 และ T2 ของคุณและเปิดห้องนิรภัยแทนคุณ แม้ขณะออฟไลน์\n• Tribe Focus ซ้อนกันได้แล้ว: ทุกครั้งที่เปิดใช้งานจะเพิ่ม 30 นาที\n• แพ็ก Patience Hourglass ใน Diamond Store หลังจากไปถึงโซน Sea\n• Jellyfish Collection: Abyssal Jellyfish แต่ละตัวเพิ่มเหรียญ Jellyfish +0.01% (สูงสุด +25%)","tr":"• Ancient City açıldı: Kayıp Medeniyeti yeniden inşa et\n• Bosslar yayında: Kraken, Maelstrom Sovereign ve Gate Angler\n• Abyss bölgeleri 6-10, şehrin Deep Descent araştırmasıyla açılıyor; yeni balıklar, mitikler ve Spawn of Cthulhu ile\n• Autonomous Crew (Archaeology): Unlock Ancient Maps sonrasında mürettebat T1 ve T2 haritalarını kullanır ve kasaları senin için açar, çevrimdışıyken de\n• Tribe Focus artık birikebilir: her etkinleştirme 30 dakika ekler\n• Sea bölgesine ulaştıktan sonra Diamond Store'da Patience Hourglass paketleri\n• Jellyfish Collection: her Abyssal Jellyfish +%0,01 Jellyfish parası verir (en fazla +%25)","vi":"• Ancient City đã mở: xây dựng lại Nền văn minh đã mất\n• Ra mắt boss: Kraken, Maelstrom Sovereign và Gate Angler\n• Khu Abyss 6-10 mở qua nghiên cứu Deep Descent của thành phố, với cá mới, vật phẩm thần thoại và Spawn of Cthulhu\n• Autonomous Crew (Archaeology): sau Unlock Ancient Maps, thủy thủ đoàn dùng bản đồ T1 và T2 của bạn và mở hầm thay bạn, kể cả khi offline\n• Tribe Focus giờ có thể cộng dồn: mỗi lần kích hoạt thêm 30 phút\n• Gói Patience Hourglass trong Diamond Store sau khi đến khu Sea\n• Jellyfish Collection: mỗi Abyssal Jellyfish cộng +0,01% xu Jellyfish (tối đa +25%)","zh-CN":"• Ancient City 已开放：重建失落的文明\n• Boss 上线：Kraken、Maelstrom Sovereign 和 Gate Angler\n• 通过城市的 Deep Descent 研究开启 Abyss 第 6-10 区域，带来新鱼类、神话物品和 Spawn of Cthulhu\n• Autonomous Crew（Archaeology）：解锁 Unlock Ancient Maps 后，船员会使用你的 T1 和 T2 地图并替你打开宝库，离线时也会进行\n• Tribe Focus 现在可以叠加：每次激活增加 30 分钟\n• 抵达 Sea 区域后，Diamond Store 中会出现 Patience Hourglass 礼包\n• Jellyfish Collection：每条 Abyssal Jellyfish 增加 +0.01% Jellyfish 金币（最高 +25%）","zh-TW":"• Ancient City 已開放：重建失落的文明\n• Boss 上線：Kraken、Maelstrom Sovereign 和 Gate Angler\n• 透過城市的 Deep Descent 研究開啟 Abyss 第 6-10 區域，帶來新魚類、神話物品和 Spawn of Cthulhu\n• Autonomous Crew（Archaeology）：解鎖 Unlock Ancient Maps 後，船員會使用你的 T1 和 T2 地圖並替你打開寶庫，離線時也會進行\n• Tribe Focus 現在可以疊加：每次啟動增加 30 分鐘\n• 抵達 Sea 區域後，Diamond Store 中會出現 Patience Hourglass 禮包\n• Jellyfish Collection：每條 Abyssal Jellyfish 增加 +0.01% Jellyfish 金幣（最高 +25%）"} },
  { build: 674, date: "2026-11-19", texts: {"en":"• New community event Artist Fishermen starts 23.11: one angler can fill at most 10% of the community goal, reaching the goal unlocks the Angler's Canvas Bobber for everyone, and 0.1% personal contribution earns the new Masterpiece Bobber\n• Angler's Canvas Bobber: paint your own bobber with pro tools, pinch zoom and short share codes\n• New \"Open All Chests\" button for Sunken Treasure Chests\n• Crystal Throne Room: every level also gives +5% Diamond income from gameplay\n• Rested Waters now gives +200% automation speed and fish value for 1 hour\n• Referral codes no longer have a 7-day limit\n• Crystal Storage purchases now count toward Expand Storage missions\n• Fixed: offline progress could be lost if the game closed during the catch-up or the cloud check was slow\n• Fixed: Spectral Anchor now speeds up every Crystal Survey vessel at once\n• Fixed: Buddy Tag pets can be assigned to their own zone\n• Fixed: Depthlight Cores only drop in Abyss Descent\n• Fixed: ACI tap targets no longer spawn under the HUD; the leaderboard box can be collapsed\n• Fixed: no legendary fish during the tutorial\n• Bobber collection bonus tiers extended up to 100 bobbers\n• Text fixes and translations in all languages","et":"• Uus community event Artist Fishermen algab 23.11: üks mängija saab täita kuni 10% ühisest eesmärgist, eesmärgi täitmine avab kõigile Angler's Canvas Bobberi ja 0,1% isiklik panus annab uue Masterpiece Bobberi\n• Angler's Canvas Bobber: maali oma bobber pro tööriistade, pinch zoomi ja lühikeste jagamiskoodidega\n• Uus \"Open All Chests\" nupp Sunken Treasure Chestidele\n• Crystal Throne Room: iga level annab ka +5% mängust teenitud diamonditele\n• Rested Waters annab nüüd +200% automaatika kiirust ja kala väärtust 1 tunniks\n• Referral-koodidel pole enam 7 päeva piirangut\n• Crystal Storage ostud lähevad nüüd Expand Storage missioonides arvesse\n• Parandatud: offline progress võis kaduda, kui mäng suleti arvutuse ajal või pilvekontroll oli aeglane\n• Parandatud: Spectral Anchor kiirendab nüüd kõiki Crystal Survey laevu korraga\n• Parandatud: Buddy Tag pet'idele saab määrata oma zone'i\n• Parandatud: Depthlight Core'id tulevad ainult Abyss Descentist\n• Parandatud: ACI tap-sihtmärgid ei teki enam HUD-i alla; leaderboardi kasti saab kokku lükata\n• Parandatud: tutoriali ajal ei tule legendaarset kala\n• Bobber collectioni boonusastmed ulatuvad nüüd 100 bobberini\n• Tekstiparandused ja tõlked kõigis keeltes","de":"• Neues Community-Event Artist Fishermen startet am 23.11.: Ein Angler kann höchstens 10 % des Gemeinschaftsziels füllen, das erreichte Ziel schaltet den Angler's Canvas Bobber für alle frei, und 0,1 % persönlicher Beitrag bringt den neuen Masterpiece Bobber\n• Angler's Canvas Bobber: Male deinen eigenen Bobber mit Profi-Werkzeugen, Pinch-Zoom und kurzen Teilen-Codes\n• Neuer Button \"Open All Chests\" für Sunken Treasure Chests\n• Crystal Throne Room: Jede Stufe gibt zusätzlich +5 % Diamanten-Einnahmen aus dem Spiel\n• Rested Waters gibt jetzt 1 Stunde lang +200 % Automatisierungstempo und Fischwert\n• Empfehlungscodes haben kein 7-Tage-Limit mehr\n• Crystal-Storage-Käufe zählen jetzt für Expand-Storage-Missionen\n• Behoben: Offline-Fortschritt konnte verloren gehen, wenn das Spiel während der Berechnung geschlossen wurde oder die Cloud-Prüfung langsam war\n• Behoben: Spectral Anchor beschleunigt jetzt alle Crystal-Survey-Schiffe gleichzeitig\n• Behoben: Buddy-Tag-Haustiere können einer eigenen Zone zugewiesen werden\n• Behoben: Depthlight Cores droppen nur noch in Abyss Descent\n• Behoben: ACI-Tippziele erscheinen nicht mehr unter dem HUD; die Bestenlisten-Box lässt sich einklappen\n• Behoben: Kein legendärer Fisch während des Tutorials\n• Bonusstufen der Bobber-Sammlung reichen jetzt bis 100 Bobber\n• Textkorrekturen und Übersetzungen in allen Sprachen","el":"• Νέο community event Artist Fishermen ξεκινά στις 23.11: ένας ψαράς μπορεί να καλύψει έως 10% του κοινού στόχου, η επίτευξη του στόχου ξεκλειδώνει το Angler's Canvas Bobber για όλους και 0,1% προσωπική συμβολή δίνει το νέο Masterpiece Bobber\n• Angler's Canvas Bobber: ζωγράφισε το δικό σου bobber με επαγγελματικά εργαλεία, pinch zoom και σύντομους κωδικούς κοινοποίησης\n• Νέο κουμπί \"Open All Chests\" για τα Sunken Treasure Chests\n• Crystal Throne Room: κάθε επίπεδο δίνει επίσης +5% έσοδα Διαμαντιών από το παιχνίδι\n• Το Rested Waters δίνει τώρα +200% ταχύτητα αυτοματισμού και αξία ψαριών για 1 ώρα\n• Οι κωδικοί παραπομπής δεν έχουν πλέον όριο 7 ημερών\n• Οι αγορές Crystal Storage μετρούν πλέον για τις αποστολές Expand Storage\n• Διορθώθηκε: η offline πρόοδος μπορούσε να χαθεί αν το παιχνίδι έκλεινε κατά τον υπολογισμό ή ο έλεγχος cloud ήταν αργός\n• Διορθώθηκε: το Spectral Anchor επιταχύνει πλέον όλα τα σκάφη Crystal Survey ταυτόχρονα\n• Διορθώθηκε: τα κατοικίδια με Buddy Tag μπορούν να ανατεθούν στη δική τους ζώνη\n• Διορθώθηκε: τα Depthlight Cores πέφτουν μόνο στο Abyss Descent\n• Διορθώθηκε: οι στόχοι αφής του ACI δεν εμφανίζονται πλέον κάτω από το HUD· το πλαίσιο κατάταξης μπορεί να συμπτυχθεί\n• Διορθώθηκε: κανένα θρυλικό ψάρι κατά το tutorial\n• Τα επίπεδα μπόνους της συλλογής bobber φτάνουν πλέον έως 100 bobbers\n• Διορθώσεις κειμένων και μεταφράσεις σε όλες τις γλώσσες","es":"• El nuevo evento comunitario Artist Fishermen empieza el 23.11: un pescador puede llenar como máximo el 10 % del objetivo común, alcanzar el objetivo desbloquea el Angler's Canvas Bobber para todos y un 0,1 % de aporte personal da el nuevo Masterpiece Bobber\n• Angler's Canvas Bobber: pinta tu propio bobber con herramientas pro, zoom con dos dedos y códigos cortos para compartir\n• Nuevo botón \"Open All Chests\" para los Sunken Treasure Chests\n• Crystal Throne Room: cada nivel también da +5 % de ingresos de Diamantes del juego\n• Rested Waters ahora da +200 % de velocidad de automatización y valor de los peces durante 1 hora\n• Los códigos de referido ya no tienen límite de 7 días\n• Las compras de Crystal Storage ahora cuentan para las misiones Expand Storage\n• Corregido: el progreso offline podía perderse si el juego se cerraba durante el cálculo o la comprobación en la nube era lenta\n• Corregido: Spectral Anchor ahora acelera todos los barcos de Crystal Survey a la vez\n• Corregido: las mascotas con Buddy Tag pueden asignarse a su propia zona\n• Corregido: los Depthlight Cores solo caen en Abyss Descent\n• Corregido: los objetivos táctiles de ACI ya no aparecen bajo el HUD; el cuadro de clasificación se puede contraer\n• Corregido: no aparecen peces legendarios durante el tutorial\n• Los niveles de bonificación de la colección de bobbers llegan ahora hasta 100 bobbers\n• Correcciones de texto y traducciones en todos los idiomas","fr":"• Le nouvel événement communautaire Artist Fishermen commence le 23.11 : un pêcheur peut remplir au maximum 10 % de l'objectif commun, atteindre l'objectif débloque l'Angler's Canvas Bobber pour tous, et 0,1 % de contribution personnelle rapporte le nouveau Masterpiece Bobber\n• Angler's Canvas Bobber : peins ton propre bobber avec des outils pro, le zoom à deux doigts et des codes de partage courts\n• Nouveau bouton \"Open All Chests\" pour les Sunken Treasure Chests\n• Crystal Throne Room : chaque niveau donne aussi +5 % de revenus en Diamants issus du jeu\n• Rested Waters donne désormais +200 % de vitesse d'automatisation et de valeur des poissons pendant 1 heure\n• Les codes de parrainage n'ont plus de limite de 7 jours\n• Les achats de Crystal Storage comptent désormais pour les missions Expand Storage\n• Corrigé : la progression hors ligne pouvait être perdue si le jeu se fermait pendant le calcul ou si la vérification cloud était lente\n• Corrigé : Spectral Anchor accélère désormais tous les navires Crystal Survey en même temps\n• Corrigé : les familiers avec Buddy Tag peuvent être assignés à leur propre zone\n• Corrigé : les Depthlight Cores ne tombent plus qu'en Abyss Descent\n• Corrigé : les cibles tactiles de l'ACI n'apparaissent plus sous le HUD ; le cadre du classement peut être réduit\n• Corrigé : aucun poisson légendaire pendant le tutoriel\n• Les paliers bonus de la collection de bobbers vont désormais jusqu'à 100 bobbers\n• Corrections de textes et traductions dans toutes les langues","id":"• Event komunitas baru Artist Fishermen dimulai 23.11: satu pemancing bisa mengisi paling banyak 10% target bersama, mencapai target membuka Angler's Canvas Bobber untuk semua, dan kontribusi pribadi 0,1% memberi Masterpiece Bobber baru\n• Angler's Canvas Bobber: lukis bobber sendiri dengan alat pro, zoom dua jari, dan kode bagikan yang pendek\n• Tombol baru \"Open All Chests\" untuk Sunken Treasure Chests\n• Crystal Throne Room: setiap level juga memberi +5% pendapatan Berlian dari permainan\n• Rested Waters kini memberi +200% kecepatan otomasi dan nilai ikan selama 1 jam\n• Kode referral tidak lagi punya batas 7 hari\n• Pembelian Crystal Storage kini dihitung untuk misi Expand Storage\n• Diperbaiki: progres offline bisa hilang jika game ditutup saat perhitungan atau pengecekan cloud lambat\n• Diperbaiki: Spectral Anchor kini mempercepat semua kapal Crystal Survey sekaligus\n• Diperbaiki: pet dengan Buddy Tag bisa ditugaskan ke zona sendiri\n• Diperbaiki: Depthlight Core hanya jatuh di Abyss Descent\n• Diperbaiki: target ketuk ACI tidak lagi muncul di bawah HUD; kotak papan peringkat bisa diciutkan\n• Diperbaiki: tidak ada ikan legendaris selama tutorial\n• Tingkat bonus koleksi bobber kini mencapai 100 bobber\n• Perbaikan teks dan terjemahan di semua bahasa","it":"• Il nuovo evento comunitario Artist Fishermen inizia il 23.11: un pescatore può riempire al massimo il 10% dell'obiettivo comune, raggiungere l'obiettivo sblocca l'Angler's Canvas Bobber per tutti e lo 0,1% di contributo personale dà il nuovo Masterpiece Bobber\n• Angler's Canvas Bobber: dipingi il tuo bobber con strumenti pro, zoom a due dita e codici di condivisione brevi\n• Nuovo pulsante \"Open All Chests\" per i Sunken Treasure Chests\n• Crystal Throne Room: ogni livello dà anche +5% di entrate in Diamanti dal gioco\n• Rested Waters ora dà +200% di velocità dell'automazione e valore dei pesci per 1 ora\n• I codici referral non hanno più il limite di 7 giorni\n• Gli acquisti di Crystal Storage ora contano per le missioni Expand Storage\n• Corretto: i progressi offline potevano andare persi se il gioco si chiudeva durante il calcolo o il controllo cloud era lento\n• Corretto: Spectral Anchor ora accelera tutte le navi Crystal Survey contemporaneamente\n• Corretto: i pet con Buddy Tag possono essere assegnati a una propria zona\n• Corretto: i Depthlight Core cadono solo in Abyss Descent\n• Corretto: i bersagli tattili dell'ACI non compaiono più sotto l'HUD; il riquadro della classifica si può comprimere\n• Corretto: nessun pesce leggendario durante il tutorial\n• I livelli bonus della collezione di bobber arrivano ora fino a 100 bobber\n• Correzioni dei testi e traduzioni in tutte le lingue","ja":"• 新しいコミュニティイベント「Artist Fishermen」が23.11に開始：1人が埋められるのは共同目標の最大10%、目標達成で全員にAngler's Canvas Bobberが解放され、個人貢献0.1%で新しいMasterpiece Bobberを獲得\n• Angler's Canvas Bobber：プロ用ツール、ピンチズーム、短い共有コードで自分だけのボバーを描けます\n• Sunken Treasure Chests用の新しい「Open All Chests」ボタン\n• Crystal Throne Room：各レベルでゲームプレイのダイヤ収入も+5%\n• Rested Watersが1時間、自動化速度と魚の価値+200%になりました\n• 紹介コードの7日間制限を撤廃\n• Crystal Storageの購入がExpand Storageミッションにカウントされるようになりました\n• 修正：計算中にゲームが閉じた場合やクラウド確認が遅い場合にオフライン進行が失われることがある問題\n• 修正：Spectral AnchorがすべてのCrystal Survey船を同時に加速するように\n• 修正：Buddy Tagのペットを専用のゾーンに割り当てられるように\n• 修正：Depthlight CoreはAbyss Descentでのみドロップ\n• 修正：ACIのタップ目標がHUDの下に出なくなりました。ランキング枠は折りたためます\n• 修正：チュートリアル中に伝説の魚が出なくなりました\n• ボバーコレクションのボーナス段階が100個まで拡張\n• 全言語のテキスト修正と翻訳","ko":"• 새 커뮤니티 이벤트 Artist Fishermen이 23.11에 시작: 한 명의 낚시꾼은 공동 목표의 최대 10%까지 채울 수 있고, 목표 달성 시 모두에게 Angler's Canvas Bobber가 해금되며, 개인 기여 0.1%로 새 Masterpiece Bobber를 획득\n• Angler's Canvas Bobber: 프로 도구, 핀치 줌, 짧은 공유 코드로 나만의 보버를 그리세요\n• Sunken Treasure Chests용 새 \"Open All Chests\" 버튼\n• Crystal Throne Room: 레벨마다 게임 플레이 다이아몬드 수입 +5% 추가\n• Rested Waters가 이제 1시간 동안 자동화 속도와 물고기 가치 +200%를 제공\n• 추천 코드의 7일 제한이 사라졌습니다\n• Crystal Storage 구매가 이제 Expand Storage 미션에 반영됩니다\n• 수정: 계산 중 게임이 닫히거나 클라우드 확인이 느릴 때 오프라인 진행이 사라질 수 있던 문제\n• 수정: Spectral Anchor가 이제 모든 Crystal Survey 선박을 동시에 가속\n• 수정: Buddy Tag 펫을 자체 구역에 배치할 수 있음\n• 수정: Depthlight Core는 Abyss Descent에서만 드롭\n• 수정: ACI 탭 목표가 더 이상 HUD 아래에 나타나지 않음, 순위표 상자를 접을 수 있음\n• 수정: 튜토리얼 중 전설 물고기가 나오지 않음\n• 보버 컬렉션 보너스 단계가 100개까지 확장\n• 모든 언어의 텍스트 수정 및 번역","nl":"• Nieuw community-event Artist Fishermen start op 23.11: één visser kan hoogstens 10% van het gezamenlijke doel vullen, het doel halen ontgrendelt de Angler's Canvas Bobber voor iedereen, en 0,1% persoonlijke bijdrage geeft de nieuwe Masterpiece Bobber\n• Angler's Canvas Bobber: schilder je eigen bobber met pro-tools, pinch-zoom en korte deelcodes\n• Nieuwe knop \"Open All Chests\" voor Sunken Treasure Chests\n• Crystal Throne Room: elk level geeft ook +5% Diamant-inkomsten uit het spel\n• Rested Waters geeft nu 1 uur lang +200% automatiseringssnelheid en viswaarde\n• Verwijzingscodes hebben geen limiet van 7 dagen meer\n• Aankopen van Crystal Storage tellen nu mee voor Expand Storage-missies\n• Opgelost: offline voortgang kon verloren gaan als de game sloot tijdens de berekening of de cloudcontrole traag was\n• Opgelost: Spectral Anchor versnelt nu alle Crystal Survey-schepen tegelijk\n• Opgelost: huisdieren met Buddy Tag kunnen aan hun eigen zone worden toegewezen\n• Opgelost: Depthlight Cores vallen alleen nog in Abyss Descent\n• Opgelost: ACI-tikdoelen verschijnen niet meer onder de HUD; het klassementvak kan worden ingeklapt\n• Opgelost: geen legendarische vis tijdens de tutorial\n• Bonusniveaus van de bobbercollectie gaan nu tot 100 bobbers\n• Tekstverbeteringen en vertalingen in alle talen","pl":"• Nowe wydarzenie społeczności Artist Fishermen startuje 23.11: jeden wędkarz może wypełnić najwyżej 10% wspólnego celu, osiągnięcie celu odblokowuje Angler's Canvas Bobber dla wszystkich, a 0,1% osobistego wkładu daje nowy Masterpiece Bobber\n• Angler's Canvas Bobber: pomaluj własny bobber profesjonalnymi narzędziami, z powiększaniem dwoma palcami i krótkimi kodami udostępniania\n• Nowy przycisk \"Open All Chests\" dla Sunken Treasure Chests\n• Crystal Throne Room: każdy poziom daje też +5% dochodu z Diamentów z rozgrywki\n• Rested Waters daje teraz +200% szybkości automatyzacji i wartości ryb przez 1 godzinę\n• Kody polecające nie mają już limitu 7 dni\n• Zakupy Crystal Storage liczą się teraz do misji Expand Storage\n• Naprawiono: postęp offline mógł przepaść, gdy gra zamknęła się podczas obliczeń lub sprawdzanie chmury było wolne\n• Naprawiono: Spectral Anchor przyspiesza teraz wszystkie statki Crystal Survey naraz\n• Naprawiono: zwierzaki z Buddy Tag można przypisać do własnej strefy\n• Naprawiono: Depthlight Cores wypadają tylko w Abyss Descent\n• Naprawiono: cele dotykowe ACI nie pojawiają się już pod HUD; okno rankingu można zwinąć\n• Naprawiono: brak legendarnych ryb podczas samouczka\n• Progi bonusów kolekcji bobberów sięgają teraz 100 bobberów\n• Poprawki tekstów i tłumaczenia we wszystkich językach","pt-BR":"• O novo evento da comunidade Artist Fishermen começa em 23.11: um pescador pode preencher no máximo 10% da meta comum, atingir a meta desbloqueia o Angler's Canvas Bobber para todos e 0,1% de contribuição pessoal dá o novo Masterpiece Bobber\n• Angler's Canvas Bobber: pinte seu próprio bobber com ferramentas profissionais, zoom com dois dedos e códigos curtos de compartilhamento\n• Novo botão \"Open All Chests\" para os Sunken Treasure Chests\n• Crystal Throne Room: cada nível também dá +5% de renda de Diamantes do jogo\n• Rested Waters agora dá +200% de velocidade de automação e valor dos peixes por 1 hora\n• Os códigos de indicação não têm mais limite de 7 dias\n• Compras de Crystal Storage agora contam para as missões Expand Storage\n• Corrigido: o progresso offline podia ser perdido se o jogo fechasse durante o cálculo ou a verificação na nuvem fosse lenta\n• Corrigido: Spectral Anchor agora acelera todos os barcos de Crystal Survey de uma vez\n• Corrigido: pets com Buddy Tag podem ser designados para a própria zona\n• Corrigido: Depthlight Cores só caem em Abyss Descent\n• Corrigido: os alvos de toque do ACI não aparecem mais sob o HUD; o quadro do ranking pode ser recolhido\n• Corrigido: nenhum peixe lendário durante o tutorial\n• Os níveis de bônus da coleção de bobbers agora vão até 100 bobbers\n• Correções de texto e traduções em todos os idiomas","th":"• อีเวนต์ชุมชนใหม่ Artist Fishermen เริ่ม 23.11: นักตกปลาหนึ่งคนเติมเป้าหมายร่วมได้สูงสุด 10% เมื่อถึงเป้าหมายจะปลดล็อก Angler's Canvas Bobber ให้ทุกคน และการมีส่วนร่วมส่วนตัว 0.1% จะได้รับ Masterpiece Bobber ใหม่\n• Angler's Canvas Bobber: วาดทุ่นของคุณเองด้วยเครื่องมือระดับโปร ซูมสองนิ้ว และโค้ดแชร์แบบสั้น\n• ปุ่มใหม่ \"Open All Chests\" สำหรับ Sunken Treasure Chests\n• Crystal Throne Room: ทุกเลเวลให้รายได้เพชรจากการเล่นเพิ่ม +5% ด้วย\n• Rested Waters ตอนนี้ให้ความเร็วระบบอัตโนมัติและมูลค่าปลา +200% เป็นเวลา 1 ชั่วโมง\n• โค้ดแนะนำเพื่อนไม่มีขีดจำกัด 7 วันอีกต่อไป\n• การซื้อ Crystal Storage นับรวมในภารกิจ Expand Storage แล้ว\n• แก้ไข: ความคืบหน้าออฟไลน์อาจหายไปหากเกมปิดระหว่างการคำนวณหรือการตรวจสอบคลาวด์ช้า\n• แก้ไข: Spectral Anchor เร่งเรือ Crystal Survey ทุกลำพร้อมกันแล้ว\n• แก้ไข: สัตว์เลี้ยงที่มี Buddy Tag กำหนดโซนของตัวเองได้\n• แก้ไข: Depthlight Core ดรอปเฉพาะใน Abyss Descent\n• แก้ไข: เป้าหมายแตะของ ACI ไม่ปรากฏใต้ HUD อีกต่อไป และย่อกล่องกระดานผู้นำได้\n• แก้ไข: ไม่มีปลาระดับตำนานระหว่างบทสอน\n• ระดับโบนัสของคอลเลกชันทุ่นขยายถึง 100 ทุ่น\n• แก้ไขข้อความและแปลครบทุกภาษา","tr":"• Yeni topluluk etkinliği Artist Fishermen 23.11'de başlıyor: bir balıkçı ortak hedefin en fazla %10'unu doldurabilir, hedefe ulaşmak herkes için Angler's Canvas Bobber'ı açar ve %0,1 kişisel katkı yeni Masterpiece Bobber'ı kazandırır\n• Angler's Canvas Bobber: kendi bobber'ını profesyonel araçlar, iki parmakla yakınlaştırma ve kısa paylaşım kodlarıyla boya\n• Sunken Treasure Chests için yeni \"Open All Chests\" düğmesi\n• Crystal Throne Room: her seviye ayrıca oyundan +%5 Elmas geliri verir\n• Rested Waters artık 1 saat boyunca +%200 otomasyon hızı ve balık değeri verir\n• Davet kodlarının artık 7 günlük sınırı yok\n• Crystal Storage satın alımları artık Expand Storage görevlerine sayılır\n• Düzeltildi: oyun hesaplama sırasında kapanırsa veya bulut kontrolü yavaşsa çevrimdışı ilerleme kaybolabiliyordu\n• Düzeltildi: Spectral Anchor artık tüm Crystal Survey gemilerini aynı anda hızlandırır\n• Düzeltildi: Buddy Tag'li evcil hayvanlar kendi bölgelerine atanabilir\n• Düzeltildi: Depthlight Core'lar yalnızca Abyss Descent'te düşer\n• Düzeltildi: ACI dokunma hedefleri artık HUD'un altında çıkmaz; sıralama kutusu daraltılabilir\n• Düzeltildi: eğitim sırasında efsanevi balık çıkmaz\n• Bobber koleksiyonu bonus kademeleri artık 100 bobber'a kadar uzanıyor\n• Tüm dillerde metin düzeltmeleri ve çeviriler","vi":"• Sự kiện cộng đồng mới Artist Fishermen bắt đầu ngày 23.11: mỗi cần thủ chỉ đóng góp tối đa 10% mục tiêu chung, đạt mục tiêu sẽ mở khóa Angler's Canvas Bobber cho mọi người, và đóng góp cá nhân 0,1% nhận Masterpiece Bobber mới\n• Angler's Canvas Bobber: tự vẽ phao của bạn với công cụ chuyên nghiệp, phóng to bằng hai ngón và mã chia sẻ ngắn\n• Nút mới \"Open All Chests\" cho Sunken Treasure Chests\n• Crystal Throne Room: mỗi cấp còn tăng +5% thu nhập Kim cương từ lối chơi\n• Rested Waters giờ cho +200% tốc độ tự động hóa và giá trị cá trong 1 giờ\n• Mã giới thiệu không còn giới hạn 7 ngày\n• Mua Crystal Storage giờ được tính cho nhiệm vụ Expand Storage\n• Đã sửa: tiến trình offline có thể bị mất nếu trò chơi đóng khi đang tính toán hoặc kiểm tra đám mây chậm\n• Đã sửa: Spectral Anchor giờ tăng tốc tất cả tàu Crystal Survey cùng lúc\n• Đã sửa: thú cưng có Buddy Tag có thể được gán vào khu vực riêng\n• Đã sửa: Depthlight Core chỉ rơi ở Abyss Descent\n• Đã sửa: mục tiêu chạm của ACI không còn xuất hiện dưới HUD; khung bảng xếp hạng có thể thu gọn\n• Đã sửa: không có cá huyền thoại trong phần hướng dẫn\n• Các bậc thưởng bộ sưu tập phao giờ mở rộng đến 100 phao\n• Sửa văn bản và bản dịch cho mọi ngôn ngữ","zh-CN":"• 全新社区活动 Artist Fishermen 于 23.11 开始：每位钓手最多可完成共同目标的 10%，达成目标后所有人解锁 Angler's Canvas Bobber，个人贡献达到 0.1% 可获得全新 Masterpiece Bobber\n• Angler's Canvas Bobber：用专业工具、双指缩放和简短分享码绘制你自己的浮标\n• Sunken Treasure Chests 新增“Open All Chests”按钮\n• Crystal Throne Room：每个等级还会使游戏内钻石收入 +5%\n• Rested Waters 现在提供 1 小时 +200% 自动化速度和鱼类价值\n• 推荐码不再有 7 天限制\n• 购买 Crystal Storage 现在计入 Expand Storage 任务\n• 修复：计算期间游戏关闭或云端检查缓慢时，离线进度可能丢失\n• 修复：Spectral Anchor 现在同时加速所有 Crystal Survey 船只\n• 修复：带有 Buddy Tag 的宠物可以分配到自己的区域\n• 修复：Depthlight Core 只在 Abyss Descent 掉落\n• 修复：ACI 点击目标不再出现在 HUD 下方；排行榜框可以收起\n• 修复：新手教程期间不会出现传说鱼\n• 浮标收藏加成等级扩展至 100 个浮标\n• 所有语言的文本修正与翻译","zh-TW":"• 全新社群活動 Artist Fishermen 於 23.11 開始：每位釣手最多可完成共同目標的 10%，達成目標後所有人解鎖 Angler's Canvas Bobber，個人貢獻達到 0.1% 可獲得全新 Masterpiece Bobber\n• Angler's Canvas Bobber：用專業工具、雙指縮放和簡短分享碼繪製你自己的浮標\n• Sunken Treasure Chests 新增「Open All Chests」按鈕\n• Crystal Throne Room：每個等級還會使遊戲內鑽石收入 +5%\n• Rested Waters 現在提供 1 小時 +200% 自動化速度和魚類價值\n• 推薦碼不再有 7 天限制\n• 購買 Crystal Storage 現在計入 Expand Storage 任務\n• 修正：計算期間遊戲關閉或雲端檢查緩慢時，離線進度可能遺失\n• 修正：Spectral Anchor 現在同時加速所有 Crystal Survey 船隻\n• 修正：帶有 Buddy Tag 的寵物可以分配到自己的區域\n• 修正：Depthlight Core 只在 Abyss Descent 掉落\n• 修正：ACI 點擊目標不再出現在 HUD 下方；排行榜框可以收合\n• 修正：新手教學期間不會出現傳說魚\n• 浮標收藏加成等級擴展至 100 個浮標\n• 所有語言的文字修正與翻譯"} },
  { build: 656, date: "2026-11-14", texts: {"en":"• New: Crystal Vault (+2,000,000 crystal slots) unlocks when you discover the Lost Civilization\n• New: Fish a whole competition manually with the Popping Cork to earn +10% reward per cork tier (lowest tier used counts; the Cat's catches don't count)\n• New: Popping Cork buff icon on the main screen explains its bonuses\n• New: Settings > About > Patch Notes shows the last 10 updates\n• New: \"Harbor Crate ready\" notification\n• New: Mythics show your worldwide place for the first catch\n• New: Bobber menu with Bobbers and Collection Bonuses tabs\n• New: Tackle Box loadouts also save your Buddy pet and pet items\n• Crystal Throne Room levels now multiply the full Reputation result\n• Popping Cork catches give +25% pet XP per cork tier\n• Numbers are shown in the same format everywhere\n• Fixed: Alpha and Omega vault doors were swapped on Kraken Vault Isle in landscape mode\n• Fixed: \"another device has a newer save\" message on a single device\n• Fixed: Seagulls, Diamond Bugs and Jellyfish no longer follow you to another zone\n• Fixed: Expedition Manager now counts toward Treasure Hunt missions\n• Fixed: Offline Kraken Hunt wins now give the Tier 1 Treasure Map Fragment\n• Fixed: Pets and pet skills no longer affect Event Island","et":"• Uus: Crystal Vault (+2 000 000 kristallikohta) avaneb, kui avastad Lost Civilizationi\n• Uus: püüa kogu competition käsitsi Popping Corkiga ja saad +10% rewardi iga cork tieri kohta (loeb madalaim kasutatud tier; kassi püütud kalad ei loe)\n• Uus: Popping Corki buff-ikoon põhiekraanil selgitab selle boonuseid\n• Uus: Settings > About > Patch Notes näitab viimast 10 uuendust\n• Uus: \"Harbor Crate ready\" teavitus\n• Uus: Mythicsi juures on näha sinu koht maailmas esimese püügi järgi\n• Uus: bobberite menüü Bobbers ja Collection Bonuses tabidega\n• Uus: Tackle Boxi loadoutid salvestavad ka Buddy peti ja petide itemid\n• Crystal Throne Roomi tasemed korrutavad nüüd kogu Reputationi tulemust\n• Popping Corki püügid annavad +25% pet XP-d iga cork tieri kohta\n• Numbrid on igal pool ühesuguses formaadis\n• Parandatud: Kraken Vault Isle'i Alpha ja Omega vaulti uksed olid landscape'is vahetuses\n• Parandatud: \"another device has a newer save\" teade ühe seadme puhul\n• Parandatud: kajakad, Diamond Bugid ja meduusid ei järgne sulle enam teise zone'i\n• Parandatud: Expedition Manager loeb nüüd Treasure Hunti missioonidesse\n• Parandatud: offline Kraken Hunti võidud annavad nüüd Tier 1 Treasure Map Fragmendi\n• Parandatud: petid ja peti skillid ei mõjuta enam Event Islandit","de":"• Neu: Crystal Vault (+2.000.000 Kristallplätze) wird freigeschaltet, wenn du die Lost Civilization entdeckst\n• Neu: Angle einen ganzen Wettbewerb manuell mit dem Popping Cork und erhalte +10 % Belohnung pro Cork-Stufe (es zählt die niedrigste genutzte Stufe; Fänge der Katze zählen nicht)\n• Neu: Popping-Cork-Buff-Symbol auf dem Hauptbildschirm erklärt seine Boni\n• Neu: Einstellungen > About > Patch Notes zeigt die letzten 10 Updates\n• Neu: Benachrichtigung „Harbor Crate bereit“\n• Neu: Mythics zeigen deinen weltweiten Platz beim ersten Fang\n• Neu: Bobber-Menü mit den Tabs Bobbers und Collection Bonuses\n• Neu: Tackle-Box-Loadouts speichern auch dein Buddy-Haustier und Haustier-Gegenstände\n• Die Stufen des Crystal Throne Room multiplizieren jetzt das gesamte Reputation-Ergebnis\n• Popping-Cork-Fänge geben +25 % Haustier-EP pro Cork-Stufe\n• Zahlen werden überall im gleichen Format angezeigt\n• Behoben: Die Tresortüren Alpha und Omega auf der Kraken Vault Isle waren im Querformat vertauscht\n• Behoben: Meldung „another device has a newer save“ auf nur einem Gerät\n• Behoben: Möwen, Diamond Bugs und Quallen folgen dir nicht mehr in eine andere Zone\n• Behoben: Der Expedition Manager zählt jetzt für Treasure-Hunt-Missionen\n• Behoben: Offline-Siege bei der Kraken Hunt geben jetzt das Tier-1-Schatzkartenfragment\n• Behoben: Haustiere und Haustier-Fähigkeiten wirken nicht mehr auf Event Island","el":"• Νέο: Το Crystal Vault (+2.000.000 θέσεις κρυστάλλων) ξεκλειδώνει όταν ανακαλύψεις τον Lost Civilization\n• Νέο: Ψάρεψε έναν ολόκληρο διαγωνισμό χειροκίνητα με το Popping Cork και κέρδισε +10% ανταμοιβή ανά επίπεδο cork (μετράει το χαμηλότερο επίπεδο που χρησιμοποίησες· οι ψαριές της Γάτας δεν μετράνε)\n• Νέο: Το εικονίδιο buff του Popping Cork στην κύρια οθόνη εξηγεί τα μπόνους του\n• Νέο: Ρυθμίσεις > About > Patch Notes δείχνει τις 10 τελευταίες ενημερώσεις\n• Νέο: Ειδοποίηση «Harbor Crate έτοιμο»\n• Νέο: Τα Mythics δείχνουν την παγκόσμια θέση σου για την πρώτη ψαριά\n• Νέο: Μενού φελλών με καρτέλες Bobbers και Collection Bonuses\n• Νέο: Τα loadouts του Tackle Box αποθηκεύουν επίσης το Buddy κατοικίδιο και τα αντικείμενα των κατοικιδίων\n• Τα επίπεδα του Crystal Throne Room πολλαπλασιάζουν πλέον ολόκληρο το αποτέλεσμα Reputation\n• Οι ψαριές με Popping Cork δίνουν +25% XP κατοικιδίου ανά επίπεδο cork\n• Οι αριθμοί εμφανίζονται παντού με την ίδια μορφή\n• Διορθώθηκε: Οι πόρτες των θησαυροφυλακίων Alpha και Omega στο Kraken Vault Isle ήταν ανάποδα σε οριζόντια προβολή\n• Διορθώθηκε: Μήνυμα «another device has a newer save» σε μία μόνο συσκευή\n• Διορθώθηκε: Οι γλάροι, τα Diamond Bugs και οι μέδουσες δεν σε ακολουθούν πλέον σε άλλη ζώνη\n• Διορθώθηκε: Το Expedition Manager μετράει πλέον στις αποστολές Treasure Hunt\n• Διορθώθηκε: Οι offline νίκες στο Kraken Hunt δίνουν πλέον το Θραύσμα Χάρτη Θησαυρού Tier 1\n• Διορθώθηκε: Τα κατοικίδια και οι ικανότητές τους δεν επηρεάζουν πλέον το Event Island","es":"• Nuevo: Crystal Vault (+2.000.000 espacios de cristales) se desbloquea al descubrir la Lost Civilization\n• Nuevo: Pesca una competición entera manualmente con el Popping Cork y gana +10 % de recompensa por nivel de cork (cuenta el nivel más bajo usado; las capturas del Gato no cuentan)\n• Nuevo: El icono de buff del Popping Cork en la pantalla principal explica sus bonificaciones\n• Nuevo: Ajustes > About > Patch Notes muestra las 10 últimas actualizaciones\n• Nuevo: Notificación «Harbor Crate listo»\n• Nuevo: Los Mythics muestran tu puesto mundial en la primera captura\n• Nuevo: Menú de corchos con pestañas Bobbers y Collection Bonuses\n• Nuevo: Los loadouts del Tackle Box también guardan tu mascota Buddy y los objetos de mascotas\n• Los niveles del Crystal Throne Room ahora multiplican todo el resultado de Reputation\n• Las capturas con Popping Cork dan +25 % de XP de mascota por nivel de cork\n• Los números se muestran en el mismo formato en todas partes\n• Corregido: Las puertas de las bóvedas Alpha y Omega estaban intercambiadas en Kraken Vault Isle en modo horizontal\n• Corregido: Mensaje «another device has a newer save» en un solo dispositivo\n• Corregido: Las gaviotas, los Diamond Bugs y las medusas ya no te siguen a otra zona\n• Corregido: El Expedition Manager ahora cuenta para las misiones de Treasure Hunt\n• Corregido: Las victorias offline en Kraken Hunt ahora dan el Fragmento de Mapa del Tesoro de Tier 1\n• Corregido: Las mascotas y sus habilidades ya no afectan a Event Island","fr":"• Nouveau : Crystal Vault (+2 000 000 emplacements de cristaux) se débloque quand tu découvres la Lost Civilization\n• Nouveau : Pêche une compétition entière à la main avec le Popping Cork pour gagner +10 % de récompense par niveau de cork (le niveau le plus bas utilisé compte ; les prises du Chat ne comptent pas)\n• Nouveau : L’icône de bonus du Popping Cork sur l’écran principal explique ses bonus\n• Nouveau : Paramètres > About > Patch Notes affiche les 10 dernières mises à jour\n• Nouveau : Notification « Harbor Crate prête »\n• Nouveau : Les Mythics affichent ton classement mondial pour la première prise\n• Nouveau : Menu des bouchons avec les onglets Bobbers et Collection Bonuses\n• Nouveau : Les loadouts de la Tackle Box enregistrent aussi ton animal Buddy et les objets des animaux\n• Les niveaux de la Crystal Throne Room multiplient désormais tout le résultat de Reputation\n• Les prises au Popping Cork donnent +25 % d’XP d’animal par niveau de cork\n• Les nombres sont affichés partout dans le même format\n• Corrigé : Les portes des coffres Alpha et Omega étaient inversées sur la Kraken Vault Isle en mode paysage\n• Corrigé : Message « another device has a newer save » sur un seul appareil\n• Corrigé : Les mouettes, Diamond Bugs et méduses ne te suivent plus dans une autre zone\n• Corrigé : L’Expedition Manager compte désormais pour les missions Treasure Hunt\n• Corrigé : Les victoires hors ligne à la Kraken Hunt donnent désormais le Fragment de Carte au Trésor de Tier 1\n• Corrigé : Les animaux et leurs compétences n’affectent plus Event Island","id":"• Baru: Crystal Vault (+2.000.000 slot kristal) terbuka saat kamu menemukan Lost Civilization\n• Baru: Memancing satu kompetisi penuh secara manual dengan Popping Cork memberi hadiah +10% per tier cork (tier terendah yang dipakai yang dihitung; tangkapan Kucing tidak dihitung)\n• Baru: Ikon buff Popping Cork di layar utama menjelaskan bonusnya\n• Baru: Pengaturan > About > Patch Notes menampilkan 10 pembaruan terakhir\n• Baru: Notifikasi \"Harbor Crate siap\"\n• Baru: Mythics menampilkan peringkat dunia kamu untuk tangkapan pertama\n• Baru: Menu pelampung dengan tab Bobbers dan Collection Bonuses\n• Baru: Loadout Tackle Box juga menyimpan pet Buddy dan item pet\n• Level Crystal Throne Room kini mengalikan seluruh hasil Reputation\n• Tangkapan Popping Cork memberi +25% XP pet per tier cork\n• Angka ditampilkan dengan format yang sama di semua tempat\n• Diperbaiki: Pintu brankas Alpha dan Omega di Kraken Vault Isle tertukar dalam mode lanskap\n• Diperbaiki: Pesan \"another device has a newer save\" pada satu perangkat\n• Diperbaiki: Burung camar, Diamond Bug, dan ubur-ubur tidak lagi mengikutimu ke zona lain\n• Diperbaiki: Expedition Manager kini dihitung untuk misi Treasure Hunt\n• Diperbaiki: Kemenangan Kraken Hunt offline kini memberi Fragmen Peta Harta Karun Tier 1\n• Diperbaiki: Pet dan skill pet tidak lagi memengaruhi Event Island","it":"• Novità: Crystal Vault (+2.000.000 slot cristalli) si sblocca quando scopri la Lost Civilization\n• Novità: Pesca un’intera competizione manualmente con il Popping Cork per ottenere +10% di ricompensa per livello di cork (conta il livello più basso usato; le catture del Gatto non contano)\n• Novità: L’icona del buff Popping Cork nella schermata principale ne spiega i bonus\n• Novità: Impostazioni > About > Patch Notes mostra gli ultimi 10 aggiornamenti\n• Novità: Notifica «Harbor Crate pronta»\n• Novità: I Mythics mostrano la tua posizione mondiale per la prima cattura\n• Novità: Menu dei galleggianti con le schede Bobbers e Collection Bonuses\n• Novità: I loadout della Tackle Box salvano anche il tuo animale Buddy e gli oggetti degli animali\n• I livelli della Crystal Throne Room ora moltiplicano l’intero risultato di Reputation\n• Le catture con Popping Cork danno +25% di XP animale per livello di cork\n• I numeri sono mostrati ovunque nello stesso formato\n• Corretto: Le porte dei caveau Alpha e Omega erano invertite sulla Kraken Vault Isle in modalità orizzontale\n• Corretto: Messaggio «another device has a newer save» su un solo dispositivo\n• Corretto: Gabbiani, Diamond Bug e meduse non ti seguono più in un’altra zona\n• Corretto: L’Expedition Manager ora conta per le missioni Treasure Hunt\n• Corretto: Le vittorie offline nella Kraken Hunt ora danno il Frammento di Mappa del Tesoro di Tier 1\n• Corretto: Gli animali e le loro abilità non influenzano più Event Island","ja":"• 新機能：Lost Civilizationを発見するとCrystal Vault（クリスタル枠+2,000,000）が解放されます\n• 新機能：大会全体をPopping Corkで手動で釣ると、Corkのティアごとに報酬+10%（使用した最低ティアが適用。ネコの釣果は対象外）\n• 新機能：メイン画面のPopping Corkバフアイコンでボーナス内容を確認できます\n• 新機能：設定 > About > Patch Notesで最新10件のアップデートを表示\n• 新機能：「Harbor Crate準備完了」通知\n• 新機能：Mythicsに初回捕獲の世界順位を表示\n• 新機能：BobbersとCollection Bonusesタブ付きのウキメニュー\n• 新機能：Tackle BoxのロードアウトにBuddyペットとペットアイテムも保存\n• Crystal Throne RoomのレベルがReputationの結果全体に乗算されるようになりました\n• Popping Corkの釣果でCorkのティアごとにペットXP+25%\n• 数字の表示形式をすべての場所で統一しました\n• 修正：横画面のKraken Vault IsleでAlphaとOmegaの金庫の扉が入れ替わっていた問題\n• 修正：1台の端末でも「another device has a newer save」と表示される問題\n• 修正：カモメ、Diamond Bug、クラゲが別のゾーンまでついてこなくなりました\n• 修正：Expedition ManagerがTreasure Huntミッションにカウントされるようになりました\n• 修正：オフラインのKraken Hunt勝利でティア1宝の地図の欠片がもらえるようになりました\n• 修正：ペットとペットスキルがEvent Islandに影響しなくなりました","ko":"• 신규: Lost Civilization을 발견하면 Crystal Vault(크리스탈 슬롯 +2,000,000)가 해금됩니다\n• 신규: 대회 전체를 Popping Cork로 수동 낚시하면 Cork 티어당 보상 +10% (사용한 가장 낮은 티어 기준, 고양이 어획은 제외)\n• 신규: 메인 화면의 Popping Cork 버프 아이콘에서 보너스를 확인할 수 있습니다\n• 신규: 설정 > About > Patch Notes에서 최근 10개 업데이트 확인\n• 신규: \"Harbor Crate 준비 완료\" 알림\n• 신규: Mythics에 첫 포획의 세계 순위 표시\n• 신규: Bobbers와 Collection Bonuses 탭이 있는 찌 메뉴\n• 신규: Tackle Box 로드아웃에 Buddy 펫과 펫 아이템도 저장\n• Crystal Throne Room 레벨이 이제 Reputation 결과 전체에 곱해집니다\n• Popping Cork 어획 시 Cork 티어당 펫 XP +25%\n• 숫자가 모든 곳에서 같은 형식으로 표시됩니다\n• 수정: 가로 모드의 Kraken Vault Isle에서 Alpha와 Omega 금고 문이 바뀌어 있던 문제\n• 수정: 기기 하나에서도 \"another device has a newer save\" 메시지가 뜨던 문제\n• 수정: 갈매기, Diamond Bug, 해파리가 더 이상 다른 구역까지 따라오지 않습니다\n• 수정: Expedition Manager가 이제 Treasure Hunt 미션에 집계됩니다\n• 수정: 오프라인 Kraken Hunt 승리 시 이제 티어 1 보물 지도 조각을 받습니다\n• 수정: 펫과 펫 스킬이 더 이상 Event Island에 영향을 주지 않습니다","nl":"• Nieuw: Crystal Vault (+2.000.000 kristalplaatsen) wordt ontgrendeld als je de Lost Civilization ontdekt\n• Nieuw: Vis een hele wedstrijd handmatig met de Popping Cork voor +10% beloning per cork-tier (de laagst gebruikte tier telt; vangsten van de Kat tellen niet)\n• Nieuw: Het Popping Cork-buffpictogram op het hoofdscherm legt de bonussen uit\n• Nieuw: Instellingen > About > Patch Notes toont de laatste 10 updates\n• Nieuw: Melding \"Harbor Crate klaar\"\n• Nieuw: Mythics tonen je wereldwijde plaats voor de eerste vangst\n• Nieuw: Dobbermenu met de tabbladen Bobbers en Collection Bonuses\n• Nieuw: Tackle Box-loadouts slaan ook je Buddy-huisdier en huisdierenitems op\n• Crystal Throne Room-niveaus vermenigvuldigen nu het volledige Reputation-resultaat\n• Popping Cork-vangsten geven +25% huisdier-XP per cork-tier\n• Getallen worden overal in hetzelfde formaat getoond\n• Opgelost: De kluisdeuren Alpha en Omega op Kraken Vault Isle waren in liggende modus verwisseld\n• Opgelost: Melding \"another device has a newer save\" op één apparaat\n• Opgelost: Meeuwen, Diamond Bugs en kwallen volgen je niet meer naar een andere zone\n• Opgelost: De Expedition Manager telt nu mee voor Treasure Hunt-missies\n• Opgelost: Offline Kraken Hunt-overwinningen geven nu het Tier 1-schatkaartfragment\n• Opgelost: Huisdieren en huisdiervaardigheden hebben geen invloed meer op Event Island","pl":"• Nowość: Crystal Vault (+2 000 000 miejsc na kryształy) odblokowuje się po odkryciu Lost Civilization\n• Nowość: Łów całe zawody ręcznie z Popping Cork, aby zdobyć +10% nagrody za każdy poziom corka (liczy się najniższy użyty poziom; połowy Kota się nie liczą)\n• Nowość: Ikona wzmocnienia Popping Cork na ekranie głównym wyjaśnia jego bonusy\n• Nowość: Ustawienia > About > Patch Notes pokazuje 10 ostatnich aktualizacji\n• Nowość: Powiadomienie „Harbor Crate gotowa”\n• Nowość: Mythics pokazują twoje miejsce na świecie za pierwszy połów\n• Nowość: Menu spławików z zakładkami Bobbers i Collection Bonuses\n• Nowość: Zestawy Tackle Box zapisują też twojego zwierzaka Buddy i przedmioty zwierzaków\n• Poziomy Crystal Throne Room mnożą teraz cały wynik Reputation\n• Połowy z Popping Cork dają +25% XP zwierzaka za każdy poziom corka\n• Liczby są wszędzie wyświetlane w tym samym formacie\n• Naprawiono: Drzwi skarbców Alpha i Omega na Kraken Vault Isle były zamienione w trybie poziomym\n• Naprawiono: Komunikat „another device has a newer save” na jednym urządzeniu\n• Naprawiono: Mewy, Diamond Bugi i meduzy nie podążają już za tobą do innej strefy\n• Naprawiono: Expedition Manager liczy się teraz do misji Treasure Hunt\n• Naprawiono: Zwycięstwa offline w Kraken Hunt dają teraz Fragment Mapy Skarbów Tier 1\n• Naprawiono: Zwierzaki i ich umiejętności nie wpływają już na Event Island","pt-BR":"• Novo: Crystal Vault (+2.000.000 espaços de cristais) é desbloqueado ao descobrir a Lost Civilization\n• Novo: Pesque uma competição inteira manualmente com o Popping Cork para ganhar +10% de recompensa por nível de cork (conta o menor nível usado; capturas do Gato não contam)\n• Novo: O ícone de buff do Popping Cork na tela principal explica seus bônus\n• Novo: Configurações > About > Patch Notes mostra as 10 últimas atualizações\n• Novo: Notificação \"Harbor Crate pronto\"\n• Novo: Os Mythics mostram sua posição mundial na primeira captura\n• Novo: Menu de boias com as abas Bobbers e Collection Bonuses\n• Novo: Os loadouts da Tackle Box também salvam seu pet Buddy e os itens dos pets\n• Os níveis da Crystal Throne Room agora multiplicam todo o resultado de Reputation\n• Capturas com Popping Cork dão +25% de XP de pet por nível de cork\n• Os números são exibidos no mesmo formato em todo lugar\n• Corrigido: As portas dos cofres Alpha e Omega estavam trocadas na Kraken Vault Isle no modo paisagem\n• Corrigido: Mensagem \"another device has a newer save\" em um único dispositivo\n• Corrigido: Gaivotas, Diamond Bugs e águas-vivas não seguem mais você para outra zona\n• Corrigido: O Expedition Manager agora conta para as missões de Treasure Hunt\n• Corrigido: Vitórias offline na Kraken Hunt agora dão o Fragmento de Mapa do Tesouro Tier 1\n• Corrigido: Pets e habilidades de pets não afetam mais a Event Island","th":"• ใหม่: Crystal Vault (+2,000,000 ช่องคริสตัล) ปลดล็อกเมื่อคุณค้นพบ Lost Civilization\n• ใหม่: ตกปลาตลอดทั้งการแข่งขันด้วยมือพร้อม Popping Cork เพื่อรับรางวัล +10% ต่อระดับ cork (นับระดับต่ำสุดที่ใช้ ปลาที่แมวจับไม่นับ)\n• ใหม่: ไอคอนบัฟ Popping Cork บนหน้าจอหลักอธิบายโบนัสของมัน\n• ใหม่: ตั้งค่า > About > Patch Notes แสดงอัปเดต 10 รายการล่าสุด\n• ใหม่: การแจ้งเตือน \"Harbor Crate พร้อมแล้ว\"\n• ใหม่: Mythics แสดงอันดับโลกของคุณสำหรับการจับครั้งแรก\n• ใหม่: เมนูทุ่นพร้อมแท็บ Bobbers และ Collection Bonuses\n• ใหม่: Loadout ของ Tackle Box บันทึกสัตว์เลี้ยง Buddy และไอเทมสัตว์เลี้ยงด้วย\n• เลเวลของ Crystal Throne Room ตอนนี้คูณผลลัพธ์ Reputation ทั้งหมด\n• การจับด้วย Popping Cork ให้ XP สัตว์เลี้ยง +25% ต่อระดับ cork\n• ตัวเลขแสดงในรูปแบบเดียวกันทุกที่\n• แก้ไข: ประตูห้องนิรภัย Alpha และ Omega บน Kraken Vault Isle สลับกันในโหมดแนวนอน\n• แก้ไข: ข้อความ \"another device has a newer save\" บนอุปกรณ์เครื่องเดียว\n• แก้ไข: นกนางนวล Diamond Bug และแมงกะพรุนไม่ตามคุณไปยังโซนอื่นอีกต่อไป\n• แก้ไข: Expedition Manager นับรวมในภารกิจ Treasure Hunt แล้ว\n• แก้ไข: ชัยชนะ Kraken Hunt แบบออฟไลน์ให้ชิ้นส่วนแผนที่สมบัติ Tier 1 แล้ว\n• แก้ไข: สัตว์เลี้ยงและสกิลสัตว์เลี้ยงไม่ส่งผลต่อ Event Island อีกต่อไป","tr":"• Yeni: Lost Civilization'ı keşfettiğinde Crystal Vault (+2.000.000 kristal yuvası) açılır\n• Yeni: Bir yarışmanın tamamını Popping Cork ile elle avla, cork seviyesi başına +%10 ödül kazan (kullanılan en düşük seviye sayılır; Kedi'nin avları sayılmaz)\n• Yeni: Ana ekrandaki Popping Cork güçlendirme simgesi bonuslarını açıklar\n• Yeni: Ayarlar > About > Patch Notes son 10 güncellemeyi gösterir\n• Yeni: \"Harbor Crate hazır\" bildirimi\n• Yeni: Mythics ilk avdaki dünya sıralamanı gösterir\n• Yeni: Bobbers ve Collection Bonuses sekmeli şamandıra menüsü\n• Yeni: Tackle Box donanımları Buddy evcil hayvanını ve evcil hayvan eşyalarını da kaydeder\n• Crystal Throne Room seviyeleri artık tüm Reputation sonucunu çarpar\n• Popping Cork avları cork seviyesi başına +%25 evcil hayvan XP'si verir\n• Sayılar her yerde aynı biçimde gösterilir\n• Düzeltildi: Yatay modda Kraken Vault Isle'daki Alpha ve Omega kasa kapıları yer değiştirmişti\n• Düzeltildi: Tek cihazda \"another device has a newer save\" mesajı\n• Düzeltildi: Martılar, Diamond Bug'lar ve denizanaları artık seni başka bir bölgeye takip etmiyor\n• Düzeltildi: Expedition Manager artık Treasure Hunt görevlerine sayılıyor\n• Düzeltildi: Çevrimdışı Kraken Hunt zaferleri artık Seviye 1 Hazine Haritası Parçası veriyor\n• Düzeltildi: Evcil hayvanlar ve yetenekleri artık Event Island'ı etkilemiyor","vi":"• Mới: Crystal Vault (+2.000.000 ô pha lê) mở khóa khi bạn khám phá Lost Civilization\n• Mới: Câu cả một cuộc thi bằng tay với Popping Cork để nhận thêm +10% phần thưởng cho mỗi cấp cork (tính cấp thấp nhất đã dùng; cá do Mèo câu không được tính)\n• Mới: Biểu tượng buff Popping Cork trên màn hình chính giải thích các phần thưởng của nó\n• Mới: Cài đặt > About > Patch Notes hiển thị 10 bản cập nhật gần nhất\n• Mới: Thông báo \"Harbor Crate đã sẵn sàng\"\n• Mới: Mythics hiển thị thứ hạng thế giới của bạn cho lần bắt đầu tiên\n• Mới: Menu phao với các thẻ Bobbers và Collection Bonuses\n• Mới: Loadout của Tackle Box cũng lưu thú cưng Buddy và vật phẩm thú cưng\n• Các cấp của Crystal Throne Room giờ nhân toàn bộ kết quả Reputation\n• Cá câu bằng Popping Cork cho +25% XP thú cưng mỗi cấp cork\n• Các con số được hiển thị cùng một định dạng ở mọi nơi\n• Đã sửa: Cửa hầm Alpha và Omega trên Kraken Vault Isle bị đổi chỗ ở chế độ ngang\n• Đã sửa: Thông báo \"another device has a newer save\" trên một thiết bị\n• Đã sửa: Mòng biển, Diamond Bug và sứa không còn theo bạn sang khu vực khác\n• Đã sửa: Expedition Manager giờ được tính vào nhiệm vụ Treasure Hunt\n• Đã sửa: Chiến thắng Kraken Hunt ngoại tuyến giờ cho Mảnh Bản Đồ Kho Báu Cấp 1\n• Đã sửa: Thú cưng và kỹ năng thú cưng không còn ảnh hưởng đến Event Island","zh-CN":"• 新增：发现 Lost Civilization 后解锁 Crystal Vault（+2,000,000 水晶栏位）\n• 新增：整场比赛都用 Popping Cork 手动钓鱼，每个 Cork 等级奖励 +10%（按使用过的最低等级计算；猫咪的渔获不计）\n• 新增：主界面的 Popping Cork 增益图标会说明其加成\n• 新增：设置 > About > Patch Notes 显示最近 10 次更新\n• 新增：“Harbor Crate 已就绪”通知\n• 新增：Mythics 显示你首次捕获的全球排名\n• 新增：浮漂菜单，包含 Bobbers 和 Collection Bonuses 标签页\n• 新增：Tackle Box 配装也会保存你的 Buddy 宠物和宠物道具\n• Crystal Throne Room 的等级现在会乘算整个 Reputation 结果\n• Popping Cork 渔获每个 Cork 等级提供 +25% 宠物经验\n• 所有地方的数字都使用相同格式显示\n• 修复：横屏模式下 Kraken Vault Isle 的 Alpha 和 Omega 宝库门位置互换的问题\n• 修复：仅一台设备时也出现“another device has a newer save”提示的问题\n• 修复：海鸥、Diamond Bug 和水母不会再跟随你到其他区域\n• 修复：Expedition Manager 现在计入 Treasure Hunt 任务\n• 修复：离线 Kraken Hunt 胜利现在会给予 1 级藏宝图碎片\n• 修复：宠物和宠物技能不再影响 Event Island","zh-TW":"• 新增：發現 Lost Civilization 後解鎖 Crystal Vault（+2,000,000 水晶欄位）\n• 新增：整場比賽都用 Popping Cork 手動釣魚，每個 Cork 等級獎勵 +10%（以使用過的最低等級計算；貓咪的漁獲不計）\n• 新增：主畫面的 Popping Cork 增益圖示會說明其加成\n• 新增：設定 > About > Patch Notes 顯示最近 10 次更新\n• 新增：「Harbor Crate 已就緒」通知\n• 新增：Mythics 顯示你首次捕獲的全球排名\n• 新增：浮標選單，包含 Bobbers 和 Collection Bonuses 分頁\n• 新增：Tackle Box 配裝也會儲存你的 Buddy 寵物和寵物道具\n• Crystal Throne Room 的等級現在會乘算整個 Reputation 結果\n• Popping Cork 漁獲每個 Cork 等級提供 +25% 寵物經驗\n• 所有地方的數字都使用相同格式顯示\n• 修正：橫向模式下 Kraken Vault Isle 的 Alpha 和 Omega 寶庫門位置互換的問題\n• 修正：只有一台裝置時也出現「another device has a newer save」提示的問題\n• 修正：海鷗、Diamond Bug 和水母不會再跟著你到其他區域\n• 修正：Expedition Manager 現在計入 Treasure Hunt 任務\n• 修正：離線 Kraken Hunt 勝利現在會給予 1 級藏寶圖碎片\n• 修正：寵物和寵物技能不再影響 Event Island"} },
  { build: 647, date: "2026-11-09", texts: {"en":"• Event bug hotfixes","et":"• Eventi vigade kiirparandused","de":"• Fehlerbehebungen für das Event","el":"• Διορθώσεις σφαλμάτων της εκδήλωσης","es":"• Correcciones de errores del evento","fr":"• Corrections de bugs de l’événement","id":"• Perbaikan bug event","it":"• Correzioni di bug dell’evento","ja":"• イベントの不具合修正","ko":"• 이벤트 버그 수정","nl":"• Bugfixes voor het evenement","pl":"• Poprawki błędów wydarzenia","pt-BR":"• Correções de bugs do evento","th":"• แก้ไขบั๊กของกิจกรรม","tr":"• Etkinlik hata düzeltmeleri","vi":"• Sửa lỗi sự kiện","zh-CN":"• 活动问题修复","zh-TW":"• 活動問題修復"} },
  { build: 643, date: "2026-11-09", texts: {"en":"• New: Bulk exchange slider for Relics and Treasure Maps\n• New: Treasure Map and Relic Post popups can be turned off\n• New: Celebration for Epic, Legendary and Mythic Harbor Crate loot\n• New: Popping Cork timer bar (Settings) and a 20/20 count on every tier\n• New: Hide maxed Harbor Crate upgrades\n• Ghost Dog upgrades now cost 1 Ancient Fisherman instead of 10\n• Popping Cork can now appear on Forgotten Isle and Kraken Vault Isle\n• Tap on Hold now casts at most once per second\n• Fixed: Harbor Storage gave too many crates after a long absence\n• Fixed: a Trophy shown in the catch popup could be lost\n• Fixed: automation Trophies now count in Trophy stats\n• Fixed: coin counter could freeze on screen\n• Fixed: a cast stayed active after changing zone or isle\n• Fixed: reopening the game changed the current ad offer","et":"• Uus: Relicute ja Treasure Mapide hulgivahetuse liugur\n• Uus: Treasure Mapi ja Relic Posti popupid saab välja lülitada\n• Uus: Epic, Legendary ja Mythic Harbor Crate'i saagi tähistamine\n• Uus: Popping Corki ajariba (Seaded) ja 20/20 loendur igal tasemel\n• Uus: maksimumis Harbor Crate'i uuendused saab peita\n• Ghost Dogi uuendus maksab nüüd 10 asemel 1 Ancient Fishermani\n• Popping Cork võib nüüd tulla ka Forgotten Isle'il ja Kraken Vault Isle'il\n• Tap on Hold teeb nüüd kõige rohkem ühe viske sekundis\n• Parandatud: Harbor Storage andis pärast pikka eemalolekut liiga palju kaste\n• Parandatud: püügipopupis näidatud trophy võis kaduma minna\n• Parandatud: automationi trophy'd loetakse nüüd Trophy statistikasse\n• Parandatud: mündiloendur võis ekraanil kinni jääda\n• Parandatud: vise jäi pärast tsooni või saare vahetust aktiivseks\n• Parandatud: mängu uuesti avamine muutis praegust reklaamipakkumist","de":"• Neu: Mengen-Schieberegler zum Tauschen von Relikten und Schatzkarten\n• Neu: Schatzkarten- und Reliktposten-Popups lassen sich ausschalten\n• Neu: Feier für epische, legendäre und mythische Harbor-Crate-Beute\n• Neu: Knallpose-Zeitleiste (Einstellungen) und ein 20/20-Zähler auf jeder Stufe\n• Neu: Maximierte Harbor-Crate-Upgrades ausblenden\n• Ghost-Dog-Upgrades kosten jetzt 1 Alten Fischer statt 10\n• Die Knallpose kann jetzt auch auf der Vergessenen Insel und der Kraken-Tresorinsel erscheinen\n• Tippen beim Halten wirft jetzt höchstens einmal pro Sekunde aus\n• Behoben: Harbor Storage gab nach langer Abwesenheit zu viele Kisten\n• Behoben: Eine im Fang-Popup gezeigte Trophäe konnte verloren gehen\n• Behoben: Trophäen aus der Automatisierung zählen jetzt in der Trophäen-Statistik\n• Behoben: Der Münzzähler konnte auf dem Bildschirm einfrieren\n• Behoben: Ein Wurf blieb nach dem Wechsel von Zone oder Insel aktiv\n• Behoben: Erneutes Öffnen des Spiels änderte das aktuelle Werbeangebot","el":"• Νέο: Ρυθμιστής μαζικής ανταλλαγής για Κειμήλια και Χάρτες θησαυρού\n• Νέο: Τα αναδυόμενα του Χάρτη Θησαυρού και του Relic Post μπορούν να απενεργοποιηθούν\n• Νέο: Γιορτή για Epic, Θρυλικά και Μυθικά λάφυρα Harbor Crate\n• Νέο: Μπάρα χρόνου Φελλού παφλασμού (Ρυθμίσεις) και μετρητής 20/20 σε κάθε επίπεδο\n• Νέο: Απόκρυψη αναβαθμίσεων Harbor Crate που έχουν φτάσει στο μέγιστο\n• Οι αναβαθμίσεις του Ghost Dog κοστίζουν πλέον 1 Αρχαίο Ψαρά αντί για 10\n• Ο Φελλός παφλασμού μπορεί πλέον να εμφανιστεί στο Ξεχασμένο νησί και στο Νησί θησαυροφυλακίου του Κράκεν\n• Το Πάτημα κατά Κράτηση ρίχνει πλέον το πολύ μία φορά το δευτερόλεπτο\n• Διορθώθηκε: το Harbor Storage έδινε πάρα πολλά κιβώτια μετά από μεγάλη απουσία\n• Διορθώθηκε: ένα Τρόπαιο που εμφανιζόταν στο αναδυόμενο αλιεύματος μπορούσε να χαθεί\n• Διορθώθηκε: τα Τρόπαια της αυτοματοποίησης μετρούν πλέον στα στατιστικά Τροπαίων\n• Διορθώθηκε: ο μετρητής νομισμάτων μπορούσε να παγώσει στην οθόνη\n• Διορθώθηκε: μια ρίψη έμενε ενεργή μετά την αλλαγή ζώνης ή νησιού\n• Διορθώθηκε: το άνοιγμα του παιχνιδιού ξανά άλλαζε την τρέχουσα προσφορά διαφήμισης","es":"• Nuevo: Control deslizante para intercambiar Reliquias y Mapas del tesoro en cantidad\n• Nuevo: Las ventanas del Mapa del tesoro y del Puesto de reliquias se pueden desactivar\n• Nuevo: Celebración para el botín Épico, Legendario y Mítico del Harbor Crate\n• Nuevo: Barra de tiempo del Flotador sonoro (Ajustes) y un contador 20/20 en cada nivel\n• Nuevo: Ocultar las mejoras del Harbor Crate al máximo\n• Las mejoras del Ghost Dog ahora cuestan 1 Pescador antiguo en vez de 10\n• El Flotador sonoro ya puede aparecer en la Isla olvidada y en la Isla de la bóveda del Kraken\n• Toca al mantener ahora lanza como máximo una vez por segundo\n• Corregido: Harbor Storage daba demasiadas cajas tras una larga ausencia\n• Corregido: un Trofeo mostrado en la ventana de captura podía perderse\n• Corregido: los Trofeos de la automatización ahora cuentan en las estadísticas de Trofeos\n• Corregido: el contador de monedas podía congelarse en pantalla\n• Corregido: un lanzamiento seguía activo tras cambiar de zona o isla\n• Corregido: volver a abrir el juego cambiaba la oferta de anuncio actual","fr":"• Nouveau : Curseur d’échange en lot pour les Reliques et les Cartes au trésor\n• Nouveau : Les fenêtres de Carte au trésor et de Poste de relique peuvent être désactivées\n• Nouveau : Célébration pour le butin Épique, Légendaire et Mythique du Harbor Crate\n• Nouveau : Barre de temps du Flotteur popper (Paramètres) et un compteur 20/20 à chaque niveau\n• Nouveau : Masquer les améliorations du Harbor Crate au maximum\n• Les améliorations du Ghost Dog coûtent désormais 1 Ancien pêcheur au lieu de 10\n• Le Flotteur popper peut désormais apparaître sur l’Île oubliée et l’Île du coffre du Kraken\n• Appuyer en maintenant lance désormais au plus une fois par seconde\n• Corrigé : Harbor Storage donnait trop de caisses après une longue absence\n• Corrigé : un Trophée affiché dans la fenêtre de prise pouvait être perdu\n• Corrigé : les Trophées de l’automatisation comptent désormais dans les statistiques de Trophées\n• Corrigé : le compteur de pièces pouvait se figer à l’écran\n• Corrigé : un lancer restait actif après un changement de zone ou d’île\n• Corrigé : rouvrir le jeu changeait l’offre publicitaire en cours","id":"• Baru: Penggeser tukar massal untuk Relik dan Peta Harta Karun\n• Baru: Popup Peta Harta Karun dan Pos Peninggalan bisa dimatikan\n• Baru: Perayaan untuk jarahan Epic, Legendaris, dan Mitos dari Harbor Crate\n• Baru: Bilah waktu Pelampung letup (Pengaturan) dan hitungan 20/20 di setiap tingkat\n• Baru: Sembunyikan peningkatan Harbor Crate yang sudah maksimal\n• Peningkatan Ghost Dog kini seharga 1 Nelayan Kuno, bukan 10\n• Pelampung letup kini bisa muncul di Pulau Terlupakan dan Pulau Brankas Kraken\n• Ketuk Saat Tahan kini melempar paling banyak sekali per detik\n• Diperbaiki: Harbor Storage memberi terlalu banyak peti setelah lama tidak bermain\n• Diperbaiki: Piala yang tampil di popup tangkapan bisa hilang\n• Diperbaiki: Piala dari otomatisasi kini dihitung dalam statistik Piala\n• Diperbaiki: penghitung koin bisa membeku di layar\n• Diperbaiki: lemparan tetap aktif setelah berganti zona atau pulau\n• Diperbaiki: membuka ulang game mengubah tawaran iklan saat ini","it":"• Nuovo: Cursore di scambio in blocco per Reliquie e Mappe del tesoro\n• Nuovo: I popup di Mappa del tesoro e Posta delle reliquie si possono disattivare\n• Nuovo: Celebrazione per il bottino Epico, Leggendario e Mitico dell’Harbor Crate\n• Nuovo: Barra del tempo del Galleggiante popper (Impostazioni) e un contatore 20/20 su ogni livello\n• Nuovo: Nascondi i potenziamenti dell’Harbor Crate al massimo\n• I potenziamenti del Ghost Dog ora costano 1 Antico Pescatore invece di 10\n• Il Galleggiante popper ora può comparire sull’Isola dimenticata e sull’Isola della cripta del Kraken\n• Tocca tenendo premuto ora lancia al massimo una volta al secondo\n• Corretto: Harbor Storage dava troppe casse dopo una lunga assenza\n• Corretto: un Trofeo mostrato nel popup di cattura poteva andare perso\n• Corretto: i Trofei dell’automazione ora contano nelle statistiche dei Trofei\n• Corretto: il contatore delle monete poteva bloccarsi sullo schermo\n• Corretto: un lancio restava attivo dopo il cambio di zona o di isola\n• Corretto: riaprire il gioco cambiava l’offerta pubblicitaria in corso","ja":"• 新機能：レリックと宝の地図をまとめて交換できるスライダー\n• 新機能：宝の地図とレリックポストのポップアップをオフにできるように\n• 新機能：Harbor Crateのエピック・伝説・ミシック報酬の演出\n• 新機能：ポッピングコルクのタイマーバー（設定）と各段階の20/20カウント\n• 新機能：最大レベルのHarbor Crateアップグレードを非表示に\n• Ghost Dogのアップグレード費用が古代の漁師10人から1人に\n• ポッピングコルクが忘れられた島とクラーケンの金庫島でも出現するように\n• 長押しでタップのキャストは最大で1秒に1回に\n• 修正：長時間離れた後にHarbor Storageが箱を多く渡しすぎる問題\n• 修正：釣果ポップアップに表示されたトロフィーが失われることがある問題\n• 修正：自動化で釣れたトロフィーがトロフィー統計に数えられるように\n• 修正：コインカウンターが画面上で止まることがある問題\n• 修正：ゾーンや島を変えてもキャストが続いていた問題\n• 修正：ゲームを開き直すと現在の広告オファーが変わる問題","ko":"• 신규: 유물과 보물 지도를 한 번에 교환하는 슬라이더\n• 신규: 보물지도와 유물 포스트 팝업을 끌 수 있습니다\n• 신규: Harbor Crate의 에픽, 전설, 신화 보상 축하 연출\n• 신규: 팝핑 코르크 타이머 바(설정)와 모든 단계의 20/20 카운트\n• 신규: 최대치에 도달한 Harbor Crate 업그레이드 숨기기\n• Ghost Dog 업그레이드 비용이 고대 어부 10명에서 1명으로 변경\n• 팝핑 코르크가 이제 잊혀진 섬과 크라켄 금고 섬에서도 나타납니다\n• 길게 눌러 탭은 이제 1초에 최대 한 번만 캐스팅합니다\n• 수정: 오래 자리를 비운 뒤 Harbor Storage가 상자를 너무 많이 주던 문제\n• 수정: 포획 팝업에 표시된 트로피가 사라질 수 있던 문제\n• 수정: 자동화로 잡은 트로피가 이제 트로피 통계에 포함됩니다\n• 수정: 코인 카운터가 화면에서 멈출 수 있던 문제\n• 수정: 구역이나 섬을 바꿔도 캐스팅이 계속되던 문제\n• 수정: 게임을 다시 열면 현재 광고 제안이 바뀌던 문제","nl":"• Nieuw: Schuifbalk om Relikwieën en Schatkaarten in bulk te ruilen\n• Nieuw: Pop-ups voor Schatkaart en Relikwiepost kunnen worden uitgezet\n• Nieuw: Viering voor Epische, Legendarische en Mythische Harbor Crate-buit\n• Nieuw: Tijdbalk Ploppende dobber (Instellingen) en een 20/20-teller op elk niveau\n• Nieuw: Gemaximaliseerde Harbor Crate-upgrades verbergen\n• Ghost Dog-upgrades kosten nu 1 Oude visser in plaats van 10\n• De Ploppende dobber kan nu ook verschijnen op het Vergeten eiland en het Krakenkluis-eiland\n• Tik bij vasthouden werpt nu hoogstens één keer per seconde uit\n• Opgelost: Harbor Storage gaf te veel kratten na een lange afwezigheid\n• Opgelost: een Trofee in de vangst-pop-up kon verloren gaan\n• Opgelost: Trofeeën uit automatisering tellen nu mee in de Trofee-statistieken\n• Opgelost: de muntteller kon op het scherm bevriezen\n• Opgelost: een worp bleef actief na het wisselen van zone of eiland\n• Opgelost: het spel opnieuw openen veranderde het huidige advertentieaanbod","pl":"• Nowość: Suwak hurtowej wymiany Reliktów i Map skarbów\n• Nowość: Okienka Mapy skarbów i Poczty reliktowej można wyłączyć\n• Nowość: Świętowanie epickich, legendarnych i mitycznych łupów z Harbor Crate\n• Nowość: Pasek czasu Spławika popper (Ustawienia) i licznik 20/20 na każdym poziomie\n• Nowość: Ukrywanie maksymalnych ulepszeń Harbor Crate\n• Ulepszenia Ghost Dog kosztują teraz 1 Starożytnego rybaka zamiast 10\n• Spławik popper może teraz pojawić się na Zapomnianej Wyspie i Wyspie Skarbca Krakena\n• Dotknij przy przytrzymaniu rzuca teraz najwyżej raz na sekundę\n• Naprawiono: Harbor Storage dawał za dużo skrzyń po długiej nieobecności\n• Naprawiono: Trofeum pokazane w okienku połowu mogło zniknąć\n• Naprawiono: Trofea z automatyzacji liczą się teraz w statystykach Trofeów\n• Naprawiono: licznik monet mógł zamarznąć na ekranie\n• Naprawiono: rzut pozostawał aktywny po zmianie strefy lub wyspy\n• Naprawiono: ponowne otwarcie gry zmieniało bieżącą ofertę reklamy","pt-BR":"• Novo: Controle deslizante para trocar Relíquias e Mapas do Tesouro em lote\n• Novo: Os pop-ups do Mapa do Tesouro e da Postagem de relíquia podem ser desativados\n• Novo: Comemoração para o saque Épico, Lendário e Mítico do Harbor Crate\n• Novo: Barra de tempo da Boia de estalo (Configurações) e um contador 20/20 em cada nível\n• Novo: Ocultar as melhorias do Harbor Crate no máximo\n• As melhorias do Ghost Dog agora custam 1 Pescador Antigo em vez de 10\n• A Boia de estalo agora pode aparecer na Ilha Esquecida e na Ilha do Cofre do Kraken\n• Toque ao segurar agora lança no máximo uma vez por segundo\n• Corrigido: o Harbor Storage dava caixas demais após uma longa ausência\n• Corrigido: um Troféu mostrado no pop-up de captura podia ser perdido\n• Corrigido: Troféus da automação agora contam nas estatísticas de Troféus\n• Corrigido: o contador de moedas podia congelar na tela\n• Corrigido: um lançamento continuava ativo após trocar de zona ou ilha\n• Corrigido: reabrir o jogo mudava a oferta de anúncio atual","th":"• ใหม่: แถบเลื่อนแลกวัตถุโบราณและแผนที่ขุมทรัพย์ทีละหลายชิ้น\n• ใหม่: ปิดป๊อปอัปแผนที่ขุมทรัพย์และโพสต์ของที่ระลึกได้\n• ใหม่: เอฟเฟกต์ฉลองของรางวัลระดับ Epic ตำนาน และ Mythic จาก Harbor Crate\n• ใหม่: แถบเวลาทุ่นป๊อปปิ้ง (การตั้งค่า) และตัวนับ 20/20 ในทุกระดับ\n• ใหม่: ซ่อนการอัปเกรด Harbor Crate ที่ถึงขีดสุดแล้ว\n• การอัปเกรด Ghost Dog ใช้ชาวประมงโบราณ 1 คนแทน 10 คน\n• ทุ่นป๊อปปิ้งปรากฏบนเกาะที่ถูกลืมและเกาะห้องนิรภัยคราเคนได้แล้ว\n• แตะขณะกดจะเหวี่ยงได้มากสุดวินาทีละครั้ง\n• แก้ไข: Harbor Storage ให้ลังมากเกินไปหลังจากไม่ได้เล่นนาน\n• แก้ไข: ถ้วยรางวัลที่แสดงในป๊อปอัปการจับอาจหายไป\n• แก้ไข: ถ้วยรางวัลจากระบบอัตโนมัตินับรวมในสถิติถ้วยรางวัลแล้ว\n• แก้ไข: ตัวนับเหรียญอาจค้างบนหน้าจอ\n• แก้ไข: การเหวี่ยงยังค้างอยู่หลังเปลี่ยนโซนหรือเกาะ\n• แก้ไข: การเปิดเกมใหม่ทำให้ข้อเสนอโฆษณาปัจจุบันเปลี่ยนไป","tr":"• Yeni: Kalıntılar ve Hazine Haritaları için toplu takas kaydırıcısı\n• Yeni: Hazine Haritası ve Kalıntı Postası açılır pencereleri kapatılabilir\n• Yeni: Harbor Crate’ten Epik, Efsanevi ve Mitik ganimet için kutlama\n• Yeni: Patlatmalı şamandıra zaman çubuğu (Ayarlar) ve her seviyede 20/20 sayacı\n• Yeni: Maksimuma ulaşmış Harbor Crate yükseltmelerini gizle\n• Ghost Dog yükseltmeleri artık 10 yerine 1 Antik Balıkçı tutuyor\n• Patlatmalı şamandıra artık Unutulmuş Ada’da ve Kraken Kasası Adası’nda da çıkabilir\n• Basılı Tutarak Dokun artık saniyede en fazla bir kez atış yapar\n• Düzeltildi: Harbor Storage uzun bir aradan sonra fazla sandık veriyordu\n• Düzeltildi: Av penceresinde gösterilen bir Kupa kaybolabiliyordu\n• Düzeltildi: Otomasyondan gelen Kupalar artık Kupa istatistiklerine sayılıyor\n• Düzeltildi: Para sayacı ekranda donabiliyordu\n• Düzeltildi: Bölge veya ada değiştirdikten sonra atış etkin kalıyordu\n• Düzeltildi: Oyunu yeniden açmak mevcut reklam teklifini değiştiriyordu","vi":"• Mới: Thanh trượt đổi hàng loạt Di vật và Bản đồ kho báu\n• Mới: Có thể tắt cửa sổ Bản đồ kho báu và Bài đăng di tích\n• Mới: Hiệu ứng ăn mừng chiến lợi phẩm Epic, Huyền thoại và Thần thoại từ Harbor Crate\n• Mới: Thanh thời gian Phao tạo tiếng (Cài đặt) và bộ đếm 20/20 ở mọi cấp\n• Mới: Ẩn các nâng cấp Harbor Crate đã đạt tối đa\n• Nâng cấp Ghost Dog giờ tốn 1 Ngư dân cổ đại thay vì 10\n• Phao tạo tiếng giờ có thể xuất hiện trên Đảo bị lãng quên và Đảo hầm kho Kraken\n• Chạm khi giữ giờ quăng tối đa một lần mỗi giây\n• Đã sửa: Harbor Storage cho quá nhiều thùng sau thời gian dài vắng mặt\n• Đã sửa: Cúp hiện trong cửa sổ bắt cá có thể bị mất\n• Đã sửa: Cúp từ tự động hóa giờ được tính vào thống kê Cúp\n• Đã sửa: Bộ đếm xu có thể bị đứng trên màn hình\n• Đã sửa: Cú quăng vẫn hoạt động sau khi đổi khu vực hoặc đảo\n• Đã sửa: Mở lại trò chơi làm thay đổi ưu đãi quảng cáo hiện tại","zh-CN":"• 新增：文物和藏宝图批量兑换滑块\n• 新增：可关闭藏宝图和遗物岗弹窗\n• 新增：Harbor Crate 史诗、传奇和神话战利品的庆祝效果\n• 新增：爆水浮标计时条（设置）以及每个等级的 20/20 计数\n• 新增：隐藏已满级的 Harbor Crate 升级\n• Ghost Dog 升级现在只需 1 名古代渔夫，原为 10 名\n• 爆水浮标现在也会出现在被遗忘的岛屿和海妖宝库岛\n• 长按点击现在每秒最多抛竿一次\n• 修复：长时间离开后 Harbor Storage 给出过多箱子的问题\n• 修复：捕获弹窗中显示的奖杯可能丢失的问题\n• 修复：自动化获得的奖杯现在计入奖杯统计\n• 修复：金币计数器可能在屏幕上卡住的问题\n• 修复：切换区域或岛屿后抛竿仍保持进行的问题\n• 修复：重新打开游戏会改变当前广告奖励的问题","zh-TW":"• 新增：文物和藏寶圖批量兌換滑桿\n• 新增：可關閉藏寶圖和遺物崗彈窗\n• 新增：Harbor Crate 史詩、傳奇和神話戰利品的慶祝效果\n• 新增：爆水浮標計時條（設定）以及每個等級的 20/20 計數\n• 新增：隱藏已滿級的 Harbor Crate 升級\n• Ghost Dog 升級現在只需 1 名古漁夫，原為 10 名\n• 爆水浮標現在也會出現在被遺忘的島嶼和海妖寶庫島\n• 長按點擊現在每秒最多拋竿一次\n• 修正：長時間離開後 Harbor Storage 給出過多箱子的問題\n• 修正：捕獲彈窗中顯示的獎盃可能遺失的問題\n• 修正：自動化獲得的獎盃現在計入獎盃統計\n• 修正：金幣計數器可能在畫面上卡住的問題\n• 修正：切換區域或島嶼後拋竿仍保持進行的問題\n• 修正：重新開啟遊戲會改變目前廣告獎勵的問題"} },
  { build: 636, date: "2026-11-06", texts: {"en":"• New: Popping Cork – skill fishing bobber in Shop > Bait, 20 tiers, up to x125 catch\n• New: 3 cosmetic corks for perfect 20/20 Popping Cork casts\n• New special event: Patient Tide\n• Autumn Island event starts November 9\n• Fixed: Mini Kraken Bobber could not drop from auto, offline or Manager Kraken wins\n• Market Discount now maxes at Lv38\n• Diamond Store translated into all languages","et":"• Uus: Plartsujuk – oskuspüügi ujuk (Pood > Sööt), 20 taset, kuni x125 saak\n• Uus: 3 kosmeetilist ujukit täiusliku 20/20 Plartsujuki viske eest\n• Uus eriüritus: Patient Tide\n• Sügissaare üritus algab 9. novembril\n• Parandatud: Mini Kraken Bobber ei saanud tulla automaatsetest, offline- ega Manageri Krakeni võitudest\n• Market Discount on nüüd maksimumis Lv38 juures\n• Teemandipood on tõlgitud kõikidesse keeltesse","de":"• Neu: Knallpose – Geschicklichkeits-Pose unter Einkaufen > Köder, 20 Stufen, bis zu x125 Fang\n• Neu: 3 kosmetische Posen für perfekte 20/20-Würfe mit der Knallpose\n• Neues Sonderereignis: Patient Tide\n• Das Event Herbstinsel startet am 9. November\n• Behoben: Mini Kraken Bobber konnte bei automatischen, Offline- oder Manager-Kraken-Siegen nicht fallen\n• Market Discount ist jetzt bei Lv38 maximal\n• Diamantenladen in alle Sprachen übersetzt","el":"• Νέο: Φελλός παφλασμού – φελλός δεξιοτεχνίας στο Κατάστημα > Δόλωμα, 20 επίπεδα, έως x125 ψάρεμα\n• Νέο: 3 διακοσμητικοί φελλοί για τέλειες ρίψεις 20/20 με τον Φελλό παφλασμού\n• Νέα ειδική εκδήλωση: Patient Tide\n• Η εκδήλωση Φθινοπωρινό Νησί ξεκινά στις 9 Νοεμβρίου\n• Διορθώθηκε: το Mini Kraken Bobber δεν έπεφτε από αυτόματες, εκτός σύνδεσης ή Manager νίκες Kraken\n• Το Market Discount φτάνει πλέον στο μέγιστο στο Lv38\n• Το Κατάστημα διαμαντιών μεταφράστηκε σε όλες τις γλώσσες","es":"• Nuevo: Flotador sonoro – flotador de habilidad en Tienda > Cebo, 20 niveles, hasta x125 de captura\n• Nuevo: 3 flotadores cosméticos por lanzamientos perfectos 20/20 con el Flotador sonoro\n• Nuevo evento especial: Patient Tide\n• El evento Isla de Otoño empieza el 9 de noviembre\n• Corregido: Mini Kraken Bobber no podía salir en victorias de Kraken automáticas, sin conexión o del Manager\n• Market Discount ahora llega al máximo en Lv38\n• Tienda de diamantes traducida a todos los idiomas","fr":"• Nouveau : Flotteur popper – flotteur d’adresse dans Boutique > Appât, 20 niveaux, jusqu’à x125 de prise\n• Nouveau : 3 flotteurs cosmétiques pour des lancers parfaits 20/20 au Flotteur popper\n• Nouvel événement spécial : Patient Tide\n• L’événement Île d’automne commence le 9 novembre\n• Corrigé : le Mini Kraken Bobber ne pouvait pas tomber lors des victoires Kraken automatiques, hors ligne ou du Manager\n• Market Discount est maintenant au maximum au Lv38\n• Magasin de diamants traduit dans toutes les langues","id":"• Baru: Pelampung letup – pelampung keterampilan di Berbelanja > Umpan, 20 tingkat, tangkapan hingga x125\n• Baru: 3 pelampung kosmetik untuk lemparan sempurna 20/20 dengan Pelampung letup\n• Event khusus baru: Patient Tide\n• Event Pulau Musim Gugur dimulai 9 November\n• Diperbaiki: Mini Kraken Bobber tidak bisa didapat dari kemenangan Kraken otomatis, offline, atau Manager\n• Market Discount kini maksimal di Lv38\n• Toko Berlian kini diterjemahkan ke semua bahasa","it":"• Nuovo: Galleggiante popper – galleggiante di abilità in Negozio > Esca, 20 livelli, fino a x125 di pescato\n• Nuovo: 3 galleggianti cosmetici per lanci perfetti 20/20 con il Galleggiante popper\n• Nuovo evento speciale: Patient Tide\n• L’evento Isola d’Autunno inizia il 9 novembre\n• Corretto: il Mini Kraken Bobber non poteva uscire dalle vittorie Kraken automatiche, offline o del Manager\n• Market Discount ora arriva al massimo al Lv38\n• Negozio di diamanti tradotto in tutte le lingue","ja":"• 新機能：ポッピングコルク – ショップ > ベイトのスキル釣りウキ、20段階、最大x125の釣果\n• 新機能：ポッピングコルクで完璧な20/20キャストを達成すると3種類のコスメウキ\n• 新しい特別イベント：Patient Tide\n• 秋の島イベントは11月9日開始\n• 修正：自動・オフライン・Managerでのクラーケン勝利で Mini Kraken Bobber が出なかった問題\n• Market Discount の上限が Lv38 になりました\n• ダイヤモンドストアを全言語に翻訳","ko":"• 신규: 팝핑 코르크 – 쇼핑 > 미끼의 실력 낚시 찌, 20단계, 최대 x125 어획\n• 신규: 팝핑 코르크로 완벽한 20/20 캐스팅 시 코스메틱 찌 3종\n• 새 특별 이벤트: Patient Tide\n• 가을 섬 이벤트 11월 9일 시작\n• 수정: 자동, 오프라인, Manager 크라켄 승리에서 Mini Kraken Bobber가 나오지 않던 문제\n• Market Discount 최대 레벨이 이제 Lv38입니다\n• 다이아몬드 판매점이 모든 언어로 번역되었습니다","nl":"• Nieuw: Ploppende dobber – vaardigheidsdobber in Winkel > Aas, 20 niveaus, tot x125 vangst\n• Nieuw: 3 cosmetische dobbers voor perfecte 20/20-worpen met de Ploppende dobber\n• Nieuw speciaal evenement: Patient Tide\n• Het evenement Herfsteiland start op 9 november\n• Opgelost: Mini Kraken Bobber kon niet vallen bij automatische, offline of Manager-Krakenoverwinningen\n• Market Discount is nu maximaal op Lv38\n• Diamantwinkel vertaald in alle talen","pl":"• Nowość: Spławik popper – spławik zręcznościowy w Sklep > Przynęta, 20 poziomów, do x125 połowu\n• Nowość: 3 kosmetyczne spławiki za perfekcyjne rzuty 20/20 Spławikiem popper\n• Nowe wydarzenie specjalne: Patient Tide\n• Wydarzenie Jesienna Wyspa startuje 9 listopada\n• Naprawiono: Mini Kraken Bobber nie mógł wypaść z automatycznych, offline ani Managerowych zwycięstw nad Krakenem\n• Market Discount osiąga teraz maksimum na Lv38\n• Sklep z diamentami przetłumaczony na wszystkie języki","pt-BR":"• Novo: Boia de estalo – boia de habilidade em Loja > Isca, 20 níveis, até x125 de captura\n• Novo: 3 boias cosméticas por lançamentos perfeitos 20/20 com a Boia de estalo\n• Novo evento especial: Patient Tide\n• O evento Ilha do Outono começa em 9 de novembro\n• Corrigido: o Mini Kraken Bobber não caía em vitórias contra o Kraken automáticas, offline ou do Manager\n• Market Discount agora chega ao máximo no Lv38\n• Loja de diamantes traduzida para todos os idiomas","th":"• ใหม่: ทุ่นป๊อปปิ้ง – ทุ่นตกปลาแบบใช้ทักษะใน ร้านค้า > เหยื่อ, 20 ระดับ, ได้ปลาสูงสุด x125\n• ใหม่: ทุ่นตกแต่ง 3 แบบสำหรับการเหวี่ยงสมบูรณ์แบบ 20/20 ด้วยทุ่นป๊อปปิ้ง\n• กิจกรรมพิเศษใหม่: Patient Tide\n• กิจกรรมเกาะฤดูใบไม้ร่วงเริ่ม 9 พฤศจิกายน\n• แก้ไข: Mini Kraken Bobber ไม่ดรอปจากชัยชนะ Kraken แบบอัตโนมัติ ออฟไลน์ หรือโดย Manager\n• Market Discount สูงสุดที่ Lv38 แล้ว\n• แปลร้านเพชรเป็นทุกภาษาแล้ว","tr":"• Yeni: Patlatmalı şamandıra – Mağaza > Yem bölümünde beceri şamandırası, 20 seviye, x125’e kadar av\n• Yeni: Patlatmalı şamandıra ile kusursuz 20/20 atışlar için 3 kozmetik şamandıra\n• Yeni özel etkinlik: Patient Tide\n• Sonbahar Adası etkinliği 9 Kasım’da başlıyor\n• Düzeltildi: Mini Kraken Bobber otomatik, çevrimdışı veya Manager Kraken zaferlerinden düşmüyordu\n• Market Discount artık Lv38’de maksimum\n• Elmas Mağazası tüm dillere çevrildi","vi":"• Mới: Phao tạo tiếng – phao câu kỹ năng trong Cửa hàng > Mồi, 20 cấp, sản lượng tới x125\n• Mới: 3 phao trang trí cho cú quăng hoàn hảo 20/20 bằng Phao tạo tiếng\n• Sự kiện đặc biệt mới: Patient Tide\n• Sự kiện Đảo Mùa Thu bắt đầu ngày 9 tháng 11\n• Đã sửa: Mini Kraken Bobber không rơi ra từ chiến thắng Kraken tự động, ngoại tuyến hoặc do Manager\n• Market Discount giờ đạt tối đa ở Lv38\n• Cửa hàng kim cương đã được dịch sang mọi ngôn ngữ","zh-CN":"• 新增：爆水浮标 – 商店 > 诱饵中的技巧钓鱼浮标，20 级，渔获最高 x125\n• 新增：用爆水浮标完成完美 20/20 抛竿可获得 3 款外观浮标\n• 新特别活动：Patient Tide\n• 秋之岛活动将于 11 月 9 日开始\n• 修复：自动、离线或 Manager 击败克拉肯时无法掉落 Mini Kraken Bobber 的问题\n• Market Discount 现在在 Lv38 达到上限\n• 钻石店已翻译为所有语言","zh-TW":"• 新增：爆水浮標 – 商店 > 誘餌中的技巧釣魚浮標，20 級，漁獲最高 x125\n• 新增：用爆水浮標完成完美 20/20 拋竿可獲得 3 款外觀浮標\n• 新特別活動：Patient Tide\n• 秋之島活動將於 11 月 9 日開始\n• 修正：自動、離線或 Manager 擊敗克拉肯時無法掉落 Mini Kraken Bobber 的問題\n• Market Discount 現在在 Lv38 達到上限\n• 鑽石店已翻譯為所有語言"} },
  { build: 630, date: "2026-11-05", texts: {"en":"• Fixed: Jeweler menu was empty when Prestige Focus was active\n• New: crystal storage progress bar next to the fish storage bar\n• Shop: bonus text no longer gets cut off in landscape mode","et":"• Parandatud: Jeweler menüü oli tühi, kui Prestige Focus oli aktiivne\n• Uus: kristallide lao edenemisriba kalade lao riba kõrval\n• Pood: boonuse tekst ei lähe enam landscape režiimis pooleks","de":"• Behoben: Das Jeweler-Menü war leer, wenn Prestige Focus aktiv war\n• Neu: Fortschrittsbalken für das Kristalllager neben dem Fischlager-Balken\n• Shop: Bonustext wird im Querformat nicht mehr abgeschnitten","el":"• Διορθώθηκε: Το μενού Jeweler ήταν άδειο όταν το Prestige Focus ήταν ενεργό\n• Νέο: μπάρα προόδου αποθήκης κρυστάλλων δίπλα στη μπάρα αποθήκης ψαριών\n• Κατάστημα: το κείμενο μπόνους δεν κόβεται πλέον σε οριζόντια προβολή","es":"• Corregido: el menú Jeweler aparecía vacío con Prestige Focus activo\n• Nuevo: barra de progreso del almacén de cristales junto a la del almacén de peces\n• Tienda: el texto de bonificación ya no se corta en modo horizontal","fr":"• Corrigé : le menu Jeweler était vide quand Prestige Focus était actif\n• Nouveau : barre de progression du stockage de cristaux à côté de celle du stockage de poissons\n• Boutique : le texte de bonus n’est plus coupé en mode paysage","id":"• Diperbaiki: menu Jeweler kosong saat Prestige Focus aktif\n• Baru: bilah progres penyimpanan kristal di samping bilah penyimpanan ikan\n• Toko: teks bonus tidak lagi terpotong dalam mode lanskap","it":"• Corretto: il menu Jeweler era vuoto con Prestige Focus attivo\n• Nuovo: barra di avanzamento del deposito cristalli accanto a quella del deposito pesci\n• Negozio: il testo del bonus non viene più tagliato in modalità orizzontale","ja":"• 修正：Prestige Focus が有効なときに Jeweler メニューが空になる問題\n• 新機能：魚の保管バーの横にクリスタル保管の進行バーを追加\n• ショップ：横画面でボーナステキストが途切れなくなりました","ko":"• 수정: Prestige Focus가 활성화되어 있을 때 Jeweler 메뉴가 비어 있던 문제\n• 신규: 물고기 저장 바 옆에 크리스탈 저장 진행 바 추가\n• 상점: 가로 모드에서 보너스 텍스트가 더 이상 잘리지 않습니다","nl":"• Opgelost: het Jeweler-menu was leeg als Prestige Focus actief was\n• Nieuw: voortgangsbalk voor kristalopslag naast de visopslagbalk\n• Winkel: bonustekst wordt in liggende modus niet meer afgekapt","pl":"• Naprawiono: menu Jeweler było puste, gdy Prestige Focus był aktywny\n• Nowość: pasek postępu magazynu kryształów obok paska magazynu ryb\n• Sklep: tekst bonusu nie jest już ucinany w trybie poziomym","pt-BR":"• Corrigido: o menu Jeweler ficava vazio com o Prestige Focus ativo\n• Novo: barra de progresso do armazém de cristais ao lado da barra do armazém de peixes\n• Loja: o texto de bônus não é mais cortado no modo paisagem","th":"• แก้ไข: เมนู Jeweler ว่างเปล่าเมื่อเปิดใช้ Prestige Focus\n• ใหม่: แถบความคืบหน้าคลังคริสตัลข้างแถบคลังปลา\n• ร้านค้า: ข้อความโบนัสไม่ถูกตัดในโหมดแนวนอนอีกต่อไป","tr":"• Düzeltildi: Prestige Focus etkinken Jeweler menüsü boş görünüyordu\n• Yeni: balık deposu çubuğunun yanında kristal deposu ilerleme çubuğu\n• Mağaza: bonus metni yatay modda artık kesilmiyor","vi":"• Đã sửa: menu Jeweler bị trống khi Prestige Focus đang bật\n• Mới: thanh tiến trình kho pha lê bên cạnh thanh kho cá\n• Cửa hàng: văn bản thưởng không còn bị cắt ở chế độ ngang","zh-CN":"• 修复：启用 Prestige Focus 时 Jeweler 菜单为空的问题\n• 新增：鱼类仓库进度条旁新增水晶仓库进度条\n• 商店：横屏模式下加成文字不再被截断","zh-TW":"• 修正：啟用 Prestige Focus 時 Jeweler 選單為空的問題\n• 新增：魚類倉庫進度條旁新增水晶倉庫進度條\n• 商店：橫向模式下加成文字不再被截斷"} },
  { build: 629, date: "2026-11-04", texts: {"en":"• New: Crystal Throne Room after Reputation 50 - endless upgrades that keep raising your Reputation bonuses\n• Harbor Crate: new Mythic tier and new items - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 new permanent items for fish sell value, crystal sell value, Prestige pearls, automation speed and storage - use them from the inventory, see them in the Upgrades tab\n• Zone unlock rewards: Diamonds, Automation Income Tokens and Patience Hourglasses for every zone you unlock\n• 6 daily quests and 2 weekly quests\n• ACI Monthly Grand Prize: the top 5 players of each month win Diamonds\n• Pets: manual fishing can cut up to 30 minutes from the pet skill cooldown, new Ghost Dog item Spectral Anchor, Mini Kraken unlocks at 20 vaults\n• Various bug fixes and optimizations","et":"• Uus: Crystal Throne Room pärast Reputation 50 - lõputud täiendused, mis tõstavad Reputationi boonuseid edasi\n• Harbor Crate: uus Mythic tase ja uued itemid - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 uut püsivat itemit kala ja kristallide müügihinnale, Prestige'i pärlitele, automatsiooni kiirusele ja hoidlale - kasuta neid inventarist, näed neid Upgrades-tabis\n• Tsoonide avamise preemiad: teemandid, Automation Income Tokenid ja Patience Hourglassid iga avatud tsooni eest\n• 6 päevast ja 2 nädalast questi\n• ACI Monthly Grand Prize: iga kuu 5 parimat mängijat võidavad teemante\n• Petid: käsitsi püük võib peti skilli cooldownist maha võtta kuni 30 minutit, uus Ghost Dogi item Spectral Anchor, Mini Kraken avaneb 20 vaultiga\n• Erinevad veaparandused ja optimeerimised","de":"• Neu: Crystal Throne Room ab Reputation 50 - endlose Verbesserungen, die deine Reputationsboni weiter steigern\n• Harbor Crate: neue Mythic-Stufe und neue Items - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 neue dauerhafte Items für Fisch-Verkaufswert, Kristall-Verkaufswert, Prestige-Perlen, Automatisierungsgeschwindigkeit und Lager - im Inventar verwenden, im Upgrades-Tab ansehen\n• Belohnungen für freigeschaltete Zonen: Diamanten, Automation Income Tokens und Patience Hourglasses für jede neue Zone\n• 6 tägliche und 2 wöchentliche Quests\n• ACI Monthly Grand Prize: die besten 5 Spieler jedes Monats gewinnen Diamanten\n• Haustiere: manuelles Angeln kann die Abklingzeit der Haustier-Fähigkeit um bis zu 30 Minuten verkürzen, neues Ghost Dog-Item Spectral Anchor, Mini Kraken wird mit 20 Tresoren freigeschaltet\n• Verschiedene Fehlerbehebungen und Optimierungen","el":"• Νέο: Crystal Throne Room μετά το Reputation 50 - ατελείωτες αναβαθμίσεις που αυξάνουν συνεχώς τα μπόνους Reputation\n• Harbor Crate: νέα βαθμίδα Mythic και νέα αντικείμενα - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 νέα μόνιμα αντικείμενα για τιμή πώλησης ψαριών, τιμή πώλησης κρυστάλλων, μαργαριτάρια Prestige, ταχύτητα αυτοματισμού και αποθήκευση - χρησιμοποίησέ τα από το inventory, δες τα στην καρτέλα Upgrades\n• Ανταμοιβές ξεκλειδώματος ζωνών: Διαμάντια, Automation Income Tokens και Patience Hourglasses για κάθε ζώνη που ξεκλειδώνεις\n• 6 ημερήσιες και 2 εβδομαδιαίες αποστολές\n• ACI Monthly Grand Prize: οι 5 καλύτεροι παίκτες κάθε μήνα κερδίζουν Διαμάντια\n• Κατοικίδια: το χειροκίνητο ψάρεμα μειώνει έως 30 λεπτά την αναμονή της ικανότητας κατοικιδίου, νέο αντικείμενο Ghost Dog Spectral Anchor, το Mini Kraken ξεκλειδώνει με 20 θησαυροφυλάκια\n• Διάφορες διορθώσεις σφαλμάτων και βελτιστοποιήσεις","es":"• Nuevo: Crystal Throne Room tras Reputación 50 - mejoras infinitas que siguen aumentando tus bonificaciones de Reputación\n• Harbor Crate: nuevo nivel Mítico y nuevos objetos - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 nuevos objetos permanentes para el valor de venta de peces y cristales, perlas de Prestigio, velocidad de automatización y almacenamiento - úsalos desde el inventario y míralos en la pestaña Upgrades\n• Recompensas por desbloquear zonas: Diamantes, Automation Income Tokens y Patience Hourglasses por cada zona que desbloquees\n• 6 misiones diarias y 2 semanales\n• ACI Monthly Grand Prize: los 5 mejores jugadores de cada mes ganan Diamantes\n• Mascotas: pescar manualmente reduce hasta 30 minutos la recarga de la habilidad de la mascota, nuevo objeto del Perro Fantasma Spectral Anchor, el Mini Kraken se desbloquea con 20 bóvedas\n• Varias correcciones de errores y optimizaciones","fr":"• Nouveau : Crystal Throne Room après Réputation 50 - des améliorations sans fin qui augmentent encore vos bonus de Réputation\n• Harbor Crate : nouveau rang Mythique et nouveaux objets - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate : 5 nouveaux objets permanents pour la valeur de vente des poissons et des cristaux, les perles de Prestige, la vitesse d'automatisation et le stockage - à utiliser depuis l'inventaire, visibles dans l'onglet Upgrades\n• Récompenses de déblocage de zones : Diamants, Automation Income Tokens et Patience Hourglasses pour chaque zone débloquée\n• 6 quêtes quotidiennes et 2 quêtes hebdomadaires\n• ACI Monthly Grand Prize : les 5 meilleurs joueurs de chaque mois gagnent des Diamants\n• Familiers : la pêche manuelle peut réduire jusqu'à 30 minutes la recharge de la compétence du familier, nouvel objet du Chien fantôme Spectral Anchor, le Mini Kraken se débloque avec 20 coffres\n• Diverses corrections de bugs et optimisations","id":"• Baru: Crystal Throne Room setelah Reputation 50 - upgrade tanpa batas yang terus menaikkan bonus Reputation\n• Harbor Crate: tingkat Mythic baru dan item baru - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 item permanen baru untuk nilai jual ikan, nilai jual kristal, mutiara Prestige, kecepatan otomatisasi, dan penyimpanan - gunakan dari inventaris, lihat di tab Upgrades\n• Hadiah membuka zona: Berlian, Automation Income Token, dan Patience Hourglass untuk setiap zona yang dibuka\n• 6 misi harian dan 2 misi mingguan\n• ACI Monthly Grand Prize: 5 pemain teratas setiap bulan memenangkan Berlian\n• Pet: memancing manual dapat memangkas cooldown skill pet hingga 30 menit, item Ghost Dog baru Spectral Anchor, Mini Kraken terbuka dengan 20 brankas\n• Berbagai perbaikan bug dan optimasi","it":"• Novità: Crystal Throne Room dopo Reputazione 50 - potenziamenti infiniti che aumentano ancora i bonus Reputazione\n• Harbor Crate: nuovo livello Mitico e nuovi oggetti - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 nuovi oggetti permanenti per valore di vendita di pesci e cristalli, perle Prestigio, velocità di automazione e magazzino - usali dall'inventario, li trovi nella scheda Upgrades\n• Ricompense per lo sblocco delle zone: Diamanti, Automation Income Token e Patience Hourglass per ogni zona sbloccata\n• 6 missioni giornaliere e 2 settimanali\n• ACI Monthly Grand Prize: i 5 migliori giocatori di ogni mese vincono Diamanti\n• Animali: la pesca manuale può ridurre fino a 30 minuti la ricarica dell'abilità dell'animale, nuovo oggetto del Cane Fantasma Spectral Anchor, il Mini Kraken si sblocca con 20 caveau\n• Varie correzioni di bug e ottimizzazioni","ja":"• 新機能：Reputation 50以降のCrystal Throne Room - Reputationボーナスを上げ続けられる無限の強化\n• Harbor Crate：新しいMythicランクと新アイテム - Pet Whistle、Patience Hourglass、Harbor Storage、Treasure Room Expansion、Expedition Vessel Slot\n• Harbor Crate：魚の売値、クリスタルの売値、Prestigeパール、自動化速度、保管容量を上げる永久アイテム5種 - インベントリから使用し、Upgradesタブで確認\n• ゾーン解放報酬：ゾーンを解放するたびにダイヤ、Automation Income Token、Patience Hourglassを獲得\n• デイリークエスト6個、ウィークリークエスト2個\n• ACI Monthly Grand Prize：毎月上位5名のプレイヤーがダイヤを獲得\n• ペット：手動釣りでペットスキルのクールダウンを最大30分短縮、Ghost Dogの新アイテムSpectral Anchor、Mini Krakenは金庫20個で解放\n• 各種バグ修正と最適化","ko":"• 신규: Reputation 50 이후 Crystal Throne Room - Reputation 보너스를 계속 올려 주는 끝없는 업그레이드\n• Harbor Crate: 새로운 Mythic 등급과 새 아이템 - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 물고기 판매가, 크리스탈 판매가, Prestige 진주, 자동화 속도, 저장 공간을 올리는 영구 아이템 5종 - 인벤토리에서 사용하고 Upgrades 탭에서 확인\n• 지역 해금 보상: 지역을 해금할 때마다 다이아몬드, Automation Income Token, Patience Hourglass 지급\n• 일일 퀘스트 6개와 주간 퀘스트 2개\n• ACI Monthly Grand Prize: 매달 상위 5명의 플레이어가 다이아몬드 획득\n• 펫: 수동 낚시로 펫 스킬 재사용 대기시간을 최대 30분 단축, Ghost Dog 신규 아이템 Spectral Anchor, Mini Kraken은 금고 20개로 해금\n• 다양한 버그 수정 및 최적화","nl":"• Nieuw: Crystal Throne Room na Reputation 50 - eindeloze upgrades die je Reputation-bonussen blijven verhogen\n• Harbor Crate: nieuwe Mythic-rang en nieuwe items - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 nieuwe permanente items voor verkoopwaarde van vis en kristallen, Prestige-parels, automatiseringssnelheid en opslag - gebruik ze vanuit de inventaris, bekijk ze in het tabblad Upgrades\n• Beloningen voor het ontgrendelen van zones: Diamanten, Automation Income Tokens en Patience Hourglasses voor elke ontgrendelde zone\n• 6 dagelijkse en 2 wekelijkse quests\n• ACI Monthly Grand Prize: de 5 beste spelers van elke maand winnen Diamanten\n• Huisdieren: handmatig vissen kan de cooldown van de huisdiervaardigheid met tot 30 minuten verkorten, nieuw Ghost Dog-item Spectral Anchor, Mini Kraken wordt ontgrendeld met 20 kluizen\n• Diverse bugfixes en optimalisaties","pl":"• Nowość: Crystal Throne Room po Reputacji 50 - nieskończone ulepszenia, które dalej zwiększają premie z Reputacji\n• Harbor Crate: nowa ranga Mityczna i nowe przedmioty - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 nowych stałych przedmiotów zwiększających cenę ryb i kryształów, perły z Prestiżu, szybkość automatyzacji i magazyn - używaj ich z ekwipunku, sprawdzaj w zakładce Upgrades\n• Nagrody za odblokowanie stref: Diamenty, Automation Income Tokens i Patience Hourglasses za każdą odblokowaną strefę\n• 6 zadań dziennych i 2 tygodniowe\n• ACI Monthly Grand Prize: 5 najlepszych graczy każdego miesiąca wygrywa Diamenty\n• Zwierzaki: ręczne łowienie skraca czas odnowienia umiejętności zwierzaka nawet o 30 minut, nowy przedmiot Ducha-Psa Spectral Anchor, Mini Kraken odblokowuje się po 20 skarbcach\n• Różne poprawki błędów i optymalizacje","pt-BR":"• Novo: Crystal Throne Room após Reputação 50 - melhorias infinitas que continuam aumentando seus bônus de Reputação\n• Harbor Crate: novo nível Mítico e novos itens - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 novos itens permanentes para valor de venda de peixes e cristais, pérolas de Prestígio, velocidade de automação e armazenamento - use-os pelo inventário e veja-os na aba Upgrades\n• Recompensas por desbloquear zonas: Diamantes, Automation Income Tokens e Patience Hourglasses a cada zona desbloqueada\n• 6 missões diárias e 2 semanais\n• ACI Monthly Grand Prize: os 5 melhores jogadores de cada mês ganham Diamantes\n• Mascotes: pescar manualmente reduz em até 30 minutos a recarga da habilidade do mascote, novo item do Cão Fantasma Spectral Anchor, o Mini Kraken é desbloqueado com 20 cofres\n• Diversas correções de bugs e otimizações","th":"• ใหม่: Crystal Throne Room หลัง Reputation 50 - อัปเกรดไม่จำกัดที่เพิ่มโบนัส Reputation ต่อไปเรื่อย ๆ\n• Harbor Crate: ระดับ Mythic ใหม่และไอเทมใหม่ - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: ไอเทมถาวรใหม่ 5 ชิ้นสำหรับราคาขายปลา ราคาขายคริสตัล ไข่มุก Prestige ความเร็วระบบอัตโนมัติ และพื้นที่เก็บ - ใช้จากคลังไอเทม และดูได้ในแท็บ Upgrades\n• รางวัลปลดล็อกโซน: เพชร, Automation Income Token และ Patience Hourglass ทุกครั้งที่ปลดล็อกโซน\n• เควสรายวัน 6 เควส และเควสรายสัปดาห์ 2 เควส\n• ACI Monthly Grand Prize: ผู้เล่น 5 อันดับแรกของทุกเดือนได้รับเพชร\n• สัตว์เลี้ยง: การตกปลาเองช่วยลดคูลดาวน์สกิลสัตว์เลี้ยงได้สูงสุด 30 นาที ไอเทมใหม่ของ Ghost Dog คือ Spectral Anchor และ Mini Kraken ปลดล็อกเมื่อเปิดห้องนิรภัย 20 ห้อง\n• แก้ไขบั๊กและปรับปรุงประสิทธิภาพหลายอย่าง","tr":"• Yeni: Reputation 50 sonrası Crystal Throne Room - Reputation bonuslarını artırmaya devam eden sonsuz geliştirmeler\n• Harbor Crate: yeni Mythic seviyesi ve yeni eşyalar - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: balık ve kristal satış değeri, Prestige incileri, otomasyon hızı ve depolama için 5 yeni kalıcı eşya - envanterden kullan, Upgrades sekmesinde gör\n• Bölge açma ödülleri: açtığın her bölge için Elmas, Automation Income Token ve Patience Hourglass\n• 6 günlük ve 2 haftalık görev\n• ACI Monthly Grand Prize: her ayın en iyi 5 oyuncusu Elmas kazanır\n• Evcil hayvanlar: manuel balık tutmak evcil hayvan yeteneğinin bekleme süresini 30 dakikaya kadar kısaltır, yeni Hayalet Köpek eşyası Spectral Anchor, Mini Kraken 20 kasa ile açılır\n• Çeşitli hata düzeltmeleri ve optimizasyonlar","vi":"• Mới: Crystal Throne Room sau Reputation 50 - nâng cấp không giới hạn giúp tiếp tục tăng thưởng Reputation\n• Harbor Crate: cấp Mythic mới và vật phẩm mới - Pet Whistle, Patience Hourglass, Harbor Storage, Treasure Room Expansion, Expedition Vessel Slot\n• Harbor Crate: 5 vật phẩm vĩnh viễn mới tăng giá bán cá, giá bán pha lê, ngọc trai Prestige, tốc độ tự động và kho chứa - dùng từ túi đồ, xem trong tab Upgrades\n• Thưởng mở khóa khu vực: Kim cương, Automation Income Token và Patience Hourglass cho mỗi khu vực bạn mở\n• 6 nhiệm vụ hằng ngày và 2 nhiệm vụ hằng tuần\n• ACI Monthly Grand Prize: 5 người chơi đứng đầu mỗi tháng nhận Kim cương\n• Thú cưng: câu cá thủ công có thể giảm tới 30 phút thời gian hồi kỹ năng thú cưng, vật phẩm Ghost Dog mới Spectral Anchor, Mini Kraken mở khóa khi mở 20 kho báu\n• Nhiều bản sửa lỗi và tối ưu hóa","zh-CN":"• 新内容：Reputation 50 后开放 Crystal Throne Room - 无限升级，持续提升 Reputation 加成\n• Harbor Crate：新增 Mythic 稀有度和新物品 - Pet Whistle、Patience Hourglass、Harbor Storage、Treasure Room Expansion、Expedition Vessel Slot\n• Harbor Crate：新增 5 件永久物品，提升鱼类售价、水晶售价、Prestige 珍珠、自动化速度和存储 - 在背包中使用，在 Upgrades 标签中查看\n• 区域解锁奖励：每解锁一个区域即可获得钻石、Automation Income Token 和 Patience Hourglass\n• 6 个每日任务和 2 个每周任务\n• ACI Monthly Grand Prize：每月前 5 名玩家赢得钻石\n• 宠物：手动钓鱼最多可减少 30 分钟宠物技能冷却，Ghost Dog 新物品 Spectral Anchor，Mini Kraken 在开启 20 个宝库后解锁\n• 多项错误修复和优化","zh-TW":"• 新內容：Reputation 50 後開放 Crystal Throne Room - 無限升級，持續提升 Reputation 加成\n• Harbor Crate：新增 Mythic 稀有度與新物品 - Pet Whistle、Patience Hourglass、Harbor Storage、Treasure Room Expansion、Expedition Vessel Slot\n• Harbor Crate：新增 5 件永久物品，提升魚類售價、水晶售價、Prestige 珍珠、自動化速度與儲存 - 在背包中使用，在 Upgrades 分頁中查看\n• 區域解鎖獎勵：每解鎖一個區域即可獲得鑽石、Automation Income Token 與 Patience Hourglass\n• 6 個每日任務與 2 個每週任務\n• ACI Monthly Grand Prize：每月前 5 名玩家贏得鑽石\n• 寵物：手動釣魚最多可減少 30 分鐘寵物技能冷卻，Ghost Dog 新物品 Spectral Anchor，Mini Kraken 在開啟 20 個寶庫後解鎖\n• 多項錯誤修正與最佳化"} },
  { build: 618, date: "2026-11-02", texts: {"en":"• New Menu Style is now on by default (you can switch it off in Settings)\n• Tier 1 Treasure Maps can now be crafted from fragments right away, no need to reach Emerald Cavern first\n• Shop sorting now keeps fish and crystal items in their own groups\n• Fish storage counter now has a fill bar\n• Fixed: false \"Newer Save Found\" popup for players using only one device\n• Fixed: \"Auto Fisher Detected\" warning appearing during normal tapping\n• Removed the unreliable Forgotten Isle discovery notification\n• iPad: fixed the fish storage counter going off screen and the title screen button overlapping the logo","et":"• Uus menüüstiil on nüüd vaikimisi sees (seadetes saab selle välja lülitada)\n• 1. taseme aardekaarte saab nüüd fragmentidest kohe valmistada, Emerald Caverni pole vaja\n• Poe sorteerimine hoiab kala- ja kristalliesemed eraldi gruppides\n• Kalade laoloenduril on nüüd täitumisriba\n• Parandatud: vale \"Newer Save Found\" hüpikaken ühe seadme kasutajatele\n• Parandatud: \"Auto Fisher Detected\" hoiatus tavalise koputamise ajal\n• Eemaldatud ebausaldusväärne Forgotten Isle'i avastamise teavitus\n• iPad: kalade loendur ei lähe enam ekraanilt välja ja avaekraani nupp ei kata enam logo","de":"• Der neue Menüstil ist jetzt standardmäßig aktiv (in den Einstellungen abschaltbar)\n• Schatzkarten der Stufe 1 können jetzt sofort aus Fragmenten hergestellt werden, Emerald Cavern ist nicht mehr nötig\n• Die Shop-Sortierung hält Fisch- und Kristallgegenstände in eigenen Gruppen\n• Der Fischlager-Zähler hat jetzt einen Füllbalken\n• Behoben: fälschliches Popup \"Newer Save Found\" für Spieler mit nur einem Gerät\n• Behoben: Warnung \"Auto Fisher Detected\" beim normalen Tippen\n• Die unzuverlässige Benachrichtigung zur Entdeckung der Forgotten Isle wurde entfernt\n• iPad: Der Fischlager-Zähler ragt nicht mehr aus dem Bildschirm und die Schaltfläche auf dem Startbildschirm überdeckt nicht mehr das Logo","el":"• Το νέο στυλ μενού είναι πλέον ενεργό από προεπιλογή (μπορείτε να το απενεργοποιήσετε στις Ρυθμίσεις)\n• Οι χάρτες θησαυρού επιπέδου 1 κατασκευάζονται πλέον αμέσως από θραύσματα, χωρίς να χρειάζεται το Emerald Cavern\n• Η ταξινόμηση στο κατάστημα κρατά τα αντικείμενα ψαριών και κρυστάλλων σε ξεχωριστές ομάδες\n• Ο μετρητής αποθήκης ψαριών έχει πλέον μπάρα πληρότητας\n• Διορθώθηκε: λανθασμένο αναδυόμενο \"Newer Save Found\" για παίκτες με μία μόνο συσκευή\n• Διορθώθηκε: η προειδοποίηση \"Auto Fisher Detected\" κατά το κανονικό πάτημα\n• Αφαιρέθηκε η αναξιόπιστη ειδοποίηση ανακάλυψης του Forgotten Isle\n• iPad: ο μετρητής αποθήκης ψαριών δεν βγαίνει πλέον εκτός οθόνης και το κουμπί της αρχικής οθόνης δεν καλύπτει πλέον το λογότυπο","es":"• El nuevo estilo de menú ahora está activado por defecto (puedes desactivarlo en Ajustes)\n• Los mapas del tesoro de nivel 1 ya se pueden fabricar con fragmentos desde el principio, sin necesidad de llegar a Emerald Cavern\n• El orden de la tienda mantiene los objetos de peces y de cristales en grupos separados\n• El contador del almacén de peces ahora tiene una barra de llenado\n• Corregido: aviso falso \"Newer Save Found\" para jugadores con un solo dispositivo\n• Corregido: la advertencia \"Auto Fisher Detected\" aparecía al tocar con normalidad\n• Eliminada la notificación poco fiable de descubrimiento de la Forgotten Isle\n• iPad: el contador del almacén de peces ya no se sale de la pantalla y el botón de la pantalla de inicio ya no tapa el logotipo","fr":"• Le nouveau style de menu est désormais activé par défaut (désactivable dans les Paramètres)\n• Les cartes au trésor de niveau 1 peuvent désormais être fabriquées à partir de fragments dès le début, sans atteindre l'Emerald Cavern\n• Le tri de la boutique garde les objets de poissons et de cristaux dans des groupes séparés\n• Le compteur de stockage de poissons a maintenant une barre de remplissage\n• Corrigé : fausse fenêtre « Newer Save Found » pour les joueurs n'utilisant qu'un seul appareil\n• Corrigé : l'avertissement « Auto Fisher Detected » lors de tapotements normaux\n• Suppression de la notification peu fiable de découverte de la Forgotten Isle\n• iPad : le compteur de stockage de poissons ne dépasse plus de l'écran et le bouton de l'écran titre ne recouvre plus le logo","id":"• Gaya Menu Baru kini aktif secara default (bisa dimatikan di Pengaturan)\n• Peta Harta Karun Tingkat 1 kini bisa dibuat dari fragmen sejak awal, tanpa perlu mencapai Emerald Cavern\n• Pengurutan toko kini memisahkan item ikan dan kristal ke grup masing-masing\n• Penghitung penyimpanan ikan kini memiliki bilah isi\n• Diperbaiki: popup \"Newer Save Found\" yang salah untuk pemain yang hanya memakai satu perangkat\n• Diperbaiki: peringatan \"Auto Fisher Detected\" muncul saat mengetuk secara normal\n• Notifikasi penemuan Forgotten Isle yang tidak andal telah dihapus\n• iPad: penghitung penyimpanan ikan tidak lagi keluar layar dan tombol di layar judul tidak lagi menutupi logo","it":"• Il nuovo stile dei menu è ora attivo di default (disattivabile nelle Impostazioni)\n• Le mappe del tesoro di livello 1 si possono ora creare dai frammenti fin da subito, senza dover raggiungere l'Emerald Cavern\n• L'ordinamento del negozio mantiene gli oggetti di pesci e cristalli in gruppi separati\n• Il contatore del magazzino pesci ha ora una barra di riempimento\n• Risolto: falso popup \"Newer Save Found\" per chi usa un solo dispositivo\n• Risolto: l'avviso \"Auto Fisher Detected\" durante i normali tocchi\n• Rimossa la notifica poco affidabile della scoperta della Forgotten Isle\n• iPad: il contatore del magazzino pesci non esce più dallo schermo e il pulsante della schermata iniziale non copre più il logo","ja":"• 新しいメニュースタイルがデフォルトでオンになりました（設定でオフにできます）\n• ティア1の宝の地図を最初から欠片で作れるようになりました（Emerald Cavernに到達する必要はありません）\n• ショップの並べ替えで、魚とクリスタルのアイテムが別々のグループに分かれるようになりました\n• 魚の保管数カウンターに容量バーが追加されました\n• 修正：1台の端末だけで遊ぶプレイヤーに誤って「Newer Save Found」ポップアップが表示される問題\n• 修正：通常のタップ中に「Auto Fisher Detected」警告が表示される問題\n• 信頼性の低いForgotten Isle発見通知を削除しました\n• iPad：魚の保管数カウンターが画面外にはみ出す問題と、タイトル画面のボタンがロゴに重なる問題を修正しました","ko":"• 새 메뉴 스타일이 이제 기본으로 켜집니다 (설정에서 끌 수 있습니다)\n• 1단계 보물 지도를 이제 처음부터 조각으로 제작할 수 있습니다. Emerald Cavern에 도달할 필요가 없습니다\n• 상점 정렬 시 물고기와 크리스탈 아이템이 각각의 그룹으로 나뉩니다\n• 물고기 보관함 카운터에 채움 막대가 추가되었습니다\n• 수정: 기기 한 대만 사용하는 플레이어에게 잘못 표시되던 \"Newer Save Found\" 팝업\n• 수정: 일반적인 탭 중에 나타나던 \"Auto Fisher Detected\" 경고\n• 신뢰할 수 없던 Forgotten Isle 발견 알림을 제거했습니다\n• iPad: 물고기 보관함 카운터가 화면 밖으로 벗어나던 문제와 시작 화면 버튼이 로고를 가리던 문제를 수정했습니다","nl":"• De nieuwe menustijl staat nu standaard aan (uit te zetten in Instellingen)\n• Schatkaarten van niveau 1 kun je nu meteen van fragmenten maken, Emerald Cavern is niet meer nodig\n• Sorteren in de winkel houdt vis- en kristalitems in eigen groepen\n• De teller voor visopslag heeft nu een vulbalk\n• Opgelost: onterechte pop-up \"Newer Save Found\" voor spelers met maar één apparaat\n• Opgelost: waarschuwing \"Auto Fisher Detected\" bij normaal tikken\n• De onbetrouwbare melding voor het ontdekken van de Forgotten Isle is verwijderd\n• iPad: de teller voor visopslag valt niet meer buiten het scherm en de knop op het startscherm bedekt het logo niet meer","pl":"• Nowy styl menu jest teraz domyślnie włączony (można go wyłączyć w Ustawieniach)\n• Mapy skarbów poziomu 1 można teraz tworzyć z fragmentów od samego początku, bez docierania do Emerald Cavern\n• Sortowanie w sklepie trzyma przedmioty rybne i kryształowe w osobnych grupach\n• Licznik magazynu ryb ma teraz pasek zapełnienia\n• Naprawiono: fałszywe okno \"Newer Save Found\" dla graczy korzystających z jednego urządzenia\n• Naprawiono: ostrzeżenie \"Auto Fisher Detected\" podczas zwykłego stukania\n• Usunięto zawodne powiadomienie o odkryciu Forgotten Isle\n• iPad: licznik magazynu ryb nie wychodzi już poza ekran, a przycisk na ekranie startowym nie zasłania już logo","pt-BR":"• O novo estilo de menu agora vem ativado por padrão (dá para desativar em Configurações)\n• Mapas do tesouro de nível 1 agora podem ser fabricados com fragmentos desde o início, sem precisar chegar à Emerald Cavern\n• A ordenação da loja mantém itens de peixes e de cristais em grupos separados\n• O contador do armazém de peixes agora tem uma barra de preenchimento\n• Corrigido: aviso falso \"Newer Save Found\" para jogadores que usam só um dispositivo\n• Corrigido: aviso \"Auto Fisher Detected\" ao tocar normalmente\n• Removida a notificação pouco confiável de descoberta da Forgotten Isle\n• iPad: o contador do armazém de peixes não sai mais da tela e o botão da tela inicial não cobre mais o logotipo","th":"• สไตล์เมนูใหม่เปิดใช้งานเป็นค่าเริ่มต้นแล้ว (ปิดได้ในการตั้งค่า)\n• ตอนนี้สามารถสร้างแผนที่สมบัติระดับ 1 จากชิ้นส่วนได้ตั้งแต่แรก ไม่ต้องไปถึง Emerald Cavern ก่อน\n• การเรียงลำดับในร้านค้าแยกไอเทมปลาและคริสตัลไว้ในกลุ่มของตัวเอง\n• ตัวนับที่เก็บปลามีแถบแสดงความจุแล้ว\n• แก้ไข: ป๊อปอัป \"Newer Save Found\" ที่แสดงผิดพลาดสำหรับผู้เล่นที่ใช้อุปกรณ์เดียว\n• แก้ไข: คำเตือน \"Auto Fisher Detected\" ที่ขึ้นระหว่างแตะตามปกติ\n• นำการแจ้งเตือนการค้นพบ Forgotten Isle ที่ไม่น่าเชื่อถือออกแล้ว\n• iPad: ตัวนับที่เก็บปลาไม่ล้นออกนอกจออีกต่อไป และปุ่มที่หน้าจอเริ่มต้นไม่บังโลโก้อีกแล้ว","tr":"• Yeni Menü Stili artık varsayılan olarak açık (Ayarlar'dan kapatabilirsiniz)\n• 1. seviye hazine haritaları artık en baştan parçalardan üretilebilir, Emerald Cavern'e ulaşmak gerekmez\n• Mağaza sıralaması balık ve kristal eşyalarını ayrı gruplarda tutar\n• Balık deposu sayacında artık doluluk çubuğu var\n• Düzeltildi: tek cihaz kullanan oyunculara yanlışlıkla çıkan \"Newer Save Found\" penceresi\n• Düzeltildi: normal dokunma sırasında çıkan \"Auto Fisher Detected\" uyarısı\n• Güvenilir olmayan Forgotten Isle keşif bildirimi kaldırıldı\n• iPad: balık deposu sayacı artık ekran dışına taşmıyor ve başlangıç ekranındaki düğme artık logoyu kapatmıyor","vi":"• Kiểu menu mới giờ được bật mặc định (có thể tắt trong Cài đặt)\n• Bản đồ kho báu cấp 1 giờ có thể chế tạo từ mảnh ngay từ đầu, không cần đến Emerald Cavern\n• Sắp xếp cửa hàng giờ giữ vật phẩm cá và pha lê ở các nhóm riêng\n• Bộ đếm kho cá giờ có thanh hiển thị mức đầy\n• Đã sửa: cửa sổ \"Newer Save Found\" hiện sai với người chơi chỉ dùng một thiết bị\n• Đã sửa: cảnh báo \"Auto Fisher Detected\" xuất hiện khi chạm bình thường\n• Đã gỡ bỏ thông báo phát hiện Forgotten Isle không đáng tin cậy\n• iPad: bộ đếm kho cá không còn tràn ra ngoài màn hình và nút ở màn hình bắt đầu không còn che logo","zh-CN":"• 新菜单样式现已默认开启（可在设置中关闭）\n• 一级藏宝图现在一开始就能用碎片制作，无需先到达 Emerald Cavern\n• 商店排序会将鱼类和水晶物品分别归入各自的分组\n• 鱼类仓库计数器现在带有填充条\n• 修复：仅使用一台设备的玩家错误弹出“Newer Save Found”的问题\n• 修复：正常点击时出现“Auto Fisher Detected”警告的问题\n• 移除了不可靠的 Forgotten Isle 发现通知\n• iPad：修复了鱼类仓库计数器超出屏幕以及标题画面按钮遮挡标志的问题","zh-TW":"• 新選單樣式現已預設開啟（可在設定中關閉）\n• 一級藏寶圖現在一開始就能用碎片製作，無需先抵達 Emerald Cavern\n• 商店排序會將魚類與水晶物品分別歸入各自的群組\n• 魚類倉庫計數器現在附有填充條\n• 修正：僅使用一台裝置的玩家錯誤跳出「Newer Save Found」的問題\n• 修正：正常點擊時出現「Auto Fisher Detected」警告的問題\n• 移除了不可靠的 Forgotten Isle 發現通知\n• iPad：修正了魚類倉庫計數器超出螢幕以及標題畫面按鈕遮住標誌的問題"} },
  { build: 605, date: "2026-10-30", texts: {"en":"• New: multi-device cloud sync protection — switching between phone and PC no longer risks a stale device overwriting your newer save. Settings → Account has new \"Save to Cloud\" / \"Load Cloud Save\" buttons\n• New: 3 new Abyss-tier Fish Storage units\n• New: \"Disable all legendary fish popups\" option, right on the popup itself\n• Fixed: Treasure Hunt \"Discovery Voyages\" mission getting stuck at 0 for auto-manager/offline players\n• Fixed: Ghost Ship / Kraken Hunt auto-claim and offline progress not counting toward Sequential Missions\n• Fixed: a missed Anglers Competition Island reward popup, a visual glitch entering from an isle, and a cloud-save sync error\n• Fixed: Treasure Goblin's skill not getting its Gatherer's Satchel bonus\n• Fixed: Competition \"Join\" button needing several taps on the first Competition of a series\n• Fixed: New Menu Style Shop tab-title truncation and close-button placement\n• Rebalanced: Abyss Descent fish values and Abyss Fish Storage capacity"} },
  { build: 595, date: "2026-10-27", texts: {"en":"• New: \"New Menu Style\" option in Settings — a redesigned, more compact look for Shop/Expeditions and other menus\n• New: Treasure Hunter Seagull keeps spawning its fast \"speed bird\" after you've already unlocked it — now worth 5x a normal Seagull's reward\n• New: Shop sort button (Rods/Bait/Storage/Automation) — cycles lowest→highest→highest→lowest→default\n• New: Pet Rock items can now also drop from Depthlight Core, not just Geodes\n• Changed: Perfect Cast (Harbor Crate buff) can now be used during a regular Competition\n• Fixed: Golden Biscuit showing a flat \"+375 XP\" instead of the real (boosted) amount\n• Fixed: can no longer start a Competition, Market Order, or Guild Order while on Anglers Competition Island\n• Fixed: Siamese Cat's skill freezing the game for a few seconds at high level\n• Fixed: Harbor Crate item names/effects not translating into all languages\n• Various other bug fixes and improvements","et":"• Uus: \"New Menu Style\" valik Settings'is — kompaktsem, ümber disainitud väljanägemine Shop/Expeditions ja teiste menüüde jaoks\n• Uus: Treasure Hunter Seagull'i kiire \"speed bird\" jätkab spawnimist ka pärast lemmiklooma saamist — nüüd 5x tavalise merikajaka tasu väärt\n• Uus: Shop sorteerimisnupp (Rods/Bait/Storage/Automation) — tsükleerub odavaim→kallim→kallim→odavaim→vaikimisi\n• Uus: Pet Rock itemid droppivad nüüd ka Depthlight Core'ist, mitte ainult Geode'ist\n• Muudetud: Perfect Cast (Harbor Crate boonus) toimib nüüd ka tavalise võistluse ajal\n• Parandatud: Golden Biscuit näitas alati \"+375 XP\", mitte tõelist (boostitud) kogust\n• Parandatud: ei saa enam alustada Competitionit, Market Orderit ega Guild Orderit Anglers Competition Islandil olles\n• Parandatud: Siamese Cat'i oskus jäätas mängu paariks sekundiks kõrgel tasemel\n• Parandatud: Harbor Crate'i itemite nimed/efektid ei tõlkinud kõigisse keeltesse\n• Mitmed muud vea- ja tasakaaluparandused","de":"• Neu: Option „New Menu Style“ in den Einstellungen – ein überarbeitetes, kompakteres Aussehen für Shop/Expeditions und andere Menüs\n• Neu: Treasure Hunter Seagull spawnt den schnellen „Speed Bird“ auch weiterhin, nachdem du ihn schon freigeschaltet hast – jetzt 5x die Belohnung einer normalen Möwe wert\n• Neu: Sortier-Button im Shop (Rods/Bait/Storage/Automation) – durchläuft niedrigster→höchster→höchster→niedrigster→Standard\n• Neu: Pet-Rock-Items können jetzt auch aus Depthlight Core fallen, nicht nur aus Geoden\n• Geändert: Perfect Cast (Harbor-Crate-Buff) kann jetzt auch während eines regulären Competitions genutzt werden\n• Behoben: Golden Biscuit zeigte immer pauschal „+375 XP“ statt des tatsächlichen (verstärkten) Betrags\n• Behoben: Competition, Market Order und Guild Order lassen sich nicht mehr auf Anglers Competition Island starten\n• Behoben: Fähigkeit der Siamese Cat ließ das Spiel bei hohem Level einige Sekunden einfrieren\n• Behoben: Harbor-Crate-Itemnamen/-effekte wurden nicht in alle Sprachen übersetzt\n• Weitere verschiedene Fehlerbehebungen und Verbesserungen","el":"• Νέο: Επιλογή «New Menu Style» στις Ρυθμίσεις — μια ανασχεδιασμένη, πιο συμπαγής εμφάνιση για το Shop/Expeditions και άλλα μενού\n• Νέο: Το Treasure Hunter Seagull συνεχίζει να εμφανίζει το γρήγορο «speed bird» και μετά το ξεκλείδωμά του — τώρα αξίζει 5x την ανταμοιβή ενός κανονικού γλάρου\n• Νέο: Κουμπί ταξινόμησης στο Shop (Rods/Bait/Storage/Automation) — εναλλάσσεται χαμηλότερο→υψηλότερο→υψηλότερο→χαμηλότερο→προεπιλογή\n• Νέο: Τα αντικείμενα Pet Rock μπορούν πλέον να πέσουν και από το Depthlight Core, όχι μόνο από Geodes\n• Άλλαξε: Το Perfect Cast (ενίσχυση Harbor Crate) μπορεί πλέον να χρησιμοποιηθεί και κατά τη διάρκεια κανονικού Competition\n• Διορθώθηκε: Το Golden Biscuit έδειχνε πάντα σταθερά «+375 XP» αντί του πραγματικού (ενισχυμένου) ποσού\n• Διορθώθηκε: δεν μπορείς πλέον να ξεκινήσεις Competition, Market Order ή Guild Order ενώ βρίσκεσαι στο Anglers Competition Island\n• Διορθώθηκε: η ικανότητα του Siamese Cat πάγωνε το παιχνίδι για λίγα δευτερόλεπτα σε υψηλό επίπεδο\n• Διορθώθηκε: τα ονόματα/εφέ αντικειμένων του Harbor Crate δεν μεταφράζονταν σε όλες τις γλώσσες\n• Διάφορες άλλες διορθώσεις σφαλμάτων και βελτιώσεις","es":"• Nuevo: Opción \"New Menu Style\" en Settings — un aspecto rediseñado y más compacto para Shop/Expeditions y otros menús\n• Nuevo: Treasure Hunter Seagull sigue generando su \"speed bird\" rápido incluso después de que ya lo hayas desbloqueado — ahora vale 5 veces la recompensa de una gaviota normal\n• Nuevo: Botón de orden en la tienda (Rods/Bait/Storage/Automation) — recorre más barato→más caro→más caro→más barato→por defecto\n• Nuevo: los objetos de Pet Rock ahora también pueden caer de Depthlight Core, no solo de Geodes\n• Cambiado: Perfect Cast (bonificación de Harbor Crate) ahora se puede usar durante una Competition normal\n• Corregido: Golden Biscuit siempre mostraba \"+375 XP\" fijo en lugar de la cantidad real (con bonificaciones)\n• Corregido: ya no se puede iniciar una Competition, Market Order o Guild Order estando en Anglers Competition Island\n• Corregido: la habilidad del Siamese Cat congelaba el juego unos segundos a nivel alto\n• Corregido: los nombres/efectos de los objetos de Harbor Crate no se traducían a todos los idiomas\n• Varias otras correcciones de errores y mejoras","fr":"• Nouveau : option « New Menu Style » dans les Réglages — un look repensé et plus compact pour le Shop/Expeditions et d'autres menus\n• Nouveau : le Treasure Hunter Seagull continue de faire apparaître son « speed bird » rapide même après l'avoir déjà débloqué — vaut désormais 5x la récompense d'une mouette normale\n• Nouveau : bouton de tri dans la boutique (Rods/Bait/Storage/Automation) — parcourt le moins cher→le plus cher→le plus cher→le moins cher→par défaut\n• Nouveau : les objets Pet Rock peuvent désormais aussi provenir de Depthlight Core, pas seulement des Geodes\n• Modifié : Perfect Cast (bonus Harbor Crate) peut désormais être utilisé pendant une Competition normale\n• Corrigé : Golden Biscuit affichait toujours \"+375 XP\" au lieu du montant réel (boosté)\n• Corrigé : impossible désormais de démarrer une Competition, un Market Order ou un Guild Order sur Anglers Competition Island\n• Corrigé : la compétence du Siamese Cat gelait le jeu pendant quelques secondes à haut niveau\n• Corrigé : les noms/effets des objets Harbor Crate ne se traduisaient pas dans toutes les langues\n• Diverses autres corrections de bugs et améliorations","id":"• Baru: Opsi \"New Menu Style\" di Settings — tampilan yang dirancang ulang dan lebih ringkas untuk Shop/Expeditions dan menu lainnya\n• Baru: Treasure Hunter Seagull terus memunculkan \"speed bird\" cepatnya setelah kamu membukanya — kini bernilai 5x hadiah burung camar biasa\n• Baru: Tombol sortir di Shop (Rods/Bait/Storage/Automation) — berputar termurah→termahal→termahal→termurah→default\n• Baru: item Pet Rock kini juga bisa muncul dari Depthlight Core, tidak hanya dari Geode\n• Diubah: Perfect Cast (buff Harbor Crate) kini bisa digunakan selama Competition biasa\n• Diperbaiki: Golden Biscuit selalu menampilkan \"+375 XP\" tetap, bukan jumlah sebenarnya (yang ditingkatkan)\n• Diperbaiki: tidak bisa lagi memulai Competition, Market Order, atau Guild Order saat berada di Anglers Competition Island\n• Diperbaiki: skill Siamese Cat membekukan game beberapa detik pada level tinggi\n• Diperbaiki: nama/efek item Harbor Crate tidak diterjemahkan ke semua bahasa\n• Berbagai perbaikan bug dan peningkatan lainnya","it":"• Nuovo: opzione \"New Menu Style\" nelle Impostazioni — un aspetto ridisegnato e più compatto per Shop/Expeditions e altri menu\n• Nuovo: il Treasure Hunter Seagull continua a far comparire il suo \"speed bird\" veloce anche dopo averlo già sbloccato — ora vale 5 volte la ricompensa di un gabbiano normale\n• Nuovo: pulsante di ordinamento nel negozio (Rods/Bait/Storage/Automation) — scorre più economico→più costoso→più costoso→più economico→predefinito\n• Nuovo: gli oggetti Pet Rock ora possono droppare anche da Depthlight Core, non solo dai Geode\n• Modificato: Perfect Cast (bonus Harbor Crate) ora può essere usato anche durante una Competition normale\n• Corretto: Golden Biscuit mostrava sempre \"+375 XP\" fisso invece dell'importo reale (potenziato)\n• Corretto: non è più possibile avviare una Competition, un Market Order o un Guild Order mentre ci si trova su Anglers Competition Island\n• Corretto: l'abilità del Siamese Cat bloccava il gioco per alcuni secondi ad alto livello\n• Corretto: i nomi/effetti degli oggetti Harbor Crate non venivano tradotti in tutte le lingue\n• Varie altre correzioni di bug e miglioramenti","ja":"• 新機能: 設定に「New Menu Style」オプションを追加 — Shop/Expeditionsなどのメニューがよりコンパクトなデザインに\n• 新機能: Treasure Hunter Seagullは入手後も高速な「speed bird」をスポーンし続けるように — 通常のカモメの5倍の報酬\n• 新機能: ショップに並び替えボタンを追加(Rods/Bait/Storage/Automation) — 安い順→高い順→高い順→安い順→デフォルトの順に切り替え\n• 新機能: Pet Rockのアイテムが Depthlight Core からもドロップするように(以前はGeodeのみ)\n• 変更: Perfect Cast(Harbor Crateバフ)が通常のCompetition中にも使用可能に\n• 修正: Golden Biscuitが常に固定の「+375 XP」と表示される不具合(実際の増加量が反映されていなかった)\n• 修正: Anglers Competition Island滞在中にCompetition、Market Order、Guild Orderを開始できてしまう不具合\n• 修正: Siamese Catのスキルが高レベル時に数秒間ゲームをフリーズさせる不具合\n• 修正: Harbor Crateのアイテム名・効果が一部言語に翻訳されていなかった不具合\n• その他様々な不具合修正と改善","ko":"• 신규: 설정에 \"New Menu Style\" 옵션 추가 — Shop/Expeditions 등 메뉴가 더 컴팩트하게 재디자인됨\n• 신규: Treasure Hunter Seagull을 이미 해금한 후에도 빠른 \"speed bird\"가 계속 등장 — 이제 일반 갈매기 보상의 5배 가치\n• 신규: 상점 정렬 버튼 추가(Rods/Bait/Storage/Automation) — 최저가→최고가→최고가→최저가→기본값 순으로 전환\n• 신규: Pet Rock 아이템이 이제 Geode뿐만 아니라 Depthlight Core에서도 드롭\n• 변경: Perfect Cast(Harbor Crate 버프)를 이제 일반 Competition 중에도 사용 가능\n• 수정: Golden Biscuit이 실제(증가된) 수치 대신 항상 \"+375 XP\"로 고정 표시되던 문제\n• 수정: Anglers Competition Island에 있는 동안 Competition, Market Order, Guild Order를 시작할 수 있던 문제\n• 수정: 높은 레벨에서 Siamese Cat의 스킬 사용 시 게임이 몇 초간 멈추던 문제\n• 수정: Harbor Crate 아이템 이름/효과가 일부 언어로 번역되지 않던 문제\n• 기타 다양한 버그 수정 및 개선 사항","nl":"• Nieuw: optie \"New Menu Style\" in Instellingen — een opnieuw ontworpen, compactere look voor Shop/Expeditions en andere menu's\n• Nieuw: Treasure Hunter Seagull blijft zijn snelle \"speed bird\" spawnen nadat je hem al hebt ontgrendeld — nu 5x de beloning van een normale meeuw waard\n• Nieuw: sorteerknop in de winkel (Rods/Bait/Storage/Automation) — doorloopt goedkoopste→duurste→duurste→goedkoopste→standaard\n• Nieuw: Pet Rock-items kunnen nu ook droppen uit Depthlight Core, niet alleen uit Geodes\n• Gewijzigd: Perfect Cast (Harbor Crate-buff) kan nu ook worden gebruikt tijdens een gewone Competition\n• Opgelost: Golden Biscuit toonde altijd vast \"+375 XP\" in plaats van het werkelijke (verhoogde) bedrag\n• Opgelost: je kunt niet langer een Competition, Market Order of Guild Order starten terwijl je op Anglers Competition Island bent\n• Opgelost: de skill van de Siamese Cat bevroor het spel enkele seconden op hoog niveau\n• Opgelost: namen/effecten van Harbor Crate-items werden niet in alle talen vertaald\n• Diverse andere bugfixes en verbeteringen","pl":"• Nowość: opcja \"New Menu Style\" w Ustawieniach — przeprojektowany, bardziej kompaktowy wygląd Shop/Expeditions i innych menu\n• Nowość: Treasure Hunter Seagull nadal przyzywa szybkiego \"speed bird\" nawet po jego odblokowaniu — teraz wart 5x nagrodę zwykłej mewy\n• Nowość: przycisk sortowania w sklepie (Rods/Bait/Storage/Automation) — przełącza najtańsze→najdroższe→najdroższe→najtańsze→domyślne\n• Nowość: przedmioty Pet Rock mogą teraz wypadać również z Depthlight Core, nie tylko z Geode\n• Zmieniono: Perfect Cast (bonus Harbor Crate) można teraz używać również podczas zwykłego Competition\n• Naprawiono: Golden Biscuit zawsze pokazywał na sztywno \"+375 XP\" zamiast rzeczywistej (zwiększonej) wartości\n• Naprawiono: nie można już rozpocząć Competition, Market Order ani Guild Order podczas przebywania na Anglers Competition Island\n• Naprawiono: umiejętność Siamese Cat zamrażała grę na kilka sekund przy wysokim poziomie\n• Naprawiono: nazwy/efekty przedmiotów Harbor Crate nie tłumaczyły się na wszystkie języki\n• Różne inne poprawki błędów i ulepszenia","pt-BR":"• Novo: opção \"New Menu Style\" em Settings — visual redesenhado e mais compacto para Shop/Expeditions e outros menus\n• Novo: Treasure Hunter Seagull continua gerando seu \"speed bird\" rápido mesmo depois de já desbloqueado — agora vale 5x a recompensa de uma gaivota normal\n• Novo: botão de ordenação na loja (Rods/Bait/Storage/Automation) — alterna entre mais barato→mais caro→mais caro→mais barato→padrão\n• Novo: itens de Pet Rock agora também podem cair de Depthlight Core, não só de Geodes\n• Alterado: Perfect Cast (buff do Harbor Crate) agora pode ser usado durante uma Competition normal\n• Corrigido: Golden Biscuit sempre mostrava \"+375 XP\" fixo em vez do valor real (com bônus)\n• Corrigido: não é mais possível iniciar uma Competition, Market Order ou Guild Order enquanto estiver em Anglers Competition Island\n• Corrigido: a habilidade do Siamese Cat congelava o jogo por alguns segundos em nível alto\n• Corrigido: nomes/efeitos dos itens do Harbor Crate não eram traduzidos para todos os idiomas\n• Diversas outras correções de bugs e melhorias","th":"• ใหม่: ตัวเลือก \"New Menu Style\" ใน Settings — ดีไซน์ใหม่ที่กะทัดรัดขึ้นสำหรับเมนู Shop/Expeditions และเมนูอื่นๆ\n• ใหม่: Treasure Hunter Seagull ยังคงสามารถสปอว์น \"speed bird\" ตัวเร็วได้แม้ปลดล็อกไปแล้ว — ตอนนี้ให้รางวัลมากกว่านกนางนวลปกติ 5 เท่า\n• ใหม่: ปุ่มจัดเรียงในร้านค้า (Rods/Bait/Storage/Automation) — สลับถูกสุด→แพงสุด→แพงสุด→ถูกสุด→ค่าเริ่มต้น\n• ใหม่: ไอเทม Pet Rock สามารถดรอปจาก Depthlight Core ได้แล้ว ไม่ใช่แค่จาก Geode\n• เปลี่ยนแปลง: Perfect Cast (บัฟ Harbor Crate) สามารถใช้ระหว่าง Competition ปกติได้แล้ว\n• แก้ไข: Golden Biscuit แสดง \"+375 XP\" ตายตัวแทนที่จะเป็นจำนวนจริง (ที่เพิ่มขึ้น)\n• แก้ไข: ไม่สามารถเริ่ม Competition, Market Order หรือ Guild Order ขณะอยู่บน Anglers Competition Island ได้อีกต่อไป\n• แก้ไข: สกิลของ Siamese Cat ทำให้เกมค้างไม่กี่วินาทีเมื่อเลเวลสูง\n• แก้ไข: ชื่อ/เอฟเฟกต์ไอเทมของ Harbor Crate ไม่ได้แปลเป็นทุกภาษา\n• การแก้ไขบั๊กและปรับปรุงอื่นๆ อีกมากมาย","tr":"• Yeni: Ayarlar'da \"New Menu Style\" seçeneği — Shop/Expeditions ve diğer menüler için yeniden tasarlanmış, daha kompakt bir görünüm\n• Yeni: Treasure Hunter Seagull, kilidi açıldıktan sonra da hızlı \"speed bird\"ünü yaymaya devam ediyor — artık normal bir martının 5 katı ödül değerinde\n• Yeni: Mağazada sıralama düğmesi (Rods/Bait/Storage/Automation) — en ucuz→en pahalı→en pahalı→en ucuz→varsayılan sırasında döngüye girer\n• Yeni: Pet Rock eşyaları artık sadece Geode'den değil, Depthlight Core'dan da düşebilir\n• Değiştirildi: Perfect Cast (Harbor Crate buff'ı) artık normal bir Competition sırasında da kullanılabilir\n• Düzeltildi: Golden Biscuit her zaman sabit \"+375 XP\" gösteriyordu, gerçek (artırılmış) miktarı değil\n• Düzeltildi: Anglers Competition Island'dayken artık Competition, Market Order veya Guild Order başlatılamıyor\n• Düzeltildi: Siamese Cat'in yeteneği yüksek seviyede oyunu birkaç saniye donduruyordu\n• Düzeltildi: Harbor Crate eşya isimleri/efektleri tüm dillere çevrilmiyordu\n• Çeşitli diğer hata düzeltmeleri ve iyileştirmeler","vi":"• Mới: Tùy chọn \"New Menu Style\" trong Settings — giao diện được thiết kế lại, gọn gàng hơn cho Shop/Expeditions và các menu khác\n• Mới: Treasure Hunter Seagull vẫn tiếp tục xuất hiện \"speed bird\" nhanh sau khi bạn đã mở khóa nó — giờ đây có giá trị gấp 5 lần phần thưởng của một con mòng biển thường\n• Mới: Nút sắp xếp trong cửa hàng (Rods/Bait/Storage/Automation) — luân phiên rẻ nhất→đắt nhất→đắt nhất→rẻ nhất→mặc định\n• Mới: Vật phẩm Pet Rock giờ cũng có thể rơi ra từ Depthlight Core, không chỉ từ Geode\n• Đã thay đổi: Perfect Cast (buff Harbor Crate) giờ có thể dùng được trong một Competition thông thường\n• Đã sửa: Golden Biscuit luôn hiển thị cố định \"+375 XP\" thay vì số lượng thực tế (đã tăng cường)\n• Đã sửa: không thể bắt đầu Competition, Market Order hoặc Guild Order khi đang ở Anglers Competition Island\n• Đã sửa: kỹ năng của Siamese Cat làm đứng game vài giây ở cấp độ cao\n• Đã sửa: tên/hiệu ứng vật phẩm Harbor Crate không được dịch sang tất cả ngôn ngữ\n• Nhiều sửa lỗi và cải tiến khác","zh-CN":"• 新增：设置中新增\"New Menu Style\"选项 — 为Shop/Expeditions等菜单带来更紧凑的全新外观\n• 新增：解锁 Treasure Hunter Seagull 后，其快速的\"speed bird\"仍会继续出现 — 现在价值是普通海鸥奖励的5倍\n• 新增：商店新增排序按钮(Rods/Bait/Storage/Automation) — 依次切换最低价→最高价→最高价→最低价→默认\n• 新增：Pet Rock 道具现在也可从 Depthlight Core 掉落，不再只限于 Geode\n• 改动：Perfect Cast（Harbor Crate 增益）现在也可在普通 Competition 期间使用\n• 修复：Golden Biscuit 始终显示固定的\"+375 XP\"，而非实际（增益后）数值\n• 修复：在 Anglers Competition Island 时无法再开始 Competition、Market Order 或 Guild Order\n• 修复：Siamese Cat 的技能在高等级时会导致游戏卡顿数秒\n• 修复：Harbor Crate 道具名称/效果未翻译为所有语言\n• 其他多项错误修复与改进","zh-TW":"• 新增：設定中新增「New Menu Style」選項 — 為Shop/Expeditions等選單帶來更精簡的全新外觀\n• 新增：解鎖 Treasure Hunter Seagull 後，其快速的「speed bird」仍會持續出現 — 現在價值是一般海鷗獎勵的5倍\n• 新增：商店新增排序按鈕(Rods/Bait/Storage/Automation) — 依序切換最低價→最高價→最高價→最低價→預設\n• 新增：Pet Rock 道具現在也能從 Depthlight Core 掉落，不再只限於 Geode\n• 變更：Perfect Cast（Harbor Crate 增益）現在也能在一般 Competition 期間使用\n• 修復：Golden Biscuit 一律顯示固定的「+375 XP」，而非實際（增益後）數值\n• 修復：在 Anglers Competition Island 時無法再開始 Competition、Market Order 或 Guild Order\n• 修復：Siamese Cat 的技能在高等級時會讓遊戲卡住數秒\n• 修復：Harbor Crate 道具名稱/效果未翻譯成所有語言\n• 其他多項錯誤修復與改進"} },
  { build: 591, date: "2026-10-25", texts: {"en":"• New: Harbor Crate - Gain helpful loot shipments from local harbor. Upgrade shipments for more frequent and improved loot!\n• New: Weekly Treasure Hunt missions\n• New: New cat pet item\n• New: Pet Respec now available for Ghost Dog, Treasure Goblin, Treasure Hunter Seagull, and Mini Kraken\n• New: Ads removal package has an option to auto claim the rewards\n• Reworked: Crystal Survey expedition sped up 50% and additional boost mechanic implemented\n• Fixed: ACI Message in a Bottle sometimes selling for 0 Black Pearls\n• Various other bug fixes and improvements","et":"• Uus: Harbor Crate — saad sadamast kasulikke lootisaadetisi. Uuenda saadetisi sagedasemaks ja paremaks saagiks!\n• Uus: Weekly Treasure Hunt missioonid\n• Uus: uus kassi lemmikloom\n• Uus: Pet Respec nüüd saadaval ka Ghost Dogile, Treasure Goblinile, Treasure Hunter Seagullile ja Mini Krakenile\n• Uus: Reklaamide eemaldamise paketil on nüüd valik auhindade automaatseks kogumiseks\n• Ümber tehtud: Crystal Survey ekspeditsioon kiirenes 50% ja lisati uus boost-mehaanika\n• Parandatud: ACI Message in a Bottle müüs mõnikord 0 Black Pearli eest\n• Mitmed muud vea- ja tasakaaluparandused","de":"• Neu: Harbor Crate – Erhalte hilfreiche Beutelieferungen vom örtlichen Hafen. Verbessere die Lieferungen für häufigere und bessere Beute!\n• Neu: Wöchentliche Weekly Treasure Hunt-Missionen\n• Neu: Neues Katzen-Haustier-Item\n• Neu: Pet Respec jetzt auch für Ghost Dog, Treasure Goblin, Treasure Hunter Seagull und Mini Kraken verfügbar\n• Neu: Das Werbefrei-Paket hat jetzt eine Option zum automatischen Einsammeln der Belohnungen\n• Überarbeitet: Crystal Survey-Expedition um 50% beschleunigt, zusätzlicher Boost-Mechanismus eingeführt\n• Behoben: ACI Message in a Bottle verkaufte sich manchmal für 0 Black Pearls\n• Weitere verschiedene Fehlerbehebungen und Verbesserungen","el":"• Νέο: Harbor Crate – Απόκτησε χρήσιμα φορτία λείας από το τοπικό λιμάνι. Αναβάθμισε τα φορτία για πιο συχνή και καλύτερη λεία!\n• Νέο: Εβδομαδιαίες αποστολές Weekly Treasure Hunt\n• Νέο: Νέο αντικείμενο κατοικίδιου γάτας\n• Νέο: Το Pet Respec είναι πλέον διαθέσιμο για τα Ghost Dog, Treasure Goblin, Treasure Hunter Seagull και Mini Kraken\n• Νέο: Το πακέτο αφαίρεσης διαφημίσεων έχει πλέον επιλογή αυτόματης συλλογής ανταμοιβών\n• Αναθεωρήθηκε: Η αποστολή Crystal Survey επιταχύνθηκε κατά 50% και προστέθηκε νέος μηχανισμός ενίσχυσης\n• Διορθώθηκε: Το ACI Message in a Bottle πουλιόταν μερικές φορές για 0 Black Pearls\n• Διάφορες άλλες διορθώσεις σφαλμάτων και βελτιώσεις","es":"• Nuevo: Harbor Crate - Recibe envíos de botín útiles desde el puerto local. ¡Mejora los envíos para obtener botín más frecuente y mejorado!\n• Nuevo: Misiones semanales de Weekly Treasure Hunt\n• Nuevo: Nuevo objeto de mascota gato\n• Nuevo: Pet Respec ya disponible para Ghost Dog, Treasure Goblin, Treasure Hunter Seagull y Mini Kraken\n• Nuevo: El paquete de eliminación de anuncios tiene una opción para reclamar recompensas automáticamente\n• Rediseñado: La expedición Crystal Survey es un 50% más rápida y se implementó un nuevo mecanismo de impulso\n• Corregido: Message in a Bottle de ACI a veces se vendía por 0 Black Pearls\n• Varias otras correcciones de errores y mejoras","fr":"• Nouveau : Harbor Crate - Recevez des cargaisons de butin utiles depuis le port local. Améliorez les cargaisons pour un butin plus fréquent et de meilleure qualité !\n• Nouveau : Missions hebdomadaires Weekly Treasure Hunt\n• Nouveau : Nouvel objet d'animal de compagnie chat\n• Nouveau : Pet Respec désormais disponible pour Ghost Dog, Treasure Goblin, Treasure Hunter Seagull et Mini Kraken\n• Nouveau : Le pack de suppression des publicités propose désormais une option de réclamation automatique des récompenses\n• Retravaillé : L'expédition Crystal Survey est 50 % plus rapide et un nouveau mécanisme de boost a été ajouté\n• Corrigé : Message in a Bottle de l'ACI se vendait parfois pour 0 Black Pearls\n• Diverses autres corrections de bugs et améliorations","id":"• Baru: Harbor Crate - Dapatkan kiriman jarahan berguna dari pelabuhan setempat. Tingkatkan kiriman untuk jarahan yang lebih sering dan lebih baik!\n• Baru: Misi mingguan Weekly Treasure Hunt\n• Baru: Item hewan peliharaan kucing baru\n• Baru: Pet Respec kini tersedia untuk Ghost Dog, Treasure Goblin, Treasure Hunter Seagull, dan Mini Kraken\n• Baru: Paket penghapusan iklan kini memiliki opsi klaim hadiah otomatis\n• Dirombak: Ekspedisi Crystal Survey dipercepat 50% dan mekanisme boost tambahan diterapkan\n• Diperbaiki: ACI Message in a Bottle terkadang terjual seharga 0 Black Pearls\n• Berbagai perbaikan bug dan peningkatan lainnya","it":"• Nuovo: Harbor Crate - Ricevi utili spedizioni di bottino dal porto locale. Potenzia le spedizioni per un bottino più frequente e migliore!\n• Nuovo: Missioni settimanali Weekly Treasure Hunt\n• Nuovo: Nuovo oggetto animale domestico gatto\n• Nuovo: Pet Respec ora disponibile anche per Ghost Dog, Treasure Goblin, Treasure Hunter Seagull e Mini Kraken\n• Nuovo: Il pacchetto di rimozione annunci ora ha un'opzione per riscattare automaticamente le ricompense\n• Rielaborato: La spedizione Crystal Survey è più veloce del 50% ed è stato aggiunto un nuovo meccanismo di boost\n• Corretto: Message in a Bottle dell'ACI a volte veniva venduto per 0 Black Pearls\n• Varie altre correzioni di bug e miglioramenti","ja":"• 新機能: Harbor Crate - 地元の港から役立つ戦利品の荷物を受け取ろう。荷物をアップグレードすれば、より頻繁に、より良い戦利品が手に入る!\n• 新機能: 週替わりのWeekly Treasure Huntミッション\n• 新機能: 新しい猫のペットアイテム\n• 新機能: Pet RespecがGhost Dog、Treasure Goblin、Treasure Hunter Seagull、Mini Krakenでも利用可能に\n• 新機能: 広告削除パッケージに報酬の自動受け取りオプションを追加\n• 改修: Crystal Surveyの遠征速度が50%アップし、新たなブースト機構を追加\n• 修正: ACIのMessage in a Bottleが0 Black Pearlsで売れてしまうことがある不具合\n• その他様々な不具合修正と改善","ko":"• 신규: Harbor Crate - 지역 항구에서 유용한 전리품 화물을 받으세요. 화물을 업그레이드하면 더 자주, 더 좋은 전리품을 얻을 수 있습니다!\n• 신규: 주간 Weekly Treasure Hunt 미션\n• 신규: 새로운 고양이 펫 아이템\n• 신규: Pet Respec이 Ghost Dog, Treasure Goblin, Treasure Hunter Seagull, Mini Kraken에서도 가능해졌습니다\n• 신규: 광고 제거 패키지에 보상 자동 수령 옵션이 추가되었습니다\n• 개편: Crystal Survey 탐사 속도가 50% 빨라지고 새로운 부스트 메커니즘이 추가되었습니다\n• 수정: ACI Message in a Bottle이 가끔 0 Black Pearls에 판매되던 문제\n• 기타 다양한 버그 수정 및 개선 사항","nl":"• Nieuw: Harbor Crate - Ontvang handige buitzendingen vanuit de lokale haven. Upgrade zendingen voor frequentere en betere buit!\n• Nieuw: Wekelijkse Weekly Treasure Hunt-missies\n• Nieuw: Nieuw kattenhuisdier-item\n• Nieuw: Pet Respec nu ook beschikbaar voor Ghost Dog, Treasure Goblin, Treasure Hunter Seagull en Mini Kraken\n• Nieuw: Het advertentie-verwijderingspakket heeft nu een optie om beloningen automatisch te claimen\n• Herzien: Crystal Survey-expeditie 50% sneller gemaakt en extra boost-mechanisme toegevoegd\n• Opgelost: ACI Message in a Bottle werd soms verkocht voor 0 Black Pearls\n• Diverse andere bugfixes en verbeteringen","pl":"• Nowość: Harbor Crate - Zdobywaj przydatne przesyłki z łupem z lokalnego portu. Ulepszaj przesyłki, aby zdobywać łup częściej i w lepszej jakości!\n• Nowość: Cotygodniowe misje Weekly Treasure Hunt\n• Nowość: Nowy przedmiot zwierzaka - kot\n• Nowość: Pet Respec dostępny teraz również dla Ghost Dog, Treasure Goblin, Treasure Hunter Seagull i Mini Kraken\n• Nowość: Pakiet usunięcia reklam ma teraz opcję automatycznego odbierania nagród\n• Przebudowano: Ekspedycja Crystal Survey przyspieszona o 50% i dodano nowy mechanizm wzmocnienia\n• Naprawiono: ACI Message in a Bottle czasami sprzedawało się za 0 Black Pearls\n• Różne inne poprawki błędów i ulepszenia","pt-BR":"• Novo: Harbor Crate - Receba cargas úteis de saque do porto local. Melhore as cargas para um saque mais frequente e melhor!\n• Novo: Missões semanais do Weekly Treasure Hunt\n• Novo: Novo item de pet gato\n• Novo: Pet Respec agora disponível para Ghost Dog, Treasure Goblin, Treasure Hunter Seagull e Mini Kraken\n• Novo: O pacote de remoção de anúncios agora tem uma opção para resgatar recompensas automaticamente\n• Reformulado: Expedição Crystal Survey 50% mais rápida e novo mecanismo de impulso implementado\n• Corrigido: Message in a Bottle do ACI às vezes vendia por 0 Black Pearls\n• Diversas outras correções de bugs e melhorias","th":"• ใหม่: Harbor Crate - รับสินค้าของล้ำค่าที่เป็นประโยชน์จากท่าเรือท้องถิ่น อัปเกรดการขนส่งเพื่อให้ได้ของล้ำค่าบ่อยขึ้นและดีขึ้น!\n• ใหม่: ภารกิจ Weekly Treasure Hunt รายสัปดาห์\n• ใหม่: ไอเทมสัตว์เลี้ยงแมวตัวใหม่\n• ใหม่: Pet Respec ใช้ได้แล้วสำหรับ Ghost Dog, Treasure Goblin, Treasure Hunter Seagull และ Mini Kraken\n• ใหม่: แพ็กเกจลบโฆษณามีตัวเลือกรับรางวัลอัตโนมัติแล้ว\n• ปรับปรุงใหม่: การสำรวจ Crystal Survey เร็วขึ้น 50% และเพิ่มกลไกเสริมพลังใหม่\n• แก้ไข: ACI Message in a Bottle บางครั้งขายได้ 0 Black Pearls\n• การแก้ไขบั๊กและปรับปรุงอื่นๆ อีกมากมาย","tr":"• Yeni: Harbor Crate - Yerel limandan yararlı ganimet sevkiyatları kazan. Daha sık ve daha iyi ganimet için sevkiyatları yükselt!\n• Yeni: Haftalık Weekly Treasure Hunt görevleri\n• Yeni: Yeni kedi evcil hayvan eşyası\n• Yeni: Pet Respec artık Ghost Dog, Treasure Goblin, Treasure Hunter Seagull ve Mini Kraken için de kullanılabilir\n• Yeni: Reklam kaldırma paketine ödülleri otomatik alma seçeneği eklendi\n• Yeniden düzenlendi: Crystal Survey keşfi %50 hızlandırıldı ve ek bir güçlendirme mekaniği eklendi\n• Düzeltildi: ACI Message in a Bottle bazen 0 Black Pearls karşılığında satılıyordu\n• Çeşitli diğer hata düzeltmeleri ve iyileştirmeler","vi":"• Mới: Harbor Crate - Nhận các chuyến hàng chiến lợi phẩm hữu ích từ bến cảng địa phương. Nâng cấp các chuyến hàng để nhận chiến lợi phẩm thường xuyên hơn và tốt hơn!\n• Mới: Nhiệm vụ Weekly Treasure Hunt hàng tuần\n• Mới: Vật phẩm thú cưng mèo mới\n• Mới: Pet Respec hiện đã khả dụng cho Ghost Dog, Treasure Goblin, Treasure Hunter Seagull và Mini Kraken\n• Mới: Gói xóa quảng cáo hiện có tùy chọn tự động nhận phần thưởng\n• Cải tiến: Thám hiểm Crystal Survey tăng tốc 50% và bổ sung cơ chế tăng lực mới\n• Đã sửa: ACI Message in a Bottle đôi khi bán được 0 Black Pearls\n• Nhiều sửa lỗi và cải tiến khác","zh-CN":"• 新增：Harbor Crate - 从当地港口获取有用的战利品货运。升级货运以获得更频繁、更优质的战利品！\n• 新增：每周 Weekly Treasure Hunt 任务\n• 新增：全新猫咪宠物道具\n• 新增：Pet Respec 现已支持 Ghost Dog、Treasure Goblin、Treasure Hunter Seagull 和 Mini Kraken\n• 新增：去广告礼包现可自动领取奖励\n• 改版：Crystal Survey 探索速度提升 50%，并新增额外增益机制\n• 修复：ACI 的 Message in a Bottle 有时会以 0 Black Pearls 出售\n• 其他多项错误修复与改进","zh-TW":"• 新增：Harbor Crate - 從當地港口獲得有用的戰利品貨運。升級貨運以獲得更頻繁、更優質的戰利品！\n• 新增：每週 Weekly Treasure Hunt 任務\n• 新增：全新貓咪寵物道具\n• 新增：Pet Respec 現已支援 Ghost Dog、Treasure Goblin、Treasure Hunter Seagull 和 Mini Kraken\n• 新增：移除廣告方案現可自動領取獎勵\n• 改版：Crystal Survey 探勘速度提升 50%，並新增額外增益機制\n• 修復：ACI 的 Message in a Bottle 有時會以 0 Black Pearls 售出\n• 其他多項錯誤修復與改進"} },
  { build: 581, date: "2026-10-22", texts: {"en":"• New: Active Pet tracker on the fishing screen (opt-in, Tracker Settings)\n• New: Account Age and Active Gameplay Time in your stats\n• Rebalanced: pet XP gain (Ghost Dog expedition XP greatly increased, Pet Rock catch XP increased)\n• Fixed: Crystal Storage rate underestimating fill speed for some players\n• New: Mythic Collection — tap a caught Mythic to revisit its discovery story\n• Fixed: Ancient Archive Vault (Forgotten Isle) now opens automatically, easier dial controls, fixed a bug blocking some players from accessing it","et":"• Uus: Active Pet jälgija kalapüügiekraanil (valikuline, Tracker Settings)\n• Uus: Account Age ja Active Gameplay Time statistika sinu andmetes\n• Tasakaalustatud: lemmikloomade XP saamine (Ghost Dogi ekspeditsiooni-XP oluliselt tõstetud, Pet Rocki saagi-XP suurendatud)\n• Parandatud: Crystal Storage täitumiskiiruse alahindamine osadel mängijatel\n• Uus: Mythic kollektsioon — puuduta püütud Mythicut, et näha uuesti selle avastamisloo popup'i\n• Parandatud: Ancient Archive Vault (Forgotten Isle) avaneb nüüd automaatselt, lihtsam juhtimine, parandatud viga, mis takistas osadel mängijatel ligipääsu"} },
];
const PA_PATCH_NOTES_LIMIT = 10;

app.get("/pa/version", (req, res) => {
  // ?platform=ios selects the iOS-specific min/latest pair; everything else (Android,
  // web) keeps using the original Android values. See PA_IOS_MIN_CLIENT_VERSION above.
  const isIOS = String(req.query.platform || "").toLowerCase() === "ios";
  const isLegacyIOS = PA_LEGACY_IOS_VERSION_CHECK_DISABLED
    && !isIOS
    && String(req.get("origin") || "").toLowerCase().startsWith("capacitor://");
  const payload: Record<string, unknown> = isIOS
    ? { minClientVersion: PA_IOS_MIN_CLIENT_VERSION, latestVersion: PA_IOS_LATEST_VERSION }
    : isLegacyIOS
      ? { minClientVersion: PA_IOS_MIN_CLIENT_VERSION, latestVersion: null }
    : { minClientVersion: PA_MIN_CLIENT_VERSION, latestVersion: PA_LATEST_VERSION };
  // While the new Anglers Competition Island is on, everybody needs a version that has it.
  payload.minClientVersion = aciMinVersion(payload.minClientVersion as string, payload.latestVersion as string | null, isIOS, _aciRules2Live);
  const announcement = (isIOS && PA_ANNOUNCEMENT_IOS) || PA_ANNOUNCEMENT;
  if (announcement) payload.announcement = announcement;
  res.json(payload);
});

// GET /pa/patch-notes?locale=et -> { notes: [{ build, date, text }] }, newest first.
// Production patch notes only. Each text is in the requested locale, else English.
app.get("/pa/patch-notes", (req, res) => {
  const locale = String(req.query.locale || "en").slice(0, 10);
  const list: PaPatchNote[] = PA_PATCH_HISTORY.map(n => ({ ...n }));
  const cur = PA_ANNOUNCEMENT;
  if (cur && cur.track !== "internal") {
    const same = list.find(n => n.build === cur.minBuild);
    if (same) same.texts = { ...same.texts, ...cur.texts };
    else list.unshift({ build: cur.minBuild, date: "", texts: cur.texts });
  }
  const notes = list
    .sort((a, b) => b.build - a.build)
    .slice(0, PA_PATCH_NOTES_LIMIT)
    .map(n => ({ build: n.build, date: n.date, text: n.texts[locale] || n.texts[locale.split("-")[0]] || n.texts.en || "" }))
    .filter(n => n.text && n.text !== "(archived)");
  res.set("Cache-Control", "no-store");
  res.json({ notes });
});

// ─── Patient Angler Remote Config ─────────────────────────────────────────────

const PA_CONFIG_DEFAULTS: Record<string, unknown> = {
  defaultFontScale:          100,   // applied to players who haven't customised font size
  defaultBobberScale:        100,   // applied to players who haven't customised bobber size
  fishSellMult:              1.0,   // global sell multiplier on top of all other bonuses
  specialEventIntervalMin:   15,    // minutes between special events (min)
  specialEventIntervalMax:   30,    // minutes between special events (max)
  competitionEnabled:        true,
  ghostShipEnabled:          true,
  motd:                      null,  // string shown as a banner, null = no banner
  motdType:                  'info', // 'info' | 'event' | 'warning'
  // Cost overrides — { itemId: cost } objects; absent keys keep their in-code defaults
  autoCostOverrides:         {},    // AUTOMATION base costs   e.g. { "reinforced_net": 1000 }
  storageCostOverrides:      {},    // STORAGE_ITEMS costs     e.g. { "bucket": 30 }
  rodCostOverrides:          {},    // RODS purchase costs     e.g. { "river_rod": 5000 }
  rodTierCostOverrides:      {},    // RODS baseTierCost       e.g. { "river_rod": 3000 }
  bobberCostOverrides:       {},    // BOBBERS baseCost        e.g. { "heavy_bobber": 1000 }
  seagullBaitBaseCost:       10000, // tier-0 seagull bait cost (scales * 5^tier)
  costScaleMult:             1.22,  // per-purchase cost scale factor (default 1.22 = +22% each buy)
  rodTierCostsOverrides:     {},    // fixed-tier rods: { "sea_rod": [t1,t2,t3], "ocean_rod": [t1,t2,t3] }
  communityEvent:            null,  // active community event config or null
  // Array of { productId, discountPct, until } — shown as badge in store; null = no sale
  saleConfig:                null,
  // Seasonal offer of the Frozen Pearl Hives: { startsAt, endsAt } in ms; null = not on sale.
  // frozenHiveSeason is read by Builds 794-804, which do not know the limit of purchases: it stays null for good.
  frozenHiveSale:            null,
  frozenHiveSeason:          null,
  // New Anglers Competition Island: { startsAt, endsAt } in ms, null = the old one (src/aciIsland.ts)
  aciNew:                    null,
  // Anti-autoclicker drop tuning (geode / trophy fish / message-in-a-bottle).
  // 0 or null for a "DailyMax" field means unlimited (no daily cap enforced).
  geodeChance:               1/500,    // per-cast drop chance in Maelstrom cavern zones
  geodeMaxHeld:              1,        // max unopened geodes held at once
  geodeDailyMax:             0,        // max geodes obtainable per rolling 24h (0 = unlimited)
  trophyMaxHeld:             10,       // max trophy fish held in G.trophyPile at once
  trophyDailyMax:            0,        // max trophy fish obtainable (manual catches) per rolling 24h
  bottleAciChance:           1/5000,   // per-cast MIAB drop chance during ACI
  bottleManualChance:        1/10000,  // per-tap MIAB drop chance outside ACI
  bottleMaxHeld:             1,        // max unopened bottles held at once (ACI + manual combined)
  bottleDailyMax:            0,        // max bottles obtainable per rolling 24h (0 = unlimited)
  // ACI manual-fishing click-sequence minigame balance (live competition only — Practice Mode's
  // own per-player sliders are a separate, localhost-only debug tool and never read these).
  // Fixed (no randomness, min=max) per owner spec 2026-10-24 — spawn 1.2s, tap cooldown 0.6s,
  // clicksRequired 5, reaction window 1.4s.
  aciSpawnMinMs:             1200,     // delay before a CLICK prompt appears
  aciSpawnMaxMs:             1200,
  aciCooldownMinMs:          600,      // pause between a valid click and the next prompt
  aciCooldownMaxMs:          600,
  aciClicksRequired:         5,        // clicks needed to complete one cast
  aciReactionMs:             1400,     // must click within this long once the prompt appears
};

// Public — clients poll this on every launch
app.get("/pa/config", async (_req, res) => {
  try {
    const stored = await getPARemoteConfig();
    const cfg = { ...PA_CONFIG_DEFAULTS, ...stored };
    // Hide communityEvent from clients until its startsAt has passed
    if (cfg.communityEvent) {
      const ev = cfg.communityEvent as Record<string,unknown>;
      if (ev.startsAt && Number(ev.startsAt) > Date.now()) {
        cfg.communityEvent = null;
      }
    }
    // Practice Mode of the game follows this: only what is on right now, never a planned date.
    if (!aciPlanActive(cfg.aciNew, _aciNewIsReady())) cfg.aciNew = null;
    res.json(cfg);
  } catch {
    res.json(PA_CONFIG_DEFAULTS);
  }
});

// Admin — update config values (partial update: existing keys not in body are kept)
// Uses paAdminMiddleware (session-cookie auth, same as every other PA dashboard route) — NOT
// requireAdmin (x-admin-key header), which this dashboard's own fetch() calls never send. Using
// requireAdmin here made this button structurally unable to ever succeed from the dashboard UI.
app.post("/admin/pa/config", paAdminMiddleware, async (req, res) => {
  try {
    const current = await getPARemoteConfig();
    const merged  = { ...current, ...req.body };
    await setPARemoteConfig(merged);
    res.json({ ok: true, config: { ...PA_CONFIG_DEFAULTS, ...merged } });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  }
});

// ─── Community Event admin endpoint ──────────────────────────────────────────

// POST /admin/pa/community/start
// Counts 7-day active PA players, computes target = count × 50 000,
// and stores the event in remote config.
// Body: { eventId, name, durationHours, milestones, target?, startsAt?, endsAt? }
// startsAt defaults to now; endsAt defaults to startsAt + durationHours.
// target overrides the auto-computed activePlayers × 75 000.
app.post('/admin/pa/community/start', requireAdmin, async (req, res) => {
  const { eventId, name, durationHours = 168, milestones = [], lbTiers, isAciGoalEvent, maxPlayerSharePct, communityBobber,
          target: targetOverride, startsAt: startsAtOverride, endsAt: endsAtOverride } = req.body;
  if (!eventId || !name) return res.status(400).json({ ok: false, error: 'eventId and name required' });

  const activePlayers = await getCEActivePlayerCount(7);
  const target        = targetOverride   != null ? Number(targetOverride)   : activePlayers * 75000;
  const startsAt      = startsAtOverride != null ? Number(startsAtOverride) : Date.now();
  const endsAt        = endsAtOverride   != null ? Number(endsAtOverride)   : startsAt + Number(durationHours) * 3600 * 1000;

  const communityEvent: Record<string,unknown> = { eventId, name, startsAt, endsAt, target, activePlayers, milestones };
  if (lbTiers)         communityEvent.lbTiers        = lbTiers;
  if (isAciGoalEvent)  communityEvent.isAciGoalEvent = true;
  if (Number(maxPlayerSharePct) > 0) communityEvent.maxPlayerSharePct = Number(maxPlayerSharePct);
  if (typeof communityBobber === 'string' && communityBobber) communityEvent.communityBobber = communityBobber;

  // Archive immutable event config before making it live — allows post-event reward claims
  await archiveCEEvent(eventId, communityEvent);

  const current = await getPARemoteConfig();
  await setPARemoteConfig({ ...current, communityEvent });

  console.log(`[CE] Scheduled event "${name}" id=${eventId} target=${target} (${activePlayers} × 75k) starts=${new Date(startsAt).toISOString()} ends=${new Date(endsAt).toISOString()}${isAciGoalEvent ? ' [ACI goal]' : ''}`);
  res.json({ ok: true, event: communityEvent });
});

// POST /admin/pa/community/repair-timestamps
// Admin-only: atomically correct startsAt/endsAt on both live config and archive.
// Preserves all other event fields (milestones, lbTiers, target, etc.).
// Body: { eventId, startsAt, endsAt }  (both as ms-since-epoch numbers)
app.post('/admin/pa/community/repair-timestamps', requireAdmin, async (req, res) => {
  const { eventId, startsAt, endsAt } = req.body;
  if (!eventId || typeof startsAt !== 'number' || typeof endsAt !== 'number') {
    return res.status(400).json({ ok: false, error: 'eventId, startsAt and endsAt (ms) required' });
  }
  // Patch live config
  const current = await getPARemoteConfig();
  const cfg = { ...PA_CONFIG_DEFAULTS, ...current };
  const liveEv = cfg.communityEvent as Record<string,unknown> | null;
  if (!liveEv || liveEv.eventId !== eventId) {
    return res.status(400).json({ ok: false, error: 'event not in live config' });
  }
  const patchedEv = { ...liveEv, startsAt, endsAt };
  await setPARemoteConfig({ ...current, communityEvent: patchedEv });
  // Patch archive (upsert with corrected timestamps)
  await upsertCEArchivedEvent(eventId, patchedEv);
  console.log(`[CE] Repaired timestamps for ${eventId}: starts=${new Date(startsAt).toISOString()} ends=${new Date(endsAt).toISOString()}`);
  res.json({ ok: true, event: patchedEv });
});

// DELETE /admin/pa/community/stop — clears the active event from config
app.delete('/admin/pa/community/stop', requireAdmin, async (_req, res) => {
  const current = await getPARemoteConfig();
  await setPARemoteConfig({ ...current, communityEvent: null });
  res.json({ ok: true });
});

// GET /admin/pa/community/player-count  — read-only, no side effects
app.get('/admin/pa/community/player-count', requireAdmin, async (_req, res) => {
  const activePlayers = await getCEActivePlayerCount(7);
  res.json({ ok: true, activePlayers, projectedTarget: activePlayers * 75000 });
});

// GET /admin/pa/community/leaderboard?eventId=...  — read-only, no side effects
app.get('/admin/pa/community/leaderboard', requireAdmin, async (req, res) => {
  const eventId = (req.query.eventId as string) || '';
  if (!eventId) return res.status(400).json({ ok: false, error: 'missing_eventId' });
  const [rows, communityTotal] = await Promise.all([
    getCELeaderboard(eventId, 500),
    _ceCommunityTotal(eventId),
  ]);
  res.json({ ok: true, eventId, communityTotal, rows });
});

// POST /admin/pa/community/add-bot  { eventId, botId, displayName, contribution }
// Injects a single fixed-value contribution row (not tied to a real account) directly into the
// leaderboard and community total for the given event. botId must be unique per bot; re-calling with
// the same botId ADDS to its existing contribution (same upsert used for real players), so each bot
// should only be added once. Nothing ever updates the row again afterward — the value stays frozen.
app.post('/admin/pa/community/add-bot', requireAdmin, express.json(), async (req, res) => {
  const { eventId, botId, displayName, contribution } = req.body || {};
  if (!eventId || typeof eventId !== 'string') return res.status(400).json({ ok: false, error: 'missing_eventId' });
  if (!botId || typeof botId !== 'string') return res.status(400).json({ ok: false, error: 'missing_botId' });
  if (typeof contribution !== 'number' || !Number.isFinite(contribution) || contribution <= 0) {
    return res.status(400).json({ ok: false, error: 'invalid_contribution' });
  }
  const playerId = 'bot_' + botId;
  await upsertCEContribution(playerId, eventId, contribution, typeof displayName === 'string' ? displayName : 'Angler');
  const [newContribution, communityTotal] = await Promise.all([
    getCEContribution(playerId, eventId),
    _ceCommunityTotal(eventId),
  ]);
  res.json({ ok: true, playerId, eventId, contribution: newContribution, communityTotal });
});

// ─── Community Event endpoints ────────────────────────────────────────────────

// Helper: get the active event config from remote config
async function _ceGetActiveCfg(): Promise<Record<string,unknown> | null> {
  try {
    const stored = await getPARemoteConfig();
    const cfg = { ...PA_CONFIG_DEFAULTS, ...stored };
    const ev = cfg.communityEvent as Record<string,unknown> | null;
    if (!ev || !ev.eventId) return null;
    const endsAt   = Number(ev.endsAt);
    const startsAt = Number(ev.startsAt);
    if (!endsAt   || endsAt   < Date.now()) return null;
    if ( startsAt && startsAt > Date.now()) return null;
    return ev;
  } catch { return null; }
}

// Helper: get event config by ID — tries active config first, then archive
// Used for post-event claim endpoints (milestone, bobber, lb) with a 30-day grace window
const CE_POST_EVENT_GRACE_MS = 30 * 24 * 60 * 60 * 1000;
async function _ceGetEventCfgById(eventId: string): Promise<Record<string,unknown> | null> {
  // Try active config first
  try {
    const stored = await getPARemoteConfig();
    const cfg = { ...PA_CONFIG_DEFAULTS, ...stored };
    const ev = cfg.communityEvent as Record<string,unknown> | null;
    if (ev && ev.eventId === eventId) return ev;
  } catch {}
  // Fall back to archive (post-event grace window)
  try {
    const archived = await getCEArchivedEvent(eventId);
    if (!archived) return null;
    const endsAt = Number(archived.endsAt);
    if (endsAt && Date.now() - endsAt > CE_POST_EVENT_GRACE_MS) return null;
    return archived;
  } catch { return null; }
}

// Per-player cap on what counts toward the community target: maxPlayerSharePct of the target
// (e.g. 10). 0 = no cap (older events).
function _cePlayerCap(ev: Record<string,unknown> | null): number {
  if (!ev) return 0;
  const pct = Number(ev.maxPlayerSharePct), target = Number(ev.target);
  return pct > 0 && target > 0 ? target * pct / 100 : 0;
}
async function _ceCommunityTotal(eventId: string, ev?: Record<string,unknown> | null): Promise<number> {
  const cfg = ev === undefined ? await _ceGetEventCfgById(eventId) : ev;
  return getCECommunityTotal(eventId, _cePlayerCap(cfg && cfg.eventId === eventId ? cfg : null));
}

// Community bobber (owner 2026-11-18): when the community target is reached, every player gets
// ev.communityBobber. The unlock is stored permanently in remote config (ceCommunityUnlocks), which
// /pa/config serves to every client on launch, so players who log in later (even after the event)
// still receive it with the unlock popup.
async function _ceRecordCommunityUnlock(ev: Record<string,unknown>, communityTotal: number): Promise<void> {
  const bobberId = typeof ev.communityBobber === 'string' ? ev.communityBobber : '';
  if (!bobberId || !ev.target || communityTotal < Number(ev.target)) return;
  const current = await getPARemoteConfig();
  const list = Array.isArray((current as any).ceCommunityUnlocks) ? (current as any).ceCommunityUnlocks as Array<Record<string,unknown>> : [];
  if (list.some(u => u.eventId === ev.eventId && u.bobberId === bobberId)) return;
  const latest = await getPARemoteConfig(); // re-read right before writing: keep concurrent config edits
  const latestList = Array.isArray((latest as any).ceCommunityUnlocks) ? (latest as any).ceCommunityUnlocks as Array<Record<string,unknown>> : [];
  if (latestList.some(u => u.eventId === ev.eventId && u.bobberId === bobberId)) return;
  await setPARemoteConfig({ ...latest, ceCommunityUnlocks: [...latestList, { eventId: ev.eventId, bobberId, reachedAt: Date.now() }] });
  console.log(`[CE] Community target reached for ${ev.eventId}: ${bobberId} unlocked for every player`);
}

// GET /pa/community/status?eventId=...
app.get('/pa/community/status', verifyPAToken, async (req, res) => {
  const uid     = res.locals.paUid as string;
  const eventId = (req.query.eventId as string) || '';
  if (!eventId) return res.status(400).json({ ok: false, error: 'missing_event_id' });

  const ev = await _ceGetActiveCfg();
  if (!ev || ev.eventId !== eventId) return res.json({ ok: true, status: null, eventActive: false });

  const [playerTotal, communityTotal, milestonesClaimed] = await Promise.all([
    getCEContribution(uid, eventId),
    _ceCommunityTotal(eventId, ev),
    getCEClaimedMilestones(uid, eventId),
  ]);

  res.json({
    ok: true,
    status: { playerId: uid, playerTotal, communityTotal, milestonesClaimed },
  });
});

// POST /pa/community/contribute  { eventId, amount }
app.post('/pa/community/contribute', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId, amount } = req.body;
  if (!eventId || typeof amount !== 'number' || amount <= 0) {
    return res.status(400).json({ ok: false, error: 'invalid_request' });
  }

  const ev = await _ceGetActiveCfg();
  if (!ev || ev.eventId !== eventId) return res.json({ ok: false, error: 'event_not_active' });

  // Anti-cheat: max 10000 fish per flush (300/s buffed max × 30s interval + headroom)
  const safeAmount = Math.min(Math.floor(amount), 10000);

  // Get player display name from save data
  let displayName: string | null = null;
  try {
    const saveRows = await query(
      `SELECT save_json::jsonb->>'playerName' AS name FROM pa_save_data WHERE uid=$1`, [uid]
    );
    displayName = saveRows?.[0]?.name || null;
  } catch { /* ignore */ }

  await upsertCEContribution(uid, eventId, safeAmount, displayName || undefined);

  const [playerTotal, communityTotal, milestonesClaimed] = await Promise.all([
    getCEContribution(uid, eventId),
    _ceCommunityTotal(eventId, ev),
    getCEClaimedMilestones(uid, eventId),
  ]);

  try { await _ceRecordCommunityUnlock(ev, communityTotal); } catch (e) { console.error('[CE] community unlock', e); }

  // ACI goal: when the designated CE event hits its target, permanently record goal complete
  // and auto-create the first competition if none exists
  if (ev.isAciGoalEvent && ev.target && communityTotal >= Number(ev.target)) {
    const existing = await getAciGoalComplete();
    if (!existing) {
      await setAciGoalComplete(eventId);
      const activeComp = await getActiveAciCompetition();
      if (!activeComp) {
        const nameIndex = Math.floor(Math.random() * (ACI_COMPETITION_NAMES as string[]).length);
        const compId    = require('crypto').randomUUID() as string;
        await createAciCompetition(compId, nameIndex, null, await _aciNextRules());
      }
    }
  }

  res.json({
    ok: true,
    status: { playerId: uid, playerTotal, communityTotal, milestonesClaimed },
  });
});

// GET /pa/community/leaderboard?eventId=...
app.get('/pa/community/leaderboard', verifyPAToken, async (req, res) => {
  const eventId = (req.query.eventId as string) || '';
  if (!eventId) return res.status(400).json({ ok: false, error: 'missing_event_id' });
  // Player-facing leaderboard shows top 50 only (matches Event Island's top50 list).
  const rows = await getCELeaderboard(eventId, 50);
  res.json({ ok: true, rows });
});

// GET /pa/competition/names?count=9
// Public angler names for the local five-minute AI competitions. No account IDs are exposed.
app.get('/pa/competition/names', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const requested = Number.parseInt(String(req.query.count || '9'), 10);
  const count = Math.max(1, Math.min(20, Number.isFinite(requested) ? requested : 9));
  const rows = await query(
    `SELECT name FROM (
       SELECT DISTINCT BTRIM(save_json::jsonb->>'playerName') AS name
       FROM pa_save_data
       WHERE uid <> $1
         AND updated_at > now() - interval '180 days'
         AND save_json::jsonb->>'playerName' IS NOT NULL
         AND CHAR_LENGTH(BTRIM(save_json::jsonb->>'playerName')) BETWEEN 2 AND 24
         AND LOWER(BTRIM(save_json::jsonb->>'playerName')) NOT IN
             ('angler', 'player', 'anonymous angler', 'you')
     ) public_names
     ORDER BY RANDOM()
     LIMIT $2`,
    [uid, count]
  );
  const names = (rows || [])
    .map((row: any) => String(row.name || '').replace(/[\u0000-\u001f\u007f]/g, '').trim())
    .filter((name: string) => name.length >= 2 && name.length <= 24);
  res.json({ ok: true, names });
});

// ── Anglers Competition Island ────────────────────────────────────────────────

const ACI_FISH_DATA: Array<{ fishId:string; zones:string[]; rarity:string; baseValue:number; weightMinG:number; weightMaxG:number; w1legendary:boolean }> = [
  { fishId:'crucian_carp',      zones:['pond'],               rarity:'common',   baseValue:2,   weightMinG:100,  weightMaxG:4500,  w1legendary:false },
  { fishId:'roach',             zones:['pond','river'],        rarity:'common',   baseValue:2,   weightMinG:50,   weightMaxG:1800,  w1legendary:false },
  { fishId:'tench',             zones:['pond','river','lake'], rarity:'uncommon', baseValue:7,   weightMinG:200,  weightMaxG:5000,  w1legendary:false },
  { fishId:'goldfish',          zones:['pond'],               rarity:'uncommon', baseValue:8,   weightMinG:50,   weightMaxG:2000,  w1legendary:false },
  { fishId:'small_perch',       zones:['pond','river'],        rarity:'common',   baseValue:2,   weightMinG:30,   weightMaxG:800,   w1legendary:false },
  { fishId:'stone_loach',       zones:['pond'],               rarity:'uncommon', baseValue:6,   weightMinG:5,    weightMaxG:50,    w1legendary:false },
  { fishId:'stickleback',       zones:['pond'],               rarity:'common',   baseValue:1,   weightMinG:2,    weightMaxG:10,    w1legendary:false },
  { fishId:'pumpkinseed',       zones:['pond'],               rarity:'rare',     baseValue:11,  weightMinG:20,   weightMaxG:300,   w1legendary:false },
  { fishId:'weatherfish',       zones:['pond'],               rarity:'rare',     baseValue:13,  weightMinG:10,   weightMaxG:150,   w1legendary:false },
  { fishId:'common_bream',      zones:['pond','river'],        rarity:'common',   baseValue:3,   weightMinG:200,  weightMaxG:8000,  w1legendary:false },
  { fishId:'giant_crucian_carp',zones:['pond'],               rarity:'epic',     baseValue:39,  weightMinG:500,  weightMaxG:6000,  w1legendary:false },
  { fishId:'brown_trout',       zones:['river','lake'],        rarity:'rare',     baseValue:40,  weightMinG:100,  weightMaxG:10000, w1legendary:false },
  { fishId:'grayling',          zones:['river'],              rarity:'uncommon', baseValue:16,  weightMinG:50,   weightMaxG:2500,  w1legendary:false },
  { fishId:'barbel',            zones:['river'],              rarity:'uncommon', baseValue:11,  weightMinG:200,  weightMaxG:10000, w1legendary:false },
  { fishId:'chub',              zones:['river'],              rarity:'common',   baseValue:5,   weightMinG:100,  weightMaxG:4000,  w1legendary:false },
  { fishId:'pike',              zones:['river','lake'],        rarity:'rare',     baseValue:44,  weightMinG:500,  weightMaxG:25000, w1legendary:false },
  { fishId:'burbot',            zones:['river'],              rarity:'epic',     baseValue:140, weightMinG:100,  weightMaxG:7000,  w1legendary:false },
  { fishId:'large_perch',       zones:['lake'],               rarity:'common',   baseValue:10,  weightMinG:100,  weightMaxG:3000,  w1legendary:false },
  { fishId:'zander',            zones:['lake'],               rarity:'uncommon', baseValue:31,  weightMinG:200,  weightMaxG:12000, w1legendary:false },
  { fishId:'whitefish',         zones:['lake','bay'],          rarity:'uncommon', baseValue:34,  weightMinG:100,  weightMaxG:3000,  w1legendary:false },
  { fishId:'vendace',           zones:['lake'],               rarity:'uncommon', baseValue:25,  weightMinG:20,   weightMaxG:400,   w1legendary:false },
  { fishId:'eel',               zones:['lake','bay'],          rarity:'rare',     baseValue:66,  weightMinG:100,  weightMaxG:3000,  w1legendary:false },
  { fishId:'carp',              zones:['lake'],               rarity:'common',   baseValue:13,  weightMinG:500,  weightMaxG:20000, w1legendary:false },
  { fishId:'catfish',           zones:['lake'],               rarity:'epic',     baseValue:175, weightMinG:2000, weightMaxG:80000, w1legendary:false },
  { fishId:'morning_perch',     zones:['pond'],               rarity:'uncommon', baseValue:4,   weightMinG:30,   weightMaxG:800,   w1legendary:false },
  { fishId:'afternoon_roach',   zones:['pond'],               rarity:'common',   baseValue:3,   weightMinG:50,   weightMaxG:1800,  w1legendary:false },
  { fishId:'dawn_trout',        zones:['river'],              rarity:'rare',     baseValue:44,  weightMinG:100,  weightMaxG:10000, w1legendary:false },
  { fishId:'midnight_eel',      zones:['river'],              rarity:'epic',     baseValue:140, weightMinG:100,  weightMaxG:3000,  w1legendary:false },
  { fishId:'evening_catfish',   zones:['lake'],               rarity:'uncommon', baseValue:31,  weightMinG:500,  weightMaxG:30000, w1legendary:false },
  { fishId:'night_pike',        zones:['lake'],               rarity:'rare',     baseValue:53,  weightMinG:500,  weightMaxG:25000, w1legendary:false },
  { fishId:'predawn_zander',      zones:['lake'],  rarity:'rare',      baseValue:35,  weightMinG:200, weightMaxG:12000, w1legendary:false },
  // W1 legendary fish — baseValue:0 and weight ranges match base species (canonical)
  { fishId:'crimson_crown_perch', zones:['pond'],  rarity:'legendary', baseValue:0, weightMinG:30,  weightMaxG:800,   w1legendary:true },  // → small_perch
  { fishId:'golden_veil_carp',    zones:['pond'],  rarity:'legendary', baseValue:0, weightMinG:500, weightMaxG:20000, w1legendary:true },  // → carp
  { fishId:'silver_ribbon_loach', zones:['pond'],  rarity:'legendary', baseValue:0, weightMinG:5,   weightMaxG:50,    w1legendary:true },  // → stone_loach
  { fishId:'emerald_grayling',    zones:['river'], rarity:'legendary', baseValue:0, weightMinG:50,  weightMaxG:2500,  w1legendary:true },  // → grayling
  { fishId:'marbleback_barbel',   zones:['river'], rarity:'legendary', baseValue:0, weightMinG:200, weightMaxG:10000, w1legendary:true },  // → barbel
  { fishId:'redfin_chub',         zones:['river'], rarity:'legendary', baseValue:0, weightMinG:100, weightMaxG:4000,  w1legendary:true },  // → chub
  { fishId:'blueglass_char',      zones:['lake'],  rarity:'legendary', baseValue:0, weightMinG:100, weightMaxG:10000, w1legendary:true },  // → brown_trout
  { fishId:'copperplate_bream',   zones:['lake'],  rarity:'legendary', baseValue:0, weightMinG:200, weightMaxG:8000,  w1legendary:true },  // → common_bream
  { fishId:'frostback_pike',      zones:['lake'],  rarity:'legendary', baseValue:0, weightMinG:500, weightMaxG:25000, w1legendary:true },  // → pike
];
const ACI_LOOT_TABLE = [
  { type:'common',   weight:37 },
  { type:'uncommon', weight:16 },
  { type:'rare',     weight: 9 },
  { type:'epic',     weight: 3 },
];
const ACI_SIZE_TABLE = [
  { size:1,  weight:70,  mult:0.30 },
  { size:2,  weight:100, mult:0.36 },
  { size:3,  weight:120, mult:0.43 },
  { size:4,  weight:135, mult:0.51 },
  { size:5,  weight:140, mult:0.60 },
  { size:6,  weight:135, mult:0.68 },
  { size:7,  weight:120, mult:0.76 },
  { size:8,  weight:100, mult:0.84 },
  { size:9,  weight:80,  mult:0.92 },
  { size:10, weight:62,  mult:1.00 },
  { size:11, weight:46,  mult:1.10 },
  { size:12, weight:33,  mult:1.22 },
  { size:13, weight:22,  mult:1.36 },
  { size:14, weight:14,  mult:1.52 },
  { size:15, weight:8,   mult:1.72 },
  { size:16, weight:4,   mult:1.96 },
  { size:17, weight:2,   mult:2.25 },
  { size:18, weight:6,   mult:2.60, trophy:true },
  { size:19, weight:4,   mult:3.00, trophy:true },
  { size:20, weight:2,   mult:3.50, trophy:true },
] as Array<{ size:number; weight:number; mult:number; trophy?:boolean }>;
const ACI_SIZE_TOTAL = ACI_SIZE_TABLE.reduce((s, e) => s + e.weight, 0); // 1203
const ACI_COMPETITION_NAMES = [
  "The Wobbly Bobber Cup","The Suspicious Splash-Off","The Great Bait Debate",
  "The Hook, Line & Panic Classic","The Slightly Damp Derby","The Rodfather Invitational",
  "The Battle of the Buckets","The Reel Deal Rumble","The Tiny Fish, Big Dreams Cup",
  "The Net Profit Challenge","The Midnight Minnow Madness","The Carp Diem Classic",
  "The Pike and Prejudice Cup","The Trout of Control Tournament","The Codfather Cup",
  "The Perch Perfect Challenge","The Bream Team Showdown","The Lure Loser Bracket",
  "The Fish Whispering Finals","The Bobber Bonanza","The Slippery Trophy Sprint",
  "The One That Got Away Open","The Accidental Angler Cup","The Wet Sock Invitational",
  "The Mystery Ripple Rumble","The No Refunds Fishing Derby","The Floating Boot Championship",
  "The Serious Fisher, Silly Hat Cup","The Bite Me Classic","The Cast Away Clash",
  "The Almost Professional Open","The Fin-tastic Finale Qualifier","The Gill Thrill Tournament",
  "The Reel Weird Cup","The Lake Mistake Challenge","The River Riddle Derby",
  "The Baywatch Bobber Cup","The Seaweed Strategy Open","The Anchor Trouble Tournament",
  "The Trophy or Trash Trials","The Hungry Hook Championship","The Fishy Business Open",
  "The Splash Tax Invitational","The Current Affairs Cup","The Bait Regret Rumble",
  "The Legendary Maybe League","The Plankton Problem Cup","The Overconfident Angler Open",
  "The Waders Full of Hope Derby","The Net Gains Classic","The Cast First, Think Later Cup",
  "The Bobber Anxiety Open","The Reel Estate Tournament","The Deep End Derby",
  "The Fish Forecast Finals","The Hooked on Trouble Cup","The Minnow Management Challenge",
  "The Rod Rage Rumble","The Slightly Illegal Worm Cup","The Professional Splashing Open",
];

const _aciNormalPools: Record<string, typeof ACI_FISH_DATA> = { common:[], uncommon:[], rare:[], epic:[] };
const _aciW1LegPool: typeof ACI_FISH_DATA = [];
for (const f of ACI_FISH_DATA) {
  if (f.w1legendary) _aciW1LegPool.push(f);
  else if (_aciNormalPools[f.rarity]) _aciNormalPools[f.rarity].push(f);
}

const _aciValidFishIds = new Set([...ACI_FISH_DATA.map(f => f.fishId), ...ACI_ISLAND_FISH]);

// Is a competition with the new rules running? Kept in memory for /pa/version, refreshed every 2 minutes and by /pa/aci/comp.
let _aciRules2Live = false;
const _aciNewIsReady = () => aciNewReady(PA_LATEST_VERSION, PA_IOS_LATEST_VERSION);
// The rules of the next competition. If the setting cannot be read, it is the old ones.
async function _aciNextRules(): Promise<string | undefined> {
  try { return aciPlanActive((await getPARemoteConfig()).aciNew, _aciNewIsReady()) ? ACI_RULES_2 : undefined; }
  catch (e) { console.error('[ACI] Could not read the rules setting:', e); return undefined; }
}
// Winner of the competition before this one, for the sign on the new island.
let _aciLastWinner: { compId: string; last: { name: string; fishId: string; weightMg: number } | null } | null = null;
async function _aciGetLastWinner(comp: any) {
  if (_aciLastWinner?.compId === comp.comp_id) return _aciLastWinner!.last;
  try {
    const prev = await query(`SELECT comp_id FROM aci_competitions WHERE starts_at < $1 AND ends_at <= now() ORDER BY starts_at DESC LIMIT 1`, [comp.starts_at]);
    const top = prev?.[0] ? (await getAciLeaderboard(prev[0].comp_id, '')).rows[0] : null;
    _aciLastWinner = { compId: comp.comp_id, last: top ? { name: top.display_name, fishId: top.fish_id, weightMg: top.weight_mg } : null };
    return _aciLastWinner.last;
  } catch (e) { console.error('[ACI] Last winner failed:', e); return null; }
}

function _aciWtRand<T extends { weight:number }>(table: T[]): T {
  const total = table.reduce((s, e) => s + e.weight, 0);
  let r = Math.floor(Math.random() * total);
  for (const e of table) { r -= e.weight; if (r < 0) return e; }
  return table[table.length - 1];
}

function _rollAciCatch() {
  let fishDef: typeof ACI_FISH_DATA[0];
  let rarity: string;
  if (Math.random() < 1 / 50_000_000 && _aciW1LegPool.length > 0) {
    fishDef = _aciW1LegPool[Math.floor(Math.random() * _aciW1LegPool.length)];
    rarity  = 'legendary';
  } else {
    const entry = _aciWtRand(ACI_LOOT_TABLE);
    rarity  = entry.type;
    const pool = _aciNormalPools[rarity] || _aciNormalPools.common;
    fishDef = pool[Math.floor(Math.random() * pool.length)];
  }
  // SIZE_TABLE weighted roll → sizeQ in [1..3000]
  const sizeRandPt = Math.floor(Math.random() * ACI_SIZE_TOTAL);
  let cumBefore = 0, cumAfter = 0;
  let sizeRow: typeof ACI_SIZE_TABLE[0] = ACI_SIZE_TABLE[ACI_SIZE_TABLE.length - 1];
  for (const e of ACI_SIZE_TABLE) {
    cumAfter = cumBefore + e.weight;
    if (sizeRandPt < cumAfter) { sizeRow = e; break; }
    cumBefore = cumAfter;
  }
  const bucketLow  = Math.floor(cumBefore  * 3000 / ACI_SIZE_TOTAL);
  const bucketHigh = Math.floor(cumAfter   * 3000 / ACI_SIZE_TOTAL);
  const sizeQ      = Math.max(1, bucketLow + Math.floor(Math.random() * Math.max(1, bucketHigh - bucketLow)) + 1);
  // Weight roll
  const weightRoll = Math.floor(Math.random() * 3000);
  const wRangeMg   = (fishDef.weightMaxG - fishDef.weightMinG) * 1000;
  const weightMg   = fishDef.weightMinG * 1000 + Math.floor(weightRoll * wRangeMg / 2999);
  const scoreRank       = BigInt(Math.min(3000, sizeQ)) * 3000n * BigInt(Math.max(1, weightMg));
  const value           = Math.max(1, Math.round((fishDef.baseValue || 1) * sizeRow.mult));
  const w1legendary     = !!fishDef.w1legendary;
  const aciMaxDisplaySize = fishDef.zones.includes('lake') ? 3000
    : fishDef.zones.some((z: string) => z === 'river') ? 2500 : 1500;
  return { fishId: fishDef.fishId, rarity, sizeRow, sizeQ, weightMg, scoreRank,
           value, w1legendary, aciMaxDisplaySize };
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { randomUUID: _aciUUID } = require('crypto') as { randomUUID: () => string };

// Automatically chains a new 24h ACI competition the moment the previous one ends, so the island
// never sits empty waiting for an admin to manually recreate one (owner report, 2026-10-28: the
// one existing competition sat expired for 7+ minutes with nothing replacing it — before that,
// ACI had gone an entire month with zero active competition, since nothing anywhere ever
// re-created one; createAciCompetition() was only ever called once, at the original CE-goal
// bootstrap, or via the manual admin endpoint below). Starting the next competition immediately
// does NOT block players from redeeming the previous one's rewards — /pa/aci/reward/pending
// already excludes whichever comp is currently active when looking for an unclaimed finished one,
// and /pa/aci/reward/claim only refuses a claim for the comp that is STILL active, never a past one.
async function _aciAutoRenew(): Promise<void> {
  try {
    const dbPool = getPool();
    if (!dbPool) return;
    const aciGoalEventId = await getAciGoalComplete();
    if (!aciGoalEventId) return; // ACI itself not unlocked yet — nothing to renew
    const activeComp = await getActiveAciCompetition();
    _aciRules2Live = aciRulesOf(activeComp) === 2;
    if (activeComp) return;
    const prevRow = (await dbPool.query(
      `SELECT comp_id, name_index FROM aci_competitions ORDER BY starts_at DESC LIMIT 1`
    ).catch(() => ({ rows: [] as any[] }))).rows[0];
    const prevIdx = prevRow?.name_index ?? null;
    let nameIdx: number;
    do { nameIdx = Math.floor(Math.random() * ACI_COMPETITION_NAMES.length); }
    while (nameIdx === prevIdx && ACI_COMPETITION_NAMES.length > 1);
    const compId = _aciUUID();
    _aciRules2Live = aciRulesOf(await createAciCompetition(compId, nameIdx, prevRow?.comp_id ?? null, await _aciNextRules())) === 2;
    console.log(`[ACI] Auto-started competition ${compId} ("${ACI_COMPETITION_NAMES[nameIdx]}")`);
  } catch (e) {
    console.error('[ACI] Auto-renew failed:', e);
  }
}
// Checked every 2 minutes — frequent enough that the gap between one competition ending and the
// next starting is negligible next to the 24h competition length, cheap enough (two indexed reads,
// a no-op in the overwhelmingly common case) to run this often. Also fires once shortly after
// startup so a competition that expired while the server was redeploying is replaced right away,
// not after waiting out the first 2-minute tick.
setTimeout(() => { _aciAutoRenew(); }, 30_000);
setInterval(() => { _aciAutoRenew(); }, 2 * 60 * 1000);

// GET /pa/aci/comp
app.get('/pa/aci/comp', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const [aciGoalEventId, comp] = await Promise.all([
    getAciGoalComplete(),
    getActiveAciCompetition(),
  ]);
  const rules = aciRulesOf(comp);
  _aciRules2Live = rules === 2;
  // A game without the new island cannot take part in a competition with the new rules: for it there is none.
  if (!comp || (rules === 2 && req.query.rules !== '2')) {
    return res.json({
      ok: true, comp: null,
      aciGoalComplete: !!aciGoalEventId,
      serverTime: Date.now(),
    });
  }
  const winnerCooldown = await isAciWinnerCooldown(uid, comp.comp_id);
  const participation = winnerCooldown ? null : await getAciResult(comp.comp_id, uid);
  res.json({
    ok: true,
    comp: {
      compId:    comp.comp_id,
      nameIndex: comp.name_index,
      name:      ACI_COMPETITION_NAMES[comp.name_index] || 'Competition',
      startsAt:  comp.starts_at,
      endsAt:    comp.ends_at,
      ...(req.query.rules === '2' ? { rules, last: rules === 2 ? await _aciGetLastWinner(comp) : null } : {}),
    },
    aciGoalComplete: !!aciGoalEventId,
    participated:    !!participation,
    bestScore:       participation ? participation.score_rank.toString() : null,
    winnerCooldown,
    serverTime:      Date.now(),
  });
});

// The switch between the old and the new island, for the admin page. GET shows it, POST { startsAt, endsAt } or
// { startsAt: null } changes it. It decides about the NEXT competition; a running one always ends with its own rules.
async function _aciNewState() {
  const [cfg, comp] = await Promise.all([getPARemoteConfig(), getActiveAciCompetition()]);
  return {
    ok: true, plan: aciPlan(cfg.aciNew), ready: _aciNewIsReady(), now: aciRulesOf(comp),
    endsAt: comp ? new Date(comp.ends_at).getTime() : null,
    needs:  { android: ACI_NEW_FIRST_ANDROID, ios: ACI_NEW_FIRST_IOS },
    stores: { android: PA_LATEST_VERSION, ios: PA_IOS_LATEST_VERSION },
  };
}
app.get('/admin/pa/aci/new', paAdminMiddleware, async (_req, res) => {
  try { res.json(await _aciNewState()); } catch (e) { res.status(500).json({ ok: false, error: String(e) }); }
});
app.post('/admin/pa/aci/new', paAdminMiddleware, express.json(), async (req, res) => {
  const plan = aciPlan(req.body);
  if (req.body?.startsAt != null && !plan) return res.status(400).json({ ok: false, error: 'invalid_time' });
  if (plan?.endsAt && plan.endsAt <= plan.startsAt) return res.status(400).json({ ok: false, error: 'invalid_time' });
  try {
    await setPARemoteConfig({ ...(await getPARemoteConfig()), aciNew: plan });
    res.json(await _aciNewState());
  } catch (e) { res.status(500).json({ ok: false, error: String(e) }); }
});

// DELETE /admin/pa/aci/comp  — admin: end the active competition immediately
app.delete('/admin/pa/aci/comp', requireAdmin, async (_req, res) => {
  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const comp = await getActiveAciCompetition();
  if (!comp) return res.json({ ok: false, error: 'no_active_competition' });
  await dbPool.query(`UPDATE aci_competitions SET ends_at = now() WHERE comp_id = $1`, [comp.comp_id]);
  res.json({ ok: true, ended: comp.comp_id });
});

// POST /pa/aci/comp/create  — admin: start a new competition immediately
app.post('/pa/aci/comp/create', requireAdmin, async (req, res) => {
  const existing = await getActiveAciCompetition();
  if (existing) {
    return res.json({ ok: false, error: 'competition_already_active', compId: existing.comp_id });
  }
  const prevAll = await (getPool()!).query(
    `SELECT name_index FROM aci_competitions ORDER BY starts_at DESC LIMIT 1`
  ).catch(() => ({ rows: [] as any[] }));
  const prevIdx = prevAll.rows[0]?.name_index ?? null;
  let nameIdx: number;
  do { nameIdx = Math.floor(Math.random() * ACI_COMPETITION_NAMES.length); }
  while (nameIdx === prevIdx && ACI_COMPETITION_NAMES.length > 1);
  const compId = _aciUUID();
  _aciRules2Live = aciRulesOf(await createAciCompetition(compId, nameIdx, null, await _aciNextRules())) === 2;
  res.json({ ok: true, compId, nameIndex: nameIdx, name: ACI_COMPETITION_NAMES[nameIdx] });
});

// POST /pa/aci/cast/start  { compId }
app.post('/pa/aci/cast/start', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { compId } = req.body;
  if (!compId) return res.status(400).json({ ok: false, error: 'missing_comp_id' });
  const comp = await getActiveAciCompetition();
  if (!comp || comp.comp_id !== compId) {
    return res.json({ ok: false, error: 'competition_not_active' });
  }
  if (aciRulesOf(comp) === 2) return res.json({ ok: false, error: 'update_required' });
  const biteDelayMs = 2000 + Math.floor(Math.random() * 3001);
  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    // Cancel any prior unused token for this player in this comp
    await client.query(
      `UPDATE aci_cast_tokens SET used=true WHERE uid=$1 AND comp_id=$2 AND used=false`,
      [uid, compId]
    );
    const token      = _aciUUID();
    const biteReadyAt = new Date(Date.now() + biteDelayMs);
    await client.query(
      `INSERT INTO aci_cast_tokens (token, uid, comp_id, used, bite_ready_at, created_at)
       VALUES ($1,$2,$3,false,$4,now())`,
      [token, uid, compId, biteReadyAt]
    );
    await client.query('COMMIT');
    res.json({ ok: true, token, biteDelayMs });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ACI cast/start error:', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  } finally {
    client.release();
  }
});

// POST /pa/aci/cast/complete  { token }
app.post('/pa/aci/cast/complete', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { token } = req.body;
  if (!token) return res.status(400).json({ ok: false, error: 'missing_token' });
  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const tRow = (await client.query(
      `SELECT * FROM aci_cast_tokens WHERE token=$1 FOR UPDATE`, [token]
    )).rows[0];
    if (!tRow) {
      await client.query('ROLLBACK');
      return res.json({ ok: false, error: 'token_not_found' });
    }
    if (tRow.uid !== uid) {
      await client.query('ROLLBACK');
      return res.json({ ok: false, error: 'token_owner_mismatch' });
    }
    const winnerCooldown = await isAciWinnerCooldown(uid, tRow.comp_id);
    // Idempotent: return stored result if token was already completed
    if (tRow.used && tRow.result_json) {
      await client.query('ROLLBACK');
      const cachedCatch = JSON.parse(tRow.result_json);
      if (winnerCooldown) {
        cachedCatch.aciWinnerCooldown = true;
        cachedCatch.aciReleased = true;
      }
      return res.json({ ok: true, catch: cachedCatch, isNewBest: false, winnerCooldown, cached: true });
    }
    if (tRow.used) {
      await client.query('ROLLBACK');
      return res.json({ ok: false, error: 'token_already_used' });
    }
    // Verify comp still active
    const compRow = (await client.query(
      `SELECT comp_id FROM aci_competitions WHERE comp_id=$1 AND ends_at > now()`, [tRow.comp_id]
    )).rows[0];
    if (!compRow) {
      await client.query('ROLLBACK');
      return res.json({ ok: false, error: 'competition_expired' });
    }
    // Generate fish + score
    const cd = _rollAciCatch();
    const catchObj = {
      fishId:           cd.fishId,
      rarity:           cd.rarity,
      zone:             'anglers_competition_island',
      size:             cd.sizeRow.size,
      sizeMult:         cd.sizeRow.mult,
      isTrophy:         !!cd.sizeRow.trophy,
      sizeQ:            cd.sizeQ,
      weightMg:         cd.weightMg,
      weightG:          Math.round(cd.weightMg / 1000 * 100) / 100,
      scoreRank:        cd.scoreRank.toString(),
      playerScore:      Number(cd.scoreRank / 3_000_000n),
      caughtAt:         Date.now(),
      compId:           tRow.comp_id,
      value:            cd.value,
      w1legendary:      cd.w1legendary,
      aciMaxDisplaySize: cd.aciMaxDisplaySize,
      aciWinnerCooldown: winnerCooldown,
      aciReleased:       winnerCooldown,
    };
    const resultJson = JSON.stringify(catchObj);
    // Resolve display name
    let displayName = 'Anonymous Angler';
    try {
      const nr = (await client.query(
        `SELECT save_json::jsonb->>'playerName' AS name FROM pa_save_data WHERE uid=$1`, [uid]
      )).rows[0];
      if (nr?.name) displayName = nr.name;
    } catch { /* ignore */ }
    // Check existing best score
    const existing = winnerCooldown ? null : (await client.query(
      `SELECT score_rank FROM aci_results WHERE comp_id=$1 AND uid=$2`, [tRow.comp_id, uid]
    )).rows[0];
    const existingScore = existing ? BigInt(existing.score_rank) : 0n;
    const isNewBest = !existing || cd.scoreRank > existingScore;
    if (!winnerCooldown && !existing) {
      await client.query(
        `INSERT INTO aci_results (comp_id,uid,display_name,score_rank,fish_id,result_json,recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,now())`,
        [tRow.comp_id, uid, displayName, cd.scoreRank.toString(), cd.fishId, resultJson]
      );
    } else if (!winnerCooldown && isNewBest) {
      await client.query(
        `UPDATE aci_results SET score_rank=$1,fish_id=$2,result_json=$3,display_name=$4,recorded_at=now()
         WHERE comp_id=$5 AND uid=$6`,
        [cd.scoreRank.toString(), cd.fishId, resultJson, displayName, tRow.comp_id, uid]
      );
    }
    await client.query(
      `UPDATE aci_cast_tokens SET used=true,result_json=$1 WHERE token=$2`, [resultJson, token]
    );
    await client.query('COMMIT');
    res.json({ ok: true, catch: catchObj, isNewBest: winnerCooldown ? false : isNewBest, winnerCooldown, cached: false });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('ACI cast/complete error:', err);
    res.status(500).json({ ok: false, error: 'server_error' });
  } finally {
    client.release();
  }
});

// GET /pa/aci/leaderboard?compId=...
app.get('/pa/aci/leaderboard', verifyPAToken, async (req, res) => {
  const uid    = res.locals.paUid as string;
  const compId = (req.query.compId as string) || '';
  if (!compId) return res.status(400).json({ ok: false, error: 'missing_comp_id' });
  const [lb, participantCount] = await Promise.all([
    getAciLeaderboard(compId, uid),
    getAciParticipantCount(compId),
  ]);
  res.json({ ok: true, rows: lb.rows, selfRow: lb.selfRow, participantCount });
});

// POST /pa/aci/score/submit  — submit a locally-cast personal-best score
app.post('/pa/aci/score/submit', verifyPAToken, async (req, res) => {
  const uid    = res.locals.paUid as string;
  const { compId, scoreRank, fishId, sizeQ, maxDisplaySize, weightMg, rules } = req.body as {
    rules?: unknown; compId?: string; scoreRank?: string; fishId?: unknown; sizeQ?: unknown; maxDisplaySize?: unknown; weightMg?: unknown;
  };
  if (!compId || !scoreRank) return res.status(400).json({ ok: false, error: 'missing_fields' });
  // Validate scoreRank is a non-negative integer string (BigInt-safe)
  if (!/^\d{1,30}$/.test(scoreRank)) return res.status(400).json({ ok: false, error: 'invalid_score' });

  // Fish/size/weight are optional (older clients may omit them) and only describe the catch behind this
  // score — never used for ranking. Bad/out-of-range values are silently dropped rather than rejected,
  // so a malformed value never blocks the score itself from being recorded.
  const safeFishId = (typeof fishId === 'string' && _aciValidFishIds.has(fishId)) ? fishId : '';
  const safeSizeQ  = (typeof sizeQ === 'number' && Number.isInteger(sizeQ) && sizeQ >= 1 && sizeQ <= 3000) ? sizeQ : 0;
  const safeMaxDisplaySize = (typeof maxDisplaySize === 'number' && Number.isInteger(maxDisplaySize) && maxDisplaySize > 0 && maxDisplaySize <= 100_000) ? maxDisplaySize : 3000;
  const safeWeightMg = (typeof weightMg === 'number' && Number.isFinite(weightMg) && weightMg >= 0 && weightMg <= ACI_MAX_WEIGHT_MG) ? Math.round(weightMg) : 0;
  const resultJson = JSON.stringify({ sizeQ: safeSizeQ, maxDisplaySize: safeMaxDisplaySize, weightMg: safeWeightMg });

  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });

  // Verify comp exists and hasn't ended
  const comp = await dbPool.query(
    `SELECT comp_id, ends_at, name_pool_version FROM aci_competitions WHERE comp_id=$1`, [compId]
  );
  if (!comp.rows[0]) return res.status(404).json({ ok: false, error: 'comp_not_found' });
  if (new Date(comp.rows[0].ends_at) <= new Date()) return res.status(400).json({ ok: false, error: 'competition_expired' });
  const submitted = BigInt(scoreRank);
  const refused = aciScoreError(aciRulesOf(comp.rows[0]), rules, submitted);
  if (refused) return res.status(400).json({ ok: false, error: refused });
  if (await isAciWinnerCooldown(uid, compId)) {
    return res.json({ ok: true, winnerCooldown: true, bestScore: null });
  }

  const existing  = (await dbPool.query(
    `SELECT score_rank::text AS score_rank, display_name FROM aci_results WHERE comp_id=$1 AND uid=$2`, [compId, uid]
  )).rows[0];
  const existingScore = existing ? BigInt(existing.score_rank) : 0n;

  if (!existing) {
    // Best-effort display name from saved game state. Patient Angler stores the chosen name as
    // playerName; displayName is retained only as a compatibility fallback for older/test saves.
    let displayName = 'Anonymous Angler';
    try {
      const save = await loadPASave(uid);
      if (save) {
        const parsed = JSON.parse(save.saveJson) as Record<string, unknown>;
        const savedName = [parsed.playerName, parsed.displayName, parsed.username, parsed.anglerName]
          .find(value => typeof value === 'string' && value.trim()) as string | undefined;
        if (savedName) {
          displayName = savedName.trim().slice(0, 24);
        }
      }
    } catch {}
    await dbPool.query(
      `INSERT INTO aci_results (comp_id,uid,display_name,score_rank,fish_id,result_json,recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,now())`,
      [compId, uid, displayName, submitted.toString(), safeFishId, resultJson]
    );
  } else if (submitted > existingScore) {
    // The catch behind the new personal best replaces the previously recorded fish/size/weight too.
    await dbPool.query(
      `UPDATE aci_results SET score_rank=$1,fish_id=$2,result_json=$3,recorded_at=now()
       WHERE comp_id=$4 AND uid=$5`,
      [submitted.toString(), safeFishId, resultJson, compId, uid]
    );
  }

  const bestScore = submitted > existingScore ? submitted : existingScore;
  return res.json({ ok: true, bestScore: bestScore.toString() });
});

// ACI end-of-competition rewards. Diamonds stay fixed; Auto Income Tokens (1 h of income each) are the
// progression-scaling part of the reward. Keep in sync with the Rewards tab in aci_competition.js.
const ACI_REWARDS = {
  top1:        { diamonds: 50, tokens: 8 },
  top3:        { diamonds: 25, tokens: 5 },
  top5:        { diamonds: 10, tokens: 3 },
  participant: { diamonds: 0,  tokens: 2 },   // requires >= ACI_PARTICIPATION_MIN_CASTS casts
} as const;
const ACI_PARTICIPATION_MIN_CASTS = 25;

// POST /pa/aci/casts/report  { compId, casts }
// Casts are rolled on the client, so the server never sees them one by one. The client reports its running
// total per competition; it is what the "at least 25 casts" participation reward is checked against.
// Plausibility: at most 1 cast per second since the competition started; only for a running competition.
app.post('/pa/aci/casts/report', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { compId, casts } = (req.body || {}) as { compId?: unknown; casts?: unknown };
  if (typeof compId !== 'string' || !compId || compId.length > 80) return res.status(400).json({ ok: false, error: 'missing_comp_id' });
  if (typeof casts !== 'number' || !Number.isInteger(casts) || casts < 0 || casts > 1_000_000) {
    return res.status(400).json({ ok: false, error: 'invalid_casts' });
  }
  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const comp = (await dbPool.query(`SELECT starts_at, ends_at FROM aci_competitions WHERE comp_id = $1`, [compId])).rows[0];
  if (!comp) return res.status(404).json({ ok: false, error: 'comp_not_found' });
  const now = Date.now();
  if (new Date(comp.ends_at).getTime() <= now) return res.status(400).json({ ok: false, error: 'competition_expired' });
  if (await isAciWinnerCooldown(uid, compId)) {
    return res.json({ ok: true, winnerCooldown: true, casts: 0 });
  }
  const maxPlausible = Math.max(0, Math.floor((now - new Date(comp.starts_at).getTime()) / 1000));
  const stored = await reportAciCasts(compId, uid, Math.min(casts, maxPlausible));
  if (stored === null) return res.status(500).json({ ok: false, error: 'server_error' });
  return res.json({ ok: true, casts: stored });
});

// GET /pa/aci/reward/pending  — unclaimed reward from most recent finished comp
// ?direct=1 (clients from 2026-11-02): also returns a claim that was already recorded with direct
// delivery but never acked (e.g. the claim response was lost), flagged alreadyClaimed, with the
// recorded amounts — the client applies it only if its own save does not already have that compId.
app.get('/pa/aci/reward/pending', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const direct = req.query.direct === '1';
  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const activeComp = await getActiveAciCompetition();
  const params: any[] = [uid];
  let excludeClause = '';
  if (activeComp) { params.push(activeComp.comp_id); excludeClause = `AND c.comp_id != $${params.length}`; }
  const unclaimedOrUnacked = direct
    ? `(cl.comp_id IS NULL OR (cl.delivery = 'direct' AND cl.acked_at IS NULL))`
    : `cl.comp_id IS NULL`;
  const row = (await dbPool.query(
    `SELECT c.comp_id, c.name_index, cl.comp_id AS claimed_comp, cl.bracket AS claimed_bracket,
            cl.diamonds AS claimed_diamonds, cl.tokens AS claimed_tokens
     FROM aci_competitions c
     JOIN aci_results r ON r.comp_id = c.comp_id AND r.uid = $1
     LEFT JOIN aci_reward_claims cl ON cl.comp_id = c.comp_id AND cl.uid = $1
     WHERE c.ends_at <= now() AND ${unclaimedOrUnacked} ${excludeClause}
     ORDER BY c.ends_at DESC LIMIT 1`,
    params
  )).rows[0];
  if (!row) return res.json({ ok: true, pending: null });
  if (row.claimed_comp) {
    const [rank, total] = await Promise.all([getAciPlayerRank(row.comp_id, uid), getAciParticipantCount(row.comp_id)]);
    return res.json({ ok: true, pending: {
      compId: row.comp_id, nameIndex: row.name_index, rank, totalParticipants: total,
      bracket: row.claimed_bracket, diamonds: Number(row.claimed_diamonds) || 0, tokens: Number(row.claimed_tokens) || 0,
      alreadyClaimed: true,
    } });
  }
  if (await isAciWinnerCooldown(uid, row.comp_id)) return res.json({ ok: true, pending: null });
  const [rank, total] = await Promise.all([
    getAciPlayerRank(row.comp_id, uid),
    getAciParticipantCount(row.comp_id),
  ]);
  const bracket = getAciRewardBracket(rank, total);
  let diamonds: number = ACI_REWARDS[bracket].diamonds;
  let tokens: number = ACI_REWARDS[bracket].tokens;
  if (bracket === 'participant') {
    if ((await getAciCastCount(row.comp_id, uid)) < ACI_PARTICIPATION_MIN_CASTS) return res.json({ ok: true, pending: null });
  }
  res.json({ ok: true, pending: { compId: row.comp_id, nameIndex: row.name_index, rank, totalParticipants: total, bracket, diamonds, tokens } });
});

// POST /pa/aci/reward/claim  { compId, direct? }
// direct: true (clients from 2026-11-02) — the amounts are returned in the response and the client
// applies them to its own save, then calls /pa/aci/reward/ack. Without it (older clients) the reward
// still goes through pa_corrections exactly as before, so old builds keep working.
app.post('/pa/aci/reward/claim', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { compId } = req.body;
  const direct = req.body?.direct === true;
  if (!compId) return res.status(400).json({ ok: false, error: 'missing_comp_id' });
  if (await isAciWinnerCooldown(uid, compId)) {
    return res.json({ ok: false, error: 'winner_cooldown' });
  }
  // Comp must be over
  const activeComp = await getActiveAciCompetition();
  if (activeComp && activeComp.comp_id === compId) {
    return res.json({ ok: false, error: 'competition_still_active' });
  }
  // Player must have participated
  const result = await getAciResult(compId, uid);
  if (!result) return res.json({ ok: false, error: 'no_participation' });
  // Idempotent. A direct-delivery claim is returned again (with its recorded amounts) so a client
  // whose first response was lost can still apply it; the client's own saved compId list prevents a
  // second payment. A corrections-delivered claim is never re-sent (it was already queued once).
  const prior = await getAciRewardClaim(compId, uid);
  if (prior) {
    if (direct && prior.delivery === 'direct') {
      const [rank0, total0] = await Promise.all([getAciPlayerRank(compId, uid), getAciParticipantCount(compId)]);
      return res.json({ ok: true, alreadyClaimed: true, direct: true, bracket: prior.bracket, rank: rank0, totalParticipants: total0,
        diamonds: Number(prior.diamonds) || 0, tokens: Number(prior.tokens) || 0 });
    }
    return res.json({ ok: false, error: 'already_claimed' });
  }
  const [rank, total] = await Promise.all([
    getAciPlayerRank(compId, uid),
    getAciParticipantCount(compId),
  ]);
  const bracket = getAciRewardBracket(rank, total);
  let diamonds: number = ACI_REWARDS[bracket].diamonds;
  let tokens: number = ACI_REWARDS[bracket].tokens;
  if (bracket === 'participant') {
    if ((await getAciCastCount(compId, uid)) < ACI_PARTICIPATION_MIN_CASTS) tokens = 0;
  }
  // Only the request that actually inserts the claim pays (two concurrent claims could otherwise both
  // pass the check above and queue the reward twice).
  const inserted = await recordAciRewardClaim(compId, uid, bracket, diamonds, tokens, direct ? 'direct' : 'corrections');
  if (!inserted) return res.json({ ok: false, error: 'already_claimed' });
  // Trophy room: permanent record of this placement, independent of the reward-claim payout above.
  if (bracket !== 'participant' && rank !== null) {
    const nameIndex = await getAciCompetitionNameIndex(compId);
    let fishSizeQ = 0, fishMaxDisplaySize = 3000, fishWeightMg = 0;
    try {
      const rj = JSON.parse(result.result_json || '{}') as { sizeQ?: number; maxDisplaySize?: number; weightMg?: number };
      if (typeof rj.sizeQ === 'number') fishSizeQ = rj.sizeQ;
      if (typeof rj.maxDisplaySize === 'number' && rj.maxDisplaySize > 0) fishMaxDisplaySize = rj.maxDisplaySize;
      if (typeof rj.weightMg === 'number') fishWeightMg = rj.weightMg;
    } catch {}
    await recordAciTrophy(uid, compId, nameIndex, bracket, rank, total, result.fish_id || '', fishSizeQ, fishMaxDisplaySize, fishWeightMg, String(result.score_rank ?? '0'));
  }
  if (direct) {
    return res.json({ ok: true, direct: true, bracket, rank, totalParticipants: total, diamonds, tokens });
  }
  if (diamonds > 0 || tokens > 0) {
    const existing = await peekPACorrections(uid);
    const prev = (existing?.corrections || {}) as Record<string, any>;
    const merged: Record<string, any> = { ...prev };
    if (diamonds > 0) merged._aciRewardDiamonds = (typeof prev._aciRewardDiamonds === 'number' ? prev._aciRewardDiamonds : 0) + diamonds;
    if (tokens   > 0) merged._aciRewardTokens   = (typeof prev._aciRewardTokens   === 'number' ? prev._aciRewardTokens   : 0) + tokens;
    await setPACorrections(uid, merged);
  }
  res.json({ ok: true, bracket, rank, totalParticipants: total });
});

// POST /pa/aci/reward/ack  { compId } — direct-delivery client confirms the reward is in its save
app.post('/pa/aci/reward/ack', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { compId } = (req.body || {}) as { compId?: unknown };
  if (typeof compId !== 'string' || !compId || compId.length > 80) return res.status(400).json({ ok: false, error: 'missing_comp_id' });
  await ackAciRewardClaim(compId, uid);
  res.json({ ok: true });
});

// ─── ACI monthly grand prize (owner design, 2026-11-02) ──────────────────────────────────────────
// Placement points from every finished daily competition, best ACI_MONTHLY_BEST_DAYS days count,
// top 5 of each UTC month win ACI_MONTHLY_DIAMONDS (see db.ts for the exact rules). The month is
// finalized (frozen + grants created) once, a few minutes after it ends; players whose save is
// flagged by the auto-clicker check at that moment are skipped and the next player moves up.
// Diamonds are delivered with a two-phase grant (pending -> client applies to its save -> ack), NOT
// via pa_corrections, which a /pa/load peek can drop.
const ACI_MONTHLY_FIRST_MONTH = '2026-11';   // never pay out months before the feature launched
const ACI_MONTHLY_POINTS = [10, 7, 5, 3, 2, 1]; // display only — the SQL in db.ts is the source of truth
const ACI_MONTHLY_FINALIZE_DELAY_MS = 5 * 60 * 1000;

function _aciMonthBounds(offset: number, now: Date = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  const end   = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const key = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`;
  return { key, startIso: start.toISOString(), endIso: end.toISOString(), startsAt: start.getTime(), endsAt: end.getTime() };
}

async function _aciMonthlyExcluded(uid: string): Promise<boolean> {
  try {
    const overrides = await getPlayerDropOverrides(uid);
    const row = await loadPASave(uid);
    return row ? isAutoClickerToday(JSON.parse(row.saveJson), overrides.autoclickerThreshold) : false;
  } catch { return false; } // never exclude on a read failure
}

let _aciMonthlyFinalizing = false;
async function _aciFinalizePreviousMonthIfDue(): Promise<void> {
  if (_aciMonthlyFinalizing) return;
  const prev = _aciMonthBounds(-1);
  if (prev.key < ACI_MONTHLY_FIRST_MONTH) return;
  if (Date.now() < prev.endsAt + ACI_MONTHLY_FINALIZE_DELAY_MS) return;
  _aciMonthlyFinalizing = true;
  try {
    if (await isAciMonthFinalized(prev.key)) return;
    const done = await finalizeAciMonth(prev.key, prev.startIso, prev.endIso, _aciMonthlyExcluded);
    if (done) console.log(`[ACI] Monthly grand prize finalized for ${prev.key}`);
  } catch (e) {
    console.error('[ACI] Monthly finalize failed:', e);
  } finally {
    _aciMonthlyFinalizing = false;
  }
}
setTimeout(() => { _aciFinalizePreviousMonthIfDue(); }, 60_000);
setInterval(() => { _aciFinalizePreviousMonthIfDue(); }, 10 * 60 * 1000);

const _aciMonthlyCache = new Map<string, { at: number; rows: Awaited<ReturnType<typeof getAciMonthlyStandings>> }>();
async function _aciMonthlyStandingsCached(b: ReturnType<typeof _aciMonthBounds>) {
  const hit = _aciMonthlyCache.get(b.key);
  if (hit && Date.now() - hit.at < 2 * 60 * 1000) return hit.rows;
  await syncAciCooldownsForRange(b.startIso, b.endIso);
  const rows = await getAciMonthlyStandings(b.startIso, b.endIso);
  _aciMonthlyCache.clear();
  _aciMonthlyCache.set(b.key, { at: Date.now(), rows });
  return rows;
}

// GET /pa/aci/monthly — current month's standings (finished competitions only) + last month's winners
app.get('/pa/aci/monthly', verifyPAToken, async (_req, res) => {
  const uid = res.locals.paUid as string;
  if (!getPool()) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  try {
    const cur = _aciMonthBounds(0);
    const all = cur.key >= ACI_MONTHLY_FIRST_MONTH ? await _aciMonthlyStandingsCached(cur) : [];
    const toRow = (r: any) => ({ rank: r.rank, display_name: r.display_name, points: r.points, days_counted: r.days_counted, is_self: r.uid === uid });
    const rows = all.slice(0, 20).map(toRow);
    const self = all.find(r => r.uid === uid);
    const selfRow = self && self.rank > 20 ? toRow(self) : null;
    const prev = _aciMonthBounds(-1);
    const prevWinners = prev.key >= ACI_MONTHLY_FIRST_MONTH && await isAciMonthFinalized(prev.key)
      ? (await getAciMonthlyWinners(prev.key)).map(w => ({ rank: w.rank, display_name: w.display_name, points: w.points, diamonds: w.diamonds, is_self: w.uid === uid }))
      : [];
    res.json({
      ok: true,
      monthKey: cur.key, startsAt: cur.startsAt, endsAt: cur.endsAt,
      bestDays: ACI_MONTHLY_BEST_DAYS, diamonds: ACI_MONTHLY_DIAMONDS, points: ACI_MONTHLY_POINTS,
      rows, selfRow, totalPlayers: all.length,
      previous: { monthKey: prev.key, winners: prevWinners },
      serverTime: Date.now(),
    });
  } catch (e) {
    console.error('[ACI] monthly standings failed:', e);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
});

// GET /pa/aci/monthly/pending — this player's unacknowledged monthly prize grants (normally 0 or 1)
app.get('/pa/aci/monthly/pending', verifyPAToken, async (_req, res) => {
  const uid = res.locals.paUid as string;
  if (!getPool()) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  await _aciFinalizePreviousMonthIfDue();
  const grants = await getAciMonthlyUnackedGrants(uid);
  res.json({
    ok: true,
    grants: grants.map(g => ({
      grantId: g.grant_id, monthKey: g.month_key, rank: g.rank,
      points: g.points, daysCounted: g.days_counted, diamonds: g.diamonds,
    })),
  });
});

// POST /pa/aci/monthly/ack  { grantId } — client calls after the diamonds are in its saved state
app.post('/pa/aci/monthly/ack', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { grantId } = (req.body || {}) as { grantId?: unknown };
  if (typeof grantId !== 'string' || !grantId || grantId.length > 80) return res.status(400).json({ ok: false, error: 'missing_grant_id' });
  await ackAciMonthlyGrant(uid, grantId);
  res.json({ ok: true });
});

// GET /admin/pa/aci/monthly?month=YYYY-MM — admin preview of a month's full standings and winners
app.get('/admin/pa/aci/monthly', requireAdmin, async (req, res) => {
  const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : _aciMonthBounds(0).key;
  const [y, m] = month.split('-').map(Number);
  const b = _aciMonthBounds(0, new Date(Date.UTC(y, m - 1, 15)));
  const standings = await getAciMonthlyStandings(b.startIso, b.endIso);
  res.json({
    ok: true, monthKey: b.key, finalized: await isAciMonthFinalized(b.key),
    winners: await getAciMonthlyWinners(b.key),
    standings: standings.slice(0, 50),
  });
});

// GET /pa/aci/trophies — the player's permanent Trophy Room (top1/top3/top5 placements ever claimed)
app.get('/pa/aci/trophies', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const dbPool = getPool();
  if (!dbPool) return res.status(503).json({ ok: false, error: 'db_unavailable' });
  const trophies = await getAciTrophies(uid);
  res.json({ ok: true, trophies });
});

// ── Message in a Bottle ────────────────────────────────────────────────────────
// A bottle drops on the client from manual fishing (1 in 5000 ACI casts, 1 in 10000 everywhere else
// manual — Open Seas / Cavern / Forgotten Isle / Kraken Vault), or is granted through other sources
// (e.g. admin corrections). Opening it asks the server for a single-use gift code worth a randomly
// rolled reward (see _rollBottleReward() / ACI_BOTTLE_REWARD_RANGES below — rolled once at open time
// and persisted, so a later redeem always grants exactly what the player was shown). The code can be
// redeemed by the opener or given to anyone; once it is redeemed it is deleted from the server (see
// /pa/redeem).

// ACI-sourced bottles (found via an actual ACI cast, or an admin grant tagged as ACI-flavored)
// keep the original fixed reward. Bottles found any other way (ordinary manual fishing outside
// ACI) get the smaller randomized reward — that drop is far more frequent (1 in 10000 taps across
// most zones vs ACI's 1 in 5000 casts, itself gated behind the overfishing penalty), so a fixed
// 25/5/25 there would inflate the economy well beyond what ACI's own reward was balanced for.
const ACI_BOTTLE_REWARD_FIXED = { diamonds: 25, autoIncomePackages: 5, treasureMapFragments: 25 } as const;
const ACI_BOTTLE_REWARD_RANGES = {
  diamonds:             { min: 3, max: 10 },
  autoIncomePackages:   { min: 1, max: 3 },
  treasureMapFragments: { min: 5, max: 10 },
} as const;
const ACI_BOTTLE_DAILY_CAP = 5;   // max bottles a player can open per rolling 24 h
const _BOTTLE_CODE_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O/1/I — easy to read out and type
const ACI_BOTTLE_CODE_RE   = /^BTL[A-HJ-NP-Z2-9]{9}$/;              // 12 chars, letters+digits only (the client strips everything else)
const { randomInt: _bottleRandomInt } = require('crypto') as { randomInt: (min: number, max: number) => number };

function _genBottleCode(): string {
  let code = 'BTL';
  for (let i = 0; i < 9; i++) code += _BOTTLE_CODE_CHARSET[_bottleRandomInt(0, _BOTTLE_CODE_CHARSET.length)];
  return code;
}

// randomInt(min, max) is exclusive of max, so +1 to make the configured range inclusive on both ends.
function _rollBottleReward() {
  const r = ACI_BOTTLE_REWARD_RANGES;
  return {
    diamonds:             _bottleRandomInt(r.diamonds.min,             r.diamonds.max             + 1),
    autoIncomePackages:   _bottleRandomInt(r.autoIncomePackages.min,   r.autoIncomePackages.max   + 1),
    treasureMapFragments: _bottleRandomInt(r.treasureMapFragments.min, r.treasureMapFragments.max + 1),
  };
}

// The client reports which compId (if any) it found/was granted the bottle under. 'admin_grant' is
// the fixed marker only ever set by the server's own _addAciMessageBottles correction handler; any
// other non-empty compId must match a real row in aci_competitions to count as ACI-sourced — this
// stops a bottle found through ordinary manual fishing (compId always null there) from claiming the
// better fixed reward by simply sending an arbitrary string.
async function _isAciSourcedCompId(compId: unknown): Promise<boolean> {
  if (compId === 'admin_grant') return true;
  if (typeof compId !== 'string' || !compId) return false;
  const dbPool = getPool();
  if (!dbPool) return false;
  const row = (await dbPool.query(`SELECT 1 FROM aci_competitions WHERE comp_id = $1`, [compId])).rows[0];
  return !!row;
}

// POST /pa/aci/bottle/found  { bottleId, compId? }  → { ok }
// Fire-and-forget: the client calls this the moment a bottle is granted (aciGrantBottle(), both ACI
// and ordinary manual-fishing sources), purely so the server has an independent finder-uid record
// from before any open/redeem action. Never blocks or gates gameplay — a failure here just means
// that one bottle's finder isn't tracked, nothing the player notices.
app.post('/pa/aci/bottle/found', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { bottleId, compId } = (req.body || {}) as { bottleId?: unknown; compId?: unknown };
  if (typeof bottleId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(bottleId)) {
    return res.status(400).json({ ok: false, error: 'invalid_bottle' });
  }
  const safeCompId = typeof compId === 'string' && compId ? compId : null;
  if (safeCompId && await isAciWinnerCooldown(uid, safeCompId)) {
    return res.json({ ok: true, winnerCooldown: true });
  }
  await recordBottleFind(bottleId, uid, safeCompId);
  res.json({ ok: true });
});

// GET /pa/aci/bottle/shared  → { ok, count }
// How many of the player's bottle codes another player redeemed (own redeems never count).
// The client unlocks the hidden "Sharing is Caring" bobber at 5.
app.get('/pa/aci/bottle/shared', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const count = await getSharedBottleCodeCount(uid);
  if (count == null) return res.json({ ok: false, error: 'server_error' });
  res.json({ ok: true, count });
});

// Temporary diagnostic for the Depthlight Core "got it without Abyss Descent unlocked"
// investigation (2026-10-23). Client calls this right after a real Depthlight Core drop fires
// (game.js, inside _applyManualCatchResult) with the exact zone context at that moment, so the
// next real occurrence can be inspected directly in pa_depthlight_drop_log instead of guessed at.
// Remove this endpoint + the table once the root cause is found. Fire-and-forget from the
// client — never blocks or fails the actual drop if this call fails.
app.post('/pa/debug/depthlight-drop', verifyPAToken, express.json({ limit: '2kb' }), async (req, res) => {
  const uid = res.locals.paUid as string;
  const b = (req.body || {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.length <= 64 ? v : null);
  await logDepthlightDrop(uid, {
    catchZone:   str(b.catchZone),
    currentZone: str(b.currentZone),
    fiActive:    !!b.fiActive,
    fiVariant:   str(b.fiVariant),
    aciActive:   !!b.aciActive,
    eiActive:    !!b.eiActive,
    petSource:   !!b.petSource,
  });
  res.json({ ok: true });
});

// GET /pa/player-drop-overrides — the signed-in player's OWN anti-cheat drop cooldown
// overrides (empty object for the overwhelming majority with none set), PLUS a live, automatic
// "autoFlagged" check: if this player's own current-day tap count is over the same threshold the
// admin dashboard's Auto Clickers tab uses, autoFlagged is true and the client suppresses Geode/
// Trophy Fish/Message-in-a-Bottle (manual and ACI — they already share one cooldown key) entirely
// for as long as that stays true. Nothing is written/persisted here — this is recomputed fresh on
// every fetch from the player's own synced save, so it clears itself the moment their own
// tapsToday/tapsTodayDate no longer qualifies (next UTC day, or sooner if conditions change) and
// reapplies automatically if they cross the threshold again. Client fetches this periodically
// during a session (not just once at launch) so it responds within that cadence either way.
app.get('/pa/player-drop-overrides', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const overrides = await getPlayerDropOverrides(uid);
  let autoFlagged = false;
  try {
    const row = await loadPASave(uid);
    if (row) autoFlagged = isAutoClickerToday(JSON.parse(row.saveJson), overrides.autoclickerThreshold);
  } catch { /* malformed/missing save — never flag on a read failure */ }
  res.json({ ok: true, overrides, autoFlagged });
});

// GET /admin/pa/player-drop-overrides/:uid — read a specific player's override values
// Uses paAdminMiddleware (session-cookie auth, same as every other PA dashboard route) — NOT
// requireAdmin (x-admin-key header), which this dashboard's own fetch() calls never send. Using
// requireAdmin here made Load/Save structurally unable to ever succeed from the dashboard UI
// (reported as "Save failed: HTTP 401").
app.get('/admin/pa/player-drop-overrides/:uid', paAdminMiddleware, async (req, res) => {
  const uid = req.params.uid;
  const overrides = await getPlayerDropOverrides(uid);
  res.json({ ok: true, uid, overrides });
});

// POST /admin/pa/player-drop-overrides/:uid  { geodeCooldownHours?, trophyCooldownHours?, bottleCooldownHours?, autoclickerThreshold? }
// Sets (or clears, via 0/null) one player's drop cooldowns and/or their per-player auto-clicker
// tap threshold (replaces the global AUTOCLICKER_TAPS_PER_24H_THRESHOLD=50000 for this uid only —
// set LOWER to watch them more closely, higher to relax a known-legitimate fast clicker). Targets
// only this uid — every other player is completely unaffected and this is never shown anywhere
// in the game UI. Any field omitted from the request body is CLEARED (not left as-is) — this
// endpoint always sets the full override row from what's given, so a caller that wants to change
// only one field without disturbing the others must pass the existing values for the rest too
// (fetch via GET /admin/pa/player-drop-overrides/:uid first).
app.post('/admin/pa/player-drop-overrides/:uid', paAdminMiddleware, express.json(), async (req, res) => {
  const uid = req.params.uid;
  if (!uid) return res.status(400).json({ ok: false, error: 'missing_uid' });
  const body = (req.body || {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0) ? v : undefined;
  const overrides = {
    geodeCooldownHours:   num(body.geodeCooldownHours),
    trophyCooldownHours:  num(body.trophyCooldownHours),
    bottleCooldownHours:  num(body.bottleCooldownHours),
    autoclickerThreshold: num(body.autoclickerThreshold),
  };
  const ok = await setPlayerDropOverrides(uid, overrides);
  if (!ok) return res.status(500).json({ ok: false, error: 'db_error' });
  const saved = await getPlayerDropOverrides(uid);
  res.json({ ok: true, uid, overrides: saved });
});

// POST /pa/aci/bottle/open  { bottleId, compId? }  → { ok, code, reward }
app.post('/pa/aci/bottle/open', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { bottleId, compId } = (req.body || {}) as { bottleId?: unknown; compId?: unknown };
  if (typeof bottleId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(bottleId)) {
    return res.status(400).json({ ok: false, error: 'invalid_bottle' });
  }
  // Bottles are no longer exclusively an ACI drop (can be granted through other sources too),
  // so opening one must not depend on the global ACI unlock state — see getAciGoalComplete().
  // The reward is rolled/selected here but only actually persisted if this open is the first one
  // for this bottleId — a re-send of an already-opened-but-not-yet-redeemed bottle gets back the
  // SAME reward it was shown the first time (openAciBottle handles that), not a fresh roll.
  const reward = (await _isAciSourcedCompId(compId)) ? ACI_BOTTLE_REWARD_FIXED : _rollBottleReward();
  const result = await openAciBottle(uid, bottleId, _genBottleCode(), ACI_BOTTLE_DAILY_CAP, reward);
  if (result.status === 'ok') {
    console.log(`[ACI bottle] ${uid} opened bottle ${bottleId}`);
    return res.json({ ok: true, code: result.code, reward: result.reward });
  }
  if (result.status === 'error') return res.status(500).json({ ok: false, error: 'server_error' });
  return res.json({ ok: false, error: result.status });   // cap_reached | already_redeemed | not_owner
});

// ── Event Island cloud save ───────────────────────────────────────────────────
// Owner 2026-12-07 (player report): island progress stayed on the device it was played on. The island
// save is stored per event, apart from the main cloud save, with its own revision counter so two
// devices never overwrite each other silently (409 -> the game asks the player which save to keep).
// Accepted for known events only, up to 30 days after the end (the game settles end rewards then).
const EI_SAVE_KEEP_MS = 30 * 24 * 3600 * 1000;
function eiSaveEventOk(eventId: string, now: number): boolean {
  const w = EI_EVENT_WINDOWS[eventId];
  return !!w && !w.noRewards && now >= w.start - 60 * 60 * 1000 && now <= w.end + EI_SAVE_KEEP_MS;
}

app.get('/pa/ei/save/:eventId', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const eventId = String(req.params.eventId || '');
  if (!eiSaveEventOk(eventId, Date.now())) return res.json({ ok: false, error: 'event_not_active' });
  const row = await loadEiSave(uid, eventId);
  if (!row) return res.json({ ok: true, save: null, revision: 0 });
  res.json({ ok: true, save: JSON.parse(row.saveJson), revision: row.revision, updatedAt: row.updatedAt });
});

// POST /pa/ei/save  { eventId, save, baseRevision, force? }
app.post('/pa/ei/save', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId, save, baseRevision, force } = req.body || {};
  if (typeof eventId !== 'string' || !save || typeof save !== 'object' || save._eiEventId !== eventId)
    return res.status(400).json({ ok: false, error: 'invalid_request' });
  if (!eiSaveEventOk(eventId, Date.now())) return res.json({ ok: false, error: 'event_not_active' });
  const json = JSON.stringify(save);
  if (json.length > 4 * 1024 * 1024) return res.status(413).json({ ok: false, error: 'too_large' });
  const base = (typeof baseRevision === 'number' && Number.isFinite(baseRevision) && baseRevision >= 0) ? Math.floor(baseRevision) : 0;
  const r = await saveEiSave(uid, eventId, json, base, force === true);
  if (r.ok === true) return res.json({ ok: true, revision: r.revision });
  const fail = r as { ok: false; conflict: boolean; currentRevision?: number };
  if (fail.conflict) return res.status(409).json({ ok: false, error: 'revision_conflict', currentRevision: fail.currentRevision });
  res.status(500).json({ ok: false, error: 'server_error' });
});

// ── EI Catch-Rate Leaderboard ─────────────────────────────────────────────────

// POST /pa/ei/leaderboard/submit  { eventId, catchRate }
app.post('/pa/ei/leaderboard/submit', verifyPAToken, express.json(), async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId, catchRate, displayName: clientName } = req.body;
  if (!eventId || typeof catchRate !== 'number' || catchRate <= 0) {
    return res.status(400).json({ ok: false, error: 'invalid_request' });
  }
  // Scores only count while the event runs (plus a short grace) — see eiRanking.ts.
  if (!eiCanSubmit(String(eventId), Date.now())) return res.json({ ok: false, error: 'event_not_active' });
  let displayName = (typeof clientName === 'string' && clientName.trim()) ? clientName.trim() : '';
  if (!displayName) {
    try {
      const paRow = await loadPASave(uid);
      if (paRow?.saveJson) {
        const s = JSON.parse(paRow.saveJson);
        displayName = s.playerName || s.username || s.anglerName || '';
      }
    } catch {}
    if (!displayName) displayName = 'Angler';
  }
  await upsertEiLbScore(uid, eventId, displayName, catchRate);
  res.json({ ok: true });
});

// GET /pa/ei/leaderboard?eventId=...
app.get('/pa/ei/leaderboard', verifyPAToken, async (req, res) => {
  const uid     = res.locals.paUid as string;
  const eventId = (req.query.eventId as string) || '';
  if (!eventId) return res.status(400).json({ ok: false, error: 'missing_event_id' });

  const rows = await getEiLeaderboard(eventId);
  const total = rows.length;

  // Top 50 with rank
  const top50 = rows.slice(0, 50).map((r, i) => ({
    rank:        i + 1,
    displayName: r.display_name,
    catchRate:   r.catch_rate,
  }));

  // Own rank
  const ownIdx = rows.findIndex(r => r.uid === uid);
  let own: { rank: number; catchRate: number; pctile: number; displayName: string; claimed: boolean; bracket: string; tokens: number } | null = null;
  if (ownIdx >= 0) {
    const rank    = ownIdx + 1;
    // Below 100 players pctile is the place itself, so older game builds (which pick the reward
    // row by pctile <= 1/5/10/25) show the same reward the claim below pays.
    const pctile  = eiLbPercentile(rank, total);
    const reward  = eiLbReward(rank, total);
    const claimed = await hasEiLbClaim(uid, eventId);
    own = { rank, catchRate: rows[ownIdx].catch_rate, pctile, displayName: rows[ownIdx].display_name, claimed, bracket: reward.bracket, tokens: reward.tokens };
  }

  res.json({ ok: true, top50, own, total });
});

// GET /admin/pa/save/:uid  — read raw save fields for a player
app.get('/admin/pa/save/:uid', requireAdmin, async (req, res) => {
  const uid = req.params.uid;
  const paRow = await loadPASave(uid);
  if (!paRow?.saveJson) return res.status(404).json({ ok: false, error: 'not_found' });
  const save = JSON.parse(paRow.saveJson);
  res.json({
    ok: true,
    uid,
    updatedAt: paRow.updatedAt ?? null,
    bestPrestigePearls: save.stats?.bestPrestigePearls ?? null,
    blackPearls: save.blackPearls ?? null,
    prestigeCount: save.prestigeCount ?? null,
    lifePearlsEarned: save.stats?.lifePearlsEarned ?? null,
  });
});

// GET /admin/pa/ei/save/:uid?eventId=...  — read-only summary of a player's Event Island cloud save
app.get('/admin/pa/ei/save/:uid', requireAdmin, async (req, res) => {
  const eventId = String(req.query.eventId || 'christmas_event_island');
  const row = await loadEiSave(req.params.uid, eventId);
  if (!row) return res.status(404).json({ ok: false, error: 'not_found' });
  const s = JSON.parse(row.saveJson);
  res.json({ ok: true, eventId, revision: row.revision, updatedAt: row.updatedAt, bytes: row.saveJson.length,
    savedAt: s._savedAt || null, startedAt: s._eiStartedAt || null, device: s._eiCloudDevice || null,
    spiritEarned: s.stats?.lifeCoinsEarned ?? null, coins: s.coins ?? null, xmasLv: s.xmas?.lv ?? null });
});

// DELETE /admin/pa/ei/leaderboard/entries  { uids?: string[], displayNames?: string[] }  — remove specific players' scores
app.delete('/admin/pa/ei/leaderboard/entries', requireAdmin, express.json(), async (req, res) => {
  const { uids, displayNames } = req.body;
  let deleted = 0;
  if (Array.isArray(uids) && uids.length) deleted += await deleteEiLbEntries(uids);
  if (Array.isArray(displayNames) && displayNames.length) deleted += await deleteEiLbEntriesByName(displayNames);
  if (!deleted && !uids?.length && !displayNames?.length) return res.status(400).json({ ok: false, error: 'uids or displayNames required' });
  res.json({ ok: true, deleted });
});

// POST /pa/ei/leaderboard/claim  { eventId }
app.post('/pa/ei/leaderboard/claim', verifyPAToken, express.json(), async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId } = req.body;
  if (!eventId) return res.status(400).json({ ok: false, error: 'invalid_request' });
  if (!eiCanClaim(String(eventId), Date.now())) return res.json({ ok: false, error: 'event_not_ended' });

  if (await hasEiLbClaim(uid, eventId)) {
    return res.json({ ok: false, error: 'already_claimed' });
  }

  const rows   = await getEiLeaderboard(eventId);
  const total  = rows.length;
  const ownIdx = rows.findIndex(r => r.uid === uid);
  if (ownIdx < 0) return res.json({ ok: false, error: 'no_score' });

  // Place-based below 100 players, percentile from 100 (same as ACI) — see eiRanking.ts.
  const pctile = eiLbPercentile(ownIdx + 1, total);
  const { tokens } = eiLbReward(ownIdx + 1, total);

  if (tokens === 0) return res.json({ ok: false, error: 'not_qualified' });

  // Record claim first (idempotence)
  await recordEiLbClaim(uid, eventId, tokens);

  // Apply tokens to player save
  try {
    const paRow = await loadPASave(uid);
    if (paRow?.saveJson) {
      const save = JSON.parse(paRow.saveJson);
      save.autoIncomePackages = (save.autoIncomePackages || 0) + tokens;
      await savePASave(uid, JSON.stringify(save));
    }
  } catch {}

  res.json({ ok: true, tokens, pctile });
});

// POST /pa/community/claim  { eventId, milestonePct }
app.post('/pa/community/claim', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId, milestonePct } = req.body;
  if (!eventId || typeof milestonePct !== 'number') {
    return res.status(400).json({ ok: false, error: 'invalid_request' });
  }

  const ev = await _ceGetEventCfgById(eventId);
  if (!ev) return res.json({ ok: false, error: 'event_not_found' });

  // Reject claims before event starts
  if (ev.startsAt && Number(ev.startsAt) > Date.now()) return res.json({ ok: false, error: 'event_not_started' });

  const milestones = ev.milestones as Array<Record<string,unknown>>;
  const ms = milestones.find(m => Number(m.pct) === milestonePct);
  if (!ms) return res.json({ ok: false, error: 'unknown_milestone' });

  // Check if already claimed
  if (await hasCEMilestoneClaim(uid, eventId, milestonePct)) {
    return res.json({ ok: false, error: 'already_claimed' });
  }

  const [playerTotal, communityTotal] = await Promise.all([
    getCEContribution(uid, eventId),
    _ceCommunityTotal(eventId, ev),
  ]);
  const communityPct = ev.target ? (communityTotal / Number(ev.target) * 100) : 0;
  const playerPct    = ev.target ? (playerTotal    / Number(ev.target) * 100) : 0;

  // Community milestone: community must have reached pct%
  if (communityPct < milestonePct) {
    return res.json({ ok: false, error: 'milestone_not_reached' });
  }

  await recordCEMilestoneClaim(uid, eventId, milestonePct);
  const milestonesClaimed = await getCEClaimedMilestones(uid, eventId);

  // Build reward — blackPearls with optional bonus diamonds and bobber
  const reward: Record<string,unknown> = {
    type:       ms.type,
    reward_pct: ms.reward_pct,
  };
  if (ms.bonusDiamonds) reward.bonusDiamonds = ms.bonusDiamonds;
  if (ms.bonusBobber) {
    const bb = ms.bonusBobber as Record<string,unknown>;
    if (playerPct >= Number(bb.minPlayerPct)) {
      reward.bonusBobber = bb.id;
      // Also record sentinel 101 so claim-bobber endpoint won't double-grant
      await recordCEMilestoneClaim(uid, eventId, 101);
    }
  }

  res.json({
    ok: true,
    reward,
    status: { playerId: uid, playerTotal, communityTotal, milestonesClaimed },
  });
});

// POST /pa/community/claim-bobber  { eventId }
// Separate bobber claim for players who qualified AFTER claiming the 100% milestone.
// Uses sentinel milestonePct=101 in pa_community_claims to track separately.
app.post('/pa/community/claim-bobber', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId } = req.body;
  if (!eventId) return res.status(400).json({ ok: false, error: 'invalid_request' });

  const ev = await _ceGetEventCfgById(eventId);
  if (!ev) return res.json({ ok: false, error: 'event_not_found' });

  if (ev.startsAt && Number(ev.startsAt) > Date.now()) return res.json({ ok: false, error: 'event_not_started' });

  const ms100 = (ev.milestones as Array<Record<string,unknown>>).find(m => Number(m.pct) === 100 && m.bonusBobber);
  if (!ms100) return res.json({ ok: false, error: 'no_bobber_milestone' });

  if (await hasCEMilestoneClaim(uid, eventId, 101)) {
    return res.json({ ok: false, error: 'already_claimed' });
  }

  const [playerTotal, communityTotal] = await Promise.all([
    getCEContribution(uid, eventId),
    _ceCommunityTotal(eventId, ev),
  ]);
  const communityPct = ev.target ? (communityTotal / Number(ev.target) * 100) : 0;
  const playerPct    = ev.target ? (playerTotal    / Number(ev.target) * 100) : 0;

  if (communityPct < 100) return res.json({ ok: false, error: 'milestone_not_reached' });

  const bb = ms100.bonusBobber as Record<string,unknown>;
  if (playerPct < Number(bb.minPlayerPct)) return res.json({ ok: false, error: 'not_qualified' });

  await recordCEMilestoneClaim(uid, eventId, 101);
  const milestonesClaimed = await getCEClaimedMilestones(uid, eventId);

  res.json({
    ok: true,
    reward: { bonusBobber: bb.id },
    status: { playerId: uid, playerTotal, communityTotal, milestonesClaimed },
  });
});

// ─── CE LB two-phase grant ────────────────────────────────────────────────────

const CE_LB_TIERS_DEFAULT = [
  { key: 'top1',  maxPct:  1, reward_pct: 50, diamonds: 50, autoTokens: 5 },
  { key: 'top3',  maxPct:  3, reward_pct: 30, diamonds: 30, autoTokens: 3 },
  { key: 'top10', maxPct: 10, reward_pct: 15, diamonds: 20, autoTokens: 2 },
  { key: 'top25', maxPct: 25, reward_pct: 10, diamonds: 10, autoTokens: 1 },
];

function _ceTierForPercentile(evCfg: Record<string,unknown>, percentile: number) {
  const tiers = Array.isArray(evCfg.lbTiers)
    ? (evCfg.lbTiers as typeof CE_LB_TIERS_DEFAULT)
    : CE_LB_TIERS_DEFAULT;
  return tiers.find(t => percentile <= t.maxPct) ?? null;
}

function _ceGrantResponse(grant: any) {
  return {
    grantId:   grant.grant_id,
    eventId:   grant.event_id,
    reward:    grant.reward_json,
    rank:      grant.rank_num,
    total:     grant.total_num,
  };
}

// GET /pa/community/lb-pending
// Returns all unacknowledged LB grants for the player from ended archived events.
// No eventId required — covers all eligible events within the claim window.
app.get('/pa/community/lb-pending', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;

  // First: return any already-created unacked grants (covers lost-response retries)
  const existingGrants = await getCEUnackedGrants(uid, CE_POST_EVENT_GRACE_MS);

  // Second: scan archived events for events where the player qualifies but has no grant yet
  const archivedEvents = await getCEArchivedEventsInWindow(CE_POST_EVENT_GRACE_MS);
  const coveredEventIds = new Set(existingGrants.map(g => g.event_id));

  for (const ev of archivedEvents) {
    const eventId  = ev.eventId as string;
    const endsAtMs = Number(ev.endsAt);
    if (!eventId || !endsAtMs || Date.now() < endsAtMs) continue; // not ended yet
    if (coveredEventIds.has(eventId)) continue; // already have a grant

    const perc = await getCEPlayerPercentile(uid, eventId);
    if (!perc) continue;

    const tier = _ceTierForPercentile(ev, perc.percentile);
    if (!tier) continue;

    const reward = {
      type: 'lb', tierKey: tier.key,
      reward_pct: tier.reward_pct, diamonds: tier.diamonds, autoTokens: tier.autoTokens,
    };
    const grant = await createOrGetCELbGrant(uid, eventId, tier.key, reward, perc.rank, perc.total);
    existingGrants.push(grant);
  }

  res.json({ ok: true, grants: existingGrants.map(_ceGrantResponse) });
});

// POST /pa/community/lb-claim  { eventId }
// Idempotent: creates a grant on first call, returns the same grant on retry.
// Never returns already_claimed — a retry always gets the grant back.
app.post('/pa/community/lb-claim', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { eventId } = req.body;
  if (!eventId) return res.status(400).json({ ok: false, error: 'invalid_request' });

  const evCfg = await _ceGetEventCfgById(eventId);
  if (!evCfg) return res.json({ ok: false, error: 'event_not_found' });
  const endsAtMs = Number(evCfg.endsAt);
  if (!endsAtMs || Date.now() < endsAtMs) return res.json({ ok: false, error: 'event_not_ended' });

  // Idempotent: return existing grant if any
  const existing = await getCELbGrant(uid, eventId);
  if (existing && existing.grant_id) {
    return res.json({ ok: true, grant: _ceGrantResponse(existing) });
  }

  const perc = await getCEPlayerPercentile(uid, eventId);
  if (!perc) return res.json({ ok: false, error: 'no_contribution' });

  const tier = _ceTierForPercentile(evCfg, perc.percentile);
  if (!tier) return res.json({ ok: false, error: 'not_in_top_25' });

  const reward = {
    type: 'lb', tierKey: tier.key,
    reward_pct: tier.reward_pct, diamonds: tier.diamonds, autoTokens: tier.autoTokens,
  };
  const grant = await createOrGetCELbGrant(uid, eventId, tier.key, reward, perc.rank, perc.total);
  res.json({ ok: true, grant: _ceGrantResponse(grant) });
});

// POST /pa/community/lb-ack  { grantId }
// Client calls after applying reward to save and confirming the grant is delivered.
app.post('/pa/community/lb-ack', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  const { grantId } = req.body;
  if (!grantId) return res.status(400).json({ ok: false, error: 'missing_grant_id' });
  await ackCELbGrant(uid, grantId);
  res.json({ ok: true });
});

// ─── Patient Angler Redeem Codes ──────────────────────────────────────────────
// Codes are ONLY here on the server — never sent to the client.
// Add new codes here any time without a new app build.
// rewardType: 'coins' | 'diamonds' | 'autoIncome'
// For 'autoIncome': server marks as used, client computes 1h automation income locally.

const PA_REDEEM_CODES: Record<string, {
  // New flexible reward fields — use any combination
  diamonds?: number;
  blackPearls?: number;
  coins?: number;
  autoIncomePackages?: number;
  bobberCosmetics?: string[];
  treasureMaps?: number;
  treasureMapFragments?: number;
  messageBottles?: number;
  krakenTest?: string;
  krakenEnd?: boolean; // ends the player's active boss encounter (client Build 689+)
  xmasTester?: boolean; // X-mas Event test access until 1.02.2027, no rewards (client Build 694+)
  aciPractice?: boolean;
  // Harbor Crate items by loot id, e.g. { patience_hourglass: 5 }. Clients older than minBuild cannot
  // apply them, so such codes should always set minBuild. Frozen Pearl Hives (frozen_hive_epic /
  // frozen_hive_legendary / frozen_hive_mythic) ask for Build 794 by themselves (paFrozenHive.ts).
  harborItems?: Record<string, number>;
  // Lowest client BUILD_NUMBER allowed to redeem; older clients get update_required and the code is NOT consumed.
  minBuild?: number;
  multiUse?: boolean;
  patchArrayAppend?: Record<string, string[]>;
  // Legacy fields — kept for backward compatibility with existing codes
  rewardType?: 'coins' | 'diamonds' | 'autoIncome' | 'blackPearls' | 'save_restore';
  amount?: number;
  bonusDiamonds?: number;
  patch?: Record<string, any>;
  desc: string;
  maxUses?: number;
  // Only players whose cloud save has at least this many prestiges may redeem (others get invalid_code).
  minPrestige?: number;
  targetUid?: string;
  // Valid from this moment (ISO). Before it the code answers like an unknown code (invalid_code).
  startsAt?: string;
  expires?: string;
  // Unopened Depthlight Cores. Clients older than Build 637 ignore this field, so such codes need minBuild: 637.
  depthlightCores?: number;
  // Ancient Civilization currencies (owner 2026-11-26), e.g. { scrap: 1000000, essence: 50 }. Keys: scrap,
  // fibre, food, energy, essence, nav, deepTechRelics, relicOfCthulhu, treasureMapFragments2/3, treasureMaps2/3.
  // Clients older than Build 686 cannot apply it, so such codes need minBuild: 686.
  ancient?: Record<string, number>;
}> = {
  'REVIEW':         { rewardType: 'autoIncome',                                desc: '1h automation income — thank you for the review!' },
  'LAUNCH':         { rewardType: 'coins',    amount: 500,                     desc: 'Launch celebration gift!' },
  'PEARLS5':        { rewardType: 'diamonds', amount: 5,                       desc: '5 Black Pearls gift!' },
  'THANKS4TESTING': { rewardType: 'diamonds', amount: 10,                      desc: 'Thank you for testing! Enjoy 10 Diamonds.' },
  '300':            { rewardType: 'autoIncome', bonusDiamonds: 10,             desc: '1h automation income + 10 Diamonds. Enjoy!' },
  'CLOUDFIX':       { rewardType: 'autoIncome', amount: 48, bonusDiamonds: 50, expires: '2026-07-23T18:05:00Z', desc: 'Sorry for the cloud save issues — 48h automation income + 50 Diamonds!' },
  'FIVE00':         { rewardType: 'diamonds', amount: 20, desc: 'Feel good gift — 20 Diamonds!' },
  'YAYLAUNCH':      { rewardType: 'diamonds', amount: 25, autoIncomePackages: 3, desc: 'Happy launch! 🎉 25 Diamonds + 3 Automation Income Packages!' },
  '1STEVENT':       { rewardType: 'diamonds', amount: 10, autoIncomePackages: 1, desc: 'First Event gift! 10 Diamonds + 1 Auto Income Pack.' },
  'AUTOSELLGRANT7X': { rewardType: 'save_restore', patch: { autoSellPermanent: true, autoSellEnabled: true }, maxUses: 1, targetUid: 'cpUSLr1VmEYsfhAolmNeuQh2QKx2', desc: 'Permanent Auto Seller unlocked!' },
  'STARTERPK8VQ2':   { rewardType: 'diamonds', amount: 200, maxUses: 1, desc: 'Starter Pack delivered — 200 Diamonds! Sorry for the delay.' },
  'EXPTEST24':       { rewardType: 'diamonds', amount: 24, maxUses: 1, targetUid: 'BdY5lhITlTVHiej376i4Iu6kHEm1', desc: 'Expedition test' },
  'GEM20BDY5K':      { diamonds: 20, maxUses: 1, targetUid: 'BdY5lhITlTVHiej376i4Iu6kHEm1', desc: '20 Diamonds gift!' },
  'YNOT':            { rewardType: 'diamonds', amount: 10, autoIncomePackages: 2, expires: '2026-08-15T23:59:59Z', desc: '10 Diamonds + 2 Auto Income Tokens!' },
  'CLOSE21K':        { diamonds: 10, autoIncomePackages: 2, desc: '10 Diamonds + 2 Auto Income Tokens!' },
  'GEM50SLT9X':      { rewardType: 'diamonds',      amount: 50,                                        maxUses: 1, targetUid: 'bEn4s0MPDQPa6Yr97RQjoFuCStf2', desc: 'Sorry for the trouble — 50 Diamonds gift!' },
  'EILOCK8SLT':      { rewardType: 'save_restore',  patch: { _eiAllTiersUnlocked: true },                                                maxUses: 1, targetUid: 'bEn4s0MPDQPa6Yr97RQjoFuCStf2', desc: 'Event Island tiers unlocked!' },
  'EIFIX2BEN':       { rewardType: 'save_restore',  patch: { _eiAllTiersUnlocked: true },                                                maxUses: 1, targetUid: 'bEn4s0MPDQPa6Yr97RQjoFuCStf2', desc: 'Event Island tiers unlocked!' },
  'BOBBER8BEN':      { rewardType: 'save_restore',  patchArrayAppend: { unlockedBobberCosmetics: ['bc_founders'] },                      maxUses: 1, targetUid: 'bEn4s0MPDQPa6Yr97RQjoFuCStf2', desc: 'Founders bobber unlocked!' },
  'FOUNDERS8BEN':    { diamonds: 55, blackPearls: 55, autoIncomePackages: 7, bobberCosmetics: ['bc_founders'], maxUses: 1, targetUid: 'bEn4s0MPDQPa6Yr97RQjoFuCStf2', desc: 'Founders Event — all tier rewards!' },
  'FOUNDERSBEN2':    { bobberCosmetics: ['bc_founders'], maxUses: 1, targetUid: 'bEn4s0MPDQPa6Yr97RQjoFuCStf2', desc: 'Founders Bobber — event reward!' },
  'MAPS3':           { treasureMaps: 2, desc: '2 Treasure Maps — happy exploring!' },
  'LOSTISLES':       { treasureMapFragments: 20, desc: '20 Treasure Map Fragments — go explore the Lost Isles!' },
  'GEM50Y4KW2':      { diamonds: 50, maxUses: 1, targetUid: '70bYhYFIXebyQvGWmYcQleEKuim2', desc: '50 Diamonds gift!' },
  'GEM48CP9RX':      { diamonds: 48, maxUses: 1, targetUid: 'cpUSLr1VmEYsfhAolmNeuQh2QKx2', desc: '48 Diamonds gift!' },
  'ANGLERS50':       { diamonds: 25, autoIncomePackages: 1, desc: '25 Diamonds + 1 Automation Income Token — thanks for being part of the community!' },
  'FESTIVAL21':      { diamonds: 25, blackPearls: 5, autoIncomePackages: 2, expires: '2026-09-23T23:59:59Z', desc: '25 Diamonds + 2 Auto Income Tokens + 5 Black Pearls — community event is coming!' },
  // Boss test codes retired (owner request): 'KRAKENFIGHT' 2026-10-31, 'KRAKENTEST2' 2026-11-22,
  // 'KTEST', 'ATEST' and 'STEST' 2026-11-23. None of them may be redeemable again; do not re-add.
  'ACIPRACTICE':     { aciPractice: true, multiUse: true, desc: 'ACI Practice Mode unlocked — no rewards or leaderboard progress.' },
  'CELEBRATE':       { diamonds: 100, autoIncomePackages: 4, expires: '2026-10-01T23:59:59Z', desc: 'Celebration gift! 🎉 100 Diamonds + 4 Auto Income Tokens!' },
  'IOSLAUNCH':       { diamonds: 100, autoIncomePackages: 10, desc: 'Patient Angler is now on iOS! 🎉 100 Diamonds + 10 Auto Income Tokens!' },
  // Hidden Letters hunt (2026-11-01): the first 5 players with at least 1 prestige get 1 Message in a Bottle.
  'GHOSTREEF':       { messageBottles: 1, maxUses: 5, minPrestige: 1, desc: 'Hidden Letters solved! You are one of the first 5 — 1 Message in a Bottle!' },
  // AngelDescent's 33rd birthday gift (owner 2026-11-06): only on 9.11.2026 Estonian time, only for this player.
  'ANGEL33BDAY':     { autoIncomePackages: 33, harborItems: { geode: 33 }, messageBottles: 3, minBuild: 630, maxUses: 1, targetUid: 'HIRgOsH8cxWSz6amurrPew8XNvp2', startsAt: '2026-11-08T22:00:00Z', expires: '2026-11-09T21:59:59Z', desc: 'Happy 33rd birthday, Angel! 33 Auto Income Tokens + 33 Geodes + 3 Messages in a Bottle!' },
  // AngelDescent birthday code for everyone (owner 2026-11-09): 1 Message in a Bottle per player, 7 days.
  'HAPPYBDAYANGEL':  { messageBottles: 1, expires: '2026-11-16T21:59:59Z', desc: 'Happy birthday, Angel! 1 Message in a Bottle for everyone!' },
  // Owner 2026-11-16: once per player, no expiry. Hourglasses need the harborItems client (Build 630+).
  'NEWBEGINNINGS':   { autoIncomePackages: 5, harborItems: { patience_hourglass: 5 }, minBuild: 630, desc: 'New beginnings! 5 Auto Income Tokens + 5 Patience Hourglasses!' },
  // illmage gift (owner 2026-11-17): only for this player, single use.
  'GOODLUCK':        { harborItems: { patience_hourglass: 25 }, minBuild: 630, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: '25 Patience Hourglasses — enjoy!' },
  'GOODLUCK2':       { harborItems: { patience_hourglass: 30 }, minBuild: 630, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: '30 Patience Hourglasses — good luck!' },
  'GOODLUCK3':       { harborItems: { patience_hourglass: 50 }, minBuild: 630, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: '50 Patience Hourglasses — good luck!' },
  'GOODLUCK4':       { harborItems: { patience_hourglass: 50 }, minBuild: 630, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: '50 Patience Hourglasses — good luck!' },
  'GOODLUCK5':       { harborItems: { patience_hourglass: 100 }, minBuild: 630, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: '100 Patience Hourglasses — good luck!' },
  // Angler's Canvas Bobber (owner 2026-11-18): once per player, no expiry. The bobber and its unlock popup exist from Build 669.
  'WIPEME':          { bobberCosmetics: ['bc_angler_canvas'], minBuild: 669, desc: "Angler's Canvas Bobber unlocked! Open your Bobber Collection to paint it." },
  // Owner 2026-11-18: once per player, active 48 hours (until 2026-11-20 16:35 UTC).
  'HAPPYFISHING':    { diamonds: 25, autoIncomePackages: 2, harborItems: { patience_hourglass: 3 }, minBuild: 630, expires: '2026-11-20T16:35:00Z', desc: '25 Diamonds + 2 Auto Income Tokens + 3 Patience Hourglasses!' },
  // International Men's Day (owner 2026-11-19): once per player, active until end of 21.11 Estonian time.
  'MENSDAY':         { diamonds: 100, harborItems: { patience_hourglass: 5 }, minBuild: 630, expires: '2026-11-21T21:59:59Z', desc: "Happy International Men's Day! 100 Diamonds + 5 Patience Hourglasses!" },
  // Owner 2026-11-21: once per player, active 5 days (until end of 26.11 Estonian time).
  'TIGHTLINES':      { diamonds: 100, harborItems: { patience_hourglass: 5 }, minBuild: 630, expires: '2026-11-26T21:59:59Z', desc: 'Tight lines, angler! 100 Diamonds + 5 Patience Hourglasses!' },
  // Rakados gift (owner 2026-11-25): only for this player, single use.
  'GEM500RK7Q':      { diamonds: 500, maxUses: 1, targetUid: 'mX8k5Plr4LXpacIAwYo8FJDPFVF3', desc: '500 Diamonds gift!' },
  // illmage gift (owner 2026-11-25): only for this player, single use.
  'GEM500IL8M':      { diamonds: 500, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: '500 Diamonds gift!' },
  // Gift (owner 2026-11-25): only for this player, single use.
  'GEMS75XKVN':    { diamonds: 750, maxUses: 1, targetUid: 'Rlnj2DJvxMQrwOltDuBjS9qCwVV2', desc: '750 Diamonds gift!' },
  // illmage gift for a cool custom bobber (owner 2026-12-01): only for this player, single use.
  'BOBBER100IL':     { diamonds: 100, maxUses: 1, targetUid: 'vTYlQoIMiLS1ntXRzdRzI2SIHg13', desc: 'Thanks for the cool custom bobber! 100 Diamonds!' },
  'GIFT500VI':       { diamonds: 500, harborItems: { patience_hourglass: 25 }, minBuild: 630, maxUses: 1, targetUid: 'vIzl0c4uJcgC1AIrTyjY8u8FBun1', desc: '500 Diamonds + 25 Patience Hourglasses - enjoy!' },
  'GIFT500LZ':       { diamonds: 500, harborItems: { patience_hourglass: 25 }, minBuild: 630, maxUses: 1, targetUid: '7LzQiI7OAJYhd5yVA4AW6vuDocg1', desc: '500 Diamonds + 25 Patience Hourglasses - enjoy!' },
  // Owner 2026-11-26: once per player, active 7 days (until end of 03.12 Estonian time).
  'LUCKYANGEL':      { harborItems: { patience_hourglass: 10 }, minBuild: 630, expires: '2026-12-03T21:59:59Z', desc: '10 Patience Hourglasses — enjoy!' },
  // Abyss bosses 4-7 test fights (owner 2026-11-26): repeatable, test mode, the bosses exist from Build 687.
  'FWTEST':          { krakenTest: 'floodgate_warden',      multiUse: true, minBuild: 687, desc: 'Floodgate Warden test fight' },
  'IATEST':          { krakenTest: 'ink_archivist',         multiUse: true, minBuild: 687, desc: 'Ink Archivist test fight' },
  'DHTEST':          { krakenTest: 'drowned_hierophant',    multiUse: true, minBuild: 687, desc: 'Drowned Hierophant test fight' },
  'HSTEST':          { krakenTest: 'herald_of_the_sleeper', multiUse: true, minBuild: 687, desc: 'Herald of the Sleeper test fight' },
  'BOSSEND':         { krakenEnd: true, multiUse: true, minBuild: 689, desc: 'Ends the active boss encounter' },
  'ENDBOSS':         { krakenEnd: true, multiUse: true, minBuild: 689, desc: 'Ends the active boss encounter' },
  // XMASTEST removed 2026-11-29: the X-mas tester period is over (event goes live 7.12.2026).
  // 100 Discord members (owner 2026-11-28): everyone once, never expires.
  'DISCORD100':      { diamonds: 200, harborItems: { patience_hourglass: 10 }, minBuild: 630, desc: 'Thank you for 100 Discord members! 200 Diamonds + 10 Patience Hourglasses!' },
  // Owner 2026-12-03: thanks to Opticon for the new-player feedback; everyone once, never expires.
  'TNXOPTICON':      { diamonds: 100, harborItems: { patience_hourglass: 5 }, minBuild: 630, desc: 'Thanks Opticon! 100 Diamonds + 5 Patience Hourglasses!' },
  // Owner 2026-12-03: same reward as TNXOPTICON, only for this player, single use.
  'GIFT100ZV':       { diamonds: 100, harborItems: { patience_hourglass: 5 }, minBuild: 630, maxUses: 1, targetUid: 'ZV3mgnULx2MMdcx0oBKkRjhJRX33', desc: '100 Diamonds + 5 Patience Hourglasses - thank you!' },
  // 2nd Advent (owner 2026-12-06): once per player, active until end of 12.12 Estonian time (eve of the 3rd Advent).
  'ADVENT2':         { harborItems: { patience_hourglass: 25 }, minBuild: 630, expires: '2026-12-12T21:59:59Z', desc: 'Happy 2nd Advent! 25 Patience Hourglasses!' },
  // 3rd Advent (owner 2026-12-13): once per player, active until end of 19.12 Estonian time (eve of the 4th Advent).
  'ADVENT3':         { diamonds: 250, harborItems: { patience_hourglass: 25 }, minBuild: 630, expires: '2026-12-19T21:59:59Z', desc: 'Happy 3rd Advent! 250 Diamonds + 25 Patience Hourglasses!' },
  // 4th Advent (owner 2026-12-20): once per player, active until end of 26.12 Estonian time.
  'ADVENT4':         { diamonds: 300, harborItems: { patience_hourglass: 25 }, minBuild: 630, expires: '2026-12-26T21:59:59Z', desc: 'Happy 4th Advent! 300 Diamonds + 25 Patience Hourglasses!' },
  // Riddle hunt 2 (owner 2026-12-06), same rules as GHOSTREEF: the first 10 players with at least 1 prestige get 10 Patience Hourglasses.
  'KRAKENFROST':     { harborItems: { patience_hourglass: 10 }, maxUses: 10, minPrestige: 1, minBuild: 630, desc: 'Riddle Hunt solved! You are one of the first 10 - 10 Patience Hourglasses!' },
  // Owner 2026-12-16: everyone once, never expires.
  'GOODLUCKALL':     { diamonds: 100, harborItems: { patience_hourglass: 10 }, minBuild: 630, desc: 'Good luck, angler! 100 Diamonds + 10 Patience Hourglasses!' },
  // Christmas (owner 2026-12-25): the 4th Advent reward + 2 Messages in a Bottle, once per player, active until end of 31.12 Estonian time.
  'MERRYXMAS':       { diamonds: 300, harborItems: { patience_hourglass: 25 }, messageBottles: 2, minBuild: 630, expires: '2026-12-31T21:59:59Z', desc: 'Merry Christmas! 300 Diamonds + 25 Patience Hourglasses + 2 Messages in a Bottle!' },
};

// ── Angler's Canvas Bobber short share codes (2026-11-18) ────────────────────────────────
// POST publishes the caller's ONE design (uid only from the verified token) and returns ACB-XXXX-XXXX;
// the same design returns the same code, a changed design gets a new code and the old one stops
// working. GET resolves a code to the design data only, never to any account information. Neither
// touches pa_save_data or any cloud-save endpoint.
app.post('/pa/canvas-bobber', verifyPAToken, express.json({ limit: '100kb' }), async (req, res) => {
  const uid = res.locals.paUid as string;
  const r = await publishCanvasBobber(query, uid, req.body && req.body.designData);
  if (!r.ok) return res.status(r.status || 400).json({ ok: false, error: r.error });
  res.json({ ok: true, shareCode: r.shareCode });
});
app.get('/pa/canvas-bobber/:shareCode', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  if (!canvasLookupAllowed(uid)) return res.status(429).json({ ok: false, error: 'rate_limit' });
  const r = await lookupCanvasBobber(query, req.params.shareCode);
  if (!r.ok) return res.status(r.status || 400).json({ ok: false, error: r.error });
  res.json({ ok: true, designData: r.designData });
});

app.post("/pa/redeem", express.json(), async (req, res) => {
  const { uid, code: rawCode } = req.body;

  if (!uid || typeof uid !== 'string' || uid.length < 4)
    return res.json({ ok: false, error: 'missing_uid' });
  if (!rawCode || typeof rawCode !== 'string')
    return res.json({ ok: false, error: 'missing_code' });

  const code  = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const entry = PA_REDEEM_CODES[code];

  // Message-in-a-Bottle gift codes live in the database, not in PA_REDEEM_CODES.
  // Single use: redeemAciBottleCode() deletes the row, so the code is gone from the server after this.
  if (!entry && ACI_BOTTLE_CODE_RE.test(code)) {
    if (!getDbStatus().available) return res.json({ ok: false, error: 'server_error' });
    const outcome = await redeemAciBottleCode(code, uid);
    if (outcome.status === 'error')   return res.json({ ok: false, error: 'server_error' });
    if (outcome.status === 'invalid') return res.json({ ok: false, error: 'invalid_code' });
    console.log(`[ACI bottle] code ${code} redeemed by ${uid}`);
    const rw = outcome.reward;
    return res.json({
      ok: true,
      desc: `Message in a Bottle — ${rw.diamonds} Diamonds + ${rw.autoIncomePackages} Auto Income Tokens + ${rw.treasureMapFragments} Treasure Map Fragments!`,
      reward: rw,
    });
  }

  if (!entry)
    return res.json({ ok: false, error: 'invalid_code' });
  if (entry.startsAt && new Date() < new Date(entry.startsAt))
    return res.json({ ok: false, error: 'invalid_code' });
  if (entry.expires && new Date() > new Date(entry.expires))
    return res.json({ ok: false, error: 'expired' });
  const minBuild = paRedeemMinBuild(entry);
  if (minBuild != null && !(Number(req.body.build) >= minBuild))
    return res.json({ ok: false, error: 'update_required' });
  // targetUid: code is locked to a specific player — others see invalid_code
  if (entry.targetUid && entry.targetUid !== uid)
    return res.json({ ok: false, error: 'invalid_code' });
  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'server_error' });

  // minPrestige: read the player's cloud save; no save or too few prestiges = not eligible
  if (entry.minPrestige != null) {
    const rows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
    const raw = rows?.[0]?.save_json;
    let prestiges = 0;
    try { const s = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {}; prestiges = Number(s.prestigeCount) || 0; } catch { prestiges = 0; }
    if (prestiges < entry.minPrestige) return res.json({ ok: false, error: 'invalid_code' });
  }

  // maxUses: count check + insert under one per-code lock, so simultaneous redeems cannot exceed the cap
  if (entry.maxUses != null && !entry.multiUse) {
    const result = await checkAndRecordPARedeemCapped(uid, code, entry.maxUses);
    if (result === 'already_redeemed') return res.json({ ok: false, error: 'already_redeemed' });
    if (result === 'max_uses_reached') return res.json({ ok: false, error: 'expired' });
    if (result === 'error')            return res.json({ ok: false, error: 'server_error' });
  } else if (entry.maxUses != null) {
    const rows = await query(`SELECT COUNT(*)::INT AS n FROM pa_codes_used WHERE code = $1`, [code]);
    const used = rows?.[0]?.n ?? 0;
    if (used >= entry.maxUses) return res.json({ ok: false, error: 'invalid_code' });
  }

  if (!entry.multiUse && entry.maxUses == null) {
    const result = await checkAndRecordPARedeem(uid, code);
    if (result === 'already_redeemed') return res.json({ ok: false, error: 'already_redeemed' });
    if (result === 'error')            return res.json({ ok: false, error: 'server_error' });
  }

  if (entry.rewardType === 'save_restore') {
    // patchArrayAppend: read cloud save, append new items to specified arrays, return only those arrays as patch
    if (entry.patchArrayAppend) {
      const rows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
      const raw = rows?.[0]?.save_json;
      const saveObj: Record<string, any> = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
      const resultPatch: Record<string, any[]> = {};
      for (const [key, items] of Object.entries(entry.patchArrayAppend)) {
        const existing: string[] = Array.isArray(saveObj[key]) ? saveObj[key] : [];
        const merged = [...existing];
        for (const item of items) { if (!merged.includes(item)) merged.push(item); }
        resultPatch[key] = merged;
      }
      return res.json({ ok: true, desc: entry.desc, reward: { rewardType: 'save_restore', save: resultPatch } });
    }
    // If the code entry has a patch, return just the patch fields (client does Object.assign(G, patch)).
    // Also apply any NC fields from the patch directly to the DB save so the next client upload
    // doesn't fail the nc_fraud check (prev[field]=false → next[field]=true without receipt).
    if (entry.patch) {
      const NC_PROMO_FIELDS = new Set(['autoSellPermanent', 'removeAds', 'devSupportOwned', 'devSupportOwned2']);
      const ncPatch = Object.fromEntries(Object.entries(entry.patch).filter(([k]) => NC_PROMO_FIELDS.has(k)));
      if (Object.keys(ncPatch).length > 0) {
        try {
          const ncRows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
          if (ncRows?.[0]?.save_json) {
            const ncSave = typeof ncRows[0].save_json === 'string' ? JSON.parse(ncRows[0].save_json) : ncRows[0].save_json;
            Object.assign(ncSave, ncPatch);
            await savePASave(uid, JSON.stringify(ncSave));
            console.log(`[PA promo] NC patch applied to DB for ${uid}:`, ncPatch);
          }
        } catch (e) { console.error('[PA promo] NC patch DB update failed:', e); }
      }
      return res.json({ ok: true, desc: entry.desc, reward: { rewardType: 'save_restore', save: entry.patch } });
    }
    const rows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
    if (!rows || rows.length === 0) return res.json({ ok: false, error: 'no_save_found' });
    const raw = rows[0].save_json;
    const saveObj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return res.json({ ok: true, desc: entry.desc, reward: { rewardType: 'save_restore', save: saveObj } });
  }

  const reward: Record<string, any> = {};
  if (entry.rewardType) {
    // Legacy mode
    reward.rewardType = entry.rewardType;
    if (entry.amount             != null) reward.amount             = entry.amount;
    if (entry.bonusDiamonds      != null) reward.bonusDiamonds      = entry.bonusDiamonds;
    if (entry.autoIncomePackages != null) reward.autoIncomePackages = entry.autoIncomePackages;
  } else {
    // New flexible mode — any combination of reward fields
    if (entry.diamonds           != null) reward.diamonds           = entry.diamonds;
    if (entry.blackPearls        != null) reward.blackPearls        = entry.blackPearls;
    if (entry.coins              != null) reward.coins              = entry.coins;
    if (entry.autoIncomePackages != null) reward.autoIncomePackages = entry.autoIncomePackages;
    if (entry.bobberCosmetics        != null) reward.bobberCosmetics        = entry.bobberCosmetics;
    if (entry.treasureMaps           != null) reward.treasureMaps           = entry.treasureMaps;
    if (entry.treasureMapFragments   != null) reward.treasureMapFragments   = entry.treasureMapFragments;
    if (entry.messageBottles         != null) reward.messageBottles         = entry.messageBottles;
    if (entry.krakenTest             != null) reward.krakenTest             = entry.krakenTest;
    if (entry.krakenEnd              != null) reward.krakenEnd              = entry.krakenEnd;
    if (entry.xmasTester             != null) reward.xmasTester             = entry.xmasTester;
    if (entry.aciPractice            != null) reward.aciPractice            = entry.aciPractice;
    if (entry.harborItems            != null) reward.harborItems            = entry.harborItems;
    if (entry.depthlightCores        != null) reward.depthlightCores        = entry.depthlightCores;
    if (entry.ancient                != null) reward.ancient                = entry.ancient;
  }

  res.json({ ok: true, desc: entry.desc, reward });
});

// ─── Patient Angler Referral System ──────────────────────────────────────────

const _REFERRAL_CHARSET   = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const _REFERRAL_REWARD    = 25;
const _REFERRAL_MAX_INVITES = 20;

function _genReferralCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++)
    code += _REFERRAL_CHARSET[Math.floor(Math.random() * _REFERRAL_CHARSET.length)];
  return code;
}

async function _ensureReferralCode(uid: string): Promise<string | null> {
  const existing = await query(`SELECT code FROM pa_referral_codes WHERE uid = $1`, [uid]);
  if (existing?.[0]?.code) return existing[0].code;
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = _genReferralCode();
    try {
      await query(`INSERT INTO pa_referral_codes (uid, code) VALUES ($1, $2)`, [uid, code]);
      return code;
    } catch (e: any) {
      if (e?.code === '23505') continue; // unique violation — try another code
      throw e;
    }
  }
  return null;
}

// GET /pa/referral — returns the player's referral code and usage stats
app.get('/pa/referral', verifyPAToken, async (req, res) => {
  const uid = res.locals.paUid as string;
  if (!getDbStatus().available) return res.json({ ok: false, error: 'server_error' });

  const code = await _ensureReferralCode(uid).catch(() => null);
  if (!code) return res.json({ ok: false, error: 'server_error' });

  const [usedRow, countRow] = await Promise.all([
    query(`SELECT referrer_uid, code AS used_code, used_at FROM pa_referral_uses WHERE uid = $1`, [uid]),
    query(`SELECT COUNT(*)::INT AS n FROM pa_referral_uses WHERE referrer_uid = $1`, [uid]),
  ]);

  // Always null since the 7-day limit was removed (owner 2026-11-19): older clients only run their
  // own 7-day check when this is set, so they now allow the code too.
  const accountCreatedAt = null;

  res.json({
    ok: true,
    code,
    usedCode:      usedRow?.[0]?.used_code    || null,
    referrerUid:   usedRow?.[0]?.referrer_uid || null,
    usedAt:        usedRow?.[0]?.used_at       || null,
    referralCount: countRow?.[0]?.n            ?? 0,
    accountCreatedAt,
  });
});

// POST /pa/referral/use — validate and grant referral reward
app.post('/pa/referral/use', verifyPAToken, express.json(), async (req, res) => {
  const uid = res.locals.paUid as string;
  const { referralCode: rawCode } = req.body;

  if (!rawCode || typeof rawCode !== 'string')
    return res.json({ ok: false, error: 'invalid_code' });

  const referralCode = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (referralCode.length !== 6)
    return res.json({ ok: false, error: 'invalid_code' });

  if (!getDbStatus().available)
    return res.json({ ok: false, error: 'server_error' });

  // Find referrer
  const codeRows = await query(`SELECT uid FROM pa_referral_codes WHERE code = $1`, [referralCode]);
  if (!codeRows?.length)
    return res.json({ ok: false, error: 'invalid_code' });

  const referrerUid = codeRows[0].uid as string;

  if (referrerUid === uid)
    return res.json({ ok: false, error: 'own_code' });

  // No account-age limit any more (owner 2026-11-19): any player who has not used a code may use one.

  // Check current player hasn't already used a code
  const usedRows = await query(`SELECT uid FROM pa_referral_uses WHERE uid = $1`, [uid]);
  if (usedRows?.length)
    return res.json({ ok: false, error: 'already_used' });

  // Check referrer hasn't hit invite limit
  const countRows = await query(`SELECT COUNT(*)::INT AS n FROM pa_referral_uses WHERE referrer_uid = $1`, [referrerUid]);
  if ((countRows?.[0]?.n ?? 0) >= _REFERRAL_MAX_INVITES)
    return res.json({ ok: false, error: 'referrer_full' });

  // Atomic insert — ON CONFLICT prevents double-claiming from race conditions
  const insertResult = await query(
    `INSERT INTO pa_referral_uses (uid, referrer_uid, code) VALUES ($1, $2, $3)
     ON CONFLICT (uid) DO NOTHING RETURNING uid`,
    [uid, referrerUid, referralCode]
  );
  if (!insertResult?.length)
    return res.json({ ok: false, error: 'already_used' });

  // Grant diamonds to the new player (response already carries reward; server save is backup)
  const _grantNewPlayerDiamonds = async () => {
    try {
      const saveRow = await loadPASave(uid);
      if (saveRow) {
        const save: Record<string, any> = JSON.parse(saveRow.saveJson);
        save.diamonds = (save.diamonds || 0) + _REFERRAL_REWARD;
        await savePASave(uid, JSON.stringify(save));
      }
      await addTrustedDiamonds(uid, _REFERRAL_REWARD);
    } catch (e) {
      console.error(`[Referral] new-player diamond grant failed for ${uid}:`, e);
    }
  };

  // Grant diamonds to the referrer via corrections so their local game receives it
  // on the next cloud load (local save is authoritative and would otherwise overwrite the server save).
  const _grantReferrerDiamonds = async () => {
    try {
      const existing = await peekPACorrections(referrerUid);
      const prev = (existing?.corrections || {}) as Record<string, any>;
      const prevAdd = typeof prev._addDiamonds === 'number' ? prev._addDiamonds : 0;
      await setPACorrections(referrerUid, { ...prev, _addDiamonds: prevAdd + _REFERRAL_REWARD });
      await addTrustedDiamonds(referrerUid, _REFERRAL_REWARD);
    } catch (e) {
      console.error(`[Referral] referrer diamond grant failed for ${referrerUid}:`, e);
    }
  };

  await Promise.all([_grantNewPlayerDiamonds(), _grantReferrerDiamonds()]);

  console.log(`[Referral] ${uid} used code ${referralCode} (referrer: ${referrerUid}) — +${_REFERRAL_REWARD} each`);
  res.json({ ok: true, reward: _REFERRAL_REWARD, message: `+${_REFERRAL_REWARD} Diamonds! Referral successful.` });
});

// ─── Patient Angler Analytics ─────────────────────────────────────────────────
// (imports for this section moved to the top of the file — see the comment there)

const _urlForm = express.urlencoded({ extended: false, limit: '4kb' });

// Player-facing analytics endpoint (no admin auth — just uid validation inside handler)
app.post('/pa/analytics/progress', express.json({ limit: '64kb' }), handleAnalyticsProgress);

// ── Patient Angler IAP ────────────────────────────────────────────────────────

const PA_PACKAGE_NAME = "com.henlygames.patientangler";
const PA_APPLE_ID = 6815526962;

// @apple/app-store-server-library is lazy-loaded the same way googleapis is above (see that
// comment for the full rationale) — only used for iOS purchase verification, so there's no reason
// to hold it (and construct both verifiers, including reading the root certificate files off
// disk) in memory for the server's entire lifetime when most requests never touch it. Loaded once
// on first actual use and cached; identical certs/environments/error handling to before, only the
// load timing changed.
let _paAppleProductionVerifier: SignedDataVerifier | null = null;
let _paAppleSandboxVerifier: SignedDataVerifier | null = null;
let _paAppleVerifiersReady = false;

async function _ensureAppleVerifiers(): Promise<void> {
  if (_paAppleVerifiersReady) return;
  _paAppleVerifiersReady = true;
  try {
    const { Environment: AppleEnvironment, SignedDataVerifier: SignedDataVerifierCtor } = await import('@apple/app-store-server-library');
    const certDir = path.join(process.cwd(), 'apple-root-certificates');
    const roots = [
      readFileSync(path.join(certDir, 'AppleRootCA-G2.cer')),
      readFileSync(path.join(certDir, 'AppleRootCA-G3.cer')),
    ];
    _paAppleProductionVerifier = new SignedDataVerifierCtor(
      roots, true, AppleEnvironment.PRODUCTION, PA_PACKAGE_NAME, PA_APPLE_ID
    );
    _paAppleSandboxVerifier = new SignedDataVerifierCtor(
      roots, true, AppleEnvironment.SANDBOX, PA_PACKAGE_NAME
    );
    console.log('[PA-IAP] Apple StoreKit JWS verification ready');
  } catch (error: any) {
    console.error('[PA-IAP] Apple StoreKit JWS verification unavailable:', error?.message || error);
  }
}

// Server-authoritative PA product catalog — must match iap.js DIAMOND_PACK_MAP exactly.
const PA_PRODUCT_CATALOG: Record<string, { type: 'consumable' | 'non_consumable'; diamonds?: number; grant: Record<string, any> }> = {
  starter:               { type: 'consumable',     diamonds: 200,  grant: { diamonds: 200  } },
  pouch:                 { type: 'consumable',     diamonds: 400,  grant: { diamonds: 400  } },
  chest:                 { type: 'consumable',     diamonds: 1100, grant: { diamonds: 1100 } },
  vault:                 { type: 'consumable',     diamonds: 2500, grant: { diamonds: 2500 } },
  remove_ads:            { type: 'non_consumable',              grant: { removeAds: true } },
  permanent_autoseller:  { type: 'non_consumable',              grant: { permanentAutoSell: true } },
  permanent_expedition_manager: { type: 'non_consumable', grant: { permanentManager: true } },
  dev_support_package:   { type: 'non_consumable',              grant: { devSupport: true } },
  dev_support_package_2: { type: 'non_consumable',              grant: { devSupport2: true } },
  dev_support_mini:      { type: 'consumable',                  grant: { devSupportMini: 2 } },
  dev_support_mini_2:    { type: 'consumable',                  grant: { devSupportMini2: 2 } },
  dev_support_credit_1:  { type: 'consumable',                  grant: { devSupportCredits: 1 } },
  dev_support_credit_10: { type: 'consumable',                  grant: { devSupportCredits: 10 } },
  dev_support_credit_20: { type: 'consumable',                  grant: { devSupportCredits: 20 } },
  patience_hourglass_3:  { type: 'consumable',                  grant: { patienceHourglasses: 3 } },
  patience_hourglass_10: { type: 'consumable',                  grant: { patienceHourglasses: 10 } },
  patience_hourglass_20: { type: 'consumable',                  grant: { patienceHourglasses: 20 } },
  // Frozen Pearl Hives: offered only while the remote config frozenHiveSale is open. A paid purchase is
  // always granted, also when the season ends between the payment and this call or the limit is passed:
  // the game asks /pa/iap/frozen-hives before it lets the player pay.
  frozen_hive_epic:      { type: 'consumable',                  grant: { frozenHiveEpic: 1 } },
  frozen_hive_legendary: { type: 'consumable',                  grant: { frozenHiveLegendary: 1 } },
  frozen_hive_mythic:    { type: 'consumable',                  grant: { frozenHiveMythic: 1 } },
  prestige_pack:         { type: 'consumable',     diamonds: 100, grant: { diamonds: 100 } },
  'ei_event_reward':     { type: 'consumable',                  grant: { eiAllTiersUnlocked: true } },
  time_skip_12:          { type: 'consumable',                  grant: { autoIncomePackages: 12 } },
  time_skip_24:          { type: 'consumable',                  grant: { autoIncomePackages: 24 } },
  cash_bobber:           { type: 'non_consumable',              grant: { cashBobber: true } },
};

// Returns quantity=1 on any failure path — callers must check `valid` before using anything else.
async function verifyWithGooglePlayPA(productId: string, purchaseToken: string): Promise<{ valid: boolean; quantity: number }> {
  const keyJson = process.env.GOOGLE_PLAY_KEY_JSON;
  if (!keyJson) {
    console.error('[PA-IAP] Rejected — GOOGLE_PLAY_KEY_JSON not configured.');
    return { valid: false, quantity: 1 };
  }
  try {
    const credentials = JSON.parse(keyJson);
    const google = await _googleapis();
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
    const publisher = google.androidpublisher({ version: 'v3', auth });
    const res = await publisher.purchases.products.get({
      packageName: PA_PACKAGE_NAME,
      productId,
      token: purchaseToken,
    });
    const state = res.data.purchaseState;
    if (state !== 0) {
      console.warn(`[PA-IAP] Google Play rejected token — purchaseState=${state}`);
      return { valid: false, quantity: 1 };
    }
    // Multi-quantity one-time products: Google's ProductPurchase resource carries `quantity` for
    // eligible consumables (Play Console per-product setting controls whether the purchase sheet
    // offers a quantity stepper at all). Server-verified — this is the only value ever trusted for
    // scaling a grant; the native plugin's own reported quantity is informational only.
    const quantity = Math.max(1, Math.floor(Number((res.data as any).quantity) || 1));
    return { valid: true, quantity };
  } catch (err: any) {
    console.error('[PA-IAP] Google Play API error:', err?.message || err);
    return { valid: false, quantity: 1 };
  }
}

async function verifyWithApplePA(
  productId: string,
  signedTransaction: string
): Promise<{ valid: boolean; quantity: number; transactionId?: string; originalTransactionId?: string; environment?: string }> {
  await _ensureAppleVerifiers();
  if (!_paAppleProductionVerifier || !_paAppleSandboxVerifier) {
    console.error('[PA-IAP] Apple purchase rejected — JWS verifiers are unavailable.');
    return { valid: false, quantity: 1 };
  }

  let decoded: JWSTransactionDecodedPayload | null = null;
  for (const verifier of [_paAppleProductionVerifier, _paAppleSandboxVerifier]) {
    try {
      decoded = await verifier.verifyAndDecodeTransaction(signedTransaction);
      break;
    } catch {
      // A production transaction fails the sandbox environment check and vice versa.
    }
  }

  if (!decoded || !decoded.transactionId || decoded.productId !== productId || decoded.revocationDate) {
    console.warn('[PA-IAP] Apple rejected transaction JWS or product/revocation check failed.');
    return { valid: false, quantity: 1 };
  }

  return {
    valid: true,
    quantity: Math.max(1, Math.floor(Number(decoded.quantity) || 1)),
    transactionId: decoded.transactionId,
    originalTransactionId: decoded.originalTransactionId || decoded.transactionId,
    environment: String(decoded.environment || ''),
  };
}

// GET /pa/iap/frozen-hives — how many of each Frozen Pearl Hive the player has bought this season (owner 2026-12-30:
// three of each per player). Without the database the game must not sell: ok false.
app.get("/pa/iap/frozen-hives", verifyPAToken, async (_req, res) => {
  try {
    const season = (await getPARemoteConfig()).frozenHiveSale as { startsAt?: number; endsAt?: number } | null | undefined;
    const from = paHiveSeasonFrom(season);
    if (!from) return res.json({ ok: false, error: 'no_season' });
    const rows = await query(
      `SELECT product_id, granted_json FROM pa_purchase_receipts
       WHERE player_id = $1 AND product_id LIKE 'frozen\\_hive\\_%' AND purchased_at >= $2`,
      [res.locals.paUid, new Date(from)]
    );
    if (!rows) return res.status(503).json({ ok: false, error: 'db_error' });
    res.json({ ok: true, limit: PA_FROZEN_HIVE_LIMIT, bought: paHiveSeasonBought(rows as any) });
  } catch (e) {
    console.error('[PA-IAP] frozen-hives failed:', e);
    res.status(500).json({ ok: false, error: 'server_error' });
  }
});

// POST /pa/iap/verify  { store, productId, purchaseToken, orderId?, signedTransaction? }
// Verifies with Google Play or Apple StoreKit, records the store receipt idempotently,
// and returns the server-authoritative grant payload.
// Client applies the grant only after receiving { ok: true }.
// uid is taken from the verified Firebase token — never trusted from body.
app.post("/pa/iap/verify", verifyPAToken, express.json(), async (req, res) => {
  const uid = res.locals.paUid as string;
  const { productId, purchaseToken, orderId = '', signedTransaction = '' } = req.body;
  const store = req.body.store === 'apple' ? 'apple' : 'google';

  if (!productId || typeof productId !== 'string')
    return res.json({ ok: false, error: 'invalid_product' });

  const product = PA_PRODUCT_CATALOG[productId];
  if (!product) return res.json({ ok: false, error: 'unknown_product' });

  let receiptKey = '';
  let verifiedOrderId = String(orderId || '');
  let quantity = 1;

  if (store === 'apple') {
    if (typeof signedTransaction !== 'string' || signedTransaction.length < 100)
      return res.json({ ok: false, error: 'invalid_signed_transaction' });

    const apple = await verifyWithApplePA(productId, signedTransaction);
    if (!apple.valid || !apple.transactionId)
      return res.json({ ok: false, error: 'apple_store_rejected' });
    if (purchaseToken && String(purchaseToken) !== apple.transactionId)
      return res.json({ ok: false, error: 'apple_transaction_mismatch' });

    receiptKey = `apple:${apple.transactionId}`;
    verifiedOrderId = apple.originalTransactionId || apple.transactionId;
    quantity = apple.quantity;
  } else {
    if (!purchaseToken || typeof purchaseToken !== 'string' || purchaseToken.length < 10)
      return res.json({ ok: false, error: 'invalid_token' });
    receiptKey = purchaseToken;
  }

  // Idempotent across retries, app restarts, and concurrent requests.
  const existing = await getPAPurchaseReceipt(receiptKey);
  if (existing !== null) {
    try {
      const grant = JSON.parse(existing);
      return res.json({ ok: true, grant, already_processed: true });
    } catch {
      return res.json({ ok: false, error: 'already_processed' });
    }
  }

  if (store === 'google') {
    // Quantity comes from Google, never from the client.
    const googlePurchase = await verifyWithGooglePlayPA(productId, purchaseToken);
    if (!googlePurchase.valid) return res.json({ ok: false, error: 'google_play_rejected' });
    quantity = googlePurchase.quantity;
  }

  // Scale numeric grant fields by the verified quantity. Only consumables can ever have quantity > 1
  // (Play Billing does not support multi-quantity for non-consumables), so this is a no-op (×1) for
  // every non-consumable product regardless — safe to apply unconditionally.
  const grant: Record<string, any> = {};
  for (const [k, v] of Object.entries(product.grant)) {
    grant[k] = (typeof v === 'number') ? v * quantity : v;
  }
  const grantedJson = JSON.stringify(grant);

  // Record in DB — UNIQUE on purchase_token is the double-delivery guard
  if (getDbStatus().available) {
    const result = await recordPAPurchaseReceipt(uid, productId, receiptKey, verifiedOrderId, grantedJson);
    if (result === 'error') return res.json({ ok: false, error: 'db_error' });
    if (result === 'already_processed') {
      // Race: another request already recorded this token between our getPAPurchaseReceipt check
      // above and this insert. Return what was ACTUALLY stored (may have been recorded by that other
      // request), not our locally-recomputed grant, so a same-token double-call can never return two
      // different amounts.
      const stored = await getPAPurchaseReceipt(receiptKey);
      try {
        return res.json({ ok: true, grant: stored ? JSON.parse(stored) : grant, already_processed: true });
      } catch {
        return res.json({ ok: true, grant, already_processed: true });
      }
    }
  }

  console.log(`[PA-IAP] ✅ ${store} ${productId} verified for ${uid}${quantity > 1 ? ` ×${quantity}` : ''}`);
  res.json({ ok: true, grant });
});

// ─── PA Voided Purchases — hourly poll & grant reversal ──────────────────────
// Polls Google Play Voided Purchases API once per hour and reverses any grants
// for refunded / charged-back purchases. Starts 48 h back on cold boot so
// refunds that occurred during downtime are not missed.

let _paVoidedLastCheckMs = Date.now() - 48 * 60 * 60 * 1000;

function _reverseGrant(save: any, grant: any): { modified: boolean; desc: string } {
  const parts: string[] = [];
  if (grant.diamonds && typeof grant.diamonds === 'number') {
    const before = save.diamonds || 0;
    save.diamonds = Math.max(0, before - grant.diamonds);
    parts.push(`diamonds ${before}→${save.diamonds}`);
  }
  if (grant.devSupport) {
    save.devSupportOwned = false;
    parts.push('revoked devSupportOwned');
  }
  if (grant.devSupport2) {
    save.devSupportOwned2 = false;
    parts.push('revoked devSupportOwned2');
  }
  if (grant.devSupportMini) {
    const before = Math.max(0, Math.floor(Number(save.devSupportMiniCount) || 0));
    save.devSupportMiniCount = Math.max(0, before - Math.max(0, Math.floor(Number(grant.devSupportMini) || 0)));
    parts.push(`devSupportMiniCount ${before}→${save.devSupportMiniCount}`);
  }
  if (grant.devSupportMini2) {
    const before = Math.max(0, Math.floor(Number(save.devSupportMini2Count) || 0));
    save.devSupportMini2Count = Math.max(0, before - Math.max(0, Math.floor(Number(grant.devSupportMini2) || 0)));
    parts.push(`devSupportMini2Count ${before}→${save.devSupportMini2Count}`);
  }
  if (grant.devSupportCredits) {
    let remaining = Math.max(0, Math.floor(Number(grant.devSupportCredits) || 0));
    const beforeUnused = Math.max(0, Math.floor(Number(save.devSupportCredits) || 0));
    const unusedRemoved = Math.min(beforeUnused, remaining);
    save.devSupportCredits = beforeUnused - unusedRemoved;
    remaining -= unusedRemoved;

    // Revoke only bonuses allocated from the new credit system. Historical direct
    // Dev Support I/II purchases are deliberately excluded from these counters.
    const beforeApplied1 = Math.max(0, Math.floor(Number(save.devSupportCreditApplied1) || 0));
    const applied1Removed = Math.min(beforeApplied1, remaining);
    if (applied1Removed > 0) {
      save.devSupportCreditApplied1 = beforeApplied1 - applied1Removed;
      save.devSupportMiniCount = Math.max(0, Math.floor(Number(save.devSupportMiniCount) || 0) - applied1Removed * 2);
      remaining -= applied1Removed;
    }

    const beforeApplied2 = Math.max(0, Math.floor(Number(save.devSupportCreditApplied2) || 0));
    const applied2Removed = Math.min(beforeApplied2, remaining);
    if (applied2Removed > 0) {
      save.devSupportCreditApplied2 = beforeApplied2 - applied2Removed;
      save.devSupportMini2Count = Math.max(0, Math.floor(Number(save.devSupportMini2Count) || 0) - applied2Removed * 2);
      remaining -= applied2Removed;
    }

    parts.push(`support credits -${Math.max(0, Math.floor(Number(grant.devSupportCredits) || 0)) - remaining}`);
    if (remaining > 0) parts.push(`${remaining} support credits already unavailable`);
  }
  if (grant.cashBobber) {
    if (Array.isArray(save.unlockedBobberCosmetics)) {
      save.unlockedBobberCosmetics = save.unlockedBobberCosmetics.filter((b: string) => b !== 'bc_cash');
      if (save.equippedBobberCosmetic === 'bc_cash') save.equippedBobberCosmetic = 'bc_basic';
    }
    parts.push('revoked bc_cash bobber');
  }
  // Frozen Pearl Hives: the unopened ones are taken back.
  const inventory = save.harborCrate?.inventory;
  for (const [key, id] of [['frozenHiveEpic', 'frozen_hive_epic'], ['frozenHiveLegendary', 'frozen_hive_legendary'], ['frozenHiveMythic', 'frozen_hive_mythic']]) {
    const count = Math.max(0, Math.floor(Number(grant[key]) || 0));
    const before = Math.max(0, Math.floor(Number(inventory?.[id]) || 0));
    if (!count || !before) continue;
    inventory[id] = Math.max(0, before - count);
    parts.push(`${id} ${before}→${inventory[id]}`);
  }
  // autoIncomePackages and one-time event items are consumed on grant — not reversible
  return { modified: parts.length > 0, desc: parts.join(', ') || 'nothing reversible' };
}

async function pollPAVoidedPurchases(): Promise<void> {
  const keyJson = process.env.GOOGLE_PLAY_KEY_JSON;
  if (!keyJson) return;
  if (!getDbStatus().available) return;

  const startMs = _paVoidedLastCheckMs;
  const nowMs   = Date.now();

  try {
    const credentials = JSON.parse(keyJson);
    const google = await _googleapis();
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/androidpublisher'],
    });
    const publisher = google.androidpublisher({ version: 'v3', auth });

    let pageToken: string | undefined;
    let totalReversed = 0;

    do {
      const res = await publisher.purchases.voidedpurchases.list({
        packageName: PA_PACKAGE_NAME,
        startTime:   startMs.toString(),
        maxResults:  1000,
        ...(pageToken ? { token: pageToken } : {}),
      } as any);

      const voidedList: any[] = (res.data as any).voidedPurchases || [];
      pageToken = (res.data as any).tokenPagination?.nextPageToken ?? undefined;

      for (const vp of voidedList) {
        const token: string | undefined = vp.purchaseToken;
        if (!token) continue;

        if (await isPAVoidedPurchaseProcessed(token)) continue;

        const receipt = await getPAPurchaseReceiptFull(token);
        if (!receipt) {
          // Not a PA purchase or not in our DB — mark processed so we don't revisit
          await recordPAVoidedPurchase(token, '', '', new Date(Number(vp.voidedTimeMillis)));
          continue;
        }

        const { playerId, productId, grantedJson } = receipt;
        const voidedAt = new Date(Number(vp.voidedTimeMillis));

        let grant: any;
        try { grant = JSON.parse(grantedJson); } catch { grant = {}; }

        const saveRow = await loadPASave(playerId);
        if (!saveRow) {
          console.warn(`[PA-Voided] No save for uid=${playerId}, product=${productId} — marking processed`);
          await recordPAVoidedPurchase(token, playerId, productId, voidedAt);
          continue;
        }

        let save: any;
        try { save = JSON.parse(saveRow.saveJson); } catch { save = {}; }

        const { modified, desc } = _reverseGrant(save, grant);
        if (modified) {
          await savePASave(playerId, JSON.stringify(save));
          console.log(`[PA-Voided] ✅ Reversed ${productId} for uid=${playerId}: ${desc}`);
          totalReversed++;
        } else {
          console.log(`[PA-Voided] ℹ️  ${productId} for uid=${playerId}: ${desc} — no save change needed`);
        }

        await recordPAVoidedPurchase(token, playerId, productId, voidedAt);
      }
    } while (pageToken);

    _paVoidedLastCheckMs = nowMs;
    if (totalReversed > 0) console.log(`[PA-Voided] Poll done — ${totalReversed} grant(s) reversed`);

  } catch (err: any) {
    console.error('[PA-Voided] Poll error:', err?.message || err);
  }
}

// Run 30 s after startup (DB needs time to init), then every hour
setTimeout(() => pollPAVoidedPurchases().catch(e => console.error('[PA-Voided]', e)), 30_000);
setInterval(() => pollPAVoidedPurchases().catch(e => console.error('[PA-Voided]', e)), 60 * 60 * 1000);

// Admin login / logout (no session required)
app.get ('/admin/login',  serveAdminLogin);
app.post('/admin/login',  _urlForm, handleAdminLogin);
app.post('/admin/logout', handleAdminLogout);

// Admin dashboard UI — browser route: redirects to /admin/login if not authed
app.get('/admin/analytics',                       paAdminBrowserMiddleware, serveAdminDashboard);

// Admin API routes — API route: returns JSON 401 if not authed
app.get('/admin/analytics/api/summary',           paAdminMiddleware, handleAdminSummary);
app.get('/admin/analytics/api/players',           paAdminMiddleware, handleAdminPlayers);
app.get('/admin/analytics/api/player/:playerId',  paAdminMiddleware, handleAdminPlayerDetail);

// One-time recovery: look up a player by email, show analytics + current save
app.get('/admin/pa/recover-by-email', paAdminMiddleware, async (req, res) => {
  const email = req.query.email as string;
  if (!email) { res.status(400).json({ error: 'missing email' }); return; }
  try {
    const fbUser = await firebaseAdmin.auth().getUserByEmail(email);
    const uid = fbUser.uid;
    const [analyticsRows, saveRows] = await Promise.all([
      query('SELECT * FROM pa_player_progress WHERE player_id=$1', [uid]),
      query('SELECT save_json, updated_at FROM pa_save_data WHERE uid=$1', [uid]),
    ]);
    const milestones = await query('SELECT milestone_key, reached_at FROM pa_player_milestones WHERE player_id=$1 ORDER BY reached_at', [uid]);
    res.json({
      uid,
      email: fbUser.email,
      displayName: fbUser.displayName,
      analytics: analyticsRows?.[0] || null,
      currentSave: saveRows?.[0] ? { updatedAt: saveRows[0].updated_at, save: JSON.parse(saveRows[0].save_json) } : null,
      milestones: milestones || [],
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /admin/pa/player/:uid — view player save + IAP purchases by UID
app.get('/admin/pa/player/:uid', paAdminMiddleware, async (req, res) => {
  const { uid } = req.params;
  if (!uid) { res.status(400).json({ error: 'missing uid' }); return; }
  try {
    const [saveRows, purchaseRows] = await Promise.all([
      query('SELECT save_json, updated_at FROM pa_save_data WHERE uid=$1', [uid]),
      query('SELECT product_id, order_id, granted_json, purchased_at FROM pa_purchase_receipts WHERE player_id=$1 ORDER BY purchased_at DESC', [uid]),
    ]);
    let fbUser: any = null;
    try { fbUser = await firebaseAdmin.auth().getUser(uid); } catch {}
    res.json({
      uid,
      email: fbUser?.email || null,
      displayName: fbUser?.displayName || null,
      currentSave: saveRows?.[0] ? { updatedAt: saveRows[0].updated_at, save: JSON.parse(saveRows[0].save_json) } : null,
      purchases: purchaseRows || [],
    });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /admin/pa/grant-ei-reward — manually set _eiAllTiersUnlocked on a player's save
app.post('/admin/pa/grant-ei-reward', paAdminMiddleware, express.json(), async (req, res) => {
  const { uid } = req.body;
  if (!uid) { res.status(400).json({ error: 'missing uid' }); return; }
  try {
    const rows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
    if (!rows?.[0]) { res.status(404).json({ error: 'save not found' }); return; }
    const save = JSON.parse(rows[0].save_json);
    if (save._eiAllTiersUnlocked) { res.json({ ok: true, note: 'already set' }); return; }
    save._eiAllTiersUnlocked = true;
    const ok = await savePASave(uid, JSON.stringify(save));
    res.json({ ok, note: '_eiAllTiersUnlocked patched' });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /admin/pa/patch-nc-fields — sets NC (non-consumable) fields in a player's DB save to true.
// Used to fix saves blocked by nc_fraud when the field was legitimately granted via promo code.
// Only allows setting NC fields to true; never removes/downgrades.
app.post('/admin/pa/patch-nc-fields', requireAdmin, express.json(), async (req, res) => {
  const { uid, patch } = req.body;
  if (!uid || !patch || typeof patch !== 'object') {
    res.status(400).json({ error: 'missing uid or patch' }); return;
  }
  const NC_ALLOWED = new Set(['autoSellPermanent', 'autoSellEnabled', 'removeAds', 'devSupportOwned', 'devSupportOwned2']);
  const safePatch: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (NC_ALLOWED.has(k) && v === true) safePatch[k] = true;
  }
  if (!Object.keys(safePatch).length) { res.status(400).json({ error: 'no valid NC fields in patch' }); return; }
  try {
    const rows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
    if (!rows?.[0]) { res.status(404).json({ error: 'save not found' }); return; }
    const save = typeof rows[0].save_json === 'string' ? JSON.parse(rows[0].save_json) : rows[0].save_json;
    const before: Record<string, any> = {};
    for (const k of Object.keys(safePatch)) before[k] = save[k];
    Object.assign(save, safePatch);
    const ok = await savePASave(uid, JSON.stringify(save));
    console.log(`[PA Admin] patch-nc-fields: uid=${uid} patch=${JSON.stringify(safePatch)}`);
    res.json({ ok, uid, patched: safePatch, before });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// POST /admin/pa/grant-bobber — appends a bobber cosmetic id to a player's unlockedBobberCosmetics.
// Idempotent: does nothing if the player already has the bobber.
app.post('/admin/pa/grant-bobber', requireAdmin, express.json(), async (req, res) => {
  const { uid, bobberId } = req.body;
  if (!uid || !bobberId || typeof bobberId !== 'string') {
    res.status(400).json({ error: 'missing uid or bobberId' }); return;
  }
  try {
    const rows = await query('SELECT save_json FROM pa_save_data WHERE uid=$1', [uid]);
    if (!rows?.[0]) { res.status(404).json({ error: 'save not found' }); return; }
    const save = typeof rows[0].save_json === 'string' ? JSON.parse(rows[0].save_json) : rows[0].save_json;
    const cosmetics: string[] = Array.isArray(save.unlockedBobberCosmetics) ? save.unlockedBobberCosmetics : ['bc_basic'];
    if (cosmetics.includes(bobberId)) {
      res.json({ ok: true, uid, note: 'already_has_bobber', bobberId }); return;
    }
    cosmetics.push(bobberId);
    save.unlockedBobberCosmetics = cosmetics;
    const ok = await savePASave(uid, JSON.stringify(save));
    console.log(`[PA Admin] grant-bobber: uid=${uid} bobberId=${bobberId}`);
    res.json({ ok, uid, bobberId, totalCosmetics: cosmetics.length });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// GET /admin/pa/export-saves — full export of all PA saves as JSON (for external backup)
app.get('/admin/pa/export-saves', requireAdmin, async (_req, res) => {
  if (!getDbStatus().available) return res.status(503).json({ error: 'db_unavailable' });
  const saves = await exportAllPASaves();
  if (!saves) return res.status(500).json({ error: 'export_failed' });
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="pa-saves-${ts}.json"`);
  res.send(JSON.stringify({ exportedAt: new Date().toISOString(), count: saves.length, saves }, null, 2));
});

// Manual save restore for a specific uid (admin only)
app.post('/admin/pa/restore-save', paAdminMiddleware, express.json({ limit: '500kb' }), async (req, res) => {
  const { uid, save } = req.body;
  if (!uid || !save) { res.status(400).json({ error: 'missing uid or save' }); return; }
  const ok = await savePASave(uid, JSON.stringify(save));
  res.json({ ok });
});

// Admin: set a one-time field correction for a player (applied on next cloud save load, then deleted).
// Body: { corrections: { fieldName: value, ... } }
app.post('/admin/pa/corrections/:uid', paAdminMiddleware, express.json(), async (req, res) => {
  const { uid } = req.params;
  const { corrections } = req.body;
  if (!corrections || typeof corrections !== 'object' || Array.isArray(corrections))
    return res.status(400).json({ ok: false, error: 'corrections must be a non-array object' });
  const ok = await setPACorrections(uid, corrections);
  res.json({ ok, uid, corrections });
});

// Admin: view pending corrections for a player (without consuming them).
app.get('/admin/pa/corrections/:uid', paAdminMiddleware, async (req, res) => {
  const { uid } = req.params;
  const row = await peekPACorrections(uid);
  if (!row) return res.json({ ok: true, pending: false });
  res.json({ ok: true, pending: true, corrections: row.corrections, createdAt: row.createdAt });
});

// Admin: ACI Trophy Room. Trophies live only in aci_trophies (the client always reads them from
// /pa/aci/trophies), so a correction cannot grant them. GET lists the player's counts; POST adds
// { top1, top3, top5 } admin trophies (max 100 each per call). Each gets a unique admin comp_id, so
// they never collide with real competitions and never touch results or the winner-rotation cooldown.
app.get('/admin/pa/aci/trophies/:uid', paAdminMiddleware, async (req, res) => {
  const list = await getAciTrophies(req.params.uid);
  const counts: Record<string, number> = { top1: 0, top3: 0, top5: 0 };
  for (const t of list) if (counts[t.bracket] !== undefined) counts[t.bracket]++;
  const points = counts.top1 * 3 + counts.top3 * 2 + counts.top5;
  res.json({ ok: true, uid: req.params.uid, counts, points, total: list.length });
});

app.post('/admin/pa/aci/trophies/:uid', paAdminMiddleware, express.json(), async (req, res) => {
  const { uid } = req.params;
  const body = req.body || {};
  const ranks: Record<string, number> = { top1: 1, top3: 2, top5: 4 };
  const want: Record<string, number> = {};
  for (const b of Object.keys(ranks)) {
    const n = Math.floor(Number(body[b]) || 0);
    if (n < 0 || n > 100) return res.status(400).json({ ok: false, error: b + ' must be 0..100' });
    want[b] = n;
  }
  if (!want.top1 && !want.top3 && !want.top5) return res.status(400).json({ ok: false, error: 'nothing to grant' });
  const stamp = Date.now();
  let added = 0;
  for (const b of Object.keys(ranks)) {
    for (let i = 0; i < want[b]; i++) {
      await recordAciTrophy(uid, `admin-${stamp}-${b}-${i}`, added % 30, b, ranks[b], 100, '', 0, 3000, 0, '0');
      added++;
    }
  }
  const list = await getAciTrophies(uid);
  const counts: Record<string, number> = { top1: 0, top3: 0, top5: 0 };
  for (const t of list) if (counts[t.bracket] !== undefined) counts[t.bracket]++;
  res.json({ ok: true, uid, added, counts, points: counts.top1 * 3 + counts.top3 * 2 + counts.top5 });
});

// Find all saves that contain a specific bobber cosmetic id (for player recovery by unique cosmetic)
// View last 3 save snapshots for a player (for manual recovery)
app.get('/admin/pa/save-history/:uid', paAdminMiddleware, async (req, res) => {
  const { uid } = req.params;
  const history = await loadPASaveHistory(uid);
  const summary = history.map(h => {
    try {
      const s = JSON.parse(h.saveJson);
      return {
        savedAt: h.savedAt,
        coins: s.coins,
        zone: s.currentZone,
        recHighestZone: s.stats?.recHighestZone,
        lifeCoinsEarned: s.stats?.lifeCoinsEarned,
        ownedRods: s.ownedRods,
        automationCount: (s.ownedAutomation || []).length,
        bobbers: s.unlockedBobberCosmetics,
      };
    } catch { return { savedAt: h.savedAt, parseError: true }; }
  });
  res.json({ uid, count: history.length, history: summary });
});

// POST /admin/pa/grant-diamonds  { uid, diamonds, reason }
// Manually adds diamonds to a player's save (for support cases where purchase
// was charged by Google Play but server verify failed due to network error).
app.post('/admin/pa/grant-diamonds', paAdminMiddleware, express.json(), async (req, res) => {
  const { uid, diamonds, reason = '' } = req.body;
  if (!uid || typeof uid !== 'string') { res.status(400).json({ error: 'missing uid' }); return; }
  const amount = parseInt(diamonds, 10);
  if (!amount || amount < 1 || amount > 100000) { res.status(400).json({ error: 'invalid diamonds (1–100000)' }); return; }

  const existing = await loadPASave(uid);
  if (!existing) { res.status(404).json({ error: 'player not found' }); return; }

  let save: any;
  try { save = JSON.parse(existing.saveJson); } catch { res.status(500).json({ error: 'save parse error' }); return; }

  const before = save.diamonds || 0;
  save.diamonds = before + amount;
  save._savedAt = Date.now();

  const ok = await savePASave(uid, JSON.stringify(save));
  if (!ok) { res.status(500).json({ error: 'db write failed' }); return; }

  console.log(`[PA Admin] grant-diamonds: +${amount} to ${uid} (${before}→${save.diamonds}) reason="${reason}"`);
  res.json({ ok: true, uid, before, after: save.diamonds, granted: amount });
});

// POST /admin/pa/grant-dev-support-credit  { uid, credits, reason? }
// Manually grants N Support Credits (the dev_support_credit_1/10/20 IAP currency) to a player's
// save (for support cases). Mirrors grant-diamonds — direct DB mutation, no client build needed.
app.post('/admin/pa/grant-dev-support-credit', paAdminMiddleware, express.json(), async (req, res) => {
  const { uid, credits, reason = '' } = req.body;
  if (!uid || typeof uid !== 'string') { res.status(400).json({ error: 'missing uid' }); return; }
  const amount = parseInt(credits, 10);
  if (!amount || amount < 1 || amount > 1000) { res.status(400).json({ error: 'invalid credits (1–1000)' }); return; }

  const existing = await loadPASave(uid);
  if (!existing) { res.status(404).json({ error: 'player not found' }); return; }

  let save: any;
  try { save = JSON.parse(existing.saveJson); } catch { res.status(500).json({ error: 'save parse error' }); return; }

  const before = Math.max(0, Math.floor(Number(save.devSupportCredits) || 0));
  save.devSupportCredits = before + amount;
  save._savedAt = Date.now();

  const ok = await savePASave(uid, JSON.stringify(save));
  if (!ok) { res.status(500).json({ error: 'db write failed' }); return; }

  console.log(`[PA Admin] grant-dev-support-credit: +${amount} to ${uid} (${before}→${save.devSupportCredits}) reason="${reason}"`);
  res.json({ ok: true, uid, before, after: save.devSupportCredits, granted: amount });
});

// POST /admin/pa/grant-remove-ads  { uid }
// Manually activates remove-ads on a player's save (for support cases).
app.post('/admin/pa/grant-remove-ads', paAdminMiddleware, express.json(), async (req, res) => {
  const { uid } = req.body;
  if (!uid || typeof uid !== 'string') { res.status(400).json({ error: 'missing uid' }); return; }

  const existing = await loadPASave(uid);
  if (!existing) { res.status(404).json({ error: 'player not found' }); return; }

  let save: any;
  try { save = JSON.parse(existing.saveJson); } catch { res.status(500).json({ error: 'save parse error' }); return; }

  const before = !!save.removeAds;
  save.removeAds = true;
  save._savedAt = Date.now();

  const ok = await savePASave(uid, JSON.stringify(save));
  if (!ok) { res.status(500).json({ error: 'db write failed' }); return; }

  console.log(`[PA Admin] grant-remove-ads: ${uid} (${before}→true)`);
  res.json({ ok: true, uid, before, after: true });
});

// GET /admin/pa/code-status?codes=KW9F4T2M,KW3R8X5N
app.get('/admin/pa/code-status', paAdminMiddleware, async (req, res) => {
  const codes = ((req.query.codes as string) || '').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
  if (!codes.length) { res.status(400).json({ error: 'missing codes param' }); return; }
  const rows = await query(
    `SELECT code, uid, redeemed_at FROM pa_codes_used WHERE code = ANY($1) ORDER BY redeemed_at`,
    [codes]
  );
  const used = new Set((rows || []).map((r: any) => r.code));
  const result = codes.map(code => ({
    code,
    used: used.has(code),
    count: (rows || []).filter((r: any) => r.code === code).length,
    ...(rows || []).find((r: any) => r.code === code) || {},
  }));
  res.json({ result });
});

// GET /admin/pa/db-schema?table=... — check column names for a table (bypasses dbAvailable)
app.get('/admin/pa/db-schema', paAdminMiddleware, async (req, res) => {
  const tableName = (req.query.table as string || 'pa_purchase_receipts').replace(/[^a-z_]/g, '');
  const url = process.env.DATABASE_URL;
  if (!url) { res.json({ error: 'no DATABASE_URL' }); return; }
  const { Pool: PgPool } = await import('pg');
  const tmpPool = new PgPool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 1 });
  try {
    const result = await tmpPool.query(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
       WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,
      [tableName]
    );
    res.json({ table: tableName, columns: result.rows });
  } catch (e: any) {
    res.json({ error: e.message });
  } finally {
    await tmpPool.end().catch(() => {});
  }
});

// GET /admin/pa/find-by-token?token=... — look up player by Google Play purchase token
app.get('/admin/pa/find-by-token', paAdminMiddleware, async (req, res) => {
  const token = (req.query.token as string || '').trim();
  if (!token) { res.status(400).json({ error: 'missing token' }); return; }
  const rows = await query(
    `SELECT player_id, product_id, purchased_at FROM pa_purchase_receipts WHERE purchase_token = $1`,
    [token]
  );
  res.json({ rows: rows || [] });
});


app.get('/admin/pa/find-by-bobber', paAdminMiddleware, async (req, res) => {
  const bobberId = (req.query.id as string) || 'bc_worm';
  const rows = await query(
    `SELECT uid, updated_at,
            (save_json::jsonb->>'coins')::bigint AS coins,
            save_json::jsonb->'unlockedBobberCosmetics' AS bobbers,
            save_json::jsonb->>'equippedBobberCosmetic' AS equipped,
            save_json::jsonb->>'currentZone' AS zone,
            (save_json::jsonb->>'_savedAt')::bigint AS saved_at
     FROM pa_save_data
     WHERE save_json::jsonb->'unlockedBobberCosmetics' ? $1
     ORDER BY updated_at DESC`,
    [bobberId]
  );
  res.json({ count: rows?.length ?? 0, rows: rows ?? [] });
});
app.get('/admin/analytics/api/funnel',            paAdminMiddleware, handleAdminFunnel);
app.get('/admin/analytics/api/zones',             paAdminMiddleware, handleAdminZones);
app.get('/admin/analytics/api/versions',          paAdminMiddleware, handleAdminVersions);
app.get('/admin/analytics/api/cohorts',           paAdminMiddleware, handleAdminCohorts);
app.get('/admin/analytics/api/growth',            paAdminMiddleware, handleAdminGrowth);
app.get('/admin/analytics/api/growth-hourly',     paAdminMiddleware, handleAdminGrowthHourly);
app.get('/admin/analytics/api/quality',           paAdminMiddleware, handleAdminDataQuality);
app.get('/admin/analytics/api/autoclickers',      paAdminMiddleware, handleAdminAutoclickers);
app.get('/admin/analytics/export.csv',            paAdminMiddleware, handleAdminExportCsv);
app.get('/admin/analytics/milestones.csv',        paAdminMiddleware, handleAdminExportMilestonesCsv);

// ─────────────────────────────────────────────────────────────────────────────

initDb().then(async () => {
  await createAnalyticsTables();
  gameServer.listen(port).then(() => {
    console.log(`🔥 Tile Royale [${region}] running on port ${port}`);
    console.log(`📊 Monitor: http://localhost:${port}/colyseus`);
  });
});
