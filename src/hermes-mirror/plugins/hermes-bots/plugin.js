// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import {
  CHAT_EMPTY_AREA,
  CHAT_HEADER_IDENTITY_AREA,
  COMPOSER_AREAS,
  host as host23,
  LocalizedTabTitle,
  PALETTE_AREA,
  SIDEBAR_PROFILE_GROUP_HEADER_AREA,
  translateNow as translateNow2
} from "@hermes/plugin-sdk";
import { startFaceClock, stopFaceClock } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import {
  $botChatFocused as $botChatFocused3,
  $botsPaneVisible as $botsPaneVisible2,
  $focusedBotOwner as $focusedBotOwner6,
  $openBotChat as $openBotChat3,
  $selectedBot as $selectedBot3,
  $selectedRosterHydrated as $selectedRosterHydrated2,
  $selectedRosterKey as $selectedRosterKey3,
  focusedMentionProfile
} from "@host/hermes-mirror/plugins/hermes-bots/bot-state";
import { $botsPaneHosted } from "@host/hermes-mirror/plugins/hermes-bots/bots-pane-host";
import { isCanonicalChatOnScreen, openBotCanonicalChat } from "@host/hermes-mirror/plugins/hermes-bots/canonical-chat";

// src/hermes-mirror/plugins/hermes-bots/chat-empty.tsx
import { host as host2, useValue, Wordmark } from "@hermes/plugin-sdk";
import { avatarColor, botAppearance, BotBadge } from "@host/hermes-mirror/plugins/hermes-bots/avatar";

// src/hermes-mirror/plugins/hermes-bots/avatar-image.ts
import { atom, host } from "@hermes/plugin-sdk";
import { getPluginCtx } from "@host/hermes-mirror/plugins/hermes-bots/shared";
var IMAGE_GENERATE_TIMEOUT_MS = 9e4;
function normalizeAvatarImage(dataUrl, edge = 256) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = edge;
        canvas.height = edge;
        const ctx2d = canvas.getContext("2d");
        const side = Math.min(img.width, img.height);
        ctx2d.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, edge, edge);
        resolve(canvas.toDataURL("image/png"));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
function pickImageFromDevice() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        return resolve(null);
      }
      if (file.size > 15e6) {
        host.notify({
          kind: "error",
          message: getPluginCtx()?.i18n?.t("avatar.imageTooLarge") ?? "Image too large (max 15MB)."
        });
        return resolve(null);
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}
var $imagenAvailable = atom(null);
var imagenProbeInflight = null;
function probeImagen() {
  if (imagenProbeInflight) {
    return imagenProbeInflight;
  }
  imagenProbeInflight = host.request("image.generate", {
    probe: true
  }).then((res) => $imagenAvailable.set(Boolean(res?.available))).catch(() => $imagenAvailable.set(false)).finally(() => {
    imagenProbeInflight = null;
  });
  return imagenProbeInflight;
}
async function generateAvatarImage(bot, title, description) {
  const who = [title || bot, description].filter(Boolean).join(" \u2014 ");
  const res = await host.request(
    "image.generate",
    {
      prompt: `Cute minimal robot avatar for an AI agent named "${who}". Friendly simple mascot face, bold flat vector style, solid color background, centered, no text.`,
      aspect_ratio: "square"
    },
    IMAGE_GENERATE_TIMEOUT_MS
  );
  if (!res?.success) {
    throw new Error(res?.error || "generation failed");
  }
  return res.image_data || res.image;
}
function isBackfilledFacePng(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) {
    return false;
  }
  try {
    const bin = atob(dataUrl.slice("data:image/png;base64,".length).slice(0, 48));
    if (bin.length < 24) {
      return false;
    }
    const w = bin.charCodeAt(16) << 24 | bin.charCodeAt(17) << 16 | bin.charCodeAt(18) << 8 | bin.charCodeAt(19);
    const h = bin.charCodeAt(20) << 24 | bin.charCodeAt(21) << 16 | bin.charCodeAt(22) << 8 | bin.charCodeAt(23);
    return w === 160 && h === 160;
  } catch {
    return false;
  }
}

// src/hermes-mirror/plugins/hermes-bots/chat-empty.tsx
import { $botMeta, $lastRoster } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { useBots } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName } from "@host/hermes-mirror/plugins/hermes-bots/labels";
import { botRosterMeta } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { jsx, jsxs } from "react/jsx-runtime";
var FACE_SIZE = 96;
var FACE_GAP = 16;
var FACE_BLOCK = FACE_SIZE + FACE_GAP;
function botForStoredId(roster, storedId) {
  if (!storedId || !Array.isArray(roster)) {
    return null;
  }
  return roster.find((bot) => {
    const canonical = bot?.canonical_session;
    return String(canonical?.id ?? "") === storedId || String(canonical?.resolved_id ?? "") === storedId;
  }) ?? null;
}
function focusedStoredId() {
  return String(host2.state.focusedStoredSessionId?.get?.() ?? "");
}
function botForChat(roster, sessionId) {
  return botForStoredId(roster, sessionId) ?? botForStoredId(roster, focusedStoredId());
}
function BotChatEmpty({ sessionId }) {
  const b = useBots();
  const roster = useValue($lastRoster);
  const allMeta = useValue($botMeta);
  useValue(host2.state.focusedStoredSessionId);
  const bot = botForChat(roster, sessionId);
  if (!bot) {
    return null;
  }
  const meta = botRosterMeta(bot, allMeta);
  const name = displayName(bot, meta);
  const { color, image, shape } = botAppearance(bot.name, meta);
  const photo = Boolean(image && !isBackfilledFacePng(image));
  return /* @__PURE__ */ jsx(
    "div",
    {
      className: "pointer-events-none flex w-full min-w-0 flex-col items-center justify-center px-0.5 py-6 text-center text-muted-foreground sm:px-6 lg:px-8",
      "data-slot": "bot_chat_empty",
      style: { transform: `translateY(-${FACE_BLOCK / 2}px)` },
      children: /* @__PURE__ */ jsxs("div", { className: "w-full min-w-0", children: [
        /* @__PURE__ */ jsx("div", { className: "flex justify-center", style: { marginBottom: FACE_GAP }, children: /* @__PURE__ */ jsx(
          BotBadge,
          {
            color: avatarColor(color, bot.name),
            image: photo ? image : null,
            mood: "idle",
            name: bot.name,
            shape,
            size: FACE_SIZE
          }
        ) }),
        /* @__PURE__ */ jsx(Wordmark, { className: "mb-1", text: name, width: "calc(80% - 1rem)" }),
        /* @__PURE__ */ jsx("p", { className: "m-0 text-center leading-normal tracking-tight", children: b.bot.chatEmpty })
      ] })
    }
  );
}

// src/hermes-mirror/plugins/hermes-bots/chat-header-identity.tsx
import { $botChatScopes, host as host3 } from "@hermes/plugin-sdk";
import { avatarColor as avatarColor2, botAppearance as botAppearance2, BotBadge as BotBadge2 } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import { $focusedBotOwner, focusedRosterOwner } from "@host/hermes-mirror/plugins/hermes-bots/bot-state";
import { CANONICAL_CHAT_TITLE } from "@host/hermes-mirror/plugins/hermes-bots/canonical-chat";
import { $botMeta as $botMeta2, $lastRoster as $lastRoster2, isActiveRosterBot } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { displayName as displayName2 } from "@host/hermes-mirror/plugins/hermes-bots/labels";
import { botRosterMeta as botRosterMeta2, botWorkspaceOwnerKey } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { jsx as jsx2 } from "react/jsx-runtime";
var BADGE_SIZE = 16;
function botForStoredId2(roster, storedId) {
  if (!storedId || !Array.isArray(roster)) {
    return null;
  }
  return roster.find((bot) => {
    const canonical = bot?.canonical_session;
    return String(canonical?.id ?? "") === storedId || String(canonical?.resolved_id ?? "") === storedId;
  }) ?? null;
}
function botForBotScope(roster, storedId) {
  const scope = storedId ? $botChatScopes.get()[storedId] : void 0;
  if (scope?.workspaceMode !== "bots" || !scope.workspaceOwnerKey || scope.workspaceTabTitle !== CANONICAL_CHAT_TITLE) {
    return null;
  }
  return roster.find((bot) => botWorkspaceOwnerKey(bot) === scope.workspaceOwnerKey) ?? null;
}
function focusedCanonicalBot(roster, props) {
  const focused = String(host3.state.focusedStoredSessionId?.get?.() ?? "");
  if (!props.sessionId || props.title !== CANONICAL_CHAT_TITLE || props.sessionId !== focused) {
    return null;
  }
  const owner = focusedRosterOwner($focusedBotOwner.get());
  return owner ? roster.find((bot) => isActiveRosterBot(bot, owner)) ?? null : null;
}
function botChatHeaderIdentity(props) {
  const { sessionId } = props;
  const roster = $lastRoster2.get();
  const bot = botForStoredId2(roster, sessionId) ?? botForBotScope(roster, sessionId) ?? focusedCanonicalBot(roster, props);
  if (!bot) {
    return null;
  }
  const meta = botRosterMeta2(bot, $botMeta2.get());
  const name = displayName2(bot, meta);
  const { color, image, shape } = botAppearance2(bot.name, meta);
  const photo = Boolean(image && !isBackfilledFacePng(image));
  return {
    title: name,
    badge: /* @__PURE__ */ jsx2(
      BotBadge2,
      {
        color: avatarColor2(color, bot.name),
        image: photo ? image : null,
        mood: "idle",
        name: bot.name,
        shape,
        size: BADGE_SIZE
      }
    ),
    profile: bot.targetProfile || bot.name,
    connectionId: bot.connectionId
  };
}
var botChatHeaderIdentityContribution = {
  resolve: botChatHeaderIdentity,
  subscribe: (onChange) => {
    const stops = [
      $lastRoster2.listen(onChange),
      $botMeta2.listen(onChange),
      $botChatScopes.listen(onChange),
      $focusedBotOwner.listen(onChange)
    ];
    if (typeof host3.state.focusedStoredSessionId?.listen === "function") {
      stops.push(host3.state.focusedStoredSessionId.listen(onChange));
    }
    return () => stops.forEach((stop) => stop());
  }
};

// src/hermes-mirror/plugins/hermes-bots/cron.tsx
import {
  atom as atom2,
  Button,
  Checkbox,
  cn,
  Codicon,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  GlyphSpinner,
  host as host4,
  Input,
  nextRunOverdueMs,
  PanelEmpty,
  queryClient,
  relativeTime,
  RowButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
  Tip,
  translateNow,
  useI18n,
  useQuery,
  useValue as useValue2
} from "@hermes/plugin-sdk";
import { useState } from "react";
import { avatarColor as avatarColor3, botAppearance as botAppearance3, BotBadge as BotBadge3 } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import { $focusedBotOwner as $focusedBotOwner2, $selectedBot, focusedRosterOwner as focusedRosterOwner2 } from "@host/hermes-mirror/plugins/hermes-bots/bot-state";
import { $botMeta as $botMeta3, $lastRoster as $lastRoster3, botHandle, botRosterKey, botSelectionKey, isActiveRosterBot as isActiveRosterBot2 } from "@host/hermes-mirror/plugins/hermes-bots/data";

// src/hermes-mirror/plugins/hermes-bots/dialog-parts.tsx
import { jsx as jsx3, jsxs as jsxs2 } from "react/jsx-runtime";
function labeled(label, control) {
  return /* @__PURE__ */ jsxs2("div", { className: "grid gap-1.5", children: [
    /* @__PURE__ */ jsx3("label", { className: "text-sm font-medium text-(--ui-text-secondary)", children: label }),
    control
  ] });
}
var revealOnMount = (el) => el?.scrollIntoView?.({ block: "nearest" });
function ResizableFrame({ children }) {
  return /* @__PURE__ */ jsx3(
    "div",
    {
      className: "resize-y overflow-auto rounded-md border border-(--ui-stroke-secondary)",
      ref: revealOnMount,
      style: {
        height: "min(85vh, 960px)",
        minHeight: 360
      },
      children
    }
  );
}

// src/hermes-mirror/plugins/hermes-bots/cron.tsx
import { botsText, useBots as useBots2 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName as displayName3 } from "@host/hermes-mirror/plugins/hermes-bots/labels";
import { botConnectionRoute, botRosterMeta as botRosterMeta3, requestForBot } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { ScreenHero } from "@host/hermes-mirror/plugins/hermes-bots/screen-hero";
import { ID } from "@host/hermes-mirror/plugins/hermes-bots/shared";
import { jsx as jsx4, jsxs as jsxs3 } from "react/jsx-runtime";
var ROUTINES_KEY = [ID, "routines"];
var $lastJobs = atom2([]);
function showsHandle(name, meta, bot) {
  const display = displayName3(
    {
      name
    },
    meta
  );
  return Boolean(name && display.toLowerCase() !== botHandle(name, bot).toLowerCase());
}
var BOT_TAG_RE = /^\[bot:([a-z0-9][a-z0-9_-]*)\]\s*/i;
var SAFE_ROUTINE_MARKER = "[bot-mode:routine:v2] ";
var LEGACY_DELEGATED_ROUTINE_PREFIX = 'You are running the scheduled routine "';
function routineBot(job) {
  const match = BOT_TAG_RE.exec(job?.name || "");
  return match ? match[1].toLowerCase() : null;
}
function routineTitle(job, c) {
  return (job?.name || "").replace(BOT_TAG_RE, "") || c.untitled;
}
function isLegacyDelegatedRoutine(job) {
  const preview = typeof job?.prompt_preview === "string" ? job.prompt_preview : job?.prompt;
  return Boolean(routineBot(job) && typeof preview === "string" && preview.startsWith(LEGACY_DELEGATED_ROUTINE_PREFIX));
}
async function loadRoutines(owner) {
  const bot = typeof owner === "string" ? {
    name: owner
  } : owner;
  const profile = String(bot?.name || "").trim();
  const scope = profile ? {
    profile
  } : {};
  const data = await requestForBot(bot, "cron.manage", {
    action: "list",
    include_disabled: true,
    ...scope
  });
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  const activeLegacyJobs = jobs.filter(
    (job) => isLegacyDelegatedRoutine(job) && job.enabled !== false && job.state !== "paused"
  );
  const pauses = await Promise.all(
    activeLegacyJobs.map(
      (job) => requestForBot(bot, "cron.manage", {
        action: "pause",
        name: job.job_id,
        ...scope
      }).then(() => true).catch(() => false)
    )
  );
  if (!activeLegacyJobs.length) {
    return data;
  }
  const pausedIds = new Set(activeLegacyJobs.filter((job, index) => pauses[index]).map((job) => job.job_id));
  return {
    ...data,
    jobs: jobs.map(
      (job) => pausedIds.has(job.job_id) ? {
        ...job,
        enabled: false,
        state: "paused"
      } : job
    )
  };
}
function useRoutines(owner) {
  const bot = typeof owner === "string" ? {
    name: owner
  } : owner;
  const route = botConnectionRoute(bot);
  const key = route ? botRosterKey(bot) : bot?.name || "";
  return useQuery({
    queryKey: [...ROUTINES_KEY, key],
    queryFn: () => loadRoutines(bot),
    enabled: Boolean(bot?.name),
    refetchInterval: 2e4,
    staleTime: 8e3
  });
}
function routineCreateTarget(owner, activeBot) {
  return owner || activeBot;
}
async function invalidateRoutineOwner(owner) {
  const bot = typeof owner === "string" ? {
    name: owner
  } : owner;
  const route = botConnectionRoute(bot);
  const key = route ? botRosterKey(bot) : bot?.name || "";
  await queryClient.invalidateQueries({
    queryKey: [...ROUTINES_KEY, key],
    exact: true
  });
}
function selectRoutineJobs(data, error, lastJobs, bot) {
  const live = Array.isArray(data?.jobs) ? data.jobs : null;
  const all = live ?? (error ? lastJobs : []);
  const scopedToBot = normalizedProfileName(data?.scoped) === normalizedProfileName(bot);
  return {
    live,
    all,
    jobs: scopedToBot ? all : all.filter((job) => (routineBot(job) || "default") === bot)
  };
}
function routineFilterHint(all, jobs) {
  if (jobs.length !== 0 || !Array.isArray(all) || all.length === 0) {
    return null;
  }
  return botsText().cron.filterHint;
}
function normalizedProfileName(profile) {
  return typeof profile === "string" ? profile.trim().toLowerCase() : "";
}
function shellQuote(value) {
  return `'${String(value).replaceAll("'", `'"'"'`)}'`;
}
function routineInputError(title, instruction, c = botsText().cron) {
  if (String(title).includes("\0")) {
    return c.nameNul;
  }
  if (String(instruction).includes("\0")) {
    return c.instructionNul;
  }
  return null;
}
function routinePrompt(bot, title, instruction, activeProfile) {
  if (normalizedProfileName(bot) && normalizedProfileName(bot) === normalizedProfileName(activeProfile)) {
    return instruction;
  }
  return `${SAFE_ROUTINE_MARKER}You are running the scheduled routine "${title}" for agent '${bot}'. Execute it AS that agent so the run lands in its own history: run this in the terminal and relay the output:

hermes -p ${shellQuote(bot)} chat -c ${shellQuote(`Routine: ${title}`)} -q ${shellQuote(`[Scheduled routine] ${instruction}`)}

If the command fails, report the error instead.`;
}
function scheduleLabel(schedule) {
  const c = botsText().cron;
  const once = /^once in (.+)$/.exec(schedule || "");
  if (once) {
    return c.onceIn(once[1]);
  }
  const bare = /^(\d+)([mhd])$/.exec(schedule || "");
  if (bare) {
    return c.onceIn(`${bare[1]}${bare[2]}`);
  }
  const match = /^every (\d+)m$/.exec(schedule || "");
  if (match) {
    const minutes = Number(match[1]);
    if (minutes % 1440 === 0) {
      const d = minutes / 1440;
      return d === 1 ? translateNow("cron.scheduleLabels.daily") : c.everyNDays(d);
    }
    if (minutes % 60 === 0) {
      const h = minutes / 60;
      return h === 1 ? translateNow("cron.scheduleLabels.hourly") : c.everyNHours(h);
    }
    return c.everyNMinutes(minutes);
  }
  return schedule || "";
}
function routineTimestamp(value) {
  const ms = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(ms) ? `${relativeTime(ms)} \xB7 ${new Date(ms).toLocaleString()}` : null;
}
function routineLastResult(status, c = botsText().cron) {
  const raw = String(status || "").trim();
  if (!raw) {
    return null;
  }
  switch (raw) {
    case "ok":
      return c.succeeded;
    case "error":
      return c.failed;
    case "delivery_failed":
      return c.deliveryFailed;
    case "blocked_config":
      return c.blockedConfig;
    default:
      return raw;
  }
}
function routineDetailRows(job, c = botsText().cron) {
  const paused = job?.enabled === false || job?.state === "paused";
  const label = scheduleLabel(job?.schedule);
  const raw = String(job?.schedule || "").trim();
  return [
    [c.status, paused ? c.paused : c.active],
    [c.schedule, label],
    // `scheduleLabel` humanizes "every 1440m" and cron expressions; keep the
    // raw string when it says something the label dropped.
    [c.rawSchedule, raw && raw !== label ? raw : null],
    [c.repeat, job?.repeat],
    // A slot parked past the scheduler grace is labelled overdue, never
    // promised as a next run (#114309); the card below makes the same call.
    [
      job && nextRunOverdueMs(job) !== null ? c.overdueSince : c.nextRun,
      paused ? null : routineTimestamp(job?.next_run_at)
    ],
    [c.lastRun, routineTimestamp(job?.last_run_at)],
    [c.lastResult, routineLastResult(job?.last_status, c)],
    [translateNow("cron.deliverLabel"), job?.deliver],
    [translateNow("cron.modelLabel"), job?.model],
    [c.workdir, job?.workdir]
  ].filter(([, value]) => typeof value === "string" && value.trim()).map(([name, value]) => ({
    label: name,
    value: value.trim()
  }));
}
function routineDetailIssue(job) {
  const reasons = [job?.last_fire_error, job?.last_delivery_error, job?.paused_reason];
  const first = reasons.find((value) => typeof value === "string" && value.trim());
  return first ? first.trim() : null;
}
function RoutineDetailDialog({ job, onClose, open }) {
  const b = useBots2();
  const { t } = useI18n();
  const rows = job ? routineDetailRows(job, b.cron) : [];
  const issue = job ? routineDetailIssue(job) : null;
  const instruction = String(job?.prompt_preview || "").trim();
  return /* @__PURE__ */ jsx4(
    Dialog,
    {
      onOpenChange: (value) => {
        if (!value) {
          onClose();
        }
      },
      open: Boolean(open && job),
      children: /* @__PURE__ */ jsxs3(DialogContent, { className: "max-w-md", children: [
        /* @__PURE__ */ jsxs3(DialogHeader, { children: [
          /* @__PURE__ */ jsx4(DialogTitle, { className: "truncate", children: routineTitle(job, b.cron) }),
          /* @__PURE__ */ jsx4(DialogDescription, { children: b.cron.detailDescription })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "grid gap-3.5", children: [
          issue ? /* @__PURE__ */ jsx4("div", { className: "rounded-md border border-(--ui-stroke-secondary) px-3 py-2 text-xs leading-5 text-(--ui-accent)", children: issue }) : null,
          /* @__PURE__ */ jsx4("div", { className: "grid gap-1.5", children: rows.map((row) => /* @__PURE__ */ jsxs3("div", { className: "flex items-baseline justify-between gap-3 text-xs", children: [
            /* @__PURE__ */ jsx4("span", { className: "shrink-0 text-(--ui-text-tertiary)", children: row.label }),
            /* @__PURE__ */ jsx4("span", { className: "min-w-0 truncate text-right", children: row.value })
          ] }, row.label)) }),
          instruction ? labeled(
            b.cron.instruction,
            /* @__PURE__ */ jsx4("div", { className: "max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-(--ui-stroke-secondary) px-3 py-2 text-xs leading-5 text-(--ui-text-secondary)", children: instruction })
          ) : null
        ] }),
        /* @__PURE__ */ jsx4(DialogFooter, { children: /* @__PURE__ */ jsx4(Button, { onClick: onClose, variant: "secondary", children: t.common.close }) })
      ] })
    }
  );
}
function RoutineRow({ job, onOpen, owner }) {
  const b = useBots2();
  const { t } = useI18n();
  const c = t.cron;
  const profile = typeof owner === "string" ? owner : owner?.name;
  const [busy, setBusy] = useState(false);
  const [pendingActive, setPendingActive] = useState(null);
  const legacyUnsafe = isLegacyDelegatedRoutine(job);
  const serverActive = !legacyUnsafe && job.enabled !== false && job.state !== "paused";
  const active = pendingActive === null ? serverActive : pendingActive;
  if (pendingActive !== null && pendingActive === serverActive) {
    setPendingActive(null);
  }
  const act = async (action) => {
    if (busy) {
      return;
    }
    setBusy(true);
    if (action === "pause" || action === "resume") {
      setPendingActive(action === "resume");
    }
    try {
      await requestForBot(owner, "cron.manage", {
        action,
        name: job.job_id,
        ...profile ? {
          profile
        } : {}
      });
      await invalidateRoutineOwner(owner);
    } catch (err) {
      setPendingActive(null);
      host4.notifyError(err, c.failedUpdate);
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ jsxs3(
    "div",
    {
      className: cn(
        "group grid min-w-0 gap-1.5 rounded-lg border border-(--ui-stroke-secondary) p-2.5 transition-colors",
        "hover:border-(--ui-stroke-primary, var(--ui-stroke-secondary))"
      ),
      children: [
        /* @__PURE__ */ jsxs3("div", { className: "flex min-w-0 items-center gap-2", children: [
          /* @__PURE__ */ jsxs3(
            RowButton,
            {
              className: "flex min-w-0 flex-1 items-center gap-2 text-left transition-colors hover:text-foreground",
              onClick: () => onOpen?.(job),
              children: [
                /* @__PURE__ */ jsx4(
                  "span",
                  {
                    "aria-hidden": true,
                    className: cn("size-1.5 shrink-0 rounded-full", active ? "bg-(--ui-success)" : "bg-(--ui-text-quaternary)")
                  }
                ),
                /* @__PURE__ */ jsx4("span", { className: cn("min-w-0 flex-1 truncate text-xs font-medium", !active && "text-(--ui-text-tertiary)"), children: routineTitle(job, b.cron) })
              ]
            }
          ),
          /* @__PURE__ */ jsx4(
            Switch,
            {
              checked: active,
              disabled: busy || legacyUnsafe,
              onCheckedChange: (value) => act(value ? "resume" : "pause")
            }
          ),
          /* @__PURE__ */ jsx4(Tip, { label: t.common.delete, children: /* @__PURE__ */ jsx4(
            Button,
            {
              "aria-label": t.common.delete,
              className: "opacity-0 transition-opacity group-hover:opacity-100",
              disabled: busy,
              onClick: () => act("remove"),
              size: "icon-xs",
              variant: "ghost",
              children: /* @__PURE__ */ jsx4(Codicon, { name: "trash" })
            }
          ) })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-3.5", children: [
          /* @__PURE__ */ jsxs3("span", { className: "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-(--ui-stroke-secondary) px-1.5 py-0.5 text-[0.65rem] text-(--ui-text-tertiary)", children: [
            /* @__PURE__ */ jsx4(Codicon, { className: "text-[0.7rem]", name: "calendar" }),
            scheduleLabel(job.schedule)
          ] }),
          /* @__PURE__ */ jsx4("span", { className: "ml-auto shrink-0 whitespace-nowrap text-[0.65rem] text-(--ui-text-quaternary)", children: active && job.next_run_at ? `${nextRunOverdueMs(job) === null ? c.next : c.overdueSince} ${relativeTime(new Date(job.next_run_at).getTime())}` : c.states.paused })
        ] }),
        legacyUnsafe ? /* @__PURE__ */ jsx4("div", { className: "rounded-md border border-(--ui-stroke-secondary) px-2 py-1.5 text-[0.65rem] leading-4 text-(--ui-accent)", children: b.cron.legacyUnsafe }) : null
      ]
    }
  );
}
function frequencies(c) {
  return [
    { id: "once", label: c.freqOnce },
    { id: "hourly", label: c.freqHourly },
    { id: "daily", label: c.freqDaily },
    { id: "weekdays", label: c.freqWeekdays },
    { id: "weekly", label: c.freqWeekly },
    { id: "monthly", label: c.freqMonthly },
    { id: "interval", label: c.freqInterval },
    { id: "advanced", label: c.freqAdvanced }
  ];
}
function weekdays() {
  return ["1", "2", "3", "4", "5", "6", "0"].map((id) => ({ id, label: translateNow(`cron.days.${id}`) }));
}
var TIMES = (() => {
  const out = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 30]) {
      out.push({
        id: `${h}:${m}`,
        h,
        m
      });
    }
  }
  return out;
})();
function composeSchedule(state) {
  const [h, m] = (state.time || "9:0").split(":").map(Number);
  switch (state.freq) {
    case "once": {
      const n = Math.max(1, parseInt(state.onceN, 10) || 1);
      return `${n}${state.onceUnit || "h"}`;
    }
    case "hourly":
      return "every 1h";
    case "daily":
      return `${m} ${h} * * *`;
    case "weekdays":
      return `${m} ${h} * * 1-5`;
    case "weekly":
      return `${m} ${h} * * ${state.weekday || "1"}`;
    case "monthly":
      return `${m} ${h} ${state.monthday || "1"} * *`;
    case "interval": {
      const n = Math.max(1, parseInt(state.intervalN, 10) || 1);
      return `every ${n}${state.intervalUnit || "h"}`;
    }
    default:
      return state.raw || "";
  }
}
function scheduleSummary(state, c, tl) {
  const unitWord = (u) => u === "m" ? c.unitMinutes : u === "d" ? c.unitDays : c.unitHours;
  const cap = state.freq !== "once" && String(state.repeatN || "").trim() ? c.timesTotal(Math.max(1, parseInt(state.repeatN, 10) || 1)) : "";
  switch (state.freq) {
    case "once":
      return c.runsOnce(Math.max(1, parseInt(state.onceN, 10) || 1), unitWord(state.onceUnit));
    case "hourly":
      return c.runsHourly + cap;
    case "daily":
      return c.runsDaily(tl) + cap;
    case "weekdays":
      return c.runsWeekdays(tl) + cap;
    case "weekly": {
      const days = weekdays();
      return c.runsWeekly((days.find((w) => w.id === state.weekday) || days[0]).label, tl) + cap;
    }
    case "monthly":
      return c.runsMonthly(state.monthday || "1", tl) + cap;
    case "interval":
      return c.runsInterval(Math.max(1, parseInt(state.intervalN, 10) || 1), unitWord(state.intervalUnit)) + cap;
    default:
      return c.runsRaw;
  }
}
function pickerSelect(value, onChange, options) {
  return /* @__PURE__ */ jsxs3(Select, { onValueChange: onChange, value, children: [
    /* @__PURE__ */ jsx4(SelectTrigger, { className: "h-8 rounded-md", children: /* @__PURE__ */ jsx4(SelectValue, {}) }),
    /* @__PURE__ */ jsx4(SelectContent, { children: options.map((o) => /* @__PURE__ */ jsx4(SelectItem, { value: o.id, children: o.label }, o.id)) })
  ] });
}
function SchedulePicker({ state, setState }) {
  const b = useBots2();
  const { locale } = useI18n();
  const clock2 = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
  const times = TIMES.map((time) => ({ ...time, label: clock2.format(new Date(2e3, 0, 1, time.h, time.m)) }));
  const timeLabel = times.find((time) => time.id === state.time)?.label ?? clock2.format(new Date(2e3, 0, 1, 9, 0));
  const upd = (patch) => setState((prev) => ({
    ...prev,
    ...patch
  }));
  const needsTime = ["daily", "weekdays", "weekly", "monthly"].includes(state.freq);
  return /* @__PURE__ */ jsxs3("div", { className: "grid gap-2", children: [
    /* @__PURE__ */ jsxs3("div", { className: cn("grid gap-2", needsTime ? "grid-cols-2" : "grid-cols-1"), children: [
      pickerSelect(
        state.freq,
        (v) => upd({
          freq: v
        }),
        frequencies(b.cron)
      ),
      needsTime ? pickerSelect(
        state.time,
        (v) => upd({
          time: v
        }),
        times
      ) : null
    ] }),
    state.freq === "once" ? /* @__PURE__ */ jsxs3("div", { className: "grid grid-cols-2 gap-2", children: [
      /* @__PURE__ */ jsx4(
        Input,
        {
          className: "h-8",
          onChange: (event) => upd({
            onceN: event.target.value.replace(/[^0-9]/g, "").slice(0, 4)
          }),
          placeholder: "30",
          value: state.onceN
        }
      ),
      pickerSelect(
        state.onceUnit,
        (v) => upd({
          onceUnit: v
        }),
        [
          {
            id: "m",
            label: b.cron.minutesFromNow
          },
          {
            id: "h",
            label: b.cron.hoursFromNow
          },
          {
            id: "d",
            label: b.cron.daysFromNow
          }
        ]
      )
    ] }) : null,
    state.freq === "weekly" ? pickerSelect(
      state.weekday,
      (v) => upd({
        weekday: v
      }),
      weekdays()
    ) : null,
    state.freq === "monthly" ? labeled(
      b.cron.dayOfMonth,
      /* @__PURE__ */ jsx4(
        Input,
        {
          className: "h-8",
          onChange: (event) => upd({
            monthday: event.target.value.replace(/[^0-9]/g, "").slice(0, 2)
          }),
          placeholder: "1",
          value: state.monthday
        }
      )
    ) : null,
    state.freq === "interval" ? /* @__PURE__ */ jsxs3("div", { className: "grid grid-cols-2 gap-2", children: [
      /* @__PURE__ */ jsx4(
        Input,
        {
          className: "h-8",
          onChange: (event) => upd({
            intervalN: event.target.value.replace(/[^0-9]/g, "").slice(0, 4)
          }),
          placeholder: "2",
          value: state.intervalN
        }
      ),
      pickerSelect(
        state.intervalUnit,
        (v) => upd({
          intervalUnit: v
        }),
        [
          {
            id: "m",
            label: b.cron.unitMinutes
          },
          {
            id: "h",
            label: b.cron.unitHours
          },
          {
            id: "d",
            label: b.cron.unitDays
          }
        ]
      )
    ] }) : null,
    state.freq === "advanced" ? /* @__PURE__ */ jsx4(
      Input,
      {
        className: "h-8 font-mono text-xs",
        onChange: (event) => upd({
          raw: event.target.value
        }),
        placeholder: "every 1d \xB7 every 2h \xB7 0 9 * * * (cron)",
        value: state.raw
      }
    ) : null,
    state.freq !== "once" && state.freq !== "advanced" ? /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2", children: [
      /* @__PURE__ */ jsx4("span", { className: "text-xs text-(--ui-text-tertiary)", children: b.cron.stopAfter }),
      /* @__PURE__ */ jsx4(
        Input,
        {
          className: "h-7 w-16 text-xs",
          onChange: (event) => upd({
            repeatN: event.target.value.replace(/[^0-9]/g, "").slice(0, 4)
          }),
          placeholder: "\u221E",
          value: state.repeatN
        }
      ),
      /* @__PURE__ */ jsx4("span", { className: "text-xs text-(--ui-text-tertiary)", children: b.cron.runsHint })
    ] }) : null,
    /* @__PURE__ */ jsx4("div", { className: "text-[0.65rem] text-(--ui-text-quaternary)", children: `${scheduleSummary(state, b.cron, timeLabel)} \xB7 ${composeSchedule(state) || "\u2014"}` })
  ] });
}
function defaultScheduleState() {
  return {
    freq: "daily",
    time: "9:0",
    weekday: "1",
    monthday: "1",
    intervalN: "2",
    intervalUnit: "h",
    onceN: "30",
    onceUnit: "m",
    repeatN: "",
    raw: ""
  };
}
function CreateRoutineDialog({ bot, open, onClose }) {
  const b = useBots2();
  const { t } = useI18n();
  const c = t.cron;
  const [name, setName] = useState("");
  const [instruction, setInstruction] = useState("");
  const [sched, setSched] = useState(defaultScheduleState());
  const [continuity, setContinuity] = useState(false);
  const [target, setTarget] = useState("history");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const activeProfile = useValue2(host4.state.profile);
  const owner = typeof bot === "string" ? { name: bot } : bot;
  const profile = owner.name;
  const schedule = composeSchedule(sched);
  const reset = () => {
    setName("");
    setInstruction("");
    setSched(defaultScheduleState());
    setContinuity(false);
    setTarget("history");
    setBusy(false);
    setError(null);
  };
  const submit = async () => {
    const title = name.trim();
    const task = instruction.trim();
    const inputError = routineInputError(title, task, b.cron);
    if (inputError) {
      setError(inputError);
      return;
    }
    if (!title || !task || !schedule.trim() || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const repeatN = sched.freq !== "once" && sched.freq !== "advanced" && String(sched.repeatN || "").trim() ? Math.max(1, parseInt(sched.repeatN, 10) || 1) : null;
      await requestForBot(owner, "cron.manage", {
        action: "add",
        name: `[bot:${profile}] ${title}`,
        schedule: schedule.trim(),
        prompt: routinePrompt(profile, title, task, activeProfile),
        ...profile ? {
          profile
        } : {},
        ...repeatN ? {
          repeat: repeatN
        } : {},
        ...continuity ? {
          continuity: true
        } : {},
        // 'bot-chat' (bare, no name): the job is created IN the bot's own
        // cron store (profile scoping above), so the scheduler resolves the
        // token to that profile — no cross-gateway name ambiguity possible.
        ...target === "bot-chat" ? {
          deliver: "bot-chat"
        } : {}
      });
      await invalidateRoutineOwner(owner);
      host4.notify({
        kind: "success",
        message: `${c.created}: ${title}`
      });
      reset();
      onClose();
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const ownerLabel = displayName3(owner, botRosterMeta3(owner, $botMeta3.get()));
  return /* @__PURE__ */ jsx4(
    Dialog,
    {
      onOpenChange: (value) => {
        if (!value && !busy) {
          reset();
          onClose();
        }
      },
      open,
      children: /* @__PURE__ */ jsxs3(DialogContent, { className: "max-w-md", children: [
        /* @__PURE__ */ jsxs3(DialogHeader, { children: [
          /* @__PURE__ */ jsx4(DialogTitle, { children: c.createTitle }),
          /* @__PURE__ */ jsx4(DialogDescription, { children: b.cron.createDesc(ownerLabel) })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "grid gap-3.5", children: [
          labeled(
            c.nameLabel,
            /* @__PURE__ */ jsx4(
              Input,
              {
                autoFocus: true,
                onChange: (event) => setName(event.target.value),
                placeholder: c.namePlaceholder,
                value: name
              }
            )
          ),
          labeled(
            c.promptLabel,
            /* @__PURE__ */ jsx4(
              Textarea,
              {
                className: "min-h-20",
                onChange: (event) => setInstruction(event.target.value),
                placeholder: c.promptPlaceholder,
                value: instruction
              }
            )
          ),
          labeled(b.cron.whenToRun, /* @__PURE__ */ jsx4(SchedulePicker, { setState: setSched, state: sched })),
          labeled(
            b.cron.sendResultsTo,
            pickerSelect(target, setTarget, [
              {
                id: "history",
                label: b.cron.runHistoryOnly
              },
              {
                id: "bot-chat",
                label: b.cron.botChatTarget(ownerLabel)
              }
            ])
          ),
          /* @__PURE__ */ jsxs3("label", { className: "flex items-center gap-2 text-xs text-(--ui-text-tertiary) cursor-pointer select-none", children: [
            /* @__PURE__ */ jsx4(Checkbox, { checked: continuity, onCheckedChange: (value) => setContinuity(Boolean(value)) }),
            b.cron.continuity
          ] }),
          error ? /* @__PURE__ */ jsx4("div", { className: "rounded-md border border-(--ui-stroke-secondary) px-3 py-2 text-xs text-(--ui-accent)", children: error }) : null
        ] }),
        /* @__PURE__ */ jsxs3(DialogFooter, { children: [
          /* @__PURE__ */ jsx4(
            Button,
            {
              disabled: busy,
              onClick: () => {
                reset();
                onClose();
              },
              variant: "ghost",
              children: t.common.cancel
            }
          ),
          /* @__PURE__ */ jsx4(Button, { disabled: busy || !name.trim() || !instruction.trim() || !schedule.trim(), onClick: submit, children: busy ? t.common.saving : c.createAction })
        ] })
      ] })
    }
  );
}
function bindProfileSync(ownerStore) {
  const sync = (owner) => {
    const profile = typeof owner === "string" ? owner : owner?.profile;
    if (!profile || typeof profile !== "string") {
      return;
    }
    const connectionId = String(typeof owner === "object" ? owner?.connectionId || "" : "").trim();
    $selectedBot.set(connectionId ? `${connectionId}::${profile}` : profile);
  };
  sync(ownerStore.get?.());
  return ownerStore.listen(sync);
}
function resolveRoutineOwner(roster, focusedOwner, selected) {
  const selectedBot = roster.find((bot) => botSelectionKey(bot) === selected);
  const focusedBot = focusedOwner ? roster.find((bot) => isActiveRosterBot2(bot, focusedOwner)) : null;
  if (focusedOwner?.authoritative) {
    return focusedBot || null;
  }
  return focusedBot || selectedBot || (focusedOwner ? {
    name: focusedOwner.name
  } : null);
}
function RoutinesPane() {
  const selected = useValue2($selectedBot);
  const focusedOwner = focusedRosterOwner2(useValue2($focusedBotOwner2));
  const owner = resolveRoutineOwner(useValue2($lastRoster3), focusedOwner, selected);
  const bot = String(owner?.name || focusedOwner?.name || "default").trim() || "default";
  const allMeta = useValue2($botMeta3);
  const meta = owner ? botRosterMeta3(owner, allMeta) : null;
  const { shape, color, image } = botAppearance3(bot, meta);
  const { data, error, isLoading, refetch } = useRoutines(owner);
  const b = useBots2();
  const { t } = useI18n();
  const c = t.cron;
  const [createOpen, setCreateOpen] = useState(false);
  const [createOwner, setCreateOwner] = useState(null);
  const [detailJobId, setDetailJobId] = useState(null);
  const createTarget = owner ? routineCreateTarget(createOwner, bot) : null;
  const openCreate = () => {
    if (!owner) {
      return;
    }
    setCreateOwner(owner);
    setCreateOpen(true);
  };
  if (!owner) {
    return /* @__PURE__ */ jsx4(PanelEmpty, { description: b.cron.needsRosterFirst, icon: "hubot", title: c.title });
  }
  const view = selectRoutineJobs(data, error, $lastJobs.get(), bot);
  if (view.live) {
    $lastJobs.set(view.live);
  }
  const jobs = view.jobs;
  const detailJob = detailJobId ? jobs.find((job) => job.job_id === detailJobId) || null : null;
  const staleNotice = error && !view.live && view.all.length ? b.cron.staleNotice : null;
  const filterHint = routineFilterHint(view.all, jobs);
  return /* @__PURE__ */ jsxs3("div", { className: "flex h-full flex-col", children: [
    /* @__PURE__ */ jsx4("div", { className: "px-3 pt-3", children: /* @__PURE__ */ jsx4(ScreenHero, { bot: owner, meta }) }),
    /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2 px-3 pt-3 pb-2", children: [
      /* @__PURE__ */ jsx4(BotBadge3, { color: avatarColor3(color, bot), image, name: bot, shape, size: 22 }),
      /* @__PURE__ */ jsxs3("div", { className: "min-w-0 flex-1", children: [
        /* @__PURE__ */ jsxs3("div", { className: "flex min-w-0 items-baseline gap-1.5 truncate", children: [
          /* @__PURE__ */ jsx4("div", { className: "truncate text-xs font-semibold", children: displayName3(
            {
              name: bot
            },
            meta
          ) }),
          showsHandle(bot, meta, owner) ? /* @__PURE__ */ jsx4("span", { className: "shrink-0 font-mono text-[0.65rem] text-(--ui-text-quaternary)", children: `@${botHandle(bot, owner)}` }) : null
        ] }),
        /* @__PURE__ */ jsx4("div", { className: "text-[0.65rem] uppercase tracking-wider text-(--ui-text-quaternary)", children: c.title })
      ] }),
      /* @__PURE__ */ jsx4(Tip, { label: c.newCron, children: /* @__PURE__ */ jsx4(Button, { "aria-label": c.newCron, onClick: openCreate, size: "icon-xs", variant: "ghost", children: /* @__PURE__ */ jsx4(Codicon, { name: "add" }) }) })
    ] }),
    /* @__PURE__ */ jsx4("div", { className: "mx-3 border-t border-(--ui-stroke-secondary)" }),
    staleNotice ? /* @__PURE__ */ jsx4("div", { className: "mx-3 mt-2 rounded-md bg-(--chrome-action-hover) px-2 py-1.5 text-[0.6875rem] text-(--ui-text-tertiary)", children: staleNotice }) : null,
    isLoading && !view.all.length ? /* @__PURE__ */ jsx4("div", { className: "flex flex-1 items-center justify-center", children: /* @__PURE__ */ jsx4(GlyphSpinner, { className: "text-(--ui-text-tertiary)", spinner: "breathe" }) }) : error && !view.all.length ? /* @__PURE__ */ jsx4(
      PanelEmpty,
      {
        action: /* @__PURE__ */ jsx4(Button, { onClick: () => void refetch(), size: "sm", variant: "secondary", children: t.common.retry }),
        description: b.cron.readFailure,
        icon: "warning",
        title: c.failedLoad
      }
    ) : jobs.length === 0 ? (
      // `filterHint` is the informative case (jobs exist on the profile but
      // none are tagged for this bot), so it wins the description slot.
      /* @__PURE__ */ jsx4(
        PanelEmpty,
        {
          action: /* @__PURE__ */ jsx4(Button, { onClick: openCreate, size: "sm", children: c.newCron }),
          description: filterHint || c.emptyDescNew,
          icon: "watch",
          title: c.emptyTitleNew
        }
      )
    ) : /* @__PURE__ */ jsx4("div", { className: "min-h-0 flex-1 overflow-y-auto overscroll-contain", children: /* @__PURE__ */ jsx4("div", { className: "grid gap-1.5 px-2.5 py-2", children: jobs.map((job) => /* @__PURE__ */ jsx4(RoutineRow, { job, onOpen: (opened) => setDetailJobId(opened.job_id), owner }, job.job_id)) }) }),
    /* @__PURE__ */ jsx4(RoutineDetailDialog, { job: detailJob, onClose: () => setDetailJobId(null), open: Boolean(detailJob) }),
    /* @__PURE__ */ jsx4(
      CreateRoutineDialog,
      {
        bot: createTarget,
        onClose: () => {
          setCreateOpen(false);
          setCreateOwner(null);
        },
        open: createOpen
      },
      createTarget
    )
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import {
  $botMeta as $botMeta13,
  $lastRoster as $lastRoster10,
  botHandle as botHandle7,
  botMentionTag as botMentionTag2,
  botSelectionKey as botSelectionKey6,
  cachedUnionRoster,
  claimDefaultHandles,
  isActiveRosterBot as isActiveRosterBot4,
  migrateBotMeta,
  primeRoster,
  resolveRosterMentions
} from "@host/hermes-mirror/plugins/hermes-bots/data";
import {
  $groupChats as $groupChats10,
  $groupChatWorkspace as $groupChatWorkspace4,
  assignLegacyThreads,
  handleSessionsGatewayTransition,
  hydrateGroupChatTombstones,
  pullGroupChatServerState,
  scheduleGroupChatServerSync,
  setGroupChatSyncDisposed,
  stopGroupChatServerSync,
  sweepGroupChatMembersForRemovedConnection,
  updateGroupChat as updateGroupChat6
} from "@host/hermes-mirror/plugins/hermes-bots/group-chat";

// src/hermes-mirror/plugins/hermes-bots/group-chat-record.ts
import { stickyGroupEngine } from "@host/hermes-mirror/plugins/hermes-bots/group-engine";
var objectOrEmpty = (value) => value && typeof value === "object" ? value : {};
function hydrateDurableGroupChatRoom(room) {
  return {
    log: room.log,
    holdDetection: room.holdDetection !== false,
    heldMessages: objectOrEmpty(room.heldMessages),
    watermarks: objectOrEmpty(room.watermarks),
    sessions: objectOrEmpty(room.sessions),
    sessionOwners: objectOrEmpty(room.sessionOwners),
    stranded: objectOrEmpty(room.stranded),
    holds: objectOrEmpty(room.holds),
    externalCursors: objectOrEmpty(room.externalCursors),
    members: Array.isArray(room.members) ? room.members : [],
    roomId: typeof room.roomId === "string" && room.roomId ? room.roomId : null,
    engine: stickyGroupEngine(room).engine,
    image: typeof room.image === "string" && room.image ? room.image : null,
    rosterOrder: Number.isFinite(room.rosterOrder) ? room.rosterOrder : void 0,
    pinned: Boolean(room.pinned),
    sectionId: room.sectionId ?? null,
    syncRevision: Math.max(0, Number(room.syncRevision || 0))
  };
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { groupWorkspaceOwnerKey } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/hygiene.ts
function markOrphanedGroupMemberDescriptor(member) {
  return {
    ...member,
    sourceMissing: true,
    sourceReachable: false
  };
}
function annotateOrphanedGroupChatMembers(rooms, liveConnectionIds = null) {
  const live = liveConnectionIds && typeof liveConnectionIds.has === "function" ? liveConnectionIds : null;
  const next = {};
  let changed = false;
  for (const [name, room] of Object.entries(rooms || {})) {
    const members = Array.isArray(room?.members) ? room.members : [];
    const orphaned = (member) => {
      if (!member || member.sourceMissing) {
        return false;
      }
      if (!member.sourceScoped && !member.remoteSource) {
        return false;
      }
      const id = String(member.route?.connectionId || member.connectionId || "").trim();
      if (!id) {
        return true;
      }
      return live ? !live.has(id) : false;
    };
    if (!members.some(orphaned)) {
      next[name] = room;
      continue;
    }
    changed = true;
    next[name] = {
      ...room,
      members: members.map((member) => orphaned(member) ? markOrphanedGroupMemberDescriptor(member) : member)
    };
  }
  return {
    rooms: next,
    changed
  };
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { BOTS_LOCALES, botsText as botsText5 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName as displayName10 } from "@host/hermes-mirror/plugins/hermes-bots/labels";

// src/hermes-mirror/plugins/hermes-bots/group-chrome-locales.ts
var GROUP_CHAT_CHROME = {
  "en": {
    createAndJoin: "Create & join",
    deleting: "Deleting\u2026",
    deletedLabel: "Deleted",
    hideHandle: "Hide full handle",
    showHandle: "Show full handle",
    replyTo: (name) => `Reply to ${name}`,
    ownAnswerPlaceholder: "Or type your own answer\u2026",
    answerPlaceholder: "Type your answer\u2026",
    sending: "Sending\u2026",
    answer: "Answer",
    activityUnknown: "did something",
    activityBot: "A bot",
    activitySlotWait: "couldn't start \u2014 too many bots running",
    activityUserQueued: "You sent a message",
    activityUserStopped: "You stopped the group chat \u2014 remaining turns are held until resumed",
    activityQueued: "sent a message",
    activityWorking: "is working\u2026",
    activityReplied: "replied",
    activityPassed: "passed",
    activityTimedOut: "took too long",
    activityFailed: "hit an error",
    activityCancelled: "turn interrupted by a newer message",
    activitySettled: "turn settled",
    activityCapped: "turn stopped at the round/message cap",
    activityDelivered: "delivered a late reply",
    activityHeld: "is held (stopped by you) \u2014 @mention it or say resume to release",
    activityStopped: "stopped the group chat \u2014 remaining turns are held until resumed"
  },
  "ja": {
    createAndJoin: "\u4F5C\u6210\u3057\u3066\u53C2\u52A0",
    deleting: "\u524A\u9664\u4E2D\u2026",
    deletedLabel: "\u524A\u9664\u3057\u307E\u3057\u305F",
    hideHandle: "\u5B8C\u5168\u306A\u30CF\u30F3\u30C9\u30EB\u540D\u3092\u96A0\u3059",
    showHandle: "\u5B8C\u5168\u306A\u30CF\u30F3\u30C9\u30EB\u540D\u3092\u8868\u793A",
    replyTo: (name) => `${name}\u306B\u8FD4\u4FE1`,
    ownAnswerPlaceholder: "\u307E\u305F\u306F\u56DE\u7B54\u3092\u5165\u529B\u2026",
    answerPlaceholder: "\u56DE\u7B54\u3092\u5165\u529B\u2026",
    sending: "\u9001\u4FE1\u4E2D\u2026",
    answer: "\u56DE\u7B54",
    activityUnknown: "\u64CD\u4F5C\u3057\u307E\u3057\u305F",
    activityBot: "\u30DC\u30C3\u30C8",
    activitySlotWait: "\u958B\u59CB\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F \u2014 \u5B9F\u884C\u4E2D\u306E\u30DC\u30C3\u30C8\u304C\u591A\u3059\u304E\u307E\u3059",
    activityUserQueued: "\u3042\u306A\u305F\u304C\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u9001\u4FE1\u3057\u307E\u3057\u305F",
    activityUserStopped: "\u3042\u306A\u305F\u304C\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u505C\u6B62\u3057\u307E\u3057\u305F \u2014 \u6B8B\u308A\u306E\u30BF\u30FC\u30F3\u306F\u518D\u958B\u307E\u3067\u4E00\u6642\u505C\u6B62\u4E2D\u3067\u3059",
    activityQueued: "\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u9001\u4FE1\u3057\u307E\u3057\u305F",
    activityWorking: "\u4F5C\u696D\u4E2D\u2026",
    activityReplied: "\u8FD4\u4FE1\u3057\u307E\u3057\u305F",
    activityPassed: "\u898B\u9001\u308A\u307E\u3057\u305F",
    activityTimedOut: "\u6642\u9593\u304C\u304B\u304B\u308A\u3059\u304E\u307E\u3057\u305F",
    activityFailed: "\u30A8\u30E9\u30FC\u304C\u767A\u751F\u3057\u307E\u3057\u305F",
    activityCancelled: "\u65B0\u3057\u3044\u30E1\u30C3\u30BB\u30FC\u30B8\u306B\u3088\u308A\u30BF\u30FC\u30F3\u304C\u4E2D\u65AD\u3055\u308C\u307E\u3057\u305F",
    activitySettled: "\u30BF\u30FC\u30F3\u304C\u5B8C\u4E86\u3057\u307E\u3057\u305F",
    activityCapped: "\u30E9\u30A6\u30F3\u30C9\u6570\u307E\u305F\u306F\u30E1\u30C3\u30BB\u30FC\u30B8\u6570\u306E\u4E0A\u9650\u3067\u505C\u6B62\u3057\u307E\u3057\u305F",
    activityDelivered: "\u9045\u308C\u3066\u5C4A\u3044\u305F\u8FD4\u4FE1\u3092\u8868\u793A\u3057\u307E\u3057\u305F",
    activityHeld: "\u4E00\u6642\u505C\u6B62\u4E2D\uFF08\u3042\u306A\u305F\u306E\u6307\u793A\uFF09\u2014 \u30E1\u30F3\u30B7\u30E7\u30F3\u3059\u308B\u304B\u518D\u958B\u3092\u6307\u793A\u3057\u3066\u304F\u3060\u3055\u3044",
    activityStopped: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u505C\u6B62\u3057\u307E\u3057\u305F \u2014 \u6B8B\u308A\u306E\u30BF\u30FC\u30F3\u306F\u518D\u958B\u307E\u3067\u4E00\u6642\u505C\u6B62\u4E2D\u3067\u3059"
  },
  "zh": {
    createAndJoin: "\u521B\u5EFA\u5E76\u52A0\u5165",
    deleting: "\u6B63\u5728\u5220\u9664\u2026",
    deletedLabel: "\u5DF2\u5220\u9664",
    hideHandle: "\u9690\u85CF\u5B8C\u6574\u6807\u8BC6",
    showHandle: "\u663E\u793A\u5B8C\u6574\u6807\u8BC6",
    replyTo: (name) => `\u56DE\u590D ${name}`,
    ownAnswerPlaceholder: "\u6216\u8F93\u5165\u81EA\u5DF1\u7684\u56DE\u7B54\u2026",
    answerPlaceholder: "\u8F93\u5165\u56DE\u7B54\u2026",
    sending: "\u6B63\u5728\u53D1\u9001\u2026",
    answer: "\u56DE\u7B54",
    activityUnknown: "\u8FDB\u884C\u4E86\u64CD\u4F5C",
    activityBot: "\u67D0\u4E2A\u673A\u5668\u4EBA",
    activitySlotWait: "\u65E0\u6CD5\u5F00\u59CB \u2014 \u8FD0\u884C\u4E2D\u7684\u673A\u5668\u4EBA\u8FC7\u591A",
    activityUserQueued: "\u4F60\u53D1\u9001\u4E86\u6D88\u606F",
    activityUserStopped: "\u4F60\u505C\u6B62\u4E86\u7FA4\u804A \u2014 \u5269\u4F59\u8F6E\u6B21\u6682\u505C\uFF0C\u7B49\u5F85\u6062\u590D",
    activityQueued: "\u53D1\u9001\u4E86\u6D88\u606F",
    activityWorking: "\u6B63\u5728\u5DE5\u4F5C\u2026",
    activityReplied: "\u5DF2\u56DE\u590D",
    activityPassed: "\u5DF2\u8DF3\u8FC7",
    activityTimedOut: "\u8017\u65F6\u8FC7\u957F",
    activityFailed: "\u9047\u5230\u9519\u8BEF",
    activityCancelled: "\u8F6E\u6B21\u88AB\u65B0\u6D88\u606F\u4E2D\u65AD",
    activitySettled: "\u8F6E\u6B21\u5DF2\u7ED3\u675F",
    activityCapped: "\u8FBE\u5230\u8F6E\u6B21\u6216\u6D88\u606F\u4E0A\u9650\uFF0C\u5DF2\u505C\u6B62",
    activityDelivered: "\u9001\u8FBE\u4E86\u5EF6\u8FDF\u56DE\u590D",
    activityHeld: "\u5DF2\u6682\u505C\uFF08\u7531\u4F60\u505C\u6B62\uFF09\u2014 \u63D0\u53CA\u5B83\u6216\u8981\u6C42\u7EE7\u7EED\u5373\u53EF\u6062\u590D",
    activityStopped: "\u505C\u6B62\u4E86\u7FA4\u804A \u2014 \u5269\u4F59\u8F6E\u6B21\u6682\u505C\uFF0C\u7B49\u5F85\u6062\u590D"
  },
  "zh-hant": {
    createAndJoin: "\u5EFA\u7ACB\u4E26\u52A0\u5165",
    deleting: "\u6B63\u5728\u522A\u9664\u2026",
    deletedLabel: "\u5DF2\u522A\u9664",
    hideHandle: "\u96B1\u85CF\u5B8C\u6574\u8B58\u5225\u540D\u7A31",
    showHandle: "\u986F\u793A\u5B8C\u6574\u8B58\u5225\u540D\u7A31",
    replyTo: (name) => `\u56DE\u8986 ${name}`,
    ownAnswerPlaceholder: "\u6216\u8F38\u5165\u81EA\u5DF1\u7684\u56DE\u7B54\u2026",
    answerPlaceholder: "\u8F38\u5165\u56DE\u7B54\u2026",
    sending: "\u6B63\u5728\u50B3\u9001\u2026",
    answer: "\u56DE\u7B54",
    activityUnknown: "\u9032\u884C\u4E86\u64CD\u4F5C",
    activityBot: "\u67D0\u500B\u6A5F\u5668\u4EBA",
    activitySlotWait: "\u7121\u6CD5\u958B\u59CB \u2014 \u57F7\u884C\u4E2D\u7684\u6A5F\u5668\u4EBA\u904E\u591A",
    activityUserQueued: "\u60A8\u50B3\u9001\u4E86\u8A0A\u606F",
    activityUserStopped: "\u60A8\u505C\u6B62\u4E86\u7FA4\u7D44\u804A\u5929 \u2014 \u5269\u9918\u56DE\u5408\u66AB\u505C\uFF0C\u7B49\u5F85\u6062\u5FA9",
    activityQueued: "\u50B3\u9001\u4E86\u8A0A\u606F",
    activityWorking: "\u6B63\u5728\u5DE5\u4F5C\u2026",
    activityReplied: "\u5DF2\u56DE\u8986",
    activityPassed: "\u5DF2\u7565\u904E",
    activityTimedOut: "\u8017\u6642\u904E\u9577",
    activityFailed: "\u9047\u5230\u932F\u8AA4",
    activityCancelled: "\u56DE\u5408\u88AB\u65B0\u8A0A\u606F\u4E2D\u65B7",
    activitySettled: "\u56DE\u5408\u5DF2\u7D50\u675F",
    activityCapped: "\u5DF2\u9054\u56DE\u5408\u6216\u8A0A\u606F\u4E0A\u9650\uFF0C\u5DF2\u505C\u6B62",
    activityDelivered: "\u9001\u9054\u4E86\u5EF6\u9072\u56DE\u8986",
    activityHeld: "\u5DF2\u66AB\u505C\uFF08\u7531\u4F60\u505C\u6B62\uFF09\u2014 \u63D0\u53CA\u5B83\u6216\u8981\u6C42\u7E7C\u7E8C\u5373\u53EF\u6062\u5FA9",
    activityStopped: "\u505C\u6B62\u4E86\u7FA4\u7D44\u804A\u5929 \u2014 \u5269\u9918\u56DE\u5408\u66AB\u505C\uFF0C\u7B49\u5F85\u6062\u5FA9"
  },
  "fr": {
    createAndJoin: "Cr\xE9er et rejoindre",
    deleting: "Suppression\u2026",
    deletedLabel: "Supprim\xE9",
    hideHandle: "Masquer l\u2019identifiant complet",
    showHandle: "Afficher l\u2019identifiant complet",
    replyTo: (name) => `R\xE9pondre \xE0 ${name}`,
    ownAnswerPlaceholder: "Ou saisissez votre propre r\xE9ponse\u2026",
    answerPlaceholder: "Saisissez votre r\xE9ponse\u2026",
    sending: "Envoi\u2026",
    answer: "R\xE9pondre",
    activityUnknown: "a effectu\xE9 une action",
    activityBot: "Un bot",
    activitySlotWait: "n\u2019a pas pu d\xE9marrer \u2014 trop de bots en cours d\u2019ex\xE9cution",
    activityUserQueued: "Vous avez envoy\xE9 un message",
    activityUserStopped: "Vous avez arr\xEAt\xE9 la discussion de groupe \u2014 les tours restants sont en pause",
    activityQueued: "a envoy\xE9 un message",
    activityWorking: "travaille\u2026",
    activityReplied: "a r\xE9pondu",
    activityPassed: "a pass\xE9 son tour",
    activityTimedOut: "a d\xE9pass\xE9 le d\xE9lai",
    activityFailed: "a rencontr\xE9 une erreur",
    activityCancelled: "tour interrompu par un message plus r\xE9cent",
    activitySettled: "tour termin\xE9",
    activityCapped: "tour arr\xEAt\xE9 \xE0 la limite de cycles ou de messages",
    activityDelivered: "a envoy\xE9 une r\xE9ponse tardive",
    activityHeld: "est en pause \xE0 votre demande \u2014 mentionnez-le ou demandez de reprendre",
    activityStopped: "a arr\xEAt\xE9 la discussion de groupe \u2014 les tours restants sont en pause"
  },
  "de": {
    createAndJoin: "Erstellen und beitreten",
    deleting: "Wird gel\xF6scht\u2026",
    deletedLabel: "Gel\xF6scht",
    hideHandle: "Vollst\xE4ndigen Nutzernamen ausblenden",
    showHandle: "Vollst\xE4ndigen Nutzernamen anzeigen",
    replyTo: (name) => `${name} antworten`,
    ownAnswerPlaceholder: "Oder eigene Antwort eingeben\u2026",
    answerPlaceholder: "Antwort eingeben\u2026",
    sending: "Wird gesendet\u2026",
    answer: "Antworten",
    activityUnknown: "hat etwas getan",
    activityBot: "Ein Bot",
    activitySlotWait: "konnte nicht starten \u2014 zu viele Bots laufen",
    activityUserQueued: "Du hast eine Nachricht gesendet",
    activityUserStopped: "Du hast den Gruppenchat gestoppt \u2014 verbleibende Durchg\xE4nge sind pausiert",
    activityQueued: "hat eine Nachricht gesendet",
    activityWorking: "arbeitet\u2026",
    activityReplied: "hat geantwortet",
    activityPassed: "hat ausgesetzt",
    activityTimedOut: "hat zu lange gebraucht",
    activityFailed: "ist auf einen Fehler gesto\xDFen",
    activityCancelled: "Durchgang durch neuere Nachricht unterbrochen",
    activitySettled: "Durchgang abgeschlossen",
    activityCapped: "Durchgang am Runden- oder Nachrichtenlimit gestoppt",
    activityDelivered: "hat eine versp\xE4tete Antwort zugestellt",
    activityHeld: "ist auf deinen Wunsch pausiert \u2014 erw\xE4hne ihn oder fordere ihn zum Fortfahren auf",
    activityStopped: "hat den Gruppenchat gestoppt \u2014 verbleibende Durchg\xE4nge sind pausiert"
  },
  "es": {
    createAndJoin: "Crear y unirse",
    deleting: "Eliminando\u2026",
    deletedLabel: "Eliminado",
    hideHandle: "Ocultar identificador completo",
    showHandle: "Mostrar identificador completo",
    replyTo: (name) => `Responder a ${name}`,
    ownAnswerPlaceholder: "O escribe tu propia respuesta\u2026",
    answerPlaceholder: "Escribe tu respuesta\u2026",
    sending: "Enviando\u2026",
    answer: "Responder",
    activityUnknown: "realiz\xF3 una acci\xF3n",
    activityBot: "Un bot",
    activitySlotWait: "no pudo iniciar \u2014 hay demasiados bots en ejecuci\xF3n",
    activityUserQueued: "T\xFA enviaste un mensaje",
    activityUserStopped: "T\xFA detuviste el chat de grupo \u2014 los turnos restantes est\xE1n en pausa",
    activityQueued: "envi\xF3 un mensaje",
    activityWorking: "est\xE1 trabajando\u2026",
    activityReplied: "respondi\xF3",
    activityPassed: "pas\xF3 su turno",
    activityTimedOut: "tard\xF3 demasiado",
    activityFailed: "encontr\xF3 un error",
    activityCancelled: "turno interrumpido por un mensaje m\xE1s reciente",
    activitySettled: "turno finalizado",
    activityCapped: "turno detenido al alcanzar el l\xEDmite de rondas o mensajes",
    activityDelivered: "entreg\xF3 una respuesta tard\xEDa",
    activityHeld: "est\xE1 en pausa por tu solicitud \u2014 menci\xF3nalo o pide que contin\xFAe",
    activityStopped: "detuvo el chat de grupo \u2014 los turnos restantes est\xE1n en pausa"
  },
  "ru": {
    createAndJoin: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0438 \u0432\u0441\u0442\u0443\u043F\u0438\u0442\u044C",
    deleting: "\u0423\u0434\u0430\u043B\u0435\u043D\u0438\u0435\u2026",
    deletedLabel: "\u0423\u0434\u0430\u043B\u0435\u043D\u043E",
    hideHandle: "\u0421\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u0435 \u0438\u043C\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F",
    showHandle: "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u0435 \u0438\u043C\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F",
    replyTo: (name) => `\u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C ${name}`,
    ownAnswerPlaceholder: "\u0418\u043B\u0438 \u0432\u0432\u0435\u0434\u0438\u0442\u0435 \u0441\u0432\u043E\u0439 \u043E\u0442\u0432\u0435\u0442\u2026",
    answerPlaceholder: "\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u043E\u0442\u0432\u0435\u0442\u2026",
    sending: "\u041E\u0442\u043F\u0440\u0430\u0432\u043A\u0430\u2026",
    answer: "\u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C",
    activityUnknown: "\u0432\u044B\u043F\u043E\u043B\u043D\u0438\u043B \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435",
    activityBot: "\u0411\u043E\u0442",
    activitySlotWait: "\u043D\u0435 \u0441\u043C\u043E\u0433 \u043D\u0430\u0447\u0430\u0442\u044C \u2014 \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u043D\u043E\u0433\u043E \u0431\u043E\u0442\u043E\u0432",
    activityUserQueued: "\u0412\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u043B\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435",
    activityUserStopped: "\u0412\u044B \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u043B\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u2014 \u043E\u0441\u0442\u0430\u0432\u0448\u0438\u0435\u0441\u044F \u0445\u043E\u0434\u044B \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B",
    activityQueued: "\u043E\u0442\u043F\u0440\u0430\u0432\u0438\u043B \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435",
    activityWorking: "\u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442\u2026",
    activityReplied: "\u043E\u0442\u0432\u0435\u0442\u0438\u043B",
    activityPassed: "\u043F\u0440\u043E\u043F\u0443\u0441\u0442\u0438\u043B \u0445\u043E\u0434",
    activityTimedOut: "\u043F\u0440\u0435\u0432\u044B\u0441\u0438\u043B \u0432\u0440\u0435\u043C\u044F \u043E\u0436\u0438\u0434\u0430\u043D\u0438\u044F",
    activityFailed: "\u0441\u0442\u043E\u043B\u043A\u043D\u0443\u043B\u0441\u044F \u0441 \u043E\u0448\u0438\u0431\u043A\u043E\u0439",
    activityCancelled: "\u0445\u043E\u0434 \u043F\u0440\u0435\u0440\u0432\u0430\u043D \u043D\u043E\u0432\u044B\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u043C",
    activitySettled: "\u0445\u043E\u0434 \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D",
    activityCapped: "\u0445\u043E\u0434 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D \u043F\u043E \u043B\u0438\u043C\u0438\u0442\u0443 \u0440\u0430\u0443\u043D\u0434\u043E\u0432 \u0438\u043B\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439",
    activityDelivered: "\u0434\u043E\u0441\u0442\u0430\u0432\u0438\u043B \u0437\u0430\u043F\u043E\u0437\u0434\u0430\u043B\u044B\u0439 \u043E\u0442\u0432\u0435\u0442",
    activityHeld: "\u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D \u0432\u0430\u043C\u0438 \u2014 \u0443\u043F\u043E\u043C\u044F\u043D\u0438\u0442\u0435 \u0435\u0433\u043E \u0438\u043B\u0438 \u043F\u043E\u043F\u0440\u043E\u0441\u0438\u0442\u0435 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C",
    activityStopped: "\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u043B \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u2014 \u043E\u0441\u0442\u0430\u0432\u0448\u0438\u0435\u0441\u044F \u0445\u043E\u0434\u044B \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B"
  },
  "ar": {
    createAndJoin: "\u0625\u0646\u0634\u0627\u0621 \u0648\u0627\u0646\u0636\u0645\u0627\u0645",
    deleting: "\u062C\u0627\u0631\u064D \u0627\u0644\u062D\u0630\u0641\u2026",
    deletedLabel: "\u062A\u0645 \u0627\u0644\u062D\u0630\u0641",
    hideHandle: "\u0625\u062E\u0641\u0627\u0621 \u0627\u0644\u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u0643\u0627\u0645\u0644",
    showHandle: "\u0625\u0638\u0647\u0627\u0631 \u0627\u0644\u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u0643\u0627\u0645\u0644",
    replyTo: (name) => `\u0627\u0644\u0631\u062F \u0639\u0644\u0649 ${name}`,
    ownAnswerPlaceholder: "\u0623\u0648 \u0627\u0643\u062A\u0628 \u0631\u062F\u0643 \u0627\u0644\u062E\u0627\u0635\u2026",
    answerPlaceholder: "\u0627\u0643\u062A\u0628 \u0631\u062F\u0643\u2026",
    sending: "\u062C\u0627\u0631\u064D \u0627\u0644\u0625\u0631\u0633\u0627\u0644\u2026",
    answer: "\u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u0631\u062F",
    activityUnknown: "\u0646\u0641\u0651\u0630 \u0625\u062C\u0631\u0627\u0621\u064B",
    activityBot: "\u0631\u0648\u0628\u0648\u062A",
    activitySlotWait: "\u062A\u0639\u0630\u0651\u0631 \u0639\u0644\u064A\u0647 \u0627\u0644\u0628\u062F\u0621 \u2014 \u0647\u0646\u0627\u0643 \u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0643\u062B\u064A\u0631\u0629 \u0642\u064A\u062F \u0627\u0644\u062A\u0634\u063A\u064A\u0644",
    activityUserQueued: "\u0623\u0646\u062A \u0623\u0631\u0633\u0644\u062A \u0631\u0633\u0627\u0644\u0629",
    activityUserStopped: "\u0623\u0646\u062A \u0623\u0648\u0642\u0641\u062A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u2014 \u0627\u0644\u0623\u062F\u0648\u0627\u0631 \u0627\u0644\u0645\u062A\u0628\u0642\u064A\u0629 \u0645\u062A\u0648\u0642\u0641\u0629 \u0645\u0624\u0642\u062A\u064B\u0627",
    activityQueued: "\u0623\u0631\u0633\u0644 \u0631\u0633\u0627\u0644\u0629",
    activityWorking: "\u064A\u0639\u0645\u0644\u2026",
    activityReplied: "\u0631\u062F\u0651",
    activityPassed: "\u062A\u062C\u0627\u0648\u0632 \u062F\u0648\u0631\u0647",
    activityTimedOut: "\u0627\u0633\u062A\u063A\u0631\u0642 \u0648\u0642\u062A\u064B\u0627 \u0637\u0648\u064A\u0644\u064B\u0627",
    activityFailed: "\u0648\u0627\u062C\u0647 \u062E\u0637\u0623\u064B",
    activityCancelled: "\u0642\u0648\u0637\u0639 \u0627\u0644\u062F\u0648\u0631 \u0628\u0631\u0633\u0627\u0644\u0629 \u0623\u062D\u062F\u062B",
    activitySettled: "\u0627\u0646\u062A\u0647\u0649 \u0627\u0644\u062F\u0648\u0631",
    activityCapped: "\u062A\u0648\u0642\u0641 \u0627\u0644\u062F\u0648\u0631 \u0639\u0646\u062F \u0628\u0644\u0648\u063A \u062D\u062F \u0627\u0644\u062C\u0648\u0644\u0627\u062A \u0623\u0648 \u0627\u0644\u0631\u0633\u0627\u0626\u0644",
    activityDelivered: "\u0623\u0648\u0635\u0644 \u0631\u062F\u064B\u0627 \u0645\u062A\u0623\u062E\u0631\u064B\u0627",
    activityHeld: "\u0645\u062A\u0648\u0642\u0641 \u0645\u0624\u0642\u062A\u064B\u0627 \u0628\u0623\u0645\u0631\u0643 \u2014 \u0623\u0634\u0631 \u0625\u0644\u064A\u0647 \u0623\u0648 \u0627\u0637\u0644\u0628 \u0627\u0644\u0627\u0633\u062A\u0626\u0646\u0627\u0641",
    activityStopped: "\u0623\u0648\u0642\u0641 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u2014 \u0627\u0644\u0623\u062F\u0648\u0627\u0631 \u0627\u0644\u0645\u062A\u0628\u0642\u064A\u0629 \u0645\u062A\u0648\u0642\u0641\u0629 \u0645\u0624\u0642\u062A\u064B\u0627"
  }
};

// src/hermes-mirror/plugins/hermes-bots/group-error-locales.ts
var GROUP_CHAT_ERRORS = {
  "en": {
    sendRouteRequired: "Sending to this group chat requires its connection, profile and group chat ID",
    savedMessagesUnreadable: "Saved group chat messages could not be read",
    savedMessageUnreadable: "A saved group chat message could not be read",
    sendNeedsUpdate: "Sending to this group chat needs an updated Desktop; restart Hermes Desktop",
    attachmentTooLarge: (name) => `${name}: too large (max 15MB).`,
    attachmentFallback: "attachment",
    pastedImage: "pasted image"
  },
  "ja": {
    sendRouteRequired: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3078\u306E\u9001\u4FE1\u306B\u306F\u63A5\u7D9A\u3001\u30D7\u30ED\u30D5\u30A1\u30A4\u30EB\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8ID\u304C\u5FC5\u8981\u3067\u3059",
    savedMessagesUnreadable: "\u4FDD\u5B58\u3055\u308C\u305F\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
    savedMessageUnreadable: "\u4FDD\u5B58\u3055\u308C\u305F\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
    sendNeedsUpdate: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3078\u306E\u9001\u4FE1\u306B\u306FDesktop\u306E\u66F4\u65B0\u304C\u5FC5\u8981\u3067\u3059\u3002Hermes Desktop\u3092\u518D\u8D77\u52D5\u3057\u3066\u304F\u3060\u3055\u3044",
    attachmentTooLarge: (name) => `${name}\uFF1A\u30B5\u30A4\u30BA\u304C\u5927\u304D\u3059\u304E\u307E\u3059\uFF08\u6700\u592715MB\uFF09\u3002`,
    attachmentFallback: "\u6DFB\u4ED8\u30D5\u30A1\u30A4\u30EB",
    pastedImage: "\u8CBC\u308A\u4ED8\u3051\u305F\u753B\u50CF"
  },
  "zh": {
    sendRouteRequired: "\u5411\u6B64\u7FA4\u804A\u53D1\u9001\u6D88\u606F\u9700\u8981\u5176\u8FDE\u63A5\u3001\u914D\u7F6E\u6863\u548C\u7FA4\u804A\u6807\u8BC6",
    savedMessagesUnreadable: "\u65E0\u6CD5\u8BFB\u53D6\u5DF2\u4FDD\u5B58\u7684\u7FA4\u804A\u6D88\u606F",
    savedMessageUnreadable: "\u65E0\u6CD5\u8BFB\u53D6\u4E00\u6761\u5DF2\u4FDD\u5B58\u7684\u7FA4\u804A\u6D88\u606F",
    sendNeedsUpdate: "\u7FA4\u804A\u53D1\u9001\u9700\u8981\u65B0\u7248 Desktop\uFF0C\u8BF7\u91CD\u542F Hermes Desktop",
    attachmentTooLarge: (name) => `${name}\uFF1A\u6587\u4EF6\u8FC7\u5927\uFF08\u6700\u5927 15MB\uFF09\u3002`,
    attachmentFallback: "\u9644\u4EF6",
    pastedImage: "\u7C98\u8D34\u7684\u56FE\u7247"
  },
  "zh-hant": {
    sendRouteRequired: "\u5411\u6B64\u7FA4\u7D44\u804A\u5929\u50B3\u9001\u8A0A\u606F\u9700\u8981\u5176\u9023\u7DDA\u3001\u8A2D\u5B9A\u6A94\u548C\u7FA4\u7D44\u804A\u5929\u8B58\u5225\u78BC",
    savedMessagesUnreadable: "\u7121\u6CD5\u8B80\u53D6\u5DF2\u5132\u5B58\u7684\u7FA4\u7D44\u804A\u5929\u8A0A\u606F",
    savedMessageUnreadable: "\u7121\u6CD5\u8B80\u53D6\u4E00\u5247\u5DF2\u5132\u5B58\u7684\u7FA4\u7D44\u804A\u5929\u8A0A\u606F",
    sendNeedsUpdate: "\u7FA4\u7D44\u804A\u5929\u50B3\u9001\u9700\u8981\u65B0\u7248 Desktop\uFF0C\u8ACB\u91CD\u65B0\u555F\u52D5 Hermes Desktop",
    attachmentTooLarge: (name) => `${name}\uFF1A\u6A94\u6848\u904E\u5927\uFF08\u6700\u5927 15MB\uFF09\u3002`,
    attachmentFallback: "\u9644\u4EF6",
    pastedImage: "\u8CBC\u4E0A\u7684\u5716\u7247"
  },
  "fr": {
    sendRouteRequired: "L\u2019envoi dans cette discussion de groupe n\xE9cessite sa connexion, son profil et son identifiant",
    savedMessagesUnreadable: "Impossible de lire les messages enregistr\xE9s de la discussion de groupe",
    savedMessageUnreadable: "Impossible de lire un message enregistr\xE9 de la discussion de groupe",
    sendNeedsUpdate: "L\u2019envoi dans un groupe n\xE9cessite Desktop \xE0 jour ; red\xE9marrez Hermes Desktop",
    attachmentTooLarge: (name) => `${name} : fichier trop volumineux (15 Mo maximum).`,
    attachmentFallback: "pi\xE8ce jointe",
    pastedImage: "image coll\xE9e"
  },
  "de": {
    sendRouteRequired: "Zum Senden an diesen Gruppenchat werden Verbindung, Profil und Gruppenchat-ID ben\xF6tigt",
    savedMessagesUnreadable: "Gespeicherte Gruppenchat-Nachrichten konnten nicht gelesen werden",
    savedMessageUnreadable: "Eine gespeicherte Gruppenchat-Nachricht konnte nicht gelesen werden",
    sendNeedsUpdate: "F\xFCr das Senden an Gruppen wird ein aktuelles Desktop ben\xF6tigt; starte Hermes Desktop neu",
    attachmentTooLarge: (name) => `${name}: zu gro\xDF (max. 15 MB).`,
    attachmentFallback: "Anhang",
    pastedImage: "eingef\xFCgtes Bild"
  },
  "es": {
    sendRouteRequired: "Para enviar a este chat de grupo se necesitan su conexi\xF3n, perfil e identificador",
    savedMessagesUnreadable: "No se pudieron leer los mensajes guardados del chat de grupo",
    savedMessageUnreadable: "No se pudo leer un mensaje guardado del chat de grupo",
    sendNeedsUpdate: "El env\xEDo al grupo necesita una versi\xF3n actualizada de Desktop; reinicia Hermes Desktop",
    attachmentTooLarge: (name) => `${name}: demasiado grande (m\xE1ximo 15 MB).`,
    attachmentFallback: "adjunto",
    pastedImage: "imagen pegada"
  },
  "ru": {
    sendRouteRequired: "\u0414\u043B\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043D\u0443\u0436\u043D\u044B \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435, \u043F\u0440\u043E\u0444\u0438\u043B\u044C \u0438 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430",
    savedMessagesUnreadable: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430",
    savedMessageUnreadable: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430",
    sendNeedsUpdate: "\u0414\u043B\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u0432 \u0433\u0440\u0443\u043F\u043F\u0443 \u043D\u0443\u0436\u043D\u0430 \u043E\u0431\u043D\u043E\u0432\u043B\u0451\u043D\u043D\u0430\u044F \u0432\u0435\u0440\u0441\u0438\u044F Desktop; \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0435 Hermes Desktop",
    attachmentTooLarge: (name) => `${name}: \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u0431\u043E\u043B\u044C\u0448\u043E\u0439 \u0444\u0430\u0439\u043B (\u043C\u0430\u043A\u0441\u0438\u043C\u0443\u043C 15 \u041C\u0411).`,
    attachmentFallback: "\u0432\u043B\u043E\u0436\u0435\u043D\u0438\u0435",
    pastedImage: "\u0432\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u043D\u043E\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435"
  },
  "ar": {
    sendRouteRequired: "\u064A\u062A\u0637\u0644\u0628 \u0627\u0644\u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0648\u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0634\u062E\u0635\u064A \u0648\u0645\u0639\u0631\u0651\u0641 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629",
    savedMessagesUnreadable: "\u062A\u0639\u0630\u0651\u0631 \u0642\u0631\u0627\u0621\u0629 \u0631\u0633\u0627\u0626\u0644 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u0645\u062D\u0641\u0648\u0638\u0629",
    savedMessageUnreadable: "\u062A\u0639\u0630\u0651\u0631 \u0642\u0631\u0627\u0621\u0629 \u0631\u0633\u0627\u0644\u0629 \u0645\u062D\u0641\u0648\u0638\u0629 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629",
    sendNeedsUpdate: "\u064A\u062A\u0637\u0644\u0628 \u0627\u0644\u0625\u0631\u0633\u0627\u0644 \u0644\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0625\u0635\u062F\u0627\u0631\u064B\u0627 \u0645\u062D\u062F\u0651\u062B\u064B\u0627 \u0645\u0646 Desktop\u061B \u0623\u0639\u062F \u062A\u0634\u063A\u064A\u0644 Hermes Desktop",
    attachmentTooLarge: (name) => `${name}: \u062D\u062C\u0645\u0647 \u0643\u0628\u064A\u0631 \u062C\u062F\u064B\u0627 (\u0627\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649 15 \u0645\u064A\u063A\u0627\u0628\u0627\u064A\u062A).`,
    attachmentFallback: "\u0645\u0631\u0641\u0642",
    pastedImage: "\u0635\u0648\u0631\u0629 \u0645\u0644\u0635\u0642\u0629"
  }
};

// src/hermes-mirror/plugins/hermes-bots/group-chat-locales.ts
function russianNoun(count, one, few, many) {
  return count % 10 === 1 && count % 100 !== 11 ? one : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? few : many;
}
function arabicBots(count, dual = "\u0631\u0648\u0628\u0648\u062A\u0627\u0646") {
  return count === 0 ? "\u0644\u0627 \u0631\u0648\u0628\u0648\u062A\u0627\u062A" : count === 1 ? "\u0631\u0648\u0628\u0648\u062A \u0648\u0627\u062D\u062F" : count === 2 ? dual : `${count} ${count % 100 >= 3 && count % 100 <= 10 ? "\u0631\u0648\u0628\u0648\u062A\u0627\u062A" : count % 100 >= 11 ? "\u0631\u0648\u0628\u0648\u062A\u064B\u0627" : "\u0631\u0648\u0628\u0648\u062A"}`;
}
var GROUP_CHAT_LOCALES = {
  en: {
    ...GROUP_CHAT_CHROME["en"],
    ...GROUP_CHAT_ERRORS["en"],
    mentionBot: "Bot in this group chat",
    mentionEveryone: "Everyone in the group chat",
    mentionUser: "You \u2014 the group chat is waiting on a human",
    createDesc: (max) => `Pick 2\u2013${max} bots. Local memberships sync through each bot profile; for bots on other computers, membership is saved in this group chat only.`,
    manageMembersDesc: (max, group) => `Pick 2\u2013${max} bots for \u201C${group}\u201D. The group chat, its history and its member sessions stay as they are.`,
    deleteDesc: (group) => `This removes \u201C${group}\u201D from its bots and clears the shared group chat history. The bots and their individual chats are kept.`,
    memberSizeError: (max) => `A group chat needs between 2 and ${max} bots`,
    manageMembers: "Manage members",
    remoteMemberLocked: "On another gateway \xB7 kept in this group chat",
    memberNameConflict: "This name or handle is already in use in this group chat.",
    memberUnavailable: "No longer available. Uncheck it or wait for it to return to save.",
    memberEditBusy: "Finish or stop the current group chat work before editing members.",
    memberEditFailed: "Couldn\u2019t save the group chat members. Try again.",
    saveMembers: "Save members",
    deleted: (group) => `Deleted group \u201C${group}\u201D`,
    globalCount: (count) => `${count} global group chat${count === 1 ? "" : "s"}`,
    noBots: "No bots in this group chat",
    noBotsMatch: (query) => `No bots match \u201C${query}\u201D`,
    createBotFirst: "No bots yet \u2014 create one first.",
    noSeatableBots: "None of your bots can join a group chat here yet:",
    cannotJoinHere: "These bots can\u2019t join a group chat here:",
    nonePicked: "No bots picked yet",
    unseatableHere: "this gateway doesn\u2019t seat it in group chats \u2014 it isn\u2019t served here, or it\u2019s being retired",
    startInComposer: () => "New group chats start in the group composer.",
    memberAdded: (bot, group) => `${bot} added to \u201C${group}\u201D`,
    memberRemoved: (bot, group) => `${bot} removed from \u201C${group}\u201D`,
    newGroup: "New group\u2026",
    namePlaceholder: "Group name (e.g. Research)",
    created: (group, count) => `\u201C${group}\u201D created with ${count} bot${count === 1 ? "" : "s"}`,
    memberGroups: (groups) => `in ${groups}`,
    createAction: "Create group",
    browserCommentsAdded: (count, group) => `${count} browser comment${count === 1 ? "" : "s"} added to ${group}. Review the new thread draft before sending.`,
    memberCount: (count) => `${count} bot${count === 1 ? "" : "s"}`,
    allHeldStatus: (count) => count === 1 ? "The bot is paused" : `All ${count} bots are paused`,
    availableCount: (available, total) => `${available} of ${total} available`,
    disbandDescPrefix: "This removes the ",
    disbandDescSuffix: (count) => ` grouping from its ${count} bot${count === 1 ? "" : "s"} and clears the shared group chat log. ${count === 1 ? "The bot itself and its per-group sessions are" : "The bots themselves and their per-group sessions are"} kept.`,
    pinGroup: "Pin to top",
    unpinGroup: "Unpin",
    groupPinned: (group) => `${group} pinned to top`,
    groupUnpinned: (group) => `${group} unpinned`
  },
  ja: {
    ...GROUP_CHAT_CHROME["ja"],
    ...GROUP_CHAT_ERRORS["ja"],
    mentionBot: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u30DC\u30C3\u30C8",
    mentionEveryone: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u5168\u54E1",
    mentionUser: "\u3042\u306A\u305F \u2014 \u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u4EBA\u306B\u3088\u308B\u5BFE\u5FDC\u3092\u5F85\u3063\u3066\u3044\u307E\u3059",
    createDesc: (max) => `\u30DC\u30C3\u30C8\u30922\u301C${max}\u4F53\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002\u540C\u3058\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u4E0A\u306E\u30E1\u30F3\u30D0\u30FC\u60C5\u5831\u306F\u5404\u30DC\u30C3\u30C8\u306E\u30D7\u30ED\u30D5\u30A1\u30A4\u30EB\u3092\u901A\u3058\u3066\u540C\u671F\u3055\u308C\u307E\u3059\u3002\u307B\u304B\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30DC\u30C3\u30C8\u306E\u53C2\u52A0\u60C5\u5831\u306F\u3001\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u5185\u3060\u3051\u3067\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    manageMembersDesc: (max, group) => `\u300C${group}\u300D\u306E\u30DC\u30C3\u30C8\u30922\u301C${max}\u4F53\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3001\u5C65\u6B74\u3001\u30E1\u30F3\u30D0\u30FC\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306F\u305D\u306E\u307E\u307E\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    deleteDesc: (group) => `\u300C${group}\u300D\u304B\u3089\u30DC\u30C3\u30C8\u3092\u5916\u3057\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u5171\u6709\u5C65\u6B74\u3092\u6D88\u53BB\u3057\u307E\u3059\u3002\u30DC\u30C3\u30C8\u3068\u500B\u5225\u306E\u30C1\u30E3\u30C3\u30C8\u306F\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    memberSizeError: (max) => `\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F2\u301C${max}\u4F53\u306E\u30DC\u30C3\u30C8\u304C\u5FC5\u8981\u3067\u3059`,
    manageMembers: "\u30E1\u30F3\u30D0\u30FC\u3092\u7BA1\u7406",
    remoteMemberLocked: "\u5225\u306E\u30B2\u30FC\u30C8\u30A6\u30A7\u30A4 \xB7 \u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u6B8B\u308A\u307E\u3059",
    memberNameConflict: "\u3053\u306E\u30DC\u30C3\u30C8\u306E\u540D\u524D\u307E\u305F\u306F\u30CF\u30F3\u30C9\u30EB\u306F\u3001\u3059\u3067\u306B\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3067\u4F7F\u308F\u308C\u3066\u3044\u307E\u3059\u3002",
    memberUnavailable: "\u73FE\u5728\u306F\u5229\u7528\u3067\u304D\u307E\u305B\u3093\u3002\u4FDD\u5B58\u3059\u308B\u306B\u306F\u30C1\u30A7\u30C3\u30AF\u3092\u5916\u3059\u304B\u3001\u5FA9\u5E30\u3092\u5F85\u3063\u3066\u304F\u3060\u3055\u3044\u3002",
    memberEditBusy: "\u30E1\u30F3\u30D0\u30FC\u3092\u7DE8\u96C6\u3059\u308B\u524D\u306B\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3067\u9032\u884C\u4E2D\u306E\u4F5C\u696D\u3092\u5B8C\u4E86\u3059\u308B\u304B\u505C\u6B62\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    memberEditFailed: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u30E1\u30F3\u30D0\u30FC\u3092\u4FDD\u5B58\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
    saveMembers: "\u30E1\u30F3\u30D0\u30FC\u3092\u4FDD\u5B58",
    deleted: (group) => `\u30B0\u30EB\u30FC\u30D7\u300C${group}\u300D\u3092\u524A\u9664\u3057\u307E\u3057\u305F`,
    globalCount: (count) => `\u5168\u4F53\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8${count}\u4EF6`,
    noBots: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F\u30DC\u30C3\u30C8\u304C\u3044\u307E\u305B\u3093",
    noBotsMatch: (query) => `\u300C${query}\u300D\u306B\u4E00\u81F4\u3059\u308B\u30DC\u30C3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093`,
    createBotFirst: "\u307E\u3060\u30DC\u30C3\u30C8\u304C\u3044\u307E\u305B\u3093\u3002\u307E\u305A\u4F5C\u6210\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    noSeatableBots: "\u3053\u3053\u3067\u306F\u307E\u3060\u3069\u306E\u30DC\u30C3\u30C8\u3082\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3067\u304D\u307E\u305B\u3093\uFF1A",
    cannotJoinHere: "\u3053\u308C\u3089\u306E\u30DC\u30C3\u30C8\u306F\u3053\u3053\u3067\u306F\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3067\u304D\u307E\u305B\u3093\uFF1A",
    nonePicked: "\u307E\u3060\u30DC\u30C3\u30C8\u304C\u9078\u3070\u308C\u3066\u3044\u307E\u305B\u3093",
    unseatableHere: "\u3053\u306E\u30B2\u30FC\u30C8\u30A6\u30A7\u30A4\u306F\u3053\u306E\u30DC\u30C3\u30C8\u3092\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3055\u305B\u307E\u305B\u3093 \u2014 \u3053\u3053\u3067\u63D0\u4F9B\u3055\u308C\u3066\u3044\u306A\u3044\u304B\u3001\u5EC3\u6B62\u4E2D\u3067\u3059",
    startInComposer: () => "\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u30B0\u30EB\u30FC\u30D7\u306E\u5165\u529B\u6B04\u304B\u3089\u59CB\u3081\u307E\u3059\u3002",
    memberAdded: (bot, group) => `${bot}\u3092\u300C${group}\u300D\u306B\u8FFD\u52A0\u3057\u307E\u3057\u305F`,
    memberRemoved: (bot, group) => `${bot}\u3092\u300C${group}\u300D\u304B\u3089\u5916\u3057\u307E\u3057\u305F`,
    newGroup: "\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u2026",
    namePlaceholder: "\u30B0\u30EB\u30FC\u30D7\u540D\uFF08\u4F8B\uFF1A\u30EA\u30B5\u30FC\u30C1\uFF09",
    created: (group, count) => `\u30DC\u30C3\u30C8${count}\u4F53\u3067\u300C${group}\u300D\u3092\u4F5C\u6210\u3057\u307E\u3057\u305F`,
    memberGroups: (groups) => `${groups}\u306B\u53C2\u52A0`,
    createAction: "\u30B0\u30EB\u30FC\u30D7\u3092\u4F5C\u6210",
    browserCommentsAdded: (count, group) => `\u30D6\u30E9\u30A6\u30B6\u30FC\u306E\u30B3\u30E1\u30F3\u30C8${count}\u4EF6\u3092${group}\u306B\u8FFD\u52A0\u3057\u307E\u3057\u305F\u3002\u9001\u4FE1\u524D\u306B\u65B0\u3057\u3044\u30B9\u30EC\u30C3\u30C9\u306E\u4E0B\u66F8\u304D\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044\u3002`,
    memberCount: (count) => `\u30DC\u30C3\u30C8${count}\u4F53`,
    allHeldStatus: (count) => `\u3059\u3079\u3066\u306E\u30DC\u30C3\u30C8\uFF08${count}\u4F53\uFF09\u304C\u4E00\u6642\u505C\u6B62\u4E2D`,
    availableCount: (available, total) => `${total}\u4F53\u4E2D${available}\u4F53\u304C\u5229\u7528\u53EF\u80FD`,
    disbandDescPrefix: "",
    disbandDescSuffix: (count) => `\u304B\u3089\u30DC\u30C3\u30C8${count}\u4F53\u3092\u5916\u3057\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u5171\u6709\u5C65\u6B74\u3092\u6D88\u53BB\u3057\u307E\u3059\u3002\u30DC\u30C3\u30C8\u81EA\u4F53\u3068\u5404\u30B0\u30EB\u30FC\u30D7\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306F\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    pinGroup: "\u5148\u982D\u306B\u30D4\u30F3\u7559\u3081",
    unpinGroup: "\u30D4\u30F3\u7559\u3081\u3092\u89E3\u9664",
    groupPinned: (group) => `${group}\u3092\u5148\u982D\u306B\u30D4\u30F3\u7559\u3081\u3057\u307E\u3057\u305F`,
    groupUnpinned: (group) => `${group}\u306E\u30D4\u30F3\u7559\u3081\u3092\u89E3\u9664\u3057\u307E\u3057\u305F`
  },
  zh: {
    ...GROUP_CHAT_CHROME["zh"],
    ...GROUP_CHAT_ERRORS["zh"],
    mentionBot: "\u6B64\u7FA4\u804A\u4E2D\u7684\u673A\u5668\u4EBA",
    mentionEveryone: "\u7FA4\u804A\u4E2D\u7684\u6240\u6709\u4EBA",
    mentionUser: "\u4F60 \u2014 \u7FA4\u804A\u6B63\u5728\u7B49\u5F85\u4EBA\u5DE5\u56DE\u5E94",
    createDesc: (max) => `\u9009\u62E9 2\u2013${max} \u4E2A\u673A\u5668\u4EBA\u3002\u672C\u673A\u6210\u5458\u5173\u7CFB\u901A\u8FC7\u5404\u673A\u5668\u4EBA\u7684\u914D\u7F6E\u6587\u4EF6\u540C\u6B65\uFF1B\u5176\u4ED6\u7535\u8111\u4E0A\u673A\u5668\u4EBA\u7684\u6210\u5458\u5173\u7CFB\u4EC5\u4FDD\u5B58\u5728\u6B64\u7FA4\u804A\u4E2D\u3002`,
    manageMembersDesc: (max, group) => `\u4E3A\u201C${group}\u201D\u9009\u62E9 2\u2013${max} \u4E2A\u673A\u5668\u4EBA\u3002\u7FA4\u804A\u3001\u5386\u53F2\u8BB0\u5F55\u548C\u6210\u5458\u4F1A\u8BDD\u5747\u4FDD\u6301\u4E0D\u53D8\u3002`,
    deleteDesc: (group) => `\u8FD9\u5C06\u628A\u673A\u5668\u4EBA\u79FB\u51FA\u201C${group}\u201D\u5E76\u6E05\u9664\u7FA4\u804A\u7684\u5171\u4EAB\u5386\u53F2\u8BB0\u5F55\u3002\u673A\u5668\u4EBA\u53CA\u5176\u5355\u72EC\u804A\u5929\u4F1A\u4FDD\u7559\u3002`,
    memberSizeError: (max) => `\u7FA4\u804A\u9700\u8981 2 \u5230 ${max} \u4E2A\u673A\u5668\u4EBA`,
    manageMembers: "\u7BA1\u7406\u6210\u5458",
    remoteMemberLocked: "\u4F4D\u4E8E\u5176\u4ED6\u7F51\u5173 \xB7 \u4FDD\u7559\u5728\u6B64\u7FA4\u804A",
    memberNameConflict: "\u6B64\u673A\u5668\u4EBA\u7684\u540D\u79F0\u6216\u7528\u6237\u540D\u5DF2\u5728\u6B64\u7FA4\u804A\u4E2D\u4F7F\u7528\u3002",
    memberUnavailable: "\u5DF2\u4E0D\u53EF\u7528\u3002\u53D6\u6D88\u52FE\u9009\u6216\u7B49\u5F85\u5176\u6062\u590D\u540E\u624D\u80FD\u4FDD\u5B58\u3002",
    memberEditBusy: "\u8BF7\u5148\u5B8C\u6210\u6216\u505C\u6B62\u7FA4\u804A\u4E2D\u6B63\u5728\u8FDB\u884C\u7684\u5DE5\u4F5C\uFF0C\u518D\u7F16\u8F91\u6210\u5458\u3002",
    memberEditFailed: "\u65E0\u6CD5\u4FDD\u5B58\u7FA4\u804A\u6210\u5458\u3002\u8BF7\u91CD\u8BD5\u3002",
    saveMembers: "\u4FDD\u5B58\u6210\u5458",
    deleted: (group) => `\u5DF2\u5220\u9664\u7FA4\u7EC4\u201C${group}\u201D`,
    globalCount: (count) => `${count} \u4E2A\u5168\u5C40\u7FA4\u804A`,
    noBots: "\u6B64\u7FA4\u804A\u4E2D\u6CA1\u6709\u673A\u5668\u4EBA",
    noBotsMatch: (query) => `\u6CA1\u6709\u5339\u914D\u201C${query}\u201D\u7684\u673A\u5668\u4EBA`,
    createBotFirst: "\u8FD8\u6CA1\u6709\u673A\u5668\u4EBA\uFF0C\u8BF7\u5148\u521B\u5EFA\u4E00\u4E2A\u3002",
    noSeatableBots: "\u8FD9\u91CC\u8FD8\u6CA1\u6709\u53EF\u52A0\u5165\u7FA4\u804A\u7684\u673A\u5668\u4EBA\uFF1A",
    cannotJoinHere: "\u8FD9\u4E9B\u673A\u5668\u4EBA\u65E0\u6CD5\u5728\u6B64\u52A0\u5165\u7FA4\u804A\uFF1A",
    nonePicked: "\u5C1A\u672A\u9009\u62E9\u673A\u5668\u4EBA",
    unseatableHere: "\u6B64\u7F51\u5173\u4E0D\u4F1A\u8BA9\u5B83\u52A0\u5165\u7FA4\u804A\u2014\u2014\u5B83\u4E0D\u5728\u6B64\u5904\u63D0\u4F9B\uFF0C\u6216\u6B63\u5728\u505C\u7528",
    startInComposer: () => "\u8BF7\u5728\u7FA4\u7EC4\u6D88\u606F\u8F93\u5165\u6846\u4E2D\u5F00\u59CB\u65B0\u7FA4\u804A\u3002",
    memberAdded: (bot, group) => `\u5DF2\u5C06 ${bot} \u52A0\u5165\u201C${group}\u201D`,
    memberRemoved: (bot, group) => `\u5DF2\u5C06 ${bot} \u79FB\u51FA\u201C${group}\u201D`,
    newGroup: "\u65B0\u5EFA\u7FA4\u7EC4\u2026",
    namePlaceholder: "\u7FA4\u7EC4\u540D\u79F0\uFF08\u4F8B\u5982\uFF1A\u7814\u7A76\uFF09",
    created: (group, count) => `\u5DF2\u521B\u5EFA\u201C${group}\u201D\uFF0C\u5305\u542B ${count} \u4E2A\u673A\u5668\u4EBA`,
    memberGroups: (groups) => `\u6240\u5728\u7FA4\u7EC4\uFF1A${groups}`,
    createAction: "\u521B\u5EFA\u7FA4\u7EC4",
    browserCommentsAdded: (count, group) => `\u5DF2\u5C06 ${count} \u6761\u6D4F\u89C8\u5668\u8BC4\u8BBA\u6DFB\u52A0\u5230 ${group}\u3002\u53D1\u9001\u524D\u8BF7\u68C0\u67E5\u65B0\u8BDD\u9898\u8349\u7A3F\u3002`,
    memberCount: (count) => `${count} \u4E2A\u673A\u5668\u4EBA`,
    allHeldStatus: (count) => `\u5168\u90E8 ${count} \u4E2A\u673A\u5668\u4EBA\u5DF2\u6682\u505C`,
    availableCount: (available, total) => `${total} \u4E2A\u4E2D ${available} \u4E2A\u53EF\u7528`,
    disbandDescPrefix: "",
    disbandDescSuffix: (count) => ` \u7684\u5206\u7EC4\u5C06\u4ECE ${count} \u4E2A\u673A\u5668\u4EBA\u4E2D\u79FB\u9664\uFF0C\u5E76\u6E05\u7A7A\u5171\u4EAB\u7FA4\u804A\u65E5\u5FD7\u3002\u673A\u5668\u4EBA\u672C\u8EAB\u53CA\u5176\u5404\u7FA4\u7EC4\u4F1A\u8BDD\u90FD\u4F1A\u4FDD\u7559\u3002`,
    pinGroup: "\u7F6E\u9876",
    unpinGroup: "\u53D6\u6D88\u7F6E\u9876",
    groupPinned: (group) => `\u5DF2\u5C06 ${group} \u7F6E\u9876`,
    groupUnpinned: (group) => `\u5DF2\u53D6\u6D88\u7F6E\u9876 ${group}`
  },
  "zh-hant": {
    ...GROUP_CHAT_CHROME["zh-hant"],
    ...GROUP_CHAT_ERRORS["zh-hant"],
    mentionBot: "\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u7684\u6A5F\u5668\u4EBA",
    mentionEveryone: "\u7FA4\u7D44\u804A\u5929\u4E2D\u7684\u6240\u6709\u4EBA",
    mentionUser: "\u4F60 \u2014 \u7FA4\u7D44\u804A\u5929\u6B63\u5728\u7B49\u5F85\u4EBA\u5DE5\u56DE\u61C9",
    createDesc: (max) => `\u9078\u64C7 2\u2013${max} \u500B\u6A5F\u5668\u4EBA\u3002\u672C\u6A5F\u6210\u54E1\u95DC\u4FC2\u900F\u904E\u5404\u6A5F\u5668\u4EBA\u7684\u8A2D\u5B9A\u6A94\u540C\u6B65\uFF1B\u5176\u4ED6\u96FB\u8166\u4E0A\u6A5F\u5668\u4EBA\u7684\u6210\u54E1\u95DC\u4FC2\u50C5\u4FDD\u5B58\u5728\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u3002`,
    manageMembersDesc: (max, group) => `\u70BA\u300C${group}\u300D\u9078\u64C7 2\u2013${max} \u500B\u6A5F\u5668\u4EBA\u3002\u7FA4\u7D44\u804A\u5929\u3001\u6B77\u53F2\u8A18\u9304\u548C\u6210\u54E1\u5DE5\u4F5C\u968E\u6BB5\u5747\u4FDD\u6301\u4E0D\u8B8A\u3002`,
    deleteDesc: (group) => `\u9019\u6703\u5C07\u6A5F\u5668\u4EBA\u79FB\u51FA\u300C${group}\u300D\u4E26\u6E05\u9664\u7FA4\u7D44\u804A\u5929\u7684\u5171\u7528\u6B77\u53F2\u8A18\u9304\u3002\u6A5F\u5668\u4EBA\u53CA\u5176\u500B\u5225\u804A\u5929\u6703\u4FDD\u7559\u3002`,
    memberSizeError: (max) => `\u7FA4\u7D44\u804A\u5929\u9700\u8981 2 \u5230 ${max} \u500B\u6A5F\u5668\u4EBA`,
    manageMembers: "\u7BA1\u7406\u6210\u54E1",
    remoteMemberLocked: "\u4F4D\u65BC\u5176\u4ED6\u9598\u9053 \xB7 \u4FDD\u7559\u5728\u6B64\u804A\u5929\u5BA4",
    memberNameConflict: "\u6B64\u6A5F\u5668\u4EBA\u7684\u540D\u7A31\u6216\u4F7F\u7528\u8005\u540D\u7A31\u5DF2\u5728\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u4F7F\u7528\u3002",
    memberUnavailable: "\u5DF2\u7121\u6CD5\u4F7F\u7528\u3002\u8ACB\u53D6\u6D88\u52FE\u9078\u6216\u7B49\u5F85\u5176\u6062\u5FA9\u5F8C\u518D\u5132\u5B58\u3002",
    memberEditBusy: "\u8ACB\u5148\u5B8C\u6210\u6216\u505C\u6B62\u7FA4\u7D44\u804A\u5929\u4E2D\u6B63\u5728\u9032\u884C\u7684\u5DE5\u4F5C\uFF0C\u518D\u7DE8\u8F2F\u6210\u54E1\u3002",
    memberEditFailed: "\u7121\u6CD5\u5132\u5B58\u7FA4\u7D44\u804A\u5929\u6210\u54E1\u3002\u8ACB\u91CD\u8A66\u3002",
    saveMembers: "\u5132\u5B58\u6210\u54E1",
    deleted: (group) => `\u5DF2\u522A\u9664\u7FA4\u7D44\u300C${group}\u300D`,
    globalCount: (count) => `${count} \u500B\u5168\u57DF\u7FA4\u7D44\u804A\u5929`,
    noBots: "\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u6C92\u6709\u6A5F\u5668\u4EBA",
    noBotsMatch: (query) => `\u6C92\u6709\u7B26\u5408\u300C${query}\u300D\u7684\u6A5F\u5668\u4EBA`,
    createBotFirst: "\u9084\u6C92\u6709\u6A5F\u5668\u4EBA\uFF0C\u8ACB\u5148\u5EFA\u7ACB\u4E00\u500B\u3002",
    noSeatableBots: "\u9019\u88E1\u9084\u6C92\u6709\u53EF\u52A0\u5165\u7FA4\u7D44\u804A\u5929\u7684\u6A5F\u5668\u4EBA\uFF1A",
    cannotJoinHere: "\u9019\u4E9B\u6A5F\u5668\u4EBA\u7121\u6CD5\u5728\u6B64\u52A0\u5165\u7FA4\u7D44\u804A\u5929\uFF1A",
    nonePicked: "\u5C1A\u672A\u9078\u64C7\u6A5F\u5668\u4EBA",
    unseatableHere: "\u6B64\u9598\u9053\u4E0D\u6703\u8B93\u5B83\u52A0\u5165\u7FA4\u7D44\u804A\u5929\u2014\u2014\u5B83\u4E0D\u5728\u6B64\u8655\u63D0\u4F9B\uFF0C\u6216\u6B63\u5728\u505C\u7528",
    startInComposer: () => "\u8ACB\u5728\u7FA4\u7D44\u8A0A\u606F\u8F38\u5165\u6846\u4E2D\u958B\u59CB\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u3002",
    memberAdded: (bot, group) => `\u5DF2\u5C07 ${bot} \u52A0\u5165\u300C${group}\u300D`,
    memberRemoved: (bot, group) => `\u5DF2\u5C07 ${bot} \u79FB\u51FA\u300C${group}\u300D`,
    newGroup: "\u65B0\u589E\u7FA4\u7D44\u2026",
    namePlaceholder: "\u7FA4\u7D44\u540D\u7A31\uFF08\u4F8B\u5982\uFF1A\u7814\u7A76\uFF09",
    created: (group, count) => `\u5DF2\u5EFA\u7ACB\u300C${group}\u300D\uFF0C\u5305\u542B ${count} \u500B\u6A5F\u5668\u4EBA`,
    memberGroups: (groups) => `\u6240\u5728\u7FA4\u7D44\uFF1A${groups}`,
    createAction: "\u5EFA\u7ACB\u7FA4\u7D44",
    browserCommentsAdded: (count, group) => `\u5DF2\u5C07 ${count} \u5247\u700F\u89BD\u5668\u7559\u8A00\u52A0\u5165 ${group}\u3002\u50B3\u9001\u524D\u8ACB\u6AA2\u67E5\u65B0\u8A0E\u8AD6\u4E32\u8349\u7A3F\u3002`,
    memberCount: (count) => `${count} \u500B\u6A5F\u5668\u4EBA`,
    allHeldStatus: (count) => `\u5168\u90E8 ${count} \u500B\u6A5F\u5668\u4EBA\u5DF2\u66AB\u505C`,
    availableCount: (available, total) => `${total} \u500B\u4E2D ${available} \u500B\u53EF\u7528`,
    disbandDescPrefix: "",
    disbandDescSuffix: (count) => ` \u7684\u5206\u7D44\u5C07\u5F9E ${count} \u500B\u6A5F\u5668\u4EBA\u4E2D\u79FB\u9664\uFF0C\u4E26\u6E05\u7A7A\u5171\u4EAB\u7FA4\u7D44\u804A\u5929\u65E5\u8A8C\u3002\u6A5F\u5668\u4EBA\u672C\u8EAB\u53CA\u5176\u5404\u7FA4\u7D44\u5DE5\u4F5C\u968E\u6BB5\u90FD\u6703\u4FDD\u7559\u3002`,
    pinGroup: "\u91D8\u9078\u5230\u9802\u7AEF",
    unpinGroup: "\u53D6\u6D88\u91D8\u9078",
    groupPinned: (group) => `\u5DF2\u5C07 ${group} \u91D8\u9078\u5230\u9802\u7AEF`,
    groupUnpinned: (group) => `\u5DF2\u53D6\u6D88\u91D8\u9078 ${group}`
  },
  ar: {
    ...GROUP_CHAT_CHROME["ar"],
    ...GROUP_CHAT_ERRORS["ar"],
    mentionBot: "\u0631\u0648\u0628\u0648\u062A \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647",
    mentionEveryone: "\u0627\u0644\u062C\u0645\u064A\u0639 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629",
    mentionUser: "\u0623\u0646\u062A \u2014 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u062A\u0646\u062A\u0638\u0631 \u0631\u062F\u064B\u0627 \u0645\u0646 \u0634\u062E\u0635",
    createDesc: (max) => `\u0627\u062E\u062A\u0631 \u0645\u0627 \u0628\u064A\u0646 \u0631\u0648\u0628\u0648\u062A\u064A\u0646 \u0648${arabicBots(max, "\u0631\u0648\u0628\u0648\u062A\u064A\u0646")}. \u062A\u064F\u0632\u0627\u0645\u064E\u0646 \u0627\u0644\u0639\u0636\u0648\u064A\u0627\u062A \u0627\u0644\u0645\u062D\u0644\u064A\u0629 \u0639\u0628\u0631 \u0645\u0644\u0641 \u062A\u0639\u0631\u064A\u0641 \u0643\u0644 \u0631\u0648\u0628\u0648\u062A\u061B \u0623\u0645\u0627 \u0639\u0636\u0648\u064A\u0629 \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0639\u0644\u0649 \u0623\u062C\u0647\u0632\u0629 \u0623\u062E\u0631\u0649 \u0641\u062A\u064F\u062D\u0641\u0638 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0641\u0642\u0637.`,
    manageMembersDesc: (max, group) => `\u0627\u062E\u062A\u0631 \u0645\u0627 \u0628\u064A\u0646 \u0631\u0648\u0628\u0648\u062A\u064A\u0646 \u0648${arabicBots(max, "\u0631\u0648\u0628\u0648\u062A\u064A\u0646")} \u0644\u0640 \xAB${group}\xBB. \u062A\u0628\u0642\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0648\u0633\u062C\u0644\u0647\u0627 \u0648\u062C\u0644\u0633\u0627\u062A \u0623\u0639\u0636\u0627\u0626\u0647\u0627 \u0643\u0645\u0627 \u0647\u064A.`,
    deleteDesc: (group) => `\u064A\u0624\u062F\u064A \u0647\u0630\u0627 \u0625\u0644\u0649 \u0625\u0632\u0627\u0644\u0629 \xAB${group}\xBB \u0645\u0646 \u0631\u0648\u0628\u0648\u062A\u0627\u062A\u0647\u0627 \u0648\u0645\u0633\u062D \u0627\u0644\u0633\u062C\u0644 \u0627\u0644\u0645\u0634\u062A\u0631\u0643 \u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. \u062A\u0628\u0642\u0649 \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0648\u0645\u062D\u0627\u062F\u062B\u0627\u062A\u0647\u0627 \u0627\u0644\u0641\u0631\u062F\u064A\u0629 \u0645\u062D\u0641\u0648\u0638\u0629.`,
    memberSizeError: (max) => `\u062A\u062D\u062A\u0627\u062C \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0625\u0644\u0649 \u0645\u0627 \u0628\u064A\u0646 \u0631\u0648\u0628\u0648\u062A\u064A\u0646 \u0648${arabicBots(max, "\u0631\u0648\u0628\u0648\u062A\u064A\u0646")}`,
    manageMembers: "\u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u0623\u0639\u0636\u0627\u0621",
    remoteMemberLocked: "\u0639\u0644\u0649 \u0628\u0648\u0627\u0628\u0629 \u0623\u062E\u0631\u0649 \xB7 \u064A\u0628\u0642\u0649 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629",
    memberNameConflict: "\u0627\u0633\u0645 \u0647\u0630\u0627 \u0627\u0644\u0631\u0648\u0628\u0648\u062A \u0623\u0648 \u0645\u0639\u0631\u0651\u0641\u0647 \u0645\u0633\u062A\u062E\u062F\u0645 \u0628\u0627\u0644\u0641\u0639\u0644 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629.",
    memberUnavailable: "\u0644\u0645 \u064A\u0639\u062F \u0645\u062A\u0627\u062D\u064B\u0627. \u0623\u0644\u063A\u0650 \u062A\u062D\u062F\u064A\u062F\u0647 \u0623\u0648 \u0627\u0646\u062A\u0638\u0631 \u0639\u0648\u062F\u062A\u0647 \u0644\u0644\u062D\u0641\u0638.",
    memberEditBusy: "\u0623\u0643\u0645\u0644 \u0627\u0644\u0639\u0645\u0644 \u0627\u0644\u062D\u0627\u0644\u064A \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0623\u0648 \u0623\u0648\u0642\u0641\u0647 \u0642\u0628\u0644 \u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u0623\u0639\u0636\u0627\u0621.",
    memberEditFailed: "\u062A\u0639\u0630\u0651\u0631 \u062D\u0641\u0638 \u0623\u0639\u0636\u0627\u0621 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. \u062D\u0627\u0648\u0644 \u0645\u062C\u062F\u062F\u064B\u0627.",
    saveMembers: "\u062D\u0641\u0638 \u0627\u0644\u0623\u0639\u0636\u0627\u0621",
    deleted: (group) => `\u062D\u064F\u0630\u0641\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \xAB${group}\xBB`,
    globalCount: (count) => `\u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0627\u0644\u0639\u0627\u0645\u0629: ${count}`,
    noBots: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647",
    noBotsMatch: (query) => `\u0644\u0627 \u062A\u0648\u062C\u062F \u0631\u0648\u0628\u0648\u062A\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \xAB${query}\xBB`,
    createBotFirst: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0628\u0639\u062F \u2014 \u0623\u0646\u0634\u0626 \u0648\u0627\u062D\u062F\u064B\u0627 \u0623\u0648\u0644\u064B\u0627.",
    noSeatableBots: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0644\u0623\u064A \u0645\u0646 \u0631\u0648\u0628\u0648\u062A\u0627\u062A\u0643 \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0646\u0627 \u0628\u0639\u062F:",
    cannotJoinHere: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0644\u0647\u0630\u0647 \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0646\u0627:",
    nonePicked: "\u0644\u0645 \u064A\u062A\u0645 \u0627\u062E\u062A\u064A\u0627\u0631 \u0623\u064A \u0631\u0648\u0628\u0648\u062A \u0628\u0639\u062F",
    unseatableHere: "\u0644\u0627 \u062A\u0636\u0645\u0651\u0647 \u0647\u0630\u0647 \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u2014 \u0641\u0647\u0648 \u063A\u064A\u0631 \u0645\u064F\u0642\u062F\u064E\u0651\u0645 \u0647\u0646\u0627 \u0623\u0648 \u0642\u064A\u062F \u0627\u0644\u0625\u064A\u0642\u0627\u0641",
    startInComposer: () => "\u0627\u0628\u062F\u0623 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0627\u0644\u062C\u062F\u064A\u062F\u0629 \u0645\u0646 \u0645\u0631\u0628\u0639 \u0643\u062A\u0627\u0628\u0629 \u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629.",
    memberAdded: (bot, group) => `\u0623\u064F\u0636\u064A\u0641 ${bot} \u0625\u0644\u0649 \xAB${group}\xBB`,
    memberRemoved: (bot, group) => `\u0623\u064F\u0632\u064A\u0644 ${bot} \u0645\u0646 \xAB${group}\xBB`,
    newGroup: "\u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629\u2026",
    namePlaceholder: "\u0627\u0633\u0645 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 (\u0645\u062B\u0644\u064B\u0627: \u0627\u0644\u0628\u062D\u062B)",
    created: (group, count) => `\u0623\u064F\u0646\u0634\u0626\u062A \xAB${group}\xBB. \u0639\u062F\u062F \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u062A: ${count}`,
    memberGroups: (groups) => `\u0641\u064A ${groups}`,
    createAction: "\u0625\u0646\u0634\u0627\u0621 \u0645\u062C\u0645\u0648\u0639\u0629",
    browserCommentsAdded: (count, group) => `\u0623\u064F\u0636\u064A\u0641\u062A \u062A\u0639\u0644\u064A\u0642\u0627\u062A \u0627\u0644\u0645\u062A\u0635\u0641\u062D \u0625\u0644\u0649 ${group} (\u0627\u0644\u0639\u062F\u062F: ${count}). \u0631\u0627\u062C\u0639 \u0645\u0633\u0648\u062F\u0629 \u0633\u0644\u0633\u0644\u0629 \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u062C\u062F\u064A\u062F\u0629 \u0642\u0628\u0644 \u0627\u0644\u0625\u0631\u0633\u0627\u0644.`,
    memberCount: (count) => arabicBots(count),
    allHeldStatus: (count) => count === 0 ? "\u0644\u0627 \u062A\u0648\u062C\u062F \u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0644\u0625\u064A\u0642\u0627\u0641\u0647\u0627 \u0645\u0624\u0642\u062A\u064B\u0627" : count === 1 ? "\u0627\u0644\u0631\u0648\u0628\u0648\u062A \u0645\u062A\u0648\u0642\u0641 \u0645\u0624\u0642\u062A\u064B\u0627" : count === 2 ? "\u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u0646 \u0645\u062A\u0648\u0642\u0641\u0627\u0646 \u0645\u0624\u0642\u062A\u064B\u0627" : `\u062C\u0645\u064A\u0639 \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0645\u062A\u0648\u0642\u0641\u0629 \u0645\u0624\u0642\u062A\u064B\u0627 (${count})`,
    availableCount: (available, total) => `\u0627\u0644\u0645\u062A\u0627\u062D: ${available} \u0645\u0646 ${total}`,
    disbandDescPrefix: "\u064A\u0624\u062F\u064A \u0647\u0630\u0627 \u0625\u0644\u0649 \u0625\u0632\u0627\u0644\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 ",
    disbandDescSuffix: (count) => ` \u0645\u0646 \u0623\u0639\u0636\u0627\u0626\u0647\u0627 (${arabicBots(count, "\u0631\u0648\u0628\u0648\u062A\u064A\u0646")}) \u0648\u0645\u0633\u062D \u0627\u0644\u0633\u062C\u0644 \u0627\u0644\u0645\u0634\u062A\u0631\u0643 \u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. ${count === 1 ? "\u064A\u0628\u0642\u0649 \u0627\u0644\u0631\u0648\u0628\u0648\u062A \u0646\u0641\u0633\u0647 \u0648\u062C\u0644\u0633\u0627\u062A\u0647 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062D\u0641\u0648\u0638\u0629." : count === 2 ? "\u064A\u0628\u0642\u0649 \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u0646 \u0648\u062C\u0644\u0633\u0627\u062A\u0647\u0645\u0627 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062D\u0641\u0648\u0638\u0629." : "\u062A\u0628\u0642\u0649 \u0627\u0644\u0631\u0648\u0628\u0648\u062A\u0627\u062A \u0646\u0641\u0633\u0647\u0627 \u0648\u062C\u0644\u0633\u0627\u062A\u0647\u0627 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062D\u0641\u0648\u0638\u0629."}`,
    pinGroup: "\u062A\u062B\u0628\u064A\u062A \u0641\u064A \u0627\u0644\u0623\u0639\u0644\u0649",
    unpinGroup: "\u0625\u0644\u063A\u0627\u0621 \u0627\u0644\u062A\u062B\u0628\u064A\u062A",
    groupPinned: (group) => `\u062A\u0645 \u062A\u062B\u0628\u064A\u062A ${group} \u0641\u064A \u0627\u0644\u0623\u0639\u0644\u0649`,
    groupUnpinned: (group) => `\u062A\u0645 \u0625\u0644\u063A\u0627\u0621 \u062A\u062B\u0628\u064A\u062A ${group}`
  },
  ru: {
    ...GROUP_CHAT_CHROME["ru"],
    ...GROUP_CHAT_ERRORS["ru"],
    mentionBot: "\u0411\u043E\u0442 \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435",
    mentionEveryone: "\u0412\u0441\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430",
    mentionUser: "\u0412\u044B \u2014 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u0436\u0434\u0451\u0442 \u043E\u0442\u0432\u0435\u0442\u0430 \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0430",
    createDesc: (max) => `\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442 2 \u0434\u043E ${max} \u0431\u043E\u0442\u043E\u0432. \u041B\u043E\u043A\u0430\u043B\u044C\u043D\u043E\u0435 \u0447\u043B\u0435\u043D\u0441\u0442\u0432\u043E \u0441\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u0443\u0435\u0442\u0441\u044F \u0447\u0435\u0440\u0435\u0437 \u043F\u0440\u043E\u0444\u0438\u043B\u044C \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0431\u043E\u0442\u0430; \u0434\u043B\u044F \u0431\u043E\u0442\u043E\u0432 \u0441 \u0434\u0440\u0443\u0433\u0438\u0445 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u043E\u0432 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u043E\u0431 \u0443\u0447\u0430\u0441\u0442\u0438\u0438 \u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435.`,
    manageMembersDesc: (max, group) => `\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442 2 \u0434\u043E ${max} \u0431\u043E\u0442\u043E\u0432 \u0434\u043B\u044F \xAB${group}\xBB. \u0413\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442, \u0435\u0433\u043E \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0438 \u0441\u0435\u0430\u043D\u0441\u044B \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F.`,
    deleteDesc: (group) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u0430 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0433\u0440\u0443\u043F\u043F \u0435\u0451 \u0431\u043E\u0442\u043E\u0432, \u0430 \u043E\u0431\u0449\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430 \u0431\u0443\u0434\u0435\u0442 \u043E\u0447\u0438\u0449\u0435\u043D\u0430. \u0411\u043E\u0442\u044B \u0438 \u0438\u0445 \u043B\u0438\u0447\u043D\u044B\u0435 \u0447\u0430\u0442\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F.`,
    memberSizeError: (max) => `\u0414\u043B\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430 \u043D\u0443\u0436\u043D\u043E \u043E\u0442 2 \u0434\u043E ${max} \u0431\u043E\u0442\u043E\u0432`,
    manageMembers: "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C\u0438",
    remoteMemberLocked: "\u041D\u0430 \u0434\u0440\u0443\u0433\u043E\u043C \u0448\u043B\u044E\u0437\u0435 \xB7 \u043E\u0441\u0442\u0430\u0451\u0442\u0441\u044F \u0432 \u0447\u0430\u0442\u0435",
    memberNameConflict: "\u0418\u043C\u044F \u0438\u043B\u0438 \u043F\u0441\u0435\u0432\u0434\u043E\u043D\u0438\u043C \u044D\u0442\u043E\u0433\u043E \u0431\u043E\u0442\u0430 \u0443\u0436\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442\u0441\u044F \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435.",
    memberUnavailable: "\u0411\u043E\u043B\u044C\u0448\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u0421\u043D\u0438\u043C\u0438\u0442\u0435 \u043E\u0442\u043C\u0435\u0442\u043A\u0443 \u0438\u043B\u0438 \u0434\u043E\u0436\u0434\u0438\u0442\u0435\u0441\u044C \u0435\u0433\u043E \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u0438\u044F, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C.",
    memberEditBusy: "\u041F\u0440\u0435\u0436\u0434\u0435 \u0447\u0435\u043C \u043C\u0435\u043D\u044F\u0442\u044C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432, \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u0435 \u0438\u043B\u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u0442\u0435\u043A\u0443\u0449\u0443\u044E \u0440\u0430\u0431\u043E\u0442\u0443 \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435.",
    memberEditFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0435\u0449\u0451 \u0440\u0430\u0437.",
    saveMembers: "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
    deleted: (group) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u0443\u0434\u0430\u043B\u0435\u043D\u0430`,
    globalCount: (count) => `${count} ${russianNoun(count, "\u043E\u0431\u0449\u0438\u0439 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442", "\u043E\u0431\u0449\u0438\u0445 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u0430", "\u043E\u0431\u0449\u0438\u0445 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432")}`,
    noBots: "\u0412 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435 \u043D\u0435\u0442 \u0431\u043E\u0442\u043E\u0432",
    noBotsMatch: (query) => `\u041D\u0435\u0442 \u0431\u043E\u0442\u043E\u0432 \u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \xAB${query}\xBB`,
    createBotFirst: "\u0411\u043E\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u2014 \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0431\u043E\u0442\u0430.",
    noSeatableBots: "\u041F\u043E\u043A\u0430 \u043D\u0438 \u043E\u0434\u0438\u043D \u0432\u0430\u0448 \u0431\u043E\u0442 \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043A \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C\u0443 \u0447\u0430\u0442\u0443 \u0437\u0434\u0435\u0441\u044C:",
    cannotJoinHere: "\u042D\u0442\u0438 \u0431\u043E\u0442\u044B \u043D\u0435 \u043C\u043E\u0433\u0443\u0442 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043A \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C\u0443 \u0447\u0430\u0442\u0443 \u0437\u0434\u0435\u0441\u044C:",
    nonePicked: "\u0411\u043E\u0442\u044B \u0435\u0449\u0451 \u043D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u044B",
    unseatableHere: "\u044D\u0442\u043E\u0442 \u0448\u043B\u044E\u0437 \u043D\u0435 \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0435\u0442 \u0435\u0433\u043E \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0435 \u0447\u0430\u0442\u044B \u2014 \u043E\u043D \u0437\u0434\u0435\u0441\u044C \u043D\u0435 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0438\u043B\u0438 \u0432\u044B\u0432\u043E\u0434\u0438\u0442\u0441\u044F \u0438\u0437 \u0440\u0430\u0431\u043E\u0442\u044B",
    startInComposer: () => "\u041D\u0430\u0447\u0438\u043D\u0430\u0439\u0442\u0435 \u043D\u043E\u0432\u044B\u0435 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0435 \u0447\u0430\u0442\u044B \u0432 \u043F\u043E\u043B\u0435 \u0432\u0432\u043E\u0434\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u0433\u0440\u0443\u043F\u043F\u044B.",
    memberAdded: (bot, group) => `${bot} \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D \u0432 \xAB${group}\xBB`,
    memberRemoved: (bot, group) => `${bot} \u0443\u0434\u0430\u043B\u0451\u043D \u0438\u0437 \xAB${group}\xBB`,
    newGroup: "\u041D\u043E\u0432\u0430\u044F \u0433\u0440\u0443\u043F\u043F\u0430\u2026",
    namePlaceholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0433\u0440\u0443\u043F\u043F\u044B (\u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u0418\u0441\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u043D\u0438\u044F)",
    created: (group, count) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u0441\u043E\u0437\u0434\u0430\u043D\u0430. \u0412 \u043D\u0435\u0439 ${count} ${russianNoun(count, "\u0431\u043E\u0442", "\u0431\u043E\u0442\u0430", "\u0431\u043E\u0442\u043E\u0432")}.`,
    memberGroups: (groups) => `\u0432 ${groups}`,
    createAction: "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u0443",
    browserCommentsAdded: (count, group) => `\u0412 \xAB${group}\xBB \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u044B \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u0438\u0437 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430: ${count}. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u043D\u043E\u0432\u043E\u0439 \u0432\u0435\u0442\u043A\u0438 \u043F\u0435\u0440\u0435\u0434 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u043E\u0439.`,
    memberCount: (count) => `${count} ${russianNoun(count, "\u0431\u043E\u0442", "\u0431\u043E\u0442\u0430", "\u0431\u043E\u0442\u043E\u0432")}`,
    allHeldStatus: (count) => count === 1 ? "\u0411\u043E\u0442 \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D" : `\u0412\u0441\u0435 \u0431\u043E\u0442\u044B \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B (${count})`,
    availableCount: (available, total) => `\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u043E: ${available} \u0438\u0437 ${total}`,
    disbandDescPrefix: "\u0413\u0440\u0443\u043F\u043F\u0430 ",
    disbandDescSuffix: (count) => ` \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u0430 \u0443 ${count} ${russianNoun(count, "\u0431\u043E\u0442\u0430", "\u0431\u043E\u0442\u043E\u0432", "\u0431\u043E\u0442\u043E\u0432")}, \u0430 \u043E\u0431\u0449\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430 \u0431\u0443\u0434\u0435\u0442 \u043E\u0447\u0438\u0449\u0435\u043D\u0430. ${count === 1 ? "\u0421\u0430\u043C \u0431\u043E\u0442 \u0438 \u0435\u0433\u043E \u0441\u0435\u0430\u043D\u0441\u044B" : "\u0421\u0430\u043C\u0438 \u0431\u043E\u0442\u044B \u0438 \u0438\u0445 \u0441\u0435\u0430\u043D\u0441\u044B"} \u0432 \u0433\u0440\u0443\u043F\u043F\u0430\u0445 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F.`,
    pinGroup: "\u0417\u0430\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u043D\u0430\u0432\u0435\u0440\u0445\u0443",
    unpinGroup: "\u041E\u0442\u043A\u0440\u0435\u043F\u0438\u0442\u044C",
    groupPinned: (group) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u0437\u0430\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u0430 \u043D\u0430\u0432\u0435\u0440\u0445\u0443`,
    groupUnpinned: (group) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u043E\u0442\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u0430`
  },
  fr: {
    ...GROUP_CHAT_CHROME["fr"],
    ...GROUP_CHAT_ERRORS["fr"],
    mentionBot: "Bot de cette discussion de groupe",
    mentionEveryone: "Tous les membres de la discussion de groupe",
    mentionUser: "Vous \u2014 la discussion de groupe attend une intervention humaine",
    createDesc: (max) => `Choisissez de 2 \xE0 ${max} bots. Les appartenances locales se synchronisent via le profil de chaque bot ; pour les bots sur d\u2019autres ordinateurs, l\u2019appartenance n\u2019est enregistr\xE9e que dans cette discussion de groupe.`,
    manageMembersDesc: (max, group) => `Choisissez de 2 \xE0 ${max} bots pour \xAB ${group} \xBB. La discussion de groupe, son historique et les sessions de ses membres sont conserv\xE9s.`,
    deleteDesc: (group) => `Ceci retire \xAB ${group} \xBB des groupes de ses bots et efface l\u2019historique partag\xE9 de la discussion de groupe. Les bots et leurs discussions individuelles sont conserv\xE9s.`,
    memberSizeError: (max) => `Une discussion de groupe n\xE9cessite de 2 \xE0 ${max} bots`,
    manageMembers: "G\xE9rer les membres",
    remoteMemberLocked: "Sur une autre passerelle \xB7 reste dans le groupe",
    memberNameConflict: "Le nom ou l\u2019identifiant de ce bot est d\xE9j\xE0 utilis\xE9 dans la discussion de groupe.",
    memberUnavailable: "N\u2019est plus disponible. D\xE9cochez-le ou attendez son retour pour enregistrer.",
    memberEditBusy: "Terminez ou arr\xEAtez les t\xE2ches en cours dans la discussion de groupe avant de modifier ses membres.",
    memberEditFailed: "Impossible d\u2019enregistrer les membres de la discussion de groupe. R\xE9essayez.",
    saveMembers: "Enregistrer les membres",
    deleted: (group) => `Groupe \xAB ${group} \xBB supprim\xE9`,
    globalCount: (count) => `${count} discussion${count > 1 ? "s" : ""} de groupe globale${count > 1 ? "s" : ""}`,
    noBots: "Aucun bot dans cette discussion de groupe",
    noBotsMatch: (query) => `Aucun bot ne correspond \xE0 \xAB ${query} \xBB`,
    createBotFirst: "Aucun bot pour le moment \u2014 cr\xE9ez-en un d\u2019abord.",
    noSeatableBots: "Aucun de vos bots ne peut encore rejoindre une discussion de groupe ici :",
    cannotJoinHere: "Ces bots ne peuvent pas rejoindre une discussion de groupe ici :",
    nonePicked: "Aucun bot choisi pour l\u2019instant",
    unseatableHere: "cette passerelle ne l\u2019accepte pas dans les discussions de groupe \u2014 il n\u2019est pas servi ici ou il est en cours de retrait",
    startInComposer: () => "Les nouvelles discussions de groupe commencent dans le champ de saisie du groupe.",
    memberAdded: (bot, group) => `${bot} ajout\xE9 \xE0 \xAB ${group} \xBB`,
    memberRemoved: (bot, group) => `${bot} retir\xE9 de \xAB ${group} \xBB`,
    newGroup: "Nouveau groupe\u2026",
    namePlaceholder: "Nom du groupe (par ex. Recherche)",
    created: (group, count) => `\xAB ${group} \xBB cr\xE9\xE9 avec ${count} bot${count > 1 ? "s" : ""}`,
    memberGroups: (groups) => `dans ${groups}`,
    createAction: "Cr\xE9er le groupe",
    browserCommentsAdded: (count, group) => `${count} commentaire${count > 1 ? "s" : ""} du navigateur ajout\xE9${count > 1 ? "s" : ""} \xE0 ${group}. V\xE9rifiez le brouillon du nouveau fil avant l\u2019envoi.`,
    memberCount: (count) => `${count} bot${count > 1 ? "s" : ""}`,
    allHeldStatus: (count) => count === 1 ? "Le bot est en pause" : `Les ${count} bots sont tous en pause`,
    availableCount: (available, total) => `${available} sur ${total} disponible${available > 1 ? "s" : ""}`,
    disbandDescPrefix: "Ceci retire le groupe ",
    disbandDescSuffix: (count) => ` de ${count === 1 ? "son bot" : `ses ${count} bots`} et efface l\u2019historique partag\xE9 de la discussion de groupe. ${count === 1 ? "Le bot et ses sessions" : "Les bots et leurs sessions"} par groupe sont conserv\xE9s.`,
    pinGroup: "\xC9pingler en haut",
    unpinGroup: "D\xE9s\xE9pingler",
    groupPinned: (group) => `Groupe \xAB ${group} \xBB \xE9pingl\xE9 en haut`,
    groupUnpinned: (group) => `Groupe \xAB ${group} \xBB d\xE9s\xE9pingl\xE9`
  },
  de: {
    ...GROUP_CHAT_CHROME["de"],
    ...GROUP_CHAT_ERRORS["de"],
    mentionBot: "Bot in diesem Gruppenchat",
    mentionEveryone: "Alle im Gruppenchat",
    mentionUser: "Sie \u2014 der Gruppenchat wartet auf eine menschliche Antwort",
    createDesc: (max) => `W\xE4hlen Sie 2\u2013${max} Bots. Lokale Mitgliedschaften werden \xFCber das jeweilige Bot-Profil synchronisiert; f\xFCr Bots auf anderen Computern wird die Mitgliedschaft nur in diesem Gruppenchat gespeichert.`,
    manageMembersDesc: (max, group) => `W\xE4hlen Sie 2\u2013${max} Bots f\xFCr \u201E${group}\u201C. Der Gruppenchat, sein Verlauf und die Sitzungen seiner Mitglieder bleiben erhalten.`,
    deleteDesc: (group) => `Dies entfernt \u201E${group}\u201C aus den Gruppen seiner Bots und l\xF6scht den gemeinsamen Verlauf des Gruppenchats. Die Bots und ihre einzelnen Chats bleiben erhalten.`,
    memberSizeError: (max) => `Ein Gruppenchat braucht 2 bis ${max} Bots`,
    manageMembers: "Mitglieder verwalten",
    remoteMemberLocked: "Auf einem anderen Gateway \xB7 bleibt im Chat",
    memberNameConflict: "Der Name oder Benutzername dieses Bots wird in diesem Gruppenchat bereits verwendet.",
    memberUnavailable: "Nicht mehr verf\xFCgbar. Entfernen Sie das H\xE4kchen oder warten Sie, bis er zur\xFCck ist, um zu speichern.",
    memberEditBusy: "Beenden oder stoppen Sie die laufende Arbeit im Gruppenchat, bevor Sie Mitglieder bearbeiten.",
    memberEditFailed: "Die Mitglieder des Gruppenchats konnten nicht gespeichert werden. Versuchen Sie es erneut.",
    saveMembers: "Mitglieder speichern",
    deleted: (group) => `Gruppe \u201E${group}\u201C gel\xF6scht`,
    globalCount: (count) => `${count} globale${count === 1 ? "r Gruppenchat" : " Gruppenchats"}`,
    noBots: "Keine Bots in diesem Gruppenchat",
    noBotsMatch: (query) => `Keine Bots f\xFCr \u201E${query}\u201C gefunden`,
    createBotFirst: "Noch keine Bots \u2014 erstellen Sie zuerst einen.",
    noSeatableBots: "Noch keiner Ihrer Bots kann hier einem Gruppenchat beitreten:",
    cannotJoinHere: "Diese Bots k\xF6nnen hier keinem Gruppenchat beitreten:",
    nonePicked: "Noch keine Bots ausgew\xE4hlt",
    unseatableHere: "dieses Gateway nimmt ihn nicht in Gruppenchats auf \u2013 er wird hier nicht bereitgestellt oder wird gerade stillgelegt",
    startInComposer: () => "Neue Gruppenchats beginnen im Eingabefeld der Gruppe.",
    memberAdded: (bot, group) => `${bot} zu \u201E${group}\u201C hinzugef\xFCgt`,
    memberRemoved: (bot, group) => `${bot} aus \u201E${group}\u201C entfernt`,
    newGroup: "Neue Gruppe\u2026",
    namePlaceholder: "Gruppenname (z. B. Recherche)",
    created: (group, count) => `\u201E${group}\u201C mit ${count} Bot${count === 1 ? "" : "s"} erstellt`,
    memberGroups: (groups) => `in ${groups}`,
    createAction: "Gruppe erstellen",
    browserCommentsAdded: (count, group) => `${count} Browserkommentar${count === 1 ? "" : "e"} zu ${group} hinzugef\xFCgt. Pr\xFCfen Sie den Entwurf des neuen Threads vor dem Senden.`,
    memberCount: (count) => `${count} Bot${count === 1 ? "" : "s"}`,
    allHeldStatus: (count) => count === 1 ? "Der Bot ist pausiert" : `Alle ${count} Bots sind pausiert`,
    availableCount: (available, total) => `${available} von ${total} verf\xFCgbar`,
    disbandDescPrefix: "Dies entfernt die Gruppe ",
    disbandDescSuffix: (count) => ` von ${count === 1 ? "ihrem Bot" : `ihren ${count} Bots`} und l\xF6scht den gemeinsamen Verlauf des Gruppenchats. ${count === 1 ? "Der Bot selbst und seine Sitzungen" : "Die Bots selbst und ihre Sitzungen"} pro Gruppe bleiben erhalten.`,
    pinGroup: "Oben anheften",
    unpinGroup: "L\xF6sen",
    groupPinned: (group) => `\u201E${group}\u201C oben angeheftet`,
    groupUnpinned: (group) => `\u201E${group}\u201C gel\xF6st`
  },
  es: {
    ...GROUP_CHAT_CHROME["es"],
    ...GROUP_CHAT_ERRORS["es"],
    mentionBot: "Bot de este chat de grupo",
    mentionEveryone: "Todos los miembros del chat de grupo",
    mentionUser: "T\xFA \u2014 el chat de grupo espera una respuesta humana",
    createDesc: (max) => `Elige de 2 a ${max} bots. Las pertenencias locales se sincronizan a trav\xE9s del perfil de cada bot; para los bots de otros equipos, la pertenencia solo se guarda en este chat de grupo.`,
    manageMembersDesc: (max, group) => `Elige de 2 a ${max} bots para \xAB${group}\xBB. El chat de grupo, su historial y las sesiones de sus miembros se conservan.`,
    deleteDesc: (group) => `Esto quita \xAB${group}\xBB de los grupos de sus bots y borra el historial compartido del chat de grupo. Los bots y sus chats individuales se conservan.`,
    memberSizeError: (max) => `Un chat de grupo necesita entre 2 y ${max} bots`,
    manageMembers: "Gestionar miembros",
    remoteMemberLocked: "En otra puerta de enlace \xB7 permanece en el chat",
    memberNameConflict: "El nombre o alias de este bot ya se usa en este chat de grupo.",
    memberUnavailable: "Ya no est\xE1 disponible. Desm\xE1rcalo o espera a que vuelva para guardar.",
    memberEditBusy: "Termina o det\xE9n el trabajo en curso en el chat de grupo antes de editar sus miembros.",
    memberEditFailed: "No se pudieron guardar los miembros del chat de grupo. Int\xE9ntalo de nuevo.",
    saveMembers: "Guardar miembros",
    deleted: (group) => `Grupo \xAB${group}\xBB eliminado`,
    globalCount: (count) => `${count} chat${count === 1 ? "" : "s"} de grupo global${count === 1 ? "" : "es"}`,
    noBots: "No hay bots en este chat de grupo",
    noBotsMatch: (query) => `Ning\xFAn bot coincide con \xAB${query}\xBB`,
    createBotFirst: "A\xFAn no hay bots; crea uno primero.",
    noSeatableBots: "Ninguno de tus bots puede unirse todav\xEDa a un chat de grupo aqu\xED:",
    cannotJoinHere: "Estos bots no pueden unirse a un chat de grupo aqu\xED:",
    nonePicked: "A\xFAn no has elegido bots",
    unseatableHere: "esta pasarela no lo admite en chats de grupo: no se sirve aqu\xED o se est\xE1 retirando",
    startInComposer: () => "Los nuevos chats de grupo se inician en el cuadro de mensajes del grupo.",
    memberAdded: (bot, group) => `${bot} a\xF1adido a \xAB${group}\xBB`,
    memberRemoved: (bot, group) => `${bot} quitado de \xAB${group}\xBB`,
    newGroup: "Nuevo grupo\u2026",
    namePlaceholder: "Nombre del grupo (p. ej., Investigaci\xF3n)",
    created: (group, count) => `\xAB${group}\xBB creado con ${count} bot${count === 1 ? "" : "s"}`,
    memberGroups: (groups) => `en ${groups}`,
    createAction: "Crear grupo",
    browserCommentsAdded: (count, group) => `${count} comentario${count === 1 ? "" : "s"} del navegador a\xF1adido${count === 1 ? "" : "s"} a ${group}. Revisa el borrador del nuevo hilo antes de enviarlo.`,
    memberCount: (count) => `${count} bot${count === 1 ? "" : "s"}`,
    allHeldStatus: (count) => count === 1 ? "El bot est\xE1 en pausa" : `Los ${count} bots est\xE1n en pausa`,
    availableCount: (available, total) => `${available} de ${total} disponible${available === 1 ? "" : "s"}`,
    disbandDescPrefix: "Esto quita el grupo ",
    disbandDescSuffix: (count) => ` de ${count === 1 ? "su bot" : `sus ${count} bots`} y borra el historial compartido del chat de grupo. ${count === 1 ? "El bot y sus sesiones" : "Los bots y sus sesiones"} por grupo se conservan.`,
    pinGroup: "Fijar arriba",
    unpinGroup: "Dejar de fijar",
    groupPinned: (group) => `Grupo \xAB${group}\xBB fijado arriba`,
    groupUnpinned: (group) => `Grupo \xAB${group}\xBB ya no est\xE1 fijado`
  }
};

// src/hermes-mirror/plugins/hermes-bots/redesign-wording.ts
function arabicAgents(count, dual = "\u0648\u0643\u064A\u0644\u0627\u0646") {
  return count === 0 ? "\u0644\u0627 \u0648\u0643\u0644\u0627\u0621" : count === 1 ? "\u0648\u0643\u064A\u0644 \u0648\u0627\u062D\u062F" : count === 2 ? dual : `${count} ${count % 100 >= 3 && count % 100 <= 10 ? "\u0648\u0643\u0644\u0627\u0621" : count % 100 >= 11 ? "\u0648\u0643\u064A\u0644\u064B\u0627" : "\u0648\u0643\u064A\u0644"}`;
}
var en = {
  avatar: {
    blobFromName: "Blob face \u2014 drawn from the agent\u2019s name",
    pickPet: "Pick a pet as this agent\u2019s picture.",
    tabBot: "Agent",
    unlockFollowsName: "Unlock \u2014 the face follows the agent\u2019s name again"
  },
  bot: {
    attentionBlocked: "Agent is blocked \u2014 see its last message",
    attentionProviderAuth: "Sign in again for this agent",
    createFailed: "Could not create the agent yet",
    createFirstHint: "Open the Agents pane and hit \u201CNew agent\u201D.",
    deleteTitle: "Delete agent?",
    descriptionHint: "Leave blank to generate from the agent\u2019s name and description.",
    editTitle: "Edit agent",
    groupsLoadFailed: "Could not load agent groups",
    helpPromptPlaceholder: "What should this agent help with?",
    hiddenToast: (name) => `${name} hidden \u2014 use the eye button in the Agents header to see hidden agents`,
    loadFailed: "Could not load agent",
    metadataLoadFailed: "Could not load agent metadata",
    newChatWith: "New chat with this agent",
    newTitle: "New agent",
    openAnotherChatUnsupported: "Update Hermes Desktop to open another agent chat.",
    openBotChat: "Open agent chat",
    openBotChatInNewTab: "Open agent chat in new tab",
    openGateways: "Open Machines",
    openNeedsUpdateTitle: "This agent lives on an older Hermes",
    openUnreachableTitle: "Hermes couldn\u2019t reach the computer this agent runs on",
    remoteConnectionsUnsupported: "Update Hermes Desktop to chat with agents on other connections."
  },
  canonical: {
    createDuplicateMember: "A group chat hosted on this machine needs distinct agents with unique handles; @all and @everyone are reserved.",
    createEnded: "Hermes refused this group chat, so it may have been changed or removed somewhere else. Try again to start a new one.",
    createGroupSize: "A group chat hosted on this machine needs two to six agents.",
    createOtherConnection: "A group chat hosted on this machine can only seat agents on this connection.",
    createRefused: "Hermes couldn\u2019t create this group chat.",
    createUncertain: "Hermes didn\u2019t answer, so this group chat may already exist. Try again to open it. It won\u2019t be created twice.",
    disbandMemberHomeUnknown: "The group chat may still be working, but one of its agents is no longer configured on the computer running the group chat. Add that agent back to hosted_rooms.profiles so its Stop can be confirmed, then try Disband again.",
    disbandServiceRequired: "Hermes must be running on the computer that runs this group chat to stop its agents and remove their access. Start or reconnect Hermes there, then try Disband again.",
    disbandStopPending: "The agents in this group chat haven\u2019t all confirmed they\u2019ve stopped. Try Disband again once they have. For a waiting turn, use Retry or Discard if offered in the group chat.",
    disbandUnconfirmed: "We couldn\u2019t confirm that the group chat ended. An agent\u2019s computer may be asleep or offline. Try again once it\u2019s back.",
    discardWarning: "Side effects may already have occurred. Discarding does not undo them. For an agent on another computer, Discard waits for that computer to confirm the turn has stopped or never started.",
    driverUnavailable: "This group chat isn\u2019t available. Update Hermes on the machine that hosts it, or reconnect to that machine.",
    groupDriverStopped: "Group chats can\u2019t open here right now: group chats aren\u2019t running on this connection\u2019s machine. Restart or update Hermes on that machine, then try again. Nothing is lost: earlier messages stay where they are.",
    groupsUnreachable: "Couldn\u2019t reach this connection\u2019s machine to open this group chat. Check that Hermes is running there and that you\u2019re connected, then try again. Nothing is lost: earlier messages stay where they are.",
    legacyRoom: "Desktop ran this group chat itself, so it can\u2019t continue on this machine. Start a new group with the same agents: it keeps working when Desktop is closed. Earlier messages aren\u2019t copied into it.",
    legacyRoomBlocked: "Desktop ran this group chat itself, so it can\u2019t continue on this machine, and these agents can\u2019t form a group chat hosted on this machine as they are (the reason is below). Start a new group chat and choose its agents. Earlier messages aren\u2019t copied into it.",
    legacyRoomElsewhere: "This group chat can\u2019t continue here: it has agents on other computers, and a group chat hosted on this machine seats agents from one connection only. Switch to the connection where those agents run and start a group there, or start a new group chat with agents from this connection. Earlier messages aren\u2019t copied into a new group.",
    otherConnections: "Agents on other connections: {connections}",
    peerJoinChanged: "{name} can\u2019t join this group chat: its computer\u2019s agent settings changed since the group chat was created. Start a new group chat to include it.",
    peerStartWithoutConfirm: "A new group chat starts with the other agents. The original ends only after they all join and every original member confirms Stop and access revocation. If either step fails, both group chats stay. Earlier messages aren\u2019t copied. Using this action again after creation makes another group chat.",
    peerStartWithoutRetry: "Use Retry for these agents in the new group chat.",
    peerTargetSetup: "{connection} can\u2019t host an agent for a group chat on another computer yet. {reason}",
    readTimedOut: "Hermes didn\u2019t answer in time. It may be waiting for an agent\u2019s computer. Choose Refresh to try again.",
    reasonAgentBlocked: "The agent is blocked",
    reasonGatewayRestarted: "Hermes on the agent\u2019s machine restarted",
    reasonMemberUnavailable: "The agent is unavailable",
    reasonPrepareFailed: "The agents could not be started",
    reasonRuntimeOffline: "The agent is offline",
    reasonSlotWait: "Too many agents are running",
    reasonTargetBusy: "The agent is busy",
    reasonTargetScope: "The agent could not access its credentials",
    sendRefused: "Hermes refused this message. Edit it and send again.",
    turnNoAnswer: "the agent didn\u2019t answer in time"
  },
  cron: {
    botChatTarget: (bot) => `${bot}\u2019s chat (agent responds)`,
    detailDescription: "What this schedule runs, and when it runs next.",
    filterHint: 'Schedules exist for this agent but none have its tag. Name a schedule "[bot:<name>] \u2026" to show it here, or see them in Schedules below.',
    instructionNul: "Schedule instruction cannot contain NUL (U+0000).",
    legacyUnsafe: "Paused for security: delete and recreate this legacy schedule before running it again.",
    nameNul: "Schedule name cannot contain NUL (U+0000).",
    needsRosterFirst: "This agent has to appear in the roster first.",
    staleNotice: "Could not refresh schedules. Showing the last list we had.",
    untitled: "Untitled schedule"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `Runs on ${local ? "this device" : owner}, including when this Desktop is closed. Only text is sent to agents on other computers.`,
    ownerCannotSeatPeers: (place) => `Hermes on ${place} can\u2019t seat agents from other computers yet. Update Hermes there and run its gateway (hermes gateway run), then retry.`,
    peerGatewayChanged: (place) => `${place} now runs a different Hermes installation than this agent came from. Reconnect it, then retry.`,
    peerRouteMissing: "A selected agent\u2019s computer isn\u2019t connected. Reconnect it, then retry.",
    pickBots: (max) => `Pick 2\u2013${max} agents.`,
    selectionElsewhere: (connection) => `These agents all live on ${connection}. Add an agent from this connection, or switch to ${connection} to start a group of its agents.`
  },
  editor: {
    cloneFrom: "Clone from agent",
    cloneFromOn: (target) => `Clone from agent (on ${target})`,
    createBot: "Create agent",
    created: (name) => `Agent "${name}" created`,
    createdOn: (name, target) => `Agent "${name}" created on ${target}`,
    freshProfile: "Fresh agent (bundled skills)",
    fullConfigHint: "Full configuration needs a newer Hermes version (update Hermes, then restart it).",
    gatewayDefault: "machine default",
    inheritLaunch: "Inherit (launch agent)",
    inheritedModel: "inherited from launch agent",
    mcpHint: "Configured servers copy from the main agent. Add another server from Connections or with `hermes mcp add`.",
    nameFirstHint: "Name the agent first \u2014 a draft agent is created when you open this tab (discarded if you cancel).",
    newerGateway: "Capability catalog needs a newer Hermes version (update Hermes, then restart it).",
    noImageModel: 'No image model available. If you just enabled one (or updated Hermes), restart Hermes: Ctrl+K \u2192 "Restart Hermes".',
    remoteHint: (target) => `The agent is created on ${target} and appears in the roster as a Connections agent. Chat routes to that machine.`,
    shareKeys: "Share keys & accounts with the main agent",
    shareKeysHint: "Logins stay shared with the main agent (not copied), so token refreshes never invalidate each other. If the new agent starts from another agent that has its own logins (the agent it clones, or, for a fresh agent, the named agent creating it), it gets a copy of those instead. API keys are copied either way. Uncheck for an isolated copy. Subscription logins that can\u2019t be copied are read from the main agent instead.",
    shareKeysOn: (target) => `Share keys & accounts with the default agent on ${target}`
  },
  group: {
    activityBot: "An agent",
    activitySlotWait: "couldn't start \u2014 too many agents running",
    allHeldStatus: (count) => count === 1 ? "The agent is paused" : `All ${count} agents are paused`,
    attachHint: "Attach files \u2014 every responding agent sees them",
    composerPlaceholder: "Say something \u2014 every agent in this group chat sees your message.",
    createBotFirst: "No agents yet \u2014 create one first.",
    noSeatableBots: "None of your agents can join a group chat here yet:",
    cannotJoinHere: "These agents can\u2019t join a group chat here:",
    nonePicked: "No agents picked yet",
    unseatableHere: "Hermes on this machine doesn\u2019t seat it in group chats \u2014 it isn\u2019t served here, or it\u2019s being retired",
    createDesc: (max) => `Pick 2\u2013${max} agents. Local memberships sync through each agent; for agents on other computers, membership is saved in this group chat only.`,
    created: (group, count) => `\u201C${group}\u201D created with ${count} agent${count === 1 ? "" : "s"}`,
    deleteDesc: (group) => `This removes \u201C${group}\u201D from its agents and clears the shared group chat history. The agents and their individual chats are kept.`,
    disbandDescSuffix: (count) => ` grouping from its ${count} agent${count === 1 ? "" : "s"} and clears the shared group chat log. ${count === 1 ? "The agent itself and its per-group sessions are" : "The agents themselves and their per-group sessions are"} kept.`,
    dropToRoom: "Drop to attach \u2014 every responding agent sees it",
    everyoneMeta: "Every agent in the group chat",
    holdReleaseHint: "Mention a paused agent or send @all resume to release them.",
    manageDesc: "An agent can join multiple group chats. Memberships sync to every machine.",
    manageMembersDesc: (max, group) => `Pick 2\u2013${max} agents for \u201C${group}\u201D. The group chat, its history and its member sessions stay as they are.`,
    memberCount: (count) => `${count} agent${count === 1 ? "" : "s"}`,
    memberSizeError: (max) => `A group chat needs between 2 and ${max} agents`,
    mentionBot: "Agent in this group chat",
    needsYourInput: "An agent in this group chat needs your input",
    noBots: "No agents in this group chat",
    noBotsMatch: (query) => `No agents match \u201C${query}\u201D`,
    noMembersToSend: (group) => `${group} has no members to send to \u2014 add an agent, or reopen the group chat if members are still loading.`,
    searchToAdd: "Search agents to add",
    searchToAddPlaceholder: "Search agents to add\u2026",
    sendRouteRequired: "Sending to this group chat requires its connection, agent and group chat ID",
    slashCommandsUnsupported: "Slash commands are not supported in group chats. Open an individual agent chat to use them."
  },
  roster: {
    allGateways: "All machines",
    allHidden: "All agents are hidden",
    botsAndGroups: "Agents and group chats",
    botsOnly: "Agents only",
    currentGateway: "Current machine",
    emptyDesc: "Create your first agent.",
    emptyTitle: "No agents yet",
    gatewayRemoved: "Machine removed",
    newBotOrGroup: "New agent or group chat",
    noHiddenMatch: "No hidden agents match these filters.",
    noMatchFilters: "No agents or group chats match these filters.",
    noMatchFiltersOn: (gateway) => `No agents or group chats match these filters on ${gateway}`,
    noMatchQuery: (query) => `No agents or group chats match \u201C${query}\u201D`,
    noMatchQueryOn: (query, gateway) => `No agents or group chats match \u201C${query}\u201D on ${gateway}`,
    rosterUnavailable: (reason) => `Roster unavailable: ${reason}. If your Hermes version predates profiles.list, update Hermes and restart it.`,
    search: "Search agents and group chats",
    searchPlaceholder: "Search agents and group chats\u2026",
    showHidden: "Show hidden agents",
    title: "Agents",
    waitingForGateway: "Waiting for the machine connection\u2026 (remote machines can take a few seconds; retries automatically)"
  },
  screen: {
    holderAgent: "Agent",
    agentControls: "Agent is in control",
    autoOpenMenu: "Auto-open Screen",
    imageSwitchBody: (current, target) => `Your sandbox still runs ${current}, which has no desktop. Switching to ${target} recreates the container the next time the agent uses its terminal: files in /root and /workspace stay on this machine, packages installed inside the container are reinstalled on demand.`,
    installHint: "Runs on the machine as the user Hermes runs as; sudo is asked for once, through Hermes.",
    managedNotIncludedBody: "Hermes Cloud includes Screen on agents with 8 GB of memory or more. It can\u2019t be installed on a smaller agent.",
    managedNotIncludedTitle: "Screen isn\u2019t included on this agent",
    needsHttps: "Agent screens need a secure connection. Open the Webapp over HTTPS, or through an SSH tunnel to 127.0.0.1, to view this one.",
    noPackageManager: "No supported package manager (apt, dnf, pacman) was found on the machine.",
    notInstalledBody: "The machine needs TigerVNC and the Xfce core to give this agent a screen. Run on the machine:",
    openNeedsUpdate: "Update Hermes Desktop to open agent screens.",
    portalUnavailable: "Update the agent\u2019s Hermes to use Screen",
    portalWatching: "Live \xB7 agent in control",
    stoppedBody: "Start this agent\u2019s desktop to watch what it does and take over when it needs you.",
    unsupportedBody: "Agent screens run on Linux machines. This agent uses the machine\u2019s own display.",
    unsupportedTitle: "No agent screen on this host"
  },
  sections: {
    deleted: (name, count) => count === 0 ? `Deleted \u201C${name}\u201D` : `Deleted \u201C${name}\u201D \u2014 ${count} ${count === 1 ? "agent" : "agents"} moved to Unassigned`,
    emptyHint: "Drag agents here",
    headingTip: "Drop agents here \xB7 double-click to rename"
  }
};
var ja = {
  avatar: {
    blobFromName: "\u30D6\u30ED\u30D6\u9854 \u2014 \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u540D\u524D\u304B\u3089\u63CF\u753B",
    pickPet: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30D7\u30ED\u30D5\u30A3\u30FC\u30EB\u753B\u50CF\u3068\u3057\u3066\u30DA\u30C3\u30C8\u3092\u9078\u3073\u307E\u3059\u3002",
    tabBot: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    unlockFollowsName: "\u30ED\u30C3\u30AF\u89E3\u9664 \u2014 \u9854\u304C\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u540D\u524D\u306B\u518D\u3073\u8FFD\u5F93\u3057\u307E\u3059"
  },
  bot: {
    attentionBlocked: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u30D6\u30ED\u30C3\u30AF\u3055\u308C\u3066\u3044\u307E\u3059 \u2014 \u6700\u5F8C\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u78BA\u8A8D\u3057\u3066\u304F\u3060\u3055\u3044",
    attentionProviderAuth: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3067\u518D\u5EA6\u30B5\u30A4\u30F3\u30A4\u30F3\u3057\u3066\u304F\u3060\u3055\u3044",
    createFailed: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u307E\u3060\u4F5C\u6210\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
    createFirstHint: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30D1\u30CD\u30EB\u3092\u958B\u3044\u3066\u300C\u65B0\u3057\u3044\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u300D\u3092\u62BC\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    deleteTitle: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u524A\u9664\u3057\u307E\u3059\u304B\uFF1F",
    descriptionHint: "\u7A7A\u6B04\u306E\u307E\u307E\u306B\u3059\u308B\u3068\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u540D\u524D\u3068\u8AAC\u660E\u304B\u3089\u751F\u6210\u3057\u307E\u3059\u3002",
    editTitle: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u7DE8\u96C6",
    groupsLoadFailed: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30B0\u30EB\u30FC\u30D7\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
    helpPromptPlaceholder: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u4F55\u3092\u624B\u4F1D\u3044\u307E\u3059\u304B\uFF1F",
    hiddenToast: (name) => `${name}\u3092\u975E\u8868\u793A\u306B\u3057\u307E\u3057\u305F \u2014 \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30D8\u30C3\u30C0\u30FC\u306E\u76EE\u306E\u30DC\u30BF\u30F3\u3067\u975E\u8868\u793A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8868\u793A\u3067\u304D\u307E\u3059`,
    loadFailed: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
    metadataLoadFailed: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30E1\u30BF\u30C7\u30FC\u30BF\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
    newChatWith: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u65B0\u3057\u3044\u30C1\u30E3\u30C3\u30C8",
    newTitle: "\u65B0\u3057\u3044\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    openAnotherChatUnsupported: "\u5225\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u304F\u306B\u306F Hermes Desktop \u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    openBotChat: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u304F",
    openBotChatInNewTab: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30C1\u30E3\u30C3\u30C8\u3092\u65B0\u3057\u3044\u30BF\u30D6\u3067\u958B\u304F",
    openGateways: "\u30DE\u30B7\u30F3\u3092\u958B\u304F",
    openNeedsUpdateTitle: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u53E4\u3044 Hermes \u4E0A\u3067\u52D5\u3044\u3066\u3044\u307E\u3059",
    openUnreachableTitle: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u52D5\u3044\u3066\u3044\u308B\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306B Hermes \u304C\u63A5\u7D9A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
    remoteConnectionsUnsupported: "\u4ED6\u306E\u63A5\u7D9A\u4E0A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30C1\u30E3\u30C3\u30C8\u3059\u308B\u306B\u306F Hermes Desktop \u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
  },
  canonical: {
    createDuplicateMember: "\u3053\u306E\u30DE\u30B7\u30F3\u3067\u904B\u7528\u3055\u308C\u308B\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F\u3001\u305D\u308C\u305E\u308C\u56FA\u6709\u306E\u30CF\u30F3\u30C9\u30EB\u3092\u6301\u3064\u5225\u3005\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u5FC5\u8981\u3067\u3059\u3002@all \u3068 @everyone \u306F\u4E88\u7D04\u6E08\u307F\u3067\u3059\u3002",
    createEnded: "Hermes \u304C\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u62D2\u5426\u3057\u307E\u3057\u305F\u3002\u5225\u306E\u5834\u6240\u3067\u5909\u66F4\u307E\u305F\u306F\u524A\u9664\u3055\u308C\u305F\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u3082\u3046\u4E00\u5EA6\u8A66\u3059\u3068\u65B0\u3057\u304F\u4F5C\u6210\u3057\u307E\u3059\u3002",
    createGroupSize: "\u3053\u306E\u30DE\u30B7\u30F3\u3067\u904B\u7528\u3055\u308C\u308B\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F 2\u301C6 \u4F53\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u5FC5\u8981\u3067\u3059\u3002",
    createOtherConnection: "\u3053\u306E\u30DE\u30B7\u30F3\u3067\u904B\u7528\u3055\u308C\u308B\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F\u3001\u3053\u306E\u63A5\u7D9A\u4E0A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3060\u3051\u3092\u53C2\u52A0\u3055\u305B\u3089\u308C\u307E\u3059\u3002",
    createRefused: "Hermes \u306F\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u4F5C\u6210\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
    createUncertain: "Hermes \u304B\u3089\u5FDC\u7B54\u304C\u306A\u304B\u3063\u305F\u305F\u3081\u3001\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u3059\u3067\u306B\u4F5C\u6210\u3055\u308C\u3066\u3044\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u3082\u3046\u4E00\u5EA6\u8A66\u3059\u3068\u958B\u304D\u307E\u3059\u3002\u4E8C\u91CD\u306B\u4F5C\u6210\u3055\u308C\u308B\u3053\u3068\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
    disbandMemberHomeUnknown: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u51E6\u7406\u306F\u307E\u3060\u7D9A\u3044\u3066\u3044\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u304C\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u4E00\u3064\u304C\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u5B9F\u884C\u3057\u3066\u3044\u308B\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u8A2D\u5B9A\u304B\u3089\u5916\u308C\u3066\u3044\u307E\u3059\u3002\u305D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092 hosted_rooms.profiles \u306B\u623B\u3057\u3066\u505C\u6B62\u3092\u78BA\u8A8D\u3067\u304D\u308B\u3088\u3046\u306B\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u89E3\u6563\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    disbandServiceRequired: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u505C\u6B62\u3057\u3066\u30A2\u30AF\u30BB\u30B9\u3092\u89E3\u9664\u3059\u308B\u306B\u306F\u3001\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u5B9F\u884C\u3059\u308B\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u3067 Hermes \u304C\u52D5\u4F5C\u3057\u3066\u3044\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059\u3002\u305D\u3053\u3067 Hermes \u3092\u8D77\u52D5\u3059\u308B\u304B\u518D\u63A5\u7D9A\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u89E3\u6563\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    disbandStopPending: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304B\u3089\u505C\u6B62\u306E\u78BA\u8A8D\u304C\u53D6\u308C\u305F\u308F\u3051\u3067\u306F\u3042\u308A\u307E\u305B\u3093\u3002\u5168\u54E1\u306E\u78BA\u8A8D\u304C\u53D6\u308C\u305F\u3089\u3001\u3082\u3046\u4E00\u5EA6\u89E3\u6563\u3057\u3066\u304F\u3060\u3055\u3044\u3002\u4FDD\u7559\u4E2D\u306E\u30BF\u30FC\u30F3\u306B\u306F\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u518D\u8A66\u884C\u3084\u7834\u68C4\u304C\u8868\u793A\u3055\u308C\u3066\u3044\u308C\u3070\u3001\u305D\u306E\u64CD\u4F5C\u3092\u4F7F\u3048\u307E\u3059\u3002",
    disbandUnconfirmed: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u7D42\u4E86\u3092\u78BA\u8A8D\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u304C\u30B9\u30EA\u30FC\u30D7\u4E2D\u304B\u30AA\u30D5\u30E9\u30A4\u30F3\u306E\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u5FA9\u5E30\u3057\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
    discardWarning: "\u3059\u3067\u306B\u5909\u66F4\u304C\u751F\u3058\u3066\u3044\u308B\u5834\u5408\u304C\u3042\u308A\u307E\u3059\u3002\u7834\u68C4\u3057\u3066\u3082\u5143\u306B\u306F\u623B\u308A\u307E\u305B\u3093\u3002\u5225\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3067\u306F\u3001\u305D\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u304C\u30BF\u30FC\u30F3\u306E\u505C\u6B62\u307E\u305F\u306F\u672A\u958B\u59CB\u3092\u78BA\u8A8D\u3059\u308B\u307E\u3067\u5F85\u3061\u307E\u3059\u3002",
    driverUnavailable: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u5229\u7528\u3067\u304D\u307E\u305B\u3093\u3002\u5B9F\u884C\u5143\u306E\u30DE\u30B7\u30F3\u306E Hermes \u3092\u66F4\u65B0\u3059\u308B\u304B\u3001\u305D\u306E\u30DE\u30B7\u30F3\u306B\u518D\u63A5\u7D9A\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    groupDriverStopped: "\u3044\u307E\u306F\u3053\u3053\u3067\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u3051\u307E\u305B\u3093\u3002\u3053\u306E\u63A5\u7D9A\u5148\u306E\u30DE\u30B7\u30F3\u3067\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u304C\u52D5\u3044\u3066\u3044\u306A\u3044\u305F\u3081\u3067\u3059\u3002\u305D\u306E\u30DE\u30B7\u30F3\u306E Hermes \u3092\u518D\u8D77\u52D5\u307E\u305F\u306F\u66F4\u65B0\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002\u4F55\u3082\u5931\u308F\u308C\u307E\u305B\u3093\u3002\u4EE5\u524D\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u305D\u306E\u307E\u307E\u6B8B\u308A\u307E\u3059\u3002",
    groupsUnreachable: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u304F\u305F\u3081\u306E\u63A5\u7D9A\u5148\u306E\u30DE\u30B7\u30F3\u306B\u63A5\u7D9A\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u305D\u306E\u30DE\u30B7\u30F3\u3067 Hermes \u304C\u52D5\u3044\u3066\u3044\u3066\u3001\u63A5\u7D9A\u3055\u308C\u3066\u3044\u308B\u3053\u3068\u3092\u78BA\u8A8D\u3057\u3066\u304B\u3089\u3001\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002\u4F55\u3082\u5931\u308F\u308C\u307E\u305B\u3093\u3002\u4EE5\u524D\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u305D\u306E\u307E\u307E\u6B8B\u308A\u307E\u3059\u3002",
    legacyRoom: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F Desktop \u81EA\u8EAB\u304C\u52D5\u304B\u3057\u3066\u3044\u305F\u305F\u3081\u3001\u3053\u306E\u30DE\u30B7\u30F3\u3067\u306F\u7D9A\u3051\u3089\u308C\u307E\u305B\u3093\u3002\u540C\u3058\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3067\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u3092\u59CB\u3081\u308B\u3068\u3001Desktop \u3092\u9589\u3058\u3066\u3082\u52D5\u304D\u7D9A\u3051\u307E\u3059\u3002\u4EE5\u524D\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u306B\u30B3\u30D4\u30FC\u3055\u308C\u307E\u305B\u3093\u3002",
    legacyRoomBlocked: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F Desktop \u81EA\u8EAB\u304C\u52D5\u304B\u3057\u3066\u3044\u305F\u305F\u3081\u3001\u3053\u306E\u30DE\u30B7\u30F3\u3067\u306F\u7D9A\u3051\u3089\u308C\u307E\u305B\u3093\u3002\u307E\u305F\u3001\u3053\u308C\u3089\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3053\u306E\u307E\u307E\u3067\u306F\u3053\u306E\u30DE\u30B7\u30F3\u3067\u904B\u7528\u3055\u308C\u308B\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u4F5C\u308C\u307E\u305B\u3093\uFF08\u7406\u7531\u306F\u4E0B\u8A18\uFF09\u3002\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u59CB\u3081\u3066\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002\u4EE5\u524D\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u30B3\u30D4\u30FC\u3055\u308C\u307E\u305B\u3093\u3002",
    legacyRoomElsewhere: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u3053\u3053\u3067\u306F\u7D9A\u3051\u3089\u308C\u307E\u305B\u3093\u3002\u307B\u304B\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u4E0A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u542B\u307E\u308C\u3066\u3044\u3066\u3001\u3053\u306E\u30DE\u30B7\u30F3\u3067\u904B\u7528\u3055\u308C\u308B\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F 1 \u3064\u306E\u63A5\u7D9A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3057\u304B\u53C2\u52A0\u3055\u305B\u3089\u308C\u306A\u3044\u305F\u3081\u3067\u3059\u3002\u305D\u308C\u3089\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u52D5\u3044\u3066\u3044\u308B\u63A5\u7D9A\u306B\u5207\u308A\u66FF\u3048\u3066\u305D\u3053\u3067\u30B0\u30EB\u30FC\u30D7\u3092\u59CB\u3081\u308B\u304B\u3001\u3053\u306E\u63A5\u7D9A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3067\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u59CB\u3081\u3066\u304F\u3060\u3055\u3044\u3002\u4EE5\u524D\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u306B\u30B3\u30D4\u30FC\u3055\u308C\u307E\u305B\u3093\u3002",
    otherConnections: "\u307B\u304B\u306E\u63A5\u7D9A\u4E0A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8: {connections}",
    peerJoinChanged: "{name} \u306F\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3067\u304D\u307E\u305B\u3093\u3002\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u4F5C\u6210\u5F8C\u306B\u3001\u305D\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u8A2D\u5B9A\u304C\u5909\u308F\u308A\u307E\u3057\u305F\u3002\u542B\u3081\u308B\u306B\u306F\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u59CB\u3081\u3066\u304F\u3060\u3055\u3044\u3002",
    peerStartWithoutConfirm: "\u307B\u304B\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3067\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u4F5C\u6210\u3057\u307E\u3059\u3002\u5168\u54E1\u304C\u53C2\u52A0\u3057\u3001\u5143\u306E\u5168\u30E1\u30F3\u30D0\u30FC\u306E\u505C\u6B62\u3068\u30A2\u30AF\u30BB\u30B9\u53D6\u308A\u6D88\u3057\u304C\u78BA\u8A8D\u3055\u308C\u3066\u304B\u3089\u3001\u5143\u306E\u30C1\u30E3\u30C3\u30C8\u3092\u7D42\u4E86\u3057\u307E\u3059\u3002\u3069\u3061\u3089\u304B\u304C\u5931\u6557\u3057\u305F\u5834\u5408\u306F\u4E21\u65B9\u3092\u4FDD\u6301\u3057\u307E\u3059\u3002\u4EE5\u524D\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u306F\u30B3\u30D4\u30FC\u3055\u308C\u307E\u305B\u3093\u3002 \u4F5C\u6210\u5F8C\u306B\u3053\u306E\u64CD\u4F5C\u3092\u3082\u3046\u4E00\u5EA6\u884C\u3046\u3068\u3001\u5225\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u304C\u4F5C\u6210\u3055\u308C\u307E\u3059\u3002",
    peerStartWithoutRetry: "\u65B0\u3057\u3044\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3067\u3001\u3053\u308C\u3089\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u300C\u518D\u8A66\u884C\u300D\u3092\u4F7F\u3063\u3066\u304F\u3060\u3055\u3044\u3002",
    peerTargetSetup: "{connection} \u306F\u3001\u307E\u3060\u307B\u304B\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u53C2\u52A0\u3055\u305B\u3089\u308C\u307E\u305B\u3093\u3002{reason}",
    readTimedOut: "Hermes \u304C\u6642\u9593\u5185\u306B\u5FDC\u7B54\u3057\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u5FDC\u7B54\u3092\u5F85\u3063\u3066\u3044\u308B\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002\u300C\u66F4\u65B0\u300D\u3092\u9078\u3093\u3067\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    reasonAgentBlocked: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u30D6\u30ED\u30C3\u30AF\u3055\u308C\u3066\u3044\u307E\u3059",
    reasonGatewayRestarted: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30DE\u30B7\u30F3\u306E Hermes \u304C\u518D\u8D77\u52D5\u3057\u307E\u3057\u305F",
    reasonMemberUnavailable: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u5229\u7528\u3067\u304D\u307E\u305B\u3093",
    reasonPrepareFailed: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8D77\u52D5\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
    reasonRuntimeOffline: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u30AA\u30D5\u30E9\u30A4\u30F3\u3067\u3059",
    reasonSlotWait: "\u5B9F\u884C\u4E2D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u591A\u3059\u304E\u307E\u3059",
    reasonTargetBusy: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u51E6\u7406\u4E2D\u3067\u3059",
    reasonTargetScope: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u8A8D\u8A3C\u60C5\u5831\u306B\u30A2\u30AF\u30BB\u30B9\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F",
    sendRefused: "Hermes \u304C\u3053\u306E\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u62D2\u5426\u3057\u307E\u3057\u305F\u3002\u7DE8\u96C6\u3057\u3066\u304B\u3089\u3082\u3046\u4E00\u5EA6\u9001\u4FE1\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    turnNoAnswer: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u6642\u9593\u5185\u306B\u5FDC\u7B54\u3057\u307E\u305B\u3093\u3067\u3057\u305F"
  },
  cron: {
    botChatTarget: (bot) => `${bot}\u306E\u30C1\u30E3\u30C3\u30C8\uFF08\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u5FDC\u7B54\uFF09`,
    detailDescription: "\u3053\u306E\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u306E\u5B9F\u884C\u5185\u5BB9\u3068\u6B21\u56DE\u306E\u5B9F\u884C\u65E5\u6642\u3002",
    filterHint: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u304C\u3042\u308A\u307E\u3059\u304C\u3001\u30BF\u30B0\u304C\u4ED8\u3044\u305F\u3082\u306E\u306F\u3042\u308A\u307E\u305B\u3093\u3002\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u540D\u3092\u300C[bot:<\u540D\u524D>] \u2026\u300D\u306B\u3059\u308B\u3068\u3053\u3053\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002\u4E0B\u306E\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u3067\u3082\u78BA\u8A8D\u3067\u304D\u307E\u3059\u3002",
    instructionNul: "\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u306E\u6307\u793A\u306B NUL (U+0000) \u306F\u4F7F\u7528\u3067\u304D\u307E\u305B\u3093\u3002",
    legacyUnsafe: "\u5B89\u5168\u306E\u305F\u3081\u4E00\u6642\u505C\u6B62\u4E2D\u3067\u3059\u3002\u3053\u306E\u65E7\u5F62\u5F0F\u306E\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u3092\u524A\u9664\u3057\u3066\u4F5C\u308A\u76F4\u3057\u3066\u304B\u3089\u5B9F\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    nameNul: "\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u540D\u306B NUL (U+0000) \u306F\u4F7F\u7528\u3067\u304D\u307E\u305B\u3093\u3002",
    needsRosterFirst: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u5148\u306B\u540D\u7C3F\u306B\u8868\u793A\u3055\u308C\u308B\u5FC5\u8981\u304C\u3042\u308A\u307E\u3059\u3002",
    staleNotice: "\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB\u3092\u66F4\u65B0\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u6700\u5F8C\u306B\u53D6\u5F97\u3057\u305F\u30EA\u30B9\u30C8\u3092\u8868\u793A\u3057\u3066\u3044\u307E\u3059\u3002",
    untitled: "\u7121\u984C\u306E\u30B9\u30B1\u30B8\u30E5\u30FC\u30EB"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `\u3053\u306E\u30C7\u30B9\u30AF\u30C8\u30C3\u30D7\u3092\u9589\u3058\u3066\u3044\u3066\u3082 ${local ? "\u3053\u306E\u30C7\u30D0\u30A4\u30B9" : owner} \u3067\u52D5\u4F5C\u3057\u307E\u3059\u3002\u307B\u304B\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u30C6\u30AD\u30B9\u30C8\u306E\u307F\u3092\u53D7\u3051\u53D6\u308A\u307E\u3059\u3002`,
    ownerCannotSeatPeers: (place) => `${place} \u306E Hermes \u306F\u3001\u307E\u3060\u307B\u304B\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u53C2\u52A0\u3055\u305B\u3089\u308C\u307E\u305B\u3093\u3002\u305D\u3053\u3067 Hermes \u3092\u66F4\u65B0\u3057\u3001\u30B2\u30FC\u30C8\u30A6\u30A7\u30A4\uFF08hermes gateway run\uFF09\u3092\u5B9F\u884C\u3057\u3066\u304B\u3089\u3001\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002`,
    peerGatewayChanged: (place) => `${place} \u306F\u3001\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u306F\u5225\u306E Hermes \u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3067\u52D5\u4F5C\u3057\u3066\u3044\u307E\u3059\u3002\u518D\u63A5\u7D9A\u3057\u3066\u304B\u3089\u3001\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002`,
    peerRouteMissing: "\u9078\u629E\u3057\u305F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u304C\u63A5\u7D9A\u3055\u308C\u3066\u3044\u307E\u305B\u3093\u3002\u518D\u63A5\u7D9A\u3057\u3066\u304B\u3089\u3001\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    pickBots: (max) => `2\u301C${max} \u500B\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u9078\u629E\u3057\u3066\u304F\u3060\u3055\u3044\u3002`,
    selectionElsewhere: (connection) => `\u3053\u308C\u3089\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3059\u3079\u3066 ${connection} \u306B\u3042\u308A\u307E\u3059\u3002\u3053\u306E\u63A5\u7D9A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8FFD\u52A0\u3059\u308B\u304B\u3001${connection} \u306B\u5207\u308A\u66FF\u3048\u3066\u305D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3060\u3051\u306E\u30B0\u30EB\u30FC\u30D7\u3092\u4F5C\u6210\u3057\u3066\u304F\u3060\u3055\u3044\u3002`
  },
  editor: {
    cloneFrom: "\u8907\u88FD\u5143\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    cloneFromOn: (target) => `\u8907\u88FD\u5143\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\uFF08${target} \u4E0A\uFF09`,
    createBot: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u4F5C\u6210",
    createEmpty: "\u7A7A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u4F5C\u6210\uFF08\u540C\u68B1\u30B9\u30AD\u30EB\u3092\u9664\u5916\uFF09",
    created: (name) => `\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u300C${name}\u300D\u3092\u4F5C\u6210\u3057\u307E\u3057\u305F`,
    createdOn: (name, target) => `${target} \u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u300C${name}\u300D\u3092\u4F5C\u6210\u3057\u307E\u3057\u305F`,
    emptySkillsHint: "\u300C\u7A7A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u4F5C\u6210\u300D\u304C\u9078\u629E\u3055\u308C\u3066\u3044\u308B\u305F\u3081\u3001\u540C\u68B1\u30B9\u30AD\u30EB\u306F\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3055\u308C\u307E\u305B\u3093\u3002",
    freshProfile: "\u65B0\u898F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\uFF08\u540C\u68B1\u30B9\u30AD\u30EB\uFF09",
    fullConfigHint: "\u3059\u3079\u3066\u306E\u8A2D\u5B9A\u3092\u4F7F\u3046\u306B\u306F\u65B0\u3057\u3044\u30D0\u30FC\u30B8\u30E7\u30F3\u306E Hermes \u304C\u5FC5\u8981\u3067\u3059\uFF08Hermes \u3092\u66F4\u65B0\u3057\u3066\u518D\u8D77\u52D5\u3057\u3066\u304F\u3060\u3055\u3044\uFF09\u3002",
    gatewayDefault: "\u30DE\u30B7\u30F3\u306E\u65E2\u5B9A\u5024",
    inheritLaunch: "\u7D99\u627F\uFF08\u8D77\u52D5\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\uFF09",
    inheritedModel: "\u8D77\u52D5\u6642\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304B\u3089\u7D99\u627F",
    mcpHint: "\u8A2D\u5B9A\u6E08\u307F\u30B5\u30FC\u30D0\u30FC\u306F\u30E1\u30A4\u30F3\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304B\u3089\u30B3\u30D4\u30FC\u3055\u308C\u307E\u3059\u3002\u5225\u306E\u30B5\u30FC\u30D0\u30FC\u306F\u300C\u63A5\u7D9A\u300D\u307E\u305F\u306F `hermes mcp add` \u304B\u3089\u8FFD\u52A0\u3067\u304D\u307E\u3059\u3002",
    nameFirstHint: "\u5148\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u540D\u524D\u3092\u4ED8\u3051\u3066\u304F\u3060\u3055\u3044\u3002\u3053\u306E\u30BF\u30D6\u3092\u958B\u304F\u3068\u4E0B\u66F8\u304D\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u4F5C\u6210\u3055\u308C\u307E\u3059\uFF08\u30AD\u30E3\u30F3\u30BB\u30EB\u3059\u308B\u3068\u7834\u68C4\u3055\u308C\u307E\u3059\uFF09\u3002",
    newerGateway: "\u6A5F\u80FD\u30AB\u30BF\u30ED\u30B0\u306B\u306F\u65B0\u3057\u3044\u30D0\u30FC\u30B8\u30E7\u30F3\u306E Hermes \u304C\u5FC5\u8981\u3067\u3059\uFF08Hermes \u3092\u66F4\u65B0\u3057\u3066\u518D\u8D77\u52D5\u3057\u3066\u304F\u3060\u3055\u3044\uFF09\u3002",
    noImageModel: "\u753B\u50CF\u30E2\u30C7\u30EB\u304C\u3042\u308A\u307E\u305B\u3093\u3002\u6709\u52B9\u306B\u3057\u305F\u76F4\u5F8C\u3084 Hermes \u66F4\u65B0\u5F8C\u306E\u5834\u5408\u306F\u3001Ctrl+K \u2192\u300CHermes \u3092\u518D\u8D77\u52D5\u300D\u3067 Hermes \u3092\u518D\u8D77\u52D5\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    remoteHint: (target) => `\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F ${target} \u306B\u4F5C\u6210\u3055\u308C\u3001\u63A5\u7D9A\u5148\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u3057\u3066\u4E00\u89A7\u306B\u8868\u793A\u3055\u308C\u307E\u3059\u3002\u30C1\u30E3\u30C3\u30C8\u306F\u305D\u306E\u30DE\u30B7\u30F3\u306B\u9001\u3089\u308C\u307E\u3059\u3002`,
    shareKeys: "\u30E1\u30A4\u30F3\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30AD\u30FC\u30FB\u30A2\u30AB\u30A6\u30F3\u30C8\u3092\u5171\u6709",
    shareKeysHint: "\u30ED\u30B0\u30A4\u30F3\u306F\u30E1\u30A4\u30F3\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30B3\u30D4\u30FC\u305B\u305A\u5171\u6709\u3059\u308B\u305F\u3081\u3001\u30C8\u30FC\u30AF\u30F3\u66F4\u65B0\u3067\u4E92\u3044\u306B\u7121\u52B9\u306B\u306A\u308A\u307E\u305B\u3093\u3002\u72EC\u81EA\u306E\u30ED\u30B0\u30A4\u30F3\u3092\u6301\u3064\u5225\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\uFF08\u8907\u88FD\u5143\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3001\u8907\u88FD\u3057\u306A\u3044\u5834\u5408\u306F\u4F5C\u6210\u5143\u306E\u540D\u524D\u4ED8\u304D\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\uFF09\u304B\u3089\u59CB\u3081\u308B\u5834\u5408\u306F\u3001\u4EE3\u308F\u308A\u306B\u305D\u306E\u30ED\u30B0\u30A4\u30F3\u306E\u30B3\u30D4\u30FC\u3092\u4F7F\u3044\u307E\u3059\u3002API \u30AD\u30FC\u306F\u3069\u3061\u3089\u306E\u5834\u5408\u3082\u30B3\u30D4\u30FC\u3055\u308C\u307E\u3059\u3002\u30C1\u30A7\u30C3\u30AF\u3092\u5916\u3059\u3068\u72EC\u7ACB\u3057\u305F\u30B3\u30D4\u30FC\u306B\u306A\u308A\u307E\u3059\u3002\u30B3\u30D4\u30FC\u3067\u304D\u306A\u3044\u30B5\u30D6\u30B9\u30AF\u30EA\u30D7\u30B7\u30E7\u30F3\u306E\u30ED\u30B0\u30A4\u30F3\u306F\u3001\u4EE3\u308F\u308A\u306B\u30E1\u30A4\u30F3\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u3082\u306E\u3092\u4F7F\u3044\u307E\u3059\u3002",
    shareKeysOn: (target) => `${target} \u306E default \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30AD\u30FC\u30FB\u30A2\u30AB\u30A6\u30F3\u30C8\u3092\u5171\u6709`
  },
  group: {
    activityBot: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    activitySlotWait: "\u958B\u59CB\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F \u2014 \u5B9F\u884C\u4E2D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u591A\u3059\u304E\u307E\u3059",
    allHeldStatus: (count) => `\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\uFF08${count}\u4F53\uFF09\u304C\u4E00\u6642\u505C\u6B62\u4E2D`,
    attachHint: "\u30D5\u30A1\u30A4\u30EB\u3092\u6DFB\u4ED8 \u2014 \u5FDC\u7B54\u3059\u308B\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u898B\u307E\u3059",
    composerPlaceholder: "\u4F55\u304B\u66F8\u3044\u3066\u304F\u3060\u3055\u3044 \u2014 \u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u30E1\u30C3\u30BB\u30FC\u30B8\u3092\u53D7\u3051\u53D6\u308A\u307E\u3059\u3002",
    createBotFirst: "\u307E\u3060\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3044\u307E\u305B\u3093\u3002\u307E\u305A\u4F5C\u6210\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    noSeatableBots: "\u3053\u3053\u3067\u306F\u307E\u3060\u3069\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3082\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3067\u304D\u307E\u305B\u3093\uFF1A",
    cannotJoinHere: "\u3053\u308C\u3089\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3053\u3053\u3067\u306F\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3067\u304D\u307E\u305B\u3093\uFF1A",
    nonePicked: "\u307E\u3060\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u9078\u3070\u308C\u3066\u3044\u307E\u305B\u3093",
    unseatableHere: "\u3053\u306E\u30DE\u30B7\u30F3\u306E Hermes \u306F\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3055\u305B\u307E\u305B\u3093 \u2014 \u3053\u3053\u3067\u63D0\u4F9B\u3055\u308C\u3066\u3044\u306A\u3044\u304B\u3001\u5EC3\u6B62\u4E2D\u3067\u3059",
    createDesc: (max) => `\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30922\u301C${max}\u4F53\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002\u540C\u3058\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u4E0A\u306E\u30E1\u30F3\u30D0\u30FC\u60C5\u5831\u306F\u5404\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u901A\u3058\u3066\u540C\u671F\u3055\u308C\u307E\u3059\u3002\u307B\u304B\u306E\u30B3\u30F3\u30D4\u30E5\u30FC\u30BF\u30FC\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u53C2\u52A0\u60C5\u5831\u306F\u3001\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u5185\u3060\u3051\u3067\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    created: (group, count) => `\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8${count}\u4F53\u3067\u300C${group}\u300D\u3092\u4F5C\u6210\u3057\u307E\u3057\u305F`,
    deleteDesc: (group) => `\u300C${group}\u300D\u304B\u3089\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u5916\u3057\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u5171\u6709\u5C65\u6B74\u3092\u6D88\u53BB\u3057\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u500B\u5225\u306E\u30C1\u30E3\u30C3\u30C8\u306F\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    disbandDescSuffix: (count) => `\u304B\u3089\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8${count}\u4F53\u3092\u5916\u3057\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u5171\u6709\u5C65\u6B74\u3092\u6D88\u53BB\u3057\u307E\u3059\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u81EA\u4F53\u3068\u5404\u30B0\u30EB\u30FC\u30D7\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306F\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    dropToRoom: "\u30C9\u30ED\u30C3\u30D7\u3057\u3066\u6DFB\u4ED8 \u2014 \u5FDC\u7B54\u3059\u308B\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u898B\u3089\u308C\u307E\u3059",
    everyoneMeta: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u5185\u306E\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    holdReleaseHint: "\u4E00\u6642\u505C\u6B62\u4E2D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u30E1\u30F3\u30B7\u30E7\u30F3\u3059\u308B\u304B\u3001@all resume \u3092\u9001\u4FE1\u3057\u3066\u518D\u958B\u3057\u307E\u3059\u3002",
    manageDesc: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u8907\u6570\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u53C2\u52A0\u3067\u304D\u307E\u3059\u3002\u30E1\u30F3\u30D0\u30FC\u30B7\u30C3\u30D7\u306F\u3059\u3079\u3066\u306E\u30DE\u30B7\u30F3\u306B\u540C\u671F\u3055\u308C\u307E\u3059\u3002",
    manageMembersDesc: (max, group) => `\u300C${group}\u300D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30922\u301C${max}\u4F53\u9078\u3093\u3067\u304F\u3060\u3055\u3044\u3002\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3001\u5C65\u6B74\u3001\u30E1\u30F3\u30D0\u30FC\u306E\u30BB\u30C3\u30B7\u30E7\u30F3\u306F\u305D\u306E\u307E\u307E\u4FDD\u6301\u3055\u308C\u307E\u3059\u3002`,
    memberCount: (count) => `\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8${count}\u4F53`,
    memberSizeError: (max) => `\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F2\u301C${max}\u4F53\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u5FC5\u8981\u3067\u3059`,
    mentionBot: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    needsYourInput: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u5165\u529B\u3092\u5F85\u3063\u3066\u3044\u307E\u3059",
    noBots: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306B\u306F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u3044\u307E\u305B\u3093",
    noBotsMatch: (query) => `\u300C${query}\u300D\u306B\u4E00\u81F4\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093`,
    noMembersToSend: (group) => `${group} \u306B\u9001\u4FE1\u5148\u306E\u30E1\u30F3\u30D0\u30FC\u304C\u3044\u307E\u305B\u3093\u3002\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8FFD\u52A0\u3059\u308B\u304B\u3001\u30E1\u30F3\u30D0\u30FC\u306E\u8AAD\u307F\u8FBC\u307F\u4E2D\u3067\u3042\u308C\u3070\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u304D\u76F4\u3057\u3066\u304F\u3060\u3055\u3044\u3002`,
    searchToAdd: "\u8FFD\u52A0\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u691C\u7D22",
    searchToAddPlaceholder: "\u8FFD\u52A0\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u691C\u7D22\u2026",
    sendRouteRequired: "\u3053\u306E\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3078\u306E\u9001\u4FE1\u306B\u306F\u63A5\u7D9A\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3001\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8ID\u304C\u5FC5\u8981\u3067\u3059",
    slashCommandsUnsupported: "\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3067\u306F\u30B9\u30E9\u30C3\u30B7\u30E5\u30B3\u30DE\u30F3\u30C9\u3092\u4F7F\u7528\u3067\u304D\u307E\u305B\u3093\u3002\u500B\u5225\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u30C1\u30E3\u30C3\u30C8\u3092\u958B\u3044\u3066\u4F7F\u7528\u3057\u3066\u304F\u3060\u3055\u3044\u3002"
  },
  roster: {
    allGateways: "\u3059\u3079\u3066\u306E\u30DE\u30B7\u30F3",
    allHidden: "\u3059\u3079\u3066\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u975E\u8868\u793A\u3067\u3059",
    botsAndGroups: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8",
    botsOnly: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u307F",
    currentGateway: "\u73FE\u5728\u306E\u30DE\u30B7\u30F3",
    emptyDesc: "\u6700\u521D\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u4F5C\u6210\u3057\u307E\u3057\u3087\u3046\u3002",
    emptyTitle: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u307E\u3060\u3042\u308A\u307E\u305B\u3093",
    gatewayRemoved: "\u30DE\u30B7\u30F3\u304C\u524A\u9664\u3055\u308C\u307E\u3057\u305F",
    newBotOrGroup: "\u65B0\u3057\u3044\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u307E\u305F\u306F\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8",
    noHiddenMatch: "\u3053\u308C\u3089\u306E\u30D5\u30A3\u30EB\u30BF\u306B\u4E00\u81F4\u3059\u308B\u975E\u8868\u793A\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
    noMatchFilters: "\u3053\u308C\u3089\u306E\u30D5\u30A3\u30EB\u30BF\u306B\u4E00\u81F4\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3084\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
    noMatchFiltersOn: (gateway) => `${gateway} \u306B\u3053\u308C\u3089\u306E\u30D5\u30A3\u30EB\u30BF\u306B\u4E00\u81F4\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3084\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093`,
    noMatchQuery: (query) => `\u300C${query}\u300D\u306B\u4E00\u81F4\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3084\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093`,
    noMatchQueryOn: (query, gateway) => `${gateway} \u306B\u300C${query}\u300D\u306B\u4E00\u81F4\u3059\u308B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3084\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u306F\u3042\u308A\u307E\u305B\u3093`,
    rosterUnavailable: (reason) => `\u540D\u7C3F\u3092\u53D6\u5F97\u3067\u304D\u307E\u305B\u3093: ${reason}\u3002Hermes \u306E\u30D0\u30FC\u30B8\u30E7\u30F3\u304C profiles.list \u306B\u5BFE\u5FDC\u3057\u3066\u3044\u306A\u3044\u5834\u5408\u306F\u3001Hermes \u3092\u66F4\u65B0\u3057\u3066\u518D\u8D77\u52D5\u3057\u3066\u304F\u3060\u3055\u3044\u3002`,
    search: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u691C\u7D22",
    searchPlaceholder: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3068\u30B0\u30EB\u30FC\u30D7\u30C1\u30E3\u30C3\u30C8\u3092\u691C\u7D22\u2026",
    showHidden: "\u975E\u8868\u793A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u8868\u793A",
    title: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    waitingForGateway: "\u30DE\u30B7\u30F3\u3078\u306E\u63A5\u7D9A\u3092\u5F85\u3063\u3066\u3044\u307E\u3059\u2026\uFF08\u30EA\u30E2\u30FC\u30C8\u30DE\u30B7\u30F3\u3078\u306E\u63A5\u7D9A\u306B\u306F\u6570\u79D2\u304B\u304B\u308B\u3053\u3068\u304C\u3042\u308A\u307E\u3059\u3002\u81EA\u52D5\u3067\u518D\u8A66\u884C\u3057\u307E\u3059\uFF09"
  },
  screen: {
    holderAgent: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8",
    agentControls: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u64CD\u4F5C\u4E2D",
    autoOpenMenu: "Screen \u3092\u81EA\u52D5\u3067\u958B\u304F",
    imageSwitchBody: (current, target) => `\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9\u306F\u307E\u3060 ${current} \u3067\u52D5\u4F5C\u3057\u3066\u304A\u308A\u3001\u30C7\u30B9\u30AF\u30C8\u30C3\u30D7\u304C\u3042\u308A\u307E\u305B\u3093\u3002${target} \u306B\u5207\u308A\u66FF\u3048\u308B\u3068\u3001\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u6B21\u306B\u30BF\u30FC\u30DF\u30CA\u30EB\u3092\u4F7F\u3046\u3068\u304D\u306B\u30B3\u30F3\u30C6\u30CA\u304C\u518D\u4F5C\u6210\u3055\u308C\u307E\u3059\u3002/root \u3068 /workspace \u306E\u30D5\u30A1\u30A4\u30EB\u306F\u3053\u306E\u30DE\u30B7\u30F3\u306B\u6B8B\u308A\u3001\u30B3\u30F3\u30C6\u30CA\u5185\u306B\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3057\u305F\u30D1\u30C3\u30B1\u30FC\u30B8\u306F\u5FC5\u8981\u306B\u5FDC\u3058\u3066\u518D\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3055\u308C\u307E\u3059\u3002`,
    installHint: "Hermes \u3092\u5B9F\u884C\u3057\u3066\u3044\u308B\u30E6\u30FC\u30B6\u30FC\u3068\u3057\u3066\u30DE\u30B7\u30F3\u4E0A\u3067\u5B9F\u884C\u3055\u308C\u307E\u3059\u3002sudo \u306F Hermes \u7D4C\u7531\u3067\u4E00\u5EA6\u3060\u3051\u6C42\u3081\u3089\u308C\u307E\u3059\u3002",
    managedNotIncludedBody: "Hermes Cloud \u3067\u306F\u3001\u30E1\u30E2\u30EA\u304C 8 GB \u4EE5\u4E0A\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B Screen \u304C\u542B\u307E\u308C\u307E\u3059\u3002\u3053\u308C\u3088\u308A\u5C0F\u3055\u3044\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F\u30A4\u30F3\u30B9\u30C8\u30FC\u30EB\u3067\u304D\u307E\u305B\u3093\u3002",
    managedNotIncludedTitle: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u306F Screen \u304C\u542B\u307E\u308C\u3066\u3044\u307E\u305B\u3093",
    needsHttps: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u753B\u9762\u306B\u306F\u5B89\u5168\u306A\u63A5\u7D9A\u304C\u5FC5\u8981\u3067\u3059\u3002\u8868\u793A\u3059\u308B\u306B\u306F\u3001Webapp \u3092 HTTPS \u304B 127.0.0.1 \u3078\u306E SSH \u30C8\u30F3\u30CD\u30EB\u7D4C\u7531\u3067\u958B\u3044\u3066\u304F\u3060\u3055\u3044\u3002",
    noPackageManager: "\u30DE\u30B7\u30F3\u306B\u5BFE\u5FDC\u3059\u308B\u30D1\u30C3\u30B1\u30FC\u30B8\u30DE\u30CD\u30FC\u30B8\u30E3\u30FC (apt, dnf, pacman) \u304C\u898B\u3064\u304B\u308A\u307E\u305B\u3093\u3002",
    notInstalledBody: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306B\u753B\u9762\u3092\u4E0E\u3048\u308B\u306B\u306F\u3001\u30DE\u30B7\u30F3\u306B TigerVNC \u3068 Xfce \u30B3\u30A2\u304C\u5FC5\u8981\u3067\u3059\u3002\u30DE\u30B7\u30F3\u3067\u5B9F\u884C:",
    openNeedsUpdate: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u753B\u9762\u3092\u958B\u304F\u306B\u306F Hermes Desktop \u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
    portalUnavailable: "Screen \u3092\u4F7F\u3046\u306B\u306F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E Hermes \u3092\u66F4\u65B0\u3057\u3066\u304F\u3060\u3055\u3044",
    portalWatching: "\u30E9\u30A4\u30D6 \xB7 \u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u304C\u64CD\u4F5C\u4E2D",
    stoppedBody: "\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306E\u30C7\u30B9\u30AF\u30C8\u30C3\u30D7\u3092\u8D77\u52D5\u3059\u308B\u3068\u3001\u52D5\u4F5C\u3092\u898B\u5B88\u308A\u3001\u5FC5\u8981\u306A\u3068\u304D\u306B\u64CD\u4F5C\u3092\u5F15\u304D\u7D99\u3052\u307E\u3059\u3002",
    unsupportedBody: "\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u753B\u9762\u306F Linux \u30DE\u30B7\u30F3\u3067\u52D5\u4F5C\u3057\u307E\u3059\u3002\u3053\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u306F\u30DE\u30B7\u30F3\u81EA\u8EAB\u306E\u30C7\u30A3\u30B9\u30D7\u30EC\u30A4\u3092\u4F7F\u3044\u307E\u3059\u3002",
    unsupportedTitle: "\u3053\u306E\u30DB\u30B9\u30C8\u306B\u306F\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u753B\u9762\u304C\u3042\u308A\u307E\u305B\u3093"
  },
  sections: {
    deleted: (name, count) => count === 0 ? `\u300C${name}\u300D\u3092\u524A\u9664\u3057\u307E\u3057\u305F` : `\u300C${name}\u300D\u3092\u524A\u9664\u3057\u307E\u3057\u305F \u2014 ${count} \u4EF6\u306E\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u672A\u5206\u985E\u306B\u79FB\u52D5\u3057\u307E\u3057\u305F`,
    emptyHint: "\u3053\u3053\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u30C9\u30E9\u30C3\u30B0",
    headingTip: "\u3053\u3053\u306B\u30A8\u30FC\u30B8\u30A7\u30F3\u30C8\u3092\u30C9\u30ED\u30C3\u30D7 \xB7 \u30C0\u30D6\u30EB\u30AF\u30EA\u30C3\u30AF\u3067\u540D\u524D\u3092\u5909\u66F4"
  }
};
var zh = {
  avatar: {
    blobFromName: "\u6591\u70B9\u8138 \u2014 \u6839\u636E\u667A\u80FD\u4F53\u540D\u79F0\u7ED8\u5236",
    pickPet: "\u9009\u62E9\u4E00\u53EA\u5BA0\u7269\u4F5C\u4E3A\u6B64\u667A\u80FD\u4F53\u7684\u5934\u50CF\u3002",
    tabBot: "\u667A\u80FD\u4F53",
    unlockFollowsName: "\u89E3\u9501 \u2014 \u9762\u5B54\u518D\u6B21\u8DDF\u968F\u667A\u80FD\u4F53\u540D\u79F0"
  },
  bot: {
    attentionBlocked: "\u667A\u80FD\u4F53\u5DF2\u88AB\u963B\u6B62 \u2014 \u8BF7\u67E5\u770B\u5176\u6700\u540E\u4E00\u6761\u6D88\u606F",
    attentionProviderAuth: "\u8BF7\u4E3A\u6B64\u667A\u80FD\u4F53\u91CD\u65B0\u767B\u5F55",
    createFailed: "\u6682\u65F6\u65E0\u6CD5\u521B\u5EFA\u667A\u80FD\u4F53",
    createFirstHint: "\u6253\u5F00\u667A\u80FD\u4F53\u9762\u677F\uFF0C\u70B9\u51FB\u201C\u65B0\u5EFA\u667A\u80FD\u4F53\u201D\u3002",
    deleteTitle: "\u5220\u9664\u667A\u80FD\u4F53\uFF1F",
    descriptionHint: "\u7559\u7A7A\u5219\u6839\u636E\u667A\u80FD\u4F53\u7684\u540D\u79F0\u548C\u63CF\u8FF0\u751F\u6210\u3002",
    editTitle: "\u7F16\u8F91\u667A\u80FD\u4F53",
    groupsLoadFailed: "\u65E0\u6CD5\u52A0\u8F7D\u667A\u80FD\u4F53\u7684\u7FA4\u804A",
    helpPromptPlaceholder: "\u8FD9\u4E2A\u667A\u80FD\u4F53\u5E94\u8BE5\u5E2E\u4F60\u505A\u4EC0\u4E48\uFF1F",
    hiddenToast: (name) => `\u5DF2\u9690\u85CF ${name} \u2014 \u70B9\u51FB\u667A\u80FD\u4F53\u6807\u9898\u680F\u7684\u773C\u775B\u6309\u94AE\u53EF\u67E5\u770B\u9690\u85CF\u7684\u667A\u80FD\u4F53`,
    loadFailed: "\u65E0\u6CD5\u52A0\u8F7D\u667A\u80FD\u4F53",
    metadataLoadFailed: "\u65E0\u6CD5\u52A0\u8F7D\u667A\u80FD\u4F53\u5143\u6570\u636E",
    newChatWith: "\u4E0E\u6B64\u667A\u80FD\u4F53\u5F00\u65B0\u804A\u5929",
    newTitle: "\u65B0\u5EFA\u667A\u80FD\u4F53",
    openAnotherChatUnsupported: "\u8BF7\u66F4\u65B0 Hermes Desktop \u4EE5\u6253\u5F00\u53E6\u4E00\u4E2A\u667A\u80FD\u4F53\u804A\u5929\u3002",
    openBotChat: "\u6253\u5F00\u667A\u80FD\u4F53\u804A\u5929",
    openBotChatInNewTab: "\u5728\u65B0\u6807\u7B7E\u9875\u4E2D\u6253\u5F00\u667A\u80FD\u4F53\u804A\u5929",
    openGateways: "\u6253\u5F00\u673A\u5668",
    openNeedsUpdateTitle: "\u8FD9\u4E2A\u667A\u80FD\u4F53\u8FD0\u884C\u5728\u8F83\u65E7\u7684 Hermes \u4E0A",
    openUnreachableTitle: "Hermes \u65E0\u6CD5\u8FDE\u63A5\u5230\u8FD0\u884C\u8FD9\u4E2A\u667A\u80FD\u4F53\u7684\u7535\u8111",
    remoteConnectionsUnsupported: "\u8BF7\u66F4\u65B0 Hermes Desktop \u4EE5\u4E0E\u5176\u4ED6\u8FDE\u63A5\u4E0A\u7684\u667A\u80FD\u4F53\u804A\u5929\u3002"
  },
  canonical: {
    createDuplicateMember: "\u5728\u6B64\u673A\u5668\u4E0A\u6258\u7BA1\u7684\u7FA4\u804A\u4E2D\u7684\u667A\u80FD\u4F53\u9700\u8981\u4F7F\u7528\u4E0D\u540C\u7684\u8EAB\u4EFD\u548C\u540D\u79F0\u6807\u8BC6\uFF1B@all \u548C @everyone \u4E3A\u4FDD\u7559\u540D\u79F0\u3002",
    createEnded: "Hermes \u62D2\u7EDD\u4E86\u6B64\u7FA4\u804A\uFF0C\u5B83\u53EF\u80FD\u5DF2\u5728\u5176\u4ED6\u5730\u65B9\u88AB\u66F4\u6539\u6216\u79FB\u9664\u3002\u8BF7\u91CD\u8BD5\u4EE5\u65B0\u5EFA\u4E00\u4E2A\u3002",
    createGroupSize: "\u5728\u6B64\u673A\u5668\u4E0A\u6258\u7BA1\u7684\u7FA4\u804A\u9700\u8981 2 \u5230 6 \u4E2A\u667A\u80FD\u4F53\u3002",
    createOtherConnection: "\u5728\u6B64\u673A\u5668\u4E0A\u6258\u7BA1\u7684\u7FA4\u804A\u53EA\u80FD\u52A0\u5165\u6B64\u8FDE\u63A5\u4E0A\u7684\u667A\u80FD\u4F53\u3002",
    createRefused: "Hermes \u65E0\u6CD5\u521B\u5EFA\u6B64\u7FA4\u804A\u3002",
    createUncertain: "Hermes \u6CA1\u6709\u54CD\u5E94\uFF0C\u6B64\u7FA4\u804A\u53EF\u80FD\u5DF2\u7ECF\u521B\u5EFA\u3002\u8BF7\u91CD\u8BD5\u4EE5\u6253\u5F00\u5B83\uFF0C\u4E0D\u4F1A\u91CD\u590D\u521B\u5EFA\u3002",
    disbandMemberHomeUnknown: "\u7FA4\u804A\u53EF\u80FD\u4ECD\u5728\u8FD0\u884C\uFF0C\u4F46\u5176\u4E2D\u4E00\u4E2A\u667A\u80FD\u4F53\u5DF2\u4E0D\u5728\u8FD0\u884C\u7FA4\u804A\u7684\u7535\u8111\u7684\u914D\u7F6E\u4E2D\u3002\u8BF7\u5C06\u8BE5\u667A\u80FD\u4F53\u91CD\u65B0\u52A0\u5165 hosted_rooms.profiles\uFF0C\u4EE5\u4FBF\u786E\u8BA4\u5176\u5DF2\u505C\u6B62\uFF0C\u7136\u540E\u518D\u6B21\u5C1D\u8BD5\u89E3\u6563\u3002",
    disbandServiceRequired: "\u5FC5\u987B\u5728\u8FD0\u884C\u6B64\u7FA4\u804A\u7684\u7535\u8111\u4E0A\u542F\u52A8 Hermes\uFF0C\u624D\u80FD\u505C\u6B62\u667A\u80FD\u4F53\u5E76\u64A4\u9500\u5176\u8BBF\u95EE\u6743\u9650\u3002\u8BF7\u5728\u90A3\u53F0\u7535\u8111\u4E0A\u542F\u52A8\u6216\u91CD\u65B0\u8FDE\u63A5 Hermes\uFF0C\u7136\u540E\u91CD\u8BD5\u89E3\u6563\u3002",
    disbandStopPending: "\u6B64\u7FA4\u804A\u4E2D\u7684\u667A\u80FD\u4F53\u5C1A\u672A\u5168\u90E8\u786E\u8BA4\u5DF2\u505C\u6B62\u3002\u8BF7\u5728\u5168\u90E8\u786E\u8BA4\u540E\u518D\u6B21\u5C1D\u8BD5\u89E3\u6563\u3002\u5982\u679C\u7FA4\u804A\u4E2D\u4E3A\u7B49\u5F85\u5904\u7406\u7684\u56DE\u5408\u63D0\u4F9B\u4E86\u91CD\u8BD5\u6216\u4E22\u5F03\u64CD\u4F5C\uFF0C\u53EF\u4EE5\u4F7F\u7528\u8FD9\u4E9B\u64CD\u4F5C\u3002",
    disbandUnconfirmed: "\u65E0\u6CD5\u786E\u8BA4\u7FA4\u804A\u662F\u5426\u5DF2\u7ECF\u7ED3\u675F\u3002\u67D0\u4E2A\u667A\u80FD\u4F53\u7684\u7535\u8111\u53EF\u80FD\u5904\u4E8E\u4F11\u7720\u6216\u79BB\u7EBF\u72B6\u6001\u3002\u8BF7\u5728\u5B83\u6062\u590D\u8FDE\u63A5\u540E\u91CD\u8BD5\u3002",
    discardWarning: "\u53EF\u80FD\u5DF2\u7ECF\u4EA7\u751F\u4E86\u66F4\u6539\uFF0C\u4E22\u5F03\u4E0D\u4F1A\u64A4\u9500\u8FD9\u4E9B\u66F4\u6539\u3002\u5BF9\u4E8E\u5176\u4ED6\u7535\u8111\u4E0A\u7684\u667A\u80FD\u4F53\uFF0C\u4E22\u5F03\u4F1A\u7B49\u5F85\u8BE5\u7535\u8111\u786E\u8BA4\u56DE\u5408\u5DF2\u505C\u6B62\u6216\u4ECE\u672A\u5F00\u59CB\u3002",
    driverUnavailable: "\u6B64\u7FA4\u804A\u6682\u4E0D\u53EF\u7528\u3002\u8BF7\u66F4\u65B0\u8FD0\u884C\u5B83\u7684\u673A\u5668\u4E0A\u7684 Hermes\uFF0C\u6216\u91CD\u65B0\u8FDE\u63A5\u8BE5\u673A\u5668\u3002",
    groupDriverStopped: "\u6682\u65F6\u65E0\u6CD5\u5728\u6B64\u6253\u5F00\u7FA4\u804A\uFF1A\u6B64\u8FDE\u63A5\u7684\u673A\u5668\u4E0A\u6CA1\u6709\u8FD0\u884C\u7FA4\u804A\u3002\u8BF7\u5728\u90A3\u53F0\u673A\u5668\u4E0A\u91CD\u542F\u6216\u66F4\u65B0 Hermes\uFF0C\u7136\u540E\u518D\u8BD5\u4E00\u6B21\u3002\u4E0D\u4F1A\u4E22\u5931\u4EFB\u4F55\u5185\u5BB9\uFF1A\u4E4B\u524D\u7684\u6D88\u606F\u4ECD\u4FDD\u7559\u5728\u539F\u5904\u3002",
    groupsUnreachable: "\u65E0\u6CD5\u8FDE\u63A5\u5230\u6B64\u8FDE\u63A5\u7684\u673A\u5668\u6765\u6253\u5F00\u8FD9\u4E2A\u7FA4\u804A\u3002\u8BF7\u786E\u8BA4\u90A3\u53F0\u673A\u5668\u4E0A\u7684 Hermes \u6B63\u5728\u8FD0\u884C\u4E14\u4F60\u5DF2\u8FDE\u63A5\uFF0C\u7136\u540E\u518D\u8BD5\u4E00\u6B21\u3002\u4E0D\u4F1A\u4E22\u5931\u4EFB\u4F55\u5185\u5BB9\uFF1A\u4E4B\u524D\u7684\u6D88\u606F\u4ECD\u4FDD\u7559\u5728\u539F\u5904\u3002",
    legacyRoom: "\u8FD9\u4E2A\u7FA4\u804A\u7531 Desktop \u81EA\u5DF1\u8FD0\u884C\uFF0C\u56E0\u6B64\u65E0\u6CD5\u5728\u6B64\u673A\u5668\u4E0A\u7EE7\u7EED\u3002\u7528\u76F8\u540C\u7684\u667A\u80FD\u4F53\u5F00\u59CB\u4E00\u4E2A\u65B0\u7FA4\u7EC4\uFF1A\u5173\u95ED Desktop \u540E\u5B83\u4ECD\u4F1A\u7EE7\u7EED\u5DE5\u4F5C\u3002\u4E4B\u524D\u7684\u6D88\u606F\u4E0D\u4F1A\u590D\u5236\u5230\u65B0\u7FA4\u7EC4\u3002",
    legacyRoomBlocked: "\u8FD9\u4E2A\u7FA4\u804A\u7531 Desktop \u81EA\u5DF1\u8FD0\u884C\uFF0C\u56E0\u6B64\u65E0\u6CD5\u5728\u6B64\u673A\u5668\u4E0A\u7EE7\u7EED\uFF0C\u800C\u4E14\u8FD9\u4E9B\u667A\u80FD\u4F53\u76EE\u524D\u65E0\u6CD5\u7EC4\u6210\u5728\u6B64\u673A\u5668\u4E0A\u6258\u7BA1\u7684\u7FA4\u804A\uFF08\u539F\u56E0\u89C1\u4E0B\u65B9\uFF09\u3002\u8BF7\u5F00\u59CB\u4E00\u4E2A\u65B0\u7FA4\u804A\u5E76\u9009\u62E9\u5B83\u7684\u667A\u80FD\u4F53\u3002\u4E4B\u524D\u7684\u6D88\u606F\u4E0D\u4F1A\u590D\u5236\u5230\u65B0\u7FA4\u7EC4\u3002",
    legacyRoomElsewhere: "\u8FD9\u4E2A\u7FA4\u804A\u65E0\u6CD5\u5728\u6B64\u7EE7\u7EED\uFF1A\u5B83\u5305\u542B\u5176\u4ED6\u7535\u8111\u4E0A\u7684\u667A\u80FD\u4F53\uFF0C\u800C\u5728\u6B64\u673A\u5668\u4E0A\u6258\u7BA1\u7684\u7FA4\u804A\u53EA\u80FD\u52A0\u5165\u540C\u4E00\u4E2A\u8FDE\u63A5\u4E0A\u7684\u667A\u80FD\u4F53\u3002\u8BF7\u5207\u6362\u5230\u8FD9\u4E9B\u667A\u80FD\u4F53\u6240\u5728\u7684\u8FDE\u63A5\u5E76\u5728\u90A3\u91CC\u5F00\u59CB\u7FA4\u7EC4\uFF0C\u6216\u8005\u7528\u6B64\u8FDE\u63A5\u4E0A\u7684\u667A\u80FD\u4F53\u5F00\u59CB\u4E00\u4E2A\u65B0\u7FA4\u804A\u3002\u4E4B\u524D\u7684\u6D88\u606F\u4E0D\u4F1A\u590D\u5236\u5230\u65B0\u7FA4\u7EC4\u3002",
    otherConnections: "\u5176\u4ED6\u8FDE\u63A5\u4E0A\u7684\u667A\u80FD\u4F53\uFF1A{connections}",
    peerJoinChanged: "{name} \u65E0\u6CD5\u52A0\u5165\u6B64\u7FA4\u804A\uFF1A\u81EA\u7FA4\u804A\u521B\u5EFA\u4EE5\u6765\uFF0C\u5B83\u6240\u5728\u7535\u8111\u4E0A\u7684\u667A\u80FD\u4F53\u8BBE\u7F6E\u5DF2\u66F4\u6539\u3002\u8981\u52A0\u5165\u5B83\uFF0C\u8BF7\u5F00\u59CB\u4E00\u4E2A\u65B0\u7FA4\u804A\u3002",
    peerStartWithoutConfirm: "\u5C06\u7528\u5176\u4ED6\u667A\u80FD\u4F53\u521B\u5EFA\u65B0\u7FA4\u804A\u3002\u53EA\u6709\u5B83\u4EEC\u5168\u90E8\u52A0\u5165\uFF0C\u4E14\u539F\u7FA4\u804A\u6240\u6709\u6210\u5458\u786E\u8BA4\u505C\u6B62\u5E76\u64A4\u9500\u8BBF\u95EE\u6743\u9650\u540E\uFF0C\u539F\u7FA4\u804A\u624D\u4F1A\u7ED3\u675F\u3002\u4EFB\u4E00\u6B65\u9AA4\u5931\u8D25\u90FD\u4F1A\u4FDD\u7559\u4E24\u4E2A\u7FA4\u804A\u3002\u4E4B\u524D\u7684\u6D88\u606F\u4E0D\u4F1A\u590D\u5236\u3002 \u521B\u5EFA\u540E\u518D\u6B21\u4F7F\u7528\u6B64\u64CD\u4F5C\u4F1A\u521B\u5EFA\u53E6\u4E00\u4E2A\u7FA4\u804A\u3002",
    peerStartWithoutRetry: "\u8BF7\u5728\u65B0\u7FA4\u804A\u4E2D\u5BF9\u8FD9\u4E9B\u667A\u80FD\u4F53\u4F7F\u7528\u201C\u91CD\u8BD5\u201D\u3002",
    peerTargetSetup: "{connection} \u76EE\u524D\u8FD8\u65E0\u6CD5\u8BA9\u667A\u80FD\u4F53\u52A0\u5165\u5176\u4ED6\u7535\u8111\u4E0A\u7684\u7FA4\u804A\u3002{reason}",
    readTimedOut: "Hermes \u672A\u53CA\u65F6\u54CD\u5E94\u3002\u5B83\u53EF\u80FD\u6B63\u5728\u7B49\u5F85\u67D0\u4E2A\u667A\u80FD\u4F53\u7684\u7535\u8111\u54CD\u5E94\u3002\u8BF7\u9009\u62E9\u201C\u5237\u65B0\u201D\u91CD\u8BD5\u3002",
    reasonAgentBlocked: "\u667A\u80FD\u4F53\u5DF2\u88AB\u963B\u6B62\u8FD0\u884C",
    reasonGatewayRestarted: "\u667A\u80FD\u4F53\u6240\u5728\u673A\u5668\u4E0A\u7684 Hermes \u5DF2\u91CD\u542F",
    reasonMemberUnavailable: "\u667A\u80FD\u4F53\u4E0D\u53EF\u7528",
    reasonPrepareFailed: "\u65E0\u6CD5\u542F\u52A8\u667A\u80FD\u4F53",
    reasonRuntimeOffline: "\u667A\u80FD\u4F53\u5DF2\u79BB\u7EBF",
    reasonSlotWait: "\u8FD0\u884C\u4E2D\u7684\u667A\u80FD\u4F53\u8FC7\u591A",
    reasonTargetBusy: "\u667A\u80FD\u4F53\u6B63\u5FD9",
    reasonTargetScope: "\u667A\u80FD\u4F53\u65E0\u6CD5\u8BBF\u95EE\u5176\u51ED\u636E",
    sendRefused: "Hermes \u62D2\u7EDD\u4E86\u8FD9\u6761\u6D88\u606F\u3002\u8BF7\u7F16\u8F91\u540E\u91CD\u65B0\u53D1\u9001\u3002",
    turnNoAnswer: "\u667A\u80FD\u4F53\u672A\u53CA\u65F6\u54CD\u5E94"
  },
  cron: {
    botChatTarget: (bot) => `${bot} \u7684\u804A\u5929\uFF08\u667A\u80FD\u4F53\u4F1A\u56DE\u5E94\uFF09`,
    detailDescription: "\u6B64\u8BA1\u5212\u7684\u5185\u5BB9\u548C\u4E0B\u6B21\u8FD0\u884C\u65F6\u95F4\u3002",
    filterHint: "\u6B64\u667A\u80FD\u4F53\u6709\u8BA1\u5212\uFF0C\u4F46\u6CA1\u6709\u4E00\u4E2A\u5E26\u6709\u5B83\u7684\u6807\u8BB0\u3002\u5C06\u8BA1\u5212\u547D\u540D\u4E3A\u201C[bot:<\u540D\u79F0>] \u2026\u201D\u5373\u53EF\u663E\u793A\u5728\u8FD9\u91CC\uFF0C\u4E5F\u53EF\u4EE5\u5728\u4E0B\u65B9\u7684\u8BA1\u5212\u4E2D\u67E5\u770B\u3002",
    instructionNul: "\u8BA1\u5212\u6307\u4EE4\u4E0D\u80FD\u5305\u542B NUL (U+0000)\u3002",
    legacyUnsafe: "\u4E3A\u5B89\u5168\u8D77\u89C1\u5DF2\u6682\u505C\uFF1A\u8BF7\u5220\u9664\u5E76\u91CD\u65B0\u521B\u5EFA\u6B64\u65E7\u8BA1\u5212\uFF0C\u7136\u540E\u518D\u8FD0\u884C\u3002",
    nameNul: "\u8BA1\u5212\u540D\u79F0\u4E0D\u80FD\u5305\u542B NUL (U+0000)\u3002",
    needsRosterFirst: "\u8FD9\u4E2A\u667A\u80FD\u4F53\u9700\u8981\u5148\u51FA\u73B0\u5728\u540D\u518C\u4E2D\u3002",
    staleNotice: "\u65E0\u6CD5\u5237\u65B0\u8BA1\u5212\u3002\u663E\u793A\u7684\u662F\u4E0A\u4E00\u6B21\u83B7\u53D6\u7684\u5217\u8868\u3002",
    untitled: "\u672A\u547D\u540D\u8BA1\u5212"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `\u5728 ${local ? "\u6B64\u8BBE\u5907" : owner} \u4E0A\u8FD0\u884C\uFF0C\u5373\u4F7F\u6B64\u684C\u9762\u7AEF\u5DF2\u5173\u95ED\u3002\u5176\u4ED6\u7535\u8111\u4E0A\u7684\u667A\u80FD\u4F53\u4EC5\u63A5\u6536\u6587\u672C\u3002`,
    ownerCannotSeatPeers: (place) => `${place} \u4E0A\u7684 Hermes \u6682\u65F6\u65E0\u6CD5\u8BA9\u5176\u4ED6\u7535\u8111\u4E0A\u7684\u667A\u80FD\u4F53\u52A0\u5165\u3002\u8BF7\u5728\u90A3\u91CC\u66F4\u65B0 Hermes \u5E76\u8FD0\u884C\u5176\u7F51\u5173\uFF08hermes gateway run\uFF09\uFF0C\u7136\u540E\u91CD\u8BD5\u3002`,
    peerGatewayChanged: (place) => `${place} \u73B0\u5728\u8FD0\u884C\u7684 Hermes \u5B89\u88C5\u4E0E\u6B64\u667A\u80FD\u4F53\u6765\u6E90\u7684\u4E0D\u540C\u3002\u8BF7\u91CD\u65B0\u8FDE\u63A5\uFF0C\u7136\u540E\u91CD\u8BD5\u3002`,
    peerRouteMissing: "\u6240\u9009\u667A\u80FD\u4F53\u7684\u7535\u8111\u672A\u8FDE\u63A5\u3002\u8BF7\u91CD\u65B0\u8FDE\u63A5\uFF0C\u7136\u540E\u91CD\u8BD5\u3002",
    pickBots: (max) => `\u9009\u62E9 2\u2013${max} \u4E2A\u667A\u80FD\u4F53\u3002`,
    selectionElsewhere: (connection) => `\u8FD9\u4E9B\u667A\u80FD\u4F53\u90FD\u5728 ${connection} \u4E0A\u3002\u8BF7\u6DFB\u52A0\u4E00\u4E2A\u6B64\u8FDE\u63A5\u4E0A\u7684\u667A\u80FD\u4F53\uFF0C\u6216\u5207\u6362\u5230 ${connection} \u6765\u521B\u5EFA\u53EA\u5305\u542B\u5176\u667A\u80FD\u4F53\u7684\u7FA4\u7EC4\u3002`
  },
  editor: {
    cloneFrom: "\u4ECE\u667A\u80FD\u4F53\u514B\u9686",
    cloneFromOn: (target) => `\u4ECE\u667A\u80FD\u4F53\u514B\u9686\uFF08\u4F4D\u4E8E ${target}\uFF09`,
    createBot: "\u521B\u5EFA\u667A\u80FD\u4F53",
    created: (name) => `\u5DF2\u521B\u5EFA\u667A\u80FD\u4F53\u201C${name}\u201D`,
    createdOn: (name, target) => `\u5DF2\u5728 ${target} \u4E0A\u521B\u5EFA\u667A\u80FD\u4F53\u201C${name}\u201D`,
    freshProfile: "\u65B0\u667A\u80FD\u4F53\uFF08\u5185\u7F6E\u6280\u80FD\uFF09",
    fullConfigHint: "\u5B8C\u6574\u914D\u7F6E\u9700\u8981\u66F4\u65B0\u7248\u672C\u7684 Hermes\uFF08\u8BF7\u66F4\u65B0 Hermes\uFF0C\u7136\u540E\u91CD\u542F Hermes\uFF09\u3002",
    gatewayDefault: "\u673A\u5668\u9ED8\u8BA4\u503C",
    inheritLaunch: "\u7EE7\u627F\uFF08\u542F\u52A8\u667A\u80FD\u4F53\uFF09",
    inheritedModel: "\u7EE7\u627F\u542F\u52A8\u65F6\u7684\u667A\u80FD\u4F53",
    mcpHint: "\u5DF2\u914D\u7F6E\u7684\u670D\u52A1\u5668\u4ECE\u4E3B\u667A\u80FD\u4F53\u590D\u5236\u3002\u53EF\u5728\u201C\u8FDE\u63A5\u201D\u9875\u9762\u6216\u901A\u8FC7 `hermes mcp add` \u6DFB\u52A0\u5176\u4ED6\u670D\u52A1\u5668\u3002",
    nameFirstHint: "\u8BF7\u5148\u4E3A\u667A\u80FD\u4F53\u547D\u540D\uFF0C\u6253\u5F00\u6B64\u6807\u7B7E\u9875\u65F6\u5C06\u521B\u5EFA\u8349\u7A3F\u667A\u80FD\u4F53\uFF08\u53D6\u6D88\u65F6\u4F1A\u4E22\u5F03\uFF09\u3002",
    newerGateway: "\u80FD\u529B\u76EE\u5F55\u9700\u8981\u66F4\u65B0\u7248\u672C\u7684 Hermes\uFF08\u8BF7\u66F4\u65B0 Hermes\uFF0C\u7136\u540E\u91CD\u542F Hermes\uFF09\u3002",
    noImageModel: "\u6CA1\u6709\u53EF\u7528\u7684\u56FE\u50CF\u6A21\u578B\u3002\u5982\u679C\u521A\u542F\u7528\u6A21\u578B\u6216\u66F4\u65B0\u4E86 Hermes\uFF0C\u8BF7\u91CD\u542F Hermes\uFF1ACtrl+K \u2192\u201C\u91CD\u542F Hermes\u201D\u3002",
    remoteHint: (target) => `\u667A\u80FD\u4F53\u5C06\u5728 ${target} \u4E0A\u521B\u5EFA\uFF0C\u5E76\u4F5C\u4E3A\u8FDE\u63A5\u667A\u80FD\u4F53\u663E\u793A\u5728\u540D\u518C\u4E2D\u3002\u804A\u5929\u5C06\u8DEF\u7531\u5230\u8BE5\u673A\u5668\u3002`,
    shareKeys: "\u4E0E\u4E3B\u667A\u80FD\u4F53\u5171\u4EAB\u5BC6\u94A5\u548C\u8D26\u6237",
    shareKeysHint: "\u767B\u5F55\u4FE1\u606F\u4E0E\u4E3B\u667A\u80FD\u4F53\u4FDD\u6301\u5171\u4EAB\u800C\u975E\u590D\u5236\uFF0C\u4EE4\u724C\u5237\u65B0\u4E0D\u4F1A\u4F7F\u53E6\u4E00\u65B9\u5931\u6548\u3002\u5982\u679C\u65B0\u667A\u80FD\u4F53\u57FA\u4E8E\u53E6\u4E00\u4E2A\u62E5\u6709\u81EA\u5DF1\u767B\u5F55\u4FE1\u606F\u7684\u667A\u80FD\u4F53\uFF08\u88AB\u514B\u9686\u7684\u667A\u80FD\u4F53\uFF1B\u4E0D\u514B\u9686\u65F6\u5219\u4E3A\u521B\u5EFA\u5B83\u7684\u547D\u540D\u667A\u80FD\u4F53\uFF09\uFF0C\u5219\u4F1A\u6539\u4E3A\u83B7\u5F97\u8FD9\u4E9B\u767B\u5F55\u4FE1\u606F\u7684\u526F\u672C\u3002API \u5BC6\u94A5\u5728\u4E24\u79CD\u60C5\u51B5\u4E0B\u90FD\u4F1A\u590D\u5236\u3002\u53D6\u6D88\u52FE\u9009\u5219\u521B\u5EFA\u72EC\u7ACB\u526F\u672C\u3002\u65E0\u6CD5\u590D\u5236\u7684\u8BA2\u9605\u767B\u5F55\u4F1A\u6539\u4E3A\u4F7F\u7528\u4E3B\u667A\u80FD\u4F53\u4E2D\u7684\u767B\u5F55\u3002",
    shareKeysOn: (target) => `\u4E0E ${target} \u4E0A\u7684 default \u667A\u80FD\u4F53\u5171\u4EAB\u5BC6\u94A5\u548C\u8D26\u6237`
  },
  group: {
    activityBot: "\u67D0\u4E2A\u667A\u80FD\u4F53",
    activitySlotWait: "\u65E0\u6CD5\u5F00\u59CB \u2014 \u8FD0\u884C\u4E2D\u7684\u667A\u80FD\u4F53\u8FC7\u591A",
    allHeldStatus: (count) => `\u5168\u90E8 ${count} \u4E2A\u667A\u80FD\u4F53\u5DF2\u6682\u505C`,
    attachHint: "\u9644\u52A0\u6587\u4EF6 \u2014 \u6BCF\u4E2A\u56DE\u5E94\u7684\u667A\u80FD\u4F53\u90FD\u80FD\u770B\u5230",
    composerPlaceholder: "\u8BF4\u70B9\u4EC0\u4E48 \u2014 \u8FD9\u4E2A\u7FA4\u804A\u91CC\u7684\u6BCF\u4E2A\u667A\u80FD\u4F53\u90FD\u4F1A\u770B\u5230\u4F60\u7684\u6D88\u606F\u3002",
    createBotFirst: "\u8FD8\u6CA1\u6709\u667A\u80FD\u4F53\uFF0C\u8BF7\u5148\u521B\u5EFA\u4E00\u4E2A\u3002",
    noSeatableBots: "\u8FD9\u91CC\u8FD8\u6CA1\u6709\u53EF\u52A0\u5165\u7FA4\u804A\u7684\u667A\u80FD\u4F53\uFF1A",
    cannotJoinHere: "\u8FD9\u4E9B\u667A\u80FD\u4F53\u65E0\u6CD5\u5728\u6B64\u52A0\u5165\u7FA4\u804A\uFF1A",
    nonePicked: "\u5C1A\u672A\u9009\u62E9\u667A\u80FD\u4F53",
    unseatableHere: "\u8FD9\u53F0\u673A\u5668\u4E0A\u7684 Hermes \u4E0D\u4F1A\u8BA9\u5B83\u52A0\u5165\u7FA4\u804A\u2014\u2014\u5B83\u4E0D\u5728\u6B64\u5904\u63D0\u4F9B\uFF0C\u6216\u6B63\u5728\u505C\u7528",
    createDesc: (max) => `\u9009\u62E9 2\u2013${max} \u4E2A\u667A\u80FD\u4F53\u3002\u672C\u673A\u6210\u5458\u5173\u7CFB\u901A\u8FC7\u5404\u667A\u80FD\u4F53\u540C\u6B65\uFF1B\u5176\u4ED6\u7535\u8111\u4E0A\u667A\u80FD\u4F53\u7684\u6210\u5458\u5173\u7CFB\u4EC5\u4FDD\u5B58\u5728\u6B64\u7FA4\u804A\u4E2D\u3002`,
    created: (group, count) => `\u5DF2\u521B\u5EFA\u201C${group}\u201D\uFF0C\u5305\u542B ${count} \u4E2A\u667A\u80FD\u4F53`,
    deleteDesc: (group) => `\u8FD9\u5C06\u628A\u667A\u80FD\u4F53\u79FB\u51FA\u201C${group}\u201D\u5E76\u6E05\u9664\u7FA4\u804A\u7684\u5171\u4EAB\u5386\u53F2\u8BB0\u5F55\u3002\u667A\u80FD\u4F53\u53CA\u5176\u5355\u72EC\u804A\u5929\u4F1A\u4FDD\u7559\u3002`,
    disbandDescSuffix: (count) => ` \u7684\u5206\u7EC4\u5C06\u4ECE ${count} \u4E2A\u667A\u80FD\u4F53\u4E2D\u79FB\u9664\uFF0C\u5E76\u6E05\u7A7A\u5171\u4EAB\u7FA4\u804A\u65E5\u5FD7\u3002\u667A\u80FD\u4F53\u672C\u8EAB\u53CA\u5176\u5404\u7FA4\u7EC4\u4F1A\u8BDD\u90FD\u4F1A\u4FDD\u7559\u3002`,
    dropToRoom: "\u62D6\u653E\u4EE5\u9644\u52A0 \u2014 \u6BCF\u4E2A\u56DE\u5E94\u7684\u667A\u80FD\u4F53\u90FD\u80FD\u770B\u5230",
    everyoneMeta: "\u7FA4\u804A\u91CC\u7684\u6240\u6709\u667A\u80FD\u4F53",
    holdReleaseHint: "\u63D0\u53CA\u5DF2\u6682\u505C\u7684\u667A\u80FD\u4F53\uFF0C\u6216\u53D1\u9001 @all resume \u4EE5\u6062\u590D\u5B83\u4EEC\u3002",
    manageDesc: "\u4E00\u4E2A\u667A\u80FD\u4F53\u53EF\u4EE5\u52A0\u5165\u591A\u4E2A\u7FA4\u804A\u3002\u6210\u5458\u5173\u7CFB\u4F1A\u540C\u6B65\u5230\u6BCF\u53F0\u8BBE\u5907\u3002",
    manageMembersDesc: (max, group) => `\u4E3A\u201C${group}\u201D\u9009\u62E9 2\u2013${max} \u4E2A\u667A\u80FD\u4F53\u3002\u7FA4\u804A\u3001\u5386\u53F2\u8BB0\u5F55\u548C\u6210\u5458\u4F1A\u8BDD\u5747\u4FDD\u6301\u4E0D\u53D8\u3002`,
    memberCount: (count) => `${count} \u4E2A\u667A\u80FD\u4F53`,
    memberSizeError: (max) => `\u7FA4\u804A\u9700\u8981 2 \u5230 ${max} \u4E2A\u667A\u80FD\u4F53`,
    mentionBot: "\u6B64\u7FA4\u804A\u4E2D\u7684\u667A\u80FD\u4F53",
    needsYourInput: "\u6B64\u7FA4\u804A\u4E2D\u6709\u667A\u80FD\u4F53\u9700\u8981\u4F60\u8F93\u5165",
    noBots: "\u6B64\u7FA4\u804A\u4E2D\u6CA1\u6709\u667A\u80FD\u4F53",
    noBotsMatch: (query) => `\u6CA1\u6709\u5339\u914D\u201C${query}\u201D\u7684\u667A\u80FD\u4F53`,
    noMembersToSend: (group) => `${group} \u6CA1\u6709\u53EF\u53D1\u9001\u7684\u6210\u5458\u2014\u2014\u8BF7\u6DFB\u52A0\u667A\u80FD\u4F53\uFF0C\u5982\u679C\u6210\u5458\u4ECD\u5728\u52A0\u8F7D\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u8BE5\u7FA4\u804A\u3002`,
    searchToAdd: "\u641C\u7D22\u8981\u6DFB\u52A0\u7684\u667A\u80FD\u4F53",
    searchToAddPlaceholder: "\u641C\u7D22\u8981\u6DFB\u52A0\u7684\u667A\u80FD\u4F53\u2026",
    slashCommandsUnsupported: "\u7FA4\u804A\u4E0D\u652F\u6301\u659C\u6760\u547D\u4EE4\u3002\u8BF7\u6253\u5F00\u5355\u4E2A\u667A\u80FD\u4F53\u7684\u804A\u5929\u6765\u4F7F\u7528\u3002"
  },
  roster: {
    allGateways: "\u6240\u6709\u673A\u5668",
    allHidden: "\u6240\u6709\u667A\u80FD\u4F53\u90FD\u5DF2\u9690\u85CF",
    botsAndGroups: "\u667A\u80FD\u4F53\u548C\u7FA4\u804A",
    botsOnly: "\u4EC5\u667A\u80FD\u4F53",
    currentGateway: "\u5F53\u524D\u673A\u5668",
    emptyDesc: "\u521B\u5EFA\u4F60\u7684\u7B2C\u4E00\u4E2A\u667A\u80FD\u4F53\u3002",
    emptyTitle: "\u8FD8\u6CA1\u6709\u667A\u80FD\u4F53",
    gatewayRemoved: "\u673A\u5668\u5DF2\u79FB\u9664",
    newBotOrGroup: "\u65B0\u5EFA\u667A\u80FD\u4F53\u6216\u7FA4\u804A",
    noHiddenMatch: "\u6CA1\u6709\u5DF2\u9690\u85CF\u7684\u667A\u80FD\u4F53\u5339\u914D\u8FD9\u4E9B\u7B5B\u9009\u6761\u4EF6\u3002",
    noMatchFilters: "\u6CA1\u6709\u667A\u80FD\u4F53\u6216\u7FA4\u804A\u5339\u914D\u8FD9\u4E9B\u7B5B\u9009\u6761\u4EF6\u3002",
    noMatchFiltersOn: (gateway) => `${gateway} \u4E0A\u6CA1\u6709\u667A\u80FD\u4F53\u6216\u7FA4\u804A\u5339\u914D\u8FD9\u4E9B\u7B5B\u9009\u6761\u4EF6`,
    noMatchQuery: (query) => `\u6CA1\u6709\u667A\u80FD\u4F53\u6216\u7FA4\u804A\u5339\u914D\u201C${query}\u201D`,
    noMatchQueryOn: (query, gateway) => `${gateway} \u4E0A\u6CA1\u6709\u667A\u80FD\u4F53\u6216\u7FA4\u804A\u5339\u914D\u201C${query}\u201D`,
    rosterUnavailable: (reason) => `\u65E0\u6CD5\u83B7\u53D6\u540D\u5355\uFF1A${reason}\u3002\u5982\u679C Hermes \u7248\u672C\u4E0D\u652F\u6301 profiles.list\uFF0C\u8BF7\u66F4\u65B0\u5E76\u91CD\u542F Hermes\u3002`,
    search: "\u641C\u7D22\u667A\u80FD\u4F53\u548C\u7FA4\u804A",
    searchPlaceholder: "\u641C\u7D22\u667A\u80FD\u4F53\u548C\u7FA4\u804A\u2026",
    showHidden: "\u663E\u793A\u5DF2\u9690\u85CF\u7684\u667A\u80FD\u4F53",
    title: "\u667A\u80FD\u4F53",
    waitingForGateway: "\u6B63\u5728\u7B49\u5F85\u8FDE\u63A5\u5230\u673A\u5668\u2026\uFF08\u8FDC\u7A0B\u673A\u5668\u53EF\u80FD\u9700\u8981\u51E0\u79D2\uFF1B\u4F1A\u81EA\u52A8\u91CD\u8BD5\uFF09"
  },
  screen: {
    holderAgent: "\u667A\u80FD\u4F53",
    agentControls: "\u667A\u80FD\u4F53\u6B63\u5728\u63A7\u5236",
    autoOpenMenu: "\u667A\u80FD\u4F53\u4F7F\u7528\u5C4F\u5E55\u65F6\u81EA\u52A8\u6253\u5F00",
    imageSwitchBody: (current, target) => `\u6C99\u7BB1\u4ECD\u5728\u8FD0\u884C ${current}\uFF0C\u5176\u4E2D\u6CA1\u6709\u684C\u9762\u3002\u5207\u6362\u5230 ${target} \u540E\uFF0C\u667A\u80FD\u4F53\u4E0B\u6B21\u4F7F\u7528\u7EC8\u7AEF\u65F6\u4F1A\u91CD\u5EFA\u5BB9\u5668\uFF1A/root \u548C /workspace \u4E2D\u7684\u6587\u4EF6\u4FDD\u7559\u5728\u672C\u673A\uFF0C\u5BB9\u5668\u5185\u5B89\u88C5\u7684\u8F6F\u4EF6\u5305\u4F1A\u6309\u9700\u91CD\u65B0\u5B89\u88C5\u3002`,
    installHint: "\u5728\u673A\u5668\u4E0A\u4EE5\u8FD0\u884C Hermes \u7684\u7528\u6237\u8EAB\u4EFD\u6267\u884C\uFF1Bsudo \u53EA\u4F1A\u901A\u8FC7 Hermes \u8BE2\u95EE\u4E00\u6B21\u3002",
    managedNotIncludedBody: "Hermes Cloud \u4E3A\u5185\u5B58 8 GB \u53CA\u4EE5\u4E0A\u7684\u667A\u80FD\u4F53\u63D0\u4F9B\u5C4F\u5E55\uFF0C\u8F83\u5C0F\u7684\u667A\u80FD\u4F53\u65E0\u6CD5\u5B89\u88C5\u3002",
    managedNotIncludedTitle: "\u6B64\u667A\u80FD\u4F53\u4E0D\u5305\u542B\u5C4F\u5E55",
    needsHttps: "\u667A\u80FD\u4F53\u5C4F\u5E55\u9700\u8981\u5B89\u5168\u8FDE\u63A5\u3002\u8BF7\u901A\u8FC7 HTTPS \u6216\u5230 127.0.0.1 \u7684 SSH \u96A7\u9053\u6253\u5F00 Webapp \u540E\u67E5\u770B\u3002",
    noPackageManager: "\u673A\u5668\u4E0A\u672A\u627E\u5230\u53D7\u652F\u6301\u7684\u5305\u7BA1\u7406\u5668\uFF08apt\u3001dnf\u3001pacman\uFF09\u3002",
    notInstalledBody: "\u673A\u5668\u9700\u8981 TigerVNC \u548C Xfce \u6838\u5FC3\u7EC4\u4EF6\u624D\u80FD\u4E3A\u6B64\u667A\u80FD\u4F53\u63D0\u4F9B\u5C4F\u5E55\u3002\u5728\u673A\u5668\u4E0A\u8FD0\u884C:",
    openNeedsUpdate: "\u66F4\u65B0 Hermes Desktop \u4EE5\u6253\u5F00\u667A\u80FD\u4F53\u5C4F\u5E55\u3002",
    portalUnavailable: "\u66F4\u65B0\u667A\u80FD\u4F53\u7684 Hermes \u4EE5\u4F7F\u7528\u5C4F\u5E55",
    portalWatching: "\u76F4\u64AD \xB7 \u667A\u80FD\u4F53\u63A7\u5236\u4E2D",
    stoppedBody: "\u542F\u52A8\u6B64\u667A\u80FD\u4F53\u7684\u684C\u9762\uFF0C\u89C2\u770B\u5B83\u7684\u64CD\u4F5C\uFF0C\u5E76\u5728\u9700\u8981\u65F6\u63A5\u7BA1\u3002",
    unsupportedBody: "\u667A\u80FD\u4F53\u5C4F\u5E55\u5728 Linux \u673A\u5668\u4E0A\u8FD0\u884C\u3002\u6B64\u667A\u80FD\u4F53\u4F7F\u7528\u673A\u5668\u81EA\u8EAB\u7684\u663E\u793A\u5668\u3002",
    unsupportedTitle: "\u6B64\u4E3B\u673A\u6CA1\u6709\u667A\u80FD\u4F53\u5C4F\u5E55"
  },
  sections: {
    deleted: (name, count) => count === 0 ? `\u5DF2\u5220\u9664\u201C${name}\u201D` : `\u5DF2\u5220\u9664\u201C${name}\u201D \u2014 ${count} \u4E2A\u667A\u80FD\u4F53\u5DF2\u79FB\u81F3\u672A\u5206\u7C7B`,
    emptyHint: "\u5C06\u667A\u80FD\u4F53\u62D6\u5230\u6B64\u5904",
    headingTip: "\u5C06\u667A\u80FD\u4F53\u62D6\u653E\u5230\u6B64\u5904 \xB7 \u53CC\u51FB\u91CD\u547D\u540D"
  }
};
var zhHant = {
  avatar: {
    blobFromName: "\u6591\u9EDE\u81C9 \u2014 \u4F9D\u667A\u6167\u9AD4\u540D\u7A31\u7E6A\u88FD",
    pickPet: "\u9078\u64C7\u4E00\u96BB\u5BF5\u7269\u4F5C\u70BA\u6B64\u667A\u6167\u9AD4\u7684\u982D\u50CF\u3002",
    tabBot: "\u667A\u6167\u9AD4",
    unlockFollowsName: "\u89E3\u9396 \u2014 \u9762\u5B54\u518D\u6B21\u8DDF\u96A8\u667A\u6167\u9AD4\u540D\u7A31"
  },
  bot: {
    attentionBlocked: "\u667A\u6167\u9AD4\u5DF2\u88AB\u5C01\u9396 \u2014 \u8ACB\u67E5\u770B\u5176\u6700\u5F8C\u4E00\u5247\u8A0A\u606F",
    attentionProviderAuth: "\u8ACB\u70BA\u6B64\u667A\u6167\u9AD4\u91CD\u65B0\u767B\u5165",
    createFailed: "\u66AB\u6642\u7121\u6CD5\u5EFA\u7ACB\u667A\u6167\u9AD4",
    createFirstHint: "\u958B\u555F\u667A\u6167\u9AD4\u9762\u677F\uFF0C\u9EDE\u300C\u65B0\u589E\u667A\u6167\u9AD4\u300D\u3002",
    deleteTitle: "\u522A\u9664\u667A\u6167\u9AD4\uFF1F",
    descriptionHint: "\u7559\u7A7A\u5247\u4F9D\u667A\u6167\u9AD4\u7684\u540D\u7A31\u548C\u63CF\u8FF0\u7522\u751F\u3002",
    editTitle: "\u7DE8\u8F2F\u667A\u6167\u9AD4",
    groupsLoadFailed: "\u7121\u6CD5\u8F09\u5165\u667A\u6167\u9AD4\u7684\u7FA4\u7D44",
    helpPromptPlaceholder: "\u9019\u500B\u667A\u6167\u9AD4\u61C9\u8A72\u5E6B\u4F60\u505A\u4EC0\u9EBC\uFF1F",
    hiddenToast: (name) => `\u5DF2\u96B1\u85CF ${name} \u2014 \u9EDE\u64CA\u667A\u6167\u9AD4\u6A19\u984C\u5217\u7684\u773C\u775B\u6309\u9215\u53EF\u67E5\u770B\u96B1\u85CF\u7684\u667A\u6167\u9AD4`,
    loadFailed: "\u7121\u6CD5\u8F09\u5165\u667A\u6167\u9AD4",
    metadataLoadFailed: "\u7121\u6CD5\u8F09\u5165\u667A\u6167\u9AD4\u4E2D\u7E7C\u8CC7\u6599",
    newChatWith: "\u8207\u6B64\u667A\u6167\u9AD4\u958B\u65B0\u804A\u5929",
    newTitle: "\u65B0\u589E\u667A\u6167\u9AD4",
    openAnotherChatUnsupported: "\u8ACB\u66F4\u65B0 Hermes Desktop \u4EE5\u958B\u555F\u53E6\u4E00\u500B\u667A\u6167\u9AD4\u804A\u5929\u3002",
    openBotChat: "\u958B\u555F\u667A\u6167\u9AD4\u804A\u5929",
    openBotChatInNewTab: "\u5728\u65B0\u5206\u9801\u4E2D\u958B\u555F\u667A\u6167\u9AD4\u804A\u5929",
    openGateways: "\u958B\u555F\u6A5F\u5668",
    openNeedsUpdateTitle: "\u9019\u500B\u667A\u6167\u9AD4\u904B\u884C\u5728\u8F03\u820A\u7684 Hermes \u4E0A",
    openUnreachableTitle: "Hermes \u7121\u6CD5\u9023\u7DDA\u5230\u904B\u884C\u9019\u500B\u667A\u6167\u9AD4\u7684\u96FB\u8166",
    remoteConnectionsUnsupported: "\u8ACB\u66F4\u65B0 Hermes Desktop \u4EE5\u8207\u5176\u4ED6\u9023\u7DDA\u4E0A\u7684\u667A\u6167\u9AD4\u804A\u5929\u3002"
  },
  canonical: {
    createDuplicateMember: "\u5728\u6B64\u6A5F\u5668\u4E0A\u8A17\u7BA1\u7684\u7FA4\u7D44\u804A\u5929\u4E2D\u7684\u667A\u6167\u9AD4\u9700\u8981\u4F7F\u7528\u4E0D\u540C\u7684\u8EAB\u5206\u548C\u4EE3\u7A31\uFF1B@all \u8207 @everyone \u70BA\u4FDD\u7559\u540D\u7A31\u3002",
    createEnded: "Hermes \u62D2\u7D55\u4E86\u6B64\u7FA4\u7D44\u804A\u5929\uFF0C\u5B83\u53EF\u80FD\u5DF2\u5728\u5176\u4ED6\u5730\u65B9\u88AB\u8B8A\u66F4\u6216\u79FB\u9664\u3002\u8ACB\u518D\u8A66\u4E00\u6B21\u4EE5\u5EFA\u7ACB\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u3002",
    createGroupSize: "\u5728\u6B64\u6A5F\u5668\u4E0A\u8A17\u7BA1\u7684\u7FA4\u7D44\u804A\u5929\u9700\u8981 2 \u5230 6 \u500B\u667A\u6167\u9AD4\u3002",
    createOtherConnection: "\u5728\u6B64\u6A5F\u5668\u4E0A\u8A17\u7BA1\u7684\u7FA4\u7D44\u804A\u5929\u53EA\u80FD\u52A0\u5165\u6B64\u9023\u7DDA\u4E0A\u7684\u667A\u6167\u9AD4\u3002",
    createRefused: "Hermes \u7121\u6CD5\u5EFA\u7ACB\u6B64\u7FA4\u7D44\u804A\u5929\u3002",
    createUncertain: "Hermes \u6C92\u6709\u56DE\u61C9\uFF0C\u6B64\u7FA4\u7D44\u804A\u5929\u53EF\u80FD\u5DF2\u7D93\u5EFA\u7ACB\u3002\u8ACB\u518D\u8A66\u4E00\u6B21\u4EE5\u958B\u555F\u5B83\uFF0C\u4E0D\u6703\u91CD\u8907\u5EFA\u7ACB\u3002",
    disbandMemberHomeUnknown: "\u7FA4\u7D44\u804A\u5929\u53EF\u80FD\u4ECD\u5728\u57F7\u884C\uFF0C\u4F46\u5176\u4E2D\u4E00\u500B\u667A\u6167\u9AD4\u5DF2\u4E0D\u5728\u57F7\u884C\u7FA4\u7D44\u804A\u5929\u7684\u96FB\u8166\u7684\u8A2D\u5B9A\u4E2D\u3002\u8ACB\u5C07\u8A72\u667A\u6167\u9AD4\u91CD\u65B0\u52A0\u5165 hosted_rooms.profiles\uFF0C\u4EE5\u4FBF\u78BA\u8A8D\u5176\u5DF2\u505C\u6B62\uFF0C\u7136\u5F8C\u518D\u6B21\u5617\u8A66\u89E3\u6563\u3002",
    disbandServiceRequired: "\u5FC5\u9808\u5728\u57F7\u884C\u6B64\u7FA4\u7D44\u804A\u5929\u7684\u96FB\u8166\u4E0A\u555F\u52D5 Hermes\uFF0C\u624D\u80FD\u505C\u6B62\u667A\u6167\u9AD4\u4E26\u64A4\u92B7\u5176\u5B58\u53D6\u6B0A\u3002\u8ACB\u5728\u90A3\u53F0\u96FB\u8166\u4E0A\u555F\u52D5\u6216\u91CD\u65B0\u9023\u7DDA\u81F3 Hermes\uFF0C\u518D\u91CD\u8A66\u89E3\u6563\u3002",
    disbandStopPending: "\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u7684\u667A\u6167\u9AD4\u5C1A\u672A\u5168\u90E8\u78BA\u8A8D\u5DF2\u505C\u6B62\u3002\u8ACB\u5728\u5168\u90E8\u78BA\u8A8D\u5F8C\u518D\u6B21\u5617\u8A66\u89E3\u6563\u3002\u5982\u679C\u7FA4\u7D44\u804A\u5929\u4E2D\u70BA\u7B49\u5F85\u8655\u7406\u7684\u56DE\u5408\u63D0\u4F9B\u4E86\u91CD\u8A66\u6216\u6368\u68C4\u64CD\u4F5C\uFF0C\u53EF\u4EE5\u4F7F\u7528\u9019\u4E9B\u64CD\u4F5C\u3002",
    disbandUnconfirmed: "\u7121\u6CD5\u78BA\u8A8D\u7FA4\u7D44\u804A\u5929\u662F\u5426\u5DF2\u7D93\u7D50\u675F\u3002\u67D0\u500B\u667A\u6167\u9AD4\u7684\u96FB\u8166\u53EF\u80FD\u8655\u65BC\u4F11\u7720\u6216\u96E2\u7DDA\u72C0\u614B\u3002\u8ACB\u5728\u5B83\u6062\u5FA9\u9023\u7DDA\u5F8C\u91CD\u8A66\u3002",
    discardWarning: "\u53EF\u80FD\u5DF2\u7D93\u7522\u751F\u4E86\u8B8A\u66F4\uFF0C\u6368\u68C4\u4E0D\u6703\u5FA9\u539F\u9019\u4E9B\u8B8A\u66F4\u3002\u5C0D\u65BC\u5176\u4ED6\u96FB\u8166\u4E0A\u7684\u667A\u6167\u9AD4\uFF0C\u6368\u68C4\u6703\u7B49\u5F85\u8A72\u96FB\u8166\u78BA\u8A8D\u56DE\u5408\u5DF2\u505C\u6B62\u6216\u5F9E\u672A\u958B\u59CB\u3002",
    driverUnavailable: "\u6B64\u7FA4\u7D44\u804A\u5929\u76EE\u524D\u7121\u6CD5\u4F7F\u7528\u3002\u8ACB\u66F4\u65B0\u57F7\u884C\u5B83\u7684\u6A5F\u5668\u4E0A\u7684 Hermes\uFF0C\u6216\u91CD\u65B0\u9023\u7DDA\u81F3\u8A72\u6A5F\u5668\u3002",
    groupDriverStopped: "\u66AB\u6642\u7121\u6CD5\u5728\u6B64\u958B\u555F\u7FA4\u7D44\u804A\u5929\uFF1A\u6B64\u9023\u7DDA\u7684\u6A5F\u5668\u4E0A\u6C92\u6709\u57F7\u884C\u7FA4\u7D44\u804A\u5929\u3002\u8ACB\u5728\u90A3\u53F0\u6A5F\u5668\u4E0A\u91CD\u65B0\u555F\u52D5\u6216\u66F4\u65B0 Hermes\uFF0C\u7136\u5F8C\u518D\u8A66\u4E00\u6B21\u3002\u4E0D\u6703\u907A\u5931\u4EFB\u4F55\u5167\u5BB9\uFF1A\u5148\u524D\u7684\u8A0A\u606F\u4ECD\u4FDD\u7559\u5728\u539F\u8655\u3002",
    groupsUnreachable: "\u7121\u6CD5\u9023\u4E0A\u6B64\u9023\u7DDA\u7684\u6A5F\u5668\u4F86\u958B\u555F\u9019\u500B\u7FA4\u7D44\u804A\u5929\u3002\u8ACB\u78BA\u8A8D\u90A3\u53F0\u6A5F\u5668\u4E0A\u7684 Hermes \u6B63\u5728\u57F7\u884C\u4E14\u4F60\u5DF2\u9023\u7DDA\uFF0C\u7136\u5F8C\u518D\u8A66\u4E00\u6B21\u3002\u4E0D\u6703\u907A\u5931\u4EFB\u4F55\u5167\u5BB9\uFF1A\u5148\u524D\u7684\u8A0A\u606F\u4ECD\u4FDD\u7559\u5728\u539F\u8655\u3002",
    legacyRoom: "\u9019\u500B\u7FA4\u7D44\u804A\u5929\u7531 Desktop \u81EA\u884C\u57F7\u884C\uFF0C\u56E0\u6B64\u7121\u6CD5\u5728\u6B64\u6A5F\u5668\u4E0A\u7E7C\u7E8C\u3002\u7528\u76F8\u540C\u7684\u667A\u6167\u9AD4\u958B\u59CB\u65B0\u7FA4\u7D44\uFF1A\u95DC\u9589 Desktop \u5F8C\u5B83\u4ECD\u6703\u7E7C\u7E8C\u904B\u4F5C\u3002\u5148\u524D\u7684\u8A0A\u606F\u4E0D\u6703\u8907\u88FD\u5230\u65B0\u7FA4\u7D44\u3002",
    legacyRoomBlocked: "\u9019\u500B\u7FA4\u7D44\u804A\u5929\u7531 Desktop \u81EA\u884C\u57F7\u884C\uFF0C\u56E0\u6B64\u7121\u6CD5\u5728\u6B64\u6A5F\u5668\u4E0A\u7E7C\u7E8C\uFF0C\u800C\u4E14\u9019\u4E9B\u667A\u6167\u9AD4\u76EE\u524D\u7121\u6CD5\u7D44\u6210\u5728\u6B64\u6A5F\u5668\u4E0A\u8A17\u7BA1\u7684\u7FA4\u7D44\u804A\u5929\uFF08\u539F\u56E0\u898B\u4E0B\u65B9\uFF09\u3002\u8ACB\u958B\u59CB\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u4E26\u9078\u64C7\u5B83\u7684\u667A\u6167\u9AD4\u3002\u5148\u524D\u7684\u8A0A\u606F\u4E0D\u6703\u8907\u88FD\u5230\u65B0\u7FA4\u7D44\u3002",
    legacyRoomElsewhere: "\u9019\u500B\u7FA4\u7D44\u804A\u5929\u7121\u6CD5\u5728\u6B64\u7E7C\u7E8C\uFF1A\u5B83\u5305\u542B\u5176\u4ED6\u96FB\u8166\u4E0A\u7684\u667A\u6167\u9AD4\uFF0C\u800C\u5728\u6B64\u6A5F\u5668\u4E0A\u8A17\u7BA1\u7684\u7FA4\u7D44\u804A\u5929\u53EA\u80FD\u52A0\u5165\u540C\u4E00\u500B\u9023\u7DDA\u4E0A\u7684\u667A\u6167\u9AD4\u3002\u8ACB\u5207\u63DB\u5230\u9019\u4E9B\u667A\u6167\u9AD4\u6240\u5728\u7684\u9023\u7DDA\u4E26\u5728\u90A3\u88E1\u958B\u59CB\u7FA4\u7D44\uFF0C\u6216\u7528\u6B64\u9023\u7DDA\u4E0A\u7684\u667A\u6167\u9AD4\u958B\u59CB\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u3002\u5148\u524D\u7684\u8A0A\u606F\u4E0D\u6703\u8907\u88FD\u5230\u65B0\u7FA4\u7D44\u3002",
    otherConnections: "\u5176\u4ED6\u9023\u7DDA\u4E0A\u7684\u667A\u6167\u9AD4\uFF1A{connections}",
    peerJoinChanged: "{name} \u7121\u6CD5\u52A0\u5165\u6B64\u7FA4\u7D44\u804A\u5929\uFF1A\u81EA\u7FA4\u7D44\u804A\u5929\u5EFA\u7ACB\u4EE5\u4F86\uFF0C\u5B83\u6240\u5728\u96FB\u8166\u4E0A\u7684\u667A\u6167\u9AD4\u8A2D\u5B9A\u5DF2\u8B8A\u66F4\u3002\u82E5\u8981\u52A0\u5165\u5B83\uFF0C\u8ACB\u958B\u59CB\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u3002",
    peerStartWithoutConfirm: "\u5C07\u7528\u5176\u4ED6\u667A\u6167\u9AD4\u5EFA\u7ACB\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u3002\u53EA\u6709\u5B83\u5011\u5168\u90E8\u52A0\u5165\uFF0C\u4E14\u539F\u6709\u7FA4\u7D44\u804A\u5929\u7684\u6240\u6709\u6210\u54E1\u78BA\u8A8D\u505C\u6B62\u4E26\u64A4\u92B7\u5B58\u53D6\u6B0A\u5F8C\uFF0C\u539F\u6709\u804A\u5929\u624D\u6703\u7D50\u675F\u3002\u4EFB\u4E00\u6B65\u9A5F\u5931\u6557\u90FD\u6703\u4FDD\u7559\u5169\u500B\u7FA4\u7D44\u804A\u5929\u3002\u5148\u524D\u7684\u8A0A\u606F\u4E0D\u6703\u8907\u88FD\u3002 \u5EFA\u7ACB\u5F8C\u518D\u6B21\u4F7F\u7528\u6B64\u64CD\u4F5C\u6703\u5EFA\u7ACB\u53E6\u4E00\u500B\u7FA4\u7D44\u804A\u5929\u3002",
    peerStartWithoutRetry: "\u8ACB\u5728\u65B0\u7684\u7FA4\u7D44\u804A\u5929\u4E2D\u5C0D\u9019\u4E9B\u667A\u6167\u9AD4\u4F7F\u7528\u300C\u91CD\u8A66\u300D\u3002",
    peerTargetSetup: "{connection} \u76EE\u524D\u9084\u7121\u6CD5\u8B93\u667A\u6167\u9AD4\u52A0\u5165\u5176\u4ED6\u96FB\u8166\u4E0A\u7684\u7FA4\u7D44\u804A\u5929\u3002{reason}",
    readTimedOut: "Hermes \u672A\u53CA\u6642\u56DE\u61C9\u3002\u5B83\u53EF\u80FD\u6B63\u5728\u7B49\u5F85\u67D0\u500B\u667A\u6167\u9AD4\u7684\u96FB\u8166\u56DE\u61C9\u3002\u8ACB\u9078\u64C7\u300C\u91CD\u65B0\u6574\u7406\u300D\u91CD\u8A66\u3002",
    reasonAgentBlocked: "\u667A\u6167\u9AD4\u5DF2\u88AB\u963B\u6B62\u57F7\u884C",
    reasonGatewayRestarted: "\u667A\u6167\u9AD4\u6240\u5728\u6A5F\u5668\u4E0A\u7684 Hermes \u5DF2\u91CD\u65B0\u555F\u52D5",
    reasonMemberUnavailable: "\u667A\u6167\u9AD4\u7121\u6CD5\u4F7F\u7528",
    reasonPrepareFailed: "\u7121\u6CD5\u555F\u52D5\u667A\u6167\u9AD4",
    reasonRuntimeOffline: "\u667A\u6167\u9AD4\u5DF2\u96E2\u7DDA",
    reasonSlotWait: "\u57F7\u884C\u4E2D\u7684\u667A\u6167\u9AD4\u904E\u591A",
    reasonTargetBusy: "\u667A\u6167\u9AD4\u6B63\u5FD9",
    reasonTargetScope: "\u667A\u6167\u9AD4\u7121\u6CD5\u5B58\u53D6\u5176\u6191\u8B49",
    sendRefused: "Hermes \u62D2\u7D55\u4E86\u9019\u5247\u8A0A\u606F\u3002\u8ACB\u7DE8\u8F2F\u5F8C\u518D\u50B3\u9001\u3002",
    turnNoAnswer: "\u667A\u6167\u9AD4\u672A\u53CA\u6642\u56DE\u61C9"
  },
  cron: {
    botChatTarget: (bot) => `${bot} \u7684\u804A\u5929\uFF08\u667A\u6167\u9AD4\u6703\u56DE\u61C9\uFF09`,
    detailDescription: "\u6B64\u6392\u7A0B\u7684\u5167\u5BB9\u548C\u4E0B\u6B21\u57F7\u884C\u6642\u9593\u3002",
    filterHint: "\u6B64\u667A\u6167\u9AD4\u6709\u6392\u7A0B\uFF0C\u4F46\u6C92\u6709\u4EFB\u4F55\u4E00\u500B\u5E36\u6709\u5B83\u7684\u6A19\u8A18\u3002\u5C07\u6392\u7A0B\u547D\u540D\u70BA\u300C[bot:<\u540D\u7A31>] \u2026\u300D\u5373\u53EF\u986F\u793A\u5728\u9019\u88E1\uFF0C\u4E5F\u53EF\u4EE5\u5728\u4E0B\u65B9\u7684\u6392\u7A0B\u4E2D\u67E5\u770B\u3002",
    instructionNul: "\u6392\u7A0B\u6307\u4EE4\u4E0D\u80FD\u5305\u542B NUL (U+0000)\u3002",
    legacyUnsafe: "\u57FA\u65BC\u5B89\u5168\u8003\u91CF\u5DF2\u66AB\u505C\uFF1A\u8ACB\u522A\u9664\u4E26\u91CD\u65B0\u5EFA\u7ACB\u6B64\u820A\u6392\u7A0B\uFF0C\u7136\u5F8C\u518D\u57F7\u884C\u3002",
    nameNul: "\u6392\u7A0B\u540D\u7A31\u4E0D\u80FD\u5305\u542B NUL (U+0000)\u3002",
    needsRosterFirst: "\u9019\u500B\u667A\u6167\u9AD4\u9700\u8981\u5148\u51FA\u73FE\u5728\u540D\u518A\u4E2D\u3002",
    staleNotice: "\u7121\u6CD5\u91CD\u65B0\u6574\u7406\u6392\u7A0B\u3002\u986F\u793A\u7684\u662F\u4E0A\u4E00\u6B21\u53D6\u5F97\u7684\u6E05\u55AE\u3002",
    untitled: "\u672A\u547D\u540D\u6392\u7A0B"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `\u5728 ${local ? "\u6B64\u88DD\u7F6E" : owner} \u4E0A\u57F7\u884C\uFF0C\u5373\u4F7F\u6B64\u684C\u9762\u7AEF\u5DF2\u95DC\u9589\u3002\u5176\u4ED6\u96FB\u8166\u4E0A\u7684\u667A\u6167\u9AD4\u50C5\u63A5\u6536\u6587\u5B57\u3002`,
    ownerCannotSeatPeers: (place) => `${place} \u4E0A\u7684 Hermes \u66AB\u6642\u7121\u6CD5\u8B93\u5176\u4ED6\u96FB\u8166\u4E0A\u7684\u667A\u6167\u9AD4\u52A0\u5165\u3002\u8ACB\u5728\u90A3\u88E1\u66F4\u65B0 Hermes \u4E26\u57F7\u884C\u5176\u9598\u9053\uFF08hermes gateway run\uFF09\uFF0C\u7136\u5F8C\u518D\u8A66\u4E00\u6B21\u3002`,
    peerGatewayChanged: (place) => `${place} \u73FE\u5728\u57F7\u884C\u7684 Hermes \u5B89\u88DD\u8207\u6B64\u667A\u6167\u9AD4\u4F86\u6E90\u7684\u4E0D\u540C\u3002\u8ACB\u91CD\u65B0\u9023\u7DDA\uFF0C\u7136\u5F8C\u518D\u8A66\u4E00\u6B21\u3002`,
    peerRouteMissing: "\u6240\u9078\u667A\u6167\u9AD4\u7684\u96FB\u8166\u672A\u9023\u7DDA\u3002\u8ACB\u91CD\u65B0\u9023\u7DDA\uFF0C\u7136\u5F8C\u518D\u8A66\u4E00\u6B21\u3002",
    pickBots: (max) => `\u9078\u64C7 2\u2013${max} \u500B\u667A\u6167\u9AD4\u3002`,
    selectionElsewhere: (connection) => `\u9019\u4E9B\u667A\u6167\u9AD4\u90FD\u5728 ${connection} \u4E0A\u3002\u8ACB\u52A0\u5165\u4E00\u500B\u6B64\u9023\u7DDA\u4E0A\u7684\u667A\u6167\u9AD4\uFF0C\u6216\u5207\u63DB\u5230 ${connection} \u4F86\u5EFA\u7ACB\u53EA\u5305\u542B\u5176\u667A\u6167\u9AD4\u7684\u7FA4\u7D44\u3002`
  },
  editor: {
    cloneFrom: "\u5F9E\u667A\u6167\u9AD4\u8907\u88FD",
    cloneFromOn: (target) => `\u5F9E\u667A\u6167\u9AD4\u8907\u88FD\uFF08\u4F4D\u65BC ${target}\uFF09`,
    createBot: "\u5EFA\u7ACB\u667A\u6167\u9AD4",
    created: (name) => `\u5DF2\u5EFA\u7ACB\u667A\u6167\u9AD4\u300C${name}\u300D`,
    createdOn: (name, target) => `\u5DF2\u5728 ${target} \u4E0A\u5EFA\u7ACB\u667A\u6167\u9AD4\u300C${name}\u300D`,
    editSoul: "SOUL.md\uFF08\u4EBA\u683C + \u667A\u6167\u9AD4\u8A0A\u606F\u5354\u5B9A\uFF09",
    freshProfile: "\u65B0\u667A\u6167\u9AD4\uFF08\u5167\u5EFA\u6280\u80FD\uFF09",
    fullConfigHint: "\u5B8C\u6574\u8A2D\u5B9A\u9700\u8981\u66F4\u65B0\u7248\u672C\u7684 Hermes\uFF08\u8ACB\u66F4\u65B0 Hermes\uFF0C\u7136\u5F8C\u91CD\u65B0\u555F\u52D5 Hermes\uFF09\u3002",
    gatewayDefault: "\u6A5F\u5668\u9810\u8A2D\u503C",
    inheritLaunch: "\u7E7C\u627F\uFF08\u555F\u52D5\u667A\u6167\u9AD4\uFF09",
    inheritedModel: "\u7E7C\u627F\u555F\u52D5\u6642\u7684\u667A\u6167\u9AD4",
    mcpHint: "\u5DF2\u8A2D\u5B9A\u7684\u4F3A\u670D\u5668\u5F9E\u4E3B\u8981\u667A\u6167\u9AD4\u8907\u88FD\u3002\u53EF\u5728\u300C\u9023\u7DDA\u300D\u9801\u9762\u6216\u900F\u904E `hermes mcp add` \u65B0\u589E\u5176\u4ED6\u4F3A\u670D\u5668\u3002",
    nameFirstHint: "\u8ACB\u5148\u70BA\u667A\u6167\u9AD4\u547D\u540D\uFF0C\u958B\u555F\u6B64\u5206\u9801\u6642\u5C07\u5EFA\u7ACB\u8349\u7A3F\u667A\u6167\u9AD4\uFF08\u53D6\u6D88\u6642\u6703\u6368\u68C4\uFF09\u3002",
    nameTaken: (name) => `\u540D\u70BA\u300C${name}\u300D\u7684\u667A\u6167\u9AD4\u5DF2\u5B58\u5728\u3002`,
    nameTakenOn: (name, target) => `${target} \u4E0A\u5DF2\u5B58\u5728\u540D\u70BA\u300C${name}\u300D\u7684\u667A\u6167\u9AD4\u3002`,
    newDescription: "\u64C1\u6709\u7368\u7ACB\u8A18\u61B6\u3001\u6280\u80FD\u548C\u804A\u5929\u7684\u5177\u540D\u968A\u53CB\uFF0C\u53EF\u4EE5\u8207\u4F60\u7684\u5176\u4ED6\u667A\u6167\u9AD4\u4E92\u50B3\u8A0A\u606F\u3002",
    newerGateway: "\u529F\u80FD\u76EE\u9304\u9700\u8981\u66F4\u65B0\u7248\u672C\u7684 Hermes\uFF08\u8ACB\u66F4\u65B0 Hermes\uFF0C\u7136\u5F8C\u91CD\u65B0\u555F\u52D5 Hermes\uFF09\u3002",
    noImageModel: "\u6C92\u6709\u53EF\u7528\u7684\u5F71\u50CF\u6A21\u578B\u3002\u5982\u679C\u525B\u555F\u7528\u6A21\u578B\u6216\u66F4\u65B0\u4E86 Hermes\uFF0C\u8ACB\u91CD\u65B0\u555F\u52D5 Hermes\uFF1ACtrl+K \u2192\u300C\u91CD\u65B0\u555F\u52D5 Hermes\u300D\u3002",
    remoteHint: (target) => `\u667A\u6167\u9AD4\u5C07\u5728 ${target} \u4E0A\u5EFA\u7ACB\uFF0C\u4E26\u4F5C\u70BA\u9023\u7DDA\u667A\u6167\u9AD4\u986F\u793A\u5728\u540D\u518A\u4E2D\u3002\u804A\u5929\u5C07\u8DEF\u7531\u5230\u8A72\u6A5F\u5668\u3002`,
    shareKeys: "\u8207\u4E3B\u8981\u667A\u6167\u9AD4\u5171\u7528\u91D1\u9470\u548C\u5E33\u6236",
    shareKeysHint: "\u767B\u5165\u8CC7\u8A0A\u8207\u4E3B\u8981\u667A\u6167\u9AD4\u4FDD\u6301\u5171\u7528\u800C\u975E\u8907\u88FD\uFF0C\u6B0A\u6756\u66F4\u65B0\u4E0D\u6703\u4F7F\u53E6\u4E00\u65B9\u5931\u6548\u3002\u5982\u679C\u65B0\u667A\u6167\u9AD4\u4EE5\u53E6\u4E00\u500B\u64C1\u6709\u81EA\u5DF1\u767B\u5165\u8CC7\u8A0A\u7684\u667A\u6167\u9AD4\u70BA\u57FA\u790E\uFF08\u88AB\u8907\u88FD\u7684\u667A\u6167\u9AD4\uFF1B\u4E0D\u8907\u88FD\u6642\u5247\u70BA\u5EFA\u7ACB\u5B83\u7684\u5177\u540D\u667A\u6167\u9AD4\uFF09\uFF0C\u5247\u6703\u6539\u70BA\u53D6\u5F97\u9019\u4E9B\u767B\u5165\u8CC7\u8A0A\u7684\u526F\u672C\u3002API \u91D1\u9470\u5728\u5169\u7A2E\u60C5\u6CC1\u4E0B\u90FD\u6703\u8907\u88FD\u3002\u53D6\u6D88\u52FE\u9078\u5247\u5EFA\u7ACB\u7368\u7ACB\u526F\u672C\u3002\u7121\u6CD5\u8907\u88FD\u7684\u8A02\u95B1\u767B\u5165\u6703\u6539\u70BA\u4F7F\u7528\u4E3B\u8981\u667A\u6167\u9AD4\u4E2D\u7684\u767B\u5165\u3002",
    shareKeysOn: (target) => `\u8207 ${target} \u4E0A\u7684 default \u667A\u6167\u9AD4\u5171\u7528\u91D1\u9470\u548C\u5E33\u6236`
  },
  group: {
    activityBot: "\u67D0\u500B\u667A\u6167\u9AD4",
    activitySlotWait: "\u7121\u6CD5\u958B\u59CB \u2014 \u57F7\u884C\u4E2D\u7684\u667A\u6167\u9AD4\u904E\u591A",
    allHeldStatus: (count) => `\u5168\u90E8 ${count} \u500B\u667A\u6167\u9AD4\u5DF2\u66AB\u505C`,
    attachHint: "\u9644\u52A0\u6A94\u6848 \u2014 \u6BCF\u500B\u56DE\u61C9\u7684\u667A\u6167\u9AD4\u90FD\u80FD\u770B\u5230",
    composerPlaceholder: "\u8AAA\u9EDE\u4EC0\u9EBC \u2014 \u9019\u500B\u7FA4\u7D44\u804A\u5929\u88E1\u7684\u6BCF\u500B\u667A\u6167\u9AD4\u90FD\u6703\u770B\u5230\u4F60\u7684\u8A0A\u606F\u3002",
    createBotFirst: "\u9084\u6C92\u6709\u667A\u6167\u9AD4\uFF0C\u8ACB\u5148\u5EFA\u7ACB\u4E00\u500B\u3002",
    noSeatableBots: "\u9019\u88E1\u9084\u6C92\u6709\u53EF\u52A0\u5165\u7FA4\u7D44\u804A\u5929\u7684\u667A\u6167\u9AD4\uFF1A",
    cannotJoinHere: "\u9019\u4E9B\u667A\u6167\u9AD4\u7121\u6CD5\u5728\u6B64\u52A0\u5165\u7FA4\u7D44\u804A\u5929\uFF1A",
    nonePicked: "\u5C1A\u672A\u9078\u64C7\u667A\u6167\u9AD4",
    unseatableHere: "\u9019\u53F0\u6A5F\u5668\u4E0A\u7684 Hermes \u4E0D\u6703\u8B93\u5B83\u52A0\u5165\u7FA4\u7D44\u804A\u5929\u2014\u2014\u5B83\u4E0D\u5728\u6B64\u8655\u63D0\u4F9B\uFF0C\u6216\u6B63\u5728\u505C\u7528",
    createDesc: (max) => `\u9078\u64C7 2\u2013${max} \u500B\u667A\u6167\u9AD4\u3002\u672C\u6A5F\u6210\u54E1\u95DC\u4FC2\u900F\u904E\u5404\u667A\u6167\u9AD4\u540C\u6B65\uFF1B\u5176\u4ED6\u96FB\u8166\u4E0A\u667A\u6167\u9AD4\u7684\u6210\u54E1\u95DC\u4FC2\u50C5\u4FDD\u5B58\u5728\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u3002`,
    created: (group, count) => `\u5DF2\u5EFA\u7ACB\u300C${group}\u300D\uFF0C\u5305\u542B ${count} \u500B\u667A\u6167\u9AD4`,
    deleteDesc: (group) => `\u9019\u6703\u5C07\u667A\u6167\u9AD4\u79FB\u51FA\u300C${group}\u300D\u4E26\u6E05\u9664\u7FA4\u7D44\u804A\u5929\u7684\u5171\u7528\u6B77\u53F2\u8A18\u9304\u3002\u667A\u6167\u9AD4\u53CA\u5176\u500B\u5225\u804A\u5929\u6703\u4FDD\u7559\u3002`,
    disbandDescSuffix: (count) => ` \u7684\u5206\u7D44\u5C07\u5F9E ${count} \u500B\u667A\u6167\u9AD4\u4E2D\u79FB\u9664\uFF0C\u4E26\u6E05\u7A7A\u5171\u4EAB\u7FA4\u7D44\u804A\u5929\u65E5\u8A8C\u3002\u667A\u6167\u9AD4\u672C\u8EAB\u53CA\u5176\u5404\u7FA4\u7D44\u5DE5\u4F5C\u968E\u6BB5\u90FD\u6703\u4FDD\u7559\u3002`,
    dropToRoom: "\u62D6\u653E\u4EE5\u9644\u52A0 \u2014 \u6BCF\u500B\u56DE\u61C9\u7684\u667A\u6167\u9AD4\u90FD\u80FD\u770B\u5230",
    everyoneMeta: "\u7FA4\u7D44\u804A\u5929\u88E1\u7684\u6240\u6709\u667A\u6167\u9AD4",
    holdReleaseHint: "\u63D0\u53CA\u5DF2\u66AB\u505C\u7684\u667A\u6167\u9AD4\uFF0C\u6216\u50B3\u9001 @all resume \u4EE5\u6062\u5FA9\u5B83\u5011\u3002",
    manageDesc: "\u4E00\u500B\u667A\u6167\u9AD4\u53EF\u4EE5\u52A0\u5165\u591A\u500B\u7FA4\u7D44\u804A\u5929\u3002\u6210\u54E1\u95DC\u4FC2\u6703\u540C\u6B65\u5230\u6BCF\u53F0\u88DD\u7F6E\u3002",
    manageMembersDesc: (max, group) => `\u70BA\u300C${group}\u300D\u9078\u64C7 2\u2013${max} \u500B\u667A\u6167\u9AD4\u3002\u7FA4\u7D44\u804A\u5929\u3001\u6B77\u53F2\u8A18\u9304\u548C\u6210\u54E1\u5DE5\u4F5C\u968E\u6BB5\u5747\u4FDD\u6301\u4E0D\u8B8A\u3002`,
    memberCount: (count) => `${count} \u500B\u667A\u6167\u9AD4`,
    memberSizeError: (max) => `\u7FA4\u7D44\u804A\u5929\u9700\u8981 2 \u5230 ${max} \u500B\u667A\u6167\u9AD4`,
    mentionBot: "\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u7684\u667A\u6167\u9AD4",
    needsYourInput: "\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u6709\u667A\u6167\u9AD4\u9700\u8981\u60A8\u7684\u8F38\u5165",
    noBots: "\u6B64\u7FA4\u7D44\u804A\u5929\u4E2D\u6C92\u6709\u667A\u6167\u9AD4",
    noBotsMatch: (query) => `\u6C92\u6709\u7B26\u5408\u300C${query}\u300D\u7684\u667A\u6167\u9AD4`,
    noMembersToSend: (group) => `${group} \u6C92\u6709\u53EF\u50B3\u9001\u7684\u6210\u54E1\u2014\u2014\u8ACB\u65B0\u589E\u667A\u6167\u9AD4\uFF0C\u82E5\u6210\u54E1\u4ECD\u5728\u8F09\u5165\u4E2D\uFF0C\u8ACB\u91CD\u65B0\u958B\u555F\u8A72\u7FA4\u7D44\u804A\u5929\u3002`,
    searchToAdd: "\u641C\u5C0B\u8981\u52A0\u5165\u7684\u667A\u6167\u9AD4",
    searchToAddPlaceholder: "\u641C\u5C0B\u8981\u52A0\u5165\u7684\u667A\u6167\u9AD4\u2026",
    sendRouteRequired: "\u5411\u6B64\u7FA4\u7D44\u804A\u5929\u50B3\u9001\u8A0A\u606F\u9700\u8981\u5176\u9023\u7DDA\u3001\u667A\u6167\u9AD4\u548C\u7FA4\u7D44\u804A\u5929\u8B58\u5225\u78BC",
    slashCommandsUnsupported: "\u7FA4\u7D44\u804A\u5929\u4E0D\u652F\u63F4\u659C\u7DDA\u547D\u4EE4\u3002\u8ACB\u958B\u555F\u500B\u5225\u667A\u6167\u9AD4\u7684\u804A\u5929\u4F86\u4F7F\u7528\u3002"
  },
  roster: {
    allGateways: "\u6240\u6709\u6A5F\u5668",
    allHidden: "\u6240\u6709\u667A\u6167\u9AD4\u90FD\u5DF2\u96B1\u85CF",
    botsAndGroups: "\u667A\u6167\u9AD4\u548C\u7FA4\u7D44\u804A\u5929",
    botsOnly: "\u50C5\u667A\u6167\u9AD4",
    currentGateway: "\u76EE\u524D\u7684\u6A5F\u5668",
    emptyDesc: "\u5EFA\u7ACB\u4F60\u7684\u7B2C\u4E00\u500B\u667A\u6167\u9AD4\u3002",
    emptyTitle: "\u9084\u6C92\u6709\u667A\u6167\u9AD4",
    gatewayRemoved: "\u6A5F\u5668\u5DF2\u79FB\u9664",
    newBotOrGroup: "\u65B0\u589E\u667A\u6167\u9AD4\u6216\u7FA4\u7D44\u804A\u5929",
    noHiddenMatch: "\u6C92\u6709\u5DF2\u96B1\u85CF\u7684\u667A\u6167\u9AD4\u7B26\u5408\u9019\u4E9B\u7BE9\u9078\u689D\u4EF6\u3002",
    noMatchFilters: "\u6C92\u6709\u667A\u6167\u9AD4\u6216\u7FA4\u7D44\u804A\u5929\u7B26\u5408\u9019\u4E9B\u7BE9\u9078\u689D\u4EF6\u3002",
    noMatchFiltersOn: (gateway) => `${gateway} \u4E0A\u6C92\u6709\u667A\u6167\u9AD4\u6216\u7FA4\u7D44\u804A\u5929\u7B26\u5408\u9019\u4E9B\u7BE9\u9078\u689D\u4EF6`,
    noMatchQuery: (query) => `\u6C92\u6709\u667A\u6167\u9AD4\u6216\u7FA4\u7D44\u804A\u5929\u7B26\u5408\u300C${query}\u300D`,
    noMatchQueryOn: (query, gateway) => `${gateway} \u4E0A\u6C92\u6709\u667A\u6167\u9AD4\u6216\u7FA4\u7D44\u804A\u5929\u7B26\u5408\u300C${query}\u300D`,
    rosterUnavailable: (reason) => `\u7121\u6CD5\u53D6\u5F97\u540D\u55AE\uFF1A${reason}\u3002\u5982\u679C Hermes \u7248\u672C\u4E0D\u652F\u63F4 profiles.list\uFF0C\u8ACB\u66F4\u65B0\u4E26\u91CD\u65B0\u555F\u52D5 Hermes\u3002`,
    search: "\u641C\u5C0B\u667A\u6167\u9AD4\u548C\u7FA4\u7D44\u804A\u5929",
    searchPlaceholder: "\u641C\u5C0B\u667A\u6167\u9AD4\u548C\u7FA4\u7D44\u804A\u5929\u2026",
    showHidden: "\u986F\u793A\u5DF2\u96B1\u85CF\u7684\u667A\u6167\u9AD4",
    title: "\u667A\u6167\u9AD4",
    waitingForGateway: "\u6B63\u5728\u7B49\u5F85\u9023\u7DDA\u81F3\u6A5F\u5668\u2026\uFF08\u9060\u7AEF\u6A5F\u5668\u53EF\u80FD\u9700\u8981\u5E7E\u79D2\uFF1B\u6703\u81EA\u52D5\u91CD\u8A66\uFF09"
  },
  screen: {
    holderAgent: "\u667A\u6167\u9AD4",
    agentControls: "\u667A\u6167\u9AD4\u6B63\u5728\u63A7\u5236",
    autoOpenMenu: "\u667A\u6167\u9AD4\u4F7F\u7528\u87A2\u5E55\u6642\u81EA\u52D5\u958B\u555F",
    imageSwitchBody: (current, target) => `\u6C99\u7BB1\u4ECD\u5728\u57F7\u884C ${current}\uFF0C\u5176\u4E2D\u6C92\u6709\u684C\u9762\u3002\u5207\u63DB\u5230 ${target} \u5F8C\uFF0C\u667A\u6167\u9AD4\u4E0B\u6B21\u4F7F\u7528\u7D42\u7AEF\u6642\u6703\u91CD\u5EFA\u5BB9\u5668\uFF1A/root \u548C /workspace \u4E2D\u7684\u6A94\u6848\u4FDD\u7559\u5728\u672C\u6A5F\uFF0C\u5BB9\u5668\u5167\u5B89\u88DD\u7684\u5957\u4EF6\u6703\u6309\u9700\u91CD\u65B0\u5B89\u88DD\u3002`,
    installHint: "\u5728\u6A5F\u5668\u4E0A\u4EE5\u57F7\u884C Hermes \u7684\u4F7F\u7528\u8005\u8EAB\u5206\u57F7\u884C\uFF1Bsudo \u53EA\u6703\u900F\u904E Hermes \u8A62\u554F\u4E00\u6B21\u3002",
    managedNotIncludedBody: "Hermes Cloud \u70BA\u8A18\u61B6\u9AD4 8 GB \u4EE5\u4E0A\u7684\u667A\u6167\u9AD4\u63D0\u4F9B\u87A2\u5E55\uFF0C\u8F03\u5C0F\u7684\u667A\u6167\u9AD4\u7121\u6CD5\u5B89\u88DD\u3002",
    managedNotIncludedTitle: "\u6B64\u667A\u6167\u9AD4\u4E0D\u5305\u542B\u87A2\u5E55",
    needsHttps: "\u667A\u6167\u9AD4\u87A2\u5E55\u9700\u8981\u5B89\u5168\u9023\u7DDA\u3002\u8ACB\u900F\u904E HTTPS \u6216\u5230 127.0.0.1 \u7684 SSH \u901A\u9053\u958B\u555F Webapp \u5F8C\u6AA2\u8996\u3002",
    noPackageManager: "\u6A5F\u5668\u4E0A\u627E\u4E0D\u5230\u53D7\u652F\u63F4\u7684\u5957\u4EF6\u7BA1\u7406\u5668\uFF08apt\u3001dnf\u3001pacman\uFF09\u3002",
    notInstalledBody: "\u6A5F\u5668\u9700\u8981 TigerVNC \u8207 Xfce \u6838\u5FC3\u5143\u4EF6\u624D\u80FD\u70BA\u6B64\u667A\u6167\u9AD4\u63D0\u4F9B\u87A2\u5E55\u3002\u5728\u6A5F\u5668\u4E0A\u57F7\u884C:",
    openNeedsUpdate: "\u66F4\u65B0 Hermes Desktop \u4EE5\u958B\u555F\u667A\u6167\u9AD4\u87A2\u5E55\u3002",
    portalUnavailable: "\u66F4\u65B0\u667A\u6167\u9AD4\u7684 Hermes \u4EE5\u4F7F\u7528\u87A2\u5E55",
    portalWatching: "\u76F4\u64AD \xB7 \u667A\u6167\u9AD4\u63A7\u5236\u4E2D",
    stoppedBody: "\u555F\u52D5\u6B64\u667A\u6167\u9AD4\u7684\u684C\u9762\uFF0C\u89C0\u770B\u5B83\u7684\u64CD\u4F5C\uFF0C\u4E26\u5728\u9700\u8981\u6642\u63A5\u624B\u3002",
    unsupportedBody: "\u667A\u6167\u9AD4\u87A2\u5E55\u5728 Linux \u6A5F\u5668\u4E0A\u57F7\u884C\u3002\u6B64\u667A\u6167\u9AD4\u4F7F\u7528\u6A5F\u5668\u81EA\u8EAB\u7684\u986F\u793A\u5668\u3002",
    unsupportedTitle: "\u6B64\u4E3B\u6A5F\u6C92\u6709\u667A\u6167\u9AD4\u87A2\u5E55"
  },
  sections: {
    deleted: (name, count) => count === 0 ? `\u5DF2\u522A\u9664\u300C${name}\u300D` : `\u5DF2\u522A\u9664\u300C${name}\u300D\u2014 ${count} \u500B\u667A\u6167\u9AD4\u5DF2\u79FB\u81F3\u672A\u5206\u985E`,
    emptyHint: "\u5C07\u667A\u6167\u9AD4\u62D6\u5230\u6B64\u8655",
    headingTip: "\u5C07\u667A\u6167\u9AD4\u62D6\u653E\u5230\u6B64\u8655 \xB7 \u96D9\u64CA\u91CD\u65B0\u547D\u540D"
  }
};
var ar = {
  bot: {
    attentionBlocked: "\u0627\u0644\u0648\u0643\u064A\u0644 \u0645\u062D\u0638\u0648\u0631 \u2014 \u0631\u0627\u062C\u0639 \u0622\u062E\u0631 \u0631\u0633\u0627\u0644\u0629 \u0644\u0647",
    groupsLoadFailed: "\u062A\u0639\u0630\u0651\u0631 \u062A\u062D\u0645\u064A\u0644 \u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0627\u0644\u0648\u0643\u064A\u0644",
    hiddenToast: (name) => `\u062A\u0645 \u0625\u062E\u0641\u0627\u0621 ${name} \u2014 \u0627\u0633\u062A\u062E\u062F\u0645 \u0632\u0631 \u0627\u0644\u0639\u064A\u0646 \u0623\u0639\u0644\u0649 \u0642\u0627\u0626\u0645\u0629 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0644\u0625\u0638\u0647\u0627\u0631\u0647`,
    loadFailed: "\u062A\u0639\u0630\u0651\u0631 \u062A\u062D\u0645\u064A\u0644 \u0627\u0644\u0648\u0643\u064A\u0644",
    metadataLoadFailed: "\u062A\u0639\u0630\u0651\u0631 \u062A\u062D\u0645\u064A\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0648\u0643\u064A\u0644",
    newChatWith: "\u0645\u062D\u0627\u062F\u062B\u0629 \u062C\u062F\u064A\u062F\u0629 \u0645\u0639 \u0647\u0630\u0627 \u0627\u0644\u0648\u0643\u064A\u0644",
    newTitle: "\u0648\u0643\u064A\u0644 \u062C\u062F\u064A\u062F",
    openBotChat: "\u0641\u062A\u062D \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0648\u0643\u064A\u0644",
    openBotChatInNewTab: "\u0641\u062A\u062D \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0648\u0643\u064A\u0644 \u0641\u064A \u0639\u0644\u0627\u0645\u0629 \u062A\u0628\u0648\u064A\u0628 \u062C\u062F\u064A\u062F\u0629"
  },
  canonical: {
    composerPlaceholder: "\u0631\u0627\u0633\u0644 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u2014 \u0627\u0630\u0643\u0631 @\u0648\u0643\u064A\u0644\u064B\u0627 \u0644\u062A\u0643\u0644\u064A\u0641\u0647",
    createDuplicateMember: "\u062A\u062D\u062A\u0627\u062C \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u0645\u0633\u062A\u0636\u0627\u0641\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0625\u0644\u0649 \u0648\u0643\u0644\u0627\u0621 \u0645\u062E\u062A\u0644\u0641\u064A\u0646 \u0628\u0645\u0639\u0631\u0651\u0641\u0627\u062A \u0641\u0631\u064A\u062F\u0629\u061B \u200E@all \u0648\u200E@everyone \u0645\u062D\u062C\u0648\u0632\u0627\u0646.",
    createEnded: "\u0631\u0641\u0636 Hermes \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647\u060C \u0641\u0631\u0628\u0645\u0627 \u062A\u0645 \u062A\u063A\u064A\u064A\u0631\u0647\u0627 \u0623\u0648 \u0625\u0632\u0627\u0644\u062A\u0647\u0627 \u0641\u064A \u0645\u0643\u0627\u0646 \u0622\u062E\u0631. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0628\u062F\u0621 \u0645\u062D\u0627\u062F\u062B\u0629 \u062C\u062F\u064A\u062F\u0629.",
    createGroupSize: "\u062A\u062D\u062A\u0627\u062C \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u0645\u0633\u062A\u0636\u0627\u0641\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0625\u0644\u0649 \u0645\u0627 \u0628\u064A\u0646 \u0627\u062B\u0646\u064A\u0646 \u0648\u0633\u062A\u0629 \u0648\u0643\u0644\u0627\u0621.",
    createOtherConnection: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u0645\u0633\u062A\u0636\u0627\u0641\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0623\u0646 \u062A\u0636\u0645 \u0625\u0644\u0627 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0627\u0644\u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u0627\u062A\u0635\u0627\u0644.",
    createRefused: "\u062A\u0639\u0630\u0651\u0631 \u0639\u0644\u0649 Hermes \u0625\u0646\u0634\u0627\u0621 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647.",
    createUncertain: "\u0644\u0645 \u064A\u0633\u062A\u062C\u0628 Hermes\u060C \u0644\u0630\u0627 \u0631\u0628\u0645\u0627 \u062A\u0643\u0648\u0646 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0642\u062F \u0623\u064F\u0646\u0634\u0626\u062A \u0628\u0627\u0644\u0641\u0639\u0644. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0641\u062A\u062D\u0647\u0627\u060C \u0648\u0644\u0646 \u062A\u064F\u0646\u0634\u0623 \u0645\u0631\u062A\u064A\u0646.",
    disbandMemberHomeUnknown: "\u0642\u062F \u064A\u0633\u062A\u0645\u0631 \u0627\u0644\u0639\u0645\u0644 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629\u060C \u0644\u0643\u0646 \u0623\u062D\u062F \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0644\u0645 \u064A\u0639\u062F \u0645\u0636\u0627\u0641\u064B\u0627 \u0625\u0644\u0649 \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u062C\u0647\u0627\u0632 \u0627\u0644\u0630\u064A \u064A\u0634\u063A\u0651\u0644 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. \u0623\u0639\u062F \u0625\u0636\u0627\u0641\u062A\u0647 \u0625\u0644\u0649 hosted_rooms.profiles \u062D\u062A\u0649 \u064A\u0645\u0643\u0646 \u062A\u0623\u0643\u064A\u062F \u062A\u0648\u0642\u0641\u0647\u060C \u062B\u0645 \u062D\u0627\u0648\u0644 \u062D\u0644 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062C\u062F\u062F\u064B\u0627.",
    disbandServiceRequired: "\u064A\u062C\u0628 \u062A\u0634\u063A\u064A\u0644 Hermes \u0639\u0644\u0649 \u0627\u0644\u062C\u0647\u0627\u0632 \u0627\u0644\u0630\u064A \u064A\u0634\u063A\u0651\u0644 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0644\u0625\u064A\u0642\u0627\u0641 \u0648\u0643\u0644\u0627\u0626\u0647\u0627 \u0648\u0625\u0644\u063A\u0627\u0621 \u0648\u0635\u0648\u0644\u0647\u0627. \u0634\u063A\u0651\u0644 Hermes \u0647\u0646\u0627\u0643 \u0623\u0648 \u0623\u0639\u062F \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0647\u060C \u062B\u0645 \u062D\u0627\u0648\u0644 \u062D\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u062F\u062F\u064B\u0627.",
    disbandStopPending: "\u0644\u0645 \u062A\u0624\u0643\u062F \u062C\u0645\u064A\u0639 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0623\u0646\u0647\u0627 \u062A\u0648\u0642\u0641\u062A. \u062D\u0627\u0648\u0644 \u062D\u0644 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062C\u062F\u062F\u064B\u0627 \u0628\u0639\u062F \u062A\u0623\u0643\u064A\u062F\u0647\u0627 \u062C\u0645\u064A\u0639\u064B\u0627. \u0644\u0644\u062F\u0648\u0631 \u0627\u0644\u0645\u0646\u062A\u0638\u0631\u060C \u0627\u0633\u062A\u062E\u062F\u0645 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0623\u0648 \u0627\u0644\u062A\u062C\u0627\u0647\u0644 \u0625\u0630\u0627 \u0643\u0627\u0646 \u0627\u0644\u062E\u064A\u0627\u0631 \u0645\u062A\u0627\u062D\u064B\u0627 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629.",
    disbandUnconfirmed: "\u0644\u0645 \u0646\u062A\u0645\u0643\u0646 \u0645\u0646 \u062A\u0623\u0643\u064A\u062F \u0627\u0646\u062A\u0647\u0627\u0621 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. \u0642\u062F \u064A\u0643\u0648\u0646 \u062C\u0647\u0627\u0632 \u0623\u062D\u062F \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0641\u064A \u0648\u0636\u0639 \u0627\u0644\u0633\u0643\u0648\u0646 \u0623\u0648 \u063A\u064A\u0631 \u0645\u062A\u0635\u0644. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0639\u0648\u062F\u062A\u0647 \u0644\u0644\u0627\u062A\u0635\u0627\u0644.",
    discardWarning: "\u0631\u0628\u0645\u0627 \u062D\u062F\u062B\u062A \u062A\u063A\u064A\u064A\u0631\u0627\u062A \u0628\u0627\u0644\u0641\u0639\u0644. \u0644\u0646 \u064A\u0624\u062F\u064A \u062A\u062C\u0627\u0647\u0644 \u0627\u0644\u062F\u0648\u0631 \u0625\u0644\u0649 \u0627\u0644\u062A\u0631\u0627\u062C\u0639 \u0639\u0646\u0647\u0627. \u0628\u0627\u0644\u0646\u0633\u0628\u0629 \u0644\u0648\u0643\u064A\u0644 \u0639\u0644\u0649 \u062C\u0647\u0627\u0632 \u0622\u062E\u0631\u060C \u064A\u0646\u062A\u0638\u0631 \u0627\u0644\u062A\u062C\u0627\u0647\u0644 \u062A\u0623\u0643\u064A\u062F \u0630\u0644\u0643 \u0627\u0644\u062C\u0647\u0627\u0632 \u0623\u0646 \u0627\u0644\u062F\u0648\u0631 \u062A\u0648\u0642\u0641 \u0623\u0648 \u0644\u0645 \u064A\u0628\u062F\u0623 \u0623\u0635\u0644\u064B\u0627.",
    driverUnavailable: "\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629. \u062D\u062F\u0651\u062B Hermes \u0639\u0644\u0649 \u0627\u0644\u062C\u0647\u0627\u0632 \u0627\u0644\u0630\u064A \u064A\u0633\u062A\u0636\u064A\u0641\u0647\u0627 \u0623\u0648 \u0623\u0639\u062F \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0630\u0644\u0643 \u0627\u0644\u062C\u0647\u0627\u0632.",
    groupDriverStopped: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0641\u062A\u062D \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0647\u0646\u0627 \u0627\u0644\u0622\u0646: \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u0644\u0627 \u062A\u0639\u0645\u0644 \u0639\u0644\u0649 \u0627\u0644\u062C\u0647\u0627\u0632 \u0627\u0644\u0645\u0631\u062A\u0628\u0637 \u0628\u0647\u0630\u0627 \u0627\u0644\u0627\u062A\u0635\u0627\u0644. \u0623\u0639\u062F \u062A\u0634\u063A\u064A\u0644 Hermes \u0639\u0644\u0649 \u0630\u0644\u0643 \u0627\u0644\u062C\u0647\u0627\u0632 \u0623\u0648 \u062D\u062F\u0651\u062B\u0647\u060C \u062B\u0645 \u062D\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649. \u0644\u0646 \u064A\u0636\u064A\u0639 \u0634\u064A\u0621: \u062A\u0628\u0642\u0649 \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629 \u0641\u064A \u0645\u0643\u0627\u0646\u0647\u0627.",
    groupsUnreachable: "\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u0648\u0635\u0648\u0644 \u0625\u0644\u0649 \u0627\u0644\u062C\u0647\u0627\u0632 \u0627\u0644\u0645\u0631\u062A\u0628\u0637 \u0628\u0647\u0630\u0627 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0644\u0641\u062A\u062D \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647. \u062A\u0623\u0643\u062F \u0645\u0646 \u0623\u0646 Hermes \u064A\u0639\u0645\u0644 \u0647\u0646\u0627\u0643 \u0648\u0623\u0646\u0643 \u0645\u062A\u0635\u0644\u060C \u062B\u0645 \u062D\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649. \u0644\u0646 \u064A\u0636\u064A\u0639 \u0634\u064A\u0621: \u062A\u0628\u0642\u0649 \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629 \u0641\u064A \u0645\u0643\u0627\u0646\u0647\u0627.",
    legacyRoom: "\u0634\u063A\u0651\u0644 Desktop \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0628\u0646\u0641\u0633\u0647\u060C \u0644\u0630\u0627 \u0644\u0627 \u064A\u0645\u0643\u0646\u0647\u0627 \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632. \u0627\u0628\u062F\u0623 \u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629 \u0628\u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0646\u0641\u0633\u0647\u0627: \u0633\u062A\u0633\u062A\u0645\u0631 \u0641\u064A \u0627\u0644\u0639\u0645\u0644 \u0639\u0646\u062F \u0625\u063A\u0644\u0627\u0642 Desktop. \u0644\u0646 \u062A\u064F\u0646\u0633\u062E \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629 \u0625\u0644\u064A\u0647\u0627.",
    legacyRoomBlocked: "\u0634\u063A\u0651\u0644 Desktop \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0628\u0646\u0641\u0633\u0647\u060C \u0644\u0630\u0627 \u0644\u0627 \u064A\u0645\u0643\u0646\u0647\u0627 \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632\u060C \u0648\u0644\u0627 \u062A\u0633\u062A\u0637\u064A\u0639 \u0647\u0630\u0647 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0628\u062F\u0621 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u0633\u062A\u0636\u0627\u0641\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0643\u0645\u0627 \u0647\u064A (\u0627\u0644\u0633\u0628\u0628 \u0623\u062F\u0646\u0627\u0647). \u0627\u0628\u062F\u0623 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629 \u0648\u0627\u062E\u062A\u0631 \u0648\u0643\u0644\u0627\u0626\u0647\u0627. \u0644\u0646 \u062A\u064F\u0646\u0633\u062E \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629 \u0625\u0644\u064A\u0647\u0627.",
    legacyRoomElsewhere: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0645\u062A\u0627\u0628\u0639\u0629 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0647\u0646\u0627: \u0641\u064A\u0647\u0627 \u0648\u0643\u0644\u0627\u0621 \u062A\u0639\u0645\u0644 \u0639\u0644\u0649 \u0623\u062C\u0647\u0632\u0629 \u0643\u0645\u0628\u064A\u0648\u062A\u0631 \u0623\u062E\u0631\u0649\u060C \u0648\u0644\u0627 \u062A\u0636\u0645 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u0645\u0633\u062A\u0636\u0627\u0641\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0625\u0644\u0627 \u0648\u0643\u0644\u0627\u0621 \u0645\u0646 \u0627\u062A\u0635\u0627\u0644 \u0648\u0627\u062D\u062F. \u0627\u0646\u062A\u0642\u0644 \u0625\u0644\u0649 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0627\u0644\u0630\u064A \u062A\u0639\u0645\u0644 \u0639\u0644\u064A\u0647 \u062A\u0644\u0643 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0648\u0627\u0628\u062F\u0623 \u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0646\u0627\u0643\u060C \u0623\u0648 \u0627\u0628\u062F\u0623 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629 \u0628\u0648\u0643\u0644\u0627\u0621 \u0645\u0646 \u0647\u0630\u0627 \u0627\u0644\u0627\u062A\u0635\u0627\u0644. \u0644\u0646 \u062A\u064F\u0646\u0633\u062E \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629 \u0625\u0644\u0649 \u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629.",
    otherConnections: "\u0648\u0643\u0644\u0627\u0621 \u0639\u0644\u0649 \u0627\u062A\u0635\u0627\u0644\u0627\u062A \u0623\u062E\u0631\u0649: {connections}",
    peerJoinChanged: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0644\u0640 {name} \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647: \u062A\u063A\u064A\u0651\u0631\u062A \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0648\u0643\u064A\u0644 \u0639\u0644\u0649 \u062C\u0647\u0627\u0632\u0647 \u0645\u0646\u0630 \u0625\u0646\u0634\u0627\u0621 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. \u0627\u0628\u062F\u0623 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629 \u0644\u062A\u0636\u0645\u064A\u0646\u0647.",
    peerStartWithoutConfirm: "\u062A\u0628\u062F\u0623 \u062F\u0631\u062F\u0634\u0629 \u062C\u0645\u0627\u0639\u064A\u0629 \u062C\u062F\u064A\u062F\u0629 \u0628\u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0627\u0644\u0623\u062E\u0631\u0649. \u0644\u0627 \u062A\u0646\u062A\u0647\u064A \u0627\u0644\u0623\u0635\u0644\u064A\u0629 \u0625\u0644\u0627 \u0628\u0639\u062F \u0627\u0646\u0636\u0645\u0627\u0645\u0647\u0627 \u062C\u0645\u064A\u0639\u064B\u0627 \u0648\u062A\u0623\u0643\u064A\u062F \u0625\u064A\u0642\u0627\u0641 \u0643\u0644 \u0639\u0636\u0648 \u0623\u0635\u0644\u064A \u0648\u0625\u0644\u063A\u0627\u0621 \u0648\u0635\u0648\u0644\u0647. \u0625\u0630\u0627 \u0641\u0634\u0644\u062A \u0623\u064A \u062E\u0637\u0648\u0629\u060C \u062A\u0628\u0642\u0649 \u0627\u0644\u062F\u0631\u062F\u0634\u062A\u0627\u0646. \u0644\u0646 \u062A\u064F\u0646\u0633\u062E \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u0627\u0644\u0633\u0627\u0628\u0642\u0629. \u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0647\u0630\u0627 \u0627\u0644\u0625\u062C\u0631\u0627\u0621 \u0645\u062C\u062F\u062F\u064B\u0627 \u0628\u0639\u062F \u0627\u0644\u0625\u0646\u0634\u0627\u0621 \u064A\u0646\u0634\u0626 \u062F\u0631\u062F\u0634\u0629 \u062C\u0645\u0627\u0639\u064A\u0629 \u0623\u062E\u0631\u0649.",
    peerStartWithoutRetry: "\u0627\u0633\u062A\u062E\u062F\u0645 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0644\u0647\u0630\u0647 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0627\u0644\u062C\u062F\u064A\u062F\u0629.",
    peerTargetSetup: "\u0644\u0627 \u064A\u0633\u062A\u0637\u064A\u0639 {connection} \u0628\u0639\u062F \u0627\u0633\u062A\u0636\u0627\u0641\u0629 \u0648\u0643\u064A\u0644 \u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u0639\u0644\u0649 \u062C\u0647\u0627\u0632 \u0622\u062E\u0631. {reason}",
    readTimedOut: "\u0644\u0645 \u064A\u0633\u062A\u062C\u0628 Hermes \u0641\u064A \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u0645\u062D\u062F\u062F. \u0631\u0628\u0645\u0627 \u064A\u0646\u062A\u0638\u0631 \u0627\u0633\u062A\u062C\u0627\u0628\u0629 \u062C\u0647\u0627\u0632 \u0623\u062D\u062F \u0627\u0644\u0648\u0643\u0644\u0627\u0621. \u0627\u062E\u062A\u0631 \xAB\u062A\u062D\u062F\u064A\u062B\xBB \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.",
    reasonAgentBlocked: "\u0627\u0644\u0648\u0643\u064A\u0644 \u0645\u062D\u0638\u0648\u0631",
    reasonGatewayRestarted: "\u0623\u064F\u0639\u064A\u062F \u062A\u0634\u063A\u064A\u0644 Hermes \u0639\u0644\u0649 \u062C\u0647\u0627\u0632 \u0627\u0644\u0648\u0643\u064A\u0644",
    reasonMemberUnavailable: "\u0627\u0644\u0648\u0643\u064A\u0644 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D",
    reasonPrepareFailed: "\u062A\u0639\u0630\u0651\u0631 \u0628\u062F\u0621 \u0627\u0644\u0648\u0643\u0644\u0627\u0621",
    reasonRuntimeOffline: "\u0627\u0644\u0648\u0643\u064A\u0644 \u063A\u064A\u0631 \u0645\u062A\u0635\u0644",
    reasonSlotWait: "\u0647\u0646\u0627\u0643 \u0648\u0643\u0644\u0627\u0621 \u0643\u062B\u064A\u0631\u0629 \u0642\u064A\u062F \u0627\u0644\u062A\u0634\u063A\u064A\u0644",
    reasonTargetBusy: "\u0627\u0644\u0648\u0643\u064A\u0644 \u0645\u0634\u063A\u0648\u0644",
    reasonTargetScope: "\u062A\u0639\u0630\u0651\u0631 \u0639\u0644\u0649 \u0627\u0644\u0648\u0643\u064A\u0644 \u0627\u0644\u0648\u0635\u0648\u0644 \u0625\u0644\u0649 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0639\u062A\u0645\u0627\u062F\u0647",
    sendRefused: "\u0631\u0641\u0636 Hermes \u0647\u0630\u0647 \u0627\u0644\u0631\u0633\u0627\u0644\u0629. \u0639\u062F\u0651\u0644\u0647\u0627 \u062B\u0645 \u0623\u0631\u0633\u0644\u0647\u0627 \u0645\u0631\u0629 \u0623\u062E\u0631\u0649.",
    turnNoAnswer: "\u0644\u0645 \u064A\u0633\u062A\u062C\u0628 \u0627\u0644\u0648\u0643\u064A\u0644 \u0641\u064A \u0627\u0644\u0648\u0642\u062A \u0627\u0644\u0645\u0646\u0627\u0633\u0628"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `\u062A\u0639\u0645\u0644 \u0639\u0644\u0649 ${local ? "\u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632" : owner} \u062D\u062A\u0649 \u0639\u0646\u062F \u0625\u063A\u0644\u0627\u0642 \u0633\u0637\u062D \u0627\u0644\u0645\u0643\u062A\u0628 \u0647\u0630\u0627. \u062A\u0642\u0628\u0644 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0639\u0644\u0649 \u0627\u0644\u0623\u062C\u0647\u0632\u0629 \u0627\u0644\u0623\u062E\u0631\u0649 \u0627\u0644\u0646\u0635 \u0641\u0642\u0637.`,
    ownerCannotSeatPeers: (place) => `\u0644\u0627 \u064A\u0633\u062A\u0637\u064A\u0639 Hermes \u0639\u0644\u0649 ${place} \u0628\u0639\u062F\u064F \u0636\u0645\u0651 \u0648\u0643\u0644\u0627\u0621 \u0645\u0646 \u0623\u062C\u0647\u0632\u0629 \u0623\u062E\u0631\u0649. \u062D\u062F\u0651\u062B Hermes \u0647\u0646\u0627\u0643 \u0648\u0634\u063A\u0651\u0644 \u0628\u0648\u0627\u0628\u062A\u0647 (hermes gateway run)\u060C \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.`,
    peerGatewayChanged: (place) => `\u064A\u0639\u0645\u0644 ${place} \u0627\u0644\u0622\u0646 \u0628\u062A\u062B\u0628\u064A\u062A Hermes \u0645\u062E\u062A\u0644\u0641 \u0639\u0646 \u0627\u0644\u0630\u064A \u062C\u0627\u0621 \u0645\u0646\u0647 \u0647\u0630\u0627 \u0627\u0644\u0648\u0643\u064A\u0644. \u0623\u0639\u062F \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0647\u060C \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.`,
    peerRouteMissing: "\u062C\u0647\u0627\u0632 \u0623\u062D\u062F \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0627\u0644\u0645\u062D\u062F\u062F\u0629 \u063A\u064A\u0631 \u0645\u062A\u0635\u0644. \u0623\u0639\u062F \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0647\u060C \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.",
    selectionElsewhere: (connection) => `\u0643\u0644 \u0647\u0630\u0647 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0644\u0649 ${connection}. \u0623\u0636\u0641 \u0648\u0643\u064A\u0644\u064B\u0627 \u0645\u0646 \u0647\u0630\u0627 \u0627\u0644\u0627\u062A\u0635\u0627\u0644\u060C \u0623\u0648 \u0627\u0646\u062A\u0642\u0644 \u0625\u0644\u0649 ${connection} \u0644\u0628\u062F\u0621 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u0646 \u0648\u0643\u0644\u0627\u0621\u0647.`
  },
  group: {
    activityBot: "\u0648\u0643\u064A\u0644",
    activitySlotWait: "\u062A\u0639\u0630\u0651\u0631 \u0639\u0644\u064A\u0647 \u0627\u0644\u0628\u062F\u0621 \u2014 \u0647\u0646\u0627\u0643 \u0648\u0643\u0644\u0627\u0621 \u0643\u062B\u064A\u0631\u0629 \u0642\u064A\u062F \u0627\u0644\u062A\u0634\u063A\u064A\u0644",
    allHeldStatus: (count) => count === 0 ? "\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0644\u0625\u064A\u0642\u0627\u0641\u0647\u0627 \u0645\u0624\u0642\u062A\u064B\u0627" : count === 1 ? "\u0627\u0644\u0648\u0643\u064A\u0644 \u0645\u062A\u0648\u0642\u0641 \u0645\u0624\u0642\u062A\u064B\u0627" : count === 2 ? "\u0627\u0644\u0648\u0643\u064A\u0644\u0627\u0646 \u0645\u062A\u0648\u0642\u0641\u0627\u0646 \u0645\u0624\u0642\u062A\u064B\u0627" : `\u062C\u0645\u064A\u0639 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0645\u062A\u0648\u0642\u0641\u0629 \u0645\u0624\u0642\u062A\u064B\u0627 (${count})`,
    attachHint: "\u0625\u0631\u0641\u0627\u0642 \u0645\u0644\u0641\u0627\u062A \u2014 \u064A\u0631\u0627\u0647\u0627 \u0643\u0644 \u0648\u0643\u064A\u0644 \u064A\u0631\u062F",
    composerPlaceholder: "\u0627\u0643\u062A\u0628 \u0631\u0633\u0627\u0644\u0629 \u2014 \u0633\u064A\u0631\u0627\u0647\u0627 \u0643\u0644 \u0648\u0643\u064A\u0644 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647.",
    createBotFirst: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0628\u0639\u062F \u2014 \u0623\u0646\u0634\u0626 \u0648\u0627\u062D\u062F\u064B\u0627 \u0623\u0648\u0644\u064B\u0627.",
    noSeatableBots: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0644\u0623\u064A \u0645\u0646 \u0648\u0643\u0644\u0627\u0626\u0643 \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0646\u0627 \u0628\u0639\u062F:",
    cannotJoinHere: "\u0644\u0627 \u064A\u0645\u0643\u0646 \u0644\u0647\u0624\u0644\u0627\u0621 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0646\u0627:",
    nonePicked: "\u0644\u0645 \u064A\u062A\u0645 \u0627\u062E\u062A\u064A\u0627\u0631 \u0623\u064A \u0648\u0643\u064A\u0644 \u0628\u0639\u062F",
    unseatableHere: "\u0644\u0627 \u064A\u0636\u0645\u0651\u0647 Hermes \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0625\u0644\u0649 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A \u2014 \u0641\u0647\u0648 \u063A\u064A\u0631 \u0645\u064F\u0642\u062F\u064E\u0651\u0645 \u0647\u0646\u0627 \u0623\u0648 \u0642\u064A\u062F \u0627\u0644\u0625\u064A\u0642\u0627\u0641",
    createDesc: (max) => `\u0627\u062E\u062A\u0631 \u0645\u0627 \u0628\u064A\u0646 \u0648\u0643\u064A\u0644\u064A\u0646 \u0648${arabicAgents(max, "\u0648\u0643\u064A\u0644\u064A\u0646")}. \u062A\u064F\u0632\u0627\u0645\u064E\u0646 \u0627\u0644\u0639\u0636\u0648\u064A\u0627\u062A \u0627\u0644\u0645\u062D\u0644\u064A\u0629 \u0639\u0628\u0631 \u0643\u0644 \u0648\u0643\u064A\u0644\u061B \u0623\u0645\u0627 \u0639\u0636\u0648\u064A\u0629 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0639\u0644\u0649 \u0623\u062C\u0647\u0632\u0629 \u0623\u062E\u0631\u0649 \u0641\u062A\u064F\u062D\u0641\u0638 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0641\u0642\u0637.`,
    created: (group, count) => `\u0623\u064F\u0646\u0634\u0626\u062A \xAB${group}\xBB. \u0639\u062F\u062F \u0627\u0644\u0648\u0643\u0644\u0627\u0621: ${count}`,
    deleteDesc: (group) => `\u064A\u0624\u062F\u064A \u0647\u0630\u0627 \u0625\u0644\u0649 \u0625\u0632\u0627\u0644\u0629 \xAB${group}\xBB \u0645\u0646 \u0648\u0643\u0644\u0627\u0626\u0647\u0627 \u0648\u0645\u0633\u062D \u0627\u0644\u0633\u062C\u0644 \u0627\u0644\u0645\u0634\u062A\u0631\u0643 \u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. \u064A\u0628\u0642\u0649 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0648\u0645\u062D\u0627\u062F\u062B\u0627\u062A\u0647\u0645 \u0627\u0644\u0641\u0631\u062F\u064A\u0629 \u0645\u062D\u0641\u0648\u0638\u064A\u0646.`,
    disbandDescSuffix: (count) => ` \u0645\u0646 \u0623\u0639\u0636\u0627\u0626\u0647\u0627 (${arabicAgents(count, "\u0648\u0643\u064A\u0644\u064A\u0646")}) \u0648\u0645\u0633\u062D \u0627\u0644\u0633\u062C\u0644 \u0627\u0644\u0645\u0634\u062A\u0631\u0643 \u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629. ${count === 1 ? "\u064A\u0628\u0642\u0649 \u0627\u0644\u0648\u0643\u064A\u0644 \u0646\u0641\u0633\u0647 \u0648\u062C\u0644\u0633\u0627\u062A\u0647 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062D\u0641\u0648\u0638\u0629." : count === 2 ? "\u064A\u0628\u0642\u0649 \u0627\u0644\u0648\u0643\u064A\u0644\u0627\u0646 \u0648\u062C\u0644\u0633\u0627\u062A\u0647\u0645\u0627 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062D\u0641\u0648\u0638\u0629." : "\u062A\u0628\u0642\u0649 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0646\u0641\u0633\u0647\u0627 \u0648\u062C\u0644\u0633\u0627\u062A\u0647\u0627 \u0627\u0644\u062E\u0627\u0635\u0629 \u0628\u0643\u0644 \u0645\u062C\u0645\u0648\u0639\u0629 \u0645\u062D\u0641\u0648\u0638\u0629."}`,
    dropToRoom: "\u0623\u0641\u0644\u062A \u0644\u0644\u0625\u0631\u0641\u0627\u0642 \u2014 \u064A\u0631\u0627\u0647 \u0643\u0644 \u0648\u0643\u064A\u0644 \u064A\u0631\u062F",
    everyoneMeta: "\u0643\u0644 \u0648\u0643\u064A\u0644 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629",
    holdReleaseHint: "\u0623\u0634\u0631 \u0625\u0644\u0649 \u0648\u0643\u064A\u0644 \u0645\u062A\u0648\u0642\u0641 \u0645\u0624\u0642\u062A\u064B\u0627 \u0623\u0648 \u0623\u0631\u0633\u0644 @all resume \u0644\u0644\u0627\u0633\u062A\u0626\u0646\u0627\u0641.",
    manageDesc: "\u064A\u0645\u0643\u0646 \u0644\u0644\u0648\u0643\u064A\u0644 \u0627\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0639\u062F\u0629 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A. \u062A\u064F\u0632\u0627\u0645\u0646 \u0627\u0644\u0639\u0636\u0648\u064A\u0627\u062A \u0639\u0644\u0649 \u062C\u0645\u064A\u0639 \u0623\u062C\u0647\u0632\u0629 \u0627\u0644\u0643\u0645\u0628\u064A\u0648\u062A\u0631.",
    manageMembersDesc: (max, group) => `\u0627\u062E\u062A\u0631 \u0645\u0627 \u0628\u064A\u0646 \u0648\u0643\u064A\u0644\u064A\u0646 \u0648${arabicAgents(max, "\u0648\u0643\u064A\u0644\u064A\u0646")} \u0644\u0640 \xAB${group}\xBB. \u062A\u0628\u0642\u0649 \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0648\u0633\u062C\u0644\u0647\u0627 \u0648\u062C\u0644\u0633\u0627\u062A \u0623\u0639\u0636\u0627\u0626\u0647\u0627 \u0643\u0645\u0627 \u0647\u064A.`,
    memberCount: (count) => arabicAgents(count),
    memberSizeError: (max) => `\u062A\u062D\u062A\u0627\u062C \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0625\u0644\u0649 \u0645\u0627 \u0628\u064A\u0646 \u0648\u0643\u064A\u0644\u064A\u0646 \u0648${arabicAgents(max, "\u0648\u0643\u064A\u0644\u064A\u0646")}`,
    mentionBot: "\u0648\u0643\u064A\u0644 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647",
    needsYourInput: "\u064A\u062D\u062A\u0627\u062C \u0648\u0643\u064A\u0644 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647 \u0625\u0644\u0649 \u0631\u062F\u0643",
    noBots: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0647\u0630\u0647",
    noBotsMatch: (query) => `\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u062A\u0637\u0627\u0628\u0642 \xAB${query}\xBB`,
    noMembersToSend: (group) => `\u0644\u0627 \u064A\u0648\u062C\u062F \u0623\u0639\u0636\u0627\u0621 \u0644\u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u0631\u0633\u0627\u0644\u0629 \u0625\u0644\u064A\u0647\u0645 \u0641\u064A \xAB${group}\xBB \u2014 \u0623\u0636\u0641 \u0648\u0643\u064A\u0644\u064B\u0627 \u0623\u0648 \u0623\u0639\u062F \u0641\u062A\u062D \u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0625\u0630\u0627 \u0643\u0627\u0646 \u062A\u062D\u0645\u064A\u0644 \u0627\u0644\u0623\u0639\u0636\u0627\u0621 \u0645\u0633\u062A\u0645\u0631\u064B\u0627.`,
    searchToAdd: "\u0627\u0644\u0628\u062D\u062B \u0639\u0646 \u0648\u0643\u0644\u0627\u0621 \u0644\u0625\u0636\u0627\u0641\u062A\u0647\u0627",
    searchToAddPlaceholder: "\u0627\u0628\u062D\u062B \u0639\u0646 \u0648\u0643\u0644\u0627\u0621 \u0644\u0625\u0636\u0627\u0641\u062A\u0647\u0627\u2026",
    slashCommandsUnsupported: "\u0627\u0644\u0623\u0648\u0627\u0645\u0631 \u0627\u0644\u062A\u064A \u062A\u0628\u062F\u0623 \u0628\u0634\u0631\u0637\u0629 \u0645\u0627\u0626\u0644\u0629 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629 \u0641\u064A \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A. \u0627\u0641\u062A\u062D \u0645\u062D\u0627\u062F\u062B\u0629 \u0641\u0631\u062F\u064A\u0629 \u0645\u0639 \u0648\u0643\u064A\u0644 \u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645\u0647\u0627."
  },
  roster: {
    allGateways: "\u0643\u0644 \u0627\u0644\u0623\u062C\u0647\u0632\u0629",
    allHidden: "\u062C\u0645\u064A\u0639 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0645\u062E\u0641\u064A\u0629",
    botsAndGroups: "\u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0648\u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0627\u062A",
    botsOnly: "\u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0641\u0642\u0637",
    currentGateway: "\u0627\u0644\u062C\u0647\u0627\u0632 \u0627\u0644\u062D\u0627\u0644\u064A",
    emptyDesc: "\u0623\u0646\u0634\u0626 \u0648\u0643\u064A\u0644\u0643 \u0627\u0644\u0623\u0648\u0644.",
    emptyTitle: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0628\u0639\u062F",
    gatewayRemoved: "\u0623\u064F\u0632\u064A\u0644 \u0627\u0644\u062C\u0647\u0627\u0632",
    newBotOrGroup: "\u0648\u0643\u064A\u0644 \u0623\u0648 \u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u062C\u0645\u0648\u0639\u0629 \u062C\u062F\u064A\u062F\u0629",
    noHiddenMatch: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0645\u062E\u0641\u064A\u0629 \u062A\u0637\u0627\u0628\u0642 \u0647\u0630\u0647 \u0627\u0644\u0645\u0631\u0634\u062D\u0627\u062A.",
    noMatchFilters: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0623\u0648 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \u0647\u0630\u0647 \u0627\u0644\u0645\u0631\u0634\u062D\u0627\u062A.",
    noMatchFiltersOn: (gateway) => `\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0623\u0648 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \u0647\u0630\u0647 \u0627\u0644\u0645\u0631\u0634\u062D\u0627\u062A \u0639\u0644\u0649 ${gateway}`,
    noMatchQuery: (query) => `\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0623\u0648 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \xAB${query}\xBB`,
    noMatchQueryOn: (query, gateway) => `\u0644\u0627 \u062A\u0648\u062C\u062F \u0648\u0643\u0644\u0627\u0621 \u0623\u0648 \u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \xAB${query}\xBB \u0639\u0644\u0649 ${gateway}`,
    rosterUnavailable: (reason) => `\u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629: ${reason}. \u0625\u0630\u0627 \u0643\u0627\u0646 \u0625\u0635\u062F\u0627\u0631 Hermes \u0644\u0627 \u064A\u062F\u0639\u0645 profiles.list\u060C \u0641\u062D\u062F\u0651\u062B Hermes \u0648\u0623\u0639\u062F \u062A\u0634\u063A\u064A\u0644\u0647.`,
    search: "\u0627\u0644\u0628\u062D\u062B \u0639\u0646 \u0648\u0643\u0644\u0627\u0621 \u0648\u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A",
    searchPlaceholder: "\u0627\u0628\u062D\u062B \u0639\u0646 \u0648\u0643\u0644\u0627\u0621 \u0648\u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0645\u062C\u0645\u0648\u0639\u0627\u062A\u2026",
    showHidden: "\u0625\u0638\u0647\u0627\u0631 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0627\u0644\u0645\u062E\u0641\u064A\u0629",
    title: "\u0627\u0644\u0648\u0643\u0644\u0627\u0621",
    waitingForGateway: "\u0641\u064A \u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0627\u0644\u062C\u0647\u0627\u0632\u2026 (\u0642\u062F \u062A\u0633\u062A\u063A\u0631\u0642 \u0627\u0644\u0623\u062C\u0647\u0632\u0629 \u0627\u0644\u0628\u0639\u064A\u062F\u0629 \u0628\u0636\u0639 \u062B\u0648\u0627\u0646\u064D\u061B \u062A\u064F\u0639\u0627\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u062A\u0644\u0642\u0627\u0626\u064A\u064B\u0627)"
  },
  screen: {
    autoOpenMenu: "\u0641\u062A\u062D \u0627\u0644\u0634\u0627\u0634\u0629 \u0639\u0646\u062F\u0645\u0627 \u064A\u0633\u062A\u062E\u062F\u0645\u0647\u0627 \u0627\u0644\u0648\u0643\u064A\u0644",
    autoOpenOnToast: (name) => `\u062A\u064F\u0641\u062A\u062D \u0634\u0627\u0634\u0629 ${name} \u0639\u0646\u062F\u0645\u0627 \u064A\u0628\u062F\u0623 \u0627\u0644\u0648\u0643\u064A\u0644 \u0628\u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0633\u0637\u062D \u0645\u0643\u062A\u0628\u0647`
  },
  sections: {
    deleted: (name, count) => count === 0 ? `\u062A\u0645 \u062D\u0630\u0641 \xAB${name}\xBB` : `\u062A\u0645 \u062D\u0630\u0641 \xAB${name}\xBB \u2014 \u0639\u062F\u062F \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u062F\u0648\u0646 \u0642\u0633\u0645: ${count}`,
    emptyHint: "\u0627\u0633\u062D\u0628 \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0647\u0646\u0627",
    headingTip: "\u0623\u0641\u0644\u062A \u0627\u0644\u0648\u0643\u0644\u0627\u0621 \u0647\u0646\u0627 \xB7 \u0627\u0646\u0642\u0631 \u0645\u0631\u062A\u064A\u0646 \u0644\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0627\u0633\u0645"
  }
};
var ru = {
  bot: {
    attentionBlocked: "\u0410\u0433\u0435\u043D\u0442 \u0437\u0430\u0431\u043B\u043E\u043A\u0438\u0440\u043E\u0432\u0430\u043D \u2014 \u0441\u043C. \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0435\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435",
    attentionProviderAuth: "\u0412\u043E\u0439\u0434\u0438\u0442\u0435 \u0437\u0430\u043D\u043E\u0432\u043E \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u0430",
    groupsLoadFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u044B \u0430\u0433\u0435\u043D\u0442\u0430",
    hiddenToast: (name) => `${name} \u0441\u043A\u0440\u044B\u0442 \u2014 \u043D\u0430\u0436\u043C\u0438\u0442\u0435 \u0437\u043D\u0430\u0447\u043E\u043A \u0433\u043B\u0430\u0437\u0430 \u043D\u0430\u0434 \u0441\u043F\u0438\u0441\u043A\u043E\u043C \u0430\u0433\u0435\u043D\u0442\u043E\u0432, \u0447\u0442\u043E\u0431\u044B \u0435\u0433\u043E \u0443\u0432\u0438\u0434\u0435\u0442\u044C`,
    loadFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u0430",
    metadataLoadFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u043C\u0435\u0442\u0430\u0434\u0430\u043D\u043D\u044B\u0435 \u0430\u0433\u0435\u043D\u0442\u0430",
    newChatWith: "\u041D\u043E\u0432\u044B\u0439 \u0447\u0430\u0442 \u0441 \u044D\u0442\u0438\u043C \u0430\u0433\u0435\u043D\u0442\u043E\u043C",
    newTitle: "\u041D\u043E\u0432\u044B\u0439 \u0430\u0433\u0435\u043D\u0442",
    openBotChat: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0447\u0430\u0442 \u0441 \u0430\u0433\u0435\u043D\u0442\u043E\u043C",
    openBotChatInNewTab: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0447\u0430\u0442 \u0441 \u0430\u0433\u0435\u043D\u0442\u043E\u043C \u0432 \u043D\u043E\u0432\u043E\u0439 \u0432\u043A\u043B\u0430\u0434\u043A\u0435"
  },
  canonical: {
    createDuplicateMember: "\u0414\u043B\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430, \u0440\u0430\u0437\u043C\u0435\u0449\u0451\u043D\u043D\u043E\u0433\u043E \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u043D\u0443\u0436\u043D\u044B \u0440\u0430\u0437\u043D\u044B\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0441 \u0443\u043D\u0438\u043A\u0430\u043B\u044C\u043D\u044B\u043C\u0438 \u0438\u043C\u0435\u043D\u0430\u043C\u0438; @all \u0438 @everyone \u0437\u0430\u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u043E\u0432\u0430\u043D\u044B.",
    createEnded: "Hermes \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u043B \u044D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442: \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u043E\u043D \u0431\u044B\u043B \u0438\u0437\u043C\u0435\u043D\u0451\u043D \u0438\u043B\u0438 \u0443\u0434\u0430\u043B\u0451\u043D \u0432 \u0434\u0440\u0443\u0433\u043E\u043C \u043C\u0435\u0441\u0442\u0435. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u043D\u043E\u0432\u044B\u0439.",
    createGroupSize: "\u0412 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435, \u0440\u0430\u0437\u043C\u0435\u0449\u0451\u043D\u043D\u043E\u043C \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u0434\u043E\u043B\u0436\u043D\u043E \u0431\u044B\u0442\u044C \u043E\u0442 \u0434\u0432\u0443\u0445 \u0434\u043E \u0448\u0435\u0441\u0442\u0438 \u0430\u0433\u0435\u043D\u0442\u043E\u0432.",
    createOtherConnection: "\u0412 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442, \u0440\u0430\u0437\u043C\u0435\u0449\u0451\u043D\u043D\u044B\u0439 \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u043C\u043E\u0436\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0442\u043E\u043B\u044C\u043A\u043E \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u044D\u0442\u043E\u0433\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F.",
    createRefused: "Hermes \u043D\u0435 \u0441\u043C\u043E\u0433 \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u044D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442.",
    createUncertain: "Hermes \u043D\u0435 \u043E\u0442\u0432\u0435\u0442\u0438\u043B, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u044D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442, \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u0443\u0436\u0435 \u0441\u043E\u0437\u0434\u0430\u043D. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u0435\u0433\u043E. \u0412\u0442\u043E\u0440\u043E\u0439 \u0447\u0430\u0442 \u0441\u043E\u0437\u0434\u0430\u043D \u043D\u0435 \u0431\u0443\u0434\u0435\u0442.",
    disbandMemberHomeUnknown: "\u0420\u0430\u0431\u043E\u0442\u0430 \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u0442\u044C\u0441\u044F, \u043D\u043E \u043E\u0434\u0438\u043D \u0438\u0437 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D \u043D\u0430 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u043D\u0430 \u043A\u043E\u0442\u043E\u0440\u043E\u043C \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442. \u0412\u0435\u0440\u043D\u0438\u0442\u0435 \u044D\u0442\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u0430 \u0432 hosted_rooms.profiles, \u0447\u0442\u043E\u0431\u044B \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0435\u0433\u043E \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0443, \u0437\u0430\u0442\u0435\u043C \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u0440\u043E\u0441\u043F\u0443\u0441\u043A \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430.",
    disbandServiceRequired: "\u0427\u0442\u043E\u0431\u044B \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438 \u043E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0438\u0445 \u0434\u043E\u0441\u0442\u0443\u043F, Hermes \u0434\u043E\u043B\u0436\u0435\u043D \u0440\u0430\u0431\u043E\u0442\u0430\u0442\u044C \u043D\u0430 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u043A\u043E\u0442\u043E\u0440\u044B\u0439 \u0432\u0435\u0434\u0451\u0442 \u044D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442. \u0417\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0435 Hermes \u0442\u0430\u043C \u0438\u043B\u0438 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u043A \u043D\u0435\u043C\u0443, \u0437\u0430\u0442\u0435\u043C \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u0440\u043E\u0441\u043F\u0443\u0441\u043A.",
    disbandStopPending: "\u041D\u0435 \u0432\u0441\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u043B\u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0443. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u0440\u043E\u0441\u043F\u0443\u0441\u043A \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430, \u043A\u043E\u0433\u0434\u0430 \u0432\u0441\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u044F\u0442 \u0435\u0451. \u0414\u043B\u044F \u043E\u0436\u0438\u0434\u0430\u044E\u0449\u0435\u0433\u043E \u0445\u043E\u0434\u0430 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u043F\u043E\u0432\u0442\u043E\u0440 \u0438\u043B\u0438 \u043E\u0442\u043C\u0435\u043D\u0443, \u0435\u0441\u043B\u0438 \u044D\u0442\u0438 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435.",
    disbandUnconfirmed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u0435 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430. \u041A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440 \u043E\u0434\u043D\u043E\u0433\u043E \u0438\u0437 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u0432 \u0441\u043F\u044F\u0449\u0435\u043C \u0440\u0435\u0436\u0438\u043C\u0435 \u0438\u043B\u0438 \u043D\u0435 \u0432 \u0441\u0435\u0442\u0438. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443, \u043A\u043E\u0433\u0434\u0430 \u043E\u043D \u0441\u043D\u043E\u0432\u0430 \u0431\u0443\u0434\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.",
    discardWarning: "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0443\u0436\u0435 \u043C\u043E\u0433\u043B\u0438 \u043F\u0440\u043E\u0438\u0437\u043E\u0439\u0442\u0438. \u041E\u0442\u043C\u0435\u043D\u0430 \u0445\u043E\u0434\u0430 \u043D\u0435 \u043E\u0442\u043C\u0435\u043D\u044F\u0435\u0442 \u0438\u0445. \u0414\u043B\u044F \u0430\u0433\u0435\u043D\u0442\u0430 \u043D\u0430 \u0434\u0440\u0443\u0433\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435 \u043D\u0443\u0436\u043D\u043E \u0434\u043E\u0436\u0434\u0430\u0442\u044C\u0441\u044F \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F, \u0447\u0442\u043E \u0445\u043E\u0434 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D \u0438\u043B\u0438 \u043D\u0435 \u043D\u0430\u0447\u0438\u043D\u0430\u043B\u0441\u044F.",
    driverUnavailable: "\u042D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u041E\u0431\u043D\u043E\u0432\u0438\u0442\u0435 Hermes \u043D\u0430 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u043D\u0430 \u043A\u043E\u0442\u043E\u0440\u043E\u043C \u043E\u043D \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442, \u0438\u043B\u0438 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0435\u0441\u044C \u043A \u044D\u0442\u043E\u043C\u0443 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0443 \u0437\u0430\u043D\u043E\u0432\u043E.",
    groupDriverStopped: "\u0421\u0435\u0439\u0447\u0430\u0441 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0435 \u0447\u0430\u0442\u044B \u0437\u0434\u0435\u0441\u044C \u043D\u0435 \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u044E\u0442\u0441\u044F: \u043D\u0430 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435 \u044D\u0442\u043E\u0433\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u043D\u0435 \u0437\u0430\u043F\u0443\u0449\u0435\u043D\u044B \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0435 \u0447\u0430\u0442\u044B. \u041F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0435 \u0438\u043B\u0438 \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u0435 Hermes \u043D\u0430 \u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435 \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443. \u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043F\u043E\u0442\u0435\u0440\u044F\u043D\u043E: \u043F\u0440\u0435\u0436\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u043D\u0430 \u043C\u0435\u0441\u0442\u0435.",
    groupsUnreachable: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0441\u0432\u044F\u0437\u0430\u0442\u044C\u0441\u044F \u0441 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u043E\u043C \u044D\u0442\u043E\u0433\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u043A\u0440\u044B\u0442\u044C \u044D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442. \u0423\u0431\u0435\u0434\u0438\u0442\u0435\u0441\u044C, \u0447\u0442\u043E Hermes \u0442\u0430\u043C \u0437\u0430\u043F\u0443\u0449\u0435\u043D \u0438 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0435\u0441\u0442\u044C, \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443. \u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043F\u043E\u0442\u0435\u0440\u044F\u043D\u043E: \u043F\u0440\u0435\u0436\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u043D\u0430 \u043C\u0435\u0441\u0442\u0435.",
    legacyRoom: "\u042D\u0442\u0438\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u043C \u0447\u0430\u0442\u043E\u043C \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u043B \u0441\u0430\u043C Desktop, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u043E\u043D \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C\u0441\u044F \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435. \u041D\u0430\u0447\u043D\u0438\u0442\u0435 \u043D\u043E\u0432\u0443\u044E \u0433\u0440\u0443\u043F\u043F\u0443 \u0441 \u0442\u0435\u043C\u0438 \u0436\u0435 \u0430\u0433\u0435\u043D\u0442\u0430\u043C\u0438: \u043E\u043D\u0430 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442 \u0440\u0430\u0431\u043E\u0442\u0430\u0442\u044C, \u043A\u043E\u0433\u0434\u0430 Desktop \u0437\u0430\u043A\u0440\u044B\u0442. \u041F\u0440\u0435\u0436\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0432 \u043D\u0435\u0451 \u043D\u0435 \u043A\u043E\u043F\u0438\u0440\u0443\u044E\u0442\u0441\u044F.",
    legacyRoomBlocked: "\u042D\u0442\u0438\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u043C \u0447\u0430\u0442\u043E\u043C \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u043B \u0441\u0430\u043C Desktop, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u043E\u043D \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C\u0441\u044F \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u0430 \u0438\u0437 \u044D\u0442\u0438\u0445 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0432 \u043D\u044B\u043D\u0435\u0448\u043D\u0435\u043C \u0441\u043E\u0441\u0442\u0430\u0432\u0435 \u043D\u0435\u043B\u044C\u0437\u044F \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442, \u0440\u0430\u0437\u043C\u0435\u0449\u0451\u043D\u043D\u044B\u0439 \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435 (\u043F\u0440\u0438\u0447\u0438\u043D\u0430 \u043D\u0438\u0436\u0435). \u041D\u0430\u0447\u043D\u0438\u0442\u0435 \u043D\u043E\u0432\u044B\u0439 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u043B\u044F \u043D\u0435\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u043E\u0432. \u041F\u0440\u0435\u0436\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0432 \u043D\u0435\u0433\u043E \u043D\u0435 \u043A\u043E\u043F\u0438\u0440\u0443\u044E\u0442\u0441\u044F.",
    legacyRoomElsewhere: "\u042D\u0442\u043E\u0442 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C\u0441\u044F \u0437\u0434\u0435\u0441\u044C: \u0432 \u043D\u0451\u043C \u0435\u0441\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u044B \u043D\u0430 \u0434\u0440\u0443\u0433\u0438\u0445 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430\u0445, \u0430 \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442, \u0440\u0430\u0437\u043C\u0435\u0449\u0451\u043D\u043D\u044B\u0439 \u043D\u0430 \u044D\u0442\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435, \u043C\u043E\u0436\u043D\u043E \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0434\u043D\u043E\u0433\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F. \u041F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0438\u0442\u0435\u0441\u044C \u043D\u0430 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435, \u0433\u0434\u0435 \u0440\u0430\u0431\u043E\u0442\u0430\u044E\u0442 \u044D\u0442\u0438 \u0430\u0433\u0435\u043D\u0442\u044B, \u0438 \u043D\u0430\u0447\u043D\u0438\u0442\u0435 \u0433\u0440\u0443\u043F\u043F\u0443 \u0442\u0430\u043C \u0438\u043B\u0438 \u043D\u0430\u0447\u043D\u0438\u0442\u0435 \u043D\u043E\u0432\u044B\u0439 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u0441 \u0430\u0433\u0435\u043D\u0442\u0430\u043C\u0438 \u044D\u0442\u043E\u0433\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F. \u041F\u0440\u0435\u0436\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0432 \u043D\u043E\u0432\u0443\u044E \u0433\u0440\u0443\u043F\u043F\u0443 \u043D\u0435 \u043A\u043E\u043F\u0438\u0440\u0443\u044E\u0442\u0441\u044F.",
    otherConnections: "\u0410\u0433\u0435\u043D\u0442\u044B \u043D\u0430 \u0434\u0440\u0443\u0433\u0438\u0445 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F\u0445: {connections}",
    peerJoinChanged: "{name} \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043A \u044D\u0442\u043E\u043C\u0443 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C\u0443 \u0447\u0430\u0442\u0443: \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0430\u0433\u0435\u043D\u0442\u0430 \u043D\u0430 \u0435\u0433\u043E \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435 \u0438\u0437\u043C\u0435\u043D\u0438\u043B\u0438\u0441\u044C \u043F\u043E\u0441\u043B\u0435 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430. \u0427\u0442\u043E\u0431\u044B \u0434\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0435\u0433\u043E, \u043D\u0430\u0447\u043D\u0438\u0442\u0435 \u043D\u043E\u0432\u044B\u0439 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442.",
    peerStartWithoutConfirm: "\u0421\u043E\u0437\u0434\u0430\u0451\u0442\u0441\u044F \u043D\u043E\u0432\u044B\u0439 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u0441 \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u043C\u0438 \u0430\u0433\u0435\u043D\u0442\u0430\u043C\u0438. \u0418\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0441\u043B\u0435 \u0438\u0445 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0435\u043D\u0438\u044F \u0438 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438 \u0438 \u043E\u0442\u0437\u044B\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0438\u0441\u0445\u043E\u0434\u043D\u043E\u0433\u043E \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430. \u041F\u0440\u0438 \u0441\u0431\u043E\u0435 \u043B\u044E\u0431\u043E\u0433\u043E \u0448\u0430\u0433\u0430 \u043E\u0431\u0430 \u0447\u0430\u0442\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F. \u041F\u0440\u0435\u0436\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043D\u0435 \u043A\u043E\u043F\u0438\u0440\u0443\u044E\u0442\u0441\u044F. \u041F\u043E\u0432\u0442\u043E\u0440\u043D\u043E\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435 \u043F\u043E\u0441\u043B\u0435 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F \u0441\u043E\u0437\u0434\u0430\u0441\u0442 \u0435\u0449\u0451 \u043E\u0434\u0438\u043D \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442.",
    peerStartWithoutRetry: "\u041D\u0430\u0436\u043C\u0438\u0442\u0435 \xAB\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C\xBB \u0434\u043B\u044F \u044D\u0442\u0438\u0445 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0432 \u043D\u043E\u0432\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435.",
    peerTargetSetup: "{connection} \u043F\u043E\u043A\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u0435\u0434\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u0430 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C\u0443 \u0447\u0430\u0442\u0443 \u043D\u0430 \u0434\u0440\u0443\u0433\u043E\u043C \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435. {reason}",
    readTimedOut: "Hermes \u043D\u0435 \u043E\u0442\u0432\u0435\u0442\u0438\u043B \u0432\u043E\u0432\u0440\u0435\u043C\u044F. \u0412\u043E\u0437\u043C\u043E\u0436\u043D\u043E, \u043E\u043D \u0436\u0434\u0451\u0442, \u043F\u043E\u043A\u0430 \u043E\u0442\u0432\u0435\u0442\u0438\u0442 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440 \u0430\u0433\u0435\u043D\u0442\u0430. \u041D\u0430\u0436\u043C\u0438\u0442\u0435 \xAB\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C\xBB, \u0447\u0442\u043E\u0431\u044B \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
    reasonAgentBlocked: "\u0410\u0433\u0435\u043D\u0442 \u0437\u0430\u0431\u043B\u043E\u043A\u0438\u0440\u043E\u0432\u0430\u043D",
    reasonGatewayRestarted: "Hermes \u043D\u0430 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0435 \u0430\u0433\u0435\u043D\u0442\u0430 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0449\u0435\u043D",
    reasonMemberUnavailable: "\u0410\u0433\u0435\u043D\u0442 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D",
    reasonPrepareFailed: "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u043E\u0432",
    reasonRuntimeOffline: "\u0410\u0433\u0435\u043D\u0442 \u043D\u0435 \u0432 \u0441\u0435\u0442\u0438",
    reasonSlotWait: "\u0420\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u043D\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u043E\u0432",
    reasonTargetBusy: "\u0410\u0433\u0435\u043D\u0442 \u0437\u0430\u043D\u044F\u0442",
    reasonTargetScope: "\u0410\u0433\u0435\u043D\u0442 \u043D\u0435 \u0441\u043C\u043E\u0433 \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0441\u0432\u043E\u0438\u043C \u0443\u0447\u0451\u0442\u043D\u044B\u043C \u0434\u0430\u043D\u043D\u044B\u043C",
    sendRefused: "Hermes \u043E\u0442\u043A\u043B\u043E\u043D\u0438\u043B \u044D\u0442\u043E \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435. \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u0435 \u0435\u0433\u043E \u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0441\u043D\u043E\u0432\u0430.",
    turnNoAnswer: "\u0430\u0433\u0435\u043D\u0442 \u043D\u0435 \u043E\u0442\u0432\u0435\u0442\u0438\u043B \u0432\u043E\u0432\u0440\u0435\u043C\u044F"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `\u0420\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u043D\u0430 ${local ? "\u044D\u0442\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435" : owner}, \u0434\u0430\u0436\u0435 \u043A\u043E\u0433\u0434\u0430 \u044D\u0442\u043E\u0442 Desktop \u0437\u0430\u043A\u0440\u044B\u0442. \u041D\u0430 \u0434\u0440\u0443\u0433\u0438\u0445 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430\u0445 \u0430\u0433\u0435\u043D\u0442\u044B \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u044E\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0442\u0435\u043A\u0441\u0442.`,
    ownerCannotSeatPeers: (place) => `Hermes \u043D\u0430 ${place} \u043F\u043E\u043A\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u0442\u044C \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0441 \u0434\u0440\u0443\u0433\u0438\u0445 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u043E\u0432. \u041E\u0431\u043D\u043E\u0432\u0438\u0442\u0435 \u0442\u0430\u043C Hermes, \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0435 \u0435\u0433\u043E \u0448\u043B\u044E\u0437 (hermes gateway run) \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435.`,
    peerGatewayChanged: (place) => `\u041D\u0430 ${place} \u0442\u0435\u043F\u0435\u0440\u044C \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0434\u0440\u0443\u0433\u0430\u044F \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0430 Hermes, \u043D\u0435 \u0442\u0430, \u0438\u0437 \u043A\u043E\u0442\u043E\u0440\u043E\u0439 \u044D\u0442\u043E\u0442 \u0430\u0433\u0435\u043D\u0442. \u041F\u0435\u0440\u0435\u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0435\u0433\u043E \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435.`,
    peerRouteMissing: "\u041A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440 \u043E\u0434\u043D\u043E\u0433\u043E \u0438\u0437 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0445 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u043D\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D. \u041F\u0435\u0440\u0435\u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0435\u0433\u043E \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435.",
    pickBots: (max) => `\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442 2 \u0434\u043E ${max} \u0430\u0433\u0435\u043D\u0442\u043E\u0432.`,
    selectionElsewhere: (connection) => `\u0412\u0441\u0435 \u044D\u0442\u0438 \u0430\u0433\u0435\u043D\u0442\u044B \u043D\u0430\u0445\u043E\u0434\u044F\u0442\u0441\u044F \u043D\u0430 ${connection}. \u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0430\u0433\u0435\u043D\u0442\u0430 \u0438\u0437 \u044D\u0442\u043E\u0433\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u043F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0438\u0442\u0435\u0441\u044C \u043D\u0430 ${connection}, \u0447\u0442\u043E\u0431\u044B \u0441\u043E\u0437\u0434\u0430\u0442\u044C \u0433\u0440\u0443\u043F\u043F\u0443 \u0438\u0437 \u0435\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u043E\u0432.`
  },
  group: {
    activityBot: "\u0410\u0433\u0435\u043D\u0442",
    activitySlotWait: "\u043D\u0435 \u0441\u043C\u043E\u0433 \u043D\u0430\u0447\u0430\u0442\u044C \u2014 \u0440\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0441\u043B\u0438\u0448\u043A\u043E\u043C \u043C\u043D\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u043E\u0432",
    allHeldStatus: (count) => count === 1 ? "\u0410\u0433\u0435\u043D\u0442 \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D" : `\u0412\u0441\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B (${count})`,
    attachHint: "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0444\u0430\u0439\u043B\u044B \u2014 \u0432\u0441\u0435 \u043E\u0442\u0432\u0435\u0447\u0430\u044E\u0449\u0438\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0438\u0445 \u0443\u0432\u0438\u0434\u044F\u0442",
    composerPlaceholder: "\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0447\u0442\u043E-\u043D\u0438\u0431\u0443\u0434\u044C \u2014 \u0432\u0441\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435 \u0443\u0432\u0438\u0434\u044F\u0442 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435.",
    createBotFirst: "\u0410\u0433\u0435\u043D\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u2014 \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0430\u0433\u0435\u043D\u0442\u0430.",
    noSeatableBots: "\u041F\u043E\u043A\u0430 \u043D\u0438 \u043E\u0434\u0438\u043D \u0432\u0430\u0448 \u0430\u0433\u0435\u043D\u0442 \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043A \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C\u0443 \u0447\u0430\u0442\u0443 \u0437\u0434\u0435\u0441\u044C:",
    cannotJoinHere: "\u042D\u0442\u0438 \u0430\u0433\u0435\u043D\u0442\u044B \u043D\u0435 \u043C\u043E\u0433\u0443\u0442 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u044C\u0441\u044F \u043A \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C\u0443 \u0447\u0430\u0442\u0443 \u0437\u0434\u0435\u0441\u044C:",
    nonePicked: "\u0410\u0433\u0435\u043D\u0442\u044B \u0435\u0449\u0451 \u043D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u044B",
    unseatableHere: "Hermes \u043D\u0430 \u044D\u0442\u043E\u0439 \u043C\u0430\u0448\u0438\u043D\u0435 \u043D\u0435 \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0435\u0442 \u0435\u0433\u043E \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0435 \u0447\u0430\u0442\u044B \u2014 \u043E\u043D \u0437\u0434\u0435\u0441\u044C \u043D\u0435 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0438\u043B\u0438 \u0432\u044B\u0432\u043E\u0434\u0438\u0442\u0441\u044F \u0438\u0437 \u0440\u0430\u0431\u043E\u0442\u044B",
    createDesc: (max) => `\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442 2 \u0434\u043E ${max} \u0430\u0433\u0435\u043D\u0442\u043E\u0432. \u041B\u043E\u043A\u0430\u043B\u044C\u043D\u043E\u0435 \u0447\u043B\u0435\u043D\u0441\u0442\u0432\u043E \u0441\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u0443\u0435\u0442\u0441\u044F \u0447\u0435\u0440\u0435\u0437 \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u0430; \u0434\u043B\u044F \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0441 \u0434\u0440\u0443\u0433\u0438\u0445 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u043E\u0432 \u0441\u0432\u0435\u0434\u0435\u043D\u0438\u044F \u043E\u0431 \u0443\u0447\u0430\u0441\u0442\u0438\u0438 \u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435.`,
    created: (group, count) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u0441\u043E\u0437\u0434\u0430\u043D\u0430. \u0412 \u043D\u0435\u0439 ${count} ${russianNoun(count, "\u0430\u0433\u0435\u043D\u0442", "\u0430\u0433\u0435\u043D\u0442\u0430", "\u0430\u0433\u0435\u043D\u0442\u043E\u0432")}.`,
    deleteDesc: (group) => `\u0413\u0440\u0443\u043F\u043F\u0430 \xAB${group}\xBB \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u0430 \u0438\u0437 \u0441\u043F\u0438\u0441\u043A\u0430 \u0433\u0440\u0443\u043F\u043F \u0435\u0451 \u0430\u0433\u0435\u043D\u0442\u043E\u0432, \u0430 \u043E\u0431\u0449\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430 \u0431\u0443\u0434\u0435\u0442 \u043E\u0447\u0438\u0449\u0435\u043D\u0430. \u0410\u0433\u0435\u043D\u0442\u044B \u0438 \u0438\u0445 \u043B\u0438\u0447\u043D\u044B\u0435 \u0447\u0430\u0442\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F.`,
    disbandDescSuffix: (count) => ` \u0431\u0443\u0434\u0435\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u0430 \u0443 ${count} ${russianNoun(count, "\u0430\u0433\u0435\u043D\u0442\u0430", "\u0430\u0433\u0435\u043D\u0442\u043E\u0432", "\u0430\u0433\u0435\u043D\u0442\u043E\u0432")}, \u0430 \u043E\u0431\u0449\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430 \u0431\u0443\u0434\u0435\u0442 \u043E\u0447\u0438\u0449\u0435\u043D\u0430. ${count === 1 ? "\u0421\u0430\u043C \u0430\u0433\u0435\u043D\u0442 \u0438 \u0435\u0433\u043E \u0441\u0435\u0430\u043D\u0441\u044B" : "\u0421\u0430\u043C\u0438 \u0430\u0433\u0435\u043D\u0442\u044B \u0438 \u0438\u0445 \u0441\u0435\u0430\u043D\u0441\u044B"} \u0432 \u0433\u0440\u0443\u043F\u043F\u0430\u0445 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F.`,
    dropToRoom: "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0434\u043B\u044F \u043F\u0440\u0438\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u0438\u044F \u2014 \u0432\u0441\u0435 \u043E\u0442\u0432\u0435\u0447\u0430\u044E\u0449\u0438\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0443\u0432\u0438\u0434\u044F\u0442 \u0444\u0430\u0439\u043B",
    everyoneMeta: "\u0412\u0441\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435",
    holdReleaseHint: "\u0423\u043F\u043E\u043C\u044F\u043D\u0438\u0442\u0435 \u043F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u043D\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u0430 \u0438\u043B\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 @all resume \u0434\u043B\u044F \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0435\u043D\u0438\u044F.",
    manageDesc: "\u0410\u0433\u0435\u043D\u0442 \u043C\u043E\u0436\u0435\u0442 \u0443\u0447\u0430\u0441\u0442\u0432\u043E\u0432\u0430\u0442\u044C \u0432 \u043D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u0438\u0445 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u0430\u0445. \u0421\u043E\u0441\u0442\u0430\u0432 \u0433\u0440\u0443\u043F\u043F \u0441\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u0443\u0435\u0442\u0441\u044F \u043D\u0430 \u0432\u0441\u0435\u0445 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430\u0445.",
    manageMembersDesc: (max, group) => `\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442 2 \u0434\u043E ${max} \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0434\u043B\u044F \xAB${group}\xBB. \u0413\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442, \u0435\u0433\u043E \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0438 \u0441\u0435\u0430\u043D\u0441\u044B \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F.`,
    memberCount: (count) => `${count} ${russianNoun(count, "\u0430\u0433\u0435\u043D\u0442", "\u0430\u0433\u0435\u043D\u0442\u0430", "\u0430\u0433\u0435\u043D\u0442\u043E\u0432")}`,
    memberSizeError: (max) => `\u0414\u043B\u044F \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430 \u043D\u0443\u0436\u043D\u043E \u043E\u0442 2 \u0434\u043E ${max} \u0430\u0433\u0435\u043D\u0442\u043E\u0432`,
    mentionBot: "\u0410\u0433\u0435\u043D\u0442 \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435",
    needsYourInput: "\u0410\u0433\u0435\u043D\u0442\u0443 \u0432 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435 \u043D\u0443\u0436\u0435\u043D \u0432\u0430\u0448 \u043E\u0442\u0432\u0435\u0442",
    noBots: "\u0412 \u044D\u0442\u043E\u043C \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u043C \u0447\u0430\u0442\u0435 \u043D\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u043E\u0432",
    noBotsMatch: (query) => `\u041D\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \xAB${query}\xBB`,
    noMembersToSend: (group) => `\u0412 \u0433\u0440\u0443\u043F\u043F\u0435 \xAB${group}\xBB \u043D\u0435\u0442 \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u0435\u0439 \u2014 \u0434\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0430\u0433\u0435\u043D\u0442\u0430 \u0438\u043B\u0438 \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442 \u0437\u0430\u043D\u043E\u0432\u043E, \u0435\u0441\u043B\u0438 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0435\u0449\u0451 \u0437\u0430\u0433\u0440\u0443\u0436\u0430\u044E\u0442\u0441\u044F.`,
    searchToAdd: "\u041F\u043E\u0438\u0441\u043A \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0434\u043B\u044F \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u044F",
    searchToAddPlaceholder: "\u041D\u0430\u0439\u0442\u0438 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0434\u043B\u044F \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D\u0438\u044F\u2026",
    sendRouteRequired: "\u0414\u043B\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438 \u043D\u0443\u0436\u043D\u044B \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435, \u0430\u0433\u0435\u043D\u0442 \u0438 \u0438\u0434\u0435\u043D\u0442\u0438\u0444\u0438\u043A\u0430\u0442\u043E\u0440 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0433\u043E \u0447\u0430\u0442\u0430",
    slashCommandsUnsupported: "\u041A\u043E\u043C\u0430\u043D\u0434\u044B \u0441 \u043A\u043E\u0441\u043E\u0439 \u0447\u0435\u0440\u0442\u043E\u0439 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0432 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u0430\u0445. \u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u0438\u0445 \u0432 \u043B\u0438\u0447\u043D\u043E\u043C \u0447\u0430\u0442\u0435 \u0441 \u0430\u0433\u0435\u043D\u0442\u043E\u043C."
  },
  roster: {
    allGateways: "\u0412\u0441\u0435 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u044B",
    allHidden: "\u0412\u0441\u0435 \u0430\u0433\u0435\u043D\u0442\u044B \u0441\u043A\u0440\u044B\u0442\u044B",
    botsAndGroups: "\u0410\u0433\u0435\u043D\u0442\u044B \u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0435 \u0447\u0430\u0442\u044B",
    botsOnly: "\u0422\u043E\u043B\u044C\u043A\u043E \u0430\u0433\u0435\u043D\u0442\u044B",
    currentGateway: "\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440",
    emptyDesc: "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043F\u0435\u0440\u0432\u043E\u0433\u043E \u0430\u0433\u0435\u043D\u0442\u0430.",
    emptyTitle: "\u0410\u0433\u0435\u043D\u0442\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442",
    gatewayRemoved: "\u041A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440 \u0443\u0434\u0430\u043B\u0451\u043D",
    newBotOrGroup: "\u041D\u043E\u0432\u044B\u0439 \u0430\u0433\u0435\u043D\u0442 \u0438\u043B\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u043E\u0439 \u0447\u0430\u0442",
    noHiddenMatch: "\u041D\u0435\u0442 \u0441\u043A\u0440\u044B\u0442\u044B\u0445 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0441 \u0442\u0430\u043A\u0438\u043C\u0438 \u0444\u0438\u043B\u044C\u0442\u0440\u0430\u043C\u0438.",
    noMatchFilters: "\u041D\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438\u043B\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432 \u0441 \u0442\u0430\u043A\u0438\u043C\u0438 \u0444\u0438\u043B\u044C\u0442\u0440\u0430\u043C\u0438.",
    noMatchFiltersOn: (gateway) => `\u041D\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438\u043B\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432 \u0441 \u0442\u0430\u043A\u0438\u043C\u0438 \u0444\u0438\u043B\u044C\u0442\u0440\u0430\u043C\u0438 \u043D\u0430 ${gateway}`,
    noMatchQuery: (query) => `\u041D\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438\u043B\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432 \u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \xAB${query}\xBB`,
    noMatchQueryOn: (query, gateway) => `\u041D\u0435\u0442 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438\u043B\u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432 \u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \xAB${query}\xBB \u043D\u0430 ${gateway}`,
    rosterUnavailable: (reason) => `\u0421\u043F\u0438\u0441\u043E\u043A \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D: ${reason}. \u0415\u0441\u043B\u0438 \u0432\u0430\u0448\u0430 \u0432\u0435\u0440\u0441\u0438\u044F Hermes \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442 profiles.list, \u043E\u0431\u043D\u043E\u0432\u0438\u0442\u0435 \u0438 \u043F\u0435\u0440\u0435\u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0435 Hermes.`,
    search: "\u041F\u043E\u0438\u0441\u043A \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432",
    searchPlaceholder: "\u041F\u043E\u0438\u0441\u043A \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0438 \u0433\u0440\u0443\u043F\u043F\u043E\u0432\u044B\u0445 \u0447\u0430\u0442\u043E\u0432\u2026",
    showHidden: "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0441\u043A\u0440\u044B\u0442\u044B\u0445 \u0430\u0433\u0435\u043D\u0442\u043E\u0432",
    title: "\u0410\u0433\u0435\u043D\u0442\u044B",
    waitingForGateway: "\u041E\u0436\u0438\u0434\u0430\u043D\u0438\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u043A \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0443\u2026 (\u0443\u0434\u0430\u043B\u0451\u043D\u043D\u044B\u0435 \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u044B \u043C\u043E\u0433\u0443\u0442 \u043E\u0442\u0432\u0435\u0447\u0430\u0442\u044C \u043D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0441\u0435\u043A\u0443\u043D\u0434; \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u0430\u044F \u043F\u043E\u043F\u044B\u0442\u043A\u0430 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438)"
  },
  screen: {
    autoOpenMenu: "\u041E\u0442\u043A\u0440\u044B\u0432\u0430\u0442\u044C \u044D\u043A\u0440\u0430\u043D, \u043A\u043E\u0433\u0434\u0430 \u0430\u0433\u0435\u043D\u0442 \u0435\u0433\u043E \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0435\u0442",
    autoOpenOnToast: (name) => `\u042D\u043A\u0440\u0430\u043D ${name} \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442\u0441\u044F, \u043A\u043E\u0433\u0434\u0430 \u0430\u0433\u0435\u043D\u0442 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C \u0440\u0430\u0431\u043E\u0447\u0438\u0439 \u0441\u0442\u043E\u043B`
  },
  sections: {
    deleted: (name, count) => count === 0 ? `\u0420\u0430\u0437\u0434\u0435\u043B \xAB${name}\xBB \u0443\u0434\u0430\u043B\u0451\u043D` : `\u0420\u0430\u0437\u0434\u0435\u043B \xAB${name}\xBB \u0443\u0434\u0430\u043B\u0451\u043D \u2014 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \u0431\u0435\u0437 \u0440\u0430\u0437\u0434\u0435\u043B\u0430: ${count}`,
    emptyHint: "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0441\u044E\u0434\u0430 \u0430\u0433\u0435\u043D\u0442\u043E\u0432",
    headingTip: "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0441\u044E\u0434\u0430 \u0430\u0433\u0435\u043D\u0442\u043E\u0432 \xB7 \u0434\u0432\u043E\u0439\u043D\u043E\u0439 \u0449\u0435\u043B\u0447\u043E\u043A \u0434\u043B\u044F \u043F\u0435\u0440\u0435\u0438\u043C\u0435\u043D\u043E\u0432\u0430\u043D\u0438\u044F"
  }
};
var fr = {
  bot: {
    attentionBlocked: "Agent bloqu\xE9 \u2014 consultez son dernier message",
    attentionProviderAuth: "Reconnectez-vous pour cet agent",
    groupsLoadFailed: "Impossible de charger les groupes de l\u2019agent",
    hiddenToast: (name) => `${name} masqu\xE9 \u2014 utilisez le bouton en forme d\u2019\u0153il de la liste des agents pour le retrouver`,
    loadFailed: "Impossible de charger l\u2019agent",
    metadataLoadFailed: "Impossible de charger les donn\xE9es de l\u2019agent",
    newChatWith: "Nouvelle discussion avec cet agent",
    newTitle: "Nouvel agent",
    openBotChat: "Ouvrir la discussion avec l\u2019agent",
    openBotChatInNewTab: "Ouvrir la discussion avec l\u2019agent dans un nouvel onglet"
  },
  canonical: {
    createDuplicateMember: "Une discussion de groupe h\xE9berg\xE9e sur cette machine n\xE9cessite des agents distincts avec des identifiants uniques ; @all et @everyone sont r\xE9serv\xE9s.",
    createEnded: "Hermes a refus\xE9 cette discussion de groupe : elle a peut-\xEAtre \xE9t\xE9 modifi\xE9e ou supprim\xE9e ailleurs. R\xE9essayez pour en cr\xE9er une nouvelle.",
    createGroupSize: "Une discussion de groupe h\xE9berg\xE9e sur cette machine n\xE9cessite de deux \xE0 six agents.",
    createOtherConnection: "Une discussion de groupe h\xE9berg\xE9e sur cette machine ne peut accueillir que des agents de cette connexion.",
    createRefused: "Hermes n\u2019a pas pu cr\xE9er cette discussion de groupe.",
    createUncertain: "Hermes n\u2019a pas r\xE9pondu : cette discussion de groupe existe peut-\xEAtre d\xE9j\xE0. R\xE9essayez pour l\u2019ouvrir. Elle ne sera pas cr\xE9\xE9e deux fois.",
    disbandMemberHomeUnknown: "La discussion de groupe peut encore \xEAtre en cours, mais un de ses agents n\u2019est plus configur\xE9 sur l\u2019ordinateur qui ex\xE9cute la discussion de groupe. Ajoutez \xE0 nouveau cet agent \xE0 hosted_rooms.profiles pour pouvoir confirmer son arr\xEAt, puis r\xE9essayez de dissoudre la discussion de groupe.",
    disbandServiceRequired: "Hermes doit fonctionner sur l\u2019ordinateur qui ex\xE9cute cette discussion de groupe pour arr\xEAter ses agents et r\xE9voquer leurs acc\xE8s. D\xE9marrez ou reconnectez Hermes sur cet ordinateur, puis r\xE9essayez de dissoudre la discussion de groupe.",
    disbandStopPending: "Les agents de cette discussion de groupe n\u2019ont pas tous confirm\xE9 leur arr\xEAt. R\xE9essayez de dissoudre la discussion une fois que tous l\u2019auront confirm\xE9. Pour un tour en attente, utilisez R\xE9essayer ou Ignorer si ces actions sont propos\xE9es dans la discussion de groupe.",
    disbandUnconfirmed: "La fin de la discussion de groupe n\u2019a pas pu \xEAtre confirm\xE9e. L\u2019ordinateur d\u2019un agent est peut-\xEAtre en veille ou hors ligne. R\xE9essayez lorsqu\u2019il sera de nouveau disponible.",
    discardWarning: "Des changements ont peut-\xEAtre d\xE9j\xE0 eu lieu. Abandonner le tour ne les annule pas. Pour un agent sur un autre ordinateur, il faut attendre que cet ordinateur confirme que le tour est arr\xEAt\xE9 ou n\u2019a jamais d\xE9marr\xE9.",
    driverUnavailable: "Cette discussion de groupe est indisponible. Mettez \xE0 jour Hermes sur la machine qui l\u2019h\xE9berge ou reconnectez-vous \xE0 cette machine.",
    groupDriverStopped: "Les discussions de groupe ne peuvent pas s\u2019ouvrir ici pour le moment : les discussions de groupe ne s\u2019ex\xE9cutent pas sur la machine de cette connexion. Red\xE9marrez ou mettez \xE0 jour Hermes sur cette machine, puis r\xE9essayez. Rien n\u2019est perdu : les messages pr\xE9c\xE9dents restent o\xF9 ils sont.",
    groupsUnreachable: "Impossible de joindre la machine de cette connexion pour ouvrir cette discussion de groupe. V\xE9rifiez que Hermes y fonctionne et que vous \xEAtes connect\xE9, puis r\xE9essayez. Rien n\u2019est perdu : les messages pr\xE9c\xE9dents restent o\xF9 ils sont.",
    legacyRoom: "Desktop g\xE9rait lui-m\xEAme cette discussion de groupe, elle ne peut donc pas continuer sur cette machine. D\xE9marrez un nouveau groupe avec les m\xEAmes agents : il continue de fonctionner quand Desktop est ferm\xE9. Les messages pr\xE9c\xE9dents n\u2019y sont pas copi\xE9s.",
    legacyRoomBlocked: "Desktop g\xE9rait lui-m\xEAme cette discussion de groupe, elle ne peut donc pas continuer sur cette machine, et ces agents ne peuvent pas former une discussion de groupe h\xE9berg\xE9e sur cette machine tels quels (la raison figure ci-dessous). D\xE9marrez une nouvelle discussion de groupe et choisissez ses agents. Les messages pr\xE9c\xE9dents n\u2019y sont pas copi\xE9s.",
    legacyRoomElsewhere: "Cette discussion de groupe ne peut pas continuer ici : elle comprend des agents sur d\u2019autres ordinateurs, et une discussion de groupe h\xE9berg\xE9e sur cette machine n\u2019accueille que les agents d\u2019une seule connexion. Passez \xE0 la connexion o\xF9 ces agents fonctionnent et d\xE9marrez-y un groupe, ou d\xE9marrez une nouvelle discussion de groupe avec des agents de cette connexion. Les messages pr\xE9c\xE9dents ne sont pas copi\xE9s dans un nouveau groupe.",
    otherConnections: "Agents sur d\u2019autres connexions : {connections}",
    peerJoinChanged: "{name} ne peut pas rejoindre cette discussion de groupe : les r\xE9glages de l\u2019agent sur son ordinateur ont chang\xE9 depuis la cr\xE9ation de la discussion de groupe. D\xE9marrez une nouvelle discussion de groupe pour l\u2019inclure.",
    peerStartWithoutConfirm: "Une nouvelle discussion de groupe est cr\xE9\xE9e avec les autres agents. L\u2019originale ne se termine qu\u2019apr\xE8s leur arriv\xE9e et la confirmation de l\u2019arr\xEAt et de la r\xE9vocation des acc\xE8s de chaque membre d\u2019origine. Si une \xE9tape \xE9choue, les deux discussions sont conserv\xE9es. Les messages pr\xE9c\xE9dents ne sont pas copi\xE9s. R\xE9utiliser cette action apr\xE8s la cr\xE9ation cr\xE9e une autre discussion de groupe.",
    peerStartWithoutRetry: "Utilisez R\xE9essayer pour ces agents dans la nouvelle discussion de groupe.",
    peerTargetSetup: "{connection} ne peut pas encore accueillir de agent pour une discussion de groupe sur un autre ordinateur. {reason}",
    readTimedOut: "Hermes n\u2019a pas r\xE9pondu \xE0 temps. Il attend peut-\xEAtre l\u2019ordinateur d\u2019un agent. Choisissez Actualiser pour r\xE9essayer.",
    reasonAgentBlocked: "L\u2019agent est bloqu\xE9",
    reasonGatewayRestarted: "Hermes a red\xE9marr\xE9 sur la machine de l\u2019agent",
    reasonMemberUnavailable: "L\u2019agent est indisponible",
    reasonPrepareFailed: "Les agents n\u2019ont pas pu d\xE9marrer",
    reasonRuntimeOffline: "L\u2019agent est hors ligne",
    reasonSlotWait: "Trop de agents sont en cours d\u2019ex\xE9cution",
    reasonTargetBusy: "L\u2019agent est occup\xE9",
    reasonTargetScope: "L\u2019agent n\u2019a pas pu acc\xE9der \xE0 ses identifiants",
    sendRefused: "Hermes a refus\xE9 ce message. Modifiez-le puis renvoyez-le.",
    turnNoAnswer: "l\u2019agent n\u2019a pas r\xE9pondu \xE0 temps"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `Fonctionne sur ${local ? "cet appareil" : owner}, m\xEAme lorsque ce Desktop est ferm\xE9. Les agents des autres ordinateurs acceptent uniquement du texte.`,
    ownerCannotSeatPeers: (place) => `Hermes sur ${place} ne peut pas encore accueillir de agents d\u2019autres ordinateurs. Mettez-y Hermes \xE0 jour et lancez sa passerelle (hermes gateway run), puis r\xE9essayez.`,
    peerGatewayChanged: (place) => `${place} ex\xE9cute maintenant une autre installation de Hermes que celle de cet agent. Reconnectez-le, puis r\xE9essayez.`,
    peerRouteMissing: "L\u2019ordinateur d\u2019un agent s\xE9lectionn\xE9 n\u2019est pas connect\xE9. Reconnectez-le, puis r\xE9essayez.",
    pickBots: (max) => `Choisissez de 2 \xE0 ${max} agents.`,
    selectionElsewhere: (connection) => `Ces agents se trouvent tous sur ${connection}. Ajoutez un agent de cette connexion, ou passez sur ${connection} pour cr\xE9er un groupe avec ses agents.`
  },
  group: {
    activityBot: "Un agent",
    activitySlotWait: "n\u2019a pas pu d\xE9marrer \u2014 trop de agents en cours d\u2019ex\xE9cution",
    allHeldStatus: (count) => count === 1 ? "L\u2019agent est en pause" : `Les ${count} agents sont tous en pause`,
    attachHint: "Joindre des fichiers \u2014 tous les agents qui r\xE9pondent les verront",
    composerPlaceholder: "\xC9crivez un message \u2014 tous les agents de cette discussion de groupe le verront.",
    createBotFirst: "Aucun agent pour le moment \u2014 cr\xE9ez-en un d\u2019abord.",
    noSeatableBots: "Aucun de vos agents ne peut encore rejoindre une discussion de groupe ici :",
    cannotJoinHere: "Ces agents ne peuvent pas rejoindre une discussion de groupe ici :",
    nonePicked: "Aucun agent choisi pour l\u2019instant",
    unseatableHere: "Hermes sur cette machine ne l\u2019accepte pas dans les discussions de groupe \u2014 il n\u2019est pas servi ici ou il est en cours de retrait",
    createDesc: (max) => `Choisissez de 2 \xE0 ${max} agents. Les appartenances locales se synchronisent via chaque agent ; pour les agents sur d\u2019autres ordinateurs, l\u2019appartenance n\u2019est enregistr\xE9e que dans cette discussion de groupe.`,
    created: (group, count) => `\xAB ${group} \xBB cr\xE9\xE9 avec ${count} agent${count > 1 ? "s" : ""}`,
    deleteDesc: (group) => `Ceci retire \xAB ${group} \xBB des groupes de ses agents et efface l\u2019historique partag\xE9 de la discussion de groupe. Les agents et leurs discussions individuelles sont conserv\xE9s.`,
    disbandDescSuffix: (count) => ` de ${count === 1 ? "son agent" : `ses ${count} agents`} et efface l\u2019historique partag\xE9 de la discussion de groupe. ${count === 1 ? "L\u2019agent et ses sessions" : "Les agents et leurs sessions"} par groupe sont conserv\xE9s.`,
    dropToRoom: "D\xE9poser pour joindre \u2014 tous les agents qui r\xE9pondent le verront",
    everyoneMeta: "Tous les agents de la discussion de groupe",
    holdReleaseHint: "Mentionnez un agent en pause ou envoyez @all resume pour reprendre.",
    manageDesc: "Un agent peut rejoindre plusieurs discussions de groupe. Les adh\xE9sions sont synchronis\xE9es sur chaque ordinateur.",
    manageMembersDesc: (max, group) => `Choisissez de 2 \xE0 ${max} agents pour \xAB ${group} \xBB. La discussion de groupe, son historique et les sessions de ses membres sont conserv\xE9s.`,
    memberCount: (count) => `${count} agent${count > 1 ? "s" : ""}`,
    memberSizeError: (max) => `Une discussion de groupe n\xE9cessite de 2 \xE0 ${max} agents`,
    mentionBot: "Agent de cette discussion de groupe",
    needsYourInput: "Un agent de cette discussion de groupe attend votre r\xE9ponse",
    noBots: "Aucun agent dans cette discussion de groupe",
    noBotsMatch: (query) => `Aucun agent ne correspond \xE0 \xAB ${query} \xBB`,
    noMembersToSend: (group) => `${group} n\u2019a aucun membre \xE0 qui envoyer le message \u2014 ajoutez un agent ou rouvrez la discussion de groupe si les membres sont encore en cours de chargement.`,
    searchToAdd: "Rechercher des agents \xE0 ajouter",
    searchToAddPlaceholder: "Rechercher des agents \xE0 ajouter\u2026",
    sendRouteRequired: "L\u2019envoi dans cette discussion de groupe n\xE9cessite sa connexion, son agent et son identifiant",
    slashCommandsUnsupported: "Les commandes slash ne sont pas disponibles dans les discussions de groupe. Ouvrez une discussion individuelle avec un agent pour les utiliser."
  },
  roster: {
    allGateways: "Toutes les machines",
    allHidden: "Tous les agents sont masqu\xE9s",
    botsAndGroups: "Agents et discussions de groupe",
    botsOnly: "Agents uniquement",
    currentGateway: "Machine actuelle",
    emptyDesc: "Cr\xE9ez votre premier agent.",
    emptyTitle: "Aucun agent pour le moment",
    gatewayRemoved: "Machine supprim\xE9e",
    newBotOrGroup: "Nouvel agent ou discussion de groupe",
    noHiddenMatch: "Aucun agent masqu\xE9 ne correspond \xE0 ces filtres.",
    noMatchFilters: "Aucun agent ni discussion de groupe ne correspond \xE0 ces filtres.",
    noMatchFiltersOn: (gateway) => `Aucun agent ni discussion de groupe ne correspond \xE0 ces filtres sur ${gateway}`,
    noMatchQuery: (query) => `Aucun agent ni discussion de groupe ne correspond \xE0 \xAB ${query} \xBB`,
    noMatchQueryOn: (query, gateway) => `Aucun agent ni discussion de groupe ne correspond \xE0 \xAB ${query} \xBB sur ${gateway}`,
    rosterUnavailable: (reason) => `Liste indisponible : ${reason}. Si votre version de Hermes ne prend pas en charge profiles.list, mettez Hermes \xE0 jour et red\xE9marrez-le.`,
    search: "Rechercher des agents et des discussions de groupe",
    searchPlaceholder: "Rechercher des agents et des discussions de groupe\u2026",
    showHidden: "Afficher les agents masqu\xE9s",
    title: "Agents",
    waitingForGateway: "En attente de la connexion \xE0 la machine\u2026 (les machines distantes peuvent prendre quelques secondes ; nouvelle tentative automatique)"
  },
  screen: {
    autoOpenMenu: "Ouvrir l\u2019\xE9cran lorsque l\u2019agent l\u2019utilise",
    autoOpenOnToast: (name) => `L\u2019\xE9cran de ${name} s\u2019ouvre lorsque l\u2019agent commence \xE0 utiliser son bureau`
  },
  sections: {
    deleted: (name, count) => count === 0 ? `Section \xAB ${name} \xBB supprim\xE9e` : `Section \xAB ${name} \xBB supprim\xE9e \u2014 ${count} agent${count === 1 ? "" : "s"} sans section`,
    emptyHint: "Glissez des agents ici",
    headingTip: "D\xE9posez des agents ici \xB7 double-cliquez pour renommer"
  }
};
var de = {
  bot: {
    attentionBlocked: "Agent blockiert \u2014 letzte Nachricht ansehen",
    attentionProviderAuth: "F\xFCr diesen Agenten erneut anmelden",
    groupsLoadFailed: "Agent-Gruppen konnten nicht geladen werden",
    hiddenToast: (name) => `${name} ausgeblendet \u2014 das Augensymbol \xFCber der Agenten-Liste zeigt ausgeblendete Agenten`,
    loadFailed: "Agent konnte nicht geladen werden",
    metadataLoadFailed: "Agent-Metadaten konnten nicht geladen werden",
    newChatWith: "Neuer Chat mit diesem Agenten",
    newTitle: "Neuer Agent",
    openBotChat: "Agenten-Chat \xF6ffnen",
    openBotChatInNewTab: "Agenten-Chat in neuem Tab \xF6ffnen"
  },
  canonical: {
    createDuplicateMember: "Ein auf diesem Rechner gehosteter Gruppenchat braucht unterschiedliche Agenten mit eindeutigen Handles; @all und @everyone sind reserviert.",
    createEnded: "Hermes hat diesen Gruppenchat abgelehnt. Er wurde m\xF6glicherweise an anderer Stelle ge\xE4ndert oder entfernt. Versuchen Sie es erneut, um einen neuen zu erstellen.",
    createGroupSize: "Ein auf diesem Rechner gehosteter Gruppenchat braucht zwei bis sechs Agenten.",
    createOtherConnection: "Ein auf diesem Rechner gehosteter Gruppenchat kann nur Agenten dieser Verbindung aufnehmen.",
    createRefused: "Hermes konnte diesen Gruppenchat nicht erstellen.",
    createUncertain: "Hermes hat nicht geantwortet, daher gibt es diesen Gruppenchat m\xF6glicherweise schon. Versuchen Sie es erneut, um ihn zu \xF6ffnen. Er wird nicht doppelt erstellt.",
    disbandMemberHomeUnknown: "Der Gruppenchat arbeitet m\xF6glicherweise noch, aber einer seiner Agenten ist auf dem Computer, auf dem der Gruppenchat l\xE4uft, nicht mehr konfiguriert. F\xFCgen Sie den Agenten wieder zu hosted_rooms.profiles hinzu, damit sein Stopp best\xE4tigt werden kann. Versuchen Sie dann erneut, den Gruppenchat aufzul\xF6sen.",
    disbandServiceRequired: "Hermes muss auf dem Computer laufen, der diesen Gruppenchat ausf\xFChrt, um die Agenten zu stoppen und ihren Zugriff aufzuheben. Starten Sie Hermes dort oder verbinden Sie es erneut und versuchen Sie dann erneut, den Gruppenchat aufzul\xF6sen.",
    disbandStopPending: "Die Agenten in diesem Gruppenchat haben noch nicht alle best\xE4tigt, dass sie gestoppt wurden. Versuchen Sie erneut, den Gruppenchat aufzul\xF6sen, sobald alle dies best\xE4tigt haben. Nutzen Sie bei einem wartenden Turn \u201EErneut versuchen\u201C oder \u201EVerwerfen\u201C, wenn diese Aktionen im Gruppenchat angeboten werden.",
    disbandUnconfirmed: "Das Ende des Gruppenchats konnte nicht best\xE4tigt werden. Der Computer eines Agenten ist m\xF6glicherweise im Ruhezustand oder offline. Versuchen Sie es erneut, sobald er wieder erreichbar ist.",
    discardWarning: "Es k\xF6nnen bereits \xC4nderungen erfolgt sein. Verwerfen macht sie nicht r\xFCckg\xE4ngig. Bei einem Agent auf einem anderen Computer wird gewartet, bis dieser Computer best\xE4tigt, dass der Turn gestoppt wurde oder nie begonnen hat.",
    driverUnavailable: "Dieser Gruppenchat ist nicht verf\xFCgbar. Aktualisieren Sie Hermes auf dem Rechner, auf dem er l\xE4uft, oder verbinden Sie sich erneut mit diesem Rechner.",
    groupDriverStopped: "Gruppenchats lassen sich hier gerade nicht \xF6ffnen: Auf dem Rechner dieser Verbindung laufen keine Gruppenchats. Starten Sie Hermes auf diesem Rechner neu oder aktualisieren Sie es, und versuchen Sie es dann erneut. Nichts geht verloren: Fr\xFChere Nachrichten bleiben, wo sie sind.",
    groupsUnreachable: "Der Rechner dieser Verbindung war nicht erreichbar, um diesen Gruppenchat zu \xF6ffnen. Pr\xFCfen Sie, ob Hermes dort l\xE4uft und Sie verbunden sind, und versuchen Sie es dann erneut. Nichts geht verloren: Fr\xFChere Nachrichten bleiben, wo sie sind.",
    legacyRoom: "Desktop hat diesen Gruppenchat selbst ausgef\xFChrt, daher kann er auf diesem Rechner nicht weiterlaufen. Starten Sie eine neue Gruppe mit denselben Agenten: Sie arbeitet weiter, wenn Desktop geschlossen ist. Fr\xFChere Nachrichten werden nicht in sie kopiert.",
    legacyRoomBlocked: "Desktop hat diesen Gruppenchat selbst ausgef\xFChrt, daher kann er auf diesem Rechner nicht weiterlaufen, und diese Agenten k\xF6nnen so keinen auf diesem Rechner gehosteten Gruppenchat bilden (den Grund finden Sie unten). Starten Sie einen neuen Gruppenchat und w\xE4hlen Sie seine Agenten. Fr\xFChere Nachrichten werden nicht in ihn kopiert.",
    legacyRoomElsewhere: "Dieser Gruppenchat kann hier nicht weiterlaufen: Er enth\xE4lt Agenten auf anderen Computern, und ein auf diesem Rechner gehosteter Gruppenchat nimmt nur Agenten einer einzigen Verbindung auf. Wechseln Sie zu der Verbindung, auf der diese Agenten laufen, und starten Sie dort eine Gruppe, oder starten Sie einen neuen Gruppenchat mit Agenten dieser Verbindung. Fr\xFChere Nachrichten werden nicht in eine neue Gruppe kopiert.",
    otherConnections: "Agenten auf anderen Verbindungen: {connections}",
    peerJoinChanged: "{name} kann diesem Gruppenchat nicht beitreten: Die Agent-Einstellungen auf seinem Computer haben sich seit dem Erstellen des Gruppenchats ge\xE4ndert. Starten Sie einen neuen Gruppenchat, um ihn aufzunehmen.",
    peerStartWithoutConfirm: "Ein neuer Gruppenchat wird mit den anderen Agenten erstellt. Der urspr\xFCngliche endet erst, wenn alle beigetreten sind und Stopp und Zugriffsentzug aller urspr\xFCnglichen Mitglieder best\xE4tigt wurden. Schl\xE4gt ein Schritt fehl, bleiben beide Gruppenchats erhalten. Fr\xFChere Nachrichten werden nicht kopiert. Nach der Erstellung legt diese Aktion beim n\xE4chsten Mal einen weiteren Gruppenchat an.",
    peerStartWithoutRetry: "Verwenden Sie f\xFCr diese Agenten im neuen Gruppenchat \u201EErneut versuchen\u201C.",
    peerTargetSetup: "{connection} kann noch keinen Agenten f\xFCr einen Gruppenchat auf einem anderen Computer bereitstellen. {reason}",
    readTimedOut: "Hermes hat nicht rechtzeitig geantwortet. M\xF6glicherweise wartet es auf den Computer eines Agenten. W\xE4hlen Sie \u201EAktualisieren\u201C, um es erneut zu versuchen.",
    reasonAgentBlocked: "Der Agent ist blockiert",
    reasonGatewayRestarted: "Hermes auf dem Rechner des Agenten wurde neu gestartet",
    reasonMemberUnavailable: "Der Agent ist nicht verf\xFCgbar",
    reasonPrepareFailed: "Die Agenten konnten nicht gestartet werden",
    reasonRuntimeOffline: "Der Agent ist offline",
    reasonSlotWait: "Es laufen zu viele Agenten",
    reasonTargetBusy: "Der Agent ist besch\xE4ftigt",
    reasonTargetScope: "Der Agent konnte nicht auf seine Zugangsdaten zugreifen",
    sendRefused: "Hermes hat diese Nachricht abgelehnt. Bearbeiten Sie sie und senden Sie sie erneut.",
    turnNoAnswer: "der Agent hat nicht rechtzeitig geantwortet"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `L\xE4uft auf ${local ? "diesem Ger\xE4t" : owner}, auch wenn dieser Desktop geschlossen ist. Auf anderen Computern empfangen Agenten nur Text.`,
    ownerCannotSeatPeers: (place) => `Hermes auf ${place} kann noch keine Agenten anderer Computer aufnehmen. Aktualisieren Sie Hermes dort, starten Sie sein Gateway (hermes gateway run) und versuchen Sie es erneut.`,
    peerGatewayChanged: (place) => `Auf ${place} l\xE4uft jetzt eine andere Hermes-Installation als die, von der dieser Agent stammt. Verbinden Sie ihn neu und versuchen Sie es erneut.`,
    peerRouteMissing: "Der Computer eines ausgew\xE4hlten Agenten ist nicht verbunden. Verbinden Sie ihn neu und versuchen Sie es erneut.",
    pickBots: (max) => `W\xE4hlen Sie 2\u2013${max} Agenten.`,
    selectionElsewhere: (connection) => `Diese Agenten liegen alle auf ${connection}. F\xFCge einen Agenten dieser Verbindung hinzu oder wechsle zu ${connection}, um eine Gruppe mit dessen Agenten zu starten.`
  },
  group: {
    activityBot: "Ein Agent",
    activitySlotWait: "konnte nicht starten \u2014 zu viele Agenten laufen",
    allHeldStatus: (count) => count === 1 ? "Der Agent ist pausiert" : `Alle ${count} Agenten sind pausiert`,
    attachHint: "Dateien anh\xE4ngen \u2014 jeder antwortende Agent sieht sie",
    composerPlaceholder: "Schreibe etwas \u2014 jeder Agent in diesem Gruppenchat sieht deine Nachricht.",
    createBotFirst: "Noch keine Agenten \u2014 erstellen Sie zuerst einen.",
    noSeatableBots: "Noch keiner Ihrer Agenten kann hier einem Gruppenchat beitreten:",
    cannotJoinHere: "Diese Agenten k\xF6nnen hier keinem Gruppenchat beitreten:",
    nonePicked: "Noch keine Agenten ausgew\xE4hlt",
    unseatableHere: "Hermes auf dieser Maschine nimmt ihn nicht in Gruppenchats auf \u2013 er wird hier nicht bereitgestellt oder wird gerade stillgelegt",
    createDesc: (max) => `W\xE4hlen Sie 2\u2013${max} Agenten. Lokale Mitgliedschaften werden \xFCber den jeweiligen Agenten synchronisiert; f\xFCr Agenten auf anderen Computern wird die Mitgliedschaft nur in diesem Gruppenchat gespeichert.`,
    created: (group, count) => `\u201E${group}\u201C mit ${count} Agenten erstellt`,
    deleteDesc: (group) => `Dies entfernt \u201E${group}\u201C aus den Gruppen seiner Agenten und l\xF6scht den gemeinsamen Verlauf des Gruppenchats. Die Agenten und ihre einzelnen Chats bleiben erhalten.`,
    disbandDescSuffix: (count) => ` von ${count === 1 ? "ihrem Agenten" : `ihren ${count} Agenten`} und l\xF6scht den gemeinsamen Verlauf des Gruppenchats. ${count === 1 ? "Der Agent selbst und seine Sitzungen" : "Die Agenten selbst und ihre Sitzungen"} pro Gruppe bleiben erhalten.`,
    dropToRoom: "Zum Anh\xE4ngen ablegen \u2014 jeder antwortende Agent sieht es",
    everyoneMeta: "Jeder Agent im Gruppenchat",
    holdReleaseHint: "Erw\xE4hne einen pausierten Agenten oder sende @all resume, um fortzufahren.",
    manageDesc: "Ein Agent kann mehreren Gruppenchats beitreten. Mitgliedschaften werden auf allen Computern synchronisiert.",
    manageMembersDesc: (max, group) => `W\xE4hlen Sie 2\u2013${max} Agenten f\xFCr \u201E${group}\u201C. Der Gruppenchat, sein Verlauf und die Sitzungen seiner Mitglieder bleiben erhalten.`,
    memberCount: (count) => `${count} Agent${count === 1 ? "" : "en"}`,
    memberSizeError: (max) => `Ein Gruppenchat braucht 2 bis ${max} Agenten`,
    mentionBot: "Agent in diesem Gruppenchat",
    needsYourInput: "Ein Agent in diesem Gruppenchat ben\xF6tigt deine Eingabe",
    noBots: "Keine Agenten in diesem Gruppenchat",
    noBotsMatch: (query) => `Keine Agenten f\xFCr \u201E${query}\u201C gefunden`,
    noMembersToSend: (group) => `${group} hat keine Empf\xE4nger \u2014 f\xFCge einen Agenten hinzu oder \xF6ffne den Gruppenchat erneut, falls die Mitglieder noch laden.`,
    searchToAdd: "Agenten zum Hinzuf\xFCgen suchen",
    searchToAddPlaceholder: "Agenten zum Hinzuf\xFCgen suchen\u2026",
    sendRouteRequired: "Zum Senden an diesen Gruppenchat werden Verbindung, Agent und Gruppenchat-ID ben\xF6tigt",
    slashCommandsUnsupported: "Slash-Befehle sind in Gruppenchats nicht verf\xFCgbar. \xD6ffne daf\xFCr einen einzelnen Agenten-Chat."
  },
  roster: {
    allGateways: "Alle Rechner",
    allHidden: "Alle Agenten sind ausgeblendet",
    botsAndGroups: "Agenten und Gruppenchats",
    botsOnly: "Nur Agenten",
    currentGateway: "Aktueller Rechner",
    emptyDesc: "Erstelle deinen ersten Agenten.",
    emptyTitle: "Noch keine Agenten",
    gatewayRemoved: "Rechner entfernt",
    newBotOrGroup: "Neuer Agent oder Gruppenchat",
    noHiddenMatch: "Keine ausgeblendeten Agenten entsprechen diesen Filtern.",
    noMatchFilters: "Keine Agenten oder Gruppenchats entsprechen diesen Filtern.",
    noMatchFiltersOn: (gateway) => `Keine Agenten oder Gruppenchats entsprechen diesen Filtern auf ${gateway}`,
    noMatchQuery: (query) => `Keine Agenten oder Gruppenchats f\xFCr \u201E${query}\u201C gefunden`,
    noMatchQueryOn: (query, gateway) => `Keine Agenten oder Gruppenchats f\xFCr \u201E${query}\u201C auf ${gateway} gefunden`,
    rosterUnavailable: (reason) => `Liste nicht verf\xFCgbar: ${reason}. Falls deine Hermes-Version profiles.list noch nicht unterst\xFCtzt, aktualisiere Hermes und starte es neu.`,
    search: "Agenten und Gruppenchats suchen",
    searchPlaceholder: "Agenten und Gruppenchats suchen\u2026",
    showHidden: "Ausgeblendete Agenten anzeigen",
    title: "Agenten",
    waitingForGateway: "Warte auf die Verbindung zum Rechner\u2026 (entfernte Rechner k\xF6nnen einige Sekunden ben\xF6tigen; automatischer neuer Versuch)"
  },
  screen: {
    autoOpenMenu: "Bildschirm \xF6ffnen, wenn der Agent ihn verwendet",
    autoOpenOnToast: (name) => `Der Bildschirm von ${name} \xF6ffnet sich, sobald der Agent seinen Desktop verwendet`
  },
  sections: {
    deleted: (name, count) => count === 0 ? `\u201E${name}\u201C gel\xF6scht` : `\u201E${name}\u201C gel\xF6scht \u2014 ${count} Agent${count === 1 ? "" : "en"} jetzt nicht zugeordnet`,
    emptyHint: "Agenten hierher ziehen",
    headingTip: "Agenten hier ablegen \xB7 zum Umbenennen doppelklicken"
  }
};
var es = {
  bot: {
    attentionBlocked: "Agente bloqueado \u2014 consulta su \xFAltimo mensaje",
    attentionProviderAuth: "Vuelve a iniciar sesi\xF3n con este agente",
    groupsLoadFailed: "No se pudieron cargar los grupos del agente",
    hiddenToast: (name) => `${name} oculto \u2014 usa el bot\xF3n del ojo en la lista de agentes para verlo`,
    loadFailed: "No se pudo cargar el agente",
    metadataLoadFailed: "No se pudieron cargar los datos del agente",
    newChatWith: "Nuevo chat con este agente",
    newTitle: "Nuevo agente",
    openBotChat: "Abrir chat con el agente",
    openBotChatInNewTab: "Abrir chat con el agente en una pesta\xF1a nueva"
  },
  canonical: {
    createDuplicateMember: "Un chat de grupo alojado en esta m\xE1quina necesita agentes distintos con identificadores \xFAnicos; @all y @everyone est\xE1n reservados.",
    createEnded: "Hermes rechaz\xF3 este chat de grupo; puede que se haya cambiado o eliminado en otro lugar. Int\xE9ntalo de nuevo para crear uno nuevo.",
    createGroupSize: "Un chat de grupo alojado en esta m\xE1quina necesita de dos a seis agentes.",
    createOtherConnection: "Un chat de grupo alojado en esta m\xE1quina solo puede incluir agentes de esta conexi\xF3n.",
    createRefused: "Hermes no pudo crear este chat de grupo.",
    createUncertain: "Hermes no respondi\xF3, as\xED que este chat de grupo puede que ya exista. Int\xE9ntalo de nuevo para abrirlo. No se crear\xE1 dos veces.",
    disbandMemberHomeUnknown: "El chat de grupo puede seguir trabajando, pero uno de sus agentes ya no est\xE1 configurado en el equipo que ejecuta el chat de grupo. Vuelve a a\xF1adir ese agente a hosted_rooms.profiles para poder confirmar su parada y vuelve a intentar disolver el chat de grupo.",
    disbandServiceRequired: "Hermes debe estar en ejecuci\xF3n en el equipo que gestiona este chat de grupo para detener sus agentes y revocar sus accesos. Inicia o reconecta Hermes all\xED y vuelve a intentar disolver el chat de grupo.",
    disbandStopPending: "Los agentes de este chat de grupo a\xFAn no han confirmado todos que se hayan detenido. Vuelve a intentar disolver el chat cuando todos lo confirmen. Para un turno pendiente, usa Reintentar o Descartar si esas acciones se ofrecen en el chat de grupo.",
    disbandUnconfirmed: "No pudimos confirmar que el chat de grupo haya terminado. El equipo de un agente puede estar suspendido o sin conexi\xF3n. Reint\xE9ntalo cuando vuelva a estar disponible.",
    discardWarning: "Es posible que ya se hayan producido cambios. Descartar no los deshace. Si el agente est\xE1 en otro equipo, se espera a que ese equipo confirme que el turno se ha detenido o nunca lleg\xF3 a empezar.",
    driverUnavailable: "Este chat de grupo no est\xE1 disponible. Actualiza Hermes en la m\xE1quina que lo aloja o vuelve a conectarte a esa m\xE1quina.",
    groupDriverStopped: "Los chats de grupo no se pueden abrir aqu\xED ahora mismo: los chats de grupo no se est\xE1n ejecutando en la m\xE1quina de esta conexi\xF3n. Reinicia o actualiza Hermes en esa m\xE1quina y vuelve a intentarlo. No se pierde nada: los mensajes anteriores siguen donde est\xE1n.",
    groupsUnreachable: "No se pudo contactar con la m\xE1quina de esta conexi\xF3n para abrir este chat de grupo. Comprueba que Hermes se est\xE9 ejecutando all\xED y que est\xE9s conectado, y vuelve a intentarlo. No se pierde nada: los mensajes anteriores siguen donde est\xE1n.",
    legacyRoom: "Desktop ejecutaba este chat de grupo por s\xED mismo, as\xED que no puede continuar en esta m\xE1quina. Inicia un grupo nuevo con los mismos agentes: seguir\xE1 funcionando cuando Desktop est\xE9 cerrado. Los mensajes anteriores no se copian en \xE9l.",
    legacyRoomBlocked: "Desktop ejecutaba este chat de grupo por s\xED mismo, as\xED que no puede continuar en esta m\xE1quina, y estos agentes no pueden formar un chat de grupo alojado en esta m\xE1quina tal como est\xE1n (el motivo est\xE1 abajo). Inicia un chat de grupo nuevo y elige sus agentes. Los mensajes anteriores no se copian en \xE9l.",
    legacyRoomElsewhere: "Este chat de grupo no puede continuar aqu\xED: tiene agentes en otros equipos, y un chat de grupo alojado en esta m\xE1quina solo incluye agentes de una conexi\xF3n. Cambia a la conexi\xF3n donde funcionan esos agentes e inicia un grupo all\xED, o inicia un chat de grupo nuevo con agentes de esta conexi\xF3n. Los mensajes anteriores no se copian en un grupo nuevo.",
    otherConnections: "Agentes en otras conexiones: {connections}",
    peerJoinChanged: "{name} no puede unirse a este chat de grupo: la configuraci\xF3n del agente en su equipo cambi\xF3 desde que se cre\xF3 el chat de grupo. Inicia un chat de grupo nuevo para incluirlo.",
    peerStartWithoutConfirm: "Se crea un nuevo chat de grupo con los dem\xE1s agentes. El original solo termina cuando todos se unen y cada miembro original confirma la detenci\xF3n y la revocaci\xF3n de acceso. Si falla alg\xFAn paso, se conservan ambos chats. Los mensajes anteriores no se copian. Usar esta acci\xF3n de nuevo tras la creaci\xF3n genera otro chat de grupo.",
    peerStartWithoutRetry: "Usa Reintentar para estos agentes en el nuevo chat de grupo.",
    peerTargetSetup: "{connection} todav\xEDa no puede aportar un agente a un chat de grupo de otro equipo. {reason}",
    readTimedOut: "Hermes no respondi\xF3 a tiempo. Puede que est\xE9 esperando al equipo de un agente. Elige Actualizar para reintentarlo.",
    reasonAgentBlocked: "El agente est\xE1 bloqueado",
    reasonGatewayRestarted: "Hermes se reinici\xF3 en la m\xE1quina del agente",
    reasonMemberUnavailable: "El agente no est\xE1 disponible",
    reasonPrepareFailed: "No se pudieron iniciar los agentes",
    reasonRuntimeOffline: "El agente est\xE1 desconectado",
    reasonSlotWait: "Hay demasiados agentes en ejecuci\xF3n",
    reasonTargetBusy: "El agente est\xE1 ocupado",
    reasonTargetScope: "El agente no pudo acceder a sus credenciales",
    sendRefused: "Hermes rechaz\xF3 este mensaje. Ed\xEDtalo y env\xEDalo de nuevo.",
    turnNoAnswer: "el agente no respondi\xF3 a tiempo"
  },
  crossGateway: {
    gatewayPeer: (owner, local = false) => `Funciona en ${local ? "este dispositivo" : owner}, incluso cuando este Desktop est\xE1 cerrado. Los agentes de otros equipos solo reciben texto.`,
    ownerCannotSeatPeers: (place) => `Hermes en ${place} todav\xEDa no puede incorporar agentes de otros equipos. Actualiza Hermes all\xED, ejecuta su pasarela (hermes gateway run) y vuelve a intentarlo.`,
    peerGatewayChanged: (place) => `${place} ejecuta ahora otra instalaci\xF3n de Hermes distinta de la de este agente. Vuelve a conectarlo y vuelve a intentarlo.`,
    peerRouteMissing: "El equipo de un agente seleccionado no est\xE1 conectado. Vuelve a conectarlo y vuelve a intentarlo.",
    pickBots: (max) => `Elige de 2 a ${max} agentes.`,
    selectionElsewhere: (connection) => `Todos estos agentes est\xE1n en ${connection}. A\xF1ade un agente de esta conexi\xF3n o cambia a ${connection} para crear un grupo con sus agentes.`
  },
  group: {
    activityBot: "Un agente",
    activitySlotWait: "no pudo iniciar \u2014 hay demasiados agentes en ejecuci\xF3n",
    allHeldStatus: (count) => count === 1 ? "El agente est\xE1 en pausa" : `Los ${count} agentes est\xE1n en pausa`,
    attachHint: "Adjuntar archivos \u2014 todos los agentes que respondan los ver\xE1n",
    composerPlaceholder: "Escribe algo \u2014 todos los agentes de este chat de grupo ver\xE1n tu mensaje.",
    createBotFirst: "A\xFAn no hay agentes; crea uno primero.",
    noSeatableBots: "Ninguno de tus agentes puede unirse todav\xEDa a un chat de grupo aqu\xED:",
    cannotJoinHere: "Estos agentes no pueden unirse a un chat de grupo aqu\xED:",
    nonePicked: "A\xFAn no has elegido agentes",
    unseatableHere: "Hermes en esta m\xE1quina no lo admite en chats de grupo: no se sirve aqu\xED o se est\xE1 retirando",
    createDesc: (max) => `Elige de 2 a ${max} agentes. Las pertenencias locales se sincronizan a trav\xE9s de cada agente; para los agentes de otros equipos, la pertenencia solo se guarda en este chat de grupo.`,
    created: (group, count) => `\xAB${group}\xBB creado con ${count} agente${count === 1 ? "" : "s"}`,
    deleteDesc: (group) => `Esto quita \xAB${group}\xBB de los grupos de sus agentes y borra el historial compartido del chat de grupo. Los agentes y sus chats individuales se conservan.`,
    disbandDescSuffix: (count) => ` de ${count === 1 ? "su agente" : `sus ${count} agentes`} y borra el historial compartido del chat de grupo. ${count === 1 ? "El agente y sus sesiones" : "Los agentes y sus sesiones"} por grupo se conservan.`,
    dropToRoom: "Suelta para adjuntar \u2014 todos los agentes que respondan lo ver\xE1n",
    everyoneMeta: "Todos los agentes del chat de grupo",
    holdReleaseHint: "Menciona a un agente en pausa o env\xEDa @all resume para continuar.",
    manageDesc: "Un agente puede unirse a varios chats de grupo. Las membres\xEDas se sincronizan en todos los equipos.",
    manageMembersDesc: (max, group) => `Elige de 2 a ${max} agentes para \xAB${group}\xBB. El chat de grupo, su historial y las sesiones de sus miembros se conservan.`,
    memberCount: (count) => `${count} agente${count === 1 ? "" : "s"}`,
    memberSizeError: (max) => `Un chat de grupo necesita entre 2 y ${max} agentes`,
    mentionBot: "Agente de este chat de grupo",
    needsYourInput: "Un agente de este chat de grupo necesita tu respuesta",
    noBots: "No hay agentes en este chat de grupo",
    noBotsMatch: (query) => `Ning\xFAn agente coincide con \xAB${query}\xBB`,
    noMembersToSend: (group) => `${group} no tiene destinatarios \u2014 a\xF1ade un agente o vuelve a abrir el chat de grupo si a\xFAn se est\xE1n cargando los miembros.`,
    searchToAdd: "Buscar agentes para a\xF1adir",
    searchToAddPlaceholder: "Buscar agentes para a\xF1adir\u2026",
    sendRouteRequired: "Para enviar a este chat de grupo se necesitan su conexi\xF3n, agente e identificador",
    slashCommandsUnsupported: "Los comandos con barra no est\xE1n disponibles en los chats de grupo. Abre un chat individual con un agente para usarlos."
  },
  roster: {
    allGateways: "Todas las m\xE1quinas",
    allHidden: "Todos los agentes est\xE1n ocultos",
    botsAndGroups: "Agentes y chats de grupo",
    botsOnly: "Solo agentes",
    currentGateway: "M\xE1quina actual",
    emptyDesc: "Crea tu primer agente.",
    emptyTitle: "A\xFAn no hay agentes",
    gatewayRemoved: "M\xE1quina eliminada",
    newBotOrGroup: "Nuevo agente o chat de grupo",
    noHiddenMatch: "Ning\xFAn agente oculto coincide con estos filtros.",
    noMatchFilters: "Ning\xFAn agente ni chat de grupo coincide con estos filtros.",
    noMatchFiltersOn: (gateway) => `Ning\xFAn agente ni chat de grupo coincide con estos filtros en ${gateway}`,
    noMatchQuery: (query) => `Ning\xFAn agente ni chat de grupo coincide con \xAB${query}\xBB`,
    noMatchQueryOn: (query, gateway) => `Ning\xFAn agente ni chat de grupo coincide con \xAB${query}\xBB en ${gateway}`,
    rosterUnavailable: (reason) => `Lista no disponible: ${reason}. Si tu versi\xF3n de Hermes no admite profiles.list, actualiza y reinicia Hermes.`,
    search: "Buscar agentes y chats de grupo",
    searchPlaceholder: "Buscar agentes y chats de grupo\u2026",
    showHidden: "Mostrar agentes ocultos",
    title: "Agentes",
    waitingForGateway: "Esperando la conexi\xF3n con la m\xE1quina\u2026 (las m\xE1quinas remotas pueden tardar unos segundos; se reintenta autom\xE1ticamente)"
  },
  screen: {
    autoOpenMenu: "Abrir la pantalla cuando el agente la use",
    autoOpenOnToast: (name) => `La pantalla de ${name} se abre cuando el agente empieza a usar su escritorio`
  },
  sections: {
    deleted: (name, count) => count === 0 ? `Secci\xF3n \xAB${name}\xBB eliminada` : `Secci\xF3n \xAB${name}\xBB eliminada \u2014 ${count} agente${count === 1 ? "" : "s"} sin secci\xF3n`,
    emptyHint: "Arrastra agentes aqu\xED",
    headingTip: "Suelta agentes aqu\xED \xB7 doble clic para renombrar"
  }
};
var BOTS_REDESIGN_WORDING = {
  en,
  ja,
  zh,
  "zh-hant": zhHant,
  ar,
  ru,
  fr,
  de,
  es
};

// src/hermes-mirror/plugins/hermes-bots/relay.ts
import { host as host5, LruCache } from "@hermes/plugin-sdk";
import { botHandle as botHandle2, clearBotAttention, noteBotAttention } from "@host/hermes-mirror/plugins/hermes-bots/data";

// src/hermes-mirror/plugins/hermes-bots/relay-budget.ts
var RELAY_TURN_LOCK_WAIT_MS = 12e4;
var RELAY_TURN_ATTEMPT_MS = 6e5;
var RELAY_TURN_MAX_ATTEMPTS = 2;
var RELAY_DELIVER_BACKEND_CEILING_MS = RELAY_TURN_LOCK_WAIT_MS + RELAY_TURN_ATTEMPT_MS * RELAY_TURN_MAX_ATTEMPTS;
var RELAY_DELIVER_SETTLEMENT_MARGIN_MS = 18e4;
var RELAY_DELIVER_TIMEOUT_MS = RELAY_DELIVER_BACKEND_CEILING_MS + RELAY_DELIVER_SETTLEMENT_MARGIN_MS;

// src/hermes-mirror/plugins/hermes-bots/relay.ts
import { ID as ID2 } from "@host/hermes-mirror/plugins/hermes-bots/shared";
var RELAY_ROSTER_INTERVAL_MS = 6e4;
var RELAY_DRAIN_INTERVAL_MS = 3e4;
var RELAY_PUSH_DEBOUNCE_MS = 250;
var relay = {
  disposed: false,
  drainBusy: false,
  drainRerun: false,
  drainTimer: null,
  pushDebounceTimer: null,
  pushUnsub: null,
  rosterBusy: false,
  rosterGeneration: 0,
  rosterClearedFor: null,
  rosterTimer: null
};
var relayRouteRetentions = /* @__PURE__ */ new Map();
var pendingRelays = /* @__PURE__ */ new Map();
function pendingRelaysFor(sender) {
  const senderKey = JSON.stringify(sender.route);
  const pending = pendingRelays.get(senderKey) || /* @__PURE__ */ new Map();
  pendingRelays.set(senderKey, pending);
  return pending;
}
var RELAY_OUTBOX_ANY = "*";
var routesWithOutboxWork = /* @__PURE__ */ new Set();
function relayBotModeOn() {
  const decisions = host5.pluginDecisions?.get() ?? {};
  return ID2 in decisions ? Boolean(decisions[ID2]) : true;
}
function noteRelayOutboxWork(event) {
  const id = String(event?.connectionId || "").trim();
  routesWithOutboxWork.add(id || RELAY_OUTBOX_ANY);
}
function takeRelayOutboxWork() {
  const any = routesWithOutboxWork.has(RELAY_OUTBOX_ANY);
  const ids = new Set(routesWithOutboxWork);
  routesWithOutboxWork.clear();
  return { any, ids };
}
function routeSignaledOutboxWork(connectionId, work) {
  return work.any || work.ids.has(connectionId);
}
function relayEligibleRoutes(routes) {
  const routesByConnection = /* @__PURE__ */ new Map();
  for (const route of routes) {
    if (!route || typeof route.connectionId !== "string" || !route.connectionId || route.mode !== "local" && route.mode !== "remote" || route.primary !== void 0 && route.primary !== true) {
      return routes;
    }
    const grouped = routesByConnection.get(route.connectionId) || [];
    grouped.push(route);
    routesByConnection.set(route.connectionId, grouped);
  }
  const primaryGroups = [...routesByConnection.entries()].filter(
    ([, grouped]) => grouped.some((route) => route.primary === true)
  );
  if (primaryGroups.length !== 1) {
    return routes;
  }
  const [primaryId, primaryRoutes] = primaryGroups[0];
  if (primaryRoutes.some((route) => route.mode !== "remote" || route.primary !== true)) {
    return routes;
  }
  const localGroups = [...routesByConnection.entries()].filter(
    ([, grouped]) => grouped.some((route) => route.mode === "local")
  );
  if (localGroups.length !== 1 || localGroups[0][1].some((route) => route.mode !== "local") || localGroups[0][0] === primaryId) {
    return routes;
  }
  const localId = localGroups[0][0];
  return routes.filter((route) => route.connectionId !== localId);
}
function syncRelayRetention(connections) {
  if (typeof host5.retainProfileSocket !== "function") {
    return;
  }
  const live = new Set(connections.map((connection) => JSON.stringify(connection.route)));
  for (const [id, release] of [...relayRouteRetentions]) {
    if (!live.has(id)) {
      relayRouteRetentions.delete(id);
      try {
        release();
      } catch {
      }
    }
  }
  if (relay.disposed) {
    return;
  }
  for (const connection of connections) {
    if (!relayRouteRetentions.has(JSON.stringify(connection.route))) {
      relayRouteRetentions.set(JSON.stringify(connection.route), host5.retainProfileSocket(connection.route));
    }
  }
}
function releaseRelayRetention() {
  for (const release of relayRouteRetentions.values()) {
    try {
      release();
    } catch {
    }
  }
  relayRouteRetentions.clear();
}
async function relayConnections() {
  if (typeof host5.profileRoutes !== "function" || typeof host5.requestProfile !== "function") {
    return [];
  }
  try {
    const rawRoutes = await host5.profileRoutes();
    const routes = relayEligibleRoutes(Array.isArray(rawRoutes) ? rawRoutes : []);
    const byConnection = /* @__PURE__ */ new Map();
    for (const route of routes) {
      const id = String(route?.connectionId || "");
      const key = JSON.stringify(route);
      if (id && !byConnection.has(key)) {
        byConnection.set(key, route);
      }
    }
    return [...byConnection.values()].map((route) => ({
      id: route.connectionId,
      route
    }));
  } catch {
    return [];
  }
}
function peerCount(connections) {
  return new Set(connections.map((connection) => connection.id)).size;
}
async function connectionLabels() {
  if (typeof host5.connections !== "function") {
    return /* @__PURE__ */ new Map();
  }
  try {
    const rows = await host5.connections();
    return new Map(
      (Array.isArray(rows) ? rows : []).map((row) => [String(row?.id || ""), String(row?.label || "").trim()]).filter(([id, label]) => Boolean(id && label))
    );
  } catch {
    return /* @__PURE__ */ new Map();
  }
}
async function relayAgentsOn(connection, labels) {
  try {
    const res = await host5.requestProfile(
      connection.route,
      "profiles.list",
      {
        include_sessions: false
      }
    );
    const profiles = Array.isArray(res?.profiles) ? res.profiles : [];
    const hermesTaken = profiles.some((profile) => profile?.name === "hermes");
    const label = labels.get(connection.id) || connection.id;
    const rows = profiles.map((profile) => ({
      profile: String(profile?.name || ""),
      handle: botHandle2(
        profile?.name,
        hermesTaken && profile?.name === "default" ? { ...profile, hermesHandleTaken: true } : profile
      ),
      connection_id: connection.id,
      connection_label: label,
      title: String(profile?.ui_meta?.["hermes-bots"]?.title || profile?.display_name || ""),
      description: String(profile?.description || "")
    })).filter((row) => row.profile);
    host5.traceIdentityChange?.("bot-relay", `rows ${connection.id}`, rosterTrace(rows, String(res?.install_id || "")));
    return rows;
  } catch {
    return null;
  }
}
var answeringInstall = /* @__PURE__ */ new Map();
function rosterTrace(rows, installId) {
  const connectionId = rows[0]?.connection_id ?? "";
  const other = installId ? answeringInstall.get(installId) : void 0;
  const flag = other && other !== connectionId ? `MISROUTED (same install as ${other}) ` : "";
  if (installId && connectionId && !flag) {
    answeringInstall.set(installId, connectionId);
  }
  return `${flag}install=${installId.slice(0, 8) || "-"} n=${rows.length} [${rows.map((row) => `${row.connection_id}/${row.profile}=${JSON.stringify(row.title)}`).join(" ")}]`;
}
var RELAY_AGENTS_CACHE_MAX = 32;
var relayAgentsCache = new LruCache(RELAY_AGENTS_CACHE_MAX);
async function syncRelayRosters() {
  if (relay.disposed || relay.rosterBusy || !relayBotModeOn()) {
    return;
  }
  relay.rosterBusy = true;
  const generation = relay.rosterGeneration;
  const isCurrent = () => !relay.disposed && relay.rosterGeneration === generation && relayBotModeOn();
  try {
    const connections = await relayConnections();
    if (!isCurrent()) {
      return;
    }
    const live = new Set(connections.map((connection) => connection.id));
    for (const [install, connectionId] of answeringInstall) {
      if (!live.has(connectionId)) {
        answeringInstall.delete(install);
      }
    }
    const labels = await connectionLabels();
    if (!isCurrent()) {
      return;
    }
    if (peerCount(connections) < 2) {
      if (peerCount(connections) === 1 && connections[0].id !== relay.rosterClearedFor) {
        const cleared = await Promise.all(
          connections.map(async (connection) => {
            if (!isCurrent()) {
              return false;
            }
            try {
              await host5.requestProfile(connection.route, "bot_relay.roster.sync", { agents: [] });
              return true;
            } catch {
              return false;
            }
          })
        );
        if (isCurrent() && cleared.every(Boolean)) {
          relay.rosterClearedFor = connections[0].id;
        }
      }
      return;
    }
    relay.rosterClearedFor = null;
    const agentsByConnection = /* @__PURE__ */ new Map();
    const firstRoutes = connections.filter((connection, index) => connections.findIndex((other) => other.id === connection.id) === index);
    await Promise.all(
      firstRoutes.map(async (connection) => {
        const agents = await relayAgentsOn(connection, labels);
        if (!isCurrent()) {
          return;
        }
        if (agents === null) {
          agentsByConnection.set(connection.id, relayAgentsCache.get(connection.id) || []);
        } else {
          relayAgentsCache.set(connection.id, agents);
          agentsByConnection.set(connection.id, agents);
        }
      })
    );
    if (!isCurrent()) {
      return;
    }
    const liveIds = new Set(connections.map((connection) => connection.id));
    for (const id of [...relayAgentsCache.keys()]) {
      if (!liveIds.has(id)) {
        relayAgentsCache.delete(id);
      }
    }
    await Promise.all(
      connections.map(async (connection) => {
        if (!isCurrent()) {
          return;
        }
        const others = [];
        for (const [id, agents] of agentsByConnection) {
          if (id !== connection.id) {
            others.push(...agents);
          }
        }
        try {
          await host5.requestProfile(connection.route, "bot_relay.roster.sync", {
            agents: others
          });
        } catch {
        }
      })
    );
  } finally {
    if (relay.rosterGeneration === generation) {
      relay.rosterBusy = false;
    }
  }
}
async function drainRelayOutboxes() {
  if (relay.disposed || !relayBotModeOn()) {
    return;
  }
  if (relay.drainBusy) {
    relay.drainRerun = true;
    return;
  }
  relay.drainBusy = true;
  try {
    const connections = await relayConnections();
    syncRelayRetention(peerCount(connections) >= 2 ? connections : []);
    if (peerCount(connections) < 2) {
      return;
    }
    const pushDoor = typeof host5.onEvent === "function";
    const work = pushDoor ? takeRelayOutboxWork() : { any: true, ids: /* @__PURE__ */ new Set() };
    const byId = new Map(connections.map((connection) => [connection.id, connection]));
    const queued = [];
    for (const sender of connections) {
      if (pushDoor && !routeSignaledOutboxWork(sender.id, work)) {
        continue;
      }
      try {
        const res = await host5.requestProfile(
          sender.route,
          "bot_relay.outbox.drain",
          {}
        );
        const pending = pendingRelaysFor(sender);
        for (const envelope of Array.isArray(res?.envelopes) ? res.envelopes : []) {
          if (envelope.id && !pending.has(envelope.id)) {
            pending.set(envelope.id, structuredClone(envelope));
          }
        }
        for (const envelope of pending.values()) {
          queued.push({ envelope, sender });
        }
      } catch {
      }
    }
    for (const { envelope, sender } of queued) {
      enqueueRelayDelivery(sender, envelope, byId);
    }
  } finally {
    relay.drainBusy = false;
    if (relay.drainRerun && !relay.disposed) {
      relay.drainRerun = false;
      scheduleRelayPushDrain();
    }
  }
}
var relayLanes = /* @__PURE__ */ new Map();
function enqueueRelayDelivery(sender, envelope, byId) {
  const key = `${String(envelope?.target_connection || "")}::${String(envelope?.target_profile || "")}`;
  const tail = (relayLanes.get(key) ?? Promise.resolve()).then(
    () => relay.disposed ? void 0 : deliverRelayEnvelope(sender, envelope, byId)
  );
  relayLanes.set(key, tail);
  void tail.finally(() => {
    if (relayLanes.get(key) === tail) {
      relayLanes.delete(key);
    }
  });
}
function relayDeliverParams(sender, envelope, envelopeId) {
  return {
    id: envelopeId,
    profile: String(envelope?.target_profile || ""),
    message: String(envelope?.message || ""),
    from_profile: String(envelope?.from_profile || ""),
    from_handle: String(envelope?.from_handle || ""),
    from_connection: String(sender.id)
  };
}
async function settleRelayDelivery(res, envelopeId, attentionKey, postReply) {
  const refused = res.refused === true && res.status === "failed";
  if (res.delivery_id !== envelopeId || !(res.admission_id || refused)) {
    noteBotAttention(attentionKey, "Delivery identity unavailable; retained for recovery");
    return;
  }
  if (res.status !== "settled" && res.status !== "failed") {
    if (res.status === "ambiguous") {
      noteBotAttention(attentionKey, "unknown_execution");
    }
    return;
  }
  if (res.status === "failed") {
    noteBotAttention(attentionKey, res.reason || res.error || "delivery failed");
    await postReply({ error: res.error || res.reply || "delivery failed", reason: res.reason });
    return;
  }
  clearBotAttention(attentionKey);
  await postReply({
    reply: String(res?.reply || "")
  });
}
async function deliverRelayEnvelope(sender, envelope, byId) {
  const envelopeId = String(envelope?.id || "");
  const target = byId.get(String(envelope?.target_connection || ""));
  const pending = pendingRelaysFor(sender);
  if (!envelopeId || !pending.has(envelopeId)) {
    return;
  }
  const postReply = async (payload) => {
    try {
      await host5.requestProfile(sender.route, "bot_relay.reply", {
        id: envelopeId,
        ...payload
      });
      pending.delete(envelopeId);
    } catch {
    }
  };
  if (!target) {
    await postReply({
      error: `connection '${envelope?.target_connection}' is not connected to this Desktop right now`
    });
    return;
  }
  const attentionKey = `${target.id}::${String(envelope?.target_profile || "")}`;
  try {
    const res = await host5.requestProfile(
      { ...target.route, profile: String(envelope.target_profile), targetProfile: String(envelope.target_profile) },
      "bot_relay.deliver",
      relayDeliverParams(sender, envelope, envelopeId),
      RELAY_DELIVER_TIMEOUT_MS
    );
    await settleRelayDelivery(res, envelopeId, attentionKey, postReply);
  } catch (error) {
    const reason = String(error?.data?.reason || "").trim();
    noteBotAttention(attentionKey, reason || error?.message || error);
    if (!reason || reason === "runtime_unavailable") {
      return;
    }
    await postReply({
      error: String(error?.message || error || "delivery failed"),
      ...reason ? {
        reason
      } : {}
    });
  }
}
function scheduleRelayPushDrain() {
  if (relay.disposed || typeof setTimeout !== "function") {
    return;
  }
  if (relay.pushDebounceTimer !== null) {
    return;
  }
  relay.pushDebounceTimer = setTimeout(() => {
    relay.pushDebounceTimer = null;
    void drainRelayOutboxes();
  }, RELAY_PUSH_DEBOUNCE_MS);
}
function isRelayedBrowserSecondaryWindow() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  const globals = window;
  const isBrowserHost = document.documentElement?.dataset?.hermesDesktopHost === "browser" || !globals.hermesDesktop && (globals.__HERMES_AUTH_REQUIRED__ === true || globals.__HERMES_UI_SURFACE__ === "webapp");
  if (!isBrowserHost) {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  const connectionId = params.get("connectionId")?.trim();
  return params.get("win") === "secondary" && Boolean(connectionId && connectionId !== "local");
}
function startBotRelay() {
  relay.disposed = false;
  relay.rosterClearedFor = null;
  if (isRelayedBrowserSecondaryWindow()) {
    return;
  }
  if (typeof setInterval !== "function" || typeof clearInterval !== "function") {
    return;
  }
  if (relay.rosterTimer === null) {
    relay.rosterTimer = setInterval(() => void syncRelayRosters(), RELAY_ROSTER_INTERVAL_MS);
    void syncRelayRosters();
  }
  if (relay.drainTimer === null) {
    relay.drainTimer = setInterval(() => void drainRelayOutboxes(), RELAY_DRAIN_INTERVAL_MS);
  }
  if (relay.pushUnsub === null && typeof host5.onEvent === "function") {
    relay.pushUnsub = host5.onEvent("bot_relay.outbox.pending", (event) => {
      noteRelayOutboxWork(event);
      scheduleRelayPushDrain();
    });
  }
}
function stopBotRelay() {
  relay.disposed = true;
  relay.rosterGeneration += 1;
  relay.rosterBusy = false;
  relay.drainRerun = false;
  routesWithOutboxWork.clear();
  relayLanes.clear();
  releaseRelayRetention();
  if (relay.rosterTimer !== null) {
    clearInterval(relay.rosterTimer);
    relay.rosterTimer = null;
  }
  if (relay.drainTimer !== null) {
    clearInterval(relay.drainTimer);
    relay.drainTimer = null;
  }
  if (relay.pushDebounceTimer !== null) {
    clearTimeout(relay.pushDebounceTimer);
    relay.pushDebounceTimer = null;
  }
  if (relay.pushUnsub !== null) {
    try {
      relay.pushUnsub();
    } catch {
    }
    relay.pushUnsub = null;
  }
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { $activityToasts as $activityToasts2 } from "@host/hermes-mirror/plugins/hermes-bots/roster-actions";

// src/hermes-mirror/plugins/hermes-bots/roster-pane.tsx
import { host as host18, useI18n as useI18n6, useValue as useValue8 } from "@hermes/plugin-sdk";
import { useEffect as useEffect2, useRef as useRef3, useState as useState6 } from "react";

// src/hermes-mirror/plugins/hermes-bots/bot-row.tsx
import {
  cn as cn2,
  Codicon as Codicon2,
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
  GlyphSpinner as GlyphSpinner2,
  haptic,
  host as host8,
  queryClient as queryClient3,
  RowButton as RowButton2,
  SessionStatusDot,
  SidebarRowLead,
  Tip as Tip2,
  useI18n as useI18n2,
  useValue as useValue4
} from "@hermes/plugin-sdk";
import { avatarColor as avatarColor4, botAppearance as botAppearance4, BotFace } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import {
  $botChatFocused,
  $focusedBotOwner as $focusedBotOwner4,
  $pendingBotOpen,
  $selectedRosterKey,
  focusedRosterOwner as focusedRosterOwner4,
  saveSelectedRosterBot
} from "@host/hermes-mirror/plugins/hermes-bots/bot-state";
import { ensureBotMetadata, ensureBotProfile as ensureBotProfile2 } from "@host/hermes-mirror/plugins/hermes-bots/canonical-chat";
import {
  $botAttention,
  $botMeta as $botMeta5,
  $lastRoster as $lastRoster4,
  botActivitySession as botActivitySession2,
  botAttentionHint,
  botHandle as botHandle4,
  botRosterKey as botRosterKey5,
  botSelectionKey as botSelectionKey3,
  botSourceStatus,
  isDefaultBot as isDefaultBot2,
  newBotChat,
  ROSTER_KEY as ROSTER_KEY2,
  saveBotMeta as saveBotMeta2
} from "@host/hermes-mirror/plugins/hermes-bots/data";
import { $groupChats as $groupChats3, $groupChatWorkspace } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { botGroups, groupLastActivity } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/group-pin.ts
import { $groupChats, updateGroupChat } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
function toggleGroupChatPinned(name) {
  const room = $groupChats.get()[name];
  if (!room || room.tombstone) {
    return null;
  }
  const pinned = !room.pinned;
  updateGroupChat(name, (current) => ({ ...current, pinned }), { sync: false });
  return pinned;
}

// src/hermes-mirror/plugins/hermes-bots/group-presence.ts
import { computed } from "@hermes/plugin-sdk";
import { botRosterKey as botRosterKey2 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { $groupChats as $groupChats2 } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
var $activeGroupMemberKeys = computed(
  $groupChats2,
  (rooms) => new Set(
    Object.values(rooms).flatMap(
      (room) => room.running && !room.tombstone && room.turn ? [botRosterKey2(room.turn)] : []
    )
  )
);

// src/hermes-mirror/plugins/hermes-bots/bot-row.tsx
import { fallbackSelectionAfterHide, isBotHidden, isBotPinned } from "@host/hermes-mirror/plugins/hermes-bots/hidden-bots";
import { useBots as useBots3 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName as displayName4, stripPreviewMarkdown } from "@host/hermes-mirror/plugins/hermes-bots/labels";

// src/hermes-mirror/plugins/hermes-bots/profile-ops.ts
import { forgetSessionUnread, host as host6, queryClient as queryClient2 } from "@hermes/plugin-sdk";
import {
  $focusedBotOwner as $focusedBotOwner3,
  $openBotChat,
  $selectedBot as $selectedBot2,
  clearSelectedRosterBot,
  focusedRosterOwner as focusedRosterOwner3,
  rosterWatermarks
} from "@host/hermes-mirror/plugins/hermes-bots/bot-state";
import { ensureBotProfile } from "@host/hermes-mirror/plugins/hermes-bots/canonical-chat";
import {
  $botMeta as $botMeta4,
  BOT_META_V1_KEY,
  botMetaKey,
  botMetaWriteAt,
  botRosterKey as botRosterKey3,
  botSelectionKey as botSelectionKey2,
  commitBotMetaV2,
  isDefaultBot,
  mirrorOrbAppearanceToPortal,
  persistBotMetaSnapshot,
  ROSTER_KEY,
  saveBotMeta
} from "@host/hermes-mirror/plugins/hermes-bots/data";
import { aliasMetaFor, botConnectionRoute as botConnectionRoute2, botRouteKey, requestForBot as requestForBot2 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { getPluginCtx as getPluginCtx2 } from "@host/hermes-mirror/plugins/hermes-bots/shared";
function mirrorConnectionId(bot) {
  try {
    return botConnectionRoute2(bot)?.connectionId || bot.connectionId || void 0;
  } catch {
    return bot.connectionId || void 0;
  }
}
var avatarFetchInflight = /* @__PURE__ */ new Set();
var avatarPushInflight = /* @__PURE__ */ new Set();
var avatarFaceOnly = /* @__PURE__ */ new Set();
function requestAssetOnActiveSource(bot, method, params) {
  const route = botConnectionRoute2(bot);
  return host6.request(method, { ...params, name: route ? route.targetProfile || route.profile : bot.name });
}
function pushLocalAvatars(roster) {
  for (const bot of roster) {
    const key = botMetaKey(bot);
    if (bot.has_avatar || avatarPushInflight.has(key)) {
      continue;
    }
    const image = $botMeta4.get()[key]?.image;
    if (image && typeof image === "string" && image.startsWith("data:")) {
      avatarPushInflight.add(key);
      const request = requestAssetOnActiveSource(bot, "profiles.set_asset", {
        name: bot.name,
        asset: "avatar",
        data: image
      });
      Promise.resolve(request).then(
        () => queryClient2.invalidateQueries({
          queryKey: ["hermes-bots", "roster"]
        })
      ).catch(() => avatarPushInflight.delete(key));
      continue;
    }
    const svg = document.querySelector("svg[data-bot-face=" + JSON.stringify(bot.name) + "]");
    if (!svg) {
      continue;
    }
    avatarPushInflight.add(key);
    rasterizeSvgToPng(svg, 160).then(
      (png) => png ? requestAssetOnActiveSource(bot, "profiles.set_asset", {
        name: bot.name,
        asset: "avatar",
        data: png
      }).then(
        () => queryClient2.invalidateQueries({
          queryKey: ["hermes-bots", "roster"]
        })
      ) : Promise.reject(new Error("rasterize failed"))
    ).catch(() => avatarPushInflight.delete(key));
  }
}
function rasterizeSvgToPng(svgEl, size) {
  return new Promise((resolve) => {
    try {
      const clone = svgEl.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(size));
      clone.setAttribute("height", String(size));
      const markup = new XMLSerializer().serializeToString(clone);
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          canvas.getContext("2d").drawImage(img, 0, 0, size, size);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}
function pullServerAvatars(roster) {
  pushLocalAvatars(roster);
  for (const bot of roster) {
    const key = botMetaKey(bot);
    if (!bot.has_avatar || avatarFetchInflight.has(key) || avatarFaceOnly.has(key)) {
      continue;
    }
    if ($botMeta4.get()[key]?.image) {
      continue;
    }
    avatarFetchInflight.add(key);
    const assetRequest = requestAssetOnActiveSource(bot, "profiles.get_asset", {
      name: bot.name,
      asset: "avatar"
    });
    assetRequest.then((res) => {
      if (res?.found && res.data) {
        const current = $botMeta4.get();
        const mine = current[key] || {};
        if (isBackfilledFacePng(res.data) && mine.imageKind !== "photo" && !mine.pet) {
          avatarFaceOnly.add(key);
          return;
        }
        $botMeta4.set({
          ...current,
          [key]: {
            ...mine,
            image: res.data
          }
        });
        persistBotMetaSnapshot($botMeta4.get(), Boolean(bot.sourceScoped));
        mirrorOrbAppearanceToPortal(bot.name, { image: res.data }, mirrorConnectionId(bot));
      }
    }).catch(() => void 0).finally(() => avatarFetchInflight.delete(key));
  }
}
async function duplicateBot(source, roster) {
  const bot = await ensureBotProfile(source);
  const base = bot.name;
  const ownerRoute = botConnectionRoute2(bot);
  const ownerKey = ownerRoute ? botRouteKey(ownerRoute) : null;
  let name = null;
  for (let n = 2; n < 100; n++) {
    const suffix = `-${n}`;
    const candidate = base.slice(0, 64 - suffix.length) + suffix;
    if (!roster.some(
      // A truthy ownerKey is minted from ownerRoute, so the route is present
      // on every path that reads it — a correlation TS can't follow.
      (b) => b.name === candidate && (!ownerKey || botMetaKey(b)?.startsWith(`${ownerRoute.connectionId}::`))
    )) {
      name = candidate;
      break;
    }
  }
  if (!name) {
    throw new Error("No free name for the duplicate.");
  }
  await requestForBot2(bot, "profiles.create", {
    name,
    clone_from: base,
    description: bot.description || ""
  });
  if (typeof host6.dropLeftoverProfilePrefs === "function") {
    host6.dropLeftoverProfilePrefs(name, ownerRoute?.connectionId);
  }
  const meta = $botMeta4.get()[botMetaKey(bot)];
  if (meta) {
    const { chat, created, ...look } = meta;
    await saveBotMeta(
      {
        ...bot,
        name,
        // TODO(bot-mode-types): botConnectionRoute() returns null for an unrouted bot, so this
        // synthesized row can carry `route: null`, which RosterRow['route'] (ProfileRoute |
        // undefined) does not admit. Benign at runtime — every read of it is optional-chained —
        // but the assertion below is covering for a domain type that is too narrow.
        route: ownerRoute,
        sourceScoped: Boolean(ownerRoute)
      },
      {
        ...look,
        title: meta.title ? `${meta.title} (copy)` : ""
      }
    );
  }
  return name;
}
async function deleteBot(bot) {
  const route = botConnectionRoute2(bot);
  if (isDefaultBot(bot) || String(route?.targetProfile || "").toLowerCase() === "default") {
    throw new Error("The default profile cannot be deleted.");
  }
  if (typeof host6.deleteProfile === "function") {
    if (route) {
      await host6.deleteProfile(route);
    } else {
      await host6.deleteProfile(bot.name);
    }
  } else {
    if (route) {
      throw new Error("Source-scoped profile deletion requires host.deleteProfile.");
    }
    const result = await host6.request("cli.exec", {
      argv: ["profile", "delete", bot.name, "--yes"]
    });
    if (result?.blocked || result?.code !== 0) {
      throw new Error(result?.hint || result?.output || `Could not delete profile ${bot.name}.`);
    }
  }
  const meta = {
    ...$botMeta4.get()
  };
  delete meta[botMetaKey(bot)];
  $botMeta4.set(meta);
  try {
    if (route) {
      await commitBotMetaV2(getPluginCtx2()?.storage, meta);
    } else {
      await Promise.resolve(getPluginCtx2()?.storage?.set?.(BOT_META_V1_KEY, meta));
    }
  } catch {
  }
  forgetSessionUnread([bot.canonical_session?.id, bot.canonical_session?.resolved_id], bot.name);
  rosterWatermarks.delete(botSelectionKey2(bot));
  avatarFetchInflight.delete(botMetaKey(bot));
  avatarFaceOnly.delete(botMetaKey(bot));
  avatarPushInflight.delete(botMetaKey(bot));
  if ($selectedBot2.get() === botSelectionKey2(bot)) {
    $selectedBot2.set("default");
  }
  clearSelectedRosterBot(bot);
  if ($openBotChat.get()?.key === botRosterKey3(bot)) {
    $openBotChat.set(null);
  }
  queryClient2.invalidateQueries({
    queryKey: ROSTER_KEY
  });
  const activeOwner = focusedRosterOwner3($focusedBotOwner3.get?.());
  const deletedOwnerIsActive = route ? activeOwner?.connectionId === route.connectionId && activeOwner?.name === route.profile : activeOwner?.name === bot.name;
  if (deletedOwnerIsActive && typeof host6.newChat === "function") {
    host6.newChat("default");
  }
}

// src/hermes-mirror/plugins/hermes-bots/bot-row.tsx
import { botRecentSession, openBotRecentSession } from "@host/hermes-mirror/plugins/hermes-bots/recent-session";
import { openRosterBot } from "@host/hermes-mirror/plugins/hermes-bots/roster-actions";
import { botRosterMeta as botRosterMeta4, botWorkspaceOwnerKey as botWorkspaceOwnerKey2, setBotsWorkspaceOwner } from "@host/hermes-mirror/plugins/hermes-bots/routing";

// src/hermes-mirror/plugins/hermes-bots/row-age.ts
import { coarseElapsed } from "@hermes/plugin-sdk";
function rowAge(ms, r) {
  const { unit, value } = coarseElapsed(Date.now() - ms);
  return unit === "second" ? r.ageNow : `${value}${unit === "day" ? r.ageDay : unit === "hour" ? r.ageHour : r.ageMin}`;
}

// src/hermes-mirror/plugins/hermes-bots/row-helpers.ts
import { atom as atom3, host as host7, useValue as useValue3 } from "@hermes/plugin-sdk";
import { botActivitySession, botHandle as botHandle3, botRosterKey as botRosterKey4, isActiveRosterBot as isActiveRosterBot3 } from "@host/hermes-mirror/plugins/hermes-bots/data";
var A2A_RE = /^Message from (?:agent '([^']+)'|🤖\s*([^\s(@]+))/i;
var A2A_PREFIX_RE = /^Message from (?:agent '[^']+'|🤖[^:]+):\s*/i;
function previewKind(preview, roster = [], connectionId) {
  const text = (preview || "").trim();
  if (!text) {
    return {
      fromBot: null
    };
  }
  const match = text.match(A2A_RE);
  if (match) {
    const sender = (match[1] || match[2] || "").trim().toLowerCase();
    const row = roster.find(
      (bot) => bot?.name === sender && (!connectionId || String(bot?.connectionId || "") === connectionId)
    );
    return {
      fromBot: sender ? botHandle3(sender, row) : null
    };
  }
  return {
    fromBot: null
  };
}
var ACTIVE_WINDOW_S = 90;
var RECENT_ACTIVITY_WINDOW_S = 7 * 24 * 60 * 60;
var BOT_ROSTER_SEARCH_THRESHOLD = 8;
function botCanonicalSessionId(bot) {
  return bot?.canonical_session?.resolved_id ?? bot?.canonical_session?.id ?? null;
}
var WORKER_ACTIVE_WINDOW_S = 150;
function workerActiveAt(bot, now = Date.now()) {
  const ts = bot?.worker_session?.last_active || 0;
  return Boolean(ts && now / 1e3 - ts < WORKER_ACTIVE_WINDOW_S);
}
var $idleTurn = atom3(false);
function useTurnBusy() {
  return useValue3(host7.state.busy || $idleTurn);
}
function botWorkingMood(bot, owner, turnBusy, activeConnectionId = "local", now = Date.now(), groupKeys) {
  if (groupKeys?.has(botRosterKey4(bot))) {
    return "think";
  }
  const botConnectionId = bot.connectionId || (bot.remoteSource ? "" : activeConnectionId);
  if (turnBusy && owner?.authoritative && owner.connectionId && owner.name === bot.name && owner.connectionId === botConnectionId) {
    return "think";
  }
  return workerActiveAt(bot, now) ? "work" : "idle";
}
function activeBots(roster, owner, turnBusy, now = Date.now(), activeConnectionId = "local", groupKeys) {
  return (roster || []).filter((bot) => {
    const busyTurn = botWorkingMood(bot, owner, turnBusy, activeConnectionId, now, groupKeys) !== "idle";
    const last = botActivitySession(bot)?.last_active || 0;
    const inWindow = Boolean(last && now / 1e3 - last < ACTIVE_WINDOW_S);
    return busyTurn || inWindow;
  });
}
function rosterActivityMatches(row, filter, now = Date.now()) {
  if (!filter || filter === "all") {
    return true;
  }
  if (filter === "active") {
    return Boolean(row?.active);
  }
  const activity = Number(row?.activity || 0);
  const recent = Boolean(activity && now - activity <= RECENT_ACTIVITY_WINDOW_S * 1e3);
  return filter === "recent" ? recent : !recent;
}
function botRowOwnsWorkspace(bot, activeGroup, botChatFocused, focusedOwner, selectedRosterKey) {
  if (activeGroup) {
    return false;
  }
  if (!botChatFocused) {
    return selectedRosterKey === botRosterKey4(bot);
  }
  return isActiveRosterBot3(bot, focusedOwner);
}

// src/hermes-mirror/plugins/hermes-bots/bot-row.tsx
import { openBotScreen, toggleBotScreenAutoOpen } from "@host/hermes-mirror/plugins/hermes-bots/screen-open";
import {
  $botSections,
  $draggingBot,
  BOT_DRAG_MIME,
  botSectionId,
  groupChatSectionId,
  groupDragKey,
  moveBotsToSection,
  moveGroupChatsToSection
} from "@host/hermes-mirror/plugins/hermes-bots/user-sections";
import { jsx as jsx5, jsxs as jsxs4 } from "react/jsx-runtime";
function BotRow({ bot, onDelete, onEdit, onGroup, onNewSection, showHandle }) {
  const { t } = useI18n2();
  const b = useBots3();
  const focusedOwner = focusedRosterOwner4(useValue4($focusedBotOwner4));
  const selectedRosterKey = useValue4($selectedRosterKey);
  const pendingOpenKey = useValue4($pendingBotOpen)?.key;
  const isOpening = pendingOpenKey === botRosterKey5(bot);
  const botChatFocused = useValue4($botChatFocused);
  const activeGroup = useValue4($groupChatWorkspace);
  const allMeta = useValue4($botMeta5);
  const meta = botRosterMeta4(bot, allMeta);
  const hidden = isBotHidden(bot, allMeta);
  const pinned = isBotPinned(bot, allMeta);
  const sourceStatus = botSourceStatus(bot);
  const groups = botGroups(meta);
  const last = bot.last_session;
  const activeConnectionId = String(host8.state.connectionId?.get?.() || "local").trim();
  const isActive = botRowOwnsWorkspace(bot, activeGroup, botChatFocused, focusedOwner, selectedRosterKey);
  const { shape, color, image } = botAppearance4(bot.name, meta);
  const photo = Boolean(image && !isBackfilledFacePng(image));
  const turnBusy = useTurnBusy();
  const previewSession = bot.canonical_session || last;
  const activitySession = botActivitySession2(bot);
  const workerActive = workerActiveAt(bot);
  const rowAgeTs = Math.max(activitySession?.last_active || 0, bot.worker_session?.last_active || 0);
  const groupKeys = useValue4($activeGroupMemberKeys);
  const botMood = botWorkingMood(bot, focusedOwner, turnBusy, activeConnectionId, Date.now(), groupKeys);
  const canonicalSessionId = botCanonicalSessionId(bot);
  const attentionByKey = useValue4($botAttention);
  const attention = attentionByKey[botSelectionKey3(bot)] || attentionByKey[botRosterKey5(bot)] || attentionByKey[`${bot?.connectionId || activeConnectionId}::${bot?.name || "default"}`] || null;
  const { fromBot } = previewKind(previewSession?.preview, $lastRoster4.get(), bot.connectionId);
  const displayPreview = stripPreviewMarkdown(
    fromBot ? (previewSession?.preview || "").replace(A2A_PREFIX_RE, "").trim() || "\u2026" : previewSession?.preview || ""
  );
  const handle = botHandle4(bot.name, bot);
  const gatewayLabel = bot.connectionLabel || (bot.connectionId === "local" ? b.bot.thisDevice : "");
  const showDetailsRow = Boolean(showHandle || displayPreview || fromBot);
  const rowTooltip = [displayName4(bot, meta), `@${handle}`, gatewayLabel, sourceStatus.label].filter(Boolean).join(" \xB7 ");
  const warm = () => {
    if (bot.sourceScoped && typeof host8.warmAgent === "function") {
      try {
        host8.warmAgent(bot.connectionId, bot.name);
      } catch {
      }
      return;
    }
    if (typeof host8.warmProfile !== "function") {
      return;
    }
    try {
      host8.warmProfile(bot.name);
    } catch {
    }
  };
  const open = (event) => void openRosterBot(bot, { intent: event?.metaKey || event?.ctrlKey ? "tab" : "in-place" });
  const rosterKey = botRosterKey5(bot);
  const sections = useValue4($botSections);
  const dragging = useValue4($draggingBot) === rosterKey;
  const currentSectionId = botSectionId(bot, allMeta);
  const row = /* @__PURE__ */ jsxs4(
    RowButton2,
    {
      "aria-busy": isOpening || void 0,
      "aria-label": rowTooltip,
      className: cn2(
        "flex w-full min-w-0 max-w-full items-center gap-2.5 overflow-hidden rounded-md px-2 py-2 text-left transition-colors",
        "hover:bg-(--chrome-action-hover)",
        isActive && "bg-(--ui-row-active-background)",
        // The row being dragged fades in place; the browser's drag image is
        // the row itself, so the ghost under the pointer is the full row.
        dragging && "opacity-40"
      ),
      "data-roster-key": rosterKey,
      draggable: true,
      onClick: open,
      onDragEnd: () => $draggingBot.set(null),
      onDragStart: (event) => {
        event.dataTransfer.setData(BOT_DRAG_MIME, rosterKey);
        event.dataTransfer.effectAllowed = "move";
        $draggingBot.set(rosterKey);
      },
      onPointerEnter: warm,
      children: [
        /* @__PURE__ */ jsx5("div", { className: cn2("shrink-0", !sourceStatus.available && "grayscale opacity-60"), children: /* @__PURE__ */ jsx5(
          BotFace,
          {
            color: avatarColor4(color, bot.name),
            image: photo ? image : null,
            mood: botMood,
            name: bot.name,
            shape,
            size: 34
          }
        ) }),
        /* @__PURE__ */ jsxs4("div", { className: "min-w-0 flex-1", children: [
          /* @__PURE__ */ jsxs4("div", { className: "flex items-baseline justify-between gap-2", children: [
            /* @__PURE__ */ jsxs4("div", { className: "flex min-w-0 items-center gap-1.5", children: [
              /* @__PURE__ */ jsx5(SidebarRowLead, { children: /* @__PURE__ */ jsx5(SessionStatusDot, { storedSessionId: canonicalSessionId }) }),
              pinned ? /* @__PURE__ */ jsx5(Tip2, { label: b.roster.pinned, children: /* @__PURE__ */ jsx5(Codicon2, { className: "shrink-0 text-[0.6875rem] text-(--ui-text-quaternary)", name: "pinned" }) }) : null,
              hidden ? /* @__PURE__ */ jsx5(Tip2, { label: b.roster.hiddenFromRoster, children: /* @__PURE__ */ jsx5(Codicon2, { className: "shrink-0 text-[0.6875rem] text-(--ui-text-quaternary)", name: "eye-closed" }) }) : null,
              /* @__PURE__ */ jsx5(Tip2, { label: rowTooltip, children: /* @__PURE__ */ jsx5("span", { className: "min-w-0 truncate text-[0.8125rem] font-medium", children: displayName4(bot, meta) }) })
            ] }),
            attention ? /* @__PURE__ */ jsx5(Tip2, { label: botAttentionHint(attention.reason), children: /* @__PURE__ */ jsx5(
              Codicon2,
              {
                "aria-label": b.roster.needsAttention,
                className: "shrink-0 text-[0.6875rem] text-amber-600 dark:text-amber-300",
                name: "warning"
              }
            ) }) : null,
            isOpening ? /* @__PURE__ */ jsx5(GlyphSpinner2, { ariaLabel: b.bot.openingChat, className: "shrink-0 text-xs text-(--ui-text-secondary)" }) : null,
            rowAgeTs ? /* @__PURE__ */ jsx5("span", { className: "shrink-0 text-[0.6875rem] text-(--ui-text-quaternary)", children: rowAge(rowAgeTs * 1e3, t.sidebar.row) }) : null
          ] }),
          showDetailsRow ? /* @__PURE__ */ jsxs4("div", { className: "flex min-w-0 items-center gap-1.5 text-xs text-(--ui-text-tertiary)", children: [
            showHandle ? /* @__PURE__ */ jsx5("span", { className: "shrink-0 font-mono text-[0.6875rem] text-(--ui-text-quaternary)", children: `@${handle}` }) : null,
            showHandle && displayPreview ? /* @__PURE__ */ jsx5("span", { className: "shrink-0 text-(--ui-text-quaternary)", children: "\xB7" }) : null,
            displayPreview ? /* @__PURE__ */ jsx5("span", { className: cn2("min-w-0 truncate", fromBot && "italic"), children: displayPreview }) : null
          ] }) : null
        ] })
      ]
    }
  );
  return /* @__PURE__ */ jsxs4(ContextMenu, { children: [
    /* @__PURE__ */ jsx5(ContextMenuTrigger, { asChild: true, children: row }),
    /* @__PURE__ */ jsxs4(ContextMenuContent, { children: [
      /* @__PURE__ */ jsx5(ContextMenuItem, { onSelect: () => void openRosterBot(bot), children: b.bot.openBotChat }),
      /* @__PURE__ */ jsx5(ContextMenuItem, { onSelect: () => void openRosterBot(bot, { intent: "tab" }), children: b.bot.openBotChatInNewTab }),
      /* @__PURE__ */ jsx5(ContextMenuItem, { onSelect: () => openBotScreen(bot, meta), children: b.screen.menu }),
      /* @__PURE__ */ jsx5(
        ContextMenuCheckboxItem,
        {
          checked: Boolean(meta?.screenAutoOpen),
          onSelect: () => void toggleBotScreenAutoOpen(bot),
          children: b.screen.autoOpenMenu
        }
      ),
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => {
            void ensureBotMetadata(bot).then((current) => {
              const pinned2 = Boolean(current.pinned);
              void saveBotMeta2(bot, {
                pinned: !pinned2
              });
              host8.notify({
                kind: "info",
                message: pinned2 ? b.bot.unpinnedToast(displayName4(bot, current)) : b.bot.pinnedToast(displayName4(bot, current))
              });
            }).catch((error) => host8.notifyError?.(error, b.bot.metadataLoadFailed));
          },
          children: pinned ? b.bot.unpin : b.bot.pinToTop
        }
      ),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => {
            void ensureBotMetadata(bot).then((current) => {
              const hidden2 = Boolean(current.hidden);
              void saveBotMeta2(bot, {
                hidden: !hidden2
              });
              if (!hidden2) {
                fallbackSelectionAfterHide(botSelectionKey3(bot));
              }
              host8.notify({
                kind: "info",
                message: hidden2 ? b.bot.unhiddenToast(displayName4(bot, current)) : b.bot.hiddenToast(displayName4(bot, current))
              });
            }).catch((error) => host8.notifyError?.(error, b.bot.metadataLoadFailed));
          },
          children: hidden ? b.bot.unhide : b.bot.hide
        }
      ),
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => void ensureBotProfile2(bot).then(onEdit).catch((error) => host8.notifyError?.(error, b.bot.loadFailed)),
          children: b.bot.editMenu
        }
      ),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => void ensureBotMetadata(bot).then(() => onGroup(bot)).catch((error) => host8.notifyError?.(error, b.bot.groupsLoadFailed)),
          children: groups.length ? b.bot.groupsMenu(groups.join(", ")) : b.bot.manageGroups
        }
      ),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => {
            host8.notify({
              kind: "info",
              message: `Duplicating ${displayName4(bot, meta)}\u2026`
            });
            duplicateBot(bot, $lastRoster4.get()).then((name) => {
              queryClient3.invalidateQueries({
                queryKey: ROSTER_KEY2
              });
              host8.notify({
                kind: "success",
                message: `Created ${name} \u2014 full copy of ${bot.name}`
              });
            }).catch((err) => host8.notifyError(err, b.bot.duplicateFailed));
          },
          children: b.bot.duplicate
        }
      ),
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => {
            saveSelectedRosterBot(bot);
            setBotsWorkspaceOwner(botWorkspaceOwnerKey2(bot), bot);
            newBotChat(bot);
          },
          children: b.bot.newChatWith
        }
      ),
      /* @__PURE__ */ jsx5(ContextMenuItem, { disabled: !botRecentSession(bot), onSelect: () => void openBotRecentSession(bot), children: "Open recent session" }),
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsxs4(ContextMenuSub, { children: [
        /* @__PURE__ */ jsx5(ContextMenuSubTrigger, { children: b.sections.moveTo }),
        /* @__PURE__ */ jsxs4(ContextMenuSubContent, { children: [
          sections.map((section) => /* @__PURE__ */ jsxs4(
            ContextMenuItem,
            {
              disabled: section.id === currentSectionId,
              onSelect: () => void moveBotsToSection([bot], section.id),
              children: [
                /* @__PURE__ */ jsx5(Codicon2, { className: "mr-1.5", name: "folder" }),
                section.name
              ]
            },
            section.id
          )),
          sections.length ? /* @__PURE__ */ jsx5(ContextMenuSeparator, {}) : null,
          /* @__PURE__ */ jsxs4(ContextMenuItem, { onSelect: () => onNewSection(bot), children: [
            /* @__PURE__ */ jsx5(Codicon2, { className: "mr-1.5", name: "new-folder" }),
            b.sections.newSectionEllipsis
          ] }),
          currentSectionId ? /* @__PURE__ */ jsxs4(ContextMenuItem, { onSelect: () => void moveBotsToSection([bot], null), children: [
            /* @__PURE__ */ jsx5(Codicon2, { className: "mr-1.5", name: "inbox" }),
            b.sections.removeFromSection
          ] }) : null
        ] })
      ] }),
      isDefaultBot2(bot) ? null : /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      isDefaultBot2(bot) ? null : /* @__PURE__ */ jsx5(ContextMenuItem, { onSelect: () => onDelete(bot), variant: "destructive", children: t.common.delete })
    ] })
  ] });
}
function GroupRow({ active, group, members, needsYou, onOpen, onDisband, onNewSection }) {
  const { t } = useI18n2();
  const b = useBots3();
  const rooms = useValue4($groupChats3);
  const sections = useValue4($botSections);
  const currentSectionId = groupChatSectionId(group, rooms);
  const room = rooms[group] || {
    log: []
  };
  const log = Array.isArray(room.log) ? room.log : [];
  const last = log.length ? log[log.length - 1] : null;
  const lastAt = groupLastActivity(room);
  const lastFrom = last?.from?.name || "";
  const lastHandle = botHandle4(
    lastFrom || "bot",
    members.find((member) => member?.name === lastFrom)
  );
  const preview = last ? `${last.from?.kind === "user" ? b.group.you : `@${lastHandle}`}: ${stripPreviewMarkdown(last.text) || "\u2026"}` : b.group.memberCount(members.length);
  const availableMembers = members.filter((member) => botSourceStatus(member).available).length;
  const availabilityLabel = b.group.availableCount(availableMembers, members.length);
  const dragKey = groupDragKey(group);
  const dragging = useValue4($draggingBot) === dragKey;
  const row = /* @__PURE__ */ jsxs4(
    RowButton2,
    {
      "aria-label": `${group}, ${b.group.memberCount(members.length)}, ${availabilityLabel}`,
      className: cn2(
        "flex w-full min-w-0 max-w-full items-center gap-2.5 overflow-hidden rounded-md px-2 py-2 text-left transition-colors",
        "hover:bg-(--chrome-action-hover)",
        active && "bg-(--ui-row-active-background)",
        dragging && "opacity-40"
      ),
      draggable: true,
      onClick: () => {
        haptic("tap");
        onOpen(group);
      },
      onDragEnd: () => $draggingBot.set(null),
      onDragStart: (event) => {
        event.dataTransfer.setData(BOT_DRAG_MIME, dragKey);
        event.dataTransfer.effectAllowed = "move";
        $draggingBot.set(dragKey);
      },
      children: [
        /* @__PURE__ */ jsxs4("div", { className: "relative flex w-[34px] shrink-0 items-center justify-center", children: [
          room.image ? /* @__PURE__ */ jsx5(
            "img",
            {
              alt: "",
              className: cn2(
                "size-8 rounded-md object-cover ring-1 ring-(--ui-stroke-tertiary)",
                availableMembers === 0 && "grayscale opacity-60"
              ),
              src: room.image
            }
          ) : /* @__PURE__ */ jsx5(
            "span",
            {
              className: cn2(
                "flex size-8 items-center justify-center rounded-md bg-(--chrome-action-hover) text-(--ui-text-tertiary)",
                availableMembers === 0 && "opacity-60"
              ),
              children: /* @__PURE__ */ jsx5(Codicon2, { name: "organization" })
            }
          ),
          members.length > 0 && availableMembers < members.length ? /* @__PURE__ */ jsx5(Tip2, { label: availabilityLabel, children: /* @__PURE__ */ jsx5(
            "span",
            {
              "aria-label": availabilityLabel,
              className: "absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-(--ui-bg-primary) text-[0.625rem] text-amber-600 ring-1 ring-(--ui-stroke-tertiary) dark:text-amber-300",
              children: /* @__PURE__ */ jsx5(Codicon2, { name: "debug-disconnect" })
            }
          ) }) : null
        ] }),
        /* @__PURE__ */ jsxs4("div", { className: "min-w-0 flex-1", children: [
          /* @__PURE__ */ jsxs4("div", { className: "flex items-baseline justify-between gap-2", children: [
            /* @__PURE__ */ jsx5("span", { className: "min-w-0 flex-1 truncate text-[0.8125rem] font-medium", children: group }),
            room.pinned ? /* @__PURE__ */ jsx5(Tip2, { label: b.roster.pinned, children: /* @__PURE__ */ jsx5(Codicon2, { className: "shrink-0 text-[0.6875rem] text-(--ui-text-quaternary)", name: "pinned" }) }) : null,
            needsYou ? /* @__PURE__ */ jsx5(Tip2, { label: b.group.needsYourInput, children: /* @__PURE__ */ jsx5(Codicon2, { "aria-label": b.roster.needsInput, className: "shrink-0 text-(--ui-accent)", name: "question" }) }) : null,
            lastAt ? /* @__PURE__ */ jsx5("span", { className: "shrink-0 text-[0.6875rem] text-(--ui-text-quaternary)", children: rowAge(lastAt, t.sidebar.row) }) : null
          ] }),
          /* @__PURE__ */ jsx5("div", { className: "min-w-0 truncate text-xs text-(--ui-text-tertiary)", children: preview })
        ] })
      ]
    }
  );
  return /* @__PURE__ */ jsxs4(ContextMenu, { children: [
    /* @__PURE__ */ jsx5(ContextMenuTrigger, { asChild: true, children: row }),
    /* @__PURE__ */ jsxs4(ContextMenuContent, { children: [
      /* @__PURE__ */ jsx5(ContextMenuItem, { onSelect: () => onOpen(group), children: b.canonical.openGroup }),
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          onSelect: () => {
            const pinned = toggleGroupChatPinned(group);
            if (pinned !== null) {
              host8.notify({ kind: "info", message: pinned ? b.group.groupPinned(group) : b.group.groupUnpinned(group) });
            }
          },
          children: room.pinned ? b.group.unpinGroup : b.group.pinGroup
        }
      ),
      /* @__PURE__ */ jsxs4(ContextMenuSub, { children: [
        /* @__PURE__ */ jsx5(ContextMenuSubTrigger, { children: b.sections.moveTo }),
        /* @__PURE__ */ jsxs4(ContextMenuSubContent, { children: [
          sections.map((section) => /* @__PURE__ */ jsxs4(
            ContextMenuItem,
            {
              disabled: section.id === currentSectionId,
              onSelect: () => moveGroupChatsToSection([group], section.id),
              children: [
                /* @__PURE__ */ jsx5(Codicon2, { className: "mr-1.5", name: "folder" }),
                section.name
              ]
            },
            section.id
          )),
          sections.length ? /* @__PURE__ */ jsx5(ContextMenuSeparator, {}) : null,
          /* @__PURE__ */ jsxs4(ContextMenuItem, { onSelect: () => onNewSection(group), children: [
            /* @__PURE__ */ jsx5(Codicon2, { className: "mr-1.5", name: "new-folder" }),
            b.sections.newSectionEllipsis
          ] }),
          currentSectionId ? /* @__PURE__ */ jsxs4(ContextMenuItem, { onSelect: () => moveGroupChatsToSection([group], null), children: [
            /* @__PURE__ */ jsx5(Codicon2, { className: "mr-1.5", name: "inbox" }),
            b.sections.removeFromSection
          ] }) : null
        ] })
      ] }),
      /* @__PURE__ */ jsx5(ContextMenuSeparator, {}),
      /* @__PURE__ */ jsx5(
        ContextMenuItem,
        {
          className: "text-destructive focus:text-destructive",
          onSelect: () => onDisband({
            name: group,
            members
          }),
          children: b.group.disbandAction
        }
      )
    ] })
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane.tsx
import {
  $botChatFocused as $botChatFocused2,
  $botsPaneVisible,
  $focusedBotOwner as $focusedBotOwner5,
  $openBotChat as $openBotChat2,
  $rosterHydrated,
  $selectedRosterHydrated,
  $selectedRosterKey as $selectedRosterKey2,
  clearSelectedRosterKey,
  focusedRosterOwner as focusedRosterOwner5,
  parseRosterKey,
  saveSelectedRosterBot as saveSelectedRosterBot2
} from "@host/hermes-mirror/plugins/hermes-bots/bot-state";

// src/hermes-mirror/plugins/hermes-bots/canonical-group-details.tsx
import { atom as atom4, Button as Button4, Codicon as Codicon4, Tip as Tip4 } from "@hermes/plugin-sdk";
import { useLayoutEffect as useLayoutEffect2, useRef as useRef2 } from "react";

// src/hermes-mirror/plugins/hermes-bots/canonical-group-activity.tsx
import { Button as Button3 } from "@hermes/plugin-sdk";
import { Fragment, useMemo, useRef } from "react";

// src/hermes-mirror/plugins/hermes-bots/group-room-avatar.tsx
import { useValue as useValue5 } from "@hermes/plugin-sdk";
import { avatarColor as avatarColor5, botAppearance as botAppearance5, BotBadge as BotBadge4 } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import { $botMeta as $botMeta6 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { jsx as jsx6 } from "react/jsx-runtime";

// src/hermes-mirror/plugins/hermes-bots/group-room-ui.tsx
import {
  Button as Button2,
  cn as cn3,
  Codicon as Codicon3,
  composerInputBacking,
  composerSurfaceRing,
  GHOST_ICON_BTN,
  GlyphSpinner as GlyphSpinner3,
  PRIMARY_ICON_BTN,
  relativeTime as relativeTime2,
  Tip as Tip3,
  useI18n as useI18n3
} from "@hermes/plugin-sdk";
import { useLayoutEffect, useReducer, useSyncExternalStore } from "react";
import { jsx as jsx7, jsxs as jsxs5 } from "react/jsx-runtime";
var ROOM_TEXT_SCALE = "[--conversation-text-font-size:calc(var(--conversation-text-base-size)*var(--chat-text-scale,1))]";
var clock = { now: Date.now() / 1e3, listeners: /* @__PURE__ */ new Set(), timer: void 0 };
var ROOM_COMPOSER_INPUT_CLASS = `${ROOM_TEXT_SCALE} !border-transparent !bg-transparent !shadow-none min-h-(--composer-input-min-height) px-1 py-1 text-[length:var(--conversation-text-font-size)] leading-(--dt-line-height) placeholder:text-(--ui-text-tertiary)`;

// src/hermes-mirror/plugins/hermes-bots/canonical-group-activity.tsx
import { Fragment as Fragment2, jsx as jsx8, jsxs as jsxs6 } from "react/jsx-runtime";

// src/hermes-mirror/plugins/hermes-bots/canonical-group-details.tsx
import { offersGroupMethod, offersGroupSafetyMethod } from "@host/hermes-mirror/plugins/hermes-bots/canonical-group-capabilities";
import { jsx as jsx9, jsxs as jsxs7 } from "react/jsx-runtime";
var $canonicalRoomLive = atom4({});
var canonicalRoomLiveKey = ({ connectionId, profile }, roomId) => JSON.stringify([connectionId, profile, roomId]);

// src/hermes-mirror/plugins/hermes-bots/roster-pane.tsx
import { bindGatewayGroupRoom, useGatewayGroupRooms } from "@host/hermes-mirror/plugins/hermes-bots/canonical-group-registry";
import { CanonicalGroupRow } from "@host/hermes-mirror/plugins/hermes-bots/canonical-group-row";
import {
  $botMeta as $botMeta9,
  $lastRoster as $lastRoster7,
  annotateBotSource,
  botRosterKey as botRosterKey9,
  botSourceStatus as botSourceStatus4,
  sourceByConnection,
  useRoster
} from "@host/hermes-mirror/plugins/hermes-bots/data";
import { $groupChats as $groupChats8, $groupChatWorkspace as $groupChatWorkspace3, $groupClarify as $groupClarify2, $groupNeedsYou } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { GroupChatWorkspace, openGroupChat as openGroupChat2 } from "@host/hermes-mirror/plugins/hermes-bots/group-chat-view";
import { groupChatMemberBots as groupChatMemberBots2 } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/group-panes.ts
import { atom as atom5 } from "@hermes/plugin-sdk";
import { $groupChatWorkspace as $groupChatWorkspace2, groupChatRoomKey } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
var groupChatMainTabs = /* @__PURE__ */ new Map();
var $groupMainTabsRev = atom5(0);
var groupOpenOrigins = /* @__PURE__ */ new Map();
function groupOpenOrigin(group) {
  return groupOpenOrigins.get(group) ?? "name";
}
function shouldRenderGroupChatInPane(group) {
  return Boolean(group && !groupChatMainTabs.has(group));
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane.tsx
import { $showHiddenBots as $showHiddenBots2, isBotHidden as isBotHidden3 } from "@host/hermes-mirror/plugins/hermes-bots/hidden-bots";
import { useBots as useBots9 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { $activityToasts } from "@host/hermes-mirror/plugins/hermes-bots/roster-actions";

// src/hermes-mirror/plugins/hermes-bots/roster-pane-content.tsx
import { Button as Button5, Codicon as Codicon5, DisclosureCaret, GlyphSpinner as GlyphSpinner4, PanelEmpty as PanelEmpty2, RowButton as RowButton3 } from "@hermes/plugin-sdk";
import { $showHiddenBots } from "@host/hermes-mirror/plugins/hermes-bots/hidden-bots";
import { Fragment as Fragment3, jsx as jsx10, jsxs as jsxs8 } from "react/jsx-runtime";
function renderRosterContent({
  b,
  staleNotice,
  isLoading,
  initialRosterLoading,
  listedCount,
  error,
  gatewayUp,
  refetch,
  allBotsHidden,
  hiddenExpanded,
  rosterRows,
  matchingHiddenBots,
  query,
  selectedGateway,
  showGatewaySections,
  sortedGroupRows,
  gatewaySections,
  showHiddenSection,
  hiddenSectionRef,
  hasRosterConstraint,
  hiddenBots,
  showHiddenRows,
  hiddenGatewaySections,
  renderBotRow,
  renderGroupChatSection,
  renderGatewaySection,
  renderUserSections,
  renderHiddenGatewaySection
}) {
  return /* @__PURE__ */ jsxs8(Fragment3, { children: [
    staleNotice ? /* @__PURE__ */ jsx10("div", { className: "mx-2.5 mb-1 rounded-md bg-(--chrome-action-hover) px-2 py-1.5 text-[0.6875rem] text-(--ui-text-tertiary)", children: staleNotice }) : null,
    (isLoading || initialRosterLoading) && !listedCount ? /* @__PURE__ */ jsx10("div", { className: "flex flex-1 items-center justify-center", children: /* @__PURE__ */ jsx10(GlyphSpinner4, { className: "text-(--ui-text-tertiary)", spinner: "breathe" }) }) : error && !listedCount ? /* @__PURE__ */ jsxs8("div", { className: "grid gap-2 px-3 py-4 text-xs text-(--ui-text-tertiary)", children: [
      /* @__PURE__ */ jsx10("div", { children: gatewayUp ? b.roster.rosterUnavailable(error instanceof Error ? error.message : "gateway error") : b.roster.waitingForGateway }),
      /* @__PURE__ */ jsx10(Button5, { className: "justify-self-start", onClick: () => void refetch(), size: "sm", variant: "secondary", children: b.roster.retryNow })
    ] }) : listedCount === 0 ? /* @__PURE__ */ jsx10(PanelEmpty2, { description: b.roster.emptyDesc, icon: "hubot", title: b.roster.emptyTitle }) : allBotsHidden && !hiddenExpanded ? /* @__PURE__ */ jsxs8("div", { className: "grid content-start gap-2 px-3 py-4 text-xs text-(--ui-text-tertiary)", children: [
      /* @__PURE__ */ jsxs8("div", { className: "flex items-center gap-1.5 font-medium text-(--ui-text-secondary)", children: [
        /* @__PURE__ */ jsx10(Codicon5, { className: "text-(--ui-text-quaternary)", name: "eye-closed" }),
        b.roster.allHidden
      ] }),
      /* @__PURE__ */ jsx10("p", { className: "leading-relaxed", children: b.roster.allHiddenDesc }),
      /* @__PURE__ */ jsx10(
        Button5,
        {
          className: "justify-self-start",
          onClick: () => $showHiddenBots.set(true),
          size: "sm",
          variant: "secondary",
          children: b.roster.showHidden
        }
      )
    ] }) : rosterRows.length === 0 && matchingHiddenBots.length === 0 ? /* @__PURE__ */ jsx10("div", { "aria-live": "polite", className: "flex min-h-0 flex-1 flex-col", role: "status", children: /* @__PURE__ */ jsx10(
      PanelEmpty2,
      {
        description: query.trim() ? selectedGateway ? b.roster.noMatchQueryOn(query.trim(), String(selectedGateway.label)) : b.roster.noMatchQuery(query.trim()) : selectedGateway ? b.roster.noMatchFiltersOn(String(selectedGateway.label)) : b.roster.noMatchFilters,
        icon: "search"
      }
    ) }) : /* @__PURE__ */ jsx10("div", { className: "min-h-0 flex-1 overflow-y-auto overscroll-contain", "data-slot": "bots-roster", children: /* @__PURE__ */ jsxs8("div", { className: "grid w-full min-w-0 gap-0.5 px-1.5 pb-2", children: [
      showGatewaySections ? [
        sortedGroupRows.length ? renderGroupChatSection() : null,
        ...gatewaySections.sections.map(renderGatewaySection)
      ].filter(Boolean) : renderUserSections(rosterRows),
      showHiddenSection ? /* @__PURE__ */ jsxs8(
        "div",
        {
          className: "mt-1 border-t border-(--ui-stroke-tertiary) pt-1",
          ref: hiddenSectionRef,
          children: [
            hasRosterConstraint ? /* @__PURE__ */ jsxs8("div", { className: "flex w-full items-center gap-1 px-2 py-1.5 text-[0.6875rem] font-medium text-(--ui-text-tertiary)", children: [
              /* @__PURE__ */ jsx10(Codicon5, { name: "eye-closed" }),
              /* @__PURE__ */ jsx10("span", { children: b.roster.hidden }),
              /* @__PURE__ */ jsx10("span", { className: "text-(--ui-text-quaternary)", children: matchingHiddenBots.length })
            ] }) : /* @__PURE__ */ jsxs8(
              RowButton3,
              {
                "aria-expanded": hiddenExpanded,
                className: "flex w-full items-center gap-1 rounded-md px-2 py-1.5 text-left text-[0.6875rem] font-medium text-(--ui-text-tertiary) transition-colors hover:bg-(--chrome-action-hover) hover:text-foreground",
                onClick: () => $showHiddenBots.set(!hiddenExpanded),
                children: [
                  /* @__PURE__ */ jsx10(DisclosureCaret, { open: hiddenExpanded }),
                  /* @__PURE__ */ jsx10("span", { children: b.roster.hidden }),
                  /* @__PURE__ */ jsx10("span", { className: "text-(--ui-text-quaternary)", children: hiddenBots.length })
                ]
              }
            ),
            showHiddenRows ? matchingHiddenBots.length ? hiddenGatewaySections.sectioned ? hiddenGatewaySections.sections.map(renderHiddenGatewaySection) : matchingHiddenBots.map((bot) => renderBotRow(bot, "hidden:")) : /* @__PURE__ */ jsx10("div", { className: "px-2 py-2 text-xs text-(--ui-text-quaternary)", children: b.roster.noHiddenMatch }) : null
          ]
        },
        "hidden-section"
      ) : null
    ] }) })
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-derivation.ts
import { botActivitySession as botActivitySession3 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { botRosterKey as botRosterKey7, filterBots as filterBots2, preferReachableSameNameRows } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { groupChatMemberBots, groupChatNames, groupLastActivity as groupLastActivity2 } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/group-order.ts
var savedOrder = (row, rooms) => (row.gateway ? void 0 : rooms[row.name]?.rosterOrder) ?? Infinity;
function sortGroupRosterRows(rows, rooms) {
  const legacy = rows.slice().sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.activity - a.activity);
  const groups = legacy.filter((row) => row.kind === "group").sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || savedOrder(a, rooms) - savedOrder(b, rooms)
  );
  let index = 0;
  return legacy.map((row) => row.kind === "group" ? groups[index++] : row);
}
function reorderGroupRows(rows, name, delta, visible) {
  const row = rows.find((row2) => row2.name === name);
  const band = rows.filter(
    (candidate) => candidate.kind === "group" && candidate.pinned === row?.pinned && (!visible || visible.includes(candidate.name))
  );
  const index = band.findIndex((candidate) => candidate.name === name);
  const neighbour = index >= 0 ? band[index + delta] : void 0;
  if (!neighbour) {
    return null;
  }
  return rows.filter((row2) => row2.kind === "group").map((row2) => row2.name === name ? neighbour.name : row2.name === neighbour.name ? name : row2.name);
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-derivation.ts
import { isBotPinned as isBotPinned2 } from "@host/hermes-mirror/plugins/hermes-bots/hidden-bots";
import { isBotHidden as isBotHidden2 } from "@host/hermes-mirror/plugins/hermes-bots/hidden-bots";

// src/hermes-mirror/plugins/hermes-bots/roster-sections.tsx
import { cn as cn4, Codicon as Codicon6, ConnectionGlyph, DisclosureCaret as DisclosureCaret2, RowButton as RowButton4, Tip as Tip5 } from "@hermes/plugin-sdk";
import { botHandle as botHandle5, botRosterKey as botRosterKey6, botSourceStatus as botSourceStatus2, filterBots } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { botsText as botsText2, useBots as useBots4 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName as displayName5 } from "@host/hermes-mirror/plugins/hermes-bots/labels";
import { botRosterMeta as botRosterMeta5 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { jsx as jsx11, jsxs as jsxs9 } from "react/jsx-runtime";
function filterBotsByGateway(roster, connectionId) {
  if (!connectionId || connectionId === "all") {
    return roster;
  }
  return (roster || []).filter((bot) => String(bot?.connectionId || "") === connectionId);
}
function botNeedsHandleLabel(bot, roster, metaByName) {
  const identity = displayName5(bot, botRosterMeta5(bot, metaByName)).trim().toLowerCase();
  const connectionId = String(bot?.connectionId || "");
  return (roster || []).some(
    (candidate) => botRosterKey6(candidate) !== botRosterKey6(bot) && String(candidate?.connectionId || "") === connectionId && displayName5(candidate, botRosterMeta5(candidate, metaByName)).trim().toLowerCase() === identity && botHandle5(candidate.name, candidate) !== botHandle5(bot.name, bot)
  );
}
function groupMatchesRosterFilters(name, members, metaByName, query, connectionId) {
  const inGateway = filterBotsByGateway(members, connectionId);
  if (connectionId && connectionId !== "all" && inGateway.length === 0) {
    return false;
  }
  const needle = String(query || "").trim().toLowerCase().replace(/^@/, "");
  return !needle || String(name || "").toLowerCase().includes(needle) || filterBots(inGateway, metaByName, needle).length > 0;
}
function rosterGatewayOptions(sources, roster) {
  const byId = /* @__PURE__ */ new Map();
  for (const source of Array.isArray(sources) ? sources : []) {
    const id = String(source?.connectionId || "").trim();
    if (id) {
      byId.set(id, {
        ...source,
        connectionId: id,
        count: 0
      });
    }
  }
  for (const bot of roster || []) {
    const id = String(bot?.connectionId || "").trim();
    if (!id) {
      continue;
    }
    const source = byId.get(id) || {
      connectionId: id,
      kind: bot.connectionKind,
      label: bot.connectionLabel || id,
      reachable: bot.sourceReachable,
      error: bot.sourceError,
      count: 0
    };
    source.count += 1;
    byId.set(id, source);
  }
  return [...byId.values()].sort(
    (a, b) => String(a.label || a.connectionId).localeCompare(String(b.label || b.connectionId), void 0, {
      sensitivity: "base"
    })
  );
}
function rosterGatewaySections(botRows, gatewayOptions, gatewayFilter = "all") {
  const rows = Array.isArray(botRows) ? botRows : [];
  const options = Array.isArray(gatewayOptions) ? gatewayOptions : [];
  if (gatewayFilter !== "all" || options.length <= 1) {
    return {
      sectioned: false,
      sections: [
        {
          id: "all",
          option: null,
          rows
        }
      ]
    };
  }
  const byId = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const bot = row?.bot || row;
    const id = String(bot?.connectionId || "legacy").trim() || "legacy";
    const bucket = byId.get(id) || [];
    bucket.push(row);
    byId.set(id, bucket);
  }
  const known = /* @__PURE__ */ new Set();
  const sections = [];
  for (const option of options) {
    const id = String(option?.connectionId || "").trim();
    const sectionRows = byId.get(id);
    if (!id || !sectionRows?.length) {
      continue;
    }
    known.add(id);
    sections.push({
      id,
      option,
      rows: sectionRows
    });
  }
  for (const [id, sectionRows] of byId) {
    if (known.has(id)) {
      continue;
    }
    const bot = sectionRows[0]?.bot || sectionRows[0];
    sections.push({
      id,
      option: {
        connectionId: id,
        kind: bot?.connectionKind || "remote",
        label: bot?.connectionLabel || (id === "legacy" ? botsText2().roster.currentGateway : id),
        reachable: bot?.sourceReachable,
        error: bot?.sourceError
      },
      rows: sectionRows
    });
  }
  return {
    sectioned: true,
    sections
  };
}
function connectionKind(kind) {
  return kind === "cloud" || kind === "local" || kind === "ssh" ? kind : "remote";
}
function GatewayKindGlyph({ className, kind }) {
  return /* @__PURE__ */ jsx11(ConnectionGlyph, { className, connection: { kind: connectionKind(kind) } });
}
function RosterSectionHeader({
  action,
  collapsed,
  count,
  gatewayKind,
  icon,
  label,
  onDoubleClick,
  onToggle,
  status,
  tip
}) {
  const button = /* @__PURE__ */ jsxs9(
    RowButton4,
    {
      "aria-expanded": !collapsed,
      className: cn4(
        "flex w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[0.6875rem] font-semibold uppercase tracking-wider text-(--ui-text-quaternary) transition-colors hover:bg-(--chrome-action-hover) hover:text-(--ui-text-secondary)",
        action ? "flex-1" : "mt-1"
      ),
      onClick: onToggle,
      onDoubleClick,
      children: [
        /* @__PURE__ */ jsx11(DisclosureCaret2, { open: !collapsed }),
        gatewayKind ? /* @__PURE__ */ jsx11(GatewayKindGlyph, { kind: gatewayKind }) : (
          // TODO(bot-mode-types): neither `gatewayKind` nor `icon` is required, so a header
          // given neither renders `codicon-undefined`. Both current callers pass exactly one.
          // @ts-expect-error `icon` is optional here; Codicon's `name` is required.
          /* @__PURE__ */ jsx11(Codicon6, { className: "shrink-0", name: icon })
        ),
        /* @__PURE__ */ jsxs9("span", { className: "flex min-w-0 items-center gap-1", children: [
          /* @__PURE__ */ jsx11("span", { className: "min-w-0 truncate", children: label }),
          status && !status.available ? /* @__PURE__ */ jsx11("span", { className: "sr-only", children: status.label }) : null
        ] }),
        /* @__PURE__ */ jsx11("span", { "aria-hidden": true, className: "min-w-0 flex-1" }),
        /* @__PURE__ */ jsx11("span", { className: "shrink-0 font-normal tabular-nums text-(--ui-text-quaternary)", children: count }),
        status && !status.available ? /* @__PURE__ */ jsx11(Codicon6, { "aria-hidden": true, className: "shrink-0 text-amber-600 dark:text-amber-300", name: "debug-disconnect" }) : null
      ]
    }
  );
  const heading = tip ? /* @__PURE__ */ jsx11(Tip5, { label: tip, children: button }) : button;
  return action ? /* @__PURE__ */ jsxs9("div", { className: "group/section mt-1 flex w-full min-w-0 items-center gap-1 pr-1", children: [
    heading,
    action
  ] }) : heading;
}
function GatewaySectionHeading({ collapsed, count, onToggle, option }) {
  const b = useBots4();
  const status = botSourceStatus2({
    sourceError: option?.error,
    sourceReachable: option?.reachable
  });
  const label = option?.label || option?.connectionId || b.roster.currentGateway;
  const kind = option?.kind || "remote";
  return /* @__PURE__ */ jsx11(
    RosterSectionHeader,
    {
      collapsed,
      count,
      gatewayKind: kind,
      label,
      onToggle,
      status,
      tip: `${label} \xB7 ${status.label}`
    }
  );
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-derivation.ts
import { botRosterMeta as botRosterMeta6 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
function gatewayGroupRows({ gatewayRooms: rooms, gatewayRoomLive, query, gatewayFilter, rowKindFilter, activityFilter }) {
  if (rowKindFilter === "bots" || gatewayFilter !== "all" && rooms[0]?.binding.connectionId !== gatewayFilter) {
    return [];
  }
  const needle = query.trim().toLowerCase().replace(/^@/, "");
  return rooms.filter((room) => !needle || room.name.toLowerCase().includes(needle) || room.members.some((member) => `${member.handle} ${member.display_name ?? ""}`.toLowerCase().includes(needle))).map((room) => ({
    kind: "group",
    gateway: room,
    name: room.name,
    members: [],
    pinned: false,
    activity: room.updatedAt,
    active: gatewayRoomActive(room, gatewayRoomLive[canonicalRoomLiveKey(room.binding, room.binding.roomId)])
  })).filter((row) => rosterActivityMatches(row, activityFilter));
}
function gatewayRoomActive(room, live) {
  return Boolean(live?.working || live?.needsYou) || Boolean(room.updatedAt && Date.now() - room.updatedAt <= ACTIVE_WINDOW_S * 1e3);
}
function deriveRosterRows(input) {
  const {
    roster,
    allMeta,
    gatewayFilter,
    query,
    activityFilter,
    rowKindFilter,
    groupRooms,
    gatewayRooms,
    activeRosterKeys,
    gatewayOptions,
    activityOf,
    isPinned
  } = input;
  const activeSourceRoster = roster.filter((bot) => !bot.remoteSource);
  const hiddenBots = roster.filter((bot) => isBotHidden2(bot, allMeta));
  const visibleRoster = roster.filter((bot) => !isBotHidden2(bot, allMeta));
  const gatewayRoster = filterBotsByGateway(visibleRoster, gatewayFilter);
  const filteredRoster = filterBots2(gatewayRoster, allMeta, query).filter(
    (bot) => rosterActivityMatches(
      {
        activity: activityOf(bot),
        active: activeRosterKeys.has(botRosterKey7(bot))
      },
      activityFilter
    )
  );
  const filteredHiddenBots = filterBots2(filterBotsByGateway(hiddenBots, gatewayFilter), allMeta, query).filter(
    (bot) => rosterActivityMatches(
      {
        activity: activityOf(bot),
        active: activeRosterKeys.has(botRosterKey7(bot))
      },
      activityFilter
    )
  );
  const groupNames = groupChatNames(allMeta, groupRooms);
  const groupRows = groupNames.map((name) => ({
    name,
    members: groupChatMemberBots(name, roster, allMeta)
  })).filter((row) => groupMatchesRosterFilters(row.name, row.members, allMeta, query, gatewayFilter)).map((row) => ({
    kind: "group",
    name: row.name,
    members: row.members,
    pinned: Boolean(groupRooms[row.name]?.pinned),
    activity: groupLastActivity2(groupRooms[row.name]),
    active: Boolean(
      groupLastActivity2(groupRooms[row.name]) && Date.now() - groupLastActivity2(groupRooms[row.name]) <= ACTIVE_WINDOW_S * 1e3
    ) || row.members.some((member) => activeRosterKeys.has(botRosterKey7(member)))
  })).filter((row) => rowKindFilter !== "bots" && rosterActivityMatches(row, activityFilter)).concat(gatewayGroupRows(input));
  const botRows = rowKindFilter === "groups" ? [] : preferReachableSameNameRows(filteredRoster).map((bot) => ({
    kind: "bot",
    bot,
    pinned: isPinned(bot),
    activity: activityOf(bot),
    active: activeRosterKeys.has(botRosterKey7(bot))
  }));
  const rosterRows = sortGroupRosterRows([...botRows, ...groupRows], groupRooms);
  const sortedGroupRows = sortGroupRosterRows(groupRows, groupRooms);
  const gatewaySections = rosterGatewaySections(botRows, gatewayOptions, gatewayFilter);
  const showGatewaySections = gatewaySections.sectioned && botRows.length > 0;
  return {
    activeSourceRoster,
    hiddenBots,
    visibleRoster,
    filteredHiddenBots,
    groupNames: [...groupNames, ...gatewayRooms.map((room) => room.name)],
    rosterRows,
    sortedGroupRows,
    gatewaySections,
    showGatewaySections
  };
}
function deriveRosterPresentation({
  rowKindFilter,
  activityFilter,
  gatewayFilter,
  query,
  filteredHiddenBots,
  hiddenBots,
  hiddenExpanded,
  roster,
  groupNames,
  visibleRoster,
  gatewayOptions
}) {
  const activeFilterCount = (rowKindFilter === "all" ? 0 : 1) + (activityFilter === "all" ? 0 : 1) + (gatewayFilter === "all" ? 0 : 1);
  const hasRosterConstraint = Boolean(query.trim()) || activeFilterCount > 0;
  const matchingHiddenBots = rowKindFilter === "groups" ? [] : filteredHiddenBots;
  const showHiddenSection = hiddenBots.length > 0 && (!hasRosterConstraint || matchingHiddenBots.length > 0);
  const showHiddenRows = hiddenExpanded || hasRosterConstraint;
  const rosterItemCount = roster.length + groupNames.length;
  const allBotsHidden = !hasRosterConstraint && visibleRoster.length === 0 && groupNames.length === 0 && hiddenBots.length > 0;
  const showRosterSearch = gatewayOptions.length > 1 || rosterItemCount >= BOT_ROSTER_SEARCH_THRESHOLD || Boolean(query.trim());
  const showRosterFilters = gatewayOptions.length > 1 || groupNames.length > 0 || rosterItemCount >= BOT_ROSTER_SEARCH_THRESHOLD || activeFilterCount > 0;
  const showRosterTools = showRosterSearch || showRosterFilters;
  const hiddenGatewaySections = rosterGatewaySections(
    matchingHiddenBots.map((bot) => ({
      kind: "bot",
      bot
    })),
    gatewayOptions,
    gatewayFilter
  );
  return {
    activeFilterCount,
    hasRosterConstraint,
    matchingHiddenBots,
    showHiddenSection,
    showHiddenRows,
    allBotsHidden,
    showRosterSearch,
    showRosterFilters,
    showRosterTools,
    hiddenGatewaySections
  };
}
function sortRosterBots(sourceWithSelectedOwner, allMeta) {
  const activityOf = (bot) => {
    const created = botRosterMeta6(bot, allMeta)?.created || bot.ui_meta?.["hermes-bots"]?.created || 0;
    const lastMsg = (botActivitySession3(bot)?.last_active || 0) * 1e3;
    return Math.max(created, lastMsg);
  };
  const isPinned = (bot) => isBotPinned2(bot, allMeta);
  const roster = sourceWithSelectedOwner.slice().sort((a, b) => {
    const pa = isPinned(a) ? 1 : 0;
    const pb = isPinned(b) ? 1 : 0;
    if (pa !== pb) {
      return pb - pa;
    }
    return activityOf(b) - activityOf(a);
  });
  return { roster, activityOf, isPinned };
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-dialogs.tsx
import { ConfirmDialog, host as host13 } from "@hermes/plugin-sdk";
import { CreateAgentDialog, CreateGroupChatDialog, GroupDialog } from "@host/hermes-mirror/plugins/hermes-bots/create-dialog";

// src/hermes-mirror/plugins/hermes-bots/edit-profile-dialog.tsx
import {
  Button as Button8,
  Dialog as Dialog2,
  DialogContent as DialogContent2,
  DialogDescription as DialogDescription2,
  DialogFooter as DialogFooter2,
  DialogHeader as DialogHeader2,
  DialogTitle as DialogTitle2,
  DisclosureCaret as DisclosureCaret3,
  host as host12,
  Input as Input4,
  queryClient as queryClient5,
  Textarea as Textarea4,
  useI18n as useI18n5,
  useValue as useValue7
} from "@hermes/plugin-sdk";
import { useState as useState5 } from "react";
import { botAppearance as botAppearance6 } from "@host/hermes-mirror/plugins/hermes-bots/avatar";

// src/hermes-mirror/plugins/hermes-bots/avatar-picker.tsx
import * as sdk from "@hermes/plugin-sdk";
import {
  Button as Button6,
  cn as cn5,
  Codicon as Codicon7,
  ColorSwatches,
  GlyphSpinner as GlyphSpinner5,
  host as host9,
  PROFILE_SWATCHES,
  RowButton as RowButton5,
  SegmentedControl,
  Textarea as Textarea2,
  Tip as Tip6,
  useValue as useValue6
} from "@hermes/plugin-sdk";
import { useState as useState2 } from "react";
import { AVATAR_PICKER_SHAPES, avatarColor as avatarColor6, BotFace as BotFace2 } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import { useBots as useBots5 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { jsx as jsx12, jsxs as jsxs10 } from "react/jsx-runtime";
var AgentOrb2 = typeof sdk !== "undefined" && "AgentOrb" in sdk ? sdk.AgentOrb : void 0;
var AgentOrbPicker2 = typeof sdk !== "undefined" && "AgentOrbPicker" in sdk ? sdk.AgentOrbPicker : void 0;
var defaultAvatarIndexFor2 = typeof sdk !== "undefined" && "defaultAvatarIndexFor" in sdk ? sdk.defaultAvatarIndexFor : void 0;
var formatOrbShape2 = typeof sdk !== "undefined" && "formatOrbShape" in sdk ? sdk.formatOrbShape : void 0;
var parseOrbShape2 = typeof sdk !== "undefined" && "parseOrbShape" in sdk ? sdk.parseOrbShape : void 0;
var usePortalShell2 = typeof sdk !== "undefined" && "usePortalShell" in sdk ? sdk.usePortalShell : void 0;
var ORB_PICKER_MAX_WIDTH = "19rem";
function AvatarEditorPreview({ color, image, name, shape, size }) {
  const portal = usePortalShell2?.() ?? false;
  if (portal && AgentOrb2) {
    return /* @__PURE__ */ jsx12(AgentOrb2, { color: color ?? avatarColor6(null, name), image, profile: name, shape, size });
  }
  return /* @__PURE__ */ jsx12(BotFace2, { color: avatarColor6(color, name), image, name, shape, size });
}
function AvatarStyleTab({
  clearLabel,
  color,
  image,
  onColor,
  onImage,
  onShape,
  pickerName,
  shape
}) {
  const portal = usePortalShell2?.() ?? false;
  if (portal && AgentOrbPicker2 && formatOrbShape2) {
    const parsedOrb = parseOrbShape2?.(shape) ?? null;
    const orbIndex = parsedOrb?.index ?? defaultAvatarIndexFor2?.(pickerName) ?? 30;
    const orbInverted = parsedOrb?.inverted ?? false;
    return /* @__PURE__ */ jsx12("div", { className: "w-full", "data-slot": "bot-orb-picker-frame", style: { maxWidth: ORB_PICKER_MAX_WIDTH }, children: /* @__PURE__ */ jsx12(
      AgentOrbPicker2,
      {
        color: color ?? avatarColor6(null, pickerName),
        index: orbIndex,
        inverted: orbInverted,
        onColor: (nextColor) => onColor(nextColor),
        onIndex: (nextIndex) => {
          onImage(null);
          onShape(formatOrbShape2(nextIndex, orbInverted));
        },
        onInverted: (nextInverted) => {
          onImage(null);
          onShape(formatOrbShape2(orbIndex, nextInverted));
        },
        profile: pickerName
      }
    ) });
  }
  return /* @__PURE__ */ jsxs10("div", { className: "grid w-full justify-items-center gap-3", children: [
    /* @__PURE__ */ jsx12("div", { className: "grid grid-cols-4 justify-items-center gap-2", children: AVATAR_PICKER_SHAPES.map((s) => /* @__PURE__ */ jsx12(Tip6, { label: s, children: /* @__PURE__ */ jsx12(
      RowButton5,
      {
        "aria-label": s,
        className: cn5(
          "flex size-10 items-center justify-center rounded-md border border-transparent transition-colors hover:bg-(--chrome-action-hover)",
          s === shape && !image && "border-(--ui-accent) bg-(--chrome-action-hover)"
        ),
        onClick: () => {
          onImage(null);
          onShape(s);
        },
        children: /* @__PURE__ */ jsx12(BotFace2, { color: avatarColor6(color, pickerName), name: pickerName, shape: s, size: 28 })
      }
    ) }, s)) }),
    /* @__PURE__ */ jsx12(ColorSwatches, { clearLabel, onChange: onColor, swatches: PROFILE_SWATCHES, value: color })
  ] });
}
function AvatarPicker({ shape, color, image, onShape, onColor, onImage, generateSeed }) {
  const b = useBots5();
  const pickerName = generateSeed?.name || "agent";
  const imagen = useValue6($imagenAvailable);
  const [tab, setTab] = useState2("bot");
  const [describe, setDescribe] = useState2("");
  const [genBusy, setGenBusy] = useState2(false);
  if (imagen === null) {
    void probeImagen();
  }
  const goTab = (id) => {
    setTab(id);
    if (id === "generate" && $imagenAvailable.get() === false) {
      $imagenAvailable.set(null);
      void probeImagen();
    }
  };
  const upload = async () => {
    const raw = await pickImageFromDevice();
    if (raw) {
      onImage(await normalizeAvatarImage(raw));
    }
  };
  const generate = async () => {
    if (genBusy) {
      return;
    }
    setGenBusy(true);
    try {
      const custom = describe.trim();
      const img = custom ? await (async () => {
        const res = await host9.request("image.generate", {
          prompt: `${custom}. Avatar for an AI agent: centered, bold flat vector style, solid color background, no text.`,
          aspect_ratio: "square"
        });
        if (!res?.success) {
          throw new Error(res?.error || "generation failed");
        }
        return res.image_data || res.image;
      })() : await generateAvatarImage(generateSeed?.name || "agent", generateSeed?.title, generateSeed?.description);
      if (img) {
        onImage(await normalizeAvatarImage(img));
      }
    } catch (err) {
      host9.notifyError(err, b.avatar.generationFailed);
    } finally {
      setGenBusy(false);
    }
  };
  return /* @__PURE__ */ jsxs10("div", { className: "grid w-full justify-items-center gap-3.5 rounded-lg border border-(--ui-stroke-secondary) p-3.5", children: [
    /* @__PURE__ */ jsx12(
      SegmentedControl,
      {
        className: "[&_button]:text-sm",
        onChange: goTab,
        options: [
          { id: "bot", label: b.avatar.tabBot },
          { id: "upload", label: b.avatar.upload },
          { id: "generate", label: b.avatar.tabGenerate }
        ],
        value: tab
      }
    ),
    image && tab !== "generate" ? /* @__PURE__ */ jsx12(Button6, { className: "text-sm", onClick: () => onImage(null), size: "sm", type: "button", variant: "ghost", children: b.avatar.removeImage }) : null,
    tab === "bot" ? /* @__PURE__ */ jsx12(
      AvatarStyleTab,
      {
        clearLabel: b.avatar.matchTheName,
        color,
        image,
        onColor,
        onImage,
        onShape,
        pickerName,
        shape
      }
    ) : null,
    tab === "generate" ? imagen ? /* @__PURE__ */ jsxs10("div", { className: "grid w-full gap-2.5", children: [
      /* @__PURE__ */ jsx12(
        Textarea2,
        {
          className: "min-h-16 text-sm",
          onChange: (event) => setDescribe(event.target.value),
          placeholder: b.avatar.describePlaceholder,
          value: describe
        }
      ),
      /* @__PURE__ */ jsxs10(
        Button6,
        {
          className: "w-full justify-center text-sm",
          disabled: genBusy,
          onClick: generate,
          type: "button",
          variant: "secondary",
          children: [
            genBusy ? /* @__PURE__ */ jsx12(GlyphSpinner5, { className: "mr-1.5 text-sm", spinner: "breathe" }) : /* @__PURE__ */ jsx12(Codicon7, { className: "mr-1.5 text-sm", name: "sparkle" }),
            genBusy ? b.avatar.generating : b.avatar.generate
          ]
        }
      ),
      describe.trim() ? null : /* @__PURE__ */ jsx12("div", { className: "text-center text-sm text-(--ui-text-tertiary)", children: b.bot.descriptionHint })
    ] }) : /* @__PURE__ */ jsx12("div", { className: "px-2 py-3 text-center text-sm leading-5 text-(--ui-text-tertiary)", children: imagen === false ? b.editor.noImageModel : b.editor.checkingImage }) : null,
    tab === "upload" ? /* @__PURE__ */ jsxs10(Button6, { className: "w-full justify-center text-sm", onClick: upload, type: "button", variant: "secondary", children: [
      /* @__PURE__ */ jsx12(Codicon7, { className: "mr-1.5 text-sm", name: "device-camera" }),
      b.editor.chooseImage
    ] }) : null
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/edit-profile-dialog.tsx
import { $botMeta as $botMeta7, botSelectionKey as botSelectionKey4, ROSTER_KEY as ROSTER_KEY4, saveBotMeta as saveBotMeta3 } from "@host/hermes-mirror/plugins/hermes-bots/data";

// src/hermes-mirror/plugins/hermes-bots/edit-profile-look.ts
function editedLook(opened, current) {
  const patch = {};
  if (current.shape !== opened.shape) {
    patch.shape = current.shape;
  }
  if (current.color !== opened.color) {
    patch.color = current.color ?? void 0;
  }
  if (current.image !== opened.image) {
    patch.image = current.image;
    patch.imageKind = current.image ? "photo" : "shape";
  }
  if (Object.keys(patch).length > 0) {
    patch.custom = true;
  }
  if (current.title.trim() !== opened.title.trim()) {
    patch.title = current.title.trim();
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

// src/hermes-mirror/plugins/hermes-bots/edit-profile-dialog.tsx
import { useBots as useBots8 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName as displayName7 } from "@host/hermes-mirror/plugins/hermes-bots/labels";

// src/hermes-mirror/plugins/hermes-bots/profile-config.tsx
import * as sdk2 from "@hermes/plugin-sdk";
import {
  Checkbox as Checkbox2,
  GlyphSpinner as GlyphSpinner7,
  host as host11,
  Input as Input3,
  queryClient as queryClient4,
  surfaceModelSwitchConfirm,
  Textarea as Textarea3
} from "@hermes/plugin-sdk";
import { useState as useState4 } from "react";
import { $lastRoster as $lastRoster5, ROSTER_KEY as ROSTER_KEY3 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { botsText as botsText3, useBots as useBots7 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";

// src/hermes-mirror/plugins/hermes-bots/model-picker.tsx
import {
  Button as Button7,
  catalogProviderMatches,
  GlyphSpinner as GlyphSpinner6,
  Input as Input2,
  Select as Select2,
  SelectContent as SelectContent2,
  SelectItem as SelectItem2,
  SelectTrigger as SelectTrigger2,
  SelectValue as SelectValue2,
  useI18n as useI18n4,
  useQuery as useQuery2
} from "@hermes/plugin-sdk";
import { useState as useState3 } from "react";
import { useBots as useBots6 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { botRouteKey as botRouteKey2, requestForBot as requestForBot3, resolveBotConnectionRoute } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { ID as ID3 } from "@host/hermes-mirror/plugins/hermes-bots/shared";
import { jsx as jsx13, jsxs as jsxs11 } from "react/jsx-runtime";
var MODEL_OPTIONS_SETTLE_MS = 2e4;
function boundedModelOptionsFetch(fetch, settleMs = MODEL_OPTIONS_SETTLE_MS) {
  const scope = typeof window === "undefined" ? null : window;
  if (!scope || typeof scope.setTimeout !== "function") {
    return fetch;
  }
  let timerId = null;
  const deadline = new Promise((_, reject) => {
    timerId = scope.setTimeout(() => {
      reject(new Error(`model.options did not answer within ${Math.round(settleMs / 1e3)}s (#95279 settle guard)`));
    }, settleMs);
  });
  return Promise.race([fetch, deadline]).finally(() => scope.clearTimeout(timerId));
}
function useModelOptions(bot = null) {
  const resolved = bot ? resolveBotConnectionRoute(bot) : null;
  const route = resolved?.status === "resolved" ? resolved.route : null;
  const orphaned = resolved?.status === "owner_removed";
  return useQuery2({
    queryKey: [ID3, "model-options", route ? botRouteKey2(route) : "active"],
    // No forced `refresh`: forcing a network read on EVERY mount bypassed the
    // staleTime cache, so each Bots view remount (tab re-front, dialog reopen,
    // pane visibility flip) knocked the picker back into its loading state and
    // discarded the user's staged selection mid-edit (#95279). The cached read
    // still refreshes per staleTime like every other surface's catalog.
    queryFn: () => boundedModelOptionsFetch(
      requestForBot3(bot, "model.options", {
        include_unconfigured: true,
        explicit_only: false
      })
    ),
    enabled: !orphaned,
    staleTime: 12e4,
    retry: false
  });
}
function ModelPicker({ bot = null, value, onChange, placeholderModel }) {
  const b = useBots6();
  const { t } = useI18n4();
  const { data, isLoading, error } = useModelOptions(bot);
  const NONE = "__default__";
  const CUSTOM = "__custom__";
  const providers = (data?.providers || []).filter((p) => p && p.slug);
  const isKnown = !value.provider || value.provider === NONE || providers.some((p) => catalogProviderMatches(p, value.provider));
  const [manualEntry, setManualEntry] = useState3(null);
  const useFreeText = manualEntry ?? !isKnown;
  if (isLoading) {
    return /* @__PURE__ */ jsx13("div", { className: "flex justify-center py-2", children: /* @__PURE__ */ jsx13(GlyphSpinner6, { className: "text-(--ui-text-tertiary)", spinner: "breathe" }) });
  }
  if (error || !providers.length) {
    return /* @__PURE__ */ jsxs11("div", { className: "grid grid-cols-2 gap-2.5", children: [
      labeled(
        t.settings.model.provider,
        /* @__PURE__ */ jsx13(
          Input2,
          {
            onChange: (event) => onChange({
              provider: event.target.value
            }),
            placeholder: "omnirouter / 9router / nous \u2026",
            value: value.provider
          }
        )
      ),
      labeled(
        t.settings.model.model,
        /* @__PURE__ */ jsx13(
          Input2,
          {
            onChange: (event) => onChange({
              model: event.target.value
            }),
            placeholder: "antigravity/gemini-3.6-flash-high",
            value: value.model
          }
        )
      )
    ] });
  }
  if (useFreeText) {
    return /* @__PURE__ */ jsxs11("div", { className: "flex flex-col gap-2", children: [
      /* @__PURE__ */ jsxs11("div", { className: "grid grid-cols-2 gap-2.5", children: [
        labeled(
          b.editor.providerCustom,
          /* @__PURE__ */ jsx13(
            Input2,
            {
              onChange: (event) => onChange({
                provider: event.target.value
              }),
              placeholder: "omnirouter / inferx / 9router",
              value: value.provider
            }
          )
        ),
        labeled(
          b.editor.modelCustom,
          /* @__PURE__ */ jsx13(
            Input2,
            {
              onChange: (event) => onChange({
                model: event.target.value
              }),
              placeholder: "antigravity/gemini-3.6-flash-high",
              value: value.model
            }
          )
        )
      ] }),
      /* @__PURE__ */ jsx13(
        Button7,
        {
          className: "h-6 self-start text-xs text-(--ui-text-tertiary)",
          onClick: () => setManualEntry(false),
          size: "sm",
          variant: "ghost",
          children: b.editor.backToDropdowns
        }
      )
    ] });
  }
  const activeProvider = providers.find((p) => catalogProviderMatches(p, value.provider)) || null;
  const models = activeProvider ? (activeProvider.models || []).map((m) => typeof m === "string" ? m : m.id || m.name || "") : [];
  return /* @__PURE__ */ jsxs11("div", { className: "grid grid-cols-[1fr_1.4fr] gap-2.5", children: [
    labeled(
      t.settings.model.provider,
      /* @__PURE__ */ jsxs11(
        Select2,
        {
          onValueChange: (v) => {
            if (v === NONE) {
              onChange({
                provider: "",
                model: ""
              });
            } else if (v === CUSTOM) {
              setManualEntry(true);
            } else {
              const prov = providers.find((p) => p.slug === v);
              const provModels = (prov?.models || []).map((m) => typeof m === "string" ? m : m.id || m.name || "");
              const first = provModels[0] || "";
              onChange({
                provider: v,
                model: prov && provModels.includes(value.model) ? value.model : first
              });
            }
          },
          value: activeProvider?.slug || value.provider || NONE,
          children: [
            /* @__PURE__ */ jsx13(SelectTrigger2, { className: "h-8 rounded-md", children: /* @__PURE__ */ jsx13(SelectValue2, {}) }),
            /* @__PURE__ */ jsxs11(SelectContent2, { children: [
              /* @__PURE__ */ jsx13(SelectItem2, { value: NONE, children: b.editor.inheritLaunch }),
              providers.map((p) => /* @__PURE__ */ jsx13(SelectItem2, { value: p.slug, children: p.name ? `${p.name} (${p.slug})` : p.slug }, p.slug)),
              /* @__PURE__ */ jsx13(SelectItem2, { value: CUSTOM, children: b.editor.enterManually })
            ] })
          ]
        }
      )
    ),
    labeled(
      t.settings.model.model,
      activeProvider && models.length > 0 ? /* @__PURE__ */ jsxs11(
        Select2,
        {
          onValueChange: (v) => onChange({
            model: v
          }),
          value: value.model || (models[0] ?? ""),
          children: [
            /* @__PURE__ */ jsx13(SelectTrigger2, { className: "h-8 rounded-md", children: /* @__PURE__ */ jsx13(SelectValue2, {}) }),
            /* @__PURE__ */ jsx13(SelectContent2, { children: models.map((m) => /* @__PURE__ */ jsx13(SelectItem2, { value: m, children: m }, m)) })
          ]
        }
      ) : /* @__PURE__ */ jsx13(
        Input2,
        {
          onChange: (event) => onChange({
            model: event.target.value
          }),
          placeholder: placeholderModel === void 0 ? b.editor.gatewayDefault : placeholderModel || b.editor.modelNameExample,
          value: value.model
        }
      )
    )
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/profile-config.tsx
import { botBackendProfileScope, requestForBot as requestForBot4, resolveBotConnectionRoute as resolveBotConnectionRoute2 } from "@host/hermes-mirror/plugins/hermes-bots/routing";

// src/hermes-mirror/plugins/hermes-bots/soul.ts
import { host as host10 } from "@hermes/plugin-sdk";
import { botHandle as botHandle6, serverInjectsProtocol } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { displayName as displayName6 } from "@host/hermes-mirror/plugins/hermes-bots/labels";
function messagingProtocolSection(name, roster) {
  const teammates = (roster || []).filter((b) => b.name !== name);
  const handle = botHandle6(name, (roster || []).find((b) => b.name === name));
  return [
    "## Messaging other agents",
    "",
    "You work alongside other named agents. Every agent (including you) has",
    'ONE canonical conversation titled "Bot Chat" \u2014 created with the agent,',
    "so it always exists. Agent-to-agent messages are delivered straight",
    "into it, like a DM. To message a teammate, run:",
    "",
    "```",
    'hermes -p <agent-name> chat --in ~ -c "Bot Chat" --create-if-missing -Q -q "Message from \u{1F916} ' + handle + " (@" + handle + '): your message"',
    "",
    "Run the send with background=true and notify_on_complete=true on the",
    "terminal tool, then finish your turn \u2014 the reply arrives later as a",
    "background process notification. Never block waiting for it.",
    "```",
    "",
    '(`--in ~ -c "Bot Chat" --create-if-missing` resumes their canonical',
    "conversation in the home workspace, creating it if the target has no",
    '"Bot Chat" yet. `-Q` keeps output clean. Always open with the',
    '"Message from \u{1F916} ' + handle + " (@" + handle + '):" prefix so they know',
    "who is talking (the @handle lets the app show your avatar to them).",
    "Their reply prints to stdout \u2014 relay the relevant part back to the",
    "user, and say which agent it came from.)",
    "",
    'If a message in YOUR chat starts with "Message from \u{1F916} <name>", it is',
    "a teammate messaging you, not the user. Answer it directly \u2014 your reply",
    "reaches them via their own delivery \u2014 and use the same command if you",
    "need to start a conversation yourself.",
    "",
    'When the user writes @<agent-name> or says "ask <name> to ..." /',
    '"tell <name> ...", that is a handoff: message that agent, wait for the',
    "reply, and report back.",
    "",
    "The roster grows over time \u2014 run `hermes profile list` for the LIVE",
    "teammate list before a handoff. Teammates when you were created:",
    ...teammates.length ? teammates.map((b) => `- \`${b.name}\`${b.description ? ` \u2014 ${b.description}` : ""}`) : ["- (none yet)"]
  ].join("\n");
}
function hasMessagingProtocol(soul) {
  return /(^|\n)## Messaging other agents(\s|$)/.test(soul || "");
}
function ensureMessagingProtocol(soul, name, roster) {
  const text = (soul || "").trim();
  if (serverInjectsProtocol || hasMessagingProtocol(text)) {
    return text;
  }
  const section = messagingProtocolSection(name, roster);
  return text ? text + "\n\n" + section : section;
}
var soulProtocolChecked = /* @__PURE__ */ new Set();
var soulProtocolInflight = /* @__PURE__ */ new Set();
function backfillMessagingProtocol(roster) {
  if (serverInjectsProtocol) {
    return;
  }
  for (const bot of roster || []) {
    const name = bot && bot.name;
    if (!name || soulProtocolChecked.has(name) || soulProtocolInflight.has(name)) {
      continue;
    }
    soulProtocolInflight.add(name);
    host10.request("profiles.describe", {
      name
    }).then((res) => {
      const soul = res && res.soul || "";
      if (hasMessagingProtocol(soul)) {
        soulProtocolChecked.add(name);
        return null;
      }
      return host10.request("profiles.configure", {
        name,
        soul: ensureMessagingProtocol(soul, name, roster)
      }).then(() => {
        soulProtocolChecked.add(name);
      });
    }).catch(() => {
      soulProtocolChecked.add(name);
    }).finally(() => {
      soulProtocolInflight.delete(name);
    });
  }
}

// src/hermes-mirror/plugins/hermes-bots/profile-config.tsx
import { jsx as jsx14, jsxs as jsxs12 } from "react/jsx-runtime";
var { ConnectorsTab, ToolsetConfigPanel } = sdk2;
var CapabilitiesView2 = typeof sdk2 === "undefined" ? void 0 : sdk2.CapabilitiesView;
var capabilitiesViewRoutesConnections = Boolean(CapabilitiesView2 && CapabilitiesView2.supportsFixedConnection);
function CheckList({ items, onToggle, columns = 2 }) {
  return /* @__PURE__ */ jsx14(
    "div",
    {
      style: {
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gap: "2px 12px"
      },
      children: items.map((item) => /* @__PURE__ */ jsxs12(
        "label",
        {
          className: "flex min-w-0 cursor-pointer items-center gap-1.5 py-0.5 text-xs text-(--ui-text-secondary)",
          title: item.description || item.name,
          children: [
            /* @__PURE__ */ jsx14(Checkbox2, { checked: item.enabled, onCheckedChange: (value) => onToggle(item.name, Boolean(value)) }),
            /* @__PURE__ */ jsx14("span", { className: "truncate", children: item.name }),
            item.tool_count ? /* @__PURE__ */ jsx14("span", { className: "shrink-0 text-[0.6rem] text-(--ui-text-quaternary)", children: `${item.tool_count}` }) : null
          ]
        },
        item.name
      ))
    }
  );
}
function AdvancedProfileConfig({ bot, state, setState }) {
  const b = useBots7();
  const [loaded, setLoaded] = useState4(false);
  const [unsupported, setUnsupported] = useState4(false);
  const [skillFilter, setSkillFilter] = useState4("");
  const botRoute = resolveBotConnectionRoute2(bot).route;
  const backendProfile = botRoute?.targetProfile || botRoute?.profile || bot.name;
  const backendScope = botBackendProfileScope(botRoute, bot.name);
  if (!loaded) {
    setLoaded(true);
    const opened = { spawnPriority: "foreground" };
    const described = requestForBot4(
      bot,
      "profiles.describe",
      { name: bot.name },
      opened
    );
    described.then((res) => {
      setState((prev) => ({
        ...prev,
        provider: res.model?.provider || "",
        model: res.model?.default || "",
        soul: res.soul || "",
        skills: res.skills || [],
        toolsets: res.toolsets || [],
        mcp: (res.mcp_servers || []).map((m) => ({
          ...m,
          enabled: m.enabled !== false
        })),
        loaded: true
      }));
    }).catch(() => setUnsupported(true));
  }
  if (unsupported) {
    return /* @__PURE__ */ jsx14("div", { className: "px-2 py-3 text-center text-xs text-(--ui-text-tertiary)", children: b.editor.fullConfigHint });
  }
  if (!state.loaded) {
    return /* @__PURE__ */ jsx14("div", { className: "flex justify-center py-4", children: /* @__PURE__ */ jsx14(GlyphSpinner7, { className: "text-(--ui-text-tertiary)", spinner: "breathe" }) });
  }
  const visibleSkills = skillFilter.trim() ? state.skills.filter((s) => s.name.toLowerCase().includes(skillFilter.trim().toLowerCase())) : state.skills;
  const toggleSkill = (name, enabled) => setState((prev) => ({
    ...prev,
    dirtySkills: true,
    skills: prev.skills.map(
      (s) => s.name === name ? {
        ...s,
        enabled
      } : s
    )
  }));
  const toggleToolset = (name, enabled) => setState((prev) => ({
    ...prev,
    dirtyToolsets: true,
    toolsets: prev.toolsets.map(
      (t) => t.name === name ? {
        ...t,
        enabled
      } : t
    )
  }));
  const toggleMcp = (name, enabled) => setState((prev) => ({
    ...prev,
    dirtyMcp: true,
    mcp: (prev.mcp || []).map(
      (m) => m.name === name ? {
        ...m,
        enabled
      } : m
    )
  }));
  const enabledSkills = state.skills.filter((s) => s.enabled).length;
  const enabledToolsets = state.toolsets.filter((t) => t.enabled).length;
  const mcpList = state.mcp || [];
  if (CapabilitiesView2 && (!botRoute || capabilitiesViewRoutesConnections)) {
    return /* @__PURE__ */ jsxs12("div", { className: "grid gap-4", children: [
      /* @__PURE__ */ jsx14(
        ModelPicker,
        {
          bot,
          onChange: (patch) => setState((prev) => ({
            ...prev,
            dirtyModel: true,
            ...patch
          })),
          value: {
            provider: state.provider,
            model: state.model
          }
        }
      ),
      labeled(
        b.editor.liveCapabilities,
        /* @__PURE__ */ jsx14(ResizableFrame, { children: /* @__PURE__ */ jsx14(
          CapabilitiesView2,
          {
            embedded: true,
            fixedProfile: backendProfile,
            ...botRoute ? {
              fixedConnection: botRoute.connectionId
            } : {}
          }
        ) })
      ),
      labeled(
        b.editor.editSoul,
        /* @__PURE__ */ jsx14(
          Textarea3,
          {
            className: "min-h-28 font-mono text-xs leading-5",
            onChange: (event) => setState((prev) => ({
              ...prev,
              dirtySoul: true,
              soul: event.target.value
            })),
            value: state.soul
          }
        )
      )
    ] });
  }
  if (bot?.sourceScoped && botRoute?.mode === "remote" && !capabilitiesViewRoutesConnections) {
    return /* @__PURE__ */ jsxs12("div", { className: "grid gap-4", children: [
      /* @__PURE__ */ jsx14(
        ModelPicker,
        {
          bot,
          onChange: (patch) => setState((prev) => ({
            ...prev,
            dirtyModel: true,
            ...patch
          })),
          value: {
            provider: state.provider,
            model: state.model
          }
        }
      ),
      /* @__PURE__ */ jsx14("div", { className: "rounded-md border border-(--ui-stroke-secondary) px-3 py-2 text-xs text-(--ui-text-tertiary)", children: b.editor.remoteCapabilitiesHint }),
      labeled(
        b.editor.editSoul,
        /* @__PURE__ */ jsx14(
          Textarea3,
          {
            className: "min-h-28 font-mono text-xs leading-5",
            onChange: (event) => setState((prev) => ({
              ...prev,
              dirtySoul: true,
              soul: event.target.value
            })),
            value: state.soul
          }
        )
      )
    ] });
  }
  return /* @__PURE__ */ jsxs12("div", { className: "grid gap-4", children: [
    /* @__PURE__ */ jsx14(
      ModelPicker,
      {
        bot,
        onChange: (patch) => setState((prev) => ({
          ...prev,
          dirtyModel: true,
          ...patch
        })),
        value: {
          provider: state.provider,
          model: state.model
        }
      }
    ),
    labeled(
      b.editor.skillsEnabled(enabledSkills, state.skills.length),
      /* @__PURE__ */ jsxs12("div", { className: "grid gap-1.5 rounded-md border border-(--ui-stroke-secondary) p-2", children: [
        /* @__PURE__ */ jsx14(
          Input3,
          {
            className: "h-7 text-xs",
            onChange: (event) => setSkillFilter(event.target.value),
            placeholder: b.tools.filterSkills,
            value: skillFilter
          }
        ),
        /* @__PURE__ */ jsx14(
          "div",
          {
            className: "overflow-y-auto overscroll-contain",
            style: {
              maxHeight: 180
            },
            children: /* @__PURE__ */ jsx14(CheckList, { columns: 2, items: visibleSkills, onToggle: toggleSkill })
          }
        )
      ] })
    ),
    labeled(
      b.editor.toolsetsEnabled(enabledToolsets, state.toolsets.length),
      /* @__PURE__ */ jsx14("div", { className: "rounded-md border border-(--ui-stroke-secondary) p-2", children: /* @__PURE__ */ jsx14(
        "div",
        {
          className: "overflow-y-auto overscroll-contain",
          style: {
            maxHeight: 320
          },
          children: /* @__PURE__ */ jsx14("div", { className: "grid gap-1.5", children: state.toolsets.map((tset) => /* @__PURE__ */ jsxs12("div", { className: "rounded-md border border-(--ui-stroke-secondary) p-2", children: [
            /* @__PURE__ */ jsxs12("label", { className: "flex items-center gap-2 text-xs font-medium text-(--ui-text-secondary)", children: [
              /* @__PURE__ */ jsx14(
                Checkbox2,
                {
                  checked: !!tset.enabled,
                  onCheckedChange: (value) => toggleToolset(tset.name, Boolean(value))
                }
              ),
              /* @__PURE__ */ jsx14("span", { children: tset.name })
            ] }),
            ToolsetConfigPanel ? /* @__PURE__ */ jsx14("div", { className: "mt-1.5 border-t border-(--ui-stroke-secondary) pt-1.5", children: /* @__PURE__ */ jsx14(ToolsetConfigPanel, { profile: backendScope, toolset: tset.name }) }) : null
          ] }, tset.name)) })
        }
      ) })
    ),
    labeled(
      b.editor.mcpServers,
      /* @__PURE__ */ jsx14("div", { className: "overflow-hidden rounded-md border border-(--ui-stroke-secondary)", children: ConnectorsTab && typeof host11.getGateway === "function" ? /* @__PURE__ */ jsx14(
        "div",
        {
          className: "overflow-y-auto overscroll-contain",
          style: {
            minHeight: 220,
            maxHeight: 360
          },
          children: /* @__PURE__ */ jsx14(ConnectorsTab, { gateway: host11.getGateway(), profile: backendScope })
        }
      ) : mcpList.length === 0 ? /* @__PURE__ */ jsx14("div", { className: "px-1 py-2 text-center text-xs text-(--ui-text-tertiary)", children: b.tools.noMcpServers }) : /* @__PURE__ */ jsx14(
        "div",
        {
          className: "overflow-y-auto overscroll-contain",
          style: {
            maxHeight: 180
          },
          children: /* @__PURE__ */ jsx14("div", { className: "grid gap-1 p-2", children: mcpList.map((m) => /* @__PURE__ */ jsxs12("label", { className: "flex items-start gap-2 text-xs text-(--ui-text-secondary)", children: [
            /* @__PURE__ */ jsx14(Checkbox2, { checked: !!m.enabled, onCheckedChange: (value) => toggleMcp(m.name, Boolean(value)) }),
            /* @__PURE__ */ jsxs12("span", { className: "min-w-0", children: [
              /* @__PURE__ */ jsx14("span", { children: m.name }),
              m.description ? /* @__PURE__ */ jsx14("div", { className: "truncate text-[0.65rem] leading-4 text-(--ui-text-quaternary)", children: m.description }) : null
            ] })
          ] }, m.name)) })
        }
      ) })
    ),
    labeled(
      b.editor.editSoul,
      /* @__PURE__ */ jsx14(
        Textarea3,
        {
          className: "min-h-28 font-mono text-xs leading-5",
          onChange: (event) => setState((prev) => ({
            ...prev,
            dirtySoul: true,
            soul: event.target.value
          })),
          value: state.soul
        }
      )
    )
  ] });
}
function emptyAdvancedState() {
  return {
    loaded: false,
    provider: "",
    model: "",
    soul: "",
    skills: [],
    toolsets: [],
    mcp: [],
    dirtyModel: false,
    dirtySoul: false,
    dirtySkills: false,
    dirtyToolsets: false,
    dirtyMcp: false
  };
}
async function applyAdvancedConfig(bot, state) {
  const payload = {
    name: bot.name
  };
  const applied = {};
  if (state.dirtySoul) {
    payload.soul = ensureMessagingProtocol(state.soul, bot.name, $lastRoster5.get());
  }
  if (state.dirtyModel) {
    const model = state.model.trim();
    const provider = state.provider.trim();
    if (model && provider) {
      payload.model = model;
      payload.provider = provider;
    } else if (!model && !provider) {
      try {
        const result2 = await requestForBot4(bot, "cli.exec", {
          argv: ["--profile", bot.name, "config", "unset", "model"]
        });
        applied.model = result2?.blocked !== true && result2?.code === 0;
      } catch {
        applied.model = false;
      }
    } else {
      applied.model = false;
    }
  }
  if (state.dirtySkills) {
    payload.disabled_skills = state.skills.filter((s) => !s.enabled).map((s) => s.name);
  }
  if (state.dirtyToolsets) {
    const all = state.toolsets.length;
    const enabled = state.toolsets.filter((t) => t.enabled);
    payload.enabled_toolsets = enabled.length === all || enabled.length === 0 ? [] : enabled.map((t) => t.name);
  }
  if (state.dirtyMcp) {
    payload.enabled_mcp_servers = (state.mcp || []).filter((m) => m.enabled).map((m) => m.name);
  }
  if (Object.keys(payload).length === 1) {
    return {
      ok: Object.values(applied).every(Boolean),
      applied
    };
  }
  const result = await requestForBot4(bot, "profiles.configure", payload);
  const merged = {
    ...applied,
    ...result?.applied || {}
  };
  if (result?.confirm_required && payload.model && payload.provider) {
    delete merged.model;
    void surfaceModelSwitchConfirm({
      confirmMessage: result.confirm_message,
      failureMessage: botsText3().editor.modelSwitchFailed,
      finish: () => queryClient4.invalidateQueries({
        queryKey: ROSTER_KEY3
      }),
      model: payload.model,
      requestConfirmed: () => requestForBot4(bot, "profiles.configure", {
        name: bot.name,
        model: payload.model,
        provider: payload.provider,
        confirm_expensive_model: true
      })
    });
  }
  return {
    ...result,
    ok: Object.values(merged).every(Boolean),
    applied: merged
  };
}

// src/hermes-mirror/plugins/hermes-bots/edit-profile-dialog.tsx
import { botRosterMeta as botRosterMeta7, requestForBot as requestForBot5 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { jsx as jsx15, jsxs as jsxs13 } from "react/jsx-runtime";
function EditProfileDialog({ bot, open, onClose }) {
  const { t } = useI18n5();
  const b = useBots8();
  const metaAll = useValue7($botMeta7);
  const meta = bot ? botRosterMeta7(bot, metaAll) : null;
  const appearance = bot ? botAppearance6(bot.name, meta) : {
    shape: "circle",
    color: null
  };
  const [shape, setShape] = useState5(appearance.shape);
  const [color, setColor] = useState5(appearance.color);
  const [image, setImage] = useState5(appearance.image ?? null);
  const openingTitle = meta?.title || bot?.title || "";
  const opening = {
    shape: appearance.shape,
    color: appearance.color,
    image: appearance.image ?? null,
    title: openingTitle
  };
  const [opened, setOpened] = useState5(opening);
  const [title, setTitle] = useState5(openingTitle);
  const [description, setDescription] = useState5(bot?.description || "");
  const [busy, setBusy] = useState5(false);
  const [advanced, setAdvanced] = useState5(false);
  const [adv, setAdv] = useState5(emptyAdvancedState());
  const [seedKey, setSeedKey] = useState5(null);
  const currentKey = bot ? `${botSelectionKey4(bot)}:${open}` : null;
  if (currentKey !== seedKey) {
    setSeedKey(currentKey);
    if (bot && open) {
      setShape(appearance.shape);
      setColor(appearance.color);
      setImage(appearance.image ?? null);
      setTitle(openingTitle);
      setOpened(opening);
      setDescription(bot.description || "");
      setBusy(false);
      setAdvanced(false);
      setAdv(emptyAdvancedState());
    }
  }
  if (!bot) {
    return null;
  }
  const submit = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    let advancedFailed = false;
    const look = editedLook(opened, { shape, color, image, title });
    const persistence = look ? await saveBotMeta3(bot, look) : null;
    const lookFailed = persistence?.serverOutcome === "failed";
    if (lookFailed) {
      host12.notify({
        kind: "error",
        message: b.avatar.savedLocally
      });
    }
    if (persistence?.serverOutcome === "persisted") {
      queryClient5.invalidateQueries({
        queryKey: ROSTER_KEY4
      });
    }
    const desc = description.trim();
    if (desc !== (bot.description || "").trim()) {
      try {
        await requestForBot5(bot, "cli.exec", {
          argv: ["profile", "describe", bot.name, "--text", desc]
        });
        queryClient5.invalidateQueries({
          queryKey: ROSTER_KEY4
        });
      } catch (err) {
        host12.notifyError(err, b.avatar.savedLocallyDescriptionFailed);
      }
    }
    if (adv.loaded && (adv.dirtyModel || adv.dirtySoul || adv.dirtySkills || adv.dirtyToolsets || adv.dirtyMcp)) {
      try {
        const res = await applyAdvancedConfig(bot, adv);
        const failed = Object.entries(res?.applied || {}).filter(([, ok]) => !ok);
        if (failed.length) {
          advancedFailed = true;
          host12.notify({
            kind: "error",
            message: b.editor.sectionsFailed(failed.map(([k]) => k).join(", "))
          });
        }
      } catch (err) {
        advancedFailed = true;
        host12.notifyError(err, b.bot.advancedFailed);
      }
    }
    if (!advancedFailed && !lookFailed) {
      host12.notify({
        kind: "success",
        message: b.editor.updated(displayName7(bot, { title }))
      });
    }
    setBusy(false);
    onClose();
  };
  return /* @__PURE__ */ jsx15(Dialog2, { onOpenChange: (value) => !value && !busy && onClose(), open, children: /* @__PURE__ */ jsxs13(
    DialogContent2,
    {
      className: advanced ? "max-w-3xl" : "max-w-sm",
      style: advanced ? {
        resize: "both",
        overflow: "auto",
        minWidth: 420,
        minHeight: 360,
        maxWidth: "95vw",
        maxHeight: "90vh"
      } : void 0,
      children: [
        /* @__PURE__ */ jsxs13(DialogHeader2, { children: [
          /* @__PURE__ */ jsx15(DialogTitle2, { children: b.bot.editTitle }),
          /* @__PURE__ */ jsx15(DialogDescription2, { children: b.editor.editDescription(displayName7(bot, null), bot.name) })
        ] }),
        /* @__PURE__ */ jsxs13("div", { className: "grid gap-4", children: [
          /* @__PURE__ */ jsx15("div", { className: "flex justify-center py-1", children: /* @__PURE__ */ jsx15(AvatarEditorPreview, { color, image, name: bot.name, shape, size: 64 }) }),
          /* @__PURE__ */ jsx15(
            AvatarPicker,
            {
              color,
              generateSeed: {
                name: bot.name,
                title,
                description
              },
              image,
              onColor: setColor,
              onImage: setImage,
              onShape: setShape,
              shape
            }
          ),
          labeled(
            b.editor.title,
            /* @__PURE__ */ jsx15(
              Input4,
              {
                onChange: (event) => setTitle(event.target.value),
                placeholder: displayName7(bot, null),
                value: title
              }
            )
          ),
          labeled(
            b.editor.description,
            /* @__PURE__ */ jsx15(
              Textarea4,
              {
                className: "min-h-16",
                onChange: (event) => setDescription(event.target.value),
                placeholder: b.bot.helpPromptPlaceholder,
                value: description
              }
            )
          ),
          /* @__PURE__ */ jsxs13(
            Button8,
            {
              className: "flex items-center gap-1 text-xs font-medium text-(--ui-text-tertiary) hover:text-(--ui-text-secondary)",
              onClick: () => setAdvanced((v) => !v),
              size: "inline",
              variant: "text",
              children: [
                /* @__PURE__ */ jsx15(DisclosureCaret3, { open: advanced }),
                b.bot.advancedHint
              ]
            }
          ),
          advanced ? /* @__PURE__ */ jsx15("div", { className: "rounded-md border border-(--ui-stroke-secondary) p-3", children: /* @__PURE__ */ jsx15(AdvancedProfileConfig, { bot, setState: setAdv, state: adv }) }) : null
        ] }),
        /* @__PURE__ */ jsxs13(DialogFooter2, { children: [
          /* @__PURE__ */ jsx15(Button8, { disabled: busy, onClick: onClose, variant: "ghost", children: t.common.cancel }),
          /* @__PURE__ */ jsx15(Button8, { disabled: busy, onClick: submit, children: busy ? t.common.saving : t.common.save })
        ] })
      ]
    }
  ) });
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-dialogs.tsx
import { disbandGroupChat, openGroupChat } from "@host/hermes-mirror/plugins/hermes-bots/group-chat-view";
import { createBotSection, moveGroupChatsToSection as moveGroupChatsToSection2, renameBotSection } from "@host/hermes-mirror/plugins/hermes-bots/user-sections";
import { SectionNameDialog } from "@host/hermes-mirror/plugins/hermes-bots/user-sections-ui";
import { Fragment as Fragment4, jsx as jsx16, jsxs as jsxs14 } from "react/jsx-runtime";
function renderRosterDialogs({
  b,
  t,
  createOpen,
  setCreateOpen,
  groupCreateOpen,
  setGroupCreateOpen,
  editing,
  setEditing,
  deleting,
  setDeleting,
  deletingGroup,
  setDeletingGroup,
  grouping,
  setGrouping,
  sectionDialog,
  setSectionDialog,
  roster,
  activeSourceRoster,
  refetch
}) {
  return /* @__PURE__ */ jsxs14(Fragment4, { children: [
    /* @__PURE__ */ jsx16(
      CreateAgentDialog,
      {
        onClose: () => {
          setCreateOpen(false);
          void refetch();
        },
        onConfigureModel: setEditing,
        open: createOpen,
        roster: activeSourceRoster
      }
    ),
    /* @__PURE__ */ jsx16(
      CreateGroupChatDialog,
      {
        onClose: () => setGroupCreateOpen(false),
        onCreated: (group, origin) => openGroupChat(group, origin),
        open: groupCreateOpen,
        roster
      }
    ),
    /* @__PURE__ */ jsx16(
      SectionNameDialog,
      {
        initialName: sectionDialog?.mode === "rename" ? sectionDialog.name : "",
        mode: sectionDialog?.mode === "rename" ? "rename" : "create",
        onOpenChange: (open) => {
          if (!open) {
            setSectionDialog(null);
          }
        },
        onSubmit: (name) => {
          if (sectionDialog?.mode === "rename") {
            renameBotSection(sectionDialog.id, name, roster);
          } else {
            const section = createBotSection(name, sectionDialog?.bot ? [sectionDialog.bot] : []);
            if (section && sectionDialog?.group) {
              moveGroupChatsToSection2([sectionDialog.group], section.id);
            }
          }
        },
        open: Boolean(sectionDialog)
      }
    ),
    /* @__PURE__ */ jsx16(
      EditProfileDialog,
      {
        bot: editing,
        onClose: () => {
          setEditing(null);
          void refetch();
        },
        open: Boolean(editing)
      }
    ),
    grouping ? /* @__PURE__ */ jsx16(GroupDialog, { bot: grouping, onClose: () => setGrouping(null), onCreated: (group, origin) => openGroupChat(group, origin) }) : null,
    /* @__PURE__ */ jsx16(
      ConfirmDialog,
      {
        busyLabel: "Deleting\u2026",
        confirmLabel: t.common.delete,
        description: deleting ? /* @__PURE__ */ jsxs14("span", { children: [
          "This will permanently delete the bot ",
          /* @__PURE__ */ jsx16("span", { className: "font-medium text-foreground", children: deleting.name }),
          " and its associated Hermes profile at ",
          /* @__PURE__ */ jsx16("span", { className: "font-mono text-xs", children: deleting.path }),
          ". This cannot be undone."
        ] }) : null,
        destructive: true,
        doneLabel: "Deleted",
        onClose: () => setDeleting(null),
        onConfirm: async () => {
          if (!deleting) {
            return;
          }
          const name = deleting.name;
          await deleteBot(deleting);
          await refetch();
          host13.notify({
            kind: "success",
            message: `Deleted profile ${name}`
          });
        },
        open: Boolean(deleting),
        title: b.bot.deleteTitle
      }
    ),
    /* @__PURE__ */ jsx16(
      ConfirmDialog,
      {
        busyLabel: b.group.disbanding,
        confirmLabel: b.group.disbandAction,
        description: deletingGroup ? /* @__PURE__ */ jsxs14("span", { children: [
          b.group.disbandDescPrefix,
          /* @__PURE__ */ jsx16("span", { className: "font-medium text-foreground", children: deletingGroup.name }),
          b.group.disbandDescSuffix(deletingGroup.members.length)
        ] }) : null,
        destructive: true,
        doneLabel: b.group.disbandDone,
        onClose: () => setDeletingGroup(null),
        onConfirm: async () => {
          if (!deletingGroup) {
            return;
          }
          await disbandGroupChat(deletingGroup.name, deletingGroup.members);
          host13.notify({
            kind: "success",
            message: b.group.disbanded(deletingGroup.name)
          });
        },
        open: Boolean(deletingGroup),
        title: b.group.disbandTitle
      }
    )
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-groups.tsx
import { Button as Button9, Codicon as Codicon8, Tip as Tip7 } from "@hermes/plugin-sdk";
import { $botMeta as $botMeta8 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { $groupChats as $groupChats7, updateGroupChat as updateGroupChat4 } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { groupChatNames as groupChatNames2, groupLastActivity as groupLastActivity3 } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/group-turns.ts
import { APPROVAL_RESPOND_TIMEOUT_MS, host as host15, randomUuid } from "@hermes/plugin-sdk";
import { noteBotAttention as noteBotAttention2 } from "@host/hermes-mirror/plugins/hermes-bots/data";

// src/hermes-mirror/plugins/hermes-bots/group-activity.ts
import { atom as atom6 } from "@hermes/plugin-sdk";
import { $groupChats as $groupChats4, groupSpeakerLabel } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { botsText as botsText4 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
var $groupActivity = atom6({});

// src/hermes-mirror/plugins/hermes-bots/group-turns.ts
import { $groupChats as $groupChats6, $groupClarify, appendGroupChatEntry as appendGroupChatEntry2, updateGroupChat as updateGroupChat3 } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";

// src/hermes-mirror/plugins/hermes-bots/group-external-writes.ts
import { $groupChats as $groupChats5, appendGroupChatEntry, updateGroupChat as updateGroupChat2 } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { groupMemberKey as groupMemberKey2, groupSessionKey, groupSessionMemberKey, groupSessionThread } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/group-round-prompt.ts
import { botMentionTag } from "@host/hermes-mirror/plugins/hermes-bots/data";
import {
  compactGroupChatSyncText,
  GROUP_CHAT_HISTORY_CHARS,
  GROUP_CHAT_HISTORY_LIMIT,
  GROUP_CHAT_HISTORY_LINE_CHARS,
  groupSpeakerLabel as groupSpeakerLabel2,
  groupThreadOf
} from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { groupMemberKey } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";
var GROUP_ADDRESSED_NUDGE_SUFFIX = [
  "",
  'You just replied "(pass)", but the user explicitly addressed YOU in this turn (@you or @everyone).',
  "A direct address cannot be passed on. Reply now with ONE message: your answer, your result, or an explicit statement that you cannot answer and why."
].join("\n");

// src/hermes-mirror/plugins/hermes-bots/group-external-writes.ts
import { requestForBot as requestForBot6 } from "@host/hermes-mirror/plugins/hermes-bots/routing";

// src/hermes-mirror/plugins/hermes-bots/group-turns.ts
import {
  followGroupChat,
  groupMemberAuthor,
  groupMemberKey as groupMemberKey3,
  groupSessionKey as groupSessionKey2,
  groupSessionOwner,
  hasThreadScopedGroupSession
} from "@host/hermes-mirror/plugins/hermes-bots/group-membership";

// src/hermes-mirror/plugins/hermes-bots/route-lease.ts
import { host as host14 } from "@hermes/plugin-sdk";

// src/hermes-mirror/plugins/hermes-bots/group-turns.ts
import { botConnectionRoute as botConnectionRoute3, requestForBot as requestForBot7 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
var GROUP_TURN_HARD_CAP_MS = 180 * 6e4;
function groupHasPendingClarify(clarifies, group) {
  return Object.values(clarifies).some((entry) => entry?.group === group);
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-groups.tsx
import { jsx as jsx17, jsxs as jsxs15 } from "react/jsx-runtime";
function RosterGroupRowView({
  b,
  groupClarify,
  groupNeedsYou,
  groupRooms,
  sortedGroupRows,
  ...rowProps
}) {
  const moveRoom = (name, delta) => {
    const current = $groupChats7.get();
    if (current[name]?.roomId !== groupRooms[name]?.roomId || current[name]?.tombstone) {
      return;
    }
    const rows = groupChatNames2($botMeta8.get(), current).map((name2) => ({
      kind: "group",
      name: name2,
      pinned: Boolean(current[name2]?.pinned),
      activity: groupLastActivity3(current[name2])
    }));
    const order = reorderGroupRows(
      sortGroupRosterRows(rows, current),
      name,
      delta,
      sortedGroupRows.map((row) => row.name)
    );
    order?.forEach((name2, rosterOrder) => {
      updateGroupChat4(name2, (room) => ({ ...room, rosterOrder }), { sync: false });
    });
  };
  return /* @__PURE__ */ jsxs15("div", { className: "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center", children: [
    /* @__PURE__ */ jsx17(
      GroupRow,
      {
        ...rowProps,
        needsYou: Boolean(groupNeedsYou[rowProps.group]) || groupHasPendingClarify(groupClarify, rowProps.group)
      }
    ),
    /* @__PURE__ */ jsx17("div", { className: "flex flex-col", children: [-1, 1].map((delta) => /* @__PURE__ */ jsx17(Tip7, { label: delta === -1 ? b.sections.moveUp : b.sections.moveDown, children: /* @__PURE__ */ jsx17(
      Button9,
      {
        "aria-label": `${rowProps.group}: ${delta === -1 ? b.sections.moveUp : b.sections.moveDown}`,
        disabled: !reorderGroupRows(sortedGroupRows, rowProps.group, delta),
        onClick: () => moveRoom(rowProps.group, delta),
        size: "icon-xs",
        variant: "ghost",
        children: /* @__PURE__ */ jsx17(Codicon8, { name: delta === -1 ? "chevron-up" : "chevron-down" })
      }
    ) }, delta)) })
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-lifecycle.ts
import { atom as atom7, host as host16 } from "@hermes/plugin-sdk";
import { useEffect } from "react";
import { $lastRoster as $lastRoster6 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { displayName as displayName8 } from "@host/hermes-mirror/plugins/hermes-bots/labels";
import { trackInboundActivity } from "@host/hermes-mirror/plugins/hermes-bots/roster-actions";
import { botRosterMeta as botRosterMeta8, botWorkspaceOwnerKey as botWorkspaceOwnerKey3 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
var $lastSources = atom7([]);
function publishRosterSnapshot({
  data,
  roster,
  allMeta,
  activeSourceRoster
}) {
  $lastRoster6.set(roster.filter((row) => !row?.ghost));
  roster.forEach((bot) => {
    host16.setWorkspaceOwnerLabel?.(botWorkspaceOwnerKey3(bot), displayName8(bot, botRosterMeta8(bot, allMeta)));
  });
  if (Array.isArray(data?.sources)) {
    $lastSources.set(data.sources);
  }
  pullServerAvatars(activeSourceRoster);
  trackInboundActivity(roster);
  backfillMessagingProtocol(activeSourceRoster);
}
function usePublishRosterSnapshot({ data, live, roster, allMeta, activeSourceRoster }) {
  useEffect(() => {
    if (!live) {
      return;
    }
    publishRosterSnapshot({ data, roster, allMeta, activeSourceRoster });
  }, [live, data?.sources]);
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-sections.tsx
import { host as host17 } from "@hermes/plugin-sdk";
import { botRosterKey as botRosterKey8 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import {
  deleteBotSection,
  GROUP_DRAG_PREFIX,
  groupDragKey as groupDragKey2,
  groupRowsBySection,
  moveBotSection,
  moveBotsToSection as moveBotsToSection2,
  moveGroupChatsToSection as moveGroupChatsToSection3,
  UNASSIGNED_SECTION_KEY
} from "@host/hermes-mirror/plugins/hermes-bots/user-sections";
import { SectionDropZone, UserSectionHeader } from "@host/hermes-mirror/plugins/hermes-bots/user-sections-ui";
import { jsx as jsx18, jsxs as jsxs16 } from "react/jsx-runtime";
function rosterSectionRenderers({
  b,
  userSections,
  roster,
  allMeta,
  groupRooms,
  dragging,
  rosterSectionCollapsed,
  toggleRosterSection,
  setSectionDialog,
  renderBotRow,
  renderGroupRow,
  sortedGroupRows
}) {
  const removeSection = (id) => {
    const name = userSections.find((section) => section.id === id)?.name || "";
    const { members, undo } = deleteBotSection(id, roster);
    host17.notify({
      action: { label: b.sections.undo, onClick: undo },
      durationMs: 8e3,
      kind: "info",
      message: b.sections.deleted(name, members.length)
    });
  };
  const renderUserSections = (rows, keyPrefix = "") => {
    if (!userSections.length) {
      return rows.map((row) => row.kind === "group" ? renderGroupRow(row) : renderBotRow(row.bot, keyPrefix));
    }
    const nested = Boolean(keyPrefix);
    const blocks = groupRowsBySection(rows, userSections, allMeta, groupRooms);
    return blocks.filter((block) => block.rows.length || block.id && (!nested || dragging)).map((block) => {
      const key = `${keyPrefix}${block.id ? `user-section:${block.id}` : UNASSIGNED_SECTION_KEY}`;
      const collapsed = rosterSectionCollapsed(key);
      const order = userSections.findIndex((section) => section.id === block.id);
      return /* @__PURE__ */ jsxs16(
        SectionDropZone,
        {
          isSource: Boolean(dragging) && block.rows.some(
            (row) => row.kind === "group" ? groupDragKey2(row.name) === dragging : botRosterKey8(row.bot) === dragging
          ),
          nested,
          onDropBot: (rosterKey) => {
            if (rosterKey.startsWith(GROUP_DRAG_PREFIX)) {
              moveGroupChatsToSection3([rosterKey.slice(GROUP_DRAG_PREFIX.length)], block.id);
              return;
            }
            const bot = roster.find((row) => botRosterKey8(row) === rosterKey);
            if (bot) {
              void moveBotsToSection2([bot], block.id);
            }
          },
          children: [
            /* @__PURE__ */ jsx18(
              UserSectionHeader,
              {
                canMoveDown: order >= 0 && order < userSections.length - 1,
                canMoveUp: order > 0,
                collapsed,
                count: block.rows.length,
                id: block.id,
                name: block.name,
                onDelete: () => block.id && removeSection(block.id),
                onMove: (delta) => block.id && moveBotSection(block.id, delta),
                onRename: () => block.id && setSectionDialog({ id: block.id, mode: "rename", name: block.name }),
                onToggle: () => toggleRosterSection(key)
              }
            ),
            collapsed ? null : block.rows.length ? /* @__PURE__ */ jsx18("div", { className: "grid min-w-0 gap-0.5", children: block.rows.map(
              (row) => row.kind === "group" ? renderGroupRow(row) : renderBotRow(row.bot, `${key}:`)
            ) }) : (
              // Empty section: a quiet dashed slot that says what it is for,
              // and doubles as a roomy drop target.
              /* @__PURE__ */ jsx18("div", { className: "mx-1 mb-1 rounded-md border border-dashed border-(--ui-stroke-secondary) px-2 py-2 text-center text-[0.6875rem] text-(--ui-text-quaternary)", children: b.sections.emptyHint })
            )
          ]
        },
        key
      );
    });
  };
  const renderGatewaySection = (section) => {
    const sectionId = `gateway:${section.id}`;
    const collapsed = rosterSectionCollapsed(sectionId);
    return /* @__PURE__ */ jsxs16("div", { className: "min-w-0", children: [
      /* @__PURE__ */ jsx18(
        GatewaySectionHeading,
        {
          collapsed,
          count: section.rows.length,
          onToggle: () => toggleRosterSection(sectionId),
          option: section.option
        }
      ),
      collapsed ? null : /* @__PURE__ */ jsx18("div", { className: "grid min-w-0 gap-0.5", children: renderUserSections(section.rows, `${section.id}:`) })
    ] }, sectionId);
  };
  const renderGroupChatSection = () => {
    const sectionId = "group-chats";
    const collapsed = rosterSectionCollapsed(sectionId);
    return /* @__PURE__ */ jsxs16("div", { className: "min-w-0", children: [
      /* @__PURE__ */ jsx18(
        RosterSectionHeader,
        {
          collapsed,
          count: sortedGroupRows.length,
          icon: "organization",
          label: b.roster.groupChats,
          onToggle: () => toggleRosterSection(sectionId),
          tip: b.group.globalCount(sortedGroupRows.length)
        }
      ),
      collapsed ? null : /* @__PURE__ */ jsx18("div", { className: "grid min-w-0 gap-0.5", children: renderUserSections(sortedGroupRows, "groups:") })
    ] }, sectionId);
  };
  const renderHiddenGatewaySection = (section) => /* @__PURE__ */ jsxs16("div", { className: "min-w-0", children: [
    /* @__PURE__ */ jsxs16("div", { className: "flex min-w-0 items-center gap-1.5 px-2 py-1 text-[0.625rem] font-semibold uppercase tracking-wider text-(--ui-text-quaternary)", children: [
      /* @__PURE__ */ jsx18(GatewayKindGlyph, { kind: section.option?.kind }),
      /* @__PURE__ */ jsx18("span", { className: "min-w-0 flex-1 truncate", children: section.option?.label || section.option?.connectionId || b.roster.currentGateway }),
      /* @__PURE__ */ jsx18("span", { className: "shrink-0 font-normal tabular-nums", children: section.rows.length })
    ] }),
    section.rows.map((row) => renderBotRow(row.bot, `hidden:${section.id}:`))
  ] }, `hidden-gateway:${section.id}`);
  return { renderUserSections, renderGatewaySection, renderGroupChatSection, renderHiddenGatewaySection };
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane-toolbar.tsx
import {
  Button as Button10,
  cn as cn6,
  Codicon as Codicon9,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchField,
  Tip as Tip8
} from "@hermes/plugin-sdk";
import { connectionName, groupSelectionElsewhere, seatableGroupBots, useGroupCapability } from "@host/hermes-mirror/plugins/hermes-bots/canonical-group-capabilities";
import { botSourceStatus as botSourceStatus3 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { setActivityToasts } from "@host/hermes-mirror/plugins/hermes-bots/roster-actions";
import { Fragment as Fragment5, jsx as jsx19, jsxs as jsxs17 } from "react/jsx-runtime";
function NewGroupChatItem({ elsewhereNote, label, onSelect, roster }) {
  const { connectionId, mode, seatable } = useGroupCapability(true);
  const seatableBots = seatableGroupBots(roster, { connectionId, mode, seatable });
  const elsewhere = mode === "canonical" && groupSelectionElsewhere(seatableBots, connectionId);
  return /* @__PURE__ */ jsxs17(DropdownMenuItem, { disabled: seatableBots.length < 2 || elsewhere, onSelect, children: [
    /* @__PURE__ */ jsx19(Codicon9, { className: "mr-1.5", name: "organization" }),
    elsewhere ? /* @__PURE__ */ jsxs17("span", { className: "grid gap-0.5", children: [
      /* @__PURE__ */ jsx19("span", { children: label }),
      /* @__PURE__ */ jsx19("span", { className: "text-xs text-(--ui-text-secondary)", role: "note", children: elsewhereNote(connectionName(seatableBots[0])) })
    ] }) : label
  ] });
}
function renderRosterToolbar({
  b,
  activityToasts,
  activeSourceRoster,
  roster,
  setCreateOpen,
  setGroupCreateOpen,
  setSectionDialog,
  showRosterTools,
  showRosterSearch,
  showRosterFilters,
  query,
  setQuery,
  activeFilterCount,
  gatewayOptions,
  rowKindFilter,
  setRowKindFilter,
  activityFilter,
  setActivityFilter,
  gatewayFilter,
  setGatewayFilter
}) {
  return /* @__PURE__ */ jsxs17(Fragment5, { children: [
    /* @__PURE__ */ jsxs17("div", { className: "flex items-center justify-between gap-2 px-2.5 pt-2.5 pb-1.5", children: [
      /* @__PURE__ */ jsx19("span", { className: "text-[0.6875rem] font-semibold uppercase tracking-wider text-(--ui-text-quaternary)", children: b.roster.title }),
      /* @__PURE__ */ jsxs17("div", { className: "flex items-center gap-0.5", children: [
        /* @__PURE__ */ jsx19(
          Tip8,
          {
            label: activityToasts ? b.roster.toastsOn : b.roster.toastsOff,
            children: /* @__PURE__ */ jsx19(
              Button10,
              {
                className: "rounded-md text-(--ui-text-tertiary) hover:text-foreground",
                onClick: () => setActivityToasts(!activityToasts),
                size: "icon-xs",
                variant: "ghost",
                children: /* @__PURE__ */ jsx19(Codicon9, { name: activityToasts ? "bell" : "bell-slash" })
              }
            )
          }
        ),
        /* @__PURE__ */ jsxs17(DropdownMenu, { children: [
          /* @__PURE__ */ jsx19(Tip8, { label: b.roster.newMenu, children: /* @__PURE__ */ jsx19(DropdownMenuTrigger, { asChild: true, children: /* @__PURE__ */ jsx19(
            Button10,
            {
              "aria-label": b.roster.newBotOrGroup,
              className: "rounded-md text-(--ui-text-tertiary) hover:text-foreground",
              size: "icon-xs",
              variant: "ghost",
              children: /* @__PURE__ */ jsx19(Codicon9, { name: "add" })
            }
          ) }) }),
          /* @__PURE__ */ jsxs17(DropdownMenuContent, { align: "end", children: [
            /* @__PURE__ */ jsxs17(DropdownMenuItem, { onSelect: () => setCreateOpen(true), children: [
              /* @__PURE__ */ jsx19(Codicon9, { className: "mr-1.5", name: "hubot" }),
              b.bot.newTitle
            ] }),
            /* @__PURE__ */ jsx19(
              NewGroupChatItem,
              {
                elsewhereNote: b.crossGateway.selectionElsewhere,
                label: b.group.newTitle,
                onSelect: () => setGroupCreateOpen(true),
                roster
              }
            ),
            /* @__PURE__ */ jsx19(DropdownMenuSeparator, {}),
            /* @__PURE__ */ jsxs17(DropdownMenuItem, { onSelect: () => setSectionDialog({ mode: "create" }), children: [
              /* @__PURE__ */ jsx19(Codicon9, { className: "mr-1.5", name: "new-folder" }),
              b.sections.newSection
            ] })
          ] })
        ] })
      ] })
    ] }),
    showRosterTools ? /* @__PURE__ */ jsxs17("div", { className: "flex min-w-0 items-center gap-1 px-2.5 pb-1.5", children: [
      showRosterSearch ? /* @__PURE__ */ jsx19(
        SearchField,
        {
          "aria-label": b.roster.search,
          containerClassName: cn6("min-w-0 flex-1", query ? "opacity-100!" : "opacity-50 focus-within:opacity-100"),
          inputClassName: "w-full text-[0.75rem] placeholder:text-(--ui-text-tertiary)",
          onChange: setQuery,
          placeholder: b.roster.searchPlaceholder,
          value: query
        },
        "roster-search"
      ) : /* @__PURE__ */ jsx19("span", { className: "min-w-0 flex-1" }, "roster-search-spacer"),
      showRosterFilters ? /* @__PURE__ */ jsxs17(DropdownMenu, { children: [
        /* @__PURE__ */ jsx19(Tip8, { label: activeFilterCount ? b.roster.filtersActive(activeFilterCount) : b.roster.filter, children: /* @__PURE__ */ jsx19(DropdownMenuTrigger, { asChild: true, children: /* @__PURE__ */ jsx19(
          Button10,
          {
            "aria-label": activeFilterCount ? b.roster.filtersActive(activeFilterCount) : b.roster.filter,
            className: cn6(
              "size-7 shrink-0 rounded-md text-(--ui-text-tertiary) hover:text-foreground",
              activeFilterCount && "text-(--ui-accent)"
            ),
            size: "icon-xs",
            variant: "ghost",
            children: /* @__PURE__ */ jsx19(Codicon9, { name: "list-filter" })
          }
        ) }) }),
        /* @__PURE__ */ jsxs17(DropdownMenuContent, { align: "end", children: [
          [
            ["all", b.roster.botsAndGroups],
            ["bots", b.roster.botsOnly],
            ["groups", b.roster.groupsOnly]
          ].map(([value, label]) => /* @__PURE__ */ jsxs17(DropdownMenuItem, { onSelect: () => setRowKindFilter(value), children: [
            /* @__PURE__ */ jsx19("span", { className: "min-w-0 flex-1", children: label }),
            rowKindFilter === value ? /* @__PURE__ */ jsx19(Codicon9, { name: "check" }) : null
          ] }, `kind:${value}`)),
          /* @__PURE__ */ jsx19(DropdownMenuSeparator, {}),
          [
            ["all", b.roster.anyActivity],
            ["active", b.roster.activeNow],
            ["recent", b.roster.recentlyActive],
            ["older", b.roster.older]
          ].map(([value, label]) => /* @__PURE__ */ jsxs17(DropdownMenuItem, { onSelect: () => setActivityFilter(value), children: [
            /* @__PURE__ */ jsx19("span", { className: "min-w-0 flex-1", children: label }),
            activityFilter === value ? /* @__PURE__ */ jsx19(Codicon9, { name: "check" }) : null
          ] }, `activity:${value}`)),
          gatewayOptions.length > 1 ? /* @__PURE__ */ jsx19(DropdownMenuSeparator, {}) : null,
          gatewayOptions.length > 1 ? /* @__PURE__ */ jsxs17(DropdownMenuItem, { onSelect: () => setGatewayFilter("all"), children: [
            /* @__PURE__ */ jsx19(Codicon9, { className: "mr-1.5", name: "globe" }),
            /* @__PURE__ */ jsx19("span", { className: "min-w-0 flex-1", children: b.roster.allGateways }),
            gatewayFilter === "all" ? /* @__PURE__ */ jsx19(Codicon9, { name: "check" }) : null
          ] }) : null,
          gatewayOptions.length > 1 ? gatewayOptions.map((option) => {
            const status = botSourceStatus3({
              sourceError: option.error,
              sourceReachable: option.reachable
            });
            return /* @__PURE__ */ jsxs17(
              DropdownMenuItem,
              {
                onSelect: () => setGatewayFilter(option.connectionId),
                children: [
                  /* @__PURE__ */ jsx19(
                    GatewayKindGlyph,
                    {
                      className: cn6("mr-1.5", !status.available && "text-amber-600 dark:text-amber-300"),
                      kind: option.kind
                    }
                  ),
                  /* @__PURE__ */ jsx19("span", { className: "min-w-0 flex-1 truncate", children: option.label || option.connectionId }),
                  /* @__PURE__ */ jsx19("span", { className: "text-[0.625rem] tabular-nums text-(--ui-text-quaternary)", children: option.count }),
                  gatewayFilter === option.connectionId ? /* @__PURE__ */ jsx19(Codicon9, { name: "check" }) : null
                ]
              },
              option.connectionId
            );
          }) : [],
          activeFilterCount ? /* @__PURE__ */ jsx19(DropdownMenuSeparator, {}) : null,
          activeFilterCount ? /* @__PURE__ */ jsx19(
            DropdownMenuItem,
            {
              onSelect: () => {
                setRowKindFilter("all");
                setActivityFilter("all");
                setGatewayFilter("all");
              },
              children: b.roster.clearFilters
            }
          ) : null
        ] })
      ] }, "roster-filters") : null
    ] }) : null
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/roster-pane.tsx
import { botWorkspaceOwnerKey as botWorkspaceOwnerKey4, setBotsWorkspaceOwner as setBotsWorkspaceOwner2 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import {
  $botSections as $botSections2,
  $draggingBot as $draggingBot2,
  adoptBotSectionsFromMeta,
  backfillBotSectionNames
} from "@host/hermes-mirror/plugins/hermes-bots/user-sections";
import { useEscapeCancelsBotDrag } from "@host/hermes-mirror/plugins/hermes-bots/user-sections-ui";
import { jsx as jsx20, jsxs as jsxs18 } from "react/jsx-runtime";
function selectedRosterBot(roster, key) {
  return (Array.isArray(roster) ? roster : []).find((bot) => botRosterKey9(bot) === key) || null;
}
function ghostRosterOwner(key, sources) {
  const { connectionId, name } = parseRosterKey(key);
  if (!name) {
    return null;
  }
  const list = Array.isArray(sources) ? sources : [];
  const source = sourceByConnection(list).get(connectionId);
  if (source ? source.reachable === true : list.length > 0) {
    return null;
  }
  return {
    name,
    connectionId,
    ghost: true,
    remoteSource: connectionId !== "local",
    connectionKind: source?.kind,
    connectionLabel: source?.label,
    sourceError: source?.error || null,
    sourceMissing: false,
    sourceReachable: false
  };
}
function rosterWithSelectedOwner(roster, sources, key) {
  const rows = Array.isArray(roster) ? roster : [];
  if (!key || selectedRosterBot(rows, key)) {
    return rows;
  }
  const ghost = ghostRosterOwner(key, sources);
  return ghost ? [...rows, ghost] : rows;
}
function reconcileRosterSelection(roster, sources, metaByName) {
  if (!$rosterHydrated.get() || !$selectedRosterHydrated.get()) {
    return;
  }
  const key = $selectedRosterKey2.get();
  if (key) {
    if (selectedRosterBot(roster, key) || ghostRosterOwner(key, sources)) {
      return;
    }
    clearSelectedRosterKey(key);
  }
  const first = (Array.isArray(roster) ? roster : []).find(
    (bot) => !isBotHidden3(bot, metaByName) && botSourceStatus4(annotateBotSource(bot, sources)).available
  );
  if (first) {
    saveSelectedRosterBot2(first);
  }
}
function sessionOwnsWorkspace() {
  const focused = host18.state?.focusedStoredSessionId?.get?.();
  if (focused !== void 0) {
    return Boolean(focused);
  }
  const active = host18.state?.activeSessionId?.get?.();
  return active === void 0 ? $botChatFocused2.get() : Boolean(active);
}
function botChatOwnsWorkspace() {
  return $botsPaneVisible.get() && !$groupChatWorkspace3.get() && Boolean($openBotChat2.get() || sessionOwnsWorkspace());
}
function releaseStaleOpenBotChat(focusedStoredId2) {
  const open = $openBotChat2.get();
  if (!open) {
    return;
  }
  const focused = focusedStoredId2 === null || focusedStoredId2 === void 0 ? "" : String(focusedStoredId2);
  const owned = [open.openedSessionId, open.openedRegistryId].filter(Boolean);
  const stale = owned.length ? !owned.includes(focused) : Boolean(focused);
  if (stale) {
    $openBotChat2.set(null);
  }
}
function useReconcileRosterOwner(data, error, selectionHydrated, roster, sourceSnapshot, allMeta) {
  useEffect2(() => {
    if (!data && !error) {
      return;
    }
    $rosterHydrated.set(true);
    if (selectionHydrated) {
      reconcileRosterSelection(roster, sourceSnapshot, allMeta);
      const selected = selectedRosterBot(roster, $selectedRosterKey2.get());
      if ($botsPaneVisible.get() && !$groupChatWorkspace3.get() && selected) {
        setBotsWorkspaceOwner2(botWorkspaceOwnerKey4(selected), selected);
      }
    }
  }, [data, error, selectionHydrated, roster, sourceSnapshot, allMeta]);
}
function BotsPane() {
  const { t } = useI18n6();
  const b = useBots9();
  const { data, error, isLoading, refetch } = useRoster();
  const gatewayState = useValue8(host18.state.gateway);
  const gatewayUp = gatewayState === "open";
  const turnBusy = useTurnBusy();
  const workingOwner = focusedRosterOwner5(useValue8($focusedBotOwner5));
  const activeConnectionId = host18.state.connectionId?.get?.() || "local";
  const [createOpen, setCreateOpen] = useState6(false);
  const [groupCreateOpen, setGroupCreateOpen] = useState6(false);
  const [editing, setEditing] = useState6(null);
  const [deleting, setDeleting] = useState6(null);
  const [deletingGroup, setDeletingGroup] = useState6(null);
  const userSections = useValue8($botSections2);
  const dragging = useValue8($draggingBot2);
  useEscapeCancelsBotDrag();
  const [sectionDialog, setSectionDialog] = useState6(null);
  const [grouping, setGrouping] = useState6(null);
  const [query, setQuery] = useState6("");
  const [rowKindFilter, setRowKindFilter] = useState6("all");
  const [activityFilter, setActivityFilter] = useState6("all");
  const [gatewayFilter, setGatewayFilter] = useState6("all");
  const [collapsedRosterSections, setCollapsedRosterSections] = useState6(() => /* @__PURE__ */ new Set());
  const hiddenSectionRef = useRef3(null);
  const activityToasts = useValue8($activityToasts);
  const groupChatName = useValue8($groupChatWorkspace3);
  useValue8($groupMainTabsRev);
  const groupNeedsYou = useValue8($groupNeedsYou);
  const groupClarify = useValue8($groupClarify2);
  const groupRooms = useValue8($groupChats8);
  const gatewayRooms = useGatewayGroupRooms();
  const gatewayRoomLive = useValue8($canonicalRoomLive);
  const rememberedSources = useValue8($lastSources);
  const rosterHydrated = useValue8($rosterHydrated);
  const selectionHydrated = useValue8($selectedRosterHydrated);
  const selectedRosterKey = useValue8($selectedRosterKey2);
  useEffect2(() => {
    if (gatewayUp) {
      void refetch();
    }
  }, [gatewayUp, refetch]);
  const allMeta = useValue8($botMeta9);
  const live = Array.isArray(data?.profiles) ? data.profiles : null;
  const source = live ?? (error ? $lastRoster7.get() : []);
  const sourceSnapshot = Array.isArray(data?.sources) ? data.sources : rememberedSources;
  const sourceWithSelectedOwner = selectionHydrated && rosterHydrated ? rosterWithSelectedOwner(source, sourceSnapshot, selectedRosterKey) : source;
  const { roster, activityOf, isPinned } = sortRosterBots(sourceWithSelectedOwner, allMeta);
  useEffect2(() => {
    adoptBotSectionsFromMeta(roster, allMeta);
    backfillBotSectionNames(roster, allMeta);
  }, [roster, allMeta]);
  const initialRosterLoading = !data && !error && roster.length === 0;
  const groupKeys = useValue8($activeGroupMemberKeys);
  const activeRosterKeys = new Set(
    activeBots(roster, workingOwner, turnBusy, Date.now(), activeConnectionId, groupKeys).map(botRosterKey9)
  );
  const gatewayOptions = rosterGatewayOptions(sourceSnapshot, roster);
  const selectedGateway = gatewayOptions.find((option) => option.connectionId === gatewayFilter);
  const gatewayFilterExists = gatewayFilter === "all" || Boolean(selectedGateway);
  useEffect2(() => {
    if (!gatewayFilterExists) {
      setGatewayFilter("all");
    }
  }, [gatewayFilterExists]);
  const hiddenExpanded = useValue8($showHiddenBots2);
  const {
    activeSourceRoster,
    hiddenBots,
    visibleRoster,
    filteredHiddenBots,
    groupNames,
    rosterRows,
    sortedGroupRows,
    gatewaySections,
    showGatewaySections
  } = deriveRosterRows({
    roster,
    allMeta,
    gatewayFilter,
    query,
    activityFilter,
    rowKindFilter,
    groupRooms,
    gatewayRooms,
    gatewayRoomLive,
    activeRosterKeys,
    gatewayOptions,
    activityOf,
    isPinned
  });
  const {
    activeFilterCount,
    hasRosterConstraint,
    matchingHiddenBots,
    showHiddenSection,
    showHiddenRows,
    allBotsHidden,
    showRosterSearch,
    showRosterFilters,
    showRosterTools,
    hiddenGatewaySections
  } = deriveRosterPresentation({
    rowKindFilter,
    activityFilter,
    gatewayFilter,
    query,
    filteredHiddenBots,
    hiddenBots,
    hiddenExpanded,
    roster,
    groupNames,
    visibleRoster,
    gatewayOptions
  });
  const rosterSectionCollapsed = (id) => !hasRosterConstraint && collapsedRosterSections.has(id);
  const toggleRosterSection = (id) => {
    setCollapsedRosterSections((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };
  useEffect2(() => {
    if (!hiddenExpanded || hasRosterConstraint) {
      return;
    }
    const frame = requestAnimationFrame(
      () => hiddenSectionRef.current?.scrollIntoView({
        block: "nearest"
      })
    );
    return () => cancelAnimationFrame(frame);
  }, [hiddenExpanded, hasRosterConstraint]);
  usePublishRosterSnapshot({ data, live, roster, allMeta, activeSourceRoster });
  useReconcileRosterOwner(data, error, selectionHydrated, roster, sourceSnapshot, allMeta);
  const staleNotice = error && !live && (roster.length || gatewayRooms.length) ? "Roster refresh failed \u2014 showing the last good list." + (gatewayUp ? "" : " Waiting for the gateway to reconnect\u2026") : null;
  const groupChatMembers = groupChatName ? groupChatMemberBots2(groupChatName, roster, allMeta) : [];
  if (shouldRenderGroupChatInPane(groupChatName) && groupChatMembers.length) {
    return /* @__PURE__ */ jsx20(GroupChatWorkspace, { group: groupChatName, members: groupChatMembers, origin: groupOpenOrigin(groupChatName) });
  }
  const renderBotRow = (bot, keyPrefix = "") => /* @__PURE__ */ jsx20(
    BotRow,
    {
      bot,
      onDelete: setDeleting,
      onEdit: setEditing,
      onGroup: setGrouping,
      onNewSection: (target) => setSectionDialog({ bot: target, mode: "create" }),
      showHandle: botNeedsHandleLabel(bot, roster, allMeta)
    },
    `${keyPrefix}${botRosterKey9(bot)}`
  );
  const desktopGroupRows = sortedGroupRows.filter((row) => !row.gateway);
  const renderGroupRow = ({ gateway, ...row }) => gateway ? /* @__PURE__ */ jsx20(
    CanonicalGroupRow,
    {
      active: groupChatName === gateway.key,
      onOpen: () => openGroupChat2(bindGatewayGroupRoom(gateway), "key"),
      room: gateway
    },
    gateway.key
  ) : /* @__PURE__ */ jsx20(
    RosterGroupRowView,
    {
      active: groupChatName === row.name,
      b,
      group: row.name,
      groupClarify,
      groupNeedsYou,
      groupRooms,
      members: row.members,
      onDisband: setDeletingGroup,
      onNewSection: (target) => setSectionDialog({ group: target, mode: "create" }),
      onOpen: (group) => openGroupChat2(group, "name"),
      sortedGroupRows: desktopGroupRows
    },
    `group:${row.name}`
  );
  const { renderUserSections, renderGatewaySection, renderGroupChatSection, renderHiddenGatewaySection } = rosterSectionRenderers({
    b,
    userSections,
    roster,
    allMeta,
    groupRooms,
    dragging,
    rosterSectionCollapsed,
    toggleRosterSection,
    setSectionDialog,
    renderBotRow,
    renderGroupRow,
    sortedGroupRows
  });
  return /* @__PURE__ */ jsxs18("div", { className: "flex h-full flex-col", children: [
    renderRosterToolbar({
      b,
      activityToasts,
      activeSourceRoster,
      roster,
      setCreateOpen,
      setGroupCreateOpen,
      setSectionDialog,
      showRosterTools,
      showRosterSearch,
      showRosterFilters,
      query,
      setQuery,
      activeFilterCount,
      gatewayOptions,
      rowKindFilter,
      setRowKindFilter,
      activityFilter,
      setActivityFilter,
      gatewayFilter,
      setGatewayFilter
    }),
    renderRosterContent({
      b,
      staleNotice,
      isLoading,
      initialRosterLoading,
      listedCount: roster.length + gatewayRooms.length,
      error,
      gatewayUp,
      refetch,
      allBotsHidden,
      hiddenExpanded,
      rosterRows,
      matchingHiddenBots,
      query,
      selectedGateway,
      showGatewaySections,
      sortedGroupRows,
      gatewaySections,
      showHiddenSection,
      hiddenSectionRef,
      hasRosterConstraint,
      hiddenBots,
      showHiddenRows,
      hiddenGatewaySections,
      renderBotRow,
      renderGroupChatSection,
      renderGatewaySection,
      renderUserSections,
      renderHiddenGatewaySection
    }),
    renderRosterDialogs({
      b,
      t,
      createOpen,
      setCreateOpen,
      groupCreateOpen,
      setGroupCreateOpen,
      editing,
      setEditing,
      deleting,
      setDeleting,
      deletingGroup,
      setDeletingGroup,
      grouping,
      setGrouping,
      sectionDialog,
      setSectionDialog,
      roster,
      activeSourceRoster,
      refetch
    })
  ] });
}

// src/hermes-mirror/plugins/hermes-bots/roster-publisher.ts
import { host as host19, queryClient as queryClient6 } from "@hermes/plugin-sdk";

// node_modules/@tanstack/query-core/build/modern/timeoutManager.js
var defaultTimeoutProvider = {
  setTimeout: (callback, delay) => setTimeout(callback, delay),
  clearTimeout: (timeoutId) => clearTimeout(timeoutId),
  setInterval: (callback, delay) => setInterval(callback, delay),
  clearInterval: (intervalId) => clearInterval(intervalId)
};
var TimeoutManager = class {
  #provider = defaultTimeoutProvider;
  #providerCalled = false;
  /**
  * `setTimeoutProvider` can be used to set a custom implementation of the
  * `setTimeout`, `clearTimeout`, `setInterval`, `clearInterval` functions,
  * called a `TimeoutProvider`.
  *
  * This may be useful if you notice event loop performance issues with
  * thousands of queries. A custom TimeoutProvider could also support timer
  * delays longer than the global `setTimeout` maximum delay value of about
  * 24 days.
  *
  * It is important to call `setTimeoutProvider` before creating a
  * QueryClient or queries, so that the same provider is used consistently
  * for all timers in the application, since different TimeoutProviders
  * cannot cancel each others' timers.
  *
  * @example
  * ```ts
  * import { timeoutManager, QueryClient } from '@tanstack/query-core'
  * import { CustomTimeoutProvider } from './CustomTimeoutProvider'
  *
  * timeoutManager.setTimeoutProvider(new CustomTimeoutProvider())
  *
  * export const queryClient = new QueryClient()
  * ```
  */
  setTimeoutProvider(provider) {
    if (true) {
      if (this.#providerCalled && provider !== this.#provider) console.error(`[timeoutManager]: Switching provider after calls to previous provider might result in unexpected behavior.`, {
        previous: this.#provider,
        provider
      });
    }
    this.#provider = provider;
    if (true) this.#providerCalled = false;
  }
  /**
  * `setTimeout` schedules a callback to run after approximately `delay`
  * milliseconds, like the global `setTimeout` function. The callback can be
  * canceled with `clearTimeout`.
  *
  * It returns a timer ID, which may be a number or an object that can be
  * coerced to a number via `Symbol.toPrimitive`.
  *
  * @example
  * ```ts
  * import { timeoutManager } from '@tanstack/query-core'
  *
  * const timeoutId = timeoutManager.setTimeout(
  *   () => console.log('ran at:', new Date()),
  *   1000,
  * )
  *
  * const timeoutIdNumber: number = Number(timeoutId)
  * ```
  */
  setTimeout(callback, delay) {
    if (true) this.#providerCalled = true;
    return this.#provider.setTimeout(callback, delay);
  }
  /**
  * `clearTimeout` cancels a timeout callback scheduled with `setTimeout`,
  * like the global `clearTimeout` function. It should be called with a
  * timer ID returned by `setTimeout`.
  *
  * @example
  * ```ts
  * import { timeoutManager } from '@tanstack/query-core'
  *
  * const timeoutId = timeoutManager.setTimeout(
  *   () => console.log('ran at:', new Date()),
  *   1000,
  * )
  *
  * timeoutManager.clearTimeout(timeoutId)
  * ```
  */
  clearTimeout(timeoutId) {
    this.#provider.clearTimeout(timeoutId);
  }
  /**
  * `setInterval` schedules a callback to be called approximately every
  * `delay` milliseconds, like the global `setInterval` function.
  *
  * Like `setTimeout`, it returns a timer ID, which may be a number or an
  * object that can be coerced to a number via `Symbol.toPrimitive`.
  *
  * @example
  * ```ts
  * import { timeoutManager } from '@tanstack/query-core'
  *
  * const intervalId = timeoutManager.setInterval(
  *   () => console.log('ran at:', new Date()),
  *   1000,
  * )
  * ```
  */
  setInterval(callback, delay) {
    if (true) this.#providerCalled = true;
    return this.#provider.setInterval(callback, delay);
  }
  /**
  * `clearInterval` can be used to cancel an interval, like the global
  * `clearInterval` function. It should be called with an interval ID
  * returned by `setInterval`.
  *
  * @example
  * ```ts
  * import { timeoutManager } from '@tanstack/query-core'
  *
  * const intervalId = timeoutManager.setInterval(
  *   () => console.log('ran at:', new Date()),
  *   1000,
  * )
  *
  * timeoutManager.clearInterval(intervalId)
  * ```
  */
  clearInterval(intervalId) {
    this.#provider.clearInterval(intervalId);
  }
};
var timeoutManager = new TimeoutManager();
function systemSetTimeoutZero(callback) {
  setTimeout(callback, 0);
}

// node_modules/@tanstack/query-core/build/modern/utils.js
var isServer = typeof window === "undefined" || "Deno" in globalThis;
function noop() {
}
function isValidTimeout(value) {
  return typeof value === "number" && value >= 0 && value !== Infinity;
}
function timeUntilStale(updatedAt, staleTime) {
  return Math.max(updatedAt + (staleTime || 0) - Date.now(), 0);
}
function resolveQueryValue(value, query) {
  return typeof value === "function" ? value(query) : value;
}
var hasOwn = Object.prototype.hasOwnProperty;
function replaceEqualDeep(a, b, depth = 0) {
  if (a === b) return a;
  if (depth > 500) return b;
  const array = isPlainArray(a) && isPlainArray(b);
  if (!array && !(isPlainObject(a) && isPlainObject(b))) return b;
  const aSize = (array ? a : Object.keys(a)).length;
  const bItems = array ? b : Object.keys(b);
  const bSize = bItems.length;
  const copy = array ? new Array(bSize) : {};
  let equalItems = 0;
  for (let i = 0; i < bSize; i++) {
    const key = array ? i : bItems[i];
    const aItem = a[key];
    const bItem = b[key];
    if (aItem === bItem) {
      copy[key] = aItem;
      if (array ? i < aSize : hasOwn.call(a, key)) equalItems++;
      continue;
    }
    if (aItem === null || bItem === null || typeof aItem !== "object" || typeof bItem !== "object") {
      copy[key] = bItem;
      continue;
    }
    const v = replaceEqualDeep(aItem, bItem, depth + 1);
    copy[key] = v;
    if (v === aItem) equalItems++;
  }
  return aSize === bSize && equalItems === aSize ? a : copy;
}
function shallowEqualObjects(a, b) {
  if (!b || Object.keys(a).length !== Object.keys(b).length) return false;
  for (const key in a) if (a[key] !== b[key]) return false;
  return true;
}
function isPlainArray(value) {
  return Array.isArray(value) && value.length === Object.keys(value).length;
}
function isPlainObject(o) {
  if (!hasObjectPrototype(o)) return false;
  const objectPrototype = Object.getPrototypeOf(o);
  const ctor = objectPrototype?.constructor;
  if (ctor === void 0) return true;
  if (typeof ctor !== "function") return false;
  const prot = ctor.prototype;
  if (!hasObjectPrototype(prot)) return false;
  if (!prot.hasOwnProperty("isPrototypeOf")) return false;
  if (objectPrototype !== Object.prototype) return false;
  return true;
}
function hasObjectPrototype(o) {
  return Object.prototype.toString.call(o) === "[object Object]";
}
function replaceData(prevData, data, options) {
  if (typeof options.structuralSharing === "function") return options.structuralSharing(prevData, data);
  else if (options.structuralSharing !== false) {
    if (true) try {
      return replaceEqualDeep(prevData, data);
    } catch (error) {
      console.error(`Structural sharing requires data to be JSON serializable. To fix this, turn off structuralSharing or return JSON-serializable data from your queryFn. [${options.queryHash}]: ${error}`);
      throw error;
    }
    return replaceEqualDeep(prevData, data);
  }
  return data;
}

// node_modules/@tanstack/query-core/build/modern/environmentManager.js
var isServerFn = () => isServer;
var isServer2 = () => isServerFn();

// node_modules/@tanstack/query-core/build/modern/subscribable.js
var Subscribable = class {
  constructor() {
    this.listeners = /* @__PURE__ */ new Set();
    this.subscribe = this.subscribe.bind(this);
  }
  subscribe(listener) {
    this.listeners.add(listener);
    this.onSubscribe();
    return () => {
      this.listeners.delete(listener);
      this.onUnsubscribe();
    };
  }
  hasListeners() {
    return this.listeners.size > 0;
  }
  onSubscribe() {
  }
  onUnsubscribe() {
  }
};

// node_modules/@tanstack/query-core/build/modern/focusManager.js
var FocusManager = class extends Subscribable {
  #focused;
  #cleanup;
  #setup;
  constructor() {
    super();
    this.#setup = (onFocus) => {
      if (typeof window !== "undefined" && window.addEventListener) {
        const listener = () => onFocus();
        window.addEventListener("visibilitychange", listener, false);
        return () => {
          window.removeEventListener("visibilitychange", listener);
        };
      }
    };
  }
  onSubscribe() {
    if (!this.#cleanup) this.setEventListener(this.#setup);
  }
  onUnsubscribe() {
    if (!this.hasListeners()) {
      this.#cleanup?.();
      this.#cleanup = void 0;
    }
  }
  /**
  * `setEventListener` can be used to set a custom event listener that will
  * be used to determine the focus state. The provided `setup` function
  * receives a `setFocused` callback: call it with a `boolean` to manually
  * set the focus state, or with no arguments to re-evaluate the current
  * focus state and notify subscribers.
  *
  * @example
  * ```ts
  * import { focusManager } from '@tanstack/query-core'
  *
  * focusManager.setEventListener((handleFocus) => {
  *   const listener = () => handleFocus()
  *   // Listen to visibilitychange
  *   if (typeof window !== 'undefined' && window.addEventListener) {
  *     window.addEventListener('visibilitychange', listener, false)
  *   }
  *
  *   return () => {
  *     // Be sure to unsubscribe if a new handler is set
  *     window.removeEventListener('visibilitychange', listener)
  *   }
  * })
  * ```
  */
  setEventListener(setup) {
    this.#setup = setup;
    this.#cleanup?.();
    this.#cleanup = setup((focused) => {
      if (typeof focused === "boolean") this.setFocused(focused);
      else this.onFocus();
    });
  }
  /**
  * `setFocused` can be used to manually set the focus state. Set `undefined`
  * to fall back to the default focus check.
  *
  * @example
  * ```ts
  * import { focusManager } from '@tanstack/query-core'
  *
  * // Set focused
  * focusManager.setFocused(true)
  *
  * // Set unfocused
  * focusManager.setFocused(false)
  *
  * // Fallback to the default focus check
  * focusManager.setFocused(undefined)
  * ```
  */
  setFocused(focused) {
    if (this.#focused !== focused) {
      this.#focused = focused;
      this.onFocus();
    }
  }
  /**
  * `onFocus` notifies all subscribed listeners with the current focus state.
  */
  onFocus() {
    const isFocused = this.isFocused();
    this.listeners.forEach((listener) => {
      listener(isFocused);
    });
  }
  /**
  * `isFocused` can be used to get the current focus state.
  */
  isFocused() {
    if (typeof this.#focused === "boolean") return this.#focused;
    return globalThis.document?.visibilityState !== "hidden";
  }
};
var focusManager = new FocusManager();

// node_modules/@tanstack/query-core/build/modern/notifyManager.js
var defaultScheduler = systemSetTimeoutZero;
function createNotifyManager() {
  let queue = [];
  let transactions = 0;
  let notifyFn = (callback) => {
    callback();
  };
  let batchNotifyFn = (callback) => {
    callback();
  };
  let scheduleFn = defaultScheduler;
  const schedule = (callback) => {
    if (transactions) queue.push(callback);
    else scheduleFn(() => {
      notifyFn(callback);
    });
  };
  const flush = () => {
    const originalQueue = queue;
    queue = [];
    if (originalQueue.length) scheduleFn(() => {
      batchNotifyFn(() => {
        originalQueue.forEach((callback) => {
          notifyFn(callback);
        });
      });
    });
  };
  return {
    /**
    * Batches all updates scheduled inside the passed callback.
    * This is mainly used internally to optimize query client updating.
    * Batches can be nested; the queue is only flushed once the outermost `batch` call finishes.
    * The return value of `callback` is passed through.
    */
    batch: (callback) => {
      let result;
      transactions++;
      try {
        result = callback();
      } finally {
        transactions--;
        if (!transactions) flush();
      }
      return result;
    },
    /**
    * All calls to the wrapped function will be batched.
    */
    batchCalls: (callback) => {
      return (...args) => {
        schedule(() => {
          callback(...args);
        });
      };
    },
    /**
    * Schedules a function to be run on the next batch.
    * By default, the batch is run with a `setTimeout`, but this can be configured via `setScheduler`.
    */
    schedule,
    /**
    * Use this method to set a custom notify function.
    * This can be used to for example wrap notifications with `React.act` while running tests.
    */
    setNotifyFunction: (fn) => {
      notifyFn = fn;
    },
    /**
    * Use this method to set a custom function to batch notifications together into a single tick.
    * Framework adapters use this to plug in their own batching primitive, so that a single query
    * update only triggers one re-render instead of one per subscriber.
    *
    * @example
    * ```ts
    * import { notifyManager } from '@tanstack/query-core'
    * import { batch } from 'solid-js'
    *
    * notifyManager.setBatchNotifyFunction(batch)
    * ```
    */
    setBatchNotifyFunction: (fn) => {
      batchNotifyFn = fn;
    },
    /**
    * Configures a custom callback that schedules when the next batch runs.
    * The default behavior is `setTimeout(callback, 0)`.
    *
    * @example
    * ```ts
    * import { notifyManager } from '@tanstack/query-core'
    *
    * // Schedule batches in the next microtask
    * notifyManager.setScheduler(queueMicrotask)
    *
    * // Schedule batches before the next frame is rendered
    * notifyManager.setScheduler(requestAnimationFrame)
    *
    * // Schedule batches some time in the future
    * notifyManager.setScheduler((cb) => setTimeout(cb, 10))
    * ```
    */
    setScheduler: (fn) => {
      scheduleFn = fn;
    }
  };
}
var notifyManager = createNotifyManager();

// node_modules/@tanstack/query-core/build/modern/onlineManager.js
var OnlineManager = class extends Subscribable {
  #online = true;
  #cleanup;
  #setup;
  constructor() {
    super();
    this.#setup = (onOnline) => {
      if (typeof window !== "undefined" && window.addEventListener) {
        const onlineListener = () => onOnline(true);
        const offlineListener = () => onOnline(false);
        window.addEventListener("online", onlineListener, false);
        window.addEventListener("offline", offlineListener, false);
        return () => {
          window.removeEventListener("online", onlineListener);
          window.removeEventListener("offline", offlineListener);
        };
      }
    };
  }
  onSubscribe() {
    if (!this.#cleanup) this.setEventListener(this.#setup);
  }
  onUnsubscribe() {
    if (!this.hasListeners()) {
      this.#cleanup?.();
      this.#cleanup = void 0;
    }
  }
  /**
  * `setEventListener` can be used to set a custom event listener that will
  * be used to determine the online state. The provided `setup` function
  * receives a `setOnline` callback that should be called with a `boolean`
  * whenever the online state changes.
  *
  * @example
  * ```ts
  * import NetInfo from '@react-native-community/netinfo'
  * import { onlineManager } from '@tanstack/query-core'
  *
  * onlineManager.setEventListener((setOnline) => {
  *   return NetInfo.addEventListener((state) => {
  *     setOnline(!!state.isConnected)
  *   })
  * })
  * ```
  */
  setEventListener(setup) {
    this.#setup = setup;
    this.#cleanup?.();
    this.#cleanup = setup(this.setOnline.bind(this));
  }
  /**
  * `setOnline` can be used to manually set the online state.
  *
  * @example
  * ```ts
  * import { onlineManager } from '@tanstack/query-core'
  *
  * // Set to online
  * onlineManager.setOnline(true)
  *
  * // Set to offline
  * onlineManager.setOnline(false)
  * ```
  */
  setOnline(online) {
    if (this.#online !== online) {
      this.#online = online;
      this.listeners.forEach((listener) => {
        listener(online);
      });
    }
  }
  /**
  * `isOnline` can be used to get the current online state.
  */
  isOnline() {
    return this.#online;
  }
};
var onlineManager = new OnlineManager();

// node_modules/@tanstack/query-core/build/modern/retryer.js
function canFetch(networkMode) {
  return (networkMode ?? "online") === "online" ? onlineManager.isOnline() : true;
}

// node_modules/@tanstack/query-core/build/modern/query.js
function fetchState(data, options) {
  return {
    fetchFailureCount: 0,
    fetchFailureReason: null,
    fetchStatus: canFetch(options.networkMode) ? "fetching" : "paused",
    ...data === void 0 && {
      error: null,
      status: "pending"
    }
  };
}

// node_modules/@tanstack/query-core/build/modern/queryObserver.js
var QueryObserver = class extends Subscribable {
  #client;
  #currentQuery = void 0;
  #currentQueryInitialState = void 0;
  #currentResult = void 0;
  #currentResultState;
  #currentResultOptions;
  #selectError;
  #selectFn;
  #selectResult;
  #lastQueryWithDefinedData;
  #staleTimeoutId;
  #refetchIntervalId;
  #currentRefetchInterval;
  #trackedProps = /* @__PURE__ */ new Set();
  constructor(client, options) {
    super();
    this.options = options;
    this.#client = client;
    this.#selectError = null;
    this.bindMethods();
    this.setOptions(options);
  }
  bindMethods() {
    this.refetch = this.refetch.bind(this);
  }
  onSubscribe() {
    if (this.listeners.size === 1) {
      this.#currentQuery.addObserver(this);
      if (shouldFetchOnMount(this.#currentQuery, this.options)) this.#executeFetch();
      else this.updateResult();
      this.#updateTimers();
    }
  }
  onUnsubscribe() {
    if (!this.hasListeners()) this.destroy();
  }
  /**
  * Returns whether the observed query is currently stale and configured
  * (via the `refetchOnReconnect` option) to refetch when the network
  * reconnects.
  */
  shouldFetchOnReconnect() {
    return shouldFetchOn(this.#currentQuery, this.options, this.options.refetchOnReconnect);
  }
  /**
  * Returns whether the observed query is currently stale and configured
  * (via the `refetchOnWindowFocus` option) to refetch when the window
  * regains focus.
  */
  shouldFetchOnWindowFocus() {
    return shouldFetchOn(this.#currentQuery, this.options, this.options.refetchOnWindowFocus);
  }
  /**
  * Stops observing the current query: clears all listeners, cancels the
  * stale and refetch-interval timers, and removes this observer from the
  * query it was observing.
  */
  destroy() {
    this.listeners = /* @__PURE__ */ new Set();
    this.#clearStaleTimeout();
    this.#clearRefetchInterval();
    this.#currentQuery.removeObserver(this);
  }
  /**
  * Updates the observer's options. This will re-resolve the query being
  * observed (switching to a different query if the `queryKey` changed),
  * trigger a fetch if the new options require one and the observer has
  * subscribers, recompute the current result, and reschedule the stale and
  * refetch-interval timers as needed.
  *
  * @example
  * ```ts
  * observer.setOptions({ queryKey: ['posts', 1], queryFn: () => fetchPost(1) })
  * // later: switch to a different query, reusing the same observer
  * observer.setOptions({ queryKey: ['posts', 2], queryFn: () => fetchPost(2) })
  * ```
  */
  setOptions(options) {
    const prevOptions = this.options;
    const prevQuery = this.#currentQuery;
    this.options = this.#client.defaultQueryOptions(options);
    if (this.options.enabled !== void 0 && typeof this.options.enabled !== "boolean" && typeof this.options.enabled !== "function" && typeof resolveQueryValue(this.options.enabled, this.#currentQuery) !== "boolean") throw new Error("Expected enabled to be a boolean or a callback that returns a boolean");
    this.#updateQuery();
    this.#currentQuery.setOptions(this.options);
    if (prevOptions._defaulted && !shallowEqualObjects(this.options, prevOptions)) this.#client.getQueryCache().notify({
      type: "observerOptionsUpdated",
      query: this.#currentQuery,
      observer: this
    });
    const mounted = this.hasListeners();
    if (mounted && shouldFetchOptionally(this.#currentQuery, prevQuery, this.options, prevOptions)) this.#executeFetch();
    this.updateResult();
    if (mounted && (this.#currentQuery !== prevQuery || resolveQueryValue(this.options.enabled, this.#currentQuery) !== resolveQueryValue(prevOptions.enabled, this.#currentQuery) || resolveQueryValue(this.options.staleTime, this.#currentQuery) !== resolveQueryValue(prevOptions.staleTime, this.#currentQuery))) this.#updateStaleTimeout();
    const nextRefetchInterval = this.#computeRefetchInterval();
    if (mounted && (this.#currentQuery !== prevQuery || resolveQueryValue(this.options.enabled, this.#currentQuery) !== resolveQueryValue(prevOptions.enabled, this.#currentQuery) || nextRefetchInterval !== this.#currentRefetchInterval)) this.#updateRefetchInterval(nextRefetchInterval);
  }
  /**
  * Computes the result the observer would produce for the given (already-defaulted) options
  * right now, building the underlying `Query` if it doesn't exist yet, without waiting for a
  * subscription callback. Called by framework adapters on every render (e.g. `useQuery`) so the
  * returned value is available synchronously, ahead of `setOptions` triggering an actual fetch.
  */
  getOptimisticResult(options) {
    const query = this.#client.getQueryCache().build(this.#client, options);
    const result = this.createResult(query, options);
    if (!shallowEqualObjects(this.getCurrentResult(), result)) {
      this.#currentResult = result;
      this.#currentResultOptions = this.options;
      this.#currentResultState = this.#currentQuery.state;
    }
    return result;
  }
  /**
  * Returns the most recently computed `QueryObserverResult` for the
  * observed query. This is a point-in-time read; to be notified of updates
  * as they happen, subscribe to the observer instead (its inherited
  * `subscribe` method).
  *
  * @example
  * ```ts
  * const result = observer.getCurrentResult()
  * console.log(result.status, result.data)
  * ```
  */
  getCurrentResult() {
    return this.#currentResult;
  }
  /**
  * Wraps a `QueryObserverResult` in a `Proxy` that records which properties are read, via
  * {@link QueryObserver#trackProp} (and an optional `onPropTracked` callback). Used by framework
  * adapters when `notifyOnChangeProps` is not set, to implement its default "only re-render on
  * properties you actually read" behavior.
  */
  trackResult(result, onPropTracked) {
    return new Proxy(result, { get: (target, key) => {
      this.trackProp(key);
      onPropTracked?.(key);
      return Reflect.get(target, key);
    } });
  }
  /**
  * Records that the given `QueryObserverResult` property was read, so a subsequent update only
  * notifies this observer if a tracked property actually changed. Normally called indirectly via
  * {@link QueryObserver#trackResult}'s proxy; exposed directly for adapters that track property
  * access themselves (e.g. through their own reactivity system) instead of via the proxy.
  */
  trackProp(key) {
    this.#trackedProps.add(key);
  }
  /**
  * Returns the `Query` instance this observer is currently observing.
  */
  getCurrentQuery() {
    return this.#currentQuery;
  }
  /**
  * Refetches the observed query and returns a promise that resolves with
  * the resulting `QueryObserverResult`.
  *
  * @example
  * ```ts
  * const result = await observer.refetch({ cancelRefetch: false })
  * console.log(result.data)
  * ```
  */
  refetch({ ...options } = {}) {
    return this.fetch({ ...options });
  }
  /**
  * Fetches a query defined by the given options without affecting this
  * observer's own tracked query or result, and returns a promise that
  * resolves with the `QueryObserverResult` for that fetch. This is useful
  * for prefetching data that another observer (e.g. a query about to be
  * navigated to) will need, ahead of time.
  *
  * @example
  * ```ts
  * const result = await observer.fetchOptimistic({
  *   queryKey: ['posts', 2],
  *   queryFn: () => fetchPost(2),
  * })
  * console.log(result.data)
  * ```
  */
  fetchOptimistic(options) {
    const defaultedOptions = this.#client.defaultQueryOptions(options);
    const query = this.#client.getQueryCache().build(this.#client, defaultedOptions);
    let unsubscribe = () => {
    };
    let resolveEarly;
    const cachePromise = new Promise((resolve) => {
      resolveEarly = resolve;
      unsubscribe = this.#client.getQueryCache().subscribe((event) => {
        if (event.type === "updated" && event.query.queryHash === query.queryHash && query.state.data !== void 0) {
          unsubscribe();
          resolve(this.createResult(query, defaultedOptions));
        }
      });
    });
    return Promise.race([query.fetch().then(() => {
      const result = this.createResult(query, defaultedOptions);
      resolveEarly?.(result);
      return result;
    }).finally(() => {
      unsubscribe();
    }), cachePromise]);
  }
  fetch(fetchOptions) {
    return this.#executeFetch({
      ...fetchOptions,
      cancelRefetch: fetchOptions.cancelRefetch ?? true
    }).then(() => {
      this.updateResult();
      return this.#currentResult;
    });
  }
  #executeFetch(fetchOptions) {
    this.#updateQuery();
    let promise = this.#currentQuery.fetch(this.options, fetchOptions);
    if (!fetchOptions?.throwOnError) promise = promise.catch(noop);
    return promise;
  }
  #shouldScheduleTimer(timeout) {
    return !isServer2() && resolveQueryValue(this.options.enabled, this.#currentQuery) !== false && isValidTimeout(timeout);
  }
  #updateStaleTimeout() {
    this.#clearStaleTimeout();
    const staleTime = resolveQueryValue(this.options.staleTime, this.#currentQuery);
    if (this.#currentResult.isStale || !this.#shouldScheduleTimer(staleTime)) return;
    const timeout = timeUntilStale(this.#currentResult.dataUpdatedAt, staleTime) + 1;
    this.#staleTimeoutId = timeoutManager.setTimeout(() => {
      if (!this.#currentResult.isStale) this.updateResult();
    }, timeout);
  }
  #computeRefetchInterval() {
    return resolveQueryValue(this.options.refetchInterval, this.#currentQuery) ?? false;
  }
  #updateRefetchInterval(nextInterval) {
    this.#clearRefetchInterval();
    this.#currentRefetchInterval = nextInterval;
    if (this.#currentRefetchInterval === 0 || !this.#shouldScheduleTimer(this.#currentRefetchInterval)) return;
    this.#refetchIntervalId = timeoutManager.setInterval(() => {
      if (this.options.refetchIntervalInBackground || focusManager.isFocused()) this.#executeFetch();
    }, this.#currentRefetchInterval);
  }
  #updateTimers() {
    this.#updateStaleTimeout();
    this.#updateRefetchInterval(this.#computeRefetchInterval());
  }
  #clearStaleTimeout() {
    if (this.#staleTimeoutId !== void 0) {
      timeoutManager.clearTimeout(this.#staleTimeoutId);
      this.#staleTimeoutId = void 0;
    }
  }
  #clearRefetchInterval() {
    if (this.#refetchIntervalId !== void 0) {
      timeoutManager.clearInterval(this.#refetchIntervalId);
      this.#refetchIntervalId = void 0;
    }
  }
  createResult(query, options) {
    const prevQuery = this.#currentQuery;
    const prevOptions = this.options;
    const prevResult = this.#currentResult;
    const prevResultState = this.#currentResultState;
    const prevResultOptions = this.#currentResultOptions;
    const queryInitialState = query !== prevQuery ? query.state : this.#currentQueryInitialState;
    const { state } = query;
    let newState = { ...state };
    let isPlaceholderData = false;
    let data;
    if (options._optimisticResults) {
      const mounted = this.hasListeners();
      const fetchOnMount = !mounted && shouldFetchOnMount(query, options);
      const fetchOptionally = mounted && shouldFetchOptionally(query, prevQuery, options, prevOptions);
      if (fetchOnMount || fetchOptionally) newState = {
        ...newState,
        ...fetchState(state.data, query.options)
      };
      if (options._optimisticResults === "isRestoring") newState.fetchStatus = "idle";
    }
    let { error, errorUpdatedAt, status } = newState;
    data = newState.data;
    let skipSelect = false;
    if (options.placeholderData !== void 0 && data === void 0 && status === "pending") {
      let placeholderData;
      if (prevResult?.isPlaceholderData && options.placeholderData === prevResultOptions?.placeholderData) {
        placeholderData = prevResult.data;
        skipSelect = true;
      } else placeholderData = typeof options.placeholderData === "function" ? options.placeholderData(this.#lastQueryWithDefinedData?.state.data, this.#lastQueryWithDefinedData) : options.placeholderData;
      if (placeholderData !== void 0) {
        status = "success";
        data = replaceData(prevResult?.data, placeholderData, options);
        isPlaceholderData = true;
      }
    }
    if (options.select && data !== void 0 && !skipSelect) {
      if (prevResult && data === prevResultState?.data && options.select === this.#selectFn) data = this.#selectResult;
      else try {
        this.#selectFn = options.select;
        data = options.select(data);
        data = replaceData(prevResult?.data, data, options);
        this.#selectResult = data;
        this.#selectError = null;
      } catch (selectError) {
        this.#selectError = selectError;
      }
    } else if (data === void 0) this.#selectError = null;
    if (this.#selectError) {
      error = this.#selectError;
      data = this.#selectResult;
      errorUpdatedAt = Date.now();
      status = "error";
      isPlaceholderData = false;
    }
    const isFetching = newState.fetchStatus === "fetching";
    const isPending = status === "pending";
    const isError = status === "error";
    const isLoading = isPending && isFetching;
    const hasData = data !== void 0;
    return {
      status,
      fetchStatus: newState.fetchStatus,
      isPending,
      isSuccess: status === "success",
      isError,
      isInitialLoading: isLoading,
      isLoading,
      data,
      dataUpdatedAt: newState.dataUpdatedAt,
      error,
      errorUpdatedAt,
      failureCount: newState.fetchFailureCount,
      failureReason: newState.fetchFailureReason,
      errorUpdateCount: newState.errorUpdateCount,
      isFetched: query.isFetched(),
      isFetchedAfterMount: newState.dataUpdateCount > queryInitialState.dataUpdateCount || newState.errorUpdateCount > queryInitialState.errorUpdateCount,
      isFetching,
      isRefetching: isFetching && !isPending,
      isLoadingError: isError && !hasData,
      isPaused: newState.fetchStatus === "paused",
      isPlaceholderData,
      isRefetchError: isError && hasData,
      isStale: isStale(query, options),
      refetch: this.refetch,
      isEnabled: resolveQueryValue(options.enabled, query) !== false
    };
  }
  /**
  * Recomputes and stores the current result from the current query/options, notifying listeners
  * if it changed. Framework adapters call this right after subscribing to make sure no query
  * update was missed in the gap between creating the observer and subscribing to it.
  */
  updateResult() {
    const prevResult = this.#currentResult;
    const nextResult = this.createResult(this.#currentQuery, this.options);
    this.#currentResultState = this.#currentQuery.state;
    this.#currentResultOptions = this.options;
    if (this.#currentResultState.data !== void 0) this.#lastQueryWithDefinedData = this.#currentQuery;
    if (shallowEqualObjects(nextResult, prevResult)) return;
    this.#currentResult = nextResult;
    const shouldNotifyListeners = () => {
      if (!prevResult) return true;
      const { notifyOnChangeProps } = this.options;
      const notifyOnChangePropsValue = typeof notifyOnChangeProps === "function" ? notifyOnChangeProps() : notifyOnChangeProps;
      if (notifyOnChangePropsValue === "all" || !notifyOnChangePropsValue && !this.#trackedProps.size) return true;
      const includedProps = new Set(notifyOnChangePropsValue ?? this.#trackedProps);
      if (this.options.throwOnError) includedProps.add("error");
      return Object.keys(this.#currentResult).some((key) => {
        const typedKey = key;
        return this.#currentResult[typedKey] !== prevResult[typedKey] && includedProps.has(typedKey);
      });
    };
    const notifyListeners = shouldNotifyListeners();
    notifyManager.batch(() => {
      if (notifyListeners) this.listeners.forEach((listener) => {
        listener(this.#currentResult);
      });
      this.#client.getQueryCache().notify({
        query: this.#currentQuery,
        type: "observerResultsUpdated"
      });
    });
  }
  #updateQuery() {
    const query = this.#client.getQueryCache().build(this.#client, this.options);
    if (query === this.#currentQuery) return;
    const prevQuery = this.#currentQuery;
    this.#currentQuery = query;
    this.#currentQueryInitialState = query.state;
    if (this.hasListeners()) {
      prevQuery?.removeObserver(this);
      query.addObserver(this);
    }
  }
  /** @internal */
  onQueryUpdate() {
    this.updateResult();
    if (this.hasListeners()) this.#updateTimers();
  }
};
function shouldLoadOnMount(query, options) {
  return resolveQueryValue(options.enabled, query) !== false && query.state.data === void 0 && !(query.state.status === "error" && resolveQueryValue(options.retryOnMount, query) === false);
}
function shouldFetchOnMount(query, options) {
  return shouldLoadOnMount(query, options) || query.state.data !== void 0 && shouldFetchOn(query, options, options.refetchOnMount);
}
function shouldFetchOn(query, options, field) {
  if (resolveQueryValue(options.enabled, query) !== false && resolveQueryValue(options.staleTime, query) !== "static") {
    const value = resolveQueryValue(field, query);
    return value === "always" || value !== false && isStale(query, options);
  }
  return false;
}
function shouldFetchOptionally(query, prevQuery, options, prevOptions) {
  return (query !== prevQuery || resolveQueryValue(prevOptions.enabled, query) === false) && (!options.suspense || query.state.status !== "error") && isStale(query, options);
}
function isStale(query, options) {
  return resolveQueryValue(options.enabled, query) !== false && query.isStaleByTime(resolveQueryValue(options.staleTime, query));
}

// src/hermes-mirror/plugins/hermes-bots/roster-publisher.ts
import { $botMeta as $botMeta10, rosterQueryOptions } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { adoptBotSectionsFromMeta as adoptBotSectionsFromMeta2 } from "@host/hermes-mirror/plugins/hermes-bots/user-sections";
function startRosterPublisher() {
  const observer = new QueryObserver(queryClient6, rosterQueryOptions(host19.state.connectionId.get()));
  let published = {};
  const publish = (data) => {
    const live = Array.isArray(data?.profiles) ? data.profiles : null;
    if (!live || published.profiles === live && published.sources === data?.sources) {
      return;
    }
    published = { profiles: live, sources: data?.sources };
    const allMeta = $botMeta10.get();
    const { roster } = sortRosterBots(live, allMeta);
    publishRosterSnapshot({ data, roster, allMeta, activeSourceRoster: roster.filter((bot) => !bot.remoteSource) });
    adoptBotSectionsFromMeta2(roster, allMeta);
  };
  const stopResults = observer.subscribe((result) => publish(result.data));
  publish(observer.getCurrentResult().data);
  const stopConnection = host19.state.connectionId.listen(
    (connectionId) => observer.setOptions(rosterQueryOptions(connectionId))
  );
  const stopGateway = host19.state.gateway.listen((state) => {
    if (state === "open") {
      void observer.refetch();
    }
  });
  return () => {
    stopResults();
    stopConnection();
    stopGateway();
  };
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { botRosterMeta as botRosterMeta11, botWorkspaceOwnerKey as botWorkspaceOwnerKey5, setBotsWorkspaceOwner as setBotsWorkspaceOwner3 } from "@host/hermes-mirror/plugins/hermes-bots/routing";

// src/hermes-mirror/plugins/hermes-bots/screen-autoraise.ts
import { host as host20 } from "@hermes/plugin-sdk";
import { $botMeta as $botMeta11, $lastRoster as $lastRoster8, botSelectionKey as botSelectionKey5 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { botRosterMeta as botRosterMeta9, resolveBotConnectionRoute as resolveBotConnectionRoute3 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { openBotScreen as openBotScreen2, screenPaneId } from "@host/hermes-mirror/plugins/hermes-bots/screen-open";
var SCREEN_TOOL_PREFIXES = ["computer_use", "browser_"];
var AUTO_RAISE_COOLDOWN_MS = 3e4;
var raiseState = /* @__PURE__ */ new Map();
var openTabs = /* @__PURE__ */ new Set();
function isScreenTool(name) {
  return typeof name === "string" && SCREEN_TOOL_PREFIXES.some((prefix) => name.startsWith(prefix));
}
function botForEvent(roster, event) {
  const profile = (event.profile ?? "").trim();
  if (!profile) {
    return null;
  }
  for (const bot of roster) {
    const resolved = resolveBotConnectionRoute3(bot);
    if (resolved.status === "owner_removed") {
      continue;
    }
    const route = resolved.route;
    const botProfile = route ? route.targetProfile || route.profile : bot.name;
    const expected = route?.connectionId ?? null;
    const actual = event.connectionId ?? null;
    const sameSource = expected === actual || expected === "local" && actual === null || expected === null && actual === "local";
    if (sameSource && botProfile === profile) {
      return bot;
    }
  }
  return null;
}
function shouldAutoRaise(bot, now, state, tabOpen, meta = $botMeta11.get()) {
  if (!botRosterMeta9(bot, meta)?.screenAutoOpen || tabOpen) {
    return false;
  }
  if (!state) {
    return true;
  }
  if (state.closedAt && now - state.closedAt < AUTO_RAISE_COOLDOWN_MS) {
    return false;
  }
  return now - state.lastRaisedAt >= AUTO_RAISE_COOLDOWN_MS;
}
function handleScreenToolStart(event, now = Date.now()) {
  const payload = event.payload;
  if (!isScreenTool(payload?.name)) {
    return false;
  }
  const bot = botForEvent($lastRoster8.get(), event);
  if (!bot) {
    return false;
  }
  const key = botSelectionKey5(bot);
  if (!shouldAutoRaise(bot, now, raiseState.get(key), openTabs.has(key))) {
    return false;
  }
  raiseState.set(key, { lastRaisedAt: now, closedAt: 0 });
  openBotScreen2(bot, botRosterMeta9(bot, $botMeta11.get()) ?? null);
  return true;
}
function startScreenAutoRaise() {
  if (typeof host20.onEvent !== "function") {
    return () => void 0;
  }
  return host20.onEvent("tool.start", (event) => {
    handleScreenToolStart(event);
  });
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { ProfileGroupScreenPortal, profileScreenCommand } from "@host/hermes-mirror/plugins/hermes-bots/screen-portal";

// src/hermes-mirror/plugins/hermes-bots/session-sweep.ts
import { host as host21 } from "@hermes/plugin-sdk";
import { PROFILE_SESSION_LIST_LIMIT } from "@host/hermes-mirror/plugins/hermes-bots/canonical-chat";
import { $lastRoster as $lastRoster9 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { $groupChats as $groupChats9, updateGroupChat as updateGroupChat5 } from "@host/hermes-mirror/plugins/hermes-bots/group-chat";
import { groupMemberKey as groupMemberKey4, groupSessionMemberKey as groupSessionMemberKey2 } from "@host/hermes-mirror/plugins/hermes-bots/group-membership";
import { backendTargetProfile, botConnectionRoute as botConnectionRoute4, requestForBot as requestForBot8 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
function startHideSweepScheduler(ctx) {
  let timer = null;
  let inflight = null;
  let pending = false;
  let disposed = false;
  const run = () => {
    timer = null;
    if (disposed) {
      return;
    }
    if (inflight) {
      pending = true;
      return;
    }
    inflight = Promise.resolve().then(() => hideOwnedBotSessions()).catch(() => void 0).finally(() => {
      inflight = null;
      if (pending && !disposed) {
        pending = false;
        schedule();
      }
    });
  };
  const schedule = () => {
    if (disposed) {
      return;
    }
    try {
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(run, 0);
    } catch {
      run();
    }
  };
  const stopGatewayListener = host21.state.gateway.listen((state) => {
    if (state === "open") {
      schedule();
    }
  });
  const teardown = () => {
    disposed = true;
    stopGatewayListener();
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  if (typeof ctx.onDispose === "function") {
    ctx.onDispose(teardown);
  }
  schedule();
}
function hideOwnedBotSessions() {
  const roomEntries = Object.entries($groupChats9.get()).flatMap(
    ([group, room]) => Object.entries(room?.sessions || {}).map(([key, id]) => {
      if (!id || id === true) {
        return null;
      }
      const persisted = room?.sessionOwners?.[key];
      const memberKey = groupSessionMemberKey2(key);
      const derived = (room?.members || []).find((member) => groupMemberKey4(member) === memberKey);
      const owner = persisted || derived || (!memberKey.includes("::") ? {
        name: memberKey
      } : null);
      if (memberKey.includes("::")) {
        const route = owner?.route;
        const sourceMarked = owner?.sourceScoped || owner?.remoteSource;
        const routeKey = route?.connectionId && route?.profile ? `${route.connectionId}::${route.profile}` : "";
        if (!sourceMarked || !route?.targetProfile || routeKey !== memberKey) {
          return null;
        }
      }
      return owner ? {
        owner,
        id,
        dedupe: `${key}\0${id}`,
        group,
        key
      } : null;
    }).filter(Boolean)
  );
  const rooms = [...new Map(roomEntries.map((entry) => [entry.dedupe, entry])).values()];
  const known = Promise.all(
    rooms.map(
      (entry) => hidePersistedBotSession(entry.owner, entry.id).catch((error) => {
        if (isMissingPersistedSessionError(error)) {
          pruneMissingRoomSession(entry);
        }
      })
    )
  );
  return Promise.all([known, sweepBotProfileSessions().catch(() => void 0)]);
}
function isMissingPersistedSessionError(error) {
  const message = typeof error === "string" ? error : error?.message;
  return typeof message === "string" && /\b404\b/.test(message) && /session not found/i.test(message);
}
function pruneMissingRoomSession({ group, id, key }) {
  if (!$groupChats9.get()[group]) {
    return;
  }
  updateGroupChat5(group, (room) => {
    if (room.sessions?.[key] !== id) {
      return room;
    }
    const sessions = { ...room.sessions };
    const sessionOwners = { ...room.sessionOwners };
    delete sessions[key];
    delete sessionOwners[key];
    return {
      ...room,
      sessionOwners,
      sessions
    };
  });
}
function hidePersistedBotSession(bot, sessionId, profileOverride = "") {
  if (typeof host21.setPersistedSessionHidden !== "function") {
    return Promise.resolve();
  }
  const route = botConnectionRoute4(bot);
  const fallback = String(bot?.name || "").trim() || "default";
  const profile = profileOverride || backendTargetProfile(route, fallback);
  return Promise.resolve(
    host21.setPersistedSessionHidden(route, {
      sessionId,
      profile,
      hidden: true
    })
  );
}
var BOT_MODE_SWEEP_TITLES = /* @__PURE__ */ new Set(["Bot Chat", "Agent Inbox"]);
var BOT_MODE_SWEEP_MIN_AGE_SECONDS = 5 * 60;
function isBotModeSweepTitle(title) {
  const t = String(title || "").trim();
  return BOT_MODE_SWEEP_TITLES.has(t) || t.startsWith("Group: ");
}
function isBotModeSweepCandidate(row, nowSeconds = Date.now() / 1e3) {
  const startedAt = Number(row?.started_at);
  return row && row.id && isBotModeSweepTitle(row.title) && Number.isFinite(startedAt) && startedAt > 0 && nowSeconds - startedAt >= BOT_MODE_SWEEP_MIN_AGE_SECONDS;
}
async function sweepBotProfileSessions(nowSeconds = Date.now() / 1e3) {
  if (typeof host21.listPersistedSessions !== "function" || typeof host21.setPersistedSessionHidden !== "function") {
    return;
  }
  const cached = $lastRoster9.get();
  let roster = Array.isArray(cached) && cached.length ? cached : null;
  if (!roster) {
    try {
      const activeBot = {
        name: String(host21.state.profile?.get?.() || "default").trim() || "default"
      };
      const res = await requestForBot8(activeBot, "profiles.list", {});
      roster = Array.isArray(res?.profiles) ? res.profiles : [];
    } catch {
      return;
    }
  }
  await Promise.all(
    roster.map(async (bot) => {
      const name = String(bot?.name || "").trim();
      if (!name) {
        return;
      }
      try {
        const route = botConnectionRoute4(bot);
        const profile = backendTargetProfile(route, name);
        const res = await host21.listPersistedSessions(route, {
          profile,
          limit: PROFILE_SESSION_LIST_LIMIT
        });
        const rows = Array.isArray(res?.sessions) ? res.sessions : [];
        await Promise.all(
          rows.filter((row) => isBotModeSweepCandidate(row, nowSeconds)).map((row) => Promise.resolve(hidePersistedBotSession(bot, row.id, profile)).catch(() => void 0))
        );
      } catch {
      }
    })
  );
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { bumpBotOpenGeneration, getBotOpenGeneration, ID as ID4, setPluginCtx } from "@host/hermes-mirror/plugins/hermes-bots/shared";

// src/hermes-mirror/plugins/hermes-bots/teammate-waits.tsx
import {
  atom as atom8,
  Button as Button11,
  coarseElapsed as coarseElapsed2,
  Codicon as Codicon10,
  host as host22,
  Tip as Tip9,
  useComposerSession,
  useQuery as useQuery3,
  useValue as useValue9
} from "@hermes/plugin-sdk";
import { avatarColor as avatarColor7, botAppearance as botAppearance7, BotBadge as BotBadge5 } from "@host/hermes-mirror/plugins/hermes-bots/avatar";
import { $botMeta as $botMeta12, botRosterKey as botRosterKey10, useRoster as useRoster2 } from "@host/hermes-mirror/plugins/hermes-bots/data";
import { useBots as useBots10 } from "@host/hermes-mirror/plugins/hermes-bots/i18n";
import { displayName as displayName9 } from "@host/hermes-mirror/plugins/hermes-bots/labels";
import { openRosterBot as openRosterBot2 } from "@host/hermes-mirror/plugins/hermes-bots/roster-actions";
import { botRosterMeta as botRosterMeta10, requestForBot as requestForBot9 } from "@host/hermes-mirror/plugins/hermes-bots/routing";
import { isDisplayUnavailable as isMissingMethod } from "@host/hermes-mirror/plugins/hermes-bots/screen-connection";
import { jsx as jsx21, jsxs as jsxs19 } from "react/jsx-runtime";
var DISMISSED_KEY = "hermes.plugin.hermes-bots.teammate-waits-dismissed";
var readDismissed = () => {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(DISMISSED_KEY) || "{}") || {};
  } catch {
    return {};
  }
};
var $dismissedDeliveries = atom8(readDismissed());
function dismissDelivery(id) {
  const next = { ...$dismissedDeliveries.get(), [id]: true };
  $dismissedDeliveries.set(next);
  globalThis.localStorage?.setItem(DISMISSED_KEY, JSON.stringify(next));
}
function senderForSession(roster, ids) {
  const wanted = new Set(ids.filter(Boolean));
  return roster.find((bot) => {
    const chat = bot.canonical_session;
    return !bot.ghost && Boolean(chat) && (wanted.has(chat?.id) || wanted.has(chat?.resolved_id));
  }) ?? null;
}
function visibleDeliveries(rows, dismissed) {
  return rows.filter((row) => row.state !== "failed" || !dismissed[row.delivery_id]);
}
function failureReasonText(reason, error, reasons) {
  if (reason && reason !== "unknown" && Object.hasOwn(reasons, reason)) {
    return reasons[reason];
  }
  return error?.trim() || reasons.unknown;
}
function teammateFor(roster, sender, row) {
  const sameSource = (bot) => (bot.connectionId || "") === (sender.connectionId || "");
  return roster.find((bot) => sameSource(bot) && bot.name === row.target) ?? null;
}
var compactAge = (since, now) => {
  const { unit, value } = coarseElapsed2(now - since * 1e3);
  return `${value}${String(unit).charAt(0)}`;
};
async function listDeliveries(sender) {
  try {
    const res = await requestForBot9(sender, "bot_delivery.list", {});
    return Array.isArray(res?.deliveries) ? res.deliveries : [];
  } catch (error) {
    if (isMissingMethod(error)) {
      return [];
    }
    throw error;
  }
}
function DeliveryRow({ now, row, sender, roster }) {
  const b = useBots10();
  const meta = useValue9($botMeta12);
  const teammate = teammateFor(roster, sender, row);
  const name = teammate?.name ?? row.target;
  const teammateMeta = teammate ? botRosterMeta10(teammate, meta) : null;
  const look = botAppearance7(name, teammateMeta);
  const unknown = row.state === "failed" && row.reason === "unknown_outcome";
  const label = row.state === "waiting_on_you" ? row.waiting_on === "approval" ? b.waiting.waitingApproval : b.waiting.waitingClarify : row.state === "failed" ? unknown ? b.waiting.unknownOutcome : b.waiting.failed(failureReasonText(row.reason, row.error, b.waiting.reasons)) : b.waiting[row.state];
  return /* @__PURE__ */ jsxs19("li", { className: "flex min-w-0 items-center gap-2 py-0.5", "data-delivery-state": row.state, children: [
    /* @__PURE__ */ jsx21(
      BotBadge5,
      {
        color: avatarColor7(look.color, name),
        image: look.image ?? null,
        name,
        shape: look.shape,
        size: 18
      }
    ),
    /* @__PURE__ */ jsx21("span", { className: "max-w-[9rem] shrink-0 truncate font-medium text-(--ui-text-secondary)", children: teammate ? displayName9(teammate, teammateMeta) : row.target_handle || row.target }),
    /* @__PURE__ */ jsx21(Tip9, { label: row.error || row.preview || label, children: /* @__PURE__ */ jsx21(
      "span",
      {
        className: row.state === "waiting_on_you" ? "min-w-0 truncate font-medium text-(--ui-accent)" : row.state === "failed" ? "min-w-0 truncate text-destructive" : "min-w-0 truncate text-(--ui-text-tertiary)",
        children: label
      }
    ) }),
    /* @__PURE__ */ jsx21("span", { className: "ml-auto shrink-0 tabular-nums text-(--ui-text-quaternary)", children: compactAge(row.since, now) }),
    /* @__PURE__ */ jsx21(
      Button11,
      {
        disabled: !teammate,
        onClick: teammate ? () => void openRosterBot2(teammate) : void 0,
        size: "micro",
        type: "button",
        variant: "ghost",
        children: b.waiting.open
      }
    ),
    row.state === "failed" ? /* @__PURE__ */ jsx21(
      Button11,
      {
        "aria-label": b.waiting.dismiss,
        onClick: () => dismissDelivery(row.delivery_id),
        size: "icon-xs",
        type: "button",
        variant: "ghost",
        children: /* @__PURE__ */ jsx21(Codicon10, { name: "close" })
      }
    ) : null
  ] });
}
function TeammateWaits() {
  const b = useBots10();
  const { sessionId, storedSessionId } = useComposerSession();
  const roster = useRoster2().data?.profiles ?? [];
  const sender = senderForSession(roster, [storedSessionId, sessionId]);
  const dismissed = useValue9($dismissedDeliveries);
  const deliveries = useQuery3({
    queryKey: ["hermes-bots", "teammate-waits", sender ? botRosterKey10(sender) : ""],
    queryFn: () => sender ? listDeliveries(sender) : Promise.resolve([]),
    enabled: Boolean(sender) && typeof host22.requestProfile === "function",
    refetchInterval: 5e3,
    staleTime: 5e3
  });
  const rows = visibleDeliveries(deliveries.data ?? [], dismissed);
  const stale = deliveries.isError;
  const now = Math.max(deliveries.dataUpdatedAt, deliveries.errorUpdatedAt);
  if (!sender || !rows.length) {
    return null;
  }
  const anyUnknown = rows.some((row) => row.reason === "unknown_outcome");
  return /* @__PURE__ */ jsxs19(
    "section",
    {
      "aria-label": b.waiting.title,
      className: "rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-bg-secondary) px-2 py-1 text-xs",
      "data-slot": "teammate-waits",
      children: [
        /* @__PURE__ */ jsx21(Tip9, { label: b.waiting.neverResent, children: /* @__PURE__ */ jsxs19("div", { className: "flex items-center gap-1 font-medium text-(--ui-text-secondary)", children: [
          /* @__PURE__ */ jsx21(Codicon10, { name: "comment-discussion" }),
          b.waiting.title
        ] }) }),
        /* @__PURE__ */ jsx21("ul", { className: stale ? "m-0 list-none p-0 opacity-60" : "m-0 list-none p-0", children: rows.map((row) => /* @__PURE__ */ jsx21(DeliveryRow, { now, roster, row, sender }, row.delivery_id)) }),
        stale ? /* @__PURE__ */ jsx21("p", { className: "m-0 pt-0.5 text-(--ui-text-tertiary)", children: b.waiting.stale }) : null,
        anyUnknown ? /* @__PURE__ */ jsx21("p", { className: "m-0 pt-0.5 text-(--ui-text-tertiary)", children: b.waiting.neverResent }) : null
      ]
    }
  );
}

// src/hermes-mirror/plugins/hermes-bots/plugin.tsx
import { loadBotSections } from "@host/hermes-mirror/plugins/hermes-bots/user-sections";
import { jsx as jsx22 } from "react/jsx-runtime";
var plugin_default = {
  id: ID4,
  name: translateNow2("common.bots"),
  description: "Bot Mode \u2014 a one-chat-per-agent roster with avatars, routines, group chats, and bot-to-bot messaging. Ships with the app; disable here if unwanted.",
  register(ctx) {
    setPluginCtx(ctx);
    loadBotSections();
    const disposeLocales = ctx.i18n.register(BOTS_LOCALES, { redesign: BOTS_REDESIGN_WORDING });
    setGroupChatSyncDisposed(false);
    startFaceClock();
    startBotRelay();
    const stopScreenAutoRaise = startScreenAutoRaise();
    if (typeof ctx.onDispose === "function") {
      ctx.onDispose(disposeLocales);
      ctx.onDispose(stopFaceClock);
      ctx.onDispose(stopBotRelay);
      ctx.onDispose(stopScreenAutoRaise);
    }
    ctx.register({
      id: "mention-completions",
      area: COMPOSER_AREAS.atCompletions,
      data: {
        provide: (query) => {
          const roster = cachedUnionRoster();
          const profiles = Array.isArray(roster?.profiles) ? roster.profiles : [];
          if (!profiles.length) {
            return [];
          }
          const active = focusedMentionProfile();
          const q = (query || "").toLowerCase();
          const items = [];
          const live = {
            name: active,
            connectionId: String(host23.state.connectionId?.get?.() || host23.activeConnectionId?.() || "local")
          };
          const offered = profiles.filter((profile) => profile?.name && !isActiveRosterBot4(profile, live));
          const tagCounts = /* @__PURE__ */ new Map();
          for (const profile of offered) {
            const tag = botMentionTag2(profile).toLowerCase();
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
          }
          for (const profile of offered) {
            const handle = botHandle7(profile.name, profile);
            const display = displayName10(profile, botRosterMeta11(profile, $botMeta13.get()));
            const tag = botMentionTag2(profile);
            if (q && !tag.toLowerCase().startsWith(q) && !handle.toLowerCase().startsWith(q) && !display.toLowerCase().startsWith(q)) {
              continue;
            }
            const qualified = (tagCounts.get(tag.toLowerCase()) || 0) > 1 && profile.connectionId;
            const insert = qualified ? `@${tag}@${profile.connectionId}` : `@${tag}`;
            const source = profile.connectionLabel ? ` \xB7 ${profile.connectionLabel}` : "";
            items.push({
              insert,
              display: insert,
              meta: `Bot \xB7 ${display}${source}`,
              // The live gateway's own `@` rows list this backend's profiles
              // by raw name; claim ours so the popover drops that twin row.
              // Remote rows are NOT ours to claim — the local gateway's
              // same-named row resolves locally, not to the remote bot.
              ...profile.remoteSource ? {} : { handles: [`@${profile.name}`] }
            });
          }
          return items.slice(0, 8);
        }
      }
    });
    void migrateBotMeta(ctx.storage).catch(() => void 0);
    try {
      Promise.resolve(ctx.storage?.get?.("selected-roster-bot-v1")).then((value) => {
        if (typeof value === "string" && value.trim()) {
          $selectedRosterKey3.set(value.trim());
        }
      }).catch(() => void 0).finally(() => $selectedRosterHydrated2.set(true));
    } catch {
      $selectedRosterHydrated2.set(true);
    }
    try {
      Promise.resolve(ctx.storage?.get?.("activity-toasts")).then((value) => {
        if (typeof value === "boolean") {
          $activityToasts2.set(value);
        }
      }).catch(() => void 0);
    } catch {
    }
    let tombstonesHydrated = Promise.resolve();
    try {
      tombstonesHydrated = Promise.resolve(ctx.storage?.get?.("group-chat-tombstones")).then((value) => hydrateGroupChatTombstones(value)).catch(() => void 0);
    } catch {
    }
    try {
      Promise.resolve(ctx.storage?.get?.("group-chats")).then(async (value) => {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          const rooms = {};
          for (const [name, room] of Object.entries(value)) {
            if (room && Array.isArray(room.log)) {
              rooms[name] = {
                ...hydrateDurableGroupChatRoom(room),
                // Pre-thread entries get synthetic thread ids on hydrate so
                // every UI/engine path can assume entry.thread exists.
                log: assignLegacyThreads(room.log),
                epoch: 0,
                running: false
              };
            }
          }
          $groupChats10.set({
            ...rooms,
            ...$groupChats10.get()
          });
          try {
            const registry = typeof window !== "undefined" ? await Promise.resolve(window.hermesDesktop?.connections?.list?.()).catch(() => null) : null;
            const liveIds = Array.isArray(registry?.connections) ? new Set(registry.connections.map((connection) => String(connection?.id || "").trim()).filter(Boolean)) : null;
            const annotated = annotateOrphanedGroupChatMembers($groupChats10.get(), liveIds);
            if (annotated.changed) {
              for (const [roomName, room] of Object.entries(annotated.rooms)) {
                if (room !== $groupChats10.get()[roomName]) {
                  updateGroupChat6(roomName, () => room, {
                    sync: false
                  });
                }
              }
            }
          } catch {
          }
        }
        await tombstonesHydrated;
        await pullGroupChatServerState().catch(() => false);
        scheduleGroupChatServerSync($groupChats10.get());
      }).catch(() => void 0);
    } catch {
    }
    const unbindProfileListener = bindProfileSync($focusedBotOwner6);
    const unbindGatewayListener = host23.state.gateway.listen(handleSessionsGatewayTransition);
    const primeOnGatewayOpen = (state) => {
      if (String(state) === "open") {
        void primeRoster();
      }
    };
    primeOnGatewayOpen(host23.state.gateway.get());
    const unbindRosterPrime = host23.state.gateway.listen(primeOnGatewayOpen);
    let unbindConnectionsChanged = null;
    try {
      if (typeof window !== "undefined") {
        unbindConnectionsChanged = window.hermesDesktop?.connections?.onChanged?.((payload) => {
          if (payload?.reason === "removed") {
            sweepGroupChatMembersForRemovedConnection(payload.connectionId ?? "");
          }
        }) || null;
      }
    } catch {
    }
    if (typeof ctx.onDispose === "function") {
      ctx.onDispose(() => {
        stopGroupChatServerSync();
        if (typeof unbindProfileListener === "function") {
          unbindProfileListener();
        }
        if (typeof unbindGatewayListener === "function") {
          unbindGatewayListener();
        }
        if (typeof unbindRosterPrime === "function") {
          unbindRosterPrime();
        }
        if (typeof unbindConnectionsChanged === "function") {
          unbindConnectionsChanged();
        }
      });
    }
    startHideSweepScheduler(ctx);
    ctx.register({ id: "teammate-waits", area: COMPOSER_AREAS.top, render: () => /* @__PURE__ */ jsx22(TeammateWaits, {}) });
    const registerScreenPortal = () => ctx.register({
      id: "screen-portal",
      area: SIDEBAR_PROFILE_GROUP_HEADER_AREA,
      data: { render: (route) => /* @__PURE__ */ jsx22(ProfileGroupScreenPortal, { route }) }
    });
    let disposeScreenCommand;
    let screenCommandOwner;
    const syncScreenCommand = () => {
      const owner = $botsPaneHosted.get() ? void 0 : $focusedBotOwner6.get();
      const route = owner?.connectionId ? { connectionId: owner.connectionId, profile: owner.profile } : void 0;
      const next = route && JSON.stringify([route.connectionId, route.profile]);
      if (next === screenCommandOwner) {
        return;
      }
      disposeScreenCommand?.();
      disposeScreenCommand = void 0;
      screenCommandOwner = next;
      if (!route) {
        return;
      }
      disposeScreenCommand = ctx.register({
        id: "open-screen",
        area: PALETTE_AREA,
        data: { id: `${ID4}.open-screen`, ...profileScreenCommand(route) }
      });
    };
    syncScreenCommand();
    const stopScreenCommand = $focusedBotOwner6.listen(syncScreenCommand);
    const stopScreenCommandHost = $botsPaneHosted.listen(syncScreenCommand);
    ctx.onDispose?.(() => {
      stopScreenCommand();
      stopScreenCommandHost();
      disposeScreenCommand?.();
    });
    const registerBotsPane = () => ctx.register({
      id: "pane",
      area: "panes",
      // `title` is sampled at register (module import, before the locale has
      // loaded) — the tab renders `tabTitle` below so BOTS follows the locale.
      title: translateNow2("common.bots"),
      // dock: explicit adoption gesture — CENTER-STACK into the sessions zone
      // so the sidebar grows a SESSIONS | BOTS tab strip instead of splitting
      // two cramped panes down the column. Center is safe now: insertAtGroup
      // pins the zone's header explicitly shown on a center gain (and it
      // stays shown once the zone has stacked), so the sessions pane can
      // never vanish behind a stripless Bots tab — the lone-pane auto-hide
      // trap this dock used to work around with a 'bottom' split.
      // enforce: standing invariant, not a one-shot migration — the pane
      // re-homes into the sessions strip at EVERY boot it isn't already
      // there, whatever tokens or user placement an older install persisted.
      // The one-time heal ('sessions-tab-v1') burned its token even when its
      // guards skipped the move, so exactly the users who had fought the old
      // stacked layout (dragged panes → $userPlacedPanes) stayed stacked
      // forever. Owner's order: SESSIONS | BOTS is always a tab strip.
      // An intra-session drag still sticks until the next launch (the
      // invariant runs at adoption time only — see enforceDockedPanes in the
      // tree store).
      // collapsible: the pane lives in the sessions zone, so it must LEAVE
      // the grid with that zone below the sidebar-collapse breakpoint. The
      // sessions pane collapses alone without this flag. The zone then keeps
      // a stranded BOTS tab on screen. The narrow edge overlay mirrors the
      // zone's tab strip, so the pane stays reachable while collapsed.
      data: {
        placement: "left",
        width: "260px",
        collapsible: true,
        hideOnly: true,
        tabTitle: () => /* @__PURE__ */ jsx22(LocalizedTabTitle, { select: (t) => t.common.bots }),
        tabTitleText: () => translateNow2("common.bots"),
        dock: {
          pane: "sessions",
          pos: "center",
          enforce: true
        }
      },
      render: () => /* @__PURE__ */ jsx22(BotsPane, {})
    });
    let disposeBotsPane;
    let disposeScreenPortal;
    let stopRosterPublisher;
    const stopPaneHost = $botsPaneHosted.subscribe((hosted) => {
      if (!hosted) {
        disposeBotsPane?.();
        disposeBotsPane = void 0;
        disposeScreenPortal?.();
        disposeScreenPortal = void 0;
        stopRosterPublisher ??= startRosterPublisher();
      } else {
        stopRosterPublisher?.();
        stopRosterPublisher = void 0;
        disposeBotsPane ??= registerBotsPane();
        disposeScreenPortal ??= registerScreenPortal();
      }
    });
    ctx.onDispose?.(() => {
      stopPaneHost();
      disposeBotsPane?.();
      disposeScreenPortal?.();
      stopRosterPublisher?.();
    });
    const registerRoutinesPane = (restoreDismissed) => {
      const dispose = ctx.register({
        id: "routines",
        area: "panes",
        // The app's noun for these, so the tab agrees with the pane header and
        // with the core Scheduled jobs surface. `translateNow`, not `useI18n`:
        // a pane title is read at registration, outside React.
        title: translateNow2("cron.title"),
        data: {
          tabTitle: () => /* @__PURE__ */ jsx22(LocalizedTabTitle, { select: (t) => t.cron.title }),
          tabTitleText: () => translateNow2("cron.title"),
          placement: "main",
          // Repair persisted layouts that stranded Cronjobs in the Bots tab strip.
          dock: {
            pane: "workspace",
            pos: "right",
            enforce: true
          },
          // A bot's schedule is glanceable, not something you sit in — it
          // arrives as the right edge's vertical tab and takes no width off the
          // chat until the user opens it.
          defaultCollapsed: true,
          width: "250px"
        },
        render: () => /* @__PURE__ */ jsx22(RoutinesPane, {})
      });
      if (restoreDismissed && typeof host23.undismissPane === "function") {
        host23.undismissPane(`${ID4}:routines`);
      }
      return dispose;
    };
    if (typeof host23.paneVisibility === "function") {
      const $sidebarVisible = host23.paneVisibility(`${ID4}:pane`);
      let unregisterRoutines = null;
      let restoreDismissedOnRegister = true;
      const syncRoutinesPane = () => {
        if (botChatOwnsWorkspace()) {
          if (!unregisterRoutines) {
            unregisterRoutines = registerRoutinesPane(restoreDismissedOnRegister);
            restoreDismissedOnRegister = false;
          }
        } else if (unregisterRoutines) {
          const $self = host23.paneVisibility(`${ID4}:routines`);
          if ($botsPaneVisible2.get() && $self && typeof $self.get === "function" && $self.get()) {
            return;
          }
          unregisterRoutines();
          unregisterRoutines = null;
        }
      };
      const stopSidebarSync = $sidebarVisible.listen((visible) => {
        $botsPaneVisible2.set(Boolean(visible));
        if (visible) {
          restoreDismissedOnRegister = true;
          const group = $groupChatWorkspace4.get();
          const selected = selectedRosterBot($lastRoster10.get(), $selectedRosterKey3.get());
          if (group) {
            setBotsWorkspaceOwner3(
              groupWorkspaceOwnerKey(group),
              null,
              botsText5().group.startInComposer()
            );
          } else if (selected) {
            setBotsWorkspaceOwner3(botWorkspaceOwnerKey5(selected), selected);
          }
        } else {
          bumpBotOpenGeneration();
          host23.setWorkspaceScope?.("sessions");
        }
        syncRoutinesPane();
      });
      const stopGroupSync = $groupChatWorkspace4.listen(syncRoutinesPane);
      const scheduleRoutinesSync = () => {
        try {
          setTimeout(syncRoutinesPane, 0);
        } catch {
          syncRoutinesPane();
        }
      };
      const focusStore = host23.state.focusedStoredSessionId || host23.state.activeSessionId;
      const stopFocusSync = typeof focusStore?.listen === "function" ? focusStore.listen((id) => {
        $botChatFocused3.set(Boolean(id));
        releaseStaleOpenBotChat(id);
        syncRoutinesPane();
      }) : null;
      const stopReclaimSync = typeof host23.onEvent === "function" ? host23.onEvent("session.reclaimed", (event) => {
        const payload = event?.payload || {};
        const stored = String(payload.stored_session_id || "");
        const claim = $openBotChat3.get();
        if (!stored || !claim) {
          return;
        }
        const owned = [claim.openedSessionId, claim.openedRegistryId].filter(Boolean);
        if (!owned.includes(stored)) {
          return;
        }
        if (!claim.openedRegistryId) {
          return;
        }
        const bot = selectedRosterBot($lastRoster10.get(), $selectedRosterKey3.get());
        if (!bot) {
          return;
        }
        const generation = getBotOpenGeneration();
        void openBotCanonicalChat(bot, { background: true }).then((opened) => {
          if (!opened || generation !== getBotOpenGeneration()) {
            return;
          }
          $openBotChat3.set({
            key: claim.key,
            openedRegistryId: opened.registryId,
            openedSessionId: opened.openedId
          });
        }).catch(() => {
        });
      }) : null;
      $botsPaneVisible2.set(Boolean($sidebarVisible.get()));
      $botChatFocused3.set(sessionOwnsWorkspace());
      syncRoutinesPane();
      scheduleRoutinesSync();
      if (typeof ctx.onDispose === "function") {
        ctx.onDispose(() => {
          stopSidebarSync();
          stopGroupSync();
          stopFocusSync?.();
          stopReclaimSync?.();
        });
      }
    } else {
      registerRoutinesPane(true);
    }
    ctx.register({
      id: "chat-empty",
      area: CHAT_EMPTY_AREA,
      data: {
        render: ({ sessionId }) => /* @__PURE__ */ jsx22(BotChatEmpty, { sessionId })
      }
    });
    ctx.register({
      id: "chat-header-identity",
      area: CHAT_HEADER_IDENTITY_AREA,
      data: botChatHeaderIdentityContribution
    });
    ctx.register({
      id: "new-agent",
      area: PALETTE_AREA,
      data: {
        id: `${ID4}.new-agent`,
        label: "New bot\u2026",
        keywords: ["bot", "agent", "profile", "teammate", "create"],
        run: () => {
          host23.notify({
            kind: "info",
            message: ctx.i18n.t("bot.createFirstHint")
          });
        }
      }
    });
    ctx.register({
      id: "mention-middleware",
      area: COMPOSER_AREAS.middleware,
      data: {
        handler: async (draft) => {
          const text = draft.text || "";
          const slashNew = /^\/(new|reset)\s*$/.exec(text.trim());
          if (slashNew) {
            const activeBot = $selectedBot3.get();
            const roster2 = $lastRoster10.get();
            const row = Array.isArray(roster2) ? roster2.find((bot) => botSelectionKey6(bot) === activeBot) : null;
            if (activeBot && isCanonicalChatOnScreen(row, host23.state.focusedStoredSessionId.get())) {
              host23.notify({
                kind: "info",
                title: "This chat never resets",
                message: "Bot chats are one continuous conversation \u2014 compacting instead. For a throwaway session with this bot, use Sessions mode."
              });
              return {
                ...draft,
                text: "/compact"
              };
            }
          }
          if (!/(^|\s)@[a-z0-9][a-z0-9_-]*/i.test(text)) {
            return draft;
          }
          const live = {
            name: focusedMentionProfile(),
            connectionId: String(host23.state.connectionId?.get?.() || host23.activeConnectionId?.() || "local")
          };
          let cached = cachedUnionRoster();
          if (!Array.isArray(cached?.profiles)) {
            await primeRoster();
            cached = cachedUnionRoster();
          }
          const roster = Array.isArray(cached?.profiles) ? cached.profiles : null;
          let mentionedBots = roster ? resolveRosterMentions(text, roster, live) : [];
          if (!roster) {
            try {
              const res = await host23.request("profiles.list", {
                include_sessions: false
              });
              mentionedBots = resolveRosterMentions(text, claimDefaultHandles(res?.profiles ?? []), live).map((bot) => ({
                ...bot,
                remoteSource: false
              }));
            } catch {
              return draft;
            }
          }
          if (!mentionedBots.length) {
            return draft;
          }
          const lines = mentionedBots.map((bot) => {
            const handle = botHandle7(bot.name, bot);
            const title = String(
              botRosterMeta11(bot, $botMeta13.get())?.title || bot.ui_meta?.["hermes-bots"]?.title || bot.title || ""
            ).trim();
            const target = bot.remoteSource && bot.connectionId ? `${bot.name}@${bot.connectionId}` : botHandle7(bot.name, { hermesHandleTaken: bot.hermesHandleTaken });
            const where = bot.remoteSource ? ` \u2014 on ${bot.connectionLabel || bot.connectionId} (message_agent target: "${target}")` : handle !== target ? ` (message_agent target: "${target}")` : "";
            return `@${handle} = agent profile "${bot.name}"${title ? ` ("${title}")` : ""}${where}`;
          });
          const note = "\n\n[@mentions resolved from the Bot Mode roster \u2014 the user is referring to: " + lines.join("; ") + ". If they want one of these agents contacted, compose your own message and send it with your message_agent tool (agents on other connected machines are reachable too \u2014 the Desktop relays it); never forward the user\u2019s text verbatim. If this session has no message_agent tool, agent messaging is unavailable here \u2014 say so.]";
          return {
            ...draft,
            text: text + note
          };
        }
      }
    });
  }
};
export {
  plugin_default as default
};
