type Args = {
  target: string;
  mode: "api" | "discord";
  total: number;
  concurrency: number;
  delayMs: number;
  timeoutMs: number;
  retries: number;
};

const ADJECTIVES = [
  "urgent",
  "payment",
  "gateway",
  "checkout",
  "invoice",
  "refund",
  "escalation",
  "latency",
  "outage",
  "followup",
  "integrasi",
  "pelanggan",
];

const NOUNS = [
  "issue",
  "bug",
  "problem",
  "request",
  "ticket",
  "report",
  "case",
  "error",
  "webhook",
  "sync",
  "chat",
  "monitor",
];

const parseIntArg = (value: string | undefined, fallback: number) => {
  if (!value) return fallback;
  const num = Number.parseInt(value, 10);
  return Number.isFinite(num) && num > 0 ? num : fallback;
};

const parseArgs = (): Args => {
  const argv = process.argv.slice(2);
  const read = (keys: string[]) => {
    for (let index = 0; index < argv.length; index += 1) {
      if (keys.includes(argv[index])) {
        return argv[index + 1];
      }
    }
    return undefined;
  };

  const target =
    read(["--target", "-t"]) ??
    process.env.LOAD_TEST_TARGET ??
    "http://localhost:3000/api/webhook/test";

  const modeRaw =
    (read(["--mode"]) ?? process.env.LOAD_TEST_MODE ?? "api").toLowerCase();
  const mode: "api" | "discord" = modeRaw === "discord" ? "discord" : "api";

  const total = parseIntArg(read(["--total", "-n"]), 200);
  const concurrency = parseIntArg(read(["--concurrency", "-c"]), 20);
  const delayMs = parseIntArg(read(["--delay", "-d"]), 0);
  const timeoutMs = parseIntArg(read(["--timeout", "-m"]), 15000);
  const retries = parseIntArg(read(["--retries", "-r"]), 5);

  return {
    target,
    mode,
    total,
    concurrency: Math.min(concurrency, total),
    delayMs,
    timeoutMs,
    retries,
  };
};

const randomOf = <T>(list: T[]): T => {
  return list[Math.floor(Math.random() * list.length)];
};

const randomId = () => {
  const timestamp = Date.now().toString().slice(-8);
  const suffix = Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0");
  return `${timestamp}${suffix}`;
};

const randomSubject = () => {
  const adjective = randomOf(ADJECTIVES);
  const noun = randomOf(NOUNS);
  const seed = Math.floor(Math.random() * 9999)
    .toString()
    .padStart(4, "0");
  return `${adjective} ${noun} #${seed}`;
};

const randomLink = (id: string) => {
  const slug = randomSubject().replace(/\s+/g, "-").toLowerCase();
  return `https://helpdesk.example.com/tickets/${id}?ref=${encodeURIComponent(slug)}`;
};

const formatDiscordMessage = (id: string, subject: string, link: string) => {
  return `:mailbox_with_mail: [#${id} - ${subject}](${link})`;
};

const sleep = async (ms: number) => {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
};

const extractRetryAfterMs = (payloadText: string) => {
  try {
    const parsed = JSON.parse(payloadText) as { retry_after?: number };
    if (typeof parsed.retry_after === "number" && Number.isFinite(parsed.retry_after)) {
      return Math.max(0, Math.ceil(parsed.retry_after * 1000));
    }
  } catch {
    return null;
  }

  return null;
};

const sendOne = async (
  target: string,
  timeoutMs: number,
  mode: "api" | "discord",
  retries: number
) => {
  const id = randomId();
  const subject = randomSubject();
  const link = randomLink(id);

  let attempt = 0;
  const maxAttempts = retries + 1;

  while (attempt < maxAttempts) {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body:
          mode === "discord"
            ? JSON.stringify({ content: formatDiscordMessage(id, subject, link) })
            : JSON.stringify({ id, subject, link }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        const canRetry429 = mode === "discord" && response.status === 429 && attempt < maxAttempts - 1;

        if (canRetry429) {
          const retryAfterMs = extractRetryAfterMs(detail) ?? 1200;
          await sleep(retryAfterMs + 100);
          attempt += 1;
          continue;
        }

        return {
          ok: false,
          status: response.status,
          error: detail || response.statusText,
        };
      }

      return { ok: true, status: response.status };
    } catch (error) {
      return {
        ok: false,
        status: 0,
        error: error instanceof Error ? error.message : "Unknown error",
      };
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  return {
    ok: false,
    status: 429,
    error: "Exceeded retry attempts due to rate limits",
  };
};

const run = async () => {
  const { target, mode, total, concurrency, delayMs, timeoutMs, retries } = parseArgs();
  const startedAt = Date.now();

  let success = 0;
  let failed = 0;
  const statusCount = new Map<number, number>();
  const failureSamples: string[] = [];

  let nextIndex = 0;

  const worker = async () => {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;

      if (current >= total) {
        return;
      }

      const result = await sendOne(target, timeoutMs, mode, retries);
      statusCount.set(result.status, (statusCount.get(result.status) ?? 0) + 1);

      if (result.ok) {
        success += 1;
      } else {
        failed += 1;
        if (failureSamples.length < 5) {
          failureSamples.push(`${result.status} - ${result.error}`);
        }
      }

      if ((current + 1) % 25 === 0 || current + 1 === total) {
        console.log(`Progress: ${current + 1}/${total} (ok=${success}, fail=${failed})`);
      }

      if (delayMs > 0) {
        await sleep(delayMs);
      }
    }
  };

  console.log("Starting webhook load test...");
  console.log(
    `Mode=${mode} | Target=${target} | total=${total} | concurrency=${concurrency} | delay=${delayMs}ms | timeout=${timeoutMs}ms`
  );
  if (mode === "discord") {
    console.log(`Rate-limit retries: ${retries}`);
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const durationMs = Date.now() - startedAt;
  const rps = total > 0 ? (total / (durationMs / 1000)).toFixed(2) : "0.00";

  console.log("\n=== Load Test Result ===");
  console.log(`Duration     : ${durationMs} ms`);
  console.log(`Total        : ${total}`);
  console.log(`Success      : ${success}`);
  console.log(`Failed       : ${failed}`);
  console.log(`Throughput   : ${rps} req/s`);
  console.log("Status count :", Object.fromEntries(statusCount.entries()));

  if (failureSamples.length > 0) {
    console.log("Failure samples:");
    for (const sample of failureSamples) {
      console.log(`- ${sample}`);
    }
  }

  if (failed > 0) {
    process.exitCode = 1;
  }
};

run().catch((error) => {
  console.error("Load test crashed:", error);
  process.exit(1);
});
